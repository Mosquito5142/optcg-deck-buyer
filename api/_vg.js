// พร็อกซีค้นหาการ์ด / เปิดเด็คจาก Bushiroad Deck Log (EN และ JP)
// เบราว์เซอร์ไม่ได้ยิง Deck Log ตรง ๆ — กัน CORS และตัดชุดก่อน Break Ride ทิ้งก่อนส่งให้หน้าเว็บ
'use strict';

const {
  eraOf,
  inferEra,
  isBasePrint,
  isGZone,
  isTrigger,
  normalizeCode,
  codeMatchRank,
  regulationForEra,
  clampQty,
} = require('../vg-core.js');

const GAME_IDS = new Set([1, 101]);

function langOf(value) {
  return String(value || 'en').toLowerCase() === 'jp' ? 'jp' : 'en';
}

function originOf(lang) {
  return lang === 'jp' ? 'https://decklog.bushiroad.com' : 'https://decklog-en.bushiroad.com';
}

function headersFor(lang) {
  const origin = originOf(lang);
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'User-Agent': 'optcg-deck-buyer/vg',
    Origin: origin,
    Referer: `${origin}/`,
  };
}

function gradeOf(raw) {
  const g = raw && raw.g_param && raw.g_param.g0;
  if (g == null || g === '') return null;
  if (String(g) === '5+') return 5;
  const n = Number(g);
  return Number.isFinite(n) ? n : null;
}

function normalizeRaw(raw, lang) {
  const code = normalizeCode(raw && raw.card_number);
  const era = eraOf(code);
  const grade = gradeOf(raw);
  const kind = Number(raw && raw.card_kind) || 0;
  const card = {
    code,
    name: (raw && raw.name) || code,
    grade,
    kind,
    trigger: kind === 2,
    era: era ? era.id : '',
    eraLabel: era ? era.label : '',
    file: String((raw && raw.img) || '').replace(/^\/+/, ''),
    lang,
    rare: (raw && raw.rare) || '',
  };
  // ยังไม่ใส่ gZone: false ตรงนี้ — ค่า false แปลว่าผู้ใช้ปิดโซนเอง และจะตัดการตรวจ kind ทิ้ง
  card.gZone = isGZone(card);
  card.trigger = isTrigger(card);
  return card;
}

function looksLikeCode(text) {
  return /[\\/]/.test(text) || /^(?:[A-Z]+-)*[A-Z]+\d+$/i.test(text);
}

function baseParam(keyword, keywordType) {
  return {
    deck_type: 'N',
    clan: '',
    keyword,
    keyword_type: [keywordType],
    kind: '0',
    limit_ce: '',
    grade: [],
    power_from: '',
    power_to: '',
    rare: '',
    trigger: [],
    ride_type: '',
    deck_param1: '',
    deck_param2: '',
  };
}

async function decklogPost(lang, param, page, fetchImpl) {
  const res = await fetchImpl(`${originOf(lang)}/system/app/api/search/1`, {
    method: 'POST',
    headers: headersFor(lang),
    body: JSON.stringify({ param, page }),
  });
  if (!res || !res.ok) {
    const status = res && res.status ? res.status : 502;
    return { error: status === 429 || status === 503 || status === 504 ? status : 502 };
  }
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

async function decklogGet(lang, code, fetchImpl) {
  const res = await fetchImpl(`${originOf(lang)}/system/app/api/view/${encodeURIComponent(code)}`, {
    method: 'GET',
    headers: headersFor(lang),
  });
  if (!res || !res.ok) return null;
  return res.json();
}

function dedupe(list) {
  const seen = new Set();
  const out = [];
  list.forEach((raw) => {
    const code = normalizeCode(raw && raw.card_number);
    if (!code || seen.has(code)) return;
    seen.add(code);
    out.push(raw);
  });
  return out;
}

function filterCards(raws, lang, era, grade, special) {
  let cards = dedupe(raws).map((raw) => normalizeRaw(raw, lang)).filter((card) => card.era);
  if (era && era !== 'all' && era !== 'auto') cards = cards.filter((card) => card.era === era);
  if (grade && grade !== 'all') {
    const want = grade === '5' ? 5 : Number(grade);
    cards = cards.filter((card) => card.grade === want);
  }
  if (!special) cards = cards.filter((card) => isBasePrint(card.code));
  return cards;
}

// query: { q, era, clan, grade, lang, page, special }
async function handleSearch(req, { fetchImpl = fetch } = {}) {
  const query = (req && req.query) || {};
  const text = String(query.q || query.query || '').trim();
  if (!text) return { status: 400, body: { ok: false, error: 'empty' } };
  if (text.length > 80) return { status: 400, body: { ok: false, error: 'long' } };
  const lang = langOf(query.lang);
  const era = String(query.era || '').trim();
  const clan = String(query.clan || '').trim().slice(0, 48);
  const grade = String(query.grade || '').trim();
  const page = Math.max(1, Math.min(20, Math.floor(Number(query.page) || 1)));
  const special = query.special === '1' || query.special === 'true';
  const exact = looksLikeCode(text) ? normalizeCode(text) : '';
  const param = baseParam(text, exact ? 'no' : 'name');
  const regulation = regulationForEra(era);
  if (regulation) param.deck_param1 = regulation;
  if (clan) {
    param.deck_param2 = clan;
    param.clan = clan;
  }
  if (grade && grade !== 'all') param.grade = [grade === '5' ? '5+' : grade];

  const wantG = !grade || grade === 'all' || grade === '4' || grade === '5' || era === 'g-era' || era === '';
  // Deck Log เรียงรีปริ้นต์ใหม่ก่อน หน้าแรกของชื่อคลาสสิกจึงมักเป็นภาค D ทั้งหน้า
  // ถ้ากรองยุคแล้วยังไม่พอ และหน้านั้นเต็ม ให้เดินหน้าต่อจนเจอชุดในยุคที่ขอ
  const lastPage = page > 1 ? page : Math.min(page + 5, 8);
  const raws = [];
  let cards = [];
  try {
    for (let current = page; current <= lastPage; current += 1) {
      const jobs = [decklogPost(lang, { ...param, deck_type: 'N' }, current, fetchImpl)];
      if (wantG) jobs.push(decklogPost(lang, { ...param, deck_type: 'G' }, current, fetchImpl));
      const lists = await Promise.all(jobs);
      const failed = lists.find((list) => list == null || list.error);
      if (failed) {
        const status = failed && failed.error ? failed.error : 502;
        return { status, body: { ok: false, error: 'upstream', status } };
      }
      lists.forEach((list) => raws.push(...list));
      cards = filterCards(raws, lang, era, grade, special);
      // รหัส FC01/003 ห้ามไปติด G-FC01/003 ที่คำค้นเป็นแค่ส่วนท้าย
      if (exact) {
        cards = cards
          .map((card) => ({ card, rank: codeMatchRank(card.code, exact) }))
          .filter((row) => row.rank >= 0)
          .sort((a, b) => a.rank - b.rank)
          .map((row) => row.card);
      }
      const full = lists.some((list) => list.length >= 20);
      if (exact && cards.length) break;
      if (!full || cards.length >= 24 || current === lastPage) break;
    }
  } catch (_) {
    return { status: 502, body: { ok: false, error: 'upstream' } };
  }
  return { status: 200, body: { ok: true, lang, page, cards: cards.slice(0, 48) } };
}

function pushDeckCard(bucket, raw, lang, forceG) {
  const card = normalizeRaw(raw, lang);
  if (!card.code || !card.era) return;
  card.qty = clampQty((raw && (raw.num || raw._num)) || 1);
  if (forceG) card.gZone = true;
  const found = bucket.find((item) => item.code === card.code);
  if (found) {
    found.qty = clampQty(found.qty + card.qty);
    if (card.gZone) found.gZone = true;
    return;
  }
  bucket.push(card);
}

// query: { code, lang }
async function handleDeck(req, { fetchImpl = fetch } = {}) {
  const query = (req && req.query) || {};
  const code = String(query.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,10}$/.test(code)) return { status: 400, body: { ok: false, error: 'code' } };
  const lang = langOf(query.lang);
  let data;
  try {
    data = await decklogGet(lang, code, fetchImpl);
  } catch (_) {
    return { status: 502, body: { ok: false, error: 'upstream' } };
  }
  if (!data || Array.isArray(data) || !Array.isArray(data.list)) {
    return { status: 404, body: { ok: false, error: 'missing' } };
  }
  if (!GAME_IDS.has(Number(data.game_title_id))) {
    return { status: 422, body: { ok: false, error: 'game' } };
  }
  const cards = [];
  (data.p_list || []).forEach((raw) => pushDeckCard(cards, raw, lang, false));
  data.list.forEach((raw) => pushDeckCard(cards, raw, lang, false));
  (data.sub_list || []).forEach((raw) => pushDeckCard(cards, raw, lang, true));
  const era = inferEra(cards);
  return {
    status: 200,
    body: {
      ok: true,
      code,
      lang,
      title: String(data.title || ''),
      regulation: String(data.deck_param1 || ''),
      clan: String(data.deck_param2 || ''),
      era: era ? era.id : '',
      eraLabel: era ? era.label : '',
      cards,
    },
  };
}

module.exports = { handleSearch, handleDeck, normalizeRaw, langOf, originOf };

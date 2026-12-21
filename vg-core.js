// ตรรกะเด็ค Cardfight!! Vanguard สำหรับรูปปก Shopee (ไม่แตะ DOM)
// กรองยุคตั้งแต่ Break Ride, แยก Hero / เด็คหลัก / G-Zone, และคำนวณเลย์เอาต์ canvas
(function (root) {
  'use strict';

  // สัดส่วนการ์ดทางการจาก Deck Log (กว้าง / สูง) — คนละค่ากับ OPTCG
  const CARD_RATIO = 350 / 510;

  const PRESETS = {
    portrait: { id: 'portrait', label: 'แนวตั้ง (1080×1350)', width: 1080, height: 1350 },
    square: { id: 'square', label: 'Shopee สี่เหลี่ยม (1080×1080)', width: 1080, height: 1080 },
    landscape: { id: 'landscape', label: 'แนวนอน (1200×630)', width: 1200, height: 630 },
    auto: { id: 'auto', label: 'ขยายความสูงอัตโนมัติ (1200×สูงตามการ์ด)', width: 1200, height: 0 },
  };

  const ERA_LABELS = {
    'break-ride': 'ภาค 3 · Break Ride',
    legion: 'ภาค 4 · Legion',
    'g-era': 'ภาค 5 · G Era',
    'v-series': 'ภาค V · V Series',
    'd-standard': 'ภาค D · Standard',
  };

  const CLANS = [
    'Royal Paladin', 'Oracle Think Tank', 'Angel Feather', 'Shadow Paladin', 'Gold Paladin', 'Genesis',
    'Kagero', 'Narukami', 'Nubatama', 'Tachikaze', 'Murakumo', 'Nova Grappler', 'Dimension Police',
    'Link Joker', 'Spike Brothers', 'Dark Irregulars', 'Pale Moon', 'Gear Chronicle', 'Granblue',
    'Bermuda Triangle', 'Aqua Force', 'Megacolony', 'Great Nature', 'Neo Nectar',
  ];

  const NATIONS = [
    'Dragon Empire', 'Dark States', 'Brandt Gate', 'Keter Sanctuary', 'Stoicheia', 'Lyrical Monasterio',
  ];

  function normalizeCode(code) {
    return String(code || '').toUpperCase().replace(/\s+/g, '').replace(/／/g, '/');
  }

  // ตัดส่วนท้าย EN หลัง / เพื่อเทียบและค้นหารหัสข้ามภาษา (เช่น BT10/006EN ↔ BT10/006)
  function stripLangSuffix(code) {
    const clean = normalizeCode(code);
    const slash = clean.indexOf('/');
    if (slash === -1) return clean;
    const tail = clean.slice(slash + 1).replace(/EN$/, '');
    return `${clean.slice(0, slash)}/${tail}`;
  }

  function queryCodeForLang(code, lang) {
    return lang === 'jp' ? stripLangSuffix(code) : normalizeCode(code);
  }

  function sameCardCode(a, b) {
    const left = stripLangSuffix(a);
    const right = stripLangSuffix(b);
    return Boolean(left) && left === right;
  }

  // แยกพรีฟิกซ์ชุดออกจากรหัส เช่น G-BT01/001EN → G-BT + 1, V-PR/0012EN → V-PR
  function parseSet(code) {
    const head = normalizeCode(code).split('/')[0];
    if (!head) return null;
    const numbered = head.match(/^([A-Z]+(?:-[A-Z]+)*)(\d+)$/);
    if (numbered) return { prefix: numbered[1], num: Number(numbered[2]), head };
    if (/^[A-Z]+(?:-[A-Z]+)*$/.test(head)) return { prefix: head, num: null, head };
    return null;
  }

  // null = ชุดที่ไม่ได้ขาย (รวม BT01–BT09 และชุดก่อน Break Ride)
  function eraIdOf(code) {
    const set = parseSet(code);
    if (!set) return null;
    const { prefix, num } = set;
    if (prefix === 'BT') {
      if (num >= 10 && num <= 15) return 'break-ride';
      if (num >= 16 && num <= 17) return 'legion';
      return null;
    }
    if (prefix === 'EB') {
      if (num >= 6 && num <= 10) return 'break-ride';
      if (num >= 11 && num <= 12) return 'legion';
      return null;
    }
    if (prefix === 'TD') {
      if (num >= 8 && num <= 13) return 'break-ride';
      if (num >= 14 && num <= 17) return 'legion';
      return null;
    }
    // Fighter's Collection: FC01 ปี 2013 เป็น Break Ride, FC02 ปี 2014 เป็น Legion
    // คนละชุดกับ G-FC01 / G-FC02 ซึ่งพรีฟิกซ์เป็น G-FC
    if (prefix === 'FC') {
      if (num === 1) return 'break-ride';
      if (num === 2) return 'legion';
      return null;
    }
    // G-BT / G-CB / G-EB / G-TD / G-FC / G-LD / G-CHB / G-TCB และชุด G อื่น ๆ
    if (prefix.indexOf('G-') === 0) return 'g-era';
    if (prefix.indexOf('V-') === 0) return 'v-series';
    if (prefix.indexOf('DZ-') === 0 || prefix.indexOf('D-') === 0) return 'd-standard';
    return null;
  }

  // 0 = รหัสตรงเป๊ะ, 1–2 = คู่ภาษา EN, -1 = คนละใบ (เช่น G-FC01 ไม่ตรง FC01)
  function codeMatchRank(cardCode, query) {
    const code = normalizeCode(cardCode);
    const want = normalizeCode(query);
    if (!code || !want) return -1;
    if (want.includes('/')) {
      if (code === want) return 0;
      if (!want.endsWith('EN') && code === `${want}EN`) return 1;
      if (want.endsWith('EN') && code === want.slice(0, -2)) return 2;
      return -1;
    }
    return code.split('/')[0] === want ? 0 : -1;
  }

  function eraOf(code) {
    const id = eraIdOf(code);
    if (!id || !Object.prototype.hasOwnProperty.call(ERA_LABELS, id)) return null;
    return { id, label: ERA_LABELS[id] };
  }

  function eraLabel(id) {
    return Object.prototype.hasOwnProperty.call(ERA_LABELS, id) ? ERA_LABELS[id] : '';
  }

  // ป้ายยุคบนรูป: ใช้ค่าที่เลือกเอง หรือให้เด็คโหวตจากใบส่วนใหญ่ (Hero ชนะเมื่อเสมอ)
  function inferEra(cards) {
    const tally = {};
    (cards || []).forEach((card) => {
      const id = (card && card.era) || eraIdOf(card && card.code);
      if (!id) return;
      tally[id] = (tally[id] || 0) + (Number(card.qty) || 1);
    });
    let best = null;
    let bestN = 0;
    Object.keys(tally).forEach((id) => {
      if (tally[id] > bestN) { best = id; bestN = tally[id]; }
    });
    const hero = (cards || []).find((card) => card && card.hero && !isGZone(card));
    if (hero) {
      const heroEra = hero.era || eraIdOf(hero.code);
      if (heroEra && tally[heroEra] === bestN) best = heroEra;
    }
    return best ? { id: best, label: ERA_LABELS[best] } : null;
  }

  function regulationForEra(era) {
    switch (era) {
      case 'break-ride':
      case 'legion':
      case 'g-era':
        return 'P';
      case 'v-series':
        return 'V';
      case 'd-standard':
        return 'D';
      case '':
      case 'all':
      case 'auto':
      case undefined:
        return '';
      default:
        return '';
    }
  }

  function isTrigger(card) {
    if (!card || typeof card !== 'object') return false;
    if (card.trigger === true) return true;
    const kind = Number(card.kind != null ? card.kind : card.card_kind);
    if (kind === 2) return true;
    const type = `${card.type || ''} ${card.category || ''}`.toLowerCase();
    return type.includes('trigger');
  }

  // G-Zone = G Unit / G-Guardian เท่านั้น — Grade 4 ของภาค D ยังอยู่เด็คหลัก
  function isGZone(card) {
    if (!card || typeof card !== 'object') return false;
    if (card.gZone === false) return false;
    if (card.gZone === true || card.isG === true) return true;
    const kind = Number(card.kind != null ? card.kind : card.card_kind);
    if (kind === 3) return true;
    const type = `${card.type || ''} ${card.category || ''}`.toLowerCase();
    if (type.includes('g unit') || type.includes('g-unit') || type.includes('g-guardian') || type.includes('g guardian')) {
      return true;
    }
    const grade = Number(card.grade);
    const era = card.era || eraIdOf(card.code);
    return era === 'g-era' && Number.isFinite(grade) && grade >= 4;
  }

  function gradeNumber(card) {
    const g = Number(card && card.grade);
    return Number.isFinite(g) ? g : null;
  }

  function compareCode(a, b) {
    return String(a || '').localeCompare(String(b || ''));
  }

  // เด็คหลัก: เกรดมากไปน้อย → Trigger ท้ายเกรดเดียวกัน → เรียงตามชุดที่ออกและเลขการ์ด
  function compareMain(a, b) {
    const ga = gradeNumber(a);
    const gb = gradeNumber(b);
    const ka = ga == null ? 99 : -ga;
    const kb = gb == null ? 99 : -gb;
    if (ka !== kb) return ka - kb;
    const ta = isTrigger(a) ? 1 : 0;
    const tb = isTrigger(b) ? 1 : 0;
    if (ta !== tb) return ta - tb;
    return compareSet(a, b);
  }

  function sortMain(cards) {
    return [...(cards || [])].sort(compareMain);
  }

  const ERA_RANK = { 'break-ride': 0, legion: 1, 'g-era': 2, 'v-series': 3, 'd-standard': 4 };
  // ลำดับตระกูลชุดในแต่ละยุค ตามที่ออกจริง ไม่ใช่เรียงชื่ออักษร
  const SET_FAMILY = {
    'break-ride': ['BT', 'TD', 'EB', 'FC'],
    legion: ['BT', 'TD', 'EB', 'FC'],
    'g-era': ['G-TD', 'G-BT', 'G-CB', 'G-EB', 'G-FC', 'G-RC', 'G-CHB', 'G-TCB', 'G-LD'],
    'v-series': ['V-TD', 'V-BT', 'V-EB', 'V-SS', 'V-PR'],
    'd-standard': ['D-TD', 'D-BT', 'D-SS', 'D-VS', 'D-LBT', 'DZ-TD', 'DZ-BT', 'DZ-SS', 'DZ-LBT'],
  };

  function cardNumber(code) {
    const tail = normalizeCode(code).split('/')[1] || '';
    const match = tail.match(/^(\d+)/);
    return {
      num: match ? Number(match[1]) : 100000,
      suffix: tail.slice(match ? match[1].length : 0),
    };
  }

  function compareSetOnly(a, b) {
    const left = parseSet(a && a.code);
    const right = parseSet(b && b.code);
    const eraA = eraIdOf(a && a.code);
    const eraB = eraIdOf(b && b.code);
    const eraRankA = Object.prototype.hasOwnProperty.call(ERA_RANK, eraA) ? ERA_RANK[eraA] : 9;
    const eraRankB = Object.prototype.hasOwnProperty.call(ERA_RANK, eraB) ? ERA_RANK[eraB] : 9;
    if (eraRankA !== eraRankB) return eraRankA - eraRankB;
    const family = SET_FAMILY[eraA] || [];
    const familyA = left ? family.indexOf(left.prefix) : -1;
    const familyB = right ? family.indexOf(right.prefix) : -1;
    const rankA = familyA === -1 ? 50 : familyA;
    const rankB = familyB === -1 ? 50 : familyB;
    if (rankA !== rankB) return rankA - rankB;
    const setA = left && left.num != null ? left.num : 9999;
    const setB = right && right.num != null ? right.num : 9999;
    return setA - setB;
  }

  function compareSet(a, b) {
    const setDiff = compareSetOnly(a, b);
    if (setDiff !== 0) return setDiff;
    const numA = cardNumber(a && a.code);
    const numB = cardNumber(b && b.code);
    if (numA.num !== numB.num) return numA.num - numB.num;
    if (numA.suffix !== numB.suffix) return numA.suffix < numB.suffix ? -1 : 1;
    return compareCode(a && a.code, b && b.code);
  }

  // เรียงตามชุดที่ออกก่อน แล้วในชุดเดียวกันเรียงตามเกรด (G4 → G3 → G2 → G1 → G0)
  function compareSetGrade(a, b) {
    const setDiff = compareSetOnly(a, b);
    if (setDiff !== 0) return setDiff;
    return compareMain(a, b);
  }

  function compareInput(a, b) {
    const left = Number(a && a.seq);
    const right = Number(b && b.seq);
    const seqA = Number.isFinite(left) ? left : 1e9;
    const seqB = Number.isFinite(right) ? right : 1e9;
    if (seqA !== seqB) return seqA - seqB;
    return compareCode(a && a.code, b && b.code);
  }

  function sortModeOf(mode) {
    if (mode === 'set' || mode === 'set-grade' || mode === 'input') return mode;
    return 'grade';
  }

  function compareByMode(mode) {
    if (mode === 'set') return compareSet;
    if (mode === 'set-grade') return compareSetGrade;
    if (mode === 'input') return compareInput;
    return compareMain;
  }

  function splitGroups(cards) {
    const heroes = [];
    const main = [];
    const gzone = [];
    (cards || []).forEach((card) => {
      if (isGZone(card)) gzone.push(card);
      else if (card && card.hero) heroes.push(card);
      else main.push(card);
    });
    return { heroes, main, gzone };
  }

  function splitDeck(cards) {
    const groups = splitGroups(cards);
    groups.main.sort(compareMain);
    groups.gzone.sort(compareMain);
    groups.heroes.sort(compareMain);
    return groups;
  }

  // โหมดเด็คแยก Hero กับ G-Zone เสมอ แล้วเรียงภายในกลุ่มตามโหมดที่เลือก
  function arrangeDeck(cards, mode) {
    const sort = sortModeOf(mode);
    const groups = splitGroups(cards);
    const cmp = compareByMode(sort);
    groups.heroes.sort(cmp);
    groups.main.sort(cmp);
    groups.gzone.sort(cmp);
    groups.sort = sort;
    return groups;
  }

  function bulkSequence(cards, mode) {
    const sort = sortModeOf(mode);
    const list = (cards || []).filter(Boolean);
    if (sort === 'grade') {
      const gzone = [];
      const rest = [];
      list.forEach((card) => {
        if (isGZone(card)) gzone.push(card);
        else rest.push(card);
      });
      gzone.sort(compareMain);
      rest.sort(compareMain);
      return gzone.concat(rest);
    }
    return [...list].sort(compareByMode(sort));
  }

  function bandOf(card) {
    const g = gradeNumber(card);
    if (g == null) return { id: 'other', label: 'อื่นๆ', grade: null };
    if (g >= 4) return { id: 'g4', label: 'G4', grade: 4 };
    if (g <= 0) return { id: 'g0', label: 'G0', grade: 0 };
    return { id: `g${g}`, label: `G${g}`, grade: g };
  }

  // แถวเกรดตามลำดับที่โชว์บนรูป (G4 → G3 → G2 → G1 → G0)
  function mainBands(cards) {
    const order = [];
    const map = new Map();
    sortMain(cards).forEach((card) => {
      const band = bandOf(card);
      if (!map.has(band.id)) {
        map.set(band.id, { ...band, count: 0, cards: [], trigger: false });
        order.push(band.id);
      }
      const row = map.get(band.id);
      row.count += 1;
      row.cards.push(card);
      if (isTrigger(card)) row.trigger = true;
    });
    return order.map((id) => {
      const row = map.get(id);
      if (row.id === 'g0' && row.trigger) row.label = 'G0 · Trigger';
      return row;
    });
  }

  function clampQty(qty) {
    const n = Math.floor(Number(qty) || 0);
    if (n < 1) return 1;
    if (n > 99) return 99;
    return n;
  }

  function parseDeckLine(line) {
    const s = String(line || '').trim().replace(/[×＊*]/g, 'x').replace(/\s+/g, ' ');
    if (!s) return null;
    const codeRe = '([A-Za-z0-9]+(?:-[A-Za-z0-9]+)*\\d*\\/?[A-Za-z0-9-]+)';
    let match = s.match(new RegExp(`^(\\d+)\\s*x\\s*${codeRe}$`, 'i'));
    if (match && match[2].includes('/')) return { code: normalizeCode(match[2]), qty: clampQty(match[1]) };
    match = s.match(new RegExp(`^${codeRe}\\s*x\\s*(\\d+)$`, 'i'));
    if (match && match[1].includes('/')) return { code: normalizeCode(match[1]), qty: clampQty(match[2]) };
    match = s.match(new RegExp(`^(\\d+)\\s+${codeRe}$`, 'i'));
    if (match && match[2].includes('/')) return { code: normalizeCode(match[2]), qty: clampQty(match[1]) };
    match = s.match(new RegExp(`^${codeRe}$`, 'i'));
    if (match && match[1].includes('/')) return { code: normalizeCode(match[1]), qty: 1 };
    return null;
  }

  // ลิสต์เด็ค หรือรหัส DeckLog ทั้งก้อน (ไม่มีเครื่องหมาย /)
  function parseDeckText(text) {
    const raw = String(text || '').replace(/\r/g, '').trim();
    if (!raw) return { items: [], skipped: [], decklog: null };
    if (!raw.includes('\n') && /^[A-Za-z0-9]{4,10}$/.test(raw)) {
      return { items: [], skipped: [], decklog: raw.toUpperCase() };
    }
    const merged = [];
    const skipped = [];
    raw.split('\n').forEach((line0) => {
      const line = line0.trim();
      if (!line || line.startsWith('#') || line.startsWith('//')) return;
      const parsed = parseDeckLine(line);
      if (!parsed || !eraOf(parsed.code)) {
        skipped.push(line);
        return;
      }
      const found = merged.find((item) => item.code === parsed.code);
      if (found) found.qty = clampQty(found.qty + parsed.qty);
      else merged.push(parsed);
    });
    return { items: merged, skipped, decklog: null };
  }

  function isBasePrint(code) {
    const tail = normalizeCode(code).split('/')[1] || '';
    return /^\d+(EN)?$/.test(tail);
  }

  // นำเข้าเด็ค: ค่า gZone ที่ยังไม่ล็อก ไม่ถือว่าผู้ใช้ปิดโซน
  function importGZone(card) {
    if (!card || typeof card !== 'object') return false;
    if (card.gLock) return card.gZone === true;
    const probe = { ...card };
    if (probe.gZone !== true) delete probe.gZone;
    return isGZone(probe);
  }

  function applyEnrich(item, info) {
    const next = { ...(item || {}) };
    const source = info || {};
    next.name = source.name || next.name;
    if (source.grade != null) next.grade = source.grade;
    if (source.kind != null) next.kind = source.kind;
    next.trigger = source.trigger != null ? !!source.trigger : !!next.trigger;
    if (source.file) next.file = source.file;
    if (source.lang) next.lang = source.lang;
    next.era = source.era || next.era;
    next.eraLabel = source.eraLabel || next.eraLabel;
    if (source.rare) next.rare = source.rare;
    if (!next.gLock) {
      next.gZone = importGZone({
        code: next.code,
        grade: next.grade,
        kind: next.kind,
        era: next.era,
        type: source.type || '',
        category: source.category || '',
        gZone: source.gZone === true ? true : undefined,
      });
      if (next.gZone) next.hero = false;
    }
    return next;
  }

  const ENRICH_LIMIT = 6;

  function mapLimit(items, limit, worker) {
    const list = Array.isArray(items) ? items : [];
    const cap = Math.max(1, Math.floor(Number(limit) || 1));
    const results = new Array(list.length);
    let cursor = 0;
    let running = 0;
    return new Promise((resolve, reject) => {
      if (!list.length) { resolve(results); return; }
      let settled = 0;
      const pump = () => {
        while (running < cap && cursor < list.length) {
          const index = cursor;
          cursor += 1;
          running += 1;
          Promise.resolve()
            .then(() => worker(list[index], index))
            .then((value) => {
              results[index] = value;
              running -= 1;
              settled += 1;
              if (settled === list.length) resolve(results);
              else pump();
            }, (error) => {
              running -= 1;
              reject(error);
            });
        }
      };
      pump();
    });
  }

  function isRetryableStatus(status) {
    return status === 429 || status === 502 || status === 503 || status === 504 || status === 0;
  }

  // attempts = 1 ครั้งแรก + retry อีก 3 ครั้ง, หน่วง 400 / 900 / 1800 มิลลิวินาที
  async function withRetry(run, options) {
    const opts = options || {};
    const attempts = opts.attempts || 4;
    const waits = opts.waits || [400, 900, 1800];
    const sleep = opts.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    const jitter = opts.jitter || ((ms) => ms + Math.floor(Math.random() * 180));
    let last = { retry: true, status: 0 };
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        const result = await run(attempt);
        if (!result || !result.retry) return result;
        last = result;
      } catch (error) {
        last = { retry: true, status: 0, error };
      }
      if (attempt < attempts - 1) await sleep(jitter(waits[Math.min(attempt, waits.length - 1)]));
    }
    return last;
  }

  function formatDeckList(cards) {
    return (cards || [])
      .filter((card) => card && card.code)
      .map((card) => `${clampQty(card.qty)}x ${normalizeCode(card.code)}`)
      .join('\n');
  }

  const BULK_MAX_PAGES = 9;
  const BULK_COVER_DEFAULT = 12;
  const BULK_PER_PAGE_DEFAULT = 28;

  function clampCoverCount(value) {
    const n = Math.floor(Number(value));
    if (!Number.isFinite(n) || n <= 0) return BULK_COVER_DEFAULT;
    return Math.max(8, Math.min(20, n));
  }

  function clampDensity(value) {
    const n = Math.floor(Number(value));
    if (!Number.isFinite(n) || n <= 0) return BULK_PER_PAGE_DEFAULT;
    return Math.max(16, Math.min(60, n));
  }

  function rarityRank(card) {
    const rare = String((card && card.rare) || '').toUpperCase();
    const order = ['SCR', 'SEC', 'SNR', 'SP', 'ORR', 'SVR', 'VR', 'GR', 'RRR', 'OR', 'SR', 'RR', 'R', 'C', 'TD'];
    for (let i = 0; i < order.length; i += 1) {
      if (rare.includes(order[i])) return order.length - i;
    }
    return 0;
  }

  function setHead(card) {
    const parsed = parseSet(card && card.code);
    return parsed ? parsed.head : '';
  }

  function setSpan(cards) {
    const tags = [];
    (cards || []).forEach((card) => {
      const tag = setHead(card);
      if (tag && tags[tags.length - 1] !== tag) tags.push(tag);
    });
    if (!tags.length) return '';
    if (tags.length === 1) return tags[0];
    return `${tags[0]} → ${tags[tags.length - 1]}`;
  }

  function zoneSpan(cards) {
    const tags = [];
    (cards || []).forEach((card) => {
      const tag = isGZone(card) ? 'G-Zone' : bandOf(card).label;
      if (tags[tags.length - 1] !== tag) tags.push(tag);
    });
    if (!tags.length) return '';
    if (tags.length === 1) return tags[0];
    return `${tags[0]} → ${tags[tags.length - 1]}`;
  }

  // ใบที่ปักมาก่อน แล้วเติม G-Zone → เกรดสูง → แรร์สูง จนครบจำนวนหน้าปก
  function pickHighlights(cards, coverCount) {
    const list = (cards || []).filter(Boolean);
    const target = clampCoverCount(coverCount);
    const pinned = list.filter((card) => card.hero || card.highlight);
    const rest = list.filter((card) => !card.hero && !card.highlight);
    rest.sort((a, b) => {
      const za = isGZone(a) ? 1 : 0;
      const zb = isGZone(b) ? 1 : 0;
      if (za !== zb) return zb - za;
      const ga = gradeNumber(a);
      const gb = gradeNumber(b);
      if ((ga == null ? -1 : ga) !== (gb == null ? -1 : gb)) return (gb == null ? -1 : gb) - (ga == null ? -1 : ga);
      const ra = rarityRank(a);
      const rb = rarityRank(b);
      if (ra !== rb) return rb - ra;
      return compareCode(a && a.code, b && b.code);
    });
    const limit = Math.min(20, Math.max(target, Math.min(pinned.length, 20)));
    const out = pinned.slice(0, 20);
    rest.forEach((card) => {
      if (out.length < limit) out.push(card);
    });
    return out.slice(0, limit);
  }

  function catalogLabel(cards) {
    const qty = (cards || []).reduce((sum, card) => sum + (Number(card && card.qty) || 0), 0);
    const kinds = (cards || []).filter(Boolean).length;
    return `รวม ${qty.toLocaleString('en-US')} ใบ · ${kinds.toLocaleString('en-US')} แบบ`;
  }

  // แบ่งการ์ดตามชุดที่ออก (1 ชุด = 1 รูป) และเรียงแถวเกรดภายในชุด: เกรด 0 → เกรด 1 → เกรด 2 → เกรด 3 → เกรด 4
  function setGradeBands(cards) {
    const groups = new Map();
    (cards || []).filter(Boolean).forEach((card) => {
      const g = gradeNumber(card);
      let key;
      let label;
      let order;
      if (g == null) {
        key = 'other';
        label = 'อื่นๆ';
        order = 99;
      } else if (g >= 4) {
        key = 'g4';
        label = 'เกรด 4';
        order = 4;
      } else if (g <= 0) {
        key = 'g0';
        label = 'เกรด 0';
        order = 0;
      } else {
        key = `g${g}`;
        label = `เกรด ${g}`;
        order = g;
      }
      if (!groups.has(key)) groups.set(key, { id: key, label, grade: g, order, cards: [] });
      groups.get(key).cards.push(card);
    });
    return [...groups.values()]
      .sort((a, b) => a.order - b.order)
      .map((band) => {
        band.cards.sort((a, b) => {
          const ta = isTrigger(a) ? 1 : 0;
          const tb = isTrigger(b) ? 1 : 0;
          if (ta !== tb) return ta - tb;
          return compareSet(a, b);
        });
        return {
          id: band.id,
          label: band.label,
          grade: band.grade,
          count: band.cards.length,
          cards: band.cards,
        };
      });
  }

  function planSetPages(options) {
    const opts = options || {};
    const cards = Array.isArray(opts.cards) ? opts.cards.filter(Boolean) : [];
    const bySet = new Map();
    cards.forEach((card) => {
      const head = setHead(card) || 'OTHER';
      if (!bySet.has(head)) bySet.set(head, { setCode: head, sample: card, cards: [] });
      bySet.get(head).cards.push(card);
    });
    const sortedSets = [...bySet.values()].sort((a, b) => compareSetOnly(a.sample, b.sample));
    const pages = sortedSets.map((entry) => {
      const bands = setGradeBands(entry.cards);
      const ordered = bands.flatMap((band) => band.cards);
      const totalQty = ordered.reduce((sum, card) => sum + (Number(card.qty) || 0), 0);
      return {
        kind: 'set',
        setCode: entry.setCode,
        label: entry.setCode,
        bands,
        cards: ordered,
        totalQty,
        cardCount: ordered.length,
        countLabel: `${totalQty.toLocaleString('en-US')} ใบ · ${ordered.length.toLocaleString('en-US')} แบบ`,
      };
    });
    pages.forEach((page, index) => {
      page.page = index + 1;
      page.total = pages.length;
      page.badge = `${index + 1}/${pages.length}`;
    });
    return { pages };
  }

  // จัดแถวหัวข้อแบบวางข้างกันได้ (shelf packing) เพื่อใช้พื้นที่ด้านขวาให้คุ้มค่าและทำให้การ์ดใหญ่ขึ้น
  function layoutPackedBands(bands, cardW, areaW, gap, cardLabelH, rowLabelH) {
    const cardH = cardHeight(cardW);
    const groupGap = Math.max(gap * 2, 18);
    const shelfGap = Math.max(gap + 4, 12);
    const laid = [];
    let curY = 0;
    let shelfX = 0;
    let shelfH = 0;
    let maxW = 0;

    const flushShelf = () => {
      if (shelfH > 0) {
        curY += shelfH + shelfGap;
        shelfX = 0;
        shelfH = 0;
      }
    };

    for (let i = 0; i < bands.length; i += 1) {
      const band = bands[i];
      const count = Math.max(1, band.count);
      const naturalW = count * cardW + (count - 1) * gap;
      const minLabelW = band.label ? Math.min(areaW, Math.max(cardW, Math.min(140, band.label.length * 9 + 16))) : cardW;
      const labelH = band.label ? rowLabelH : 0;

      // ถ้าเป็นแถวเดี่ยวและวางต่อด้านขวาของชั้นปัจจุบันได้ → วางข้างกัน
      const singleBoxW = Math.max(naturalW, minLabelW);
      if (shelfH > 0 && naturalW <= areaW + 0.5 && shelfX + groupGap + singleBoxW <= areaW + 0.5) {
        const x = shelfX + groupGap;
        const gridH = labelH + cardH + cardLabelH;
        laid.push({
          id: band.id || band.label || String(i),
          label: band.label || '',
          grade: band.grade,
          count,
          cols: count,
          rows: 1,
          cardW,
          cardH,
          gap,
          x,
          y: curY,
          gridW: naturalW,
          boxW: singleBoxW,
          gridH,
          rowLabelH: labelH,
        });
        shelfX = x + singleBoxW;
        shelfH = Math.max(shelfH, gridH);
        maxW = Math.max(maxW, shelfX);
        continue;
      }

      flushShelf();
      let cols = count;
      while (cols > 1 && cols * cardW + (cols - 1) * gap > areaW + 0.5) cols -= 1;
      const gridW = cols * cardW + (cols - 1) * gap;
      if (gridW > areaW + 0.5) return null;
      const rows = Math.ceil(count / cols);
      const boxW = rows === 1 ? Math.max(gridW, minLabelW) : gridW;
      const gridH = labelH + rows * (cardH + cardLabelH) + Math.max(0, rows - 1) * gap;
      laid.push({
        id: band.id || band.label || String(i),
        label: band.label || '',
        grade: band.grade,
        count,
        cols,
        rows,
        cardW,
        cardH,
        gap,
        x: 0,
        y: curY,
        gridW,
        boxW,
        gridH,
        rowLabelH: labelH,
      });
      maxW = Math.max(maxW, boxW);
      if (rows > 1) {
        curY += gridH + shelfGap;
        shelfX = 0;
        shelfH = 0;
      } else {
        shelfX = boxW;
        shelfH = gridH;
      }
    }

    const totalH = shelfH > 0 ? curY + shelfH : Math.max(0, curY - shelfGap);
    return {
      bands: laid,
      gridW: maxW,
      gridH: totalH,
      cardW,
      cardH,
      cols: laid.length ? laid[0].cols : 0,
      rows: laid.reduce((sum, b) => sum + b.rows, 0),
    };
  }

  function computeSetLayout({
    bands: bandInput = [],
    areaW,
    areaH = 0,
    fixedHeight = false,
    gap = 10,
    labelH = 0,
    presetId = 'square',
  } = {}) {
    const bands = (bandInput || []).filter((band) => band && band.count > 0);
    const rowLabelH = presetId === 'landscape' ? 20 : 24;
    if (!bands.length || areaW < 16) return emptyMain();
    const fixed = !!fixedHeight;
    const maxCardW = 160;
    if (!fixed) {
      const laid = layoutPackedBands(bands, Math.min(maxCardW, Math.max(60, Math.floor(areaW / 8))), areaW, gap, labelH, rowLabelH);
      return laid || emptyMain();
    }
    const attempts = [
      { rowLabelH, gap, minW: 22 },
      { rowLabelH: 18, gap: Math.min(gap, 6), minW: 18 },
      { rowLabelH: 0, gap: 4, minW: 14 },
    ];
    let last = null;
    for (let a = 0; a < attempts.length; a += 1) {
      const attempt = attempts[a];
      for (let cardW = maxCardW; cardW >= attempt.minW; cardW -= 2) {
        const laid = layoutPackedBands(bands, cardW, areaW, attempt.gap, labelH, attempt.rowLabelH);
        if (!laid) continue;
        last = laid;
        if (laid.gridH <= areaH + 1) return laid;
      }
    }
    return last || emptyMain();
  }

  function gradeLabelOf(card) {
    if (isGZone(card)) return 'G-Zone';
    const g = gradeNumber(card);
    if (g == null) return 'อื่นๆ';
    return `เกรด ${g}`;
  }

  // จัดกลุ่มการ์ดในแผ่นขายเหมาเป็นแถวมีหัวข้อ (ใส่ได้หลายชุดใน 1 รูป)
  function bulkPageBands(cards, sort) {
    const mode = sortModeOf(sort);
    const out = [];
    (cards || []).filter(Boolean).forEach((card) => {
      let key;
      let label;
      if (mode === 'set-grade') {
        const set = setHead(card) || 'อื่นๆ';
        const gl = gradeLabelOf(card);
        key = `${set}::${gl}`;
        label = `${set} · ${gl}`;
      } else if (mode === 'set') {
        const set = setHead(card) || 'อื่นๆ';
        key = set;
        label = set;
      } else if (mode === 'grade') {
        const gl = gradeLabelOf(card);
        key = gl;
        label = gl;
      } else {
        const set = setHead(card) || 'รายการ';
        key = set;
        label = set;
      }
      const prev = out[out.length - 1];
      if (prev && prev.id === key) {
        prev.cards.push(card);
        prev.count += 1;
      } else {
        out.push({ id: key, label, count: 1, cards: [card] });
      }
    });
    return out;
  }

  // หน้า 1 คือปกไฮไลต์ (เลือกปิดได้ด้วย includeCover: false) ที่เหลือคือแผ่นรายการ รวมไม่เกิน 9 แผ่นของ Shopee
  function planBulkPages(options) {
    const opts = options || {};
    const cards = Array.isArray(opts.cards) ? opts.cards.filter(Boolean) : [];
    const sort = sortModeOf(opts.sort);
    const includeCover = opts.includeCover !== false;
    const ordered = bulkSequence(cards, sort);
    const requested = clampDensity(opts.perPage);
    let perPage = requested;
    const maxLists = includeCover ? BULK_MAX_PAGES - 1 : BULK_MAX_PAGES;
    let warning = '';
    if (ordered.length > perPage * maxLists) {
      perPage = Math.ceil(ordered.length / maxLists);
      warning = `รายการ ${ordered.length.toLocaleString('en-US')} แบบเกิน ${BULK_MAX_PAGES} แผ่นของ Shopee จึงเพิ่มเป็น ${perPage} แบบต่อแผ่น`;
    }
    const pages = [];
    if (cards.length) {
      if (includeCover) {
        const coverCards = pickHighlights(cards, opts.coverCount);
        if (sort !== 'grade') coverCards.sort(compareByMode(sort));
        pages.push({ kind: 'cover', cards: coverCards, label: 'ไฮไลต์' });
      }
      for (let index = 0; index < ordered.length; index += perPage) {
        const slice = ordered.slice(index, index + perPage);
        const span = (sort === 'set' || sort === 'set-grade') ? setSpan(slice) : sort === 'input' ? 'ลำดับที่ใส่' : zoneSpan(slice);
        pages.push({ kind: 'list', cards: slice, label: span, zoneLabel: span });
      }
    }
    pages.forEach((page, index) => {
      page.page = index + 1;
      page.total = pages.length;
      page.badge = `${index + 1}/${pages.length}`;
    });
    const custom = String(opts.totalText == null ? '' : opts.totalText).trim();
    const catalog = catalogLabel(cards);
    return {
      pages,
      perPage,
      includeCover,
      coverCount: includeCover && pages[0] ? pages[0].cards.length : 0,
      warning,
      countLabel: custom || catalog,
      catalogLabel: catalog,
      totalText: custom,
    };
  }

  function emptyMain() {
    return { bands: [], gridW: 0, gridH: 0, cardW: 0, cardH: 0, cols: 0, rows: 0 };
  }

  function cardHeight(cardW) {
    return Math.max(1, Math.floor(cardW / CARD_RATIO));
  }

  // วางแถวเกรดในความกว้างที่กำหนด — คืน null ถ้ารหัสกว้างเกินกรอบ
  function layoutBands(bands, cardW, areaW, gap, cardLabelH, rowLabelH) {
    const cardH = cardHeight(cardW);
    const laid = [];
    let totalH = 0;
    let maxW = 0;
    for (let i = 0; i < bands.length; i += 1) {
      const band = bands[i];
      let cols = Math.max(1, band.count);
      while (cols > 1 && cols * cardW + (cols - 1) * gap > areaW + 0.5) cols -= 1;
      const gridW = cols * cardW + (cols - 1) * gap;
      if (gridW > areaW + 0.5) return null;
      const rows = Math.ceil(band.count / cols);
      const labelH = band.label ? rowLabelH : 0;
      const gridH = labelH + rows * (cardH + cardLabelH) + Math.max(0, rows - 1) * gap;
      laid.push({
        id: band.id || band.label || String(i),
        label: band.label || '',
        grade: band.grade,
        count: band.count,
        cols,
        rows,
        cardW,
        cardH,
        gap,
        gridW,
        gridH,
        rowLabelH: labelH,
      });
      if (i > 0) totalH += gap;
      totalH += gridH;
      maxW = Math.max(maxW, gridW);
    }
    return {
      bands: laid,
      gridW: maxW,
      gridH: totalH,
      cardW,
      cardH,
      cols: laid.length ? laid[0].cols : 0,
      rows: laid.reduce((sum, band) => sum + band.rows, 0),
    };
  }

  function fitBands(bands, areaW, areaH, fixed, gap, cardLabelH, rowLabelH, maxCardW) {
    if (!bands.length || areaW < 16) return emptyMain();
    const widest = Math.max(...bands.map((band) => band.count));
    const attempts = [
      { rowLabelH, gap, minW: 22 },
      { rowLabelH: 0, gap, minW: 18 },
      { rowLabelH: 0, gap: 4, minW: 14 },
    ];
    let last = null;
    for (let a = 0; a < attempts.length; a += 1) {
      const attempt = attempts[a];
      const colsGuess = Math.min(widest, 8);
      let start = Math.floor((areaW - Math.max(0, colsGuess - 1) * attempt.gap) / colsGuess);
      if (maxCardW) start = Math.min(start, maxCardW);
      start = Math.min(start, 240);
      if (!fixed) {
        const laid = layoutBands(bands, Math.max(36, Math.min(start, maxCardW || 150)), areaW, attempt.gap, cardLabelH, attempt.rowLabelH);
        if (laid) return laid;
        continue;
      }
      const byRows = Math.max(1, bands.length);
      const byH = Math.floor(((areaH - byRows * attempt.rowLabelH - (byRows - 1) * attempt.gap) / byRows - cardLabelH) * CARD_RATIO);
      if (Number.isFinite(byH)) start = Math.min(start, Math.max(byH, attempt.minW));
      for (let cardW = start; cardW >= attempt.minW; cardW -= 2) {
        const laid = layoutBands(bands, cardW, areaW, attempt.gap, cardLabelH, attempt.rowLabelH);
        if (!laid) continue;
        last = laid;
        if (laid.gridH <= areaH + 1) return laid;
      }
    }
    return last || emptyMain();
  }

  function heroColumnCount(count) {
    if (count <= 1) return 1;
    if (count === 2) return 2;
    if (count <= 4) return 2;
    return 3;
  }

  function heroCaptionSpec(count, presetId) {
    const land = presetId === 'landscape';
    const lines = count <= 1 ? 2 : 1;
    const nameSize = count <= 1 ? (land ? 16 : 22) : count === 2 ? (land ? 12 : 14) : (land ? 11 : 12);
    const topGap = count <= 1 ? 8 : 4;
    const barH = count <= 2 ? (count === 1 ? 3 : 2) : 0;
    const barGap = barH ? 4 : 0;
    const nameH = topGap + lines * (nameSize + 3) + barGap + barH + 2;
    return { lines, nameSize, nameH, topGap, barH, barGap };
  }

  function heroBlockFraction(presetId, count, solo) {
    if (solo) {
      if (count <= 1) return 0.52;
      if (count === 2) return 0.72;
      return 0.84;
    }
    const land = presetId === 'landscape';
    if (count <= 1) return land ? 0.34 : 0.40;
    if (count === 2) return land ? 0.46 : 0.50;
    return land ? 0.42 : 0.46;
  }

  function measureHero(count, cardW, spec, gap, cols) {
    const rows = Math.ceil(count / cols);
    const cardH = cardHeight(cardW);
    const gridW = cols * cardW + Math.max(0, cols - 1) * gap;
    const gridH = rows * (cardH + spec.nameH) + Math.max(0, rows - 1) * gap;
    return { count, cols, rows, cardW, cardH, gap, gridW, gridH, spec, nameH: spec.nameH };
  }

  function heroWidthCap(presetId, count, areaW, areaH, fixed, spec, solo) {
    const cols = heroColumnCount(count);
    const rows = Math.ceil(count / cols);
    const gap = count >= 4 ? 8 : 10;
    const blockW = areaW * heroBlockFraction(presetId, count, solo);
    const byW = Math.floor((blockW - (cols - 1) * gap) / cols);
    if (!fixed) return { cap: Math.max(32, byW), cols, gap };
    const byH = Math.floor(((areaH - rows * spec.nameH - Math.max(0, rows - 1) * gap - 4) / rows) * CARD_RATIO);
    return { cap: Math.max(32, Math.min(byW, byH)), cols, gap };
  }

  function layoutGZone(count, areaW, maxBandH, fixed, cardLabelH) {
    if (count <= 0) return null;
    const titleH = 22;
    const padIn = 8;
    if (!fixed) {
      const cols = Math.min(count, 10);
      const gap = 8;
      const cardW = Math.max(36, Math.min(140, Math.floor((areaW - (cols - 1) * gap) / cols)));
      const laid = layoutBands([{ id: 'g', label: '', count }], cardW, areaW, gap, cardLabelH, 0);
      if (!laid) return null;
      return { ...laid, titleH, bandH: laid.gridH + titleH + padIn, label: 'G-ZONE' };
    }
    const innerH = Math.max(36, maxBandH - titleH - padIn);
    let best = null;
    const maxCols = Math.min(count, 12);
    for (let cols = 1; cols <= maxCols; cols += 1) {
      const rows = Math.ceil(count / cols);
      const gap = cols >= 8 ? 6 : 8;
      const maxW = (areaW - (cols - 1) * gap) / cols;
      const maxH = (innerH - (rows - 1) * gap) / rows - cardLabelH;
      if (maxW < 16 || maxH < 16) continue;
      const cardW = Math.floor(Math.min(maxW, maxH * CARD_RATIO, 170));
      if (cardW < 16) continue;
      const laid = layoutBands([{ id: 'g', label: '', count }], cardW, areaW, gap, cardLabelH, 0);
      if (!laid || laid.gridH > innerH + 1) continue;
      if (!best || cardW > best.cardW) {
        best = { ...laid, titleH, bandH: laid.gridH + titleH + padIn, label: 'G-ZONE' };
      }
    }
    return best;
  }

  function gzoneBudget(presetId, areaH) {
    if (!(areaH > 0)) return 0;
    const frac = presetId === 'landscape' ? 0.36 : 0.30;
    return Math.max(presetId === 'landscape' ? 78 : 108, Math.min(Math.floor(areaH * frac), presetId === 'landscape' ? 160 : 240));
  }

  // เลย์เอาต์ทั้งใบ: Hero ซ้าย, เด็คหลักเรียงเกรดขวา, แถบ G-Zone เฉพาะเมื่อมีใบในโซนนั้น
  function computeVgLayout({
    heroCount = 0,
    mainCount = 0,
    mainBands: bandInput = null,
    gCount = 0,
    areaW,
    areaH = 0,
    fixedHeight = false,
    gap = 10,
    labelH = 0,
    presetId = 'square',
  } = {}) {
    const heroes = Math.max(0, Math.floor(Number(heroCount) || 0));
    const gUnits = Math.max(0, Math.floor(Number(gCount) || 0));
    const bands = (bandInput && bandInput.length)
      ? bandInput.filter((band) => band && band.count > 0)
      : (mainCount > 0 ? [{ id: 'main', label: '', count: Math.floor(Number(mainCount) || 0) }] : []);
    const mains = bands.reduce((sum, band) => sum + band.count, 0);
    const rowLabelH = bands.some((band) => band.label) ? (presetId === 'landscape' ? 14 : 16) : 0;
    const fixed = !!fixedHeight;
    const gGap = gUnits > 0 ? (presetId === 'landscape' ? 8 : 12) : 0;

    let gzone = null;
    let upperH = fixed ? areaH : 0;
    if (gUnits > 0 && fixed) {
      const budget = Math.min(gzoneBudget(presetId, areaH), Math.max(70, areaH - 90));
      gzone = layoutGZone(gUnits, areaW, budget, true, labelH);
      upperH = Math.max(72, areaH - (gzone ? gzone.bandH : budget) - gGap);
    } else if (gUnits > 0) {
      gzone = layoutGZone(gUnits, areaW, 0, false, labelH);
    }

    const pack = (mode, hero, main) => ({
      mode,
      gutter: hero && main && main.gridH >= 0 && mains > 0 ? (presetId === 'landscape' ? 14 : 18) : 0,
      hero,
      main: main || emptyMain(),
      gzone,
      gzoneGap: gGap,
      upperH: fixed ? upperH : Math.max(hero ? hero.gridH : 0, main ? main.gridH : 0),
    });

    if (heroes <= 0 && mains <= 0) {
      return pack(gUnits > 0 ? 'gzone' : 'empty', null, emptyMain());
    }

    if (heroes <= 0) {
      const main = fitBands(bands, areaW, fixed ? upperH : 0, fixed, gap, labelH, rowLabelH);
      return pack('full', null, main);
    }

    const spec = heroCaptionSpec(heroes, presetId);
    const solo = mains <= 0;
    const sized = heroWidthCap(presetId, heroes, areaW, fixed ? upperH : 0, fixed, spec, solo);
    const gutter = solo ? 0 : (presetId === 'landscape' ? 14 : 18);
    let fallback = null;
    let chosen = null;
    for (let cardW = sized.cap; cardW >= 24; cardW -= 2) {
      const hero = measureHero(heroes, cardW, spec, sized.gap, sized.cols);
      if (hero.gridW > areaW + 0.5) continue;
      if (fixed && hero.gridH > upperH + 1) continue;
      const mainW = solo ? areaW : areaW - hero.gridW - gutter;
      if (!solo && mainW < 40) continue;
      const main = solo
        ? emptyMain()
        : fitBands(bands, mainW, fixed ? upperH : 0, fixed, gap, labelH, rowLabelH, Math.max(20, cardW - 2));
      if (!solo && fixed && main.gridH > upperH + 1) continue;
      const candidate = { hero, main };
      if (!fallback) fallback = candidate;
      chosen = candidate;
      break;
    }
    const best = chosen || fallback || {
      hero: measureHero(heroes, 28, spec, sized.gap, sized.cols),
      main: solo ? emptyMain() : fitBands(bands, Math.max(40, Math.floor(areaW * 0.45)), fixed ? upperH : 0, fixed, gap, labelH, 0, 26),
    };
    return pack(solo ? 'heroes' : 'split', best.hero, best.main);
  }

  function contentFrame(preset, { note = false, showCode = false } = {}) {
    const width = preset.width;
    const pad = width >= 1200 ? 28 : 32;
    const headH = preset.id === 'landscape' ? 78 : 98;
    const footH = note ? (preset.id === 'landscape' ? 44 : 52) : Math.min(pad, 28);
    const labelH = showCode ? 16 : 0;
    const fixedHeight = preset.height > 0;
    const areaW = width - pad * 2;
    const areaH = fixedHeight ? Math.max(100, preset.height - headH - footH) : 0;
    return {
      width,
      pad,
      headH,
      footH,
      labelH,
      areaW,
      areaH,
      fixedHeight,
      gap: preset.id === 'landscape' ? 8 : 10,
    };
  }

  const api = {
    CARD_RATIO,
    PRESETS,
    ERA_LABELS,
    CLANS,
    NATIONS,
    normalizeCode,
    stripLangSuffix,
    queryCodeForLang,
    sameCardCode,
    codeMatchRank,
    parseSet,
    eraOf,
    eraLabel,
    inferEra,
    regulationForEra,
    isTrigger,
    isGZone,
    compareMain,
    sortMain,
    splitDeck,
    arrangeDeck,
    orderedCards: bulkSequence,
    mainBands,
    parseDeckLine,
    parseDeckText,
    isBasePrint,
    clampQty,
    contentFrame,
    computeVgLayout,
    importGZone,
    applyEnrich,
    mapLimit,
    withRetry,
    isRetryableStatus,
    ENRICH_LIMIT,
    formatDeckList,
    planBulkPages,
    bulkPageBands,
    planSetPages,
    computeSetLayout,
    BULK_MAX_PAGES,
    BULK_COVER_DEFAULT,
    BULK_PER_PAGE_DEFAULT,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VgCore = api;
})(typeof window !== 'undefined' ? window : globalThis);

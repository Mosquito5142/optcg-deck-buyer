// แคตตาล็อกการ์ดทั้งหมดจาก optcgapi + ค้นหา + แนะนำการ์ดที่เข้ากับเด็คอัตโนมัติ (ฟังก์ชันค้นหา/แนะนำเป็นฟังก์ชันบริสุทธิ์ เทสได้)
(function (root) {
  'use strict';

  const API = 'https://optcgapi.com/api';
  const CACHE_KEY = 'optcg-deck-buyer.catalog.v1';
  const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 ชั่วโมง

  function splitColors(raw) {
    return String(raw || '').split(/[\s/,]+/).map((s) => s.trim()).filter(Boolean);
  }

  function splitSubTypes(raw) {
    return String(raw || '').split(/\s*\/\s*/).map((s) => s.trim()).filter(Boolean);
  }

  function setOf(code) {
    return String(code || '').split('-')[0].toUpperCase();
  }

  // รวมรายการดิบจาก optcgapi (sets + st + promos) ให้เหลือ 1 รายการต่อรหัสการ์ด (เลือกใบหลักที่มีรูปก่อน)
  function normalizeCatalog(rawList) {
    const map = new Map();
    for (const c of (rawList || [])) {
      const code = String(c && c.card_set_id || '').trim().toUpperCase();
      if (!code) continue;
      const isBase = String(c.card_image_id || '').trim().toUpperCase() === code;
      const hasImg = !!c.card_image;
      const prev = map.get(code);
      if (prev) {
        const better = (isBase && !prev._isBase) || (isBase === prev._isBase && hasImg && !prev.image);
        if (!better) continue;
      }
      const rawCost = c.card_cost;
      const cost = rawCost !== null && rawCost !== undefined && rawCost !== '' && Number.isFinite(Number(rawCost))
        ? Number(rawCost) : null;
      map.set(code, {
        code,
        name: c.card_name || code,
        rarity: c.rarity || '',
        type: c.card_type || '',
        colors: splitColors(c.card_color),
        cost,
        subTypes: splitSubTypes(c.sub_types),
        image: c.card_image || '',
        _isBase: isBase,
      });
    }
    return [...map.values()].map(({ _isBase, ...item }) => item);
  }

  // ค้นหาการ์ดด้วยข้อความ (ชื่อ / รหัส / เผ่า / ชุด) + ตัวกรอง สี, ประเภท
  function searchCatalog(catalog, { query = '', color = '', type = '', limit = 40 } = {}) {
    const terms = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    const out = [];
    for (const c of (catalog || [])) {
      if (color && !c.colors.some((x) => x.toLowerCase() === color.toLowerCase())) continue;
      if (type && c.type.toLowerCase() !== type.toLowerCase()) continue;
      let score = 0;
      if (terms.length > 0) {
        const hay = `${c.code} ${c.name} ${c.subTypes.join(' ')} ${c.colors.join(' ')} ${c.type}`.toLowerCase();
        let matched = true;
        for (const t of terms) {
          if (!hay.includes(t)) { matched = false; break; }
          if (c.code.toLowerCase() === t) score += 100;
          else if (c.code.toLowerCase().startsWith(t)) score += 50;
          else if (c.name.toLowerCase().startsWith(t)) score += 30;
          else if (c.name.toLowerCase().includes(t)) score += 15;
          else score += 8;
        }
        if (!matched) continue;
      }
      out.push({ card: c, score });
    }
    out.sort((a, b) => b.score - a.score || a.card.code.localeCompare(b.card.code));
    return out.slice(0, limit).map((x) => x.card);
  }

  // คาดเดา/แนะนำการ์ดที่เข้ากับเด็คปัจจุบัน จาก Leader, สี, เผ่า (Sub-type), และชุดของการ์ดที่ใส่ไปแล้ว
  function suggestCards(catalog, currentItems, { limit = 24 } = {}) {
    const byCode = new Map((catalog || []).map((c) => [c.code, c]));
    const inDeckQty = new Map();
    for (const item of (currentItems || [])) {
      const code = String(item.code || '').toUpperCase();
      inDeckQty.set(code, (inDeckQty.get(code) || 0) + (Number(item.qty) || 0));
    }

    let leader = null;
    const colorWeights = new Map();
    const archetypeWeights = new Map();
    const setWeights = new Map();

    for (const [code, qty] of inDeckQty.entries()) {
      const c = byCode.get(code);
      if (!c) continue;
      if (c.type === 'Leader' && !leader) leader = c;
      const w = c.type === 'Leader' ? 6 : Math.min(qty, 4);
      for (const col of c.colors) colorWeights.set(col, (colorWeights.get(col) || 0) + w);
      for (const sub of c.subTypes) archetypeWeights.set(sub, (archetypeWeights.get(sub) || 0) + w);
      const set = setOf(c.code);
      setWeights.set(set, (setWeights.get(set) || 0) + (c.type === 'Leader' ? 4 : 1));
    }

    // ถ้ามี Leader แล้ว: จำกัดเฉพาะสีของ Leader (กฎจัดเด็ค OPTCG)
    const allowedColors = leader
      ? new Set(leader.colors)
      : new Set([...colorWeights.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => k));
    const topArchetypes = [...archetypeWeights.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([k]) => k);

    if (allowedColors.size === 0 && archetypeWeights.size === 0) {
      return { colors: [], archetypes: [], cards: [] };
    }

    const scored = [];
    for (const c of (catalog || [])) {
      if (inDeckQty.get(c.code) >= 4) continue; // ครบ 4 ใบแล้วไม่ต้องแนะนำ
      if (leader && c.type === 'Leader') continue; // มี Leader แล้ว
      const colorMatch = c.colors.some((col) => allowedColors.has(col));
      if (leader && !colorMatch) continue;

      let score = 0;
      const matchedSubs = [];
      for (const sub of c.subTypes) {
        const w = archetypeWeights.get(sub) || 0;
        if (w > 0) {
          score += 20 + Math.min(w * 4, 40);
          matchedSubs.push(sub);
        }
      }
      if (colorMatch) score += 10;
      const sw = setWeights.get(setOf(c.code)) || 0;
      if (sw > 0 && (matchedSubs.length > 0 || colorMatch)) score += Math.min(sw * 2, 12);
      if (inDeckQty.has(c.code)) score -= 8; // มีอยู่แล้วบางใบ ลดน้ำหนักลงหน่อยให้ใบใหม่เด่นกว่า
      if (score <= 0) continue;

      const reason = matchedSubs.length
        ? matchedSubs.slice(0, 2).join(' · ')
        : c.colors.filter((col) => allowedColors.has(col)).join('/');
      scored.push({ card: { ...c, reason }, score });
    }

    scored.sort((a, b) => b.score - a.score || (a.card.cost ?? 99) - (b.card.cost ?? 99) || a.card.code.localeCompare(b.card.code));
    return {
      colors: [...allowedColors],
      archetypes: topArchetypes,
      cards: scored.slice(0, limit).map((x) => x.card),
    };
  }

  let memCatalog = null;
  let inflight = null;

  async function loadCatalog(fetchImpl = fetch) {
    if (memCatalog) return memCatalog;
    try {
      const raw = JSON.parse(localStorage.getItem(CACHE_KEY));
      if (raw && Array.isArray(raw.items) && raw.items.length > 500 && Date.now() - raw.savedAt < CACHE_TTL) {
        memCatalog = raw.items;
        return memCatalog;
      }
    } catch (_) { /* ไม่มีแคช */ }

    if (!inflight) {
      inflight = Promise.all([
        fetchImpl(`${API}/allSetCards/`).then((r) => (r.ok ? r.json() : [])),
        fetchImpl(`${API}/allSTCards/`).then((r) => (r.ok ? r.json() : [])),
        fetchImpl(`${API}/allPromos/`).then((r) => (r.ok ? r.json() : [])),
      ]).then(([sets, sts, promos]) => {
        const items = normalizeCatalog([...(sets || []), ...(sts || []), ...(promos || [])]);
        memCatalog = items;
        try { localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), items })); } catch (_) { /* พื้นที่เต็ม ใช้ในแรมแทน */ }
        inflight = null;
        return items;
      }).catch((err) => {
        inflight = null;
        throw err;
      });
    }
    return inflight;
  }

  const api = { normalizeCatalog, searchCatalog, suggestCards, loadCatalog };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Catalog = api;
})(typeof window !== 'undefined' ? window : globalThis);

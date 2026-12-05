// ดึงชื่อ/rarity/รูปการ์ดจาก optcgapi.com (เปิด CORS เรียกจากเบราว์เซอร์ได้)
(function (root) {
  'use strict';

  const API = 'https://optcgapi.com/api';

  function normalizeCode(raw) {
    return String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
  }

  function endpointFor(code) {
    if (/^ST\d/.test(code)) return `${API}/decks/card/${code}/`;
    if (/^P-\d/.test(code)) return `${API}/promos/card/${code}/`;
    return `${API}/sets/card/${code}/`;
  }

  // รูปจากเกม OPTCGSim ในเครื่อง (ไม่มีลายน้ำ และมีการ์ดที่ optcgapi ไม่มีรูป)
  // แอปอยู่ที่ Downloads/optcg-deck-buyer ส่วนเกมอยู่ที่ Downloads/Builds_Windows
  const GAME_CARDS = '../Builds_Windows/OPTCGSim_Data/StreamingAssets/Cards';

  // รูปที่ติดมากับเว็บสำหรับใบที่ optcgapi ไม่มีรูป (คัดมาจากตัวเกม OPTCGSim)
  const BUNDLED_CARDS = new Set([
    'OP18-021', 'OP18-060', 'OP18-079',
    'P-004', 'P-006', 'P-014', 'P-017', 'P-035', 'P-040', 'P-049', 'P-051', 'P-052', 'P-067',
    'P-080', 'P-084', 'P-087', 'P-090', 'P-094', 'P-095', 'P-101', 'P-108', 'P-109', 'P-110',
    'P-114', 'P-115', 'P-116', 'P-118', 'P-120', 'P-121', 'P-122', 'P-123', 'P-124', 'P-125',
    'P-126', 'P-127', 'P-128', 'P-129', 'P-130', 'P-131', 'P-132', 'P-133', 'P-134', 'P-135',
    'P-137', 'P-138', 'P-141', 'P-142', 'P-143', 'P-144', 'P-145', 'P-146', 'P-149', 'P-150',
    'P-151', 'P-152', 'P-153', 'P-154', 'P-155', 'P-157', 'P-159', 'P-161', 'P-163', 'P-998',
    'P-999',
    'ST14-004', 'ST37-001', 'ST38-001',
  ]);

  function gameImage(code) {
    const set = code.split('-')[0];
    return `${GAME_CARDS}/${encodeURIComponent(set)}/${encodeURIComponent(code)}.jpg`;
  }

  function hasBundledImage(code) {
    return BUNDLED_CARDS.has(normalizeCode(code));
  }

  function bundledImage(code) {
    const c = normalizeCode(code);
    return BUNDLED_CARDS.has(c) ? `card-art/${encodeURIComponent(c)}.jpg` : null;
  }

  // คืน { name, rarity, image } หรือ null ถ้าไม่พบ; โยน error ถ้าเชื่อมต่อไม่ได้
  async function lookupCard(code) {
    const res = await fetch(endpointFor(code));
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`optcgapi ${res.status}`);
    const list = await res.json();
    if (!Array.isArray(list) || list.length === 0) return null;
    const base = list.find((c) => c.card_image_id === code && c.card_image)
      || list.find((c) => c.card_image_id === code)
      || list.find((c) => c.card_image)
      || list[0];
    const rawCost = base.card_cost;
    const cost = rawCost !== null && rawCost !== undefined && rawCost !== '' && Number.isFinite(Number(rawCost))
      ? Number(rawCost) : null;
    return {
      name: base.card_name || code,
      rarity: base.rarity || '',
      image: base.card_image || '',
      type: base.card_type || '',
      cost,
    };
  }

  // แปลงข้อความ deck list หลายรูปแบบเป็น [{ code, qty }]; บรรทัดที่อ่านไม่ได้ส่งกลับใน skipped
  // รองรับ: "4xOP01-016", "4 OP01-016", "OP01-016 x4", "OP01-016 ×4", "OP01-016 (4)"
  function parseDeckList(text) {
    const items = [];
    const skipped = [];
    const push = (code, qty) => {
      const c = normalizeCode(code);
      const q = Number(qty);
      const existing = items.find((i) => i.code === c);
      if (existing) existing.qty += q;
      else items.push({ code: c, qty: q });
    };
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      let m = line.match(/^(\d+)\s*[x×]\s*([A-Za-z0-9]+-[A-Za-z0-9]+)$/i)
        || line.match(/^(\d+)\s+([A-Za-z]{1,4}\d*-\d+[A-Za-z0-9]*)$/i);
      if (m) {
        if (Number(m[1]) < 1) { skipped.push(line); continue; }
        push(m[2], m[1]);
        continue;
      }
      m = line.match(/^([A-Za-z]{1,4}\d*-\d+[A-Za-z0-9]*)\s*(?:[x×]\s*(\d+)|\(\s*(\d+)\s*\))$/i);
      if (m) {
        const q = Number(m[2] || m[3]);
        if (q < 1) { skipped.push(line); continue; }
        push(m[1], q);
        continue;
      }
      skipped.push(line);
    }
    return { items, skipped };
  }

  // แปลง HTML หน้าเด็คของ oplaytcg.com (คัดลอกจาก Inspect) เป็น [{ code, qty }]
  // แต่ละการ์ดคือ role="group" ที่มี aria-label "ชื่อ ×N" (ลีดเดอร์ไม่มี ×N = 1 ใบ)
  // และรูป .../<รหัส>.webp — ใช้ชื่อไฟล์รูป เพราะโฟลเดอร์ชุดอาจไม่ตรงกับรหัส (เช่น ST25/.../P-084.webp)
  function parseOplayHtml(html) {
    const items = [];
    const chunks = String(html || '').split(/role="group"/).slice(1);
    for (const chunk of chunks) {
      const label = chunk.match(/aria-label="([^"]*)"/);
      const img = chunk.match(/\/([A-Za-z0-9]+-[A-Za-z0-9]+)\.(?:webp|png|jpe?g)/);
      if (!label || !img) continue;
      const q = label[1].match(/×\s*(\d+)\s*$/);
      const code = normalizeCode(img[1]);
      const qty = q ? Number(q[1]) : 1;
      const existing = items.find((i) => i.code === code);
      if (existing) existing.qty += qty;
      else items.push({ code, qty });
    }
    return items;
  }

  // รับได้ทั้งข้อความ deck list และ HTML จาก oplaytcg
  function parseDeckInput(text) {
    if (/role="group"/.test(text)) return { items: parseOplayHtml(text), skipped: [] };
    return parseDeckList(text);
  }

  const api = { normalizeCode, lookupCard, parseDeckList, parseOplayHtml, parseDeckInput, gameImage, hasBundledImage, bundledImage, BUNDLED_CARDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Cards = api;
})(typeof window !== 'undefined' ? window : globalThis);

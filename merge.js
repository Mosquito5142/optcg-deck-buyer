// รวมหลายเด็คเป็นเด็คเดียวสำหรับรับซื้อพร้อมกัน (ฟังก์ชันบริสุทธิ์ ไม่แตะ DOM)
(function (root) {
  'use strict';

  function defaultUid() {
    return Math.random().toString(36).slice(2, 10);
  }

  function sourceLabels(deck, code) {
    const list = deck && deck.sources && deck.sources[code];
    if (Array.isArray(list) && list.length > 0) return list;
    return [deck && deck.name ? deck.name : 'เด็ค'];
  }

  function missingItems(deck) {
    const sellers = Array.isArray(deck.sellers) ? deck.sellers : [];
    const sellerIds = new Set(sellers.map((s) => s.id));
    const offers = deck.offers || {};
    const bought = {};
    for (const p of (deck.purchases || [])) {
      if (!sellerIds.has(p.sellerId) || offers[p.sellerId]) continue;
      bought[p.code] = (bought[p.code] || 0) + (Number(p.qty) || 0);
    }
    const out = [];
    for (const item of (deck.items || [])) {
      const left = Math.max(0, (Number(item.qty) || 0) - (bought[item.code] || 0));
      if (left > 0) out.push({ code: item.code, qty: left });
    }
    return out;
  }

  // decks: [deck1, deck2, ...] (อย่างน้อย 2 เด็ค)
  // mode: 'missing' = รวมเฉพาะใบที่ยังขาด (ไม่ดึงกล่องคนขายเดิม)
  //       'all'     = รวมการ์ดทั้งหมด + คนขาย/รายการซื้อ/ข้อเสนอ (คนขายชื่อเดียวกันที่ไม่ใช่ราคารวมจะรวมเป็นกล่องเดียว)
  function mergeDecks(decks, { name = '', mode = 'missing', uid = defaultUid } = {}) {
    if (!Array.isArray(decks) || decks.length < 2) return null;

    const itemOrder = [];
    const itemQty = new Map();
    const sources = {};

    const addSource = (code, labels) => {
      if (!sources[code]) sources[code] = [];
      for (const label of labels) {
        if (label && !sources[code].includes(label)) sources[code].push(label);
      }
    };

    for (const deck of decks) {
      const list = mode === 'all' ? (deck.items || []) : missingItems(deck);
      for (const item of list) {
        const qty = Number(item.qty) || 0;
        if (qty <= 0) continue;
        if (!itemQty.has(item.code)) {
          itemOrder.push(item.code);
          itemQty.set(item.code, 0);
        }
        itemQty.set(item.code, itemQty.get(item.code) + qty);
        addSource(item.code, sourceLabels(deck, item.code));
      }
    }

    const items = itemOrder.map((code) => ({ code, qty: itemQty.get(code) }));
    const sellers = [];
    const purchases = [];
    const sellerTotals = {};
    const offers = {};

    if (mode === 'all') {
      const mergedEntries = []; // { seller, normName, offer, hasLump }
      const seenNames = new Set();

      for (const deck of decks) {
        const deckSellers = Array.isArray(deck.sellers) ? deck.sellers : [];
        const deckTotals = deck.sellerTotals || {};
        const deckOffers = deck.offers || {};
        const deckPurchases = Array.isArray(deck.purchases) ? deck.purchases : [];

        for (const s of deckSellers) {
          const isOffer = !!deckOffers[s.id];
          const hasLump = typeof deckTotals[s.id] === 'number' && Number.isFinite(deckTotals[s.id]);
          const normName = String(s.name || '').trim().toLowerCase();
          const lines = deckPurchases.filter((p) => p.sellerId === s.id);

          // คนขายชื่อเดียวกัน + สถานะเดียวกัน + ไม่ใช่กล่องราคารวมทั้งคู่ → รวมเป็นกล่องเดียว (ค่าส่งรอบเดียว)
          const match = normName && !hasLump
            ? mergedEntries.find((m) => m.normName === normName && m.offer === isOffer && !m.hasLump)
            : null;

          let targetId;
          if (match) {
            targetId = match.seller.id;
            match.seller.shipping = Math.max(Number(match.seller.shipping) || 0, Number(s.shipping) || 0);
          } else {
            targetId = uid();
            const dupName = normName && seenNames.has(normName);
            const displayName = dupName && deck.name ? `${s.name} (${deck.name})` : s.name;
            const copy = { id: targetId, name: displayName, shipping: Number(s.shipping) || 0 };
            sellers.push(copy);
            mergedEntries.push({ seller: copy, normName, offer: isOffer, hasLump });
            if (normName) seenNames.add(normName);
            if (hasLump) sellerTotals[targetId] = deckTotals[s.id];
            if (isOffer) offers[targetId] = true;
          }

          for (const p of lines) {
            purchases.push({ ...p, id: uid(), sellerId: targetId });
          }
        }
      }
    }

    const deckName = String(name || '').trim() || decks.map((d) => d.name).join(' + ');
    const out = { id: uid(), name: deckName, items, purchases, sellers, sources };
    if (Object.keys(sellerTotals).length) out.sellerTotals = sellerTotals;
    if (Object.keys(offers).length) out.offers = offers;
    return out;
  }

  const api = { mergeDecks, missingItems };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Merge = api;
})(typeof window !== 'undefined' ? window : globalThis);

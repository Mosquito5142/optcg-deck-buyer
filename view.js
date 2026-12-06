// มุมมองรวมหลายเด็คแบบเชื่อมข้อมูลสด (ฟังก์ชันบริสุทธิ์ ไม่แตะ DOM)
// - กล่องคนขายของเด็คเดียวอยู่ที่ deck.sellers / deck.purchases เหมือนเดิม
// - กล่องคนขายที่มีของหลายเด็คอยู่ที่ state.shared (แต่ละรายการติด deckId ของเด็คจริง)
// - แก้จากหน้าเด็คเดี่ยวหรือหน้าดูรวม ข้อมูลตรงกันทันที ไม่มีการคัดลอกเด็คแยก
(function (root) {
  'use strict';

  function lineTotal(p) {
    return p.pricing === 'lot' ? p.price : p.qty * p.price;
  }

  function ensureShared(state) {
    if (!state.shared || typeof state.shared !== 'object') {
      state.shared = { sellers: [], purchases: [] };
    }
    if (!Array.isArray(state.shared.sellers)) state.shared.sellers = [];
    if (!Array.isArray(state.shared.purchases)) state.shared.purchases = [];
    return state.shared;
  }

  function sharedOf(state) {
    const sh = state && state.shared;
    if (!sh || typeof sh !== 'object') return { sellers: [], purchases: [], sellerTotals: {}, offers: {} };
    return {
      sellers: Array.isArray(sh.sellers) ? sh.sellers : [],
      purchases: Array.isArray(sh.purchases) ? sh.purchases : [],
      sellerTotals: sh.sellerTotals || {},
      offers: sh.offers || {},
    };
  }

  // หาว่ากล่องคนขายนี้อยู่ในเด็คไหน หรืออยู่ใน state.shared
  // owner = 'shared' หรือ deckId เพื่อแยกกล่องกรณีคนขายจากเด็คเก่ามี id ซ้ำกันข้ามเด็ค
  function findBoxContainer(state, sellerId, owner) {
    const sh = sharedOf(state);
    if (owner === 'shared') {
      const s = sh.sellers.find((x) => x.id === sellerId);
      return s ? { scope: 'shared', container: ensureShared(state), seller: s, deck: null } : null;
    }
    if (owner) {
      const d = (state.decks || []).find((x) => x.id === owner);
      const s = d && (d.sellers || []).find((x) => x.id === sellerId);
      return s ? { scope: 'deck', container: d, seller: s, deck: d } : null;
    }
    const sharedSeller = sh.sellers.find((s) => s.id === sellerId);
    if (sharedSeller) return { scope: 'shared', container: ensureShared(state), seller: sharedSeller, deck: null };
    for (const d of (state.decks || [])) {
      const s = (d.sellers || []).find((x) => x.id === sellerId);
      if (s) return { scope: 'deck', container: d, seller: s, deck: d };
    }
    return null;
  }

  // ย้ายกล่องคนขายจากเด็คเดียวขึ้นเป็นกล่องร่วม (เมื่อมีการลากการ์ดจากอีกเด็คเข้ามาใส่กล่องเดียวกัน)
  function promoteSellerToShared(state, ownerDeckId, sellerId, extraDeckIds = []) {
    const deck = (state.decks || []).find((d) => d.id === ownerDeckId);
    if (!deck) return null;
    const idx = (deck.sellers || []).findIndex((s) => s.id === sellerId);
    if (idx === -1) return null;

    const sh = ensureShared(state);
    const [seller] = deck.sellers.splice(idx, 1);
    const deckIds = [...new Set([ownerDeckId, ...extraDeckIds].filter(Boolean))];
    const promoted = { ...seller, deckIds };
    sh.sellers.push(promoted);

    const keep = [];
    for (const p of (deck.purchases || [])) {
      if (p.sellerId === sellerId) sh.purchases.push({ ...p, deckId: ownerDeckId });
      else keep.push(p);
    }
    deck.purchases = keep;

    if (deck.sellerTotals && Object.prototype.hasOwnProperty.call(deck.sellerTotals, sellerId)) {
      sh.sellerTotals = sh.sellerTotals || {};
      sh.sellerTotals[sellerId] = deck.sellerTotals[sellerId];
      delete deck.sellerTotals[sellerId];
    }
    if (deck.offers && deck.offers[sellerId]) {
      sh.offers = sh.offers || {};
      sh.offers[sellerId] = true;
      delete deck.offers[sellerId];
    }
    return promoted;
  }

  // ลบข้อมูลที่ผูกกับเด็คที่ถูกลบออกจาก state.shared
  function cleanupSharedForDeck(state, deckId) {
    if (!state || !state.shared) return;
    const sh = state.shared;
    if (Array.isArray(sh.purchases)) {
      sh.purchases = sh.purchases.filter((p) => p.deckId !== deckId);
    }
    if (Array.isArray(sh.sellers)) {
      const kept = [];
      for (const s of sh.sellers) {
        const nextIds = Array.isArray(s.deckIds) ? s.deckIds.filter((id) => id !== deckId) : [];
        const hasLines = (sh.purchases || []).some((p) => p.sellerId === s.id);
        if (nextIds.length > 0 || hasLines) {
          kept.push({ ...s, deckIds: nextIds });
        } else {
          if (sh.sellerTotals) delete sh.sellerTotals[s.id];
          if (sh.offers) delete sh.offers[s.id];
        }
      }
      sh.sellers = kept;
    }
  }

  // สรุปยอดสำหรับ 1 เด็ค หรือหลายเด็คพร้อมกัน (สดจาก state จริง)
  function summarizeView(state, activeDeckIds) {
    const allDecks = state.decks || [];
    const deckMap = new Map(allDecks.map((d) => [d.id, d]));
    const ids = (Array.isArray(activeDeckIds) ? activeDeckIds : [activeDeckIds])
      .filter((id) => deckMap.has(id));
    const uniqueIds = [...new Set(ids)];
    const activeDecks = uniqueIds.length ? uniqueIds.map((id) => deckMap.get(id)) : (allDecks[0] ? [allDecks[0]] : []);
    const activeSet = new Set(activeDecks.map((d) => d.id));
    const sh = sharedOf(state);

    const sharedSellerIds = new Set(sh.sellers.map((s) => s.id));
    const sharedOfferIds = new Set(sh.sellers.filter((s) => sh.offers[s.id]).map((s) => s.id));

    // คำนวณจำนวนที่ซื้อแล้ว/มีข้อเสนอ แยกตามเด็คจริงก่อน (กันซื้อเกินในเด็คหนึ่งไปลบของอีกเด็ค)
    const perDeckStats = new Map();
    for (const d of activeDecks) {
      const dSellerIds = new Set((d.sellers || []).map((s) => s.id));
      const dOfferIds = new Set((d.sellers || []).filter((s) => (d.offers || {})[s.id]).map((s) => s.id));
      const bought = {};
      const offeredBy = {};
      for (const p of (d.purchases || [])) {
        if (!dSellerIds.has(p.sellerId)) continue;
        if (dOfferIds.has(p.sellerId)) (offeredBy[p.code] = offeredBy[p.code] || new Set()).add(p.sellerId);
        else bought[p.code] = (bought[p.code] || 0) + p.qty;
      }
      for (const p of sh.purchases) {
        if (p.deckId !== d.id || !sharedSellerIds.has(p.sellerId)) continue;
        if (sharedOfferIds.has(p.sellerId)) (offeredBy[p.code] = offeredBy[p.code] || new Set()).add(p.sellerId);
        else bought[p.code] = (bought[p.code] || 0) + p.qty;
      }
      perDeckStats.set(d.id, { bought, offeredBy });
    }

    // รวมการ์ดจากทุกเด็คที่เลือกตามรหัสการ์ด
    const codeOrder = [];
    const byCode = new Map();
    for (const d of activeDecks) {
      const st = perDeckStats.get(d.id);
      for (const item of (d.items || [])) {
        const b = st.bought[item.code] || 0;
        const left = Math.max(0, item.qty - b);
        const over = Math.max(0, b - item.qty);
        const offerSet = st.offeredBy[item.code];
        if (!byCode.has(item.code)) {
          codeOrder.push(item.code);
          byCode.set(item.code, {
            code: item.code,
            need: 0,
            bought: 0,
            left: 0,
            over: 0,
            offerSellers: new Set(),
            decks: [],
          });
        }
        const entry = byCode.get(item.code);
        entry.need += item.qty;
        entry.bought += b;
        entry.left += left;
        entry.over += over;
        if (offerSet) for (const sid of offerSet) entry.offerSellers.add(sid);
        entry.decks.push({ deckId: d.id, deckName: d.name, need: item.qty, bought: b, left });
      }
    }

    const remaining = codeOrder.map((code) => {
      const e = byCode.get(code);
      return {
        code: e.code,
        need: e.need,
        bought: e.bought,
        left: e.left,
        over: e.over,
        offers: e.offerSellers.size,
        decks: e.decks,
      };
    });

    // รวมกล่องคนขาย: กล่องร่วม (ที่เกี่ยวกับเด็คที่เลือก) + กล่องของแต่ละเด็คที่เลือก
    const boxes = [];

    for (const s of sh.sellers) {
      const allLines = sh.purchases
        .filter((p) => p.sellerId === s.id)
        .map((p) => ({ ...p, deckName: (deckMap.get(p.deckId) || {}).name || '' }));
      const activeLines = allLines.filter((p) => activeSet.has(p.deckId));
      const linkedDecks = Array.isArray(s.deckIds) ? s.deckIds.filter((id) => deckMap.has(id)) : [];
      const touchesActive = activeLines.length > 0 || linkedDecks.some((id) => activeSet.has(id));
      if (!touchesActive) continue;

      const otherLines = allLines.filter((p) => !activeSet.has(p.deckId));
      const otherDeckNames = [...new Set(otherLines.map((p) => p.deckName).filter(Boolean))];
      const otherPieces = otherLines.reduce((a, p) => a + p.qty, 0);
      const deckNames = [...new Set([
        ...allLines.map((p) => p.deckName),
        ...linkedDecks.map((id) => (deckMap.get(id) || {}).name),
      ].filter(Boolean))];

      const lump = typeof sh.sellerTotals[s.id] === 'number' ? sh.sellerTotals[s.id] : null;
      const sum = activeLines.reduce((a, p) => a + lineTotal(p), 0);
      const cardCost = lump !== null ? lump : sum;
      const shipping = activeLines.length > 0 ? Number(s.shipping) || 0 : 0;
      boxes.push({
        id: s.id,
        name: s.name,
        scope: 'shared',
        ownerDeckId: null,
        ownerDeckName: '',
        deckNames,
        otherDeckNames,
        otherPieces,
        offer: !!sh.offers[s.id],
        lump,
        cardCost,
        shipping,
        total: cardCost + shipping,
        lines: activeLines,
      });
    }

    for (const d of activeDecks) {
      const dTotals = d.sellerTotals || {};
      const dOffers = d.offers || {};
      for (const s of (d.sellers || [])) {
        const lines = (d.purchases || [])
          .filter((p) => p.sellerId === s.id)
          .map((p) => ({ ...p, deckId: d.id, deckName: d.name }));
        const lump = typeof dTotals[s.id] === 'number' ? dTotals[s.id] : null;
        const sum = lines.reduce((a, p) => a + lineTotal(p), 0);
        const cardCost = lump !== null ? lump : sum;
        const shipping = lines.length > 0 ? Number(s.shipping) || 0 : 0;
        boxes.push({
          id: s.id,
          name: s.name,
          scope: 'deck',
          ownerDeckId: d.id,
          ownerDeckName: d.name,
          deckNames: [d.name],
          otherDeckNames: [],
          otherPieces: 0,
          offer: !!dOffers[s.id],
          lump,
          cardCost,
          shipping,
          total: cardCost + shipping,
          lines,
        });
      }
    }

    const confirmed = boxes.filter((b) => !b.offer);
    const cardCost = confirmed.reduce((a, b) => a + b.cardCost, 0);
    const shippingCost = confirmed.reduce((a, b) => a + b.shipping, 0);
    const missingCount = remaining.reduce((a, r) => a + r.left, 0);

    return {
      activeDecks,
      isCombined: activeDecks.length > 1,
      remaining,
      sellers: boxes,
      cardCost,
      shippingCost,
      total: cardCost + shippingCost,
      missingCount,
    };
  }

  // เลือกเด็คปลายทางตอนลากการ์ดใส่กล่อง: เด็คที่ยังขาดใบนี้ก่อน แล้วค่อยเด็คแรกที่มีใบนี้
  function pickTargetDeck(summary, code) {
    const row = (summary.remaining || []).find((r) => r.code === code);
    if (!row || !row.decks || row.decks.length === 0) {
      return summary.activeDecks[0] ? summary.activeDecks[0].id : null;
    }
    const needing = row.decks.find((d) => d.left > 0);
    return (needing || row.decks[0]).deckId;
  }

  const api = {
    summarizeView,
    findBoxContainer,
    promoteSellerToShared,
    cleanupSharedForDeck,
    ensureShared,
    pickTargetDeck,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.View = api;
})(typeof window !== 'undefined' ? window : globalThis);

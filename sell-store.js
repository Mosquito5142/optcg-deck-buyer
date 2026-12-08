// จัดการรายการสินค้าหลายชุดในหน้าขาย (ฟังก์ชันบริสุทธิ์ ไม่แตะ DOM)
// เก็บไว้ใน state.sellListings ร่วมกับฐานข้อมูลหลัก (Turso) เพื่อให้ย้ายเครื่องแล้วตามไปด้วย
(function (root) {
  'use strict';

  function uid() {
    return Math.random().toString(36).slice(2, 10);
  }

  function createListing(overrides = {}) {
    return {
      id: overrides.id || uid(),
      title: String(overrides.title ?? ''),
      price: String(overrides.price ?? ''),
      note: String(overrides.note ?? ''),
      preset: overrides.preset || 'portrait',
      sort: overrides.sort || 'input',
      theme: overrides.theme || 'dark',
      showCode: !!overrides.showCode,
      items: Array.isArray(overrides.items)
        ? overrides.items
            .filter((i) => i && i.code && Number(i.qty) > 0)
            .map((i) => ({ code: String(i.code), qty: Math.floor(Number(i.qty)) }))
        : [],
    };
  }

  function hasListingContent(l) {
    if (!l || typeof l !== 'object') return false;
    return (Array.isArray(l.items) && l.items.length > 0)
      || Boolean(String(l.title || '').trim())
      || Boolean(String(l.price || '').trim())
      || Boolean(String(l.note || '').trim());
  }

  function hasSellContent(state) {
    return !!(state && Array.isArray(state.sellListings) && state.sellListings.some(hasListingContent));
  }

  function defaultBuyState() {
    const deck = { id: uid(), name: 'เด็คใหม่', items: [], purchases: [], sellers: [] };
    return { decks: [deck], currentDeckId: deck.id, cards: {} };
  }

  // รับ state จาก localStorage (optcg-deck-buyer.v2) และข้อมูลเก่าจาก optcg-deck-buyer.sell.v1 (ถ้ามี)
  // คืน { state, migrated } โดยรับประกันว่ามี sellListings อย่างน้อย 1 รายการ และ currentSellId ถูกต้อง
  function normalizeState(rawState, legacyDraft) {
    const base = rawState && Array.isArray(rawState.decks) && rawState.decks.length > 0
      ? { cards: {}, ...rawState }
      : defaultBuyState();
    base.cards = { ...(base.cards || {}) };

    let listings = Array.isArray(base.sellListings)
      ? base.sellListings.filter((l) => l && typeof l === 'object').map((l) => createListing(l))
      : [];

    let migrated = false;
    if (listings.length === 0 && legacyDraft && hasListingContent(legacyDraft)) {
      listings = [createListing(legacyDraft)];
      if (legacyDraft.cards && typeof legacyDraft.cards === 'object') {
        base.cards = { ...legacyDraft.cards, ...base.cards };
      }
      migrated = true;
    }

    if (listings.length === 0) {
      listings = [createListing()];
    }

    const currentSellId = listings.some((l) => l.id === base.currentSellId)
      ? base.currentSellId
      : listings[0].id;

    return {
      state: { ...base, sellListings: listings, currentSellId },
      migrated,
    };
  }

  function activeListing(state) {
    const list = (state && Array.isArray(state.sellListings)) ? state.sellListings : [];
    return list.find((l) => l.id === state.currentSellId) || list[0] || null;
  }

  // เพิ่มสินค้าใหม่โดยไม่ทับอันเก่า สืบทอดค่าตั้งค่าการแสดงผล (ขนาดรูป/เรียง/ธีม) จากอันปัจจุบันเพื่อความสะดวก
  function addListing(state) {
    const cur = activeListing(state);
    const created = createListing(cur ? {
      preset: cur.preset,
      sort: cur.sort,
      theme: cur.theme,
      showCode: cur.showCode,
    } : {});
    if (!Array.isArray(state.sellListings)) state.sellListings = [];
    state.sellListings.push(created);
    state.currentSellId = created.id;
    return created;
  }

  // ลบสินค้าตาม id ถ้าเหลืออันสุดท้ายจะสร้างอันว่างใหม่แทนเพื่อให้มีหน้าใช้งานเสมอ
  function deleteListing(state, id) {
    const list = Array.isArray(state.sellListings) ? state.sellListings : [];
    const idx = list.findIndex((l) => l.id === id);
    if (idx === -1) return activeListing(state);
    list.splice(idx, 1);
    if (list.length === 0) {
      const fresh = createListing();
      list.push(fresh);
      state.currentSellId = fresh.id;
      return fresh;
    }
    const next = list[Math.min(idx, list.length - 1)];
    state.currentSellId = next.id;
    return next;
  }

  function listingLabel(listing, index) {
    const name = String((listing && listing.title) || '').trim() || `สินค้า ${index + 1}`;
    const total = Array.isArray(listing && listing.items)
      ? listing.items.reduce((a, i) => a + (Number(i.qty) || 0), 0)
      : 0;
    return total > 0 ? `${name} (${total} ใบ)` : name;
  }

  const api = {
    createListing,
    hasListingContent,
    hasSellContent,
    normalizeState,
    activeListing,
    addListing,
    deleteListing,
    listingLabel,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SellStore = api;
})(typeof window !== 'undefined' ? window : globalThis);

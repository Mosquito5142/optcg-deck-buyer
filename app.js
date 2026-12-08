// หน้าจอและการบันทึกข้อมูล (localStorage + export/import JSON)
(function () {
  'use strict';

  const STORAGE_KEY = 'optcg-deck-buyer.v2';
  const THEME_KEY = 'optcg-deck-buyer.theme';
  const VIEW_KEY = 'optcg-deck-buyer.view';
  const $ = (sel, el = document) => el.querySelector(sel);
  const narrow = window.matchMedia('(max-width: 859px)');

  // ---------- state ----------

  function uid() {
    return Math.random().toString(36).slice(2, 10);
  }

  function newDeck(name) {
    return { id: uid(), name, items: [], purchases: [], sellers: [] };
  }

  function defaultState() {
    const deck = newDeck('เด็คใหม่');
    return { decks: [deck], currentDeckId: deck.id, cards: {} };
  }

  function isValidState(s) {
    return window.Sellers.isValid(s);
  }

  // ข้อมูลเก่าที่คนขายอยู่ลิสต์กลางจะถูกย้ายให้แต่ละเด็คมีของตัวเองตอนโหลด
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (isValidState(s)) {
        const { state: next, changed } = window.Sellers.migrate({ cards: {}, ...s });
        if (!next.decks.some((d) => d.id === next.currentDeckId)) next.currentDeckId = next.decks[0].id;
        return { state: next, changed };
      }
    } catch (_) { /* ข้อมูลเสียหรือเปิดแบบ private: เริ่มใหม่ */ }
    return { state: defaultState(), changed: false };
  }

  const loaded = load();
  let state = loaded.state;
  let pending = null;      // { sellerId, code, lump, offer, targetDeckId } ระหว่างกรอกจำนวนและราคา
  let sheetCode = null;    // การ์ดที่แตะไว้ในแผ่นเลือกคนขาย (จอแคบ)
  let viewDeckIds = (() => {
    try {
      const saved = JSON.parse(localStorage.getItem(VIEW_KEY));
      return Array.isArray(saved) && saved.length > 1 ? saved : null;
    } catch (_) { return null; }
  })();

  let cloud = null;        // ตัวซิงก์ข้ามเครื่อง (สร้างตอน init)

  function saveView() {
    try {
      if (viewDeckIds && viewDeckIds.length > 1) localStorage.setItem(VIEW_KEY, JSON.stringify(viewDeckIds));
      else localStorage.removeItem(VIEW_KEY);
    } catch (_) { /* ไม่จำมุมมองก็ได้ */ }
  }

  function activeDeckIds() {
    const valid = new Set(state.decks.map((d) => d.id));
    if (Array.isArray(viewDeckIds)) {
      const kept = viewDeckIds.filter((id) => valid.has(id));
      if (kept.length > 1) return kept;
      viewDeckIds = null;
      saveView();
    }
    return [currentDeck().id];
  }

  function isCombined() {
    return activeDeckIds().length > 1;
  }

  // บันทึกในเบราว์เซอร์อย่างเดียว (ใช้กับสิ่งที่ไม่ต้องซิงก์ เช่นเด็คที่เปิดอยู่ และข้อมูลที่เพิ่งรับมาจากคลาวด์)
  function saveLocal() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) { toast('บันทึกไม่ได้ (พื้นที่เต็มหรือถูกบล็อก)'); }
  }

  function save() {
    saveLocal();
    if (cloud) cloud.markDirty();
  }

  function currentDeck() {
    return state.decks.find((d) => d.id === state.currentDeckId) || state.decks[0];
  }

  // คนขายของเด็คที่เปิดอยู่เท่านั้น เด็คอื่นมีลิสต์คนละชุด
  function deckSellers(deck = currentDeck()) {
    if (!Array.isArray(deck.sellers)) deck.sellers = [];
    return deck.sellers;
  }

  function cardName(code) {
    return (state.cards[code] && state.cards[code].name) || code;
  }

  // โฟลเดอร์เกมมีเฉพาะตอนเปิดจากไฟล์ในเครื่องหรือ localhost บนโฮสต์จะได้ 404 ทุกใบ
  const hasGameFolder = location.protocol === 'file:'
    || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

  // ลำดับรูปที่ลองใช้: รูปจากเกมในเครื่องก่อน (ถ้ามี) → รูปจาก optcgapi → รูปที่ติดมากับเว็บ (ใบที่ optcgapi ไม่มี)
  function imageSources(code) {
    const api = state.cards[code] && state.cards[code].image;
    const bundled = window.Cards.bundledImage(code);
    return [hasGameFolder && window.Cards.gameImage(code), api, bundled].filter(Boolean);
  }

  // <img onerror>: ลองรูปถัดไป ถ้าหมดแล้วเอารูปออกเพื่อให้เห็นชื่อการ์ดแทน
  window.nextImage = (img) => {
    const rest = (img.dataset.fallback || '').split('|').filter(Boolean);
    if (rest.length === 0) { img.remove(); return; }
    img.dataset.fallback = rest.slice(1).join('|');
    img.src = rest[0];
  };

  // ราคารวมของกล่องอยู่ที่เจ้าของกล่อง (deck หรือ state.shared)
  function sellerTotal(sellerId, owner) {
    const found = window.View.findBoxContainer(state, sellerId, owner);
    const t = found && (found.container.sellerTotals || {})[sellerId];
    return typeof t === 'number' ? t : null;
  }

  // กล่องที่ยังเป็น "ข้อเสนอ" (ยังไม่ได้ตกลงซื้อ) เก็บที่เจ้าของกล่อง · กล่องเก่าที่ไม่มีค่านี้ถือว่าซื้อแล้ว
  function isOffer(sellerId, owner) {
    const found = window.View.findBoxContainer(state, sellerId, owner);
    return !!(found && (found.container.offers || {})[sellerId]);
  }

  function setOffer(sellerId, offer, owner) {
    const found = window.View.findBoxContainer(state, sellerId, owner);
    if (!found) return;
    found.container.offers = found.container.offers || {};
    if (offer) found.container.offers[sellerId] = true;
    else delete found.container.offers[sellerId];
  }

  function summary() {
    return window.View.summarizeView(state, activeDeckIds());
  }

  // ---------- helpers ----------

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function baht(n) {
    return n.toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' ฿';
  }

  function parseNum(v) {
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }

  function art(code) {
    const [first, ...rest] = imageSources(code);
    // ไม่มีรูป หรือรูปโหลดไม่ได้: แสดงชื่อและรหัสแทน
    return `<div class="art"><div class="placeholder"><span>${esc(cardName(code))}</span><small>${esc(code)}</small></div>
      ${first ? `<img src="${esc(first)}" data-fallback="${esc(rest.join('|'))}" alt="${esc(cardName(code))}" loading="lazy" draggable="false" onerror="nextImage(this)">` : ''}</div>`;
  }

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
  }

  // ---------- render ----------

  function renderAll() {
    const s = summary();
    renderTopbar(s);
    renderDeck(s);
    renderBoxes(s);
    $('#mtab-deck').textContent = s.remaining.length === 0 ? '' : s.missingCount === 0 ? 'ครบ' : `ขาด ${s.missingCount}`;
    $('#mtab-sellers').textContent = s.total ? baht(s.total) : '';
  }

  // แท็บด้านล่างบนมือถือ (จำไว้ใน body เพื่อให้ CSS ซ่อนอีกฝั่ง)
  function showMobileTab(tab) {
    document.body.dataset.mtab = tab;
    document.querySelectorAll('[data-mtab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mtab === tab)));
    window.scrollTo(0, 0);
  }

  function renderTopbar(s) {
    const deck = currentDeck();
    const combined = s.isCombined;
    const combinedLabel = `🔗 รวม ${s.activeDecks.map((d) => d.name).join(' + ')}`;
    $('#deck-select').innerHTML = (combined ? `<option value="__combined__" selected>${esc(combinedLabel)}</option>` : '')
      + state.decks.map((d) =>
        `<option value="${d.id}" ${!combined && d.id === deck.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
    const mergeBtn = $('#deck-merge');
    mergeBtn.textContent = combined ? `ดูรวม (${s.activeDecks.length})` : 'ดูรวม';
    mergeBtn.classList.toggle('active', combined);
    $('#deck-rename').disabled = combined;
    $('#deck-delete').disabled = combined;
    $('#stat-card').textContent = baht(s.cardCost);
    $('#stat-ship').textContent = baht(s.shippingCost);
    $('#stat-total').textContent = baht(s.total);
    $('#stat-missing').textContent = s.remaining.length === 0 ? '–' : s.missingCount === 0 ? 'ครบ' : `${s.missingCount} ใบ`;
    const wrap = $('#stat-missing-wrap');
    wrap.classList.toggle('missing', s.missingCount > 0);
    wrap.classList.toggle('complete', s.remaining.length > 0 && s.missingCount === 0);
  }

  function hasPurchasesForCode(s, code) {
    return s.sellers.some((b) => b.lines.some((p) => p.code === code));
  }

  function renderDeck(s) {
    const total = s.remaining.reduce((a, r) => a + r.need, 0);
    $('#deck-count').textContent = total ? `${total} ใบ · ${s.remaining.length} แบบ` : '';
    $('#pick-hint').textContent = s.isCombined
      ? `มุมมองรวมสด: ${s.activeDecks.map((d) => d.name).join(' + ')} · ลากการ์ดเข้ากล่องเดียวกันได้ทันที ข้อมูลเชื่อมกับเด็คหลักอัตโนมัติ`
      : narrow.matches
        ? 'แตะการ์ดเพื่อเลือกว่าได้จากใคร · กดค้างเพื่อดูรูปใหญ่'
        : 'ลากการ์ดไปวางในกล่องคนขาย · คลิกการ์ดเพื่อดูรูปใหญ่ · ลากไฟล์ .deck มาวางที่นี่เพื่อนำเข้า';

    if (s.remaining.length === 0) {
      $('#deck-grid').innerHTML = `<div class="empty"><b>ยังไม่มีการ์ดในเด็ค</b>
        พิมพ์รหัสด้านบน กดปุ่ม .deck หรือลากไฟล์ .deck มาวางตรงนี้</div>`;
      return;
    }
    $('#deck-grid').innerHTML = s.remaining.map((r) => {
      const hasBuys = hasPurchasesForCode(s, r.code);
      const c = state.cards[r.code] || {};
      const srcs = s.isCombined ? r.decks.map((d) => d.deckName) : [];
      return `<div class="tile ${r.left === 0 ? 'done' : ''}"
          draggable="true" data-code="${esc(r.code)}" tabindex="0" title="${esc(cardName(r.code))}${srcs.length ? ` (${esc(srcs.join(' + '))})` : ''}">
        ${art(r.code)}
        <span class="ribbon ${r.left === 0 ? 'ok' : ''}">${r.left === 0 ? '✓ ครบ' : `เหลือ ${r.left}`}</span>
        ${r.over ? `<span class="ribbon over">เกิน ${r.over}</span>` : ''}
        ${r.offers && r.left ? `<span class="offer-badge" title="มีข้อเสนอจาก ${r.offers} คน">ข้อเสนอ ${r.offers}</span>` : ''}
        <span class="badge-qty">×${r.need}</span>
        <button type="button" class="rm" data-action="rm-item" aria-label="ลบการ์ดออกจากเด็ค" ${hasBuys || (s.isCombined && r.decks.length > 1) ? 'disabled' : ''}>✕</button>
        <div class="tile-cap"><span class="nm">${esc(cardName(r.code))}</span><span class="cd">${esc(r.code)}${c.rarity ? ` ${esc(c.rarity)}` : ''}</span></div>
        ${srcs.length ? `<div class="tile-tags">${srcs.map((t) => `<span class="src-tag">${esc(t)}</span>`).join('')}</div>` : ''}
      </div>`;
    }).join('');
  }

  function renderBoxes(s) {
    if (s.sellers.length === 0) {
      $('#boxes').innerHTML = `<div class="empty"><b>ยังไม่มีคนขาย</b>กด "+ คนขาย" เพื่อสร้างกล่องแรก</div>`;
      return;
    }
    $('#boxes').innerHTML = s.sellers.map((b) => {
      const owner = b.scope === 'shared' ? 'shared' : b.ownerDeckId;
      const found = window.View.findBoxContainer(state, b.id, owner);
      const seller = found ? found.seller : b;
      const lump = b.lump;
      const pieces = b.lines.reduce((a, p) => a + p.qty, 0);
      const scopeTag = b.scope === 'shared'
        ? (b.otherDeckNames.length
          ? `<span class="box-deck-tag shared" title="กล่องนี้ซื้อรวมกับอีกเด็ค">ซื้อรวมกับ ${esc(b.otherDeckNames.join(' + '))} (+${b.otherPieces} ใบ)</span>`
          : s.isCombined ? `<span class="box-deck-tag shared">ซื้อรวมหลายเด็ค</span>` : '')
        : (s.isCombined ? `<span class="box-deck-tag">${esc(b.ownerDeckName)}</span>` : '');
      const multiDeckLines = s.isCombined && b.scope === 'shared';
      return `<div class="box ${b.offer ? 'offer' : ''}" data-seller="${esc(b.id)}" data-owner="${esc(owner)}">
        <div class="box-head">
          <input class="name" data-field="name" value="${esc(seller.name)}" aria-label="ชื่อคนขาย">
          <div class="box-total">${baht(b.total)}</div>
          <div class="box-status">
            <button type="button" class="status-toggle ${b.offer ? 'is-offer' : 'is-bought'}" data-action="toggle-offer"
              title="${b.offer ? 'ยังเป็นข้อเสนอ ไม่นับในยอด · กดเมื่อตกลงซื้อแล้ว' : 'ตกลงซื้อแล้ว นับในยอด · กดเพื่อกลับเป็นข้อเสนอ'}">
              ${b.offer ? 'ข้อเสนอ' : '✓ ซื้อแล้ว'}</button>
            ${b.offer ? '<span class="muted">ไม่นับในยอด</span>' : ''}
            ${scopeTag}
          </div>
          <div class="box-fields">
            <label>ราคารวม <input type="number" min="0" step="any" data-field="total" value="${lump ?? ''}" placeholder="ทีละใบ"></label>
            <label>ค่าส่ง <input type="number" min="0" step="any" data-field="shipping" value="${seller.shipping}"></label>
            <button type="button" class="btn ghost rm-seller" data-action="rm-seller" aria-label="ลบคนขาย">ลบ</button>
          </div>
          ${b.lines.length ? `<div class="box-sub">${pieces} ใบ · ${lump !== null ? 'ราคารวม' : 'ค่าการ์ด'} ${baht(b.cardCost)} + ค่าส่ง ${baht(b.shipping)}</div>` : ''}
        </div>
        ${b.lines.length === 0 ? `<div class="drop-zone">${narrow.matches ? 'ไปที่แท็บ "การ์ด" แล้วแตะการ์ดเพื่อจัดเข้ากล่องนี้' : 'ลากการ์ดมาวางที่นี่'}</div>` : `
        <div class="mini-grid">
          ${b.lines.map((p) => `<div class="mini" data-id="${p.id}" data-code="${esc(p.code)}" title="${esc(cardName(p.code))}${p.deckName ? ` (${esc(p.deckName)})` : ''}">
            ${art(p.code)}
            <span class="badge-qty">×${p.qty}</span>
            <button type="button" class="rm" data-action="rm-line" aria-label="ลบรายการ">✕</button>
            ${lump !== null ? '' : `<div class="price">${p.pricing === 'lot' ? `เหมา ${baht(p.price)}` : `${baht(p.price)}/ใบ`}</div>`}
            ${multiDeckLines && p.deckName ? `<div class="deck-pill">${esc(p.deckName)}</div>` : ''}
          </div>`).join('')}
        </div>`}
      </div>`;
    }).join('');
  }

  function popBox(sellerId, owner) {
    const sel = owner ? `.box[data-seller="${sellerId}"][data-owner="${owner}"]` : `.box[data-seller="${sellerId}"]`;
    const box = $(sel);
    if (box) { box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop'); }
  }

  // ---------- card lookup ----------

  const fetchedCards = new Set();

  async function fetchCardInfo(code, { silent = false } = {}) {
    const cur = state.cards[code];
    if (cur && cur.name && cur.image) return;
    if (fetchedCards.has(code)) return;
    fetchedCards.add(code);
    try {
      const info = await window.Cards.lookupCard(code);
      if (info) {
        const changed = !cur || cur.name !== info.name || cur.rarity !== info.rarity || cur.image !== info.image;
        if (!changed) return;
        state.cards[code] = info;
      } else {
        if (!silent && !window.Cards.hasBundledImage(code)) toast(`ไม่พบ ${code} ใน optcgapi`);
        return;
      }
    } catch (_) {
      if (!silent) toast('ดึงข้อมูลการ์ดไม่ได้ ลองใหม่ภายหลัง');
      return;
    }
    // ดึงชื่อ/รูปเบื้องหลัง (silent) เก็บไว้แค่ในเครื่อง ไม่ดันเวลาแก้ไข (editedAt) ไปทับการซื้อขายจากเครื่องอื่น
    if (silent) saveLocal();
    else save();
    scheduleRender();
  }

  function refreshMissingCards() {
    const codes = new Set(state.decks.flatMap((d) => d.items.map((i) => i.code)));
    codes.forEach((code) => fetchCardInfo(code, { silent: true }));
  }

  // ข้อมูลการ์ดหลายใบมาถึงติดกัน: รวมให้วาดหน้าใหม่ครั้งเดียวต่อเฟรม รูปจะได้ไม่กระพริบ
  let renderQueued = false;
  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => { renderQueued = false; renderAll(); });
  }

  // ---------- assign ----------

  function lastPrice(code) {
    const sh = state.shared && Array.isArray(state.shared.purchases) ? state.shared.purchases : [];
    for (let i = sh.length - 1; i >= 0; i--) {
      if (sh[i].code === code && sh[i].pricing !== 'lot') return sh[i].price;
    }
    for (const d of summary().activeDecks) {
      for (let i = d.purchases.length - 1; i >= 0; i--) {
        if (d.purchases[i].code === code && d.purchases[i].pricing !== 'lot') return d.purchases[i].price;
      }
    }
    return '';
  }

  function syncPricingLabel() {
    const lot = $('#dlg-pricing').value === 'lot';
    $('#dlg-price-label').textContent = lot ? 'ราคารวมทั้งรายการ' : 'ราคาต่อใบ';
  }

  function assign(sellerId, code, owner) {
    if (!window.View.findBoxContainer(state, sellerId, owner)) return;
    openAssign(sellerId, code, owner);
  }

  // กล่องที่ตั้งราคารวมแล้ว: ถามแค่จำนวน (คนขายอาจมีให้ไม่ครบ) มีปุ่มเลือกเร็ว
  function openAssign(sellerId, code, owner) {
    const found = window.View.findBoxContainer(state, sellerId, owner);
    if (!found) return;
    const seller = found.seller;
    const s = summary();
    const row = s.remaining.find((r) => r.code === code);
    const targetDeckId = window.View.pickTargetDeck(s, code);
    const deckChoices = row && row.decks ? row.decks : [];
    const targetEntry = deckChoices.find((d) => d.deckId === targetDeckId);
    const left = targetEntry ? targetEntry.left : (row ? row.left : 0);
    const lump = sellerTotal(sellerId, owner) !== null;
    // กล่องใหม่เริ่มเป็นข้อเสนอ (กล่องที่มีของอยู่แล้วคงสถานะเดิม)
    const hasAnyLine = (found.container.purchases || []).some((p) => p.sellerId === sellerId);
    const offer = hasAnyLine ? isOffer(sellerId, owner) : true;
    pending = { sellerId, owner, code, lump, offer, targetDeckId };
    setImage($('#dlg-img'), code);
    $('#dlg-title').textContent = `${cardName(code)} → ${seller.name}${offer ? ' (ข้อเสนอ)' : ''}`;
    $('#dlg-qty-label').textContent = offer ? 'มีให้กี่ใบ' : 'จำนวน';
    $('#dlg-sub').textContent = `${code}${s.isCombined && targetEntry ? ` (${targetEntry.deckName})` : ''} · ${left > 0 ? `ยังเหลือ ${left} ใบ` : 'ครบแล้ว ยังบันทึกเพิ่มได้'}`;
    const showDeckPicker = s.isCombined && deckChoices.length > 1;
    $('#dlg-deck-row').hidden = !showDeckPicker;
    if (showDeckPicker) {
      $('#dlg-deck').innerHTML = deckChoices.map((d) =>
        `<option value="${esc(d.deckId)}" ${d.deckId === targetDeckId ? 'selected' : ''}>${esc(d.deckName)} (${d.left > 0 ? `เหลือ ${d.left}` : 'ครบแล้ว'})</option>`).join('');
    }
    $('#dlg-qty').value = left > 0 ? left : 1;
    $('#dlg-quick').innerHTML = Array.from({ length: Math.min(Math.max(left, 4), 8) }, (_, i) =>
      `<button type="button" class="btn chip ${i + 1 === left ? 'primary' : ''}" data-qty="${i + 1}">${i + 1}</button>`).join('');
    $('#dlg-price-row').hidden = lump;
    $('#dlg-price').required = !lump;
    $('#dlg-pricing').value = 'each';
    $('#dlg-price').value = lastPrice(code);
    syncPricingLabel();
    $('#dlg-error').hidden = true;
    $('#dlg').showModal();
    const focus = lump ? $('#dlg-qty') : $('#dlg-price');
    focus.focus();
    focus.select();
  }

  function submitAssign(e) {
    e.preventDefault();
    const { sellerId, owner, code, lump, offer } = pending;
    const targetDeckId = !$('#dlg-deck-row').hidden ? $('#dlg-deck').value : pending.targetDeckId;
    const qty = parseNum($('#dlg-qty').value);
    const price = lump ? 0 : parseNum($('#dlg-price').value);
    const pricing = lump || $('#dlg-pricing').value === 'lot' ? 'lot' : 'each';
    const err = $('#dlg-error');
    if (qty === null || !Number.isInteger(qty) || qty < 1) { err.textContent = 'จำนวนต้องเป็นจำนวนเต็มตั้งแต่ 1'; err.hidden = false; return; }
    if (price === null) { err.textContent = pricing === 'lot' ? 'ราคารวมต้องเป็นตัวเลขที่ไม่ติดลบ' : 'ราคาต่อใบต้องเป็นตัวเลขที่ไม่ติดลบ'; err.hidden = false; return; }

    let currentOwner = owner;
    let found = window.View.findBoxContainer(state, sellerId, currentOwner);
    if (!found) return;
    // ถ้าอยู่ในมุมมองรวมแล้วลากการ์ดของอีกเด็คใส่กล่องที่เดิมเป็นของเด็คเดียว → ย้ายกล่องขึ้นเป็นกล่องร่วมอัตโนมัติ (ค่าส่งรอบเดียว)
    if (isCombined() && found.scope === 'deck' && found.deck.id !== targetDeckId) {
      window.View.promoteSellerToShared(state, found.deck.id, sellerId, [targetDeckId]);
      currentOwner = 'shared';
      found = window.View.findBoxContainer(state, sellerId, currentOwner);
    }
    const container = found.container;
    const hasAnyLine = (container.purchases || []).some((p) => p.sellerId === sellerId);
    if (!hasAnyLine) setOffer(sellerId, offer, currentOwner);
    if (found.scope === 'shared') {
      found.seller.deckIds = [...new Set([...(found.seller.deckIds || []), targetDeckId].filter(Boolean))];
    }
    // กล่องราคารวม: รวมกับการ์ดรหัสเดิมของเด็คเดียวกันในกล่องเป็นรายการเดียว
    const line = lump && container.purchases.find((p) =>
      p.sellerId === sellerId && p.code === code && (found.scope !== 'shared' || p.deckId === targetDeckId));
    if (line) line.qty += qty;
    else container.purchases.push({
      id: uid(),
      sellerId,
      code,
      qty,
      price,
      pricing,
      ...(found.scope === 'shared' ? { deckId: targetDeckId } : {}),
    });
    pending = null;
    $('#dlg').close();
    save(); renderAll(); popBox(sellerId, currentOwner);
  }

  // ใช้กับ <img> ที่มีอยู่แล้วในหน้า (รูปในหน้าต่าง) ให้ลองรูปสำรองได้เหมือนกัน
  function setImage(img, code) {
    const [first, ...rest] = imageSources(code);
    img.dataset.fallback = rest.join('|');
    img.onerror = () => {
      const next = (img.dataset.fallback || '').split('|').filter(Boolean);
      if (next.length === 0) { img.removeAttribute('src'); return; }
      img.dataset.fallback = next.slice(1).join('|');
      img.src = next[0];
    };
    if (first) img.src = first;
    else img.removeAttribute('src');
  }

  function openPreview(code) {
    setImage($('#preview-img'), code);
    const s = summary();
    const row = s.remaining.find((r) => r.code === code);
    const srcs = s.isCombined && row ? row.decks.map((d) => d.deckName) : [];
    $('#preview-cap').textContent = `${cardName(code)} · ${code}${srcs.length ? ` · ${srcs.join(' + ')}` : ''}`;
    $('#preview').showModal();
  }

  // ---------- events ----------

  function bindTopbar() {
    $('#deck-select').addEventListener('change', (e) => {
      if (e.target.value === '__combined__') return;
      state.currentDeckId = e.target.value;
      viewDeckIds = null;
      saveView();
      saveLocal(); renderAll(); // เด็คที่เปิดอยู่เป็นของแต่ละเครื่อง ไม่ซิงก์
    });
    $('#deck-new').addEventListener('click', () => {
      const d = newDeck(`เด็ค ${state.decks.length + 1}`);
      state.decks.push(d);
      state.currentDeckId = d.id;
      viewDeckIds = null;
      saveView();
      save(); renderAll();
    });
    $('#deck-merge').addEventListener('click', openMergeDialog);
    $('#deck-rename').addEventListener('click', () => {
      if (isCombined()) { toast('กลับไปเลือกเด็คเดี่ยวก่อนเปลี่ยนชื่อ'); return; }
      const deck = currentDeck();
      const name = prompt('ชื่อเด็ค', deck.name);
      if (name === null) return;
      deck.name = name.trim() || 'เด็คไม่มีชื่อ';
      save(); renderAll();
    });
    $('#deck-delete').addEventListener('click', () => {
      if (isCombined()) { toast('กลับไปเลือกเด็คเดี่ยวก่อนลบ'); return; }
      const deck = currentDeck();
      if (!confirm(`ลบเด็ค "${deck.name}" และการจัดซื้อทั้งหมดในเด็คนี้?`)) return;
      window.View.cleanupSharedForDeck(state, deck.id);
      state.decks = state.decks.filter((d) => d.id !== deck.id);
      if (state.decks.length === 0) state.decks.push(newDeck('เด็คใหม่'));
      state.currentDeckId = state.decks[0].id;
      viewDeckIds = null;
      saveView();
      save(); renderAll();
    });
    $('#btn-theme').addEventListener('click', () => {
      const light = document.documentElement.dataset.theme !== 'light';
      if (light) document.documentElement.dataset.theme = 'light';
      else delete document.documentElement.dataset.theme;
      try { localStorage.setItem(THEME_KEY, light ? 'light' : 'dark'); } catch (_) { /* ไม่จำธีมก็ได้ */ }
    });
  }

  function bindDeck() {
    $('#add-card').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = window.Cards.normalizeCode($('#add-code').value);
      const qty = Math.floor(parseNum($('#add-qty').value) || 0);
      if (!code) return;
      if (qty < 1) { toast('จำนวนต้องเป็น 1 ขึ้นไป'); return; }
      const deck = currentDeck();
      const item = deck.items.find((i) => i.code === code);
      if (item) item.qty += qty;
      else deck.items.push({ code, qty });
      $('#add-code').value = '';
      save(); renderAll();
      $('#add-code').focus();
      fetchCardInfo(code);
    });

    const grid = $('#deck-grid');
    grid.addEventListener('dragstart', (e) => {
      const tile = e.target.closest('.tile');
      if (!tile) return;
      e.dataTransfer.setData('text/plain', tile.dataset.code);
      e.dataTransfer.effectAllowed = 'copy';
      const img = tile.querySelector('img');
      if (img && img.complete) e.dataTransfer.setDragImage(img, img.width / 2, img.height / 3);
      tile.classList.add('dragging');
    });
    grid.addEventListener('dragend', (e) => {
      const tile = e.target.closest('.tile');
      if (tile) tile.classList.remove('dragging');
    });
    grid.addEventListener('click', (e) => {
      const tile = e.target.closest('.tile');
      if (!tile) return;
      const code = tile.dataset.code;
      if (e.target.closest('[data-action="rm-item"]')) {
        const s = summary();
        if (hasPurchasesForCode(s, code)) { toast('ลบการ์ดใบนี้ออกจากกล่องคนขายก่อน'); return; }
        const row = s.remaining.find((r) => r.code === code);
        if (s.isCombined && row && row.decks.length > 1) { toast('ใบนี้มีอยู่ในหลายเด็ค กรุณาแยกดูเด็คก่อนลบ'); return; }
        const targetId = row && row.decks[0] ? row.decks[0].deckId : currentDeck().id;
        const deck = state.decks.find((d) => d.id === targetId);
        if (!deck) return;
        deck.items = deck.items.filter((i) => i.code !== code);
        save(); renderAll();
        return;
      }
      if (longPressed) { longPressed = false; return; }
      if (narrow.matches) openSheet(code);
      else openPreview(code);
    });

    // กดค้างที่การ์ด (มือถือ) = ดูรูปใหญ่
    let pressTimer = null;
    let longPressed = false;
    const cancelPress = () => clearTimeout(pressTimer);
    grid.addEventListener('pointerdown', (e) => {
      const tile = e.target.closest('.tile');
      if (!tile || e.pointerType === 'mouse' || e.target.closest('button')) return;
      longPressed = false;
      pressTimer = setTimeout(() => { longPressed = true; openPreview(tile.dataset.code); }, 450);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => grid.addEventListener(ev, cancelPress));
    grid.addEventListener('contextmenu', (e) => { if (e.target.closest('.tile') && narrow.matches) e.preventDefault(); });
    grid.addEventListener('keydown', (e) => {
      const tile = e.target.closest('.tile');
      if (tile && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openPreview(tile.dataset.code); }
    });

    // ลากไฟล์ .deck จากเครื่องมาวางบนฝั่งซ้าย
    const pane = $('#deck-pane');
    const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
    pane.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      pane.classList.add('file-over');
    });
    pane.addEventListener('dragleave', (e) => {
      if (!pane.contains(e.relatedTarget)) pane.classList.remove('file-over');
    });
    pane.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      pane.classList.remove('file-over');
      const file = e.dataTransfer.files[0];
      if (file) importDeckFile(file);
    });
  }

  function bindBoxes() {
    const root = $('#boxes');

    root.addEventListener('dragover', (e) => {
      const box = e.target.closest('.box');
      if (!box || ![...e.dataTransfer.types].includes('text/plain')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      box.classList.add('over');
    });
    root.addEventListener('dragleave', (e) => {
      const box = e.target.closest('.box');
      if (box && !box.contains(e.relatedTarget)) box.classList.remove('over');
    });
    root.addEventListener('drop', (e) => {
      const box = e.target.closest('.box');
      if (!box) return;
      e.preventDefault();
      box.classList.remove('over');
      const code = e.dataTransfer.getData('text/plain');
      if (code && summary().remaining.some((r) => r.code === code)) assign(box.dataset.seller, code, box.dataset.owner);
    });

    root.addEventListener('click', (e) => {
      const t = e.target;
      const box = t.closest('.box');
      if (!box) return;
      const sellerId = box.dataset.seller;
      const owner = box.dataset.owner;
      if (t.dataset.action === 'rm-line') {
        const id = t.closest('.mini').dataset.id;
        const found = window.View.findBoxContainer(state, sellerId, owner);
        if (!found) return;
        found.container.purchases = found.container.purchases.filter((p) => p.id !== id);
        save(); renderAll();
        return;
      }
      if (t.dataset.action === 'rm-seller') {
        const found = window.View.findBoxContainer(state, sellerId, owner);
        if (!found) return;
        const extraMsg = found.scope === 'shared' ? ' (รวมรายการของทุกเด็คในกล่องนี้)' : '';
        if (!confirm(`ลบคนขาย "${found.seller.name}" และการจัดซื้อจากคนนี้${extraMsg}?`)) return;
        found.container.sellers = found.container.sellers.filter((x) => x.id !== sellerId);
        found.container.purchases = found.container.purchases.filter((p) => p.sellerId !== sellerId);
        if (found.container.sellerTotals) delete found.container.sellerTotals[sellerId];
        if (found.container.offers) delete found.container.offers[sellerId];
        save(); renderAll();
        return;
      }
      const toggle = t.closest('[data-action="toggle-offer"]');
      if (toggle) {
        setOffer(sellerId, !isOffer(sellerId, owner), owner);
        save(); renderAll(); popBox(sellerId, owner);
        return;
      }
      if (t.closest('button, input, label')) return;
      const mini = t.closest('.mini');
      if (mini) openPreview(mini.dataset.code);
    });

    root.addEventListener('change', (e) => {
      const box = e.target.closest('.box');
      if (!box) return;
      const found = window.View.findBoxContainer(state, box.dataset.seller, box.dataset.owner);
      if (!found) return;
      const seller = found.seller;
      if (e.target.dataset.field === 'name') seller.name = e.target.value.trim() || 'คนขายไม่มีชื่อ';
      if (e.target.dataset.field === 'shipping') seller.shipping = parseNum(e.target.value) ?? 0;
      if (e.target.dataset.field === 'total') {
        found.container.sellerTotals = found.container.sellerTotals || {};
        const v = parseNum(e.target.value);
        if (v === null) delete found.container.sellerTotals[seller.id];
        else found.container.sellerTotals[seller.id] = v;
      }
      save(); renderAll();
    });

    $('#seller-add').addEventListener('click', () => {
      const s = summary();
      const name = `คนขาย ${s.sellers.length + 1}`;
      if (s.isCombined) {
        const sh = window.View.ensureShared(state);
        sh.sellers.push({ id: uid(), name, shipping: 0, deckIds: activeDeckIds() });
      } else {
        deckSellers().push({ id: uid(), name, shipping: 0 });
      }
      save(); renderAll();
      const names = root.querySelectorAll('input[data-field="name"]');
      const last = names[names.length - 1];
      if (last) {
        last.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        last.select();
      }
    });
  }

  function bindDialogs() {
    $('#dlg-form').addEventListener('submit', submitAssign);
    $('#dlg-pricing').addEventListener('change', syncPricingLabel);
    // ปุ่มจำนวนเร็ว: กล่องราคารวมบันทึกทันที กล่องปกติแค่ตั้งจำนวนแล้วรอกรอกราคา
    $('#dlg-quick').addEventListener('click', (e) => {
      const b = e.target.closest('[data-qty]');
      if (!b) return;
      $('#dlg-qty').value = b.dataset.qty;
      if (pending && pending.lump) $('#dlg-form').requestSubmit();
      else $('#dlg-price').focus();
    });
    $('#dlg-cancel').addEventListener('click', () => { pending = null; $('#dlg').close(); });
    // คลิกที่ใดก็ได้ในหน้าดูรูปใหญ่เพื่อปิด
    $('#preview').addEventListener('click', () => $('#preview').close());
  }

  // ---------- เทียบราคา: หาแผนซื้อที่ถูกที่สุดจากกล่องข้อเสนอ ----------

  let currentPlan = null;

  const boxKey = (b) => `${b.scope === 'shared' ? 'shared' : b.ownerDeckId}::${b.id}`;
  const parseBoxKey = (k) => {
    const i = String(k).indexOf('::');
    return i === -1 ? { owner: undefined, sellerId: k } : { owner: k.slice(0, i), sellerId: k.slice(i + 2) };
  };

  // ข้อเสนอที่ส่งให้ตัวคำนวณ: กล่องที่ยังเป็นข้อเสนอและมีของ (เซ็ต = กล่องที่ตั้งราคารวม)
  function offerSellers(s) {
    return s.sellers
      .filter((b) => b.offer && b.lines.length)
      .map((b) => ({ id: boxKey(b), shipping: b.shipping, ...(typeof b.lump === 'number' ? { total: b.lump } : {}), lines: b.lines }));
  }

  function renderPlan() {
    const body = $('#plan-body');
    const s = summary();
    const offers = offerSellers(s);
    const needs = s.remaining.filter((r) => r.left > 0).map((r) => ({ code: r.code, left: r.left }));
    currentPlan = null;
    $('#plan-confirm').disabled = true;
    if (needs.length === 0) { body.innerHTML = '<p class="empty"><b>ครบแล้ว</b>การ์ดในเด็คได้ครบจากกล่องที่ซื้อแล้ว</p>'; return; }
    if (offers.length === 0) {
      body.innerHTML = `<p class="empty"><b>ยังไม่มีข้อเสนอ</b>สร้างกล่องคนขาย แล้วใส่การ์ดกับราคาที่เขาเสนอ
        (กล่องใหม่จะเป็น "ข้อเสนอ" อยู่แล้ว) ใส่การ์ดใบเดียวกันได้หลายกล่อง</p>`;
      return;
    }
    const plan = window.Plan.planBuy({ needs, sellers: offers });
    currentPlan = plan;
    const byKey = new Map(s.sellers.map((b) => [boxKey(b), b]));
    const nameOf = (k) => (byKey.get(k) || {}).name || '?';
    const needTotal = needs.reduce((a, n) => a + n.left, 0);
    const missingTotal = plan.missing.reduce((a, m) => a + m.qty, 0);
    body.innerHTML = `
      ${plan.exact ? '' : '<p class="warn-note">ข้อเสนอเยอะมาก ใช้วิธีคำนวณแบบประมาณ แผนนี้อาจไม่ใช่ราคาต่ำสุดจริง</p>'}
      <div class="plan-sum">
        <div><span>ได้การ์ด</span><b>${needTotal - missingTotal}/${needTotal} ใบ</b></div>
        <div><span>ค่าการ์ด</span><b>${baht(plan.cardCost)}</b></div>
        <div><span>ค่าส่ง</span><b>${baht(plan.shippingCost)}</b></div>
        <div class="grand"><span>รวมทั้งแผน</span><b>${baht(plan.total)}</b></div>
      </div>
      ${plan.missing.length ? `<p class="warn-note">ยังไม่มีใครเสนอ: ${plan.missing.map((m) => `${esc(cardName(m.code))} ×${m.qty}`).join(', ')}</p>` : ''}
      ${plan.sellers.map((b) => `<div class="plan-seller">
        <div class="order-head"><h3>${esc(nameOf(b.id))}${b.isSet ? ' <span class="muted">· เซ็ตทั้งกล่อง</span>' : ''}</h3><b>${baht(b.total)}</b></div>
        <div class="plan-lines">
          ${b.lines.map((l) => `<div class="plan-line" data-code="${esc(l.code)}">${art(l.code)}<div>
            <div class="nm">${esc(cardName(l.code))}</div>
            <div class="muted">${esc(l.code)} · ×${l.qty}${b.isSet ? '' : l.whole ? ` · เหมา ${baht(l.price)}` : ` · ${baht(l.price)}/ใบ`}</div>
          </div></div>`).join('')}
        </div>
        <div class="muted">ค่าการ์ด ${baht(b.cardCost)} + ค่าส่ง ${baht(b.shipping)}</div>
      </div>`).join('')}
      ${plan.extra.length ? `<p class="muted">ได้เกินจากเซ็ต/เหมา (แถม): ${plan.extra.map((x) => `${esc(cardName(x.code))} ×${x.qty}`).join(', ')}</p>` : ''}
      ${plan.sellers.length ? '' : '<p class="empty">ไม่มีข้อเสนอที่ช่วยได้</p>'}`;
    $('#plan-confirm').disabled = plan.sellers.length === 0;
  }

  // ซื้อตามแผน: กล่องที่ถูกเลือกเป็น "ซื้อแล้ว" จำนวนตามแผน การ์ดที่แผนไม่ใช้ถูกเอาออกจากกล่องนั้น
  function confirmPlan() {
    if (!currentPlan) return;
    const activeSet = new Set(activeDeckIds());
    for (const b of currentPlan.sellers) {
      const { owner, sellerId } = parseBoxKey(b.id);
      const found = window.View.findBoxContainer(state, sellerId, owner);
      if (!found) continue;
      setOffer(sellerId, false, owner);
      if (b.isSet) continue; // เซ็ตซื้อทั้งกล่องตามเดิม
      const taken = new Map(b.lines.map((l) => [l.lineId, l]));
      found.container.purchases = found.container.purchases.flatMap((p) => {
        if (p.sellerId !== sellerId) return [p];
        if (found.scope === 'shared' && !activeSet.has(p.deckId)) return [p];
        const t = taken.get(p.id);
        if (!t) return [];
        return [t.whole ? p : { ...p, qty: t.qty }];
      });
    }
    $('#plan-dlg').close();
    save(); renderAll();
    toast('ยืนยันซื้อตามแผนแล้ว · กล่องที่ไม่ได้เลือกยังเป็นข้อเสนอ');
  }

  function bindPlan() {
    $('#btn-plan').addEventListener('click', () => {
      $('#plan-body').innerHTML = '<p class="muted">กำลังคำนวณ…</p>';
      $('#plan-dlg').showModal();
      // ให้หน้าต่างแสดงก่อน แล้วค่อยคำนวณ (ข้อเสนอเยอะอาจใช้เวลาเกือบวินาที)
      setTimeout(renderPlan, 30);
    });
    $('#plan-close').addEventListener('click', () => $('#plan-dlg').close());
    $('#plan-confirm').addEventListener('click', () => {
      if (!confirm('ยืนยันซื้อตามแผนนี้? กล่องที่ถูกเลือกจะเปลี่ยนเป็น "ซื้อแล้ว" และปรับจำนวนตามแผน')) return;
      confirmPlan();
    });
    $('#plan-body').addEventListener('click', (e) => {
      const line = e.target.closest('.plan-line');
      if (line) openPreview(line.dataset.code);
    });
  }

  // ---------- มือถือ: แผ่นเลือกคนขาย เมนู แท็บ ----------

  function openSheet(code) {
    sheetCode = code;
    const s = summary();
    const row = s.remaining.find((r) => r.code === code);
    setImage($('#sheet-img'), code);
    $('#sheet-title').textContent = cardName(code);
    $('#sheet-sub').textContent = `${code} · ${row && row.left > 0 ? `ยังขาด ${row.left} ใบ` : 'ครบแล้ว'}`;
    $('#sheet-list').innerHTML = s.sellers.map((b) => {
      const owner = b.scope === 'shared' ? 'shared' : b.ownerDeckId;
      const has = b.lines.filter((p) => p.code === code).reduce((a, p) => a + p.qty, 0);
      return `<button type="button" class="seller-pick" data-seller="${esc(b.id)}" data-owner="${esc(owner)}">
        <span>${esc(b.name)}<small>${b.lines.length && b.offer ? 'ข้อเสนอ · ' : ''}${has ? `มีใบนี้แล้ว ×${has} · ` : ''}${b.lines.length} รายการ</small></span>
        <b>${baht(b.total)}</b>
      </button>`;
    }).join('') + '<button type="button" class="seller-pick new" data-seller="new">+ คนขายใหม่</button>';
    $('#sheet').showModal();
  }

  function bindMobile() {
    document.querySelectorAll('[data-mtab]').forEach((b) => b.addEventListener('click', () => showMobileTab(b.dataset.mtab)));

    $('#sheet-list').addEventListener('click', (e) => {
      const b = e.target.closest('[data-seller]');
      if (!b || !sheetCode) return;
      let sellerId = b.dataset.seller;
      let owner = b.dataset.owner;
      if (sellerId === 'new') {
        const s = summary();
        const name = prompt('ชื่อคนขาย', `คนขาย ${s.sellers.length + 1}`);
        if (name === null) return;
        sellerId = uid();
        const clean = name.trim() || 'คนขายไม่มีชื่อ';
        if (s.isCombined) {
          window.View.ensureShared(state).sellers.push({ id: sellerId, name: clean, shipping: 0, deckIds: activeDeckIds() });
          owner = 'shared';
        } else {
          deckSellers().push({ id: sellerId, name: clean, shipping: 0 });
          owner = currentDeck().id;
        }
        save(); renderAll();
      }
      const code = sheetCode;
      $('#sheet').close();
      assign(sellerId, code, owner);
    });
    $('#sheet-close').addEventListener('click', () => $('#sheet').close());
    $('#sheet-preview').addEventListener('click', () => { $('#sheet').close(); openPreview(sheetCode); });
    $('#sheet').addEventListener('close', () => { sheetCode = null; });

    $('#btn-menu').addEventListener('click', () => $('#menu').showModal());
    $('#menu-close').addEventListener('click', () => $('#menu').close());
    // ปุ่มในเมนูกดปุ่มเดิมบนจอคอมแทน (ฟังก์ชันเดียวกัน)
    $('#menu').addEventListener('click', (e) => {
      const b = e.target.closest('[data-proxy]');
      if (!b) return;
      $('#menu').close();
      document.getElementById(b.dataset.proxy).click();
    });
    // แตะพื้นหลังรอบแผ่นเพื่อปิด
    for (const id of ['#sheet', '#menu']) {
      $(id).addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
    }
  }

  // ---------- ส่งออกรูปการ์ดที่ยังขาด ----------

  // รูปสำหรับวาดลงภาพส่งออก ต้องมาจากโดเมนเดียวกัน (รูปจาก optcgapi ตรง ๆ วาดไม่ได้เพราะไม่มี CORS):
  // รูปจากเกมในเครื่อง (start.bat) → รูปที่ติดมากับเว็บ (ถ้ามี) → /api/img บนเว็บ (ดึงจาก optcgapi ฝั่งเซิร์ฟเวอร์) → ลองตรง ๆ เผื่อได้
  function shotSources(code) {
    const bundled = window.Cards.bundledImage(code);
    const proxy = location.protocol === 'file:' ? null : `/api/img?code=${encodeURIComponent(code)}`;
    return [hasGameFolder && window.Cards.gameImage(code), bundled, proxy, state.cards[code] && state.cards[code].image].filter(Boolean);
  }

  async function exportShot() {
    const s = summary();
    const titleName = s.activeDecks.map((d) => d.name).join(' + ');
    const cards = s.remaining.filter((r) => r.left > 0)
      .map((r) => ({ code: r.code, name: cardName(r.code), left: r.left, sources: shotSources(r.code) }));
    if (cards.length === 0) { toast(s.remaining.length ? 'ครบทุกใบแล้ว ไม่มีการ์ดที่ขาด' : 'ยังไม่มีการ์ดในเด็ค'); return; }
    toast('กำลังสร้างรูป…');
    const date = new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
    const blob = await window.Shot.render({
      title: `${titleName} · ยังขาด ${s.missingCount} ใบ`,
      subtitle: `${cards.length} แบบ · ${date}`,
      cards,
    });
    const file = new File([blob], `${titleName.replace(/[\\/:*?"<>|]+/g, '_')}-ขาด.jpg`, { type: 'image/jpeg' });
    // มือถือ: เปิดหน้าแชร์ (ส่งเข้า LINE/Messenger ได้ทันที) ถ้าไม่ได้ค่อยดาวน์โหลด
    if (narrow.matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('ดาวน์โหลดรูปแล้ว');
  }

  // ---------- import .deck ----------

  // เพิ่มการ์ดจากไฟล์ .deck หรือข้อความที่วาง (deck list / HTML ของ oplaytcg) เข้าเด็คปัจจุบัน
  // คืน true ถ้าเพิ่มได้อย่างน้อยหนึ่งใบ
  function addDeckText(text) {
    const { items, skipped } = window.Cards.parseDeckInput(text);
    if (items.length === 0) {
      toast(skipped.length ? `อ่านไม่ได้: ${skipped[0].slice(0, 60)}` : 'ไม่พบการ์ด');
      return false;
    }
    const deck = currentDeck();
    const codes = [];
    for (const { code, qty } of items) {
      const item = deck.items.find((i) => i.code === code);
      if (item) item.qty += qty;
      else deck.items.push({ code, qty });
      if (!codes.includes(code)) codes.push(code);
    }
    save(); renderAll();
    const total = items.reduce((a, i) => a + i.qty, 0);
    toast(`นำเข้า ${total} ใบ (${codes.length} แบบ)${skipped.length ? ` · ข้าม ${skipped.length} บรรทัด` : ''}`);
    codes.forEach((code) => fetchCardInfo(code));
    return true;
  }

  function importDeckFile(file) {
    const reader = new FileReader();
    reader.onload = () => addDeckText(reader.result);
    reader.readAsText(file);
  }

  function bindPaste() {
    const dlg = $('#paste-dlg');
    const text = $('#paste-text');
    const updatePreview = () => {
      const { items, skipped } = window.Cards.parseDeckInput(text.value);
      const total = items.reduce((a, i) => a + i.qty, 0);
      $('#paste-preview').textContent = text.value.trim()
        ? `พบ ${total} ใบ (${items.length} แบบ)${skipped.length ? ` · อ่านไม่ได้ ${skipped.length} บรรทัด` : ''}`
        : '';
    };
    $('#btn-paste').addEventListener('click', () => {
      text.value = '';
      updatePreview();
      dlg.showModal();
      text.focus();
    });
    text.addEventListener('input', updatePreview);
    $('#paste-cancel').addEventListener('click', () => dlg.close());
    $('#paste-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (addDeckText(text.value)) dlg.close();
    });
  }

  // ---------- บันทึกขึ้นเซิร์ฟเวอร์ (Turso) + ประวัติ / กู้คืน ----------

  const SAVE_TEXT = {
    idle: ['กำลังโหลด…', 'กำลังโหลดข้อมูลจากเซิร์ฟเวอร์'],
    saving: ['กำลังบันทึก…', 'กำลังบันทึกขึ้นเซิร์ฟเวอร์'],
    saved: ['บันทึกแล้ว', 'บันทึกแล้ว เปิดจากเครื่องไหนก็เห็นข้อมูลชุดนี้'],
    pending: ['กำลังบันทึก…', 'มีการแก้ไข กำลังจะบันทึก'],
    offline: ['ออฟไลน์', 'ออฟไลน์ แก้ต่อได้ ข้อมูลเก็บไว้ในเครื่อง จะบันทึกเมื่อมีเน็ต'],
    unavailable: ['เก็บในเครื่อง', 'เวอร์ชันนี้ไม่มีเซิร์ฟเวอร์ ข้อมูลเก็บไว้ในเครื่องนี้เท่านั้น'],
  };

  function saveText(status, detail) {
    if (status === 'error') {
      return detail === 'not_configured'
        ? ['ยังไม่ตั้งค่า', 'ฝั่งเซิร์ฟเวอร์ยังไม่ได้ตั้ง TURSO_DATABASE_URL / TURSO_AUTH_TOKEN ข้อมูลเก็บไว้ในเครื่องก่อน']
        : ['บันทึกไม่ได้', `บันทึกไม่ได้ (${detail}) ข้อมูลยังอยู่ในเครื่อง จะลองใหม่`];
    }
    return SAVE_TEXT[status] || ['', ''];
  }

  function renderSaveStatus(status, detail) {
    const [short, long] = saveText(status, detail);
    document.querySelectorAll('.cloud-dot').forEach((d) => { d.dataset.state = status; });
    $('#save-label').textContent = short;
    $('#btn-save').title = `${long} · คลิกเพื่อดูประวัติ / กู้คืน`;
    $('#menu-save-state').textContent = `· ${short}`;
    $('#save-state').textContent = long;
  }

  const REASON_TEXT = {
    auto: 'สำรองอัตโนมัติ',
    overwritten: 'ถูกทับโดยการแก้ที่ใหม่กว่า',
    lost: 'แก้จากอีกเครื่องที่เก่ากว่า (ไม่ได้ใช้)',
    before_restore: 'ก่อนกู้คืน',
  };

  const when = (t) => new Date(t).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  async function renderHistory() {
    const list = $('#history-list');
    list.innerHTML = '<p class="muted">กำลังโหลด…</p>';
    let items;
    try {
      items = await cloud.listHistory();
    } catch (e) {
      list.innerHTML = `<p class="muted">โหลดประวัติไม่ได้ (${esc(e.message === 'offline' ? 'ออฟไลน์' : e.message)})</p>`;
      return;
    }
    if (items.length === 0) {
      list.innerHTML = '<p class="muted">ยังไม่มีประวัติ จะเริ่มสำรองเมื่อมีการแก้ไขครั้งต่อไป</p>';
      return;
    }
    list.innerHTML = items.map((h) => `<div class="history-item">
      <div>
        <b>${esc(when(h.savedAt))}</b> <span class="muted">· ${esc(REASON_TEXT[h.reason] || h.reason)}</span>
        <div class="muted">${h.summary.decks} เด็ค · ${h.summary.cards} ใบ · จัดแล้ว ${h.summary.placed} ใบ · ${h.summary.sellers} คนขาย
          ${h.editedAt ? ` · แก้ล่าสุด ${esc(when(h.editedAt))}` : ''}</div>
      </div>
      <button type="button" class="btn" data-restore="${h.id}">กู้คืน</button>
    </div>`).join('');
  }

  function bindSave() {
    const dlg = $('#history-dlg');
    $('#btn-save').addEventListener('click', () => {
      const st = cloud.getStatus();
      renderSaveStatus(st.status, st.detail);
      dlg.showModal();
      renderHistory();
    });
    $('#history-close').addEventListener('click', () => dlg.close());
    $('#history-list').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-restore]');
      if (!b) return;
      if (!confirm('กู้คืนชุดนี้เป็นข้อมูลล่าสุด? ชุดปัจจุบันจะถูกสำรองไว้ในประวัติก่อน')) return;
      b.disabled = true;
      try {
        await cloud.restore(b.dataset.restore);
        dlg.close();
        toast('กู้คืนแล้ว');
      } catch (err) {
        b.disabled = false;
        toast(`กู้คืนไม่ได้ (${err.message === 'offline' ? 'ออฟไลน์' : err.message})`);
      }
    });

    // สลับแท็บออก/ปิดหน้า → ส่งข้อมูลค้างขึ้นเซิร์ฟเวอร์ทันที, กลับมาที่แท็บ/กลับมาออนไลน์ → ดึงของใหม่
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') cloud.flush();
      else if (document.visibilityState === 'visible') cloud.sync();
    });
    window.addEventListener('pagehide', () => cloud.flush());
    window.addEventListener('focus', () => cloud.sync());
    window.addEventListener('online', () => cloud.sync());
  }

  function initSave() {
    // เปิดไฟล์ตรง ๆ (file://) ไม่มีเซิร์ฟเวอร์ เก็บในเครื่องอย่างเดียว ซ่อนปุ่มประวัติ
    if (location.protocol === 'file:') {
      document.querySelectorAll('[data-cloud]').forEach((el) => { el.hidden = true; });
      document.querySelectorAll('.cloud-dot').forEach((d) => { d.dataset.state = 'off'; });
      cloud = { markDirty() {}, sync() {}, flush() {} };
      refreshMissingCards();
      return;
    }
    cloud = window.Cloud.create({
      // เด็ค/สินค้าที่เปิดอยู่เป็นของแต่ละเครื่อง — ส่งขึ้นเซิร์ฟเวอร์เฉพาะข้อมูลที่ย้ายเป็นคนขายต่อเด็คแล้ว
      getData: () => {
        const keep = state.currentDeckId;
        const keepSell = state.currentSellId;
        const { currentDeckId, currentSellId, ...rest } = state;
        const { state: next, changed } = window.Sellers.migrate(rest);
        if (changed) {
          state = { ...next, currentDeckId: keep, ...(keepSell ? { currentSellId: keepSell } : {}) };
          saveLocal();
        }
        return next;
      },
      applyData: (data) => {
        if (!isValidState(data)) { toast('ข้อมูลจากเซิร์ฟเวอร์ผิดรูปแบบ ไม่ได้นำมาใช้'); return false; }
        const keep = state.currentDeckId;
        const keepSell = state.currentSellId;
        const { state: next, changed } = window.Sellers.migrate({ cards: {}, ...data });
        next.currentDeckId = next.decks.some((d) => d.id === keep) ? keep : next.decks[0].id;
        if (keepSell) next.currentSellId = keepSell;
        state = next;
        saveLocal();
        renderAll();
        return changed;
      },
      // เซิร์ฟเวอร์ยังเป็นลิสต์คนขายกลาง และเวอร์ชันตรงกับเครื่องนี้ → บันทึกชุดที่ย้ายแล้วทับได้
      shouldResave: (data) => window.Sellers.migrate(data).changed,
      isPristine: () => state.decks.every((d) => (d.sellers || []).length === 0 && d.items.length === 0 && d.purchases.length === 0)
        && !(state.shared && ((state.shared.sellers || []).length > 0 || (state.shared.purchases || []).length > 0))
        && !(Array.isArray(state.sellListings) && state.sellListings.some((l) => l && ((l.items || []).length > 0 || l.title || l.price || l.note))),
      onStatus: renderSaveStatus,
      onNotice: () => toast('ใช้ข้อมูลล่าสุดจากอีกเครื่อง · ชุดของเครื่องนี้เก็บไว้ในประวัติ'),
    });
    bindSave();
    renderSaveStatus('idle', '');
    cloud.start().finally(() => refreshMissingCards());
  }

  // ---------- export / import ----------

  function exportData() {
    const { state: next, changed } = window.Sellers.migrate(state);
    if (changed) { state = next; save(); }
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `optcg-deck-buyer-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function importData(file) {
    const reader = new FileReader();
    reader.onload = () => {
      let data;
      try { data = JSON.parse(reader.result); } catch (_) { data = null; }
      if (!isValidState(data)) { toast('ไฟล์ไม่ถูกต้อง ข้อมูลเดิมยังอยู่'); return; }
      if (!confirm('นำเข้าข้อมูลนี้แทนข้อมูลปัจจุบันทั้งหมด?')) return;
      // ไฟล์เก่าที่คนขายอยู่ลิสต์กลาง จะถูกย้ายให้แยกต่อเด็คก่อนบันทึก
      const { state: next } = window.Sellers.migrate({ cards: {}, ...data });
      state = next;
      if (!state.decks.some((d) => d.id === state.currentDeckId)) state.currentDeckId = state.decks[0].id;
      save(); renderAll();
      toast('นำเข้าแล้ว');
    };
    reader.readAsText(file);
  }

  // ---------- มุมมองรวมหลายเด็ค (เชื่อมสด) ----------

  function selectedViewIds() {
    return [...$('#merge-list').querySelectorAll('input[type="checkbox"]:checked')].map((el) => el.value);
  }

  function updateMergePreview() {
    const ids = selectedViewIds();
    const submit = $('#merge-submit');
    const preview = $('#merge-preview');
    if (ids.length < 2) {
      preview.textContent = 'ติ๊กเลือกอย่างน้อย 2 เด็ค';
      submit.disabled = true;
      return;
    }
    const s = window.View.summarizeView(state, ids);
    const total = s.remaining.reduce((a, r) => a + r.need, 0);
    preview.textContent = `รวม ${s.activeDecks.length} เด็ค · ${total} ใบ (ยังขาด ${s.missingCount} ใบ) · ${s.sellers.length} คนขาย`;
    submit.disabled = false;
  }

  function openMergeDialog() {
    if (state.decks.length < 2) {
      toast('ต้องมีอย่างน้อย 2 เด็คก่อนจึงจะดูรวมได้');
      return;
    }
    const active = new Set(activeDeckIds());
    $('#merge-list').innerHTML = state.decks.map((d) => {
      const s = window.View.summarizeView(state, [d.id]);
      const total = d.items.reduce((a, i) => a + i.qty, 0);
      const sub = total === 0 ? 'ยังไม่มีการ์ด' : s.missingCount === 0 ? `ครบแล้ว (${total} ใบ)` : `ขาด ${s.missingCount} / ${total} ใบ`;
      return `<label class="merge-item">
        <input type="checkbox" value="${esc(d.id)}" ${active.has(d.id) ? 'checked' : ''}>
        <span><b>${esc(d.name)}</b><small>${esc(sub)}</small></span>
      </label>`;
    }).join('');
    $('#merge-single').hidden = !isCombined();
    updateMergePreview();
    $('#merge-dlg').showModal();
  }

  function bindMerge() {
    const dlg = $('#merge-dlg');
    $('#merge-list').addEventListener('change', updateMergePreview);
    $('#merge-cancel').addEventListener('click', () => dlg.close());
    $('#merge-single').addEventListener('click', () => {
      viewDeckIds = null;
      saveView();
      dlg.close();
      renderAll();
    });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    $('#merge-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const ids = selectedViewIds();
      if (ids.length < 2) return;
      viewDeckIds = ids;
      state.currentDeckId = ids[0];
      saveView();
      saveLocal();
      dlg.close();
      renderAll();
      toast(`เปิดมุมมองรวม ${ids.length} เด็คแล้ว`);
    });
  }

  // ---------- init ----------

  try { if (localStorage.getItem(THEME_KEY) === 'light') document.documentElement.dataset.theme = 'light'; } catch (_) { /* ใช้ธีมมืด */ }
  $('#btn-export').addEventListener('click', exportData);
  $('#file-import').addEventListener('change', (e) => { if (e.target.files[0]) importData(e.target.files[0]); e.target.value = ''; });
  $('#file-deck').addEventListener('change', (e) => { if (e.target.files[0]) importDeckFile(e.target.files[0]); e.target.value = ''; });
  bindTopbar();
  bindDeck();
  bindBoxes();
  bindDialogs();
  bindPaste();
  const picker = window.CardPicker.create({
    getItems: () => currentDeck().items,
    onAdd: (card) => {
      const deck = currentDeck();
      const code = window.Cards.normalizeCode(card.code);
      const qty = Math.max(1, Math.floor(Number(card.qty) || 1));
      if (card.name) {
        state.cards[code] = {
          name: card.name,
          rarity: card.rarity || '',
          image: card.image || '',
          type: card.type || '',
          cost: card.cost ?? null,
        };
      }
      const item = deck.items.find((i) => i.code === code);
      if (item) item.qty += qty;
      else deck.items.push({ code, qty });
      save(); renderAll();
      toast(`เพิ่ม ${card.name || code} ×${qty} เข้า "${deck.name}"`);
    },
  });
  $('#btn-pick').addEventListener('click', () => picker.open());
  $('#btn-shot').addEventListener('click', exportShot);
  bindPlan();
  bindMerge();
  bindMobile();
  showMobileTab('deck');
  narrow.addEventListener('change', renderAll);
  renderAll();
  // เก็บรูปแบบคนขายต่อเด็คไว้ในเครื่องก่อนซิงก์ ยังไม่ markDirty ที่นี่ กันทับข้อมูลที่ใหม่กว่าบนเซิร์ฟเวอร์
  if (loaded.changed) saveLocal();
  initSave();
})();

// หน้าขายเด็ค: แปะการ์ดกี่ใบก็ได้ เพิ่มหลายสินค้าสลับไปมาได้ บันทึกลงฐานข้อมูล (Turso) และส่งออกรูปขนาด Facebook
(function () {
  'use strict';

  const LEGACY_SELL_KEY = 'optcg-deck-buyer.sell.v1';
  const BUY_KEY = 'optcg-deck-buyer.v2';
  const THEME_KEY = 'optcg-deck-buyer.theme';
  const $ = (sel, el = document) => el.querySelector(sel);

  const hasGameFolder = location.protocol === 'file:'
    || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

  function readJson(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (_) { return null; }
  }

  function loadInitial() {
    let rawBuy = readJson(BUY_KEY);
    let sellerMigrated = false;
    if (window.Sellers.isValid(rawBuy)) {
      const moved = window.Sellers.migrate({ cards: {}, ...rawBuy });
      rawBuy = moved.state;
      sellerMigrated = moved.changed;
    } else {
      rawBuy = null;
    }
    const legacyDraft = readJson(LEGACY_SELL_KEY);
    const { state, migrated } = window.SellStore.normalizeState(rawBuy, legacyDraft);
    if (rawBuy && !state.decks.some((d) => d.id === state.currentDeckId)) {
      state.currentDeckId = state.decks[0].id;
    }
    return { state, migrated, sellerMigrated, legacyDraft: migrated ? legacyDraft : null };
  }

  const initial = loadInitial();
  let state = initial.state;
  let pendingLegacy = initial.legacyDraft;
  let cloud = null;
  const fetched = new Set();
  let renderToken = 0;
  let previewTimer = null;

  function draft() {
    return window.SellStore.activeListing(state);
  }

  function saveLocal() {
    try { localStorage.setItem(BUY_KEY, JSON.stringify(state)); } catch (_) { toast('บันทึกไม่ได้ (พื้นที่เต็มหรือถูกบล็อก)'); }
  }

  function save() {
    saveLocal();
    if (cloud) cloud.markDirty();
  }

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
  }

  function cardName(code) {
    return (state.cards[code] && state.cards[code].name) || code;
  }

  function displaySources(code) {
    const api = state.cards[code] && state.cards[code].image;
    const bundled = window.Cards.bundledImage(code);
    return [hasGameFolder && window.Cards.gameImage(code), api, bundled].filter(Boolean);
  }

  // สำหรับวาดลง canvas ต้องใช้โดเมนเดียวกันเพื่อไม่ติด CORS
  function canvasSources(code) {
    const bundled = window.Cards.bundledImage(code);
    const proxy = location.protocol === 'file:' ? null : `/api/img?code=${encodeURIComponent(code)}`;
    return [hasGameFolder && window.Cards.gameImage(code), bundled, proxy, state.cards[code] && state.cards[code].image].filter(Boolean);
  }

  window.nextImage = (img) => {
    const rest = (img.dataset.fallback || '').split('|').filter(Boolean);
    if (rest.length === 0) { img.remove(); return; }
    img.dataset.fallback = rest.slice(1).join('|');
    img.src = rest[0];
  };

  function art(code) {
    const [first, ...rest] = displaySources(code);
    return `<div class="art"><div class="placeholder"><span>${esc(cardName(code))}</span><small>${esc(code)}</small></div>
      ${first ? `<img src="${esc(first)}" data-fallback="${esc(rest.join('|'))}" alt="${esc(cardName(code))}" loading="lazy" draggable="false" onerror="nextImage(this)">` : ''}</div>`;
  }

  async function fetchCardInfo(code, { silent = false } = {}) {
    const cur = state.cards[code];
    if (cur && cur.name && cur.image && cur.type !== undefined) return;
    if (fetched.has(code)) return;
    fetched.add(code);
    try {
      const info = await window.Cards.lookupCard(code);
      if (info) {
        state.cards[code] = info;
        // ดึงข้อมูลการ์ดเบื้องหลัง (silent) เก็บไว้แค่ในเครื่อง ไม่ดัน editedAt ไปทับการแก้จากเครื่องอื่น
        if (silent) saveLocal();
        else save();
        renderCards();
        schedulePreview();
      }
    } catch (_) { /* ใช้รหัสการ์ดไปก่อน */ }
  }

  function refreshMissingCards() {
    const cur = draft();
    if (!cur) return;
    cur.items.forEach((i) => fetchCardInfo(i.code, { silent: true }));
  }

  function sortedItems() {
    const cur = draft();
    return window.SellShot.sortCards(cur.items, state.cards, cur.sort);
  }

  function cardMeta(code) {
    const c = state.cards[code];
    if (!c) return code;
    if (c.type === 'Leader') return `${code} · Leader`;
    if (typeof c.cost === 'number') return `${code} · Cost ${c.cost}`;
    return code;
  }

  function buildShotOptions() {
    const cur = draft();
    return {
      title: cur.title,
      price: cur.price,
      note: cur.note,
      preset: cur.preset,
      theme: cur.theme,
      showCode: cur.showCode,
      cards: sortedItems().map((i) => {
        const info = state.cards[i.code] || {};
        return {
          code: i.code,
          name: cardName(i.code),
          qty: i.qty,
          sources: canvasSources(i.code),
          // ส่งชนิดการ์ดให้ตัววาดรูปแยก Leader (type / category / isLeader)
          type: info.type || '',
          category: info.category || '',
          isLeader: info.isLeader === true,
        };
      }),
    };
  }

  function renderListingPicker() {
    const cur = draft();
    const sel = $('#sell-select');
    sel.innerHTML = state.sellListings.map((l, idx) =>
      `<option value="${esc(l.id)}" ${l.id === cur.id ? 'selected' : ''}>${esc(window.SellStore.listingLabel(l, idx))}</option>`
    ).join('');
  }

  function renderCards() {
    const cur = draft();
    const total = cur.items.reduce((a, i) => a + i.qty, 0);
    $('#sell-count').textContent = total ? `${total} ใบ · ${cur.items.length} แบบ` : '';
    const el = $('#sell-cards');
    if (cur.items.length === 0) {
      el.innerHTML = '<div class="empty"><b>ยังไม่มีการ์ด</b>พิมพ์รหัสด้านบน วางเด็ค หรือดึงจากหน้าซื้อเด็ค</div>';
      return;
    }
    el.innerHTML = sortedItems().map((i) => `<div class="sell-card" data-code="${esc(i.code)}">
      ${art(i.code)}
      <div class="sell-card-info">
        <div class="nm" title="${esc(cardName(i.code))}">${esc(cardName(i.code))}</div>
        <div class="cd">${esc(cardMeta(i.code))}</div>
      </div>
      <div class="sell-card-ctrl">
        <button type="button" class="btn ghost" data-act="dec" aria-label="ลดจำนวน">−</button>
        <b>×${i.qty}</b>
        <button type="button" class="btn ghost" data-act="inc" aria-label="เพิ่มจำนวน">+</button>
        <button type="button" class="btn ghost danger" data-act="rm" aria-label="ลบ">✕</button>
      </div>
    </div>`).join('');
  }

  async function renderPreview() {
    const cur = draft();
    const token = ++renderToken;
    const stage = $('#sell-stage');
    if (cur.items.length === 0) {
      $('#sell-dim').textContent = '';
      $('#sell-status').textContent = '';
      stage.innerHTML = '<div class="empty"><b>ยังไม่มีการ์ด</b>เพิ่มหรือวางรายการการ์ดทางซ้ายเพื่อดูตัวอย่างรูป Facebook</div>';
      return;
    }
    $('#sell-status').textContent = 'กำลังวาดตัวอย่าง…';
    const canvas = await window.SellShot.renderCanvas(buildShotOptions());
    if (token !== renderToken) return;
    $('#sell-dim').textContent = `${canvas.width} × ${canvas.height} px`;
    $('#sell-status').textContent = '';
    stage.innerHTML = '';
    canvas.className = 'sell-preview-canvas';
    stage.appendChild(canvas);
  }

  function schedulePreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(renderPreview, 120);
  }

  function addItems(items) {
    const cur = draft();
    const codes = [];
    for (const { code, qty } of items) {
      const c = window.Cards.normalizeCode(code);
      const q = Math.floor(Number(qty) || 0);
      if (!c || q < 1) continue;
      const existing = cur.items.find((i) => i.code === c);
      if (existing) existing.qty += q;
      else cur.items.push({ code: c, qty: q });
      if (!codes.includes(c)) codes.push(c);
    }
    save();
    renderListingPicker();
    renderCards();
    schedulePreview();
    codes.forEach((c) => fetchCardInfo(c));
  }

  function addText(text) {
    const { items, skipped } = window.Cards.parseDeckInput(text);
    if (items.length === 0) {
      toast(skipped.length ? `อ่านไม่ได้: ${skipped[0].slice(0, 60)}` : 'ไม่พบการ์ด');
      return false;
    }
    addItems(items);
    const total = items.reduce((a, i) => a + i.qty, 0);
    toast(`เพิ่ม ${total} ใบ (${items.length} แบบ)${skipped.length ? ` · ข้าม ${skipped.length} บรรทัด` : ''}`);
    return true;
  }

  function populateDeckPicker() {
    const sel = $('#sell-from-deck');
    const decks = Array.isArray(state.decks) ? state.decks : [];
    const hasAny = decks.some((d) => Array.isArray(d.items) && d.items.length > 0);
    sel.hidden = !hasAny;
    if (!hasAny) return;
    sel.innerHTML = '<option value="">ดึงจากหน้าซื้อเด็ค…</option>'
      + decks.map((d) => {
        const total = (d.items || []).reduce((a, i) => a + i.qty, 0);
        return `<option value="${esc(d.id)}">${esc(d.name)} (${total} ใบ)</option>`;
      }).join('');
  }

  async function downloadImage() {
    const cur = draft();
    if (cur.items.length === 0) { toast('เพิ่มการ์ดก่อนส่งออกรูป'); return; }
    toast('กำลังสร้างรูป Facebook…');
    const blob = await window.SellShot.renderBlob(buildShotOptions(), 'image/jpeg', 0.92);
    const base = (cur.title || 'optcg-sell').trim().replace(/[\\/:*?"<>|]+/g, '_');
    const file = new File([blob], `${base}-fb.jpg`, { type: 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && window.matchMedia('(max-width: 859px)').matches) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('ดาวน์โหลดรูปแล้ว พร้อมโพสต์ Facebook');
  }

  async function copyImage() {
    const cur = draft();
    if (cur.items.length === 0) { toast('เพิ่มการ์ดก่อนคัดลอกรูป'); return; }
    if (!navigator.clipboard || typeof window.ClipboardItem === 'undefined') {
      toast('เบราว์เซอร์นี้ไม่รองรับคัดลอกรูป กด "ส่งออกรูป FB" แทนครับ');
      return;
    }
    toast('กำลังคัดลอกรูป…');
    try {
      const blob = await window.SellShot.renderBlob(buildShotOptions(), 'image/png');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      toast('คัดลอกรูปแล้ว กด Ctrl+V วางในโพสต์ Facebook ได้เลย');
    } catch (_) {
      toast('คัดลอกไม่ได้ กด "ส่งออกรูป FB" เพื่อดาวน์โหลดแทนครับ');
    }
  }

  function syncInputs() {
    const cur = draft();
    $('#sell-title').value = cur.title;
    $('#sell-price').value = cur.price;
    $('#sell-note').value = cur.note;
    $('#sell-preset').value = cur.preset;
    $('#sell-sort').value = cur.sort || 'input';
    $('#sell-theme').value = cur.theme;
    $('#sell-show-code').checked = !!cur.showCode;
  }

  function renderAll() {
    renderListingPicker();
    populateDeckPicker();
    syncInputs();
    renderCards();
    renderPreview();
  }

  // ---------- บันทึกขึ้นเซิร์ฟเวอร์ (Turso) ----------

  const SAVE_TEXT = {
    idle: ['กำลังโหลด…', 'กำลังโหลดข้อมูลจากเซิร์ฟเวอร์'],
    saving: ['กำลังบันทึก…', 'กำลังบันทึกขึ้นเซิร์ฟเวอร์'],
    saved: ['บันทึกแล้ว', 'บันทึกแล้ว เปิดจากเครื่องไหนก็เห็นสินค้าที่ขายชุดนี้'],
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
    const label = $('#save-label');
    if (label) label.textContent = short;
    const btn = $('#btn-save');
    if (btn) btn.title = `${long} · คลิกเพื่อซิงก์ทันที`;
  }

  function initSave() {
    if (location.protocol === 'file:') {
      document.querySelectorAll('[data-cloud]').forEach((el) => { el.hidden = true; });
      cloud = { markDirty() {}, sync() {}, flush() {}, getStatus: () => ({ status: 'unavailable', detail: '' }) };
      refreshMissingCards();
      return;
    }
    cloud = window.Cloud.create({
      getData: () => {
        const keepDeck = state.currentDeckId;
        const keepSell = state.currentSellId;
        const { currentDeckId, currentSellId, ...rest } = state;
        const { state: next, changed } = window.Sellers.migrate(rest);
        if (changed) {
          state = { ...next, currentDeckId: keepDeck, currentSellId: keepSell };
          saveLocal();
        }
        return next;
      },
      applyData: (data) => {
        if (!window.Sellers.isValid(data)) { toast('ข้อมูลจากเซิร์ฟเวอร์ผิดรูปแบบ ไม่ได้นำมาใช้'); return false; }
        const keepDeck = state.currentDeckId;
        const keepSell = state.currentSellId;
        const moved = window.Sellers.migrate({ cards: {}, ...data });
        const legacy = !window.SellStore.hasSellContent(moved.state) ? pendingLegacy : null;
        const normalized = window.SellStore.normalizeState(moved.state, legacy);
        const next = normalized.state;
        next.currentDeckId = next.decks.some((d) => d.id === keepDeck) ? keepDeck : next.decks[0].id;
        if (next.sellListings.some((l) => l.id === keepSell)) next.currentSellId = keepSell;
        state = next;
        if (normalized.migrated) pendingLegacy = null;
        saveLocal();
        renderAll();
        return moved.changed || normalized.migrated;
      },
      shouldResave: (data) => window.Sellers.migrate(data).changed
        || (!window.SellStore.hasSellContent(data) && window.SellStore.hasSellContent(state)),
      isPristine: () => state.decks.every((d) => (d.sellers || []).length === 0 && d.items.length === 0 && d.purchases.length === 0)
        && !(state.shared && ((state.shared.sellers || []).length > 0 || (state.shared.purchases || []).length > 0))
        && !window.SellStore.hasSellContent(state),
      onStatus: renderSaveStatus,
      onNotice: () => toast('ใช้ข้อมูลล่าสุดจากอีกเครื่อง · ชุดของเครื่องนี้เก็บไว้ในประวัติ'),
    });

    $('#btn-save').addEventListener('click', () => {
      const st = cloud.getStatus();
      const [, long] = saveText(st.status, st.detail);
      toast(long || 'กำลังซิงก์ข้อมูล…');
      cloud.sync();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') cloud.flush();
      else if (document.visibilityState === 'visible') cloud.sync();
    });
    window.addEventListener('pagehide', () => cloud.flush());
    window.addEventListener('focus', () => cloud.sync());
    window.addEventListener('online', () => cloud.sync());

    renderSaveStatus('idle', '');
    cloud.start().finally(() => refreshMissingCards());
  }

  function bindEvents() {
    $('#btn-theme').addEventListener('click', () => {
      const light = document.documentElement.dataset.theme !== 'light';
      if (light) document.documentElement.dataset.theme = 'light';
      else delete document.documentElement.dataset.theme;
      try { localStorage.setItem(THEME_KEY, light ? 'light' : 'dark'); } catch (_) { /* ignore */ }
    });

    // สลับ / เพิ่ม / ลบ สินค้าที่จะขาย
    $('#sell-select').addEventListener('change', (e) => {
      state.currentSellId = e.target.value;
      saveLocal(); // สินค้าที่เปิดดูอยู่เป็นของแต่ละเครื่อง ไม่ต้องซิงก์
      syncInputs();
      renderCards();
      renderPreview();
      refreshMissingCards();
    });

    $('#sell-new').addEventListener('click', () => {
      window.SellStore.addListing(state);
      save();
      renderAll();
      $('#sell-title').focus();
      toast('เพิ่มสินค้าใหม่แล้ว');
    });

    $('#sell-delete').addEventListener('click', () => {
      const cur = draft();
      const idx = state.sellListings.findIndex((l) => l.id === cur.id);
      const label = window.SellStore.listingLabel(cur, Math.max(0, idx));
      if (window.SellStore.hasListingContent(cur) && !confirm(`ลบสินค้า "${label}"?`)) return;
      window.SellStore.deleteListing(state, cur.id);
      save();
      renderAll();
      toast('ลบสินค้าแล้ว');
    });

    for (const [id, key] of [
      ['#sell-title', 'title'],
      ['#sell-price', 'price'],
      ['#sell-note', 'note'],
    ]) {
      $(id).addEventListener('input', (e) => {
        draft()[key] = e.target.value;
        save();
        if (key === 'title') renderListingPicker();
        schedulePreview();
      });
    }
    $('#sell-preset').addEventListener('change', (e) => { draft().preset = e.target.value; save(); schedulePreview(); });
    $('#sell-sort').addEventListener('change', (e) => {
      const cur = draft();
      cur.sort = e.target.value;
      save();
      renderCards();
      schedulePreview();
      if (cur.sort.startsWith('cost')) cur.items.forEach((i) => fetchCardInfo(i.code, { silent: true }));
    });
    $('#sell-theme').addEventListener('change', (e) => { draft().theme = e.target.value; save(); schedulePreview(); });
    $('#sell-show-code').addEventListener('change', (e) => { draft().showCode = e.target.checked; save(); schedulePreview(); });

    $('#sell-add').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = window.Cards.normalizeCode($('#sell-code').value);
      const qty = Math.floor(Number($('#sell-qty').value) || 0);
      if (!code || qty < 1) return;
      addItems([{ code, qty }]);
      $('#sell-code').value = '';
      $('#sell-code').focus();
    });

    $('#sell-cards').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act]');
      const card = e.target.closest('.sell-card');
      if (!btn || !card) return;
      const cur = draft();
      const code = card.dataset.code;
      const item = cur.items.find((i) => i.code === code);
      if (!item) return;
      if (btn.dataset.act === 'inc') item.qty++;
      else if (btn.dataset.act === 'dec') {
        if (item.qty > 1) item.qty--;
        else cur.items = cur.items.filter((i) => i.code !== code);
      } else if (btn.dataset.act === 'rm') {
        cur.items = cur.items.filter((i) => i.code !== code);
      }
      save();
      renderListingPicker();
      renderCards();
      schedulePreview();
    });

    $('#sell-file').addEventListener('change', (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => addText(r.result);
      r.readAsText(f);
      e.target.value = '';
    });

    // ลากไฟล์ .deck มาวางฝั่งซ้าย
    const editor = $('#sell-editor');
    const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
    editor.addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); editor.classList.add('file-over'); } });
    editor.addEventListener('dragleave', (e) => { if (!editor.contains(e.relatedTarget)) editor.classList.remove('file-over'); });
    editor.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      editor.classList.remove('file-over');
      const f = e.dataTransfer.files[0];
      if (f) {
        const r = new FileReader();
        r.onload = () => addText(r.result);
        r.readAsText(f);
      }
    });

    // วางเด็ค / แปะการ์ด
    const dlg = $('#sell-paste-dlg');
    const ta = $('#sell-paste-text');
    const updatePastePreview = () => {
      const { items, skipped } = window.Cards.parseDeckInput(ta.value);
      const total = items.reduce((a, i) => a + i.qty, 0);
      $('#sell-paste-preview').textContent = ta.value.trim()
        ? `พบ ${total} ใบ (${items.length} แบบ)${skipped.length ? ` · อ่านไม่ได้ ${skipped.length} บรรทัด` : ''}`
        : '';
    };
    $('#sell-paste-btn').addEventListener('click', () => { ta.value = ''; updatePastePreview(); dlg.showModal(); ta.focus(); });
    ta.addEventListener('input', updatePastePreview);
    $('#sell-paste-cancel').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    $('#sell-paste-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (addText(ta.value)) dlg.close();
    });

    // ดึงการ์ดจากเด็คในหน้าซื้อเด็ค
    $('#sell-from-deck').addEventListener('change', (e) => {
      const id = e.target.value;
      e.target.value = '';
      if (!id) return;
      const deck = state.decks.find((d) => d.id === id);
      if (!deck || !deck.items.length) { toast('เด็คนี้ยังไม่มีการ์ด'); return; }
      const cur = draft();
      if (!cur.title) {
        cur.title = `ขายเด็ค ${deck.name}`;
        $('#sell-title').value = cur.title;
      }
      addItems(deck.items);
      toast(`ดึงการ์ดจาก "${deck.name}" แล้ว`);
    });

    $('#sell-clear').addEventListener('click', () => {
      const cur = draft();
      if (!window.SellStore.hasListingContent(cur)) return;
      if (!confirm('ล้างการ์ดและข้อความในสินค้ารายการนี้?')) return;
      cur.title = '';
      cur.price = '';
      cur.note = '';
      cur.items = [];
      save();
      renderListingPicker();
      syncInputs();
      renderCards();
      renderPreview();
    });

    $('#sell-download').addEventListener('click', downloadImage);
    $('#sell-copy').addEventListener('click', copyImage);

    const picker = window.CardPicker.create({
      getItems: () => draft().items,
      onAdd: (card) => {
        if (card.name) {
          state.cards[card.code] = {
            name: card.name,
            rarity: card.rarity || '',
            image: card.image || '',
            type: card.type || '',
            cost: card.cost ?? null,
          };
        }
        addItems([{ code: card.code, qty: card.qty || 1 }]);
        toast(`เพิ่ม ${card.name || card.code} ×${card.qty || 1}`);
      },
    });
    $('#sell-pick-btn').addEventListener('click', () => picker.open());
  }

  // ---------- init ----------
  try { if (localStorage.getItem(THEME_KEY) === 'light') document.documentElement.dataset.theme = 'light'; } catch (_) { /* ignore */ }
  if (initial.migrated || initial.sellerMigrated) saveLocal();
  bindEvents();
  renderAll();
  initSave();
})();

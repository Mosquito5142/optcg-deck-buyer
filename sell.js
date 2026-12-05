// หน้าขายเด็ค: แปะการ์ดกี่ใบก็ได้ แล้วส่งออกเป็นรูปภาพขนาด Facebook สำหรับโพสต์ขาย
(function () {
  'use strict';

  const SELL_KEY = 'optcg-deck-buyer.sell.v1';
  const BUY_KEY = 'optcg-deck-buyer.v2';
  const THEME_KEY = 'optcg-deck-buyer.theme';
  const $ = (sel, el = document) => el.querySelector(sel);

  const hasGameFolder = location.protocol === 'file:'
    || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

  function defaultDraft() {
    return {
      title: '',
      price: '',
      note: '',
      preset: 'portrait',
      sort: 'input',
      theme: 'dark',
      showCode: false,
      items: [], // [{ code, qty }]
      cards: {}, // { [code]: { name, rarity, image, type, cost } }
    };
  }

  function loadBuyState() {
    try {
      const s = JSON.parse(localStorage.getItem(BUY_KEY));
      if (s && Array.isArray(s.decks)) return s;
    } catch (_) { /* ไม่มีข้อมูลหน้าซื้อ */ }
    return null;
  }

  function loadDraft() {
    const buy = loadBuyState();
    const baseCards = (buy && buy.cards) || {};
    try {
      const raw = JSON.parse(localStorage.getItem(SELL_KEY));
      if (raw && Array.isArray(raw.items)) {
        return { ...defaultDraft(), ...raw, cards: { ...baseCards, ...(raw.cards || {}) } };
      }
    } catch (_) { /* เริ่มใหม่ */ }
    return { ...defaultDraft(), cards: { ...baseCards } };
  }

  let draft = loadDraft();
  const fetched = new Set();
  let renderToken = 0;
  let previewTimer = null;

  function saveDraft() {
    try { localStorage.setItem(SELL_KEY, JSON.stringify(draft)); } catch (_) { /* ignore */ }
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
    return (draft.cards[code] && draft.cards[code].name) || code;
  }

  function displaySources(code) {
    const api = draft.cards[code] && draft.cards[code].image;
    const bundled = window.Cards.bundledImage(code);
    return [hasGameFolder && window.Cards.gameImage(code), api, bundled].filter(Boolean);
  }

  // สำหรับวาดลง canvas ต้องใช้โดเมนเดียวกันเพื่อไม่ติด CORS
  function canvasSources(code) {
    const bundled = window.Cards.bundledImage(code);
    const proxy = location.protocol === 'file:' ? null : `/api/img?code=${encodeURIComponent(code)}`;
    return [hasGameFolder && window.Cards.gameImage(code), bundled, proxy, draft.cards[code] && draft.cards[code].image].filter(Boolean);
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

  async function fetchCardInfo(code) {
    const cur = draft.cards[code];
    if (cur && cur.name && cur.image && cur.type !== undefined) return;
    if (fetched.has(code)) return;
    fetched.add(code);
    try {
      const info = await window.Cards.lookupCard(code);
      if (info) {
        draft.cards[code] = info;
        saveDraft();
        renderCards();
        schedulePreview();
      }
    } catch (_) { /* ใช้รหัสการ์ดไปก่อน */ }
  }

  function sortedItems() {
    return window.SellShot.sortCards(draft.items, draft.cards, draft.sort);
  }

  function cardMeta(code) {
    const c = draft.cards[code];
    if (!c) return code;
    if (c.type === 'Leader') return `${code} · Leader`;
    if (typeof c.cost === 'number') return `${code} · Cost ${c.cost}`;
    return code;
  }

  function buildShotOptions() {
    return {
      title: draft.title,
      price: draft.price,
      note: draft.note,
      preset: draft.preset,
      theme: draft.theme,
      showCode: draft.showCode,
      cards: sortedItems().map((i) => ({
        code: i.code,
        name: cardName(i.code),
        qty: i.qty,
        sources: canvasSources(i.code),
      })),
    };
  }

  function renderCards() {
    const total = draft.items.reduce((a, i) => a + i.qty, 0);
    $('#sell-count').textContent = total ? `${total} ใบ · ${draft.items.length} แบบ` : '';
    const el = $('#sell-cards');
    if (draft.items.length === 0) {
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
    const token = ++renderToken;
    const stage = $('#sell-stage');
    if (draft.items.length === 0) {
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
    const codes = [];
    for (const { code, qty } of items) {
      const c = window.Cards.normalizeCode(code);
      const q = Math.floor(Number(qty) || 0);
      if (!c || q < 1) continue;
      const existing = draft.items.find((i) => i.code === c);
      if (existing) existing.qty += q;
      else draft.items.push({ code: c, qty: q });
      if (!codes.includes(c)) codes.push(c);
    }
    saveDraft();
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
    const buy = loadBuyState();
    const sel = $('#sell-from-deck');
    if (!buy || !buy.decks.length) { sel.hidden = true; return; }
    sel.innerHTML = '<option value="">ดึงจากหน้าซื้อเด็ค…</option>'
      + buy.decks.map((d) => {
        const total = (d.items || []).reduce((a, i) => a + i.qty, 0);
        return `<option value="${esc(d.id)}">${esc(d.name)} (${total} ใบ)</option>`;
      }).join('');
  }

  async function downloadImage() {
    if (draft.items.length === 0) { toast('เพิ่มการ์ดก่อนส่งออกรูป'); return; }
    toast('กำลังสร้างรูป Facebook…');
    const blob = await window.SellShot.renderBlob(buildShotOptions(), 'image/jpeg', 0.92);
    const base = (draft.title || 'optcg-sell').trim().replace(/[\\/:*?"<>|]+/g, '_');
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
    if (draft.items.length === 0) { toast('เพิ่มการ์ดก่อนคัดลอกรูป'); return; }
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
    $('#sell-title').value = draft.title;
    $('#sell-price').value = draft.price;
    $('#sell-note').value = draft.note;
    $('#sell-preset').value = draft.preset;
    $('#sell-sort').value = draft.sort || 'input';
    $('#sell-theme').value = draft.theme;
    $('#sell-show-code').checked = !!draft.showCode;
  }

  function bindEvents() {
    $('#btn-theme').addEventListener('click', () => {
      const light = document.documentElement.dataset.theme !== 'light';
      if (light) document.documentElement.dataset.theme = 'light';
      else delete document.documentElement.dataset.theme;
      try { localStorage.setItem(THEME_KEY, light ? 'light' : 'dark'); } catch (_) { /* ignore */ }
    });

    for (const [id, key] of [
      ['#sell-title', 'title'],
      ['#sell-price', 'price'],
      ['#sell-note', 'note'],
    ]) {
      $(id).addEventListener('input', (e) => {
        draft[key] = e.target.value;
        saveDraft();
        schedulePreview();
      });
    }
    $('#sell-preset').addEventListener('change', (e) => { draft.preset = e.target.value; saveDraft(); schedulePreview(); });
    $('#sell-sort').addEventListener('change', (e) => {
      draft.sort = e.target.value;
      saveDraft();
      renderCards();
      schedulePreview();
      if (draft.sort.startsWith('cost')) draft.items.forEach((i) => fetchCardInfo(i.code));
    });
    $('#sell-theme').addEventListener('change', (e) => { draft.theme = e.target.value; saveDraft(); schedulePreview(); });
    $('#sell-show-code').addEventListener('change', (e) => { draft.showCode = e.target.checked; saveDraft(); schedulePreview(); });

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
      const code = card.dataset.code;
      const item = draft.items.find((i) => i.code === code);
      if (!item) return;
      if (btn.dataset.act === 'inc') item.qty++;
      else if (btn.dataset.act === 'dec') {
        if (item.qty > 1) item.qty--;
        else draft.items = draft.items.filter((i) => i.code !== code);
      } else if (btn.dataset.act === 'rm') {
        draft.items = draft.items.filter((i) => i.code !== code);
      }
      saveDraft();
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
      const buy = loadBuyState();
      const deck = buy && buy.decks.find((d) => d.id === id);
      if (!deck || !deck.items.length) { toast('เด็คนี้ยังไม่มีการ์ด'); return; }
      if (!draft.title) {
        draft.title = `ขายเด็ค ${deck.name}`;
        $('#sell-title').value = draft.title;
      }
      addItems(deck.items);
      toast(`ดึงการ์ดจาก "${deck.name}" แล้ว`);
    });

    $('#sell-clear').addEventListener('click', () => {
      if (draft.items.length === 0 && !draft.title && !draft.price && !draft.note) return;
      if (!confirm('ล้างรายการการ์ดและข้อความในหน้าขายทั้งหมด?')) return;
      draft = { ...defaultDraft(), preset: draft.preset, sort: draft.sort, theme: draft.theme, showCode: draft.showCode, cards: draft.cards };
      saveDraft();
      syncInputs();
      renderCards();
      renderPreview();
    });

    $('#sell-download').addEventListener('click', downloadImage);
    $('#sell-copy').addEventListener('click', copyImage);

    const picker = window.CardPicker.create({
      getItems: () => draft.items,
      onAdd: (card) => {
        if (card.name) {
          draft.cards[card.code] = {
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
  populateDeckPicker();
  syncInputs();
  bindEvents();
  renderCards();
  draft.items.forEach((i) => fetchCardInfo(i.code));
  renderPreview();
})();

// หน้าปกขายเด็ค Cardfight!! Vanguard: ค้นการ์ด, นำเข้า Deck Log, ปัก Hero / G-Zone แล้วส่งออกรูป
(function () {
  'use strict';

  const KEY = 'optcg-deck-buyer.vg.v1';
  const THEME_KEY = 'optcg-deck-buyer.theme';
  const NOTE = 'การ์ดแท้ · แพ็กกันกระแทกส่งไว';
  const $ = (sel, el = document) => el.querySelector(sel);

  function readJson(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (_) { return null; }
  }

  function uid() {
    return Math.random().toString(36).slice(2, 10);
  }

  function blankDeck() {
    return {
      id: uid(),
      title: '',
      price: '',
      note: NOTE,
      preset: 'square',
      theme: 'light',
      showCode: false,
      era: 'auto',
      clan: '',
      lang: 'en',
      items: [],
    };
  }

  function loadState() {
    const raw = readJson(KEY);
    if (!raw || !Array.isArray(raw.decks) || raw.decks.length === 0) {
      const deck = blankDeck();
      return { currentId: deck.id, decks: [deck] };
    }
    const decks = raw.decks.map((deck) => ({ ...blankDeck(), ...deck, items: Array.isArray(deck.items) ? deck.items : [] }));
    const currentId = decks.some((deck) => deck.id === raw.currentId) ? raw.currentId : decks[0].id;
    return { currentId, decks };
  }

  let state = loadState();
  let results = [];
  let renderToken = 0;
  let previewTimer = 0;

  function draft() {
    return state.decks.find((deck) => deck.id === state.currentId) || state.decks[0];
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) { /* เต็มโควตาก็ยังวาดรูปได้ */ }
  }

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, 2800);
  }

  function proxyImage(card) {
    if (!card || !card.file) return '';
    const lang = card.lang === 'jp' ? 'jp' : 'en';
    return `/api/img?vg=${lang}&file=${encodeURIComponent(card.file)}`;
  }

  function eraBadge(deck) {
    if (deck.era && deck.era !== 'auto') return window.VgCore.eraLabel(deck.era);
    const inferred = window.VgCore.inferEra(deck.items);
    return inferred ? inferred.label : '';
  }

  function buildShotOptions() {
    const deck = draft();
    const cards = deck.items.map((item) => ({
      ...item,
      sources: [proxyImage(item)].filter(Boolean),
    }));
    return {
      title: deck.title,
      price: deck.price,
      note: deck.note,
      preset: deck.preset,
      theme: deck.theme,
      showCode: deck.showCode,
      eraLabel: eraBadge(deck),
      clan: deck.clan,
      cards,
    };
  }

  function fillClanList() {
    const list = $('#vg-clan-list');
    const names = [...window.VgCore.CLANS, ...window.VgCore.NATIONS];
    list.innerHTML = names.map((name) => `<option value="${esc(name)}"></option>`).join('');
  }

  function syncInputs() {
    const deck = draft();
    $('#vg-title').value = deck.title || '';
    $('#vg-price').value = deck.price || '';
    $('#vg-note').value = deck.note || '';
    $('#vg-preset').value = deck.preset || 'square';
    $('#vg-theme').value = deck.theme === 'dark' ? 'dark' : 'light';
    $('#vg-era').value = deck.era || 'auto';
    $('#vg-clan').value = deck.clan || '';
    $('#vg-lang').value = deck.lang === 'jp' ? 'jp' : 'en';
    $('#vg-show-code').checked = !!deck.showCode;
  }

  function readInputs() {
    const deck = draft();
    deck.title = $('#vg-title').value;
    deck.price = $('#vg-price').value;
    deck.note = $('#vg-note').value;
    deck.preset = $('#vg-preset').value;
    deck.theme = $('#vg-theme').value === 'dark' ? 'dark' : 'light';
    deck.era = $('#vg-era').value || 'auto';
    deck.clan = $('#vg-clan').value.trim();
    deck.lang = $('#vg-lang').value === 'jp' ? 'jp' : 'en';
    deck.showCode = $('#vg-show-code').checked;
  }

  function renderPicker() {
    const deck = draft();
    $('#vg-select').innerHTML = state.decks.map((item, index) => {
      const name = item.title.trim() || `เด็ค ${index + 1}`;
      const total = item.items.reduce((sum, card) => sum + (Number(card.qty) || 0), 0);
      return `<option value="${esc(item.id)}" ${item.id === deck.id ? 'selected' : ''}>${esc(name)}${total ? ` (${total})` : ''}</option>`;
    }).join('');
  }

  function cardRow(item, zone) {
    const hero = zone === 'hero';
    const gzone = zone === 'gzone';
    const meta = [
      item.code,
      item.grade != null && item.grade !== '' ? `G${item.grade}` : '',
      window.VgCore.isTrigger(item) ? 'Trigger' : '',
      gzone ? 'G-Zone' : '',
    ].filter(Boolean).join(' · ');
    return `<div class="sell-card ${hero ? 'is-hero' : ''} ${gzone ? 'is-gzone' : ''}" data-code="${esc(item.code)}">
      <div class="art">${proxyImage(item) ? `<img src="${esc(proxyImage(item))}" alt="" loading="lazy">` : `<div class="placeholder"><span>${esc(item.code)}</span></div>`}</div>
      <div class="sell-card-info">
        <div class="nm" title="${esc(item.name || item.code)}">${esc(item.name || item.code)}</div>
        <div class="cd">${esc(meta)}</div>
      </div>
      <div class="sell-card-ctrl">
        ${gzone ? '' : `<button type="button" class="btn ghost ${hero ? 'primary' : ''}" data-act="hero" title="ปักเป็นการ์ด Hero">${hero ? 'Hero' : 'ปัก'}</button>`}
        <button type="button" class="btn ghost" data-act="gzone" title="สลับโซน G-Zone">${gzone ? 'ออกจาก G' : 'G'}</button>
        <button type="button" class="btn ghost" data-act="dec" aria-label="ลดจำนวน">−</button>
        <b>×${item.qty}</b>
        <button type="button" class="btn ghost" data-act="inc" aria-label="เพิ่มจำนวน">+</button>
        <button type="button" class="btn ghost danger" data-act="rm" aria-label="ลบ">✕</button>
      </div>
    </div>`;
  }

  function renderCards() {
    const deck = draft();
    const total = deck.items.reduce((sum, card) => sum + (Number(card.qty) || 0), 0);
    $('#vg-count').textContent = total ? `${total} ใบ · ${deck.items.length} แบบ` : '';
    const split = window.VgCore.splitDeck(deck.items);
    const el = $('#vg-cards');
    if (deck.items.length === 0) {
      el.innerHTML = '<div class="empty"><b>ยังไม่มีการ์ด</b>ค้นหา วางลิสต์ หรือนำเข้ารหัส Deck Log</div>';
      return;
    }
    const blocks = [];
    if (split.heroes.length) blocks.push(`<h4 class="vg-zone-label">Hero</h4>${split.heroes.map((card) => cardRow(card, 'hero')).join('')}`);
    if (split.main.length) blocks.push(`<h4 class="vg-zone-label">เด็คหลัก</h4>${split.main.map((card) => cardRow(card, 'main')).join('')}`);
    if (split.gzone.length) blocks.push(`<h4 class="vg-zone-label">G-Zone</h4>${split.gzone.map((card) => cardRow(card, 'gzone')).join('')}`);
    el.innerHTML = blocks.join('');
  }

  function renderResults() {
    const el = $('#vg-results');
    if (!results.length) {
      el.innerHTML = '';
      return;
    }
    el.innerHTML = results.map((card) => `<button type="button" class="vg-hit" data-code="${esc(card.code)}">
      ${proxyImage(card) ? `<img src="${esc(proxyImage(card))}" alt="">` : '<span class="vg-hit-fallback"></span>'}
      <b>${esc(card.name || card.code)}</b>
      <small>${esc(card.code)}${card.grade != null ? ` · G${card.grade}` : ''}${card.gZone ? ' · G' : ''}</small>
    </button>`).join('');
  }

  async function renderPreview() {
    const deck = draft();
    const token = ++renderToken;
    const stage = $('#vg-stage');
    if (!deck.items.length) {
      $('#vg-dim').textContent = '';
      $('#vg-status').textContent = '';
      stage.innerHTML = '<div class="empty"><b>ยังไม่มีการ์ด</b>ค้นหา วางลิสต์ หรือใส่รหัส Deck Log</div>';
      return;
    }
    $('#vg-status').textContent = 'กำลังวาดตัวอย่าง…';
    const canvas = await window.VgShot.renderCanvas(buildShotOptions());
    if (token !== renderToken) return;
    $('#vg-dim').textContent = `${canvas.width} × ${canvas.height} px`;
    $('#vg-status').textContent = '';
    stage.innerHTML = '';
    canvas.className = 'sell-preview-canvas';
    stage.appendChild(canvas);
  }

  function schedulePreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(renderPreview, 140);
  }

  function upsert(card, qty) {
    const deck = draft();
    const code = window.VgCore.normalizeCode(card.code);
    const era = window.VgCore.eraOf(code);
    if (!era) {
      toast('ชุดนี้อยู่นอกยุคที่ขาย (ตัดก่อน BT10)');
      return false;
    }
    const add = window.VgCore.clampQty(qty);
    const item = deck.items.find((row) => row.code === code);
    if (item) item.qty = window.VgCore.clampQty(item.qty + add);
    else {
      const next = {
        code,
        name: card.name || code,
        qty: add,
        grade: card.grade != null ? card.grade : null,
        kind: card.kind || 0,
        trigger: !!card.trigger,
        era: era.id,
        eraLabel: era.label,
        file: card.file || '',
        lang: card.lang === 'jp' ? 'jp' : (card.lang || deck.lang || 'en'),
        rare: card.rare || '',
        hero: false,
        gZone: card.gZone === true,
      };
      if (!next.gZone && !deck.items.some((row) => row.hero && !window.VgCore.isGZone(row)) && Number(next.grade) >= 3) {
        next.hero = true;
      }
      deck.items.push(next);
    }
    if (!deck.clan && card.clan) deck.clan = card.clan;
    return true;
  }

  async function lookupCode(code) {
    const lang = draft().lang === 'jp' ? 'jp' : 'en';
    const res = await fetch(`/api/vg-cards?${new URLSearchParams({ q: code, lang, special: '1' })}`);
    if (!res.ok) return null;
    const data = await res.json();
    const want = window.VgCore.normalizeCode(code);
    return (data.cards || []).find((card) => card.code === want) || (data.cards || [])[0] || null;
  }

  async function addManual(code, qty) {
    const parsed = window.VgCore.parseDeckLine(`${qty}x ${code}`);
    if (!parsed) { toast('อ่านรหัสการ์ดไม่ได้'); return; }
    let info = null;
    try { info = await lookupCode(parsed.code); } catch (_) { info = null; }
    if (!upsert(info || { code: parsed.code, name: parsed.code }, parsed.qty)) return;
    save();
    renderPicker();
    renderCards();
    schedulePreview();
  }

  function addParsedItems(items) {
    let added = 0;
    items.forEach((item) => {
      if (upsert({ code: item.code, name: item.name || item.code, grade: item.grade, kind: item.kind, trigger: item.trigger, era: item.era, file: item.file, lang: item.lang, gZone: item.gZone, rare: item.rare }, item.qty || 1)) {
        added += 1;
      }
    });
    return added;
  }

  async function enrichMissing() {
    const deck = draft();
    const pending = deck.items.filter((item) => item.code && !item.file);
    await Promise.all(pending.map(async (item) => {
      try {
        const info = await lookupCode(item.code);
        if (!info) return;
        item.name = info.name || item.name;
        item.grade = info.grade;
        item.kind = info.kind;
        item.trigger = info.trigger;
        item.file = info.file;
        item.lang = info.lang;
        item.era = info.era || item.era;
        item.eraLabel = info.eraLabel || item.eraLabel;
        if (info.gZone && item.gZone !== false) item.gZone = true;
      } catch (_) { /* คงรหัสไว้ก่อน */ }
    }));
  }

  async function importText(text, { replace = false } = {}) {
    const parsed = window.VgCore.parseDeckText(text);
    if (parsed.decklog) {
      await importDecklog(parsed.decklog, { replace: true });
      return;
    }
    if (!parsed.items.length) {
      toast(parsed.skipped.length ? 'ไม่มีการ์ดในยุคที่ขาย' : 'ไม่พบรายการ');
      return;
    }
    if (replace) draft().items = [];
    addParsedItems(parsed.items.map((item) => ({ code: item.code, name: item.code, qty: item.qty })));
    toast(`เพิ่ม ${parsed.items.length} แบบ${parsed.skipped.length ? ` · ข้าม ${parsed.skipped.length} บรรทัด` : ''}`);
    save();
    renderCards();
    schedulePreview();
    await enrichMissing();
    save();
    renderCards();
    schedulePreview();
  }

  async function importDecklog(code, { replace = true } = {}) {
    const lang = draft().lang === 'jp' ? 'jp' : 'en';
    const clean = String(code || '').trim();
    if (!clean) { toast('ใส่รหัส Deck Log'); return; }
    $('#vg-status').textContent = 'กำลังเปิด Deck Log…';
    let data;
    try {
      const res = await fetch(`/api/vg-decklog?${new URLSearchParams({ code: clean, lang })}`);
      data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'fail');
    } catch (_) {
      $('#vg-status').textContent = '';
      toast('เปิดรหัส Deck Log ไม่ได้');
      return;
    }
    const deck = draft();
    if (replace) deck.items = [];
    if (!deck.title && data.title) deck.title = data.title;
    if (!deck.clan && data.clan) deck.clan = data.clan;
    if ((!deck.era || deck.era === 'auto') && data.era) deck.era = 'auto';
    addParsedItems(data.cards || []);
    syncInputs();
    save();
    renderPicker();
    renderCards();
    schedulePreview();
    toast(`นำเข้า ${data.cards.length} แบบจาก ${data.code}`);
  }

  async function searchCards() {
    const q = $('#vg-q').value.trim();
    if (!q) { toast('พิมพ์ชื่อหรือรหัสชุด'); return; }
    const deck = draft();
    const params = new URLSearchParams({
      q,
      lang: deck.lang === 'jp' ? 'jp' : 'en',
      era: $('#vg-search-era').value,
      clan: deck.clan || '',
      grade: $('#vg-grade').value,
    });
    if ($('#vg-special').checked) params.set('special', '1');
    $('#vg-search-hint').textContent = 'กำลังค้น Deck Log…';
    try {
      const res = await fetch(`/api/vg-cards?${params}`);
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error('fail');
      results = data.cards || [];
      $('#vg-search-hint').textContent = results.length ? `พบ ${results.length} ใบ · คลิกเพื่อเพิ่ม` : 'ไม่พบการ์ดในยุคที่ขาย';
      renderResults();
    } catch (_) {
      $('#vg-search-hint').textContent = 'ค้นไม่สำเร็จ — ตรวจเน็ตหรือลองใหม่';
      toast('ค้นการ์ดไม่สำเร็จ');
    }
  }

  async function downloadImage() {
    const deck = draft();
    if (!deck.items.length) { toast('เพิ่มการ์ดก่อนส่งออกรูป'); return; }
    toast('กำลังสร้างรูปปก…');
    const blob = await window.VgShot.renderBlob(buildShotOptions(), 'image/jpeg', 0.92);
    const base = (deck.title || 'vanguard-cover').trim().replace(/[\\/:*?"<>|]+/g, '_') || 'vanguard-cover';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${base}.jpg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1200);
    toast('ดาวน์โหลดรูป JPEG แล้ว');
  }

  async function copyImage() {
    const deck = draft();
    if (!deck.items.length) { toast('เพิ่มการ์ดก่อนคัดลอก'); return; }
    const blob = await window.VgShot.renderBlob(buildShotOptions(), 'image/png');
    if (navigator.clipboard && window.ClipboardItem) {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        toast('คัดลอกรูปแล้ว');
        return;
      } catch (_) { /* ตกไปดาวน์โหลด */ }
    }
    await downloadImage();
  }

  function onCardClick(event) {
    const button = event.target.closest('[data-act]');
    if (!button) return;
    const row = button.closest('[data-code]');
    const deck = draft();
    const item = deck.items.find((card) => card.code === row.dataset.code);
    if (!item) return;
    const act = button.dataset.act;
    if (act === 'inc') item.qty = window.VgCore.clampQty(item.qty + 1);
    else if (act === 'dec') item.qty = Math.max(1, item.qty - 1);
    else if (act === 'rm') deck.items = deck.items.filter((card) => card !== item);
    else if (act === 'hero') {
      item.hero = !item.hero;
      if (item.hero) item.gZone = false;
    } else if (act === 'gzone') {
      const on = window.VgCore.isGZone(item);
      item.gZone = !on;
      if (item.gZone) item.hero = false;
    } else return;
    save();
    renderCards();
    schedulePreview();
  }

  function bind() {
    $('#btn-theme').addEventListener('click', () => {
      const light = document.documentElement.dataset.theme !== 'light';
      if (light) document.documentElement.dataset.theme = 'light';
      else delete document.documentElement.dataset.theme;
      try { localStorage.setItem(THEME_KEY, light ? 'light' : 'dark'); } catch (_) { /* ไม่จำธีมก็ได้ */ }
    });

    ['vg-title', 'vg-price', 'vg-note', 'vg-preset', 'vg-theme', 'vg-era', 'vg-clan', 'vg-lang'].forEach((id) => {
      $('#' + id).addEventListener('input', () => { readInputs(); save(); renderPicker(); schedulePreview(); });
      $('#' + id).addEventListener('change', () => { readInputs(); save(); renderPicker(); schedulePreview(); });
    });
    $('#vg-show-code').addEventListener('change', () => { readInputs(); save(); schedulePreview(); });

    $('#vg-select').addEventListener('change', (event) => {
      state.currentId = event.target.value;
      save();
      syncInputs();
      renderCards();
      renderPreview();
    });
    $('#vg-new').addEventListener('click', () => {
      const deck = blankDeck();
      state.decks.push(deck);
      state.currentId = deck.id;
      save();
      syncInputs();
      renderPicker();
      renderCards();
      renderPreview();
    });
    $('#vg-delete').addEventListener('click', () => {
      if (!confirm('ลบเด็คนี้?')) return;
      state.decks = state.decks.filter((deck) => deck.id !== state.currentId);
      if (!state.decks.length) state.decks.push(blankDeck());
      state.currentId = state.decks[0].id;
      save();
      syncInputs();
      renderPicker();
      renderCards();
      renderPreview();
    });
    $('#vg-clear').addEventListener('click', () => {
      draft().items = [];
      save();
      renderCards();
      renderPreview();
    });
    $('#vg-search').addEventListener('click', searchCards);
    $('#vg-q').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); searchCards(); }
    });
    $('#vg-results').addEventListener('click', (event) => {
      const hit = event.target.closest('.vg-hit');
      if (!hit) return;
      const card = results.find((item) => item.code === hit.dataset.code);
      if (!card) return;
      const qty = Math.floor(Number($('#vg-qty').value) || 4);
      if (!upsert(card, qty)) return;
      save();
      renderPicker();
      renderCards();
      schedulePreview();
      toast(`เพิ่ม ${card.name}`);
    });
    $('#vg-decklog-form').addEventListener('submit', (event) => {
      event.preventDefault();
      importDecklog($('#vg-decklog').value, { replace: true });
    });
    $('#vg-add').addEventListener('submit', (event) => {
      event.preventDefault();
      const code = $('#vg-code').value;
      const qty = $('#vg-qty').value;
      $('#vg-code').value = '';
      addManual(code, qty);
    });
    $('#vg-paste-btn').addEventListener('click', () => $('#vg-paste-dlg').showModal());
    $('#vg-paste-cancel').addEventListener('click', () => $('#vg-paste-dlg').close());
    $('#vg-paste-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const text = $('#vg-paste-text').value;
      $('#vg-paste-dlg').close();
      importText(text);
    });
    $('#vg-cards').addEventListener('click', onCardClick);
    $('#vg-download').addEventListener('click', downloadImage);
    $('#vg-copy').addEventListener('click', copyImage);
  }

  try {
    if (localStorage.getItem(THEME_KEY) === 'light') document.documentElement.dataset.theme = 'light';
  } catch (_) { /* ใช้ธีมเริ่มต้น */ }

  fillClanList();
  syncInputs();
  renderPicker();
  renderCards();
  bind();
  renderPreview();
})();

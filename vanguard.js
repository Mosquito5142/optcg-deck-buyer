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
      sort: 'grade',
      mode: 'deck',
      useCover: true,
      bulkGrouped: false,
      coverCount: 12,
      perPage: 28,
      totalText: '',
      items: [],
    };
  }

  function loadState() {
    const raw = readJson(KEY);
    if (!raw || !Array.isArray(raw.decks) || raw.decks.length === 0) {
      const deck = blankDeck();
      return { currentId: deck.id, decks: [deck] };
    }
    const decks = raw.decks.map((deck) => {
      const items = Array.isArray(deck.items) ? deck.items.map((item, index) => ({
        ...item,
        seq: item && item.seq != null ? item.seq : index + 1,
      })) : [];
      return { ...blankDeck(), ...deck, items };
    });
    const currentId = decks.some((deck) => deck.id === raw.currentId) ? raw.currentId : decks[0].id;
    return { currentId, decks };
  }

  let state = loadState();
  let results = [];
  let renderToken = 0;
  let previewTimer = 0;
  let pageIndex = 0;
  let enrichToken = 0;
  let statusNote = '';

  function draft() {
    return state.decks.find((deck) => deck.id === state.currentId) || state.decks[0];
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) { /* เต็มโควตาก็ยังวาดรูปได้ */ }
  }

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function setStatus(text) {
    statusNote = text || '';
    const el = $('#vg-status');
    if (el) el.textContent = statusNote;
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

  function shotCards() {
    return draft().items.map((item) => ({
      ...item,
      sources: [proxyImage(item)].filter(Boolean),
    }));
  }

  function buildShotOptions() {
    const deck = draft();
    return {
      title: deck.title,
      price: deck.price,
      note: deck.note,
      preset: deck.preset,
      theme: deck.theme,
      showCode: deck.showCode,
      eraLabel: eraBadge(deck),
      clan: deck.clan,
      sort: deck.sort,
      cards: shotCards(),
    };
  }

  function bulkPlan() {
    const deck = draft();
    return window.VgCore.planBulkPages({
      cards: shotCards(),
      includeCover: deck.useCover !== false,
      coverCount: deck.coverCount,
      perPage: deck.perPage,
      totalText: deck.totalText,
      sort: deck.sort,
    });
  }

  function bulkOptions(plan, index) {
    const deck = draft();
    const page = plan.pages[index];
    return {
      kind: page.kind,
      showPrice: page.kind === 'cover' || index === 0,
      title: deck.title,
      price: deck.price,
      note: deck.note,
      theme: deck.theme,
      showCode: deck.showCode,
      grouped: !!deck.bulkGrouped,
      sort: deck.sort,
      eraLabel: eraBadge(deck),
      clan: deck.clan,
      countLabel: plan.countLabel,
      badge: page.badge,
      label: page.label,
      zoneLabel: page.zoneLabel || '',
      cards: page.cards,
    };
  }

  function setPlan() {
    return window.VgCore.planSetPages({ cards: shotCards() });
  }

  function setOptions(plan, index) {
    const deck = draft();
    const page = plan.pages[index];
    return {
      kind: 'set',
      setCode: page.setCode,
      title: deck.title,
      price: deck.price,
      note: deck.note,
      preset: deck.preset,
      theme: deck.theme,
      showCode: deck.showCode,
      countLabel: page.countLabel,
      badge: page.badge,
      bands: page.bands,
    };
  }

  function renderPageTabs(plan) {
    const el = $('#vg-pages');
    const mode = draft().mode;
    if ((mode !== 'bulk' && mode !== 'set') || !plan.pages.length) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    if (pageIndex >= plan.pages.length) pageIndex = 0;
    el.hidden = false;
    el.innerHTML = plan.pages.map((page, index) => {
      const label = mode === 'set'
        ? `${esc(page.setCode)} (${page.cardCount})`
        : `${page.badge} ${page.kind === 'cover' ? 'ปก' : 'รายการ'}`;
      return `<button type="button" class="btn ${index === pageIndex ? 'primary' : 'ghost'}" data-page="${index}">${label}</button>`;
    }).join('');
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
    $('#vg-clan').value = deck.clan || '';
    $('#vg-lang').value = deck.lang === 'jp' ? 'jp' : 'en';
    $('#vg-show-code').checked = !!deck.showCode;
    $('#vg-sort').value = ['set', 'set-grade', 'input'].includes(deck.sort) ? deck.sort : 'grade';
    $('#vg-use-cover').checked = deck.useCover !== false;
    $('#vg-bulk-grouped').checked = !!deck.bulkGrouped;
    $('#vg-cover-count').value = deck.coverCount || 12;
    $('#vg-cover-count').disabled = deck.useCover === false;
    $('#vg-cover-count-wrap').classList.toggle('is-disabled', deck.useCover === false);
    $('#vg-per-page').value = ['24', '25', '28', '30'].includes(String(deck.perPage)) ? String(deck.perPage) : '28';
    $('#vg-total-text').value = deck.totalText || '';
    applyModeChrome();
  }

  function applyModeChrome() {
    const mode = draft().mode;
    const bulk = mode === 'bulk';
    const bySet = mode === 'set';
    $('#vg-mode-deck').setAttribute('aria-pressed', !bulk && !bySet ? 'true' : 'false');
    $('#vg-mode-bulk').setAttribute('aria-pressed', bulk ? 'true' : 'false');
    $('#vg-mode-set').setAttribute('aria-pressed', bySet ? 'true' : 'false');
    $('#vg-bulk-fields').hidden = !bulk;
    $('#vg-download-all').hidden = !bulk && !bySet;
    $('#vg-download-all').textContent = bySet ? 'ดาวน์โหลดครบทุกชุด' : 'ดาวน์โหลดครบทุกหน้า';
    $('#vg-preset').disabled = bulk;
    $('#vg-preset-wrap').classList.toggle('is-disabled', bulk);
    $('#vg-download').textContent = bySet ? 'ดาวน์โหลดชุดนี้' : bulk ? 'ดาวน์โหลดหน้านี้' : 'ส่งออกรูป Shopee';
  }

  function readInputs() {
    const deck = draft();
    deck.title = $('#vg-title').value;
    deck.price = $('#vg-price').value;
    deck.note = $('#vg-note').value;
    deck.preset = $('#vg-preset').value;
    deck.theme = $('#vg-theme').value === 'dark' ? 'dark' : 'light';
    deck.clan = $('#vg-clan').value.trim();
    deck.lang = $('#vg-lang').value === 'jp' ? 'jp' : 'en';
    deck.showCode = $('#vg-show-code').checked;
    deck.sort = ['set', 'set-grade', 'input'].includes($('#vg-sort').value) ? $('#vg-sort').value : 'grade';
    deck.useCover = $('#vg-use-cover').checked;
    deck.bulkGrouped = $('#vg-bulk-grouped').checked;
    deck.coverCount = Math.floor(Number($('#vg-cover-count').value) || 12);
    $('#vg-cover-count').disabled = !deck.useCover;
    $('#vg-cover-count-wrap').classList.toggle('is-disabled', !deck.useCover);
    deck.perPage = Math.floor(Number($('#vg-per-page').value) || 28);
    deck.totalText = $('#vg-total-text').value;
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
        ${(gzone && draft().mode !== 'bulk') ? '' : `<button type="button" class="btn ghost ${hero ? 'primary' : ''}" data-act="hero" title="${draft().mode === 'bulk' ? 'ปักขึ้นหน้าปกไฮไลต์' : 'ปักเป็นการ์ด Hero'}">${hero ? 'Hero' : 'ปัก'}</button>`}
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
    const split = window.VgCore.arrangeDeck(deck.items, deck.sort);
    const el = $('#vg-cards');
    if (deck.items.length === 0) {
      el.innerHTML = '<div class="empty"><b>ยังไม่มีการ์ด</b>ค้นหา วางลิสต์ หรือนำเข้ารหัส Deck Log</div>';
      return;
    }
    if (deck.sort === 'set' || deck.sort === 'set-grade') {
      const flat = window.VgCore.orderedCards(deck.items, deck.sort);
      el.innerHTML = flat.map((card) => cardRow(card, window.VgCore.isGZone(card) ? 'gzone' : (card.hero ? 'hero' : 'main'))).join('');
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
      $('#vg-pages').hidden = true;
      stage.innerHTML = '<div class="empty"><b>ยังไม่มีการ์ด</b>ค้นหา วางลิสต์ หรือใส่รหัส Deck Log</div>';
      return;
    }
    if (!statusNote) $('#vg-status').textContent = 'กำลังวาดตัวอย่าง…';
    const mode = deck.mode;
    const plan = mode === 'bulk' ? bulkPlan() : mode === 'set' ? setPlan() : null;
    const warn = $('#vg-bulk-warn');
    if (mode === 'bulk' && plan.warning) warn.textContent = plan.warning;
    else if (mode === 'bulk') {
      warn.textContent = deck.useCover === false
        ? 'ไม่สร้างภาพปก — แสดงเฉพาะแผ่นรายการรวมไม่เกิน 9 แผ่น'
        : 'หน้า 1 เป็นปกไฮไลต์ หน้าถัดไปเป็นแผ่นรายการ รวมไม่เกิน 9 แผ่น · ปัก Hero เพื่อเลือกใบขึ้นปก';
    }
    renderPageTabs(plan || { pages: [] });
    let canvas;
    if (mode === 'bulk') {
      canvas = await window.VgShot.renderBulkCanvas(bulkOptions(plan, Math.min(pageIndex, plan.pages.length - 1)));
    } else if (mode === 'set') {
      canvas = await window.VgShot.renderSetCanvas(setOptions(plan, Math.min(pageIndex, plan.pages.length - 1)));
    } else {
      canvas = await window.VgShot.renderCanvas(buildShotOptions());
    }
    if (token !== renderToken) return;
    $('#vg-dim').textContent = `${canvas.width} × ${canvas.height} px`;
    $('#vg-status').textContent = statusNote;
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
        gLock: card.gLock === true,
        gZone: window.VgCore.importGZone(card),
        seq: deck.items.reduce((max, row) => Math.max(max, Number(row.seq) || 0), 0) + 1,
      };
      if (!next.gZone && !deck.items.some((row) => row.hero && !window.VgCore.isGZone(row)) && Number(next.grade) >= 3) {
        next.hero = true;
      }
      deck.items.push(next);
    }
    if (!deck.clan && card.clan) deck.clan = card.clan;
    return true;
  }

  async function fetchCardInLang(code, lang) {
    const q = window.VgCore.queryCodeForLang(code, lang);
    const res = await fetch(`/api/vg-cards?${new URLSearchParams({ q, lang, special: '1' })}`);
    if (!res.ok) return { retry: window.VgCore.isRetryableStatus(res.status), status: res.status, card: null };
    const data = await res.json();
    const found = (data.cards || []).find((card) => window.VgCore.sameCardCode(card.code, code)) || null;
    return { retry: false, status: res.status, card: found };
  }

  async function fetchCardOnce(code) {
    const primary = draft().lang === 'jp' ? 'jp' : 'en';
    const first = await fetchCardInLang(code, primary);
    if (first.retry || first.card) return first;
    // ไม่เจอในภาษาที่เลือก (เช่น ชุดเฉพาะ EN อย่าง G-RC01 ตอนเปิดโหมด JP) → ลองอีกภาษาให้อัตโนมัติ
    const fallbackLang = primary === 'jp' ? 'en' : 'jp';
    return fetchCardInLang(code, fallbackLang);
  }

  async function lookupCode(code) {
    const result = await window.VgCore.withRetry(() => fetchCardOnce(code));
    return result && result.card ? result.card : null;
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
    const token = ++enrichToken;
    const deck = draft();
    const pending = deck.items.filter((item) => item.code && !item.file);
    const retryBtn = $('#vg-enrich-retry');
    if (!pending.length) {
      retryBtn.hidden = true;
      return;
    }
    retryBtn.hidden = true;
    let done = 0;
    const failed = [];
    setStatus(`กำลังดึงข้อมูลการ์ด 0/${pending.length} ใบ…`);
    await window.VgCore.mapLimit(pending, window.VgCore.ENRICH_LIMIT, async (item) => {
      let result;
      try {
        result = await window.VgCore.withRetry(() => fetchCardOnce(item.code));
      } catch (_) {
        result = { retry: true };
      }
      if (token !== enrichToken) return;
      if (result && result.card) Object.assign(item, window.VgCore.applyEnrich(item, result.card));
      else failed.push(item.code);
      done += 1;
      setStatus(`กำลังดึงข้อมูลการ์ด ${done}/${pending.length} ใบ…`);
      if (done % 4 === 0 || done === pending.length) {
        save();
        renderCards();
        schedulePreview();
      }
    });
    if (token !== enrichToken) return;
    save();
    renderCards();
    schedulePreview();
    if (failed.length) {
      setStatus(`ดึงไม่สำเร็จ ${failed.length} จาก ${pending.length} ใบ`);
      retryBtn.hidden = false;
      toast(`โหลดไม่สำเร็จ ${failed.length} ใบ — กดดึงใบที่ขาดอีกครั้งได้`);
      return;
    }
    setStatus('');
    retryBtn.hidden = true;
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
    renderPicker();
    renderCards();
    schedulePreview();
    await enrichMissing();
    save();
    renderPicker();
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

  function saveBlob(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  function bulkFileName(index, kind) {
    const n = String(index + 1).padStart(2, '0');
    return kind === 'cover' ? `vanguard-bulk-${n}-cover.jpg` : `vanguard-bulk-${n}-list.jpg`;
  }

  function setFileName(index, setCode) {
    const n = String(index + 1).padStart(2, '0');
    const clean = String(setCode || 'SET').replace(/[\\/:*?"<>|]+/g, '_');
    return `vanguard-set-${n}-${clean}.jpg`;
  }

  async function downloadImage() {
    const deck = draft();
    if (!deck.items.length) { toast('เพิ่มการ์ดก่อนส่งออกรูป'); return; }
    toast('กำลังสร้างรูปปก…');
    if (deck.mode === 'bulk') {
      const plan = bulkPlan();
      const index = Math.min(pageIndex, plan.pages.length - 1);
      const blob = await window.VgShot.renderBlob(bulkOptions(plan, index), 'image/jpeg', 0.92);
      saveBlob(blob, bulkFileName(index, plan.pages[index].kind));
      toast(`ดาวน์โหลดหน้า ${plan.pages[index].badge} แล้ว`);
      return;
    }
    if (deck.mode === 'set') {
      const plan = setPlan();
      const index = Math.min(pageIndex, plan.pages.length - 1);
      const blob = await window.VgShot.renderBlob(setOptions(plan, index), 'image/jpeg', 0.92);
      saveBlob(blob, setFileName(index, plan.pages[index].setCode));
      toast(`ดาวน์โหลดชุด ${plan.pages[index].setCode} แล้ว`);
      return;
    }
    const blob = await window.VgShot.renderBlob(buildShotOptions(), 'image/jpeg', 0.92);
    const base = (deck.title || 'vanguard-cover').trim().replace(/[\\/:*?"<>|]+/g, '_') || 'vanguard-cover';
    saveBlob(blob, `${base}.jpg`);
    toast('ดาวน์โหลดรูป JPEG แล้ว');
  }

  async function downloadAllPages() {
    const deck = draft();
    if (deck.mode !== 'bulk' && deck.mode !== 'set') return;
    if (!deck.items.length) { toast('เพิ่มการ์ดก่อนส่งออกรูป'); return; }
    const isSet = deck.mode === 'set';
    const plan = isSet ? setPlan() : bulkPlan();
    toast(`กำลังโหลด ${plan.pages.length} ${isSet ? 'ชุด' : 'หน้า'}…`);
    for (let index = 0; index < plan.pages.length; index += 1) {
      const opts = isSet ? setOptions(plan, index) : bulkOptions(plan, index);
      const name = isSet ? setFileName(index, plan.pages[index].setCode) : bulkFileName(index, plan.pages[index].kind);
      const blob = await window.VgShot.renderBlob(opts, 'image/jpeg', 0.92);
      saveBlob(blob, name);
      await new Promise((resolve) => setTimeout(resolve, 450));
    }
    toast(`ดาวน์โหลดครบ ${plan.pages.length} ${isSet ? 'ชุด' : 'หน้า'}แล้ว`);
  }

  async function copyDeckList() {
    const deck = draft();
    const text = window.VgCore.formatDeckList(deck.items);
    if (!text) { toast('ยังไม่มีการ์ดให้คัดลอก'); return; }
    try {
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const area = document.createElement('textarea');
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    toast(`คัดลอกแล้ว (${deck.items.length} แบบ)`);
  }

  async function copyImage() {
    const deck = draft();
    if (!deck.items.length) { toast('เพิ่มการ์ดก่อนคัดลอก'); return; }
    let options = buildShotOptions();
    if (deck.mode === 'bulk') {
      const plan = bulkPlan();
      options = bulkOptions(plan, Math.min(pageIndex, plan.pages.length - 1));
    } else if (deck.mode === 'set') {
      const plan = setPlan();
      options = setOptions(plan, Math.min(pageIndex, plan.pages.length - 1));
    }
    const blob = await window.VgShot.renderBlob(options, 'image/png');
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
      item.gLock = true;
      if (item.hero && draft().mode !== 'bulk') item.gZone = false;
    } else if (act === 'gzone') {
      const on = window.VgCore.isGZone(item);
      item.gZone = !on;
      item.gLock = true;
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

    $('#vg-mode-deck').addEventListener('click', () => {
      draft().mode = 'deck';
      pageIndex = 0;
      save();
      applyModeChrome();
      renderCards();
      renderPreview();
    });
    $('#vg-mode-bulk').addEventListener('click', () => {
      draft().mode = 'bulk';
      pageIndex = 0;
      save();
      applyModeChrome();
      renderCards();
      renderPreview();
    });
    $('#vg-mode-set').addEventListener('click', () => {
      draft().mode = 'set';
      pageIndex = 0;
      save();
      applyModeChrome();
      renderCards();
      renderPreview();
    });
    $('#vg-use-cover').addEventListener('change', () => {
      readInputs();
      pageIndex = 0;
      save();
      renderPreview();
    });
    $('#vg-bulk-grouped').addEventListener('change', () => {
      readInputs();
      save();
      renderPreview();
    });
    ['vg-cover-count', 'vg-per-page', 'vg-total-text'].forEach((id) => {
      $('#' + id).addEventListener('input', () => { readInputs(); save(); schedulePreview(); });
      $('#' + id).addEventListener('change', () => { readInputs(); save(); schedulePreview(); });
    });
    $('#vg-pages').addEventListener('click', (event) => {
      const button = event.target.closest('[data-page]');
      if (!button) return;
      pageIndex = Math.max(0, Math.floor(Number(button.dataset.page) || 0));
      renderPreview();
    });
    $('#vg-download-all').addEventListener('click', downloadAllPages);
    $('#vg-copy-list').addEventListener('click', copyDeckList);

    ['vg-title', 'vg-price', 'vg-note', 'vg-preset', 'vg-theme', 'vg-clan', 'vg-lang'].forEach((id) => {
      $('#' + id).addEventListener('input', () => { readInputs(); save(); renderPicker(); schedulePreview(); });
      $('#' + id).addEventListener('change', () => { readInputs(); save(); renderPicker(); schedulePreview(); });
    });
    $('#vg-show-code').addEventListener('change', () => { readInputs(); save(); schedulePreview(); });
    $('#vg-sort').addEventListener('change', () => { readInputs(); save(); renderCards(); schedulePreview(); });
    $('#vg-enrich-retry').addEventListener('click', () => { enrichMissing(); });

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
    const pasteDlg = $('#vg-paste-dlg');
    const pasteTa = $('#vg-paste-text');
    const updatePastePreview = () => {
      const raw = pasteTa.value;
      if (!raw.trim()) { $('#vg-paste-preview').textContent = ''; return; }
      const parsed = window.VgCore.parseDeckText(raw);
      if (parsed.decklog) {
        $('#vg-paste-preview').textContent = `พบรหัส Deck Log: ${parsed.decklog}`;
        return;
      }
      const total = parsed.items.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
      $('#vg-paste-preview').textContent = `พบ ${total} ใบ (${parsed.items.length} แบบ)${parsed.skipped.length ? ` · ข้าม ${parsed.skipped.length} บรรทัด` : ''}`;
    };
    $('#vg-paste-btn').addEventListener('click', () => {
      updatePastePreview();
      pasteDlg.showModal();
      pasteTa.focus();
    });
    pasteTa.addEventListener('input', updatePastePreview);
    $('#vg-paste-file').addEventListener('change', (event) => {
      const file = event.target.files[0];
      event.target.value = '';
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        pasteTa.value = String(reader.result || '');
        updatePastePreview();
      };
      reader.readAsText(file);
    });
    $('#vg-paste-cancel').addEventListener('click', () => pasteDlg.close());
    pasteDlg.addEventListener('click', (event) => { if (event.target === pasteDlg) pasteDlg.close(); });
    $('#vg-paste-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const text = pasteTa.value;
      pasteTa.value = '';
      updatePastePreview();
      pasteDlg.close();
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

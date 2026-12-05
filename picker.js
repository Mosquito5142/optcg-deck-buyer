// หน้าต่างค้นหาการ์ดด้วยภาพ + แนะนำการ์ดที่เข้ากับเด็คอัตโนมัติ (ใช้ร่วมกันได้ทั้งหน้าซื้อและหน้าขาย)
(function (root) {
  'use strict';

  const COLORS = [
    { id: '', label: 'ทุกสี' },
    { id: 'Red', label: 'แดง', dot: '#e04a3f' },
    { id: 'Green', label: 'เขียว', dot: '#2fb86c' },
    { id: 'Blue', label: 'น้ำเงิน', dot: '#2f8ae6' },
    { id: 'Purple', label: 'ม่วง', dot: '#9a5ce6' },
    { id: 'Black', label: 'ดำ', dot: '#4c5261' },
    { id: 'Yellow', label: 'เหลือง', dot: '#e5b82e' },
  ];

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function create({ getItems, onAdd }) {
    const dlg = document.createElement('dialog');
    dlg.className = 'paste-dlg picker-dlg';
    dlg.innerHTML = `
      <div class="picker-head">
        <h3>ค้นหา / แนะนำการ์ดเข้าเด็ค</h3>
        <button type="button" class="btn ghost" data-close>ปิด</button>
      </div>
      <div class="picker-search">
        <input type="search" data-q placeholder="พิมพ์ชื่อ, รหัส, หรือเผ่า เช่น enel, impel down, OP05…" autocomplete="off">
        <select data-type aria-label="ประเภทการ์ด">
          <option value="">ทุกประเภท</option>
          <option value="Leader">Leader</option>
          <option value="Character">Character</option>
          <option value="Event">Event</option>
          <option value="Stage">Stage</option>
        </select>
      </div>
      <div class="picker-colors" data-colors>
        ${COLORS.map((c) => `<button type="button" class="btn ghost picker-chip ${c.id === '' ? 'active' : ''}" data-color="${c.id}">
          ${c.dot ? `<i class="color-dot" style="background:${c.dot}"></i>` : ''}${c.label}
        </button>`).join('')}
      </div>
      <div class="picker-meta" data-meta></div>
      <div class="picker-grid" data-grid></div>
    `;
    document.body.appendChild(dlg);

    const qEl = dlg.querySelector('[data-q]');
    const typeEl = dlg.querySelector('[data-type]');
    const colorsEl = dlg.querySelector('[data-colors]');
    const metaEl = dlg.querySelector('[data-meta]');
    const gridEl = dlg.querySelector('[data-grid]');

    let catalog = null;
    let color = '';
    let loading = false;
    let loadErr = null;
    let searchTimer = null;

    function qtyMap() {
      const m = new Map();
      for (const i of (getItems() || [])) {
        const c = String(i.code || '').toUpperCase();
        m.set(c, (m.get(c) || 0) + (Number(i.qty) || 0));
      }
      return m;
    }

    function cardImg(c) {
      const bundled = window.Cards && window.Cards.bundledImage(c.code);
      const src = c.image || bundled || '';
      return `<div class="art"><div class="placeholder"><span>${esc(c.name)}</span><small>${esc(c.code)}</small></div>
        ${src ? `<img src="${esc(src)}" alt="${esc(c.name)}" loading="lazy" draggable="false" onerror="this.remove()">` : ''}</div>`;
    }

    function render() {
      if (loading) {
        metaEl.innerHTML = '<span class="muted">กำลังโหลดฐานข้อมูลการ์ดจาก optcgapi (ครั้งแรกใช้เวลา ~2 วินาที)…</span>';
        gridEl.innerHTML = '';
        return;
      }
      if (loadErr) {
        metaEl.innerHTML = `<span class="error">โหลดรายการการ์ดไม่ได้ (${esc(loadErr)})</span>`;
        gridEl.innerHTML = '';
        return;
      }
      if (!catalog) return;

      const q = qEl.value.trim();
      const type = typeEl.value;
      const inDeck = qtyMap();
      let list = [];

      if (!q && !color && !type) {
        const current = getItems() || [];
        if (current.length > 0) {
          const sug = window.Catalog.suggestCards(catalog, current, { limit: 30 });
          list = sug.cards;
          const archChips = sug.archetypes.map((a) =>
            `<button type="button" class="src-tag picker-arch" data-arch="${esc(a)}">${esc(a)}</button>`).join('');
          metaEl.innerHTML = sug.cards.length
            ? `<span>✨ <b>แนะนำเข้ากับเด็คนี้</b>${sug.colors.length ? ` · สี ${esc(sug.colors.join(' / '))}` : ''}</span>
               ${archChips ? `<span class="picker-archs">เผ่า: ${archChips}</span>` : ''}`
            : '<span class="muted">พิมพ์ชื่อ รหัส หรือเผ่าด้านบนเพื่อค้นหาการ์ด</span>';
        } else {
          list = window.Catalog.searchCatalog(catalog, { type: 'Leader', limit: 30 });
          metaEl.innerHTML = '<span class="muted">ยังไม่มีการ์ดในเด็ค — เลือก <b>Leader</b> ด้านล่างเพื่อให้ระบบแนะนำการ์ดเข้าเด็ค หรือพิมพ์ค้นหาได้เลย</span>';
        }
      } else {
        list = window.Catalog.searchCatalog(catalog, { query: q, color, type, limit: 48 });
        metaEl.innerHTML = `<span class="muted">พบ ${list.length}${list.length === 48 ? '+' : ''} แบบ · กด +1 หรือ +4 เพื่อเพิ่มได้ทันที</span>`;
      }

      if (list.length === 0) {
        gridEl.innerHTML = '<div class="empty"><b>ไม่พบการ์ดที่ตรงกัน</b>ลองเปลี่ยนคำค้นหาหรือล้างตัวกรองสี/ประเภท</div>';
        return;
      }

      gridEl.innerHTML = list.map((c) => {
        const have = inDeck.get(c.code) || 0;
        const meta = c.type === 'Leader' ? 'Leader' : (typeof c.cost === 'number' ? `Cost ${c.cost}` : c.type);
        return `<div class="picker-card" data-code="${esc(c.code)}">
          ${cardImg(c)}
          ${have ? `<span class="ribbon ok">มี ×${have}</span>` : ''}
          <div class="picker-actions">
            <button type="button" class="btn primary" data-add="1">+1</button>
            <button type="button" class="btn" data-add="4">+4</button>
          </div>
          <div class="picker-cap">
            <div class="nm" title="${esc(c.name)}">${esc(c.name)}</div>
            <div class="cd">${esc(c.code)} · ${esc(meta)}</div>
            ${c.reason ? `<div class="src-tag">${esc(c.reason)}</div>` : ''}
          </div>
        </div>`;
      }).join('');
    }

    async function open() {
      dlg.showModal();
      if (!catalog && !loading) {
        loading = true;
        loadErr = null;
        render();
        try {
          catalog = await window.Catalog.loadCatalog();
        } catch (e) {
          loadErr = e && e.message ? e.message : 'เชื่อมต่อไม่ได้';
        } finally {
          loading = false;
        }
      }
      render();
      qEl.focus();
    }

    dlg.querySelector('[data-close]').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    qEl.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(render, 120); });
    typeEl.addEventListener('change', render);
    colorsEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-color]');
      if (!b) return;
      color = b.dataset.color;
      colorsEl.querySelectorAll('[data-color]').forEach((el) => el.classList.toggle('active', el.dataset.color === color));
      render();
    });
    metaEl.addEventListener('click', (e) => {
      const a = e.target.closest('[data-arch]');
      if (!a) return;
      qEl.value = a.dataset.arch;
      render();
    });
    gridEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-add]');
      const cardEl = e.target.closest('.picker-card');
      if (!btn || !cardEl || !catalog) return;
      const code = cardEl.dataset.code;
      const qty = Number(btn.dataset.add) || 1;
      const card = catalog.find((c) => c.code === code);
      onAdd(card ? { ...card, qty } : { code, qty });
      render();
    });

    return { open };
  }

  root.CardPicker = { create };
})(window);

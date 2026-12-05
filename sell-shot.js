// วาดรูปสำหรับโพสต์ขายเด็ค/การ์ดบน Facebook (ขนาดมาตรฐาน FB + จัดตารางการ์ดอัตโนมัติ)
(function (root) {
  'use strict';

  const FONT = '"Sarabun", "Leelawadee UI", "Noto Sans Thai", system-ui, sans-serif';
  const CARD_RATIO = 600 / 838; // กว้าง / สูง ของการ์ด OPTCG

  // ขนาดมาตรฐานสำหรับโพสต์บน Facebook
  const PRESETS = {
    portrait: { id: 'portrait', label: 'Facebook แนวตั้ง (1080×1350)', width: 1080, height: 1350 },
    square: { id: 'square', label: 'Facebook สี่เหลี่ยม (1080×1080)', width: 1080, height: 1080 },
    landscape: { id: 'landscape', label: 'Facebook แนวนอน (1200×630)', width: 1200, height: 630 },
    auto: { id: 'auto', label: 'ขยายความสูงอัตโนมัติ (1200×สูงตามการ์ด)', width: 1200, height: 0 },
  };

  const THEMES = {
    dark: {
      bg: '#0f1115',
      cardBg1: '#252a36',
      cardBg2: '#1b1f29',
      accent: '#ef4a3c',
      priceBg: '#ef4a3c',
      priceFg: '#ffffff',
      text: '#f2f4f8',
      muted: '#9aa2b4',
      border: 'rgba(255,255,255,0.14)',
      footBg: 'rgba(255,255,255,0.04)',
    },
    light: {
      bg: '#f5f6f8',
      cardBg1: '#e6e9f0',
      cardBg2: '#d8dde8',
      accent: '#d93829',
      priceBg: '#d93829',
      priceFg: '#ffffff',
      text: '#14171f',
      muted: '#5c6475',
      border: 'rgba(0,0,0,0.12)',
      footBg: 'rgba(0,0,0,0.04)',
    },
  };

  const SET_ORDER = { OP: 0, EB: 1, PRB: 2, ST: 3, P: 4 };
  const TYPE_ORDER = { Leader: 0, Character: 1, Event: 2, Stage: 3 };

  function parseCodeParts(code) {
    const m = String(code || '').toUpperCase().match(/^([A-Z]+)(\d*)-(\d+)(.*)$/);
    if (!m) return { prefix: String(code || ''), prefixRank: 99, setNum: 0, cardNum: 0, tail: '' };
    return {
      prefix: m[1],
      prefixRank: Object.prototype.hasOwnProperty.call(SET_ORDER, m[1]) ? SET_ORDER[m[1]] : 50,
      setNum: m[2] ? Number(m[2]) : 0,
      cardNum: Number(m[3]) || 0,
      tail: m[4] || '',
    };
  }

  function compareCode(a, b) {
    const pa = parseCodeParts(a);
    const pb = parseCodeParts(b);
    if (pa.prefixRank !== pb.prefixRank) return pa.prefixRank - pb.prefixRank;
    if (pa.prefix !== pb.prefix) return pa.prefix.localeCompare(pb.prefix);
    if (pa.setNum !== pb.setNum) return pa.setNum - pb.setNum;
    if (pa.cardNum !== pb.cardNum) return pa.cardNum - pb.cardNum;
    return pa.tail.localeCompare(pb.tail);
  }

  // เรียงรายการการ์ดสำหรับหน้าขาย: 'input' (ตามที่ใส่) | 'cost' (Leader → Cost น้อย→มาก) | 'cost-desc' (Leader → Cost มาก→น้อย) | 'set' (ตามชุด OP/รหัส)
  function sortCards(items, cardsMap = {}, mode = 'input') {
    const list = [...(items || [])];
    if (mode === 'input' || !mode) return list;
    if (mode === 'set') {
      return list.sort((a, b) => compareCode(a.code, b.code));
    }
    const desc = mode === 'cost-desc';
    const costRank = (code) => {
      const info = cardsMap[code] || {};
      if (info.type === 'Leader') return -1;
      if (typeof info.cost === 'number' && Number.isFinite(info.cost)) return info.cost;
      return 999;
    };
    const typeRank = (code) => {
      const info = cardsMap[code] || {};
      return Object.prototype.hasOwnProperty.call(TYPE_ORDER, info.type) ? TYPE_ORDER[info.type] : 9;
    };
    return list.sort((a, b) => {
      const ca = costRank(a.code);
      const cb = costRank(b.code);
      if (ca !== cb) {
        // Leader ขึ้นก่อนเสมอ, ใบที่ยังไม่รู้ Cost อยู่ท้ายสุดเสมอ
        if (ca === -1) return -1;
        if (cb === -1) return 1;
        if (ca === 999) return 1;
        if (cb === 999) return -1;
        return desc ? cb - ca : ca - cb;
      }
      const ta = typeRank(a.code);
      const tb = typeRank(b.code);
      if (ta !== tb) return ta - tb;
      return compareCode(a.code, b.code);
    });
  }

  // คำนวณจำนวนคอลัมน์/แถวและขนาดการ์ดที่ใหญ่ที่สุดภายในพื้นที่ที่กำหนด (ฟังก์ชันบริสุทธิ์ เทสได้)
  function computeGrid({ count, areaW, areaH, fixedHeight, gap = 12, labelH = 0 }) {
    if (count <= 0) {
      return { cols: 1, rows: 0, cardW: 0, cardH: 0, gap, gridW: 0, gridH: 0 };
    }
    if (!fixedHeight) {
      const cols = count <= 4 ? count : count <= 10 ? 5 : count <= 24 ? 6 : count <= 42 ? 7 : 8;
      const rows = Math.ceil(count / cols);
      const cardW = Math.floor((areaW - (cols - 1) * gap) / cols);
      const cardH = Math.floor(cardW / CARD_RATIO);
      const cellH = cardH + labelH;
      return {
        cols,
        rows,
        cardW,
        cardH,
        gap,
        gridW: cols * cardW + (cols - 1) * gap,
        gridH: rows * cellH + (rows - 1) * gap,
      };
    }

    let best = null;
    const maxCols = Math.min(count, 16);
    for (let cols = 1; cols <= maxCols; cols++) {
      const rows = Math.ceil(count / cols);
      const g = cols >= 10 ? 6 : cols >= 7 ? 8 : gap;
      const maxWByWidth = (areaW - (cols - 1) * g) / cols;
      const maxHByHeight = (areaH - (rows - 1) * g) / rows - labelH;
      if (maxWByWidth <= 0 || maxHByHeight <= 0) continue;
      const cardW = Math.floor(Math.min(maxWByWidth, maxHByHeight * CARD_RATIO));
      const cardH = Math.floor(cardW / CARD_RATIO);
      if (cardW <= 0 || cardH <= 0) continue;
      const gridW = cols * cardW + (cols - 1) * g;
      const gridH = rows * (cardH + labelH) + (rows - 1) * g;
      if (!best || cardW > best.cardW) {
        best = { cols, rows, cardW, cardH, gap: g, gridW, gridH };
      }
    }
    return best || { cols: maxCols, rows: Math.ceil(count / maxCols), cardW: 20, cardH: 28, gap: 4, gridW: areaW, gridH: areaH };
  }

  function loadImage(srcs) {
    return new Promise((resolve) => {
      const list = (srcs || []).filter(Boolean);
      const next = () => {
        const src = list.shift();
        if (!src) { resolve(null); return; }
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = next;
        img.src = src;
      };
      next();
    });
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function ellipsize(ctx, text, max) {
    if (ctx.measureText(text).width <= max) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1);
    return t + '…';
  }

  function wrap(ctx, text, max, lines) {
    const out = [];
    let line = '';
    for (const ch of String(text || '')) {
      if (ctx.measureText(line + ch).width > max && line) { out.push(line); line = ch; }
      else line += ch;
    }
    if (line) out.push(line);
    if (out.length > lines) { out.length = lines; out[lines - 1] = ellipsize(ctx, out[lines - 1] + '…', max); }
    return out;
  }

  // options: { title, price, note, preset, theme, showCode, cards: [{ code, name, qty, sources }] }
  // คืน HTMLCanvasElement (เอาไป preview หรือแปลงเป็น JPEG/PNG blob ได้ทั้งคู่)
  async function renderCanvas(options) {
    const preset = PRESETS[options.preset] || PRESETS.portrait;
    const t = THEMES[options.theme] || THEMES.dark;
    const cards = options.cards || [];
    const showCode = !!options.showCode;

    const width = preset.width;
    const pad = width >= 1200 ? 36 : 32;
    const hasHeader = !!(options.title || options.price || cards.length);
    const headH = hasHeader ? (preset.id === 'landscape' ? 88 : 112) : pad;
    const noteText = String(options.note || '').trim();
    const footH = noteText ? 54 : pad;
    const labelH = showCode ? 20 : 0;

    const areaW = width - pad * 2;
    const fixedHeight = preset.height > 0;
    const areaH = fixedHeight ? Math.max(120, preset.height - headH - footH) : 0;
    const grid = computeGrid({ count: cards.length, areaW, areaH, fixedHeight, gap: 12, labelH });
    const height = fixedHeight ? preset.height : Math.max(360, headH + grid.gridH + footH + 16);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    // พื้นหลัง + แถบสีด้านบน
    ctx.fillStyle = t.bg;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = t.accent;
    ctx.fillRect(0, 0, width, 7);

    // หัวข้อ + ป้ายราคา
    let priceBoxW = 0;
    const priceText = String(options.price || '').trim();
    if (priceText) {
      const pSize = preset.id === 'landscape' ? 28 : 34;
      ctx.font = `800 ${pSize}px ${FONT}`;
      const tw = ctx.measureText(priceText).width;
      const pw = tw + 36;
      const ph = pSize + 22;
      const px = width - pad - pw;
      const py = Math.round((headH - ph) / 2) + 4;
      priceBoxW = pw + 18;
      ctx.fillStyle = t.priceBg;
      roundRect(ctx, px, py, pw, ph, 14);
      ctx.fill();
      ctx.fillStyle = t.priceFg;
      ctx.textBaseline = 'middle';
      ctx.fillText(priceText, px + 18, py + ph / 2 + 1);
      ctx.textBaseline = 'alphabetic';
    }

    const titleText = String(options.title || '').trim() || 'ขายการ์ด / เด็ค OPTCG';
    const totalQty = cards.reduce((a, c) => a + (Number(c.qty) || 0), 0);
    const subText = cards.length ? `${totalQty} ใบ · ${cards.length} แบบ` : 'ยังไม่มีการ์ด';

    const titleSize = preset.id === 'landscape' ? 30 : 36;
    const subSize = preset.id === 'landscape' ? 16 : 19;
    const maxTitleW = width - pad * 2 - priceBoxW;
    ctx.fillStyle = t.text;
    ctx.font = `800 ${titleSize}px ${FONT}`;
    ctx.fillText(ellipsize(ctx, titleText, maxTitleW), pad, preset.id === 'landscape' ? 46 : 56);
    ctx.fillStyle = t.muted;
    ctx.font = `500 ${subSize}px ${FONT}`;
    ctx.fillText(subText, pad, preset.id === 'landscape' ? 72 : 88);

    // วาดการ์ดทั้งหมด
    if (cards.length > 0) {
      const images = await Promise.all(cards.map((c) => loadImage(c.sources)));
      const startX = Math.round((width - grid.gridW) / 2);
      const startY = fixedHeight
        ? Math.round(headH + (areaH - grid.gridH) / 2)
        : headH + 6;
      const cellH = grid.cardH + labelH;
      const radius = Math.max(4, Math.round(grid.cardW * 0.055));

      cards.forEach((c, i) => {
        const col = i % grid.cols;
        const row = Math.floor(i / grid.cols);
        // แถวสุดท้ายจัดกึ่งกลางถ้ามีไม่เต็มแถว
        const itemsInRow = row === grid.rows - 1 ? cards.length - row * grid.cols : grid.cols;
        const rowOffset = itemsInRow < grid.cols
          ? Math.round(((grid.cols - itemsInRow) * (grid.cardW + grid.gap)) / 2)
          : 0;
        const x = startX + rowOffset + col * (grid.cardW + grid.gap);
        const y = startY + row * (cellH + grid.gap);

        ctx.save();
        roundRect(ctx, x, y, grid.cardW, grid.cardH, radius);
        ctx.clip();
        if (images[i]) {
          ctx.drawImage(images[i], x, y, grid.cardW, grid.cardH);
        } else {
          const g = ctx.createLinearGradient(x, y, x + grid.cardW, y + grid.cardH);
          g.addColorStop(0, t.cardBg1);
          g.addColorStop(1, t.cardBg2);
          ctx.fillStyle = g;
          ctx.fillRect(x, y, grid.cardW, grid.cardH);
          const fSize = Math.max(11, Math.min(20, Math.round(grid.cardW * 0.11)));
          ctx.fillStyle = t.text;
          ctx.font = `700 ${fSize}px ${FONT}`;
          ctx.textAlign = 'center';
          const lines = wrap(ctx, c.name || c.code, grid.cardW - 14, 3);
          lines.forEach((l, k) => {
            ctx.fillText(l, x + grid.cardW / 2, y + grid.cardH / 2 - (lines.length - 1) * (fSize * 0.65) + k * (fSize * 1.3));
          });
          ctx.fillStyle = t.muted;
          ctx.font = `500 ${Math.max(10, Math.round(fSize * 0.78))}px ui-monospace, Consolas, monospace`;
          ctx.fillText(c.code, x + grid.cardW / 2, y + grid.cardH / 2 + lines.length * (fSize * 0.65) + fSize);
          ctx.textAlign = 'left';
        }
        ctx.restore();

        ctx.strokeStyle = t.border;
        ctx.lineWidth = 1;
        roundRect(ctx, x + 0.5, y + 0.5, grid.cardW - 1, grid.cardH - 1, radius);
        ctx.stroke();

        // ป้ายจำนวน ×N มุมขวาล่างของการ์ด
        const qtyText = `×${c.qty}`;
        const qSize = Math.max(12, Math.min(24, Math.round(grid.cardW * 0.155)));
        ctx.font = `800 ${qSize}px ${FONT}`;
        const qw = ctx.measureText(qtyText).width + qSize * 0.85;
        const qh = qSize * 1.45;
        const qx = x + grid.cardW - qw - Math.max(4, Math.round(grid.cardW * 0.04));
        const qy = y + grid.cardH - qh - Math.max(4, Math.round(grid.cardW * 0.04));
        ctx.fillStyle = 'rgba(10, 12, 16, 0.86)';
        roundRect(ctx, qx, qy, qw, qh, Math.max(4, qh * 0.28));
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.textBaseline = 'middle';
        ctx.fillText(qtyText, qx + qSize * 0.42, qy + qh / 2 + 1);
        ctx.textBaseline = 'alphabetic';

        if (showCode) {
          const cSize = Math.max(10, Math.min(13, Math.round(grid.cardW * 0.095)));
          ctx.fillStyle = t.muted;
          ctx.font = `600 ${cSize}px ui-monospace, Consolas, monospace`;
          ctx.textAlign = 'center';
          ctx.fillText(ellipsize(ctx, c.code, grid.cardW), x + grid.cardW / 2, y + grid.cardH + cSize + 4);
          ctx.textAlign = 'left';
        }
      });
    }

    // แถบรายละเอียด/ช่องทางติดต่อด้านล่าง
    if (noteText) {
      ctx.fillStyle = t.footBg;
      ctx.fillRect(0, height - footH, width, footH);
      ctx.fillStyle = t.text;
      ctx.font = `600 18px ${FONT}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(ellipsize(ctx, noteText, width - pad * 2), pad, height - footH / 2);
      ctx.textBaseline = 'alphabetic';
    }

    return canvas;
  }

  async function renderBlob(options, type = 'image/jpeg', quality = 0.92) {
    const canvas = await renderCanvas(options);
    return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  }

  const api = { PRESETS, computeGrid, sortCards, compareCode, renderCanvas, renderBlob };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SellShot = api;
})(typeof window !== 'undefined' ? window : globalThis);

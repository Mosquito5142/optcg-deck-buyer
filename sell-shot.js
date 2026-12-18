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

  // การ์ดใบนี้เป็น Leader หรือไม่ — รองรับ type / category / isLeader จากแคชหรือจากผู้เรียก
  function isLeaderCard(card) {
    if (!card || typeof card !== 'object') return false;
    if (card.isLeader === true) return true;
    return [card.type, card.category].some((value) => String(value || '').trim().toLowerCase() === 'leader');
  }

  function splitLeaderCards(cards) {
    const leaders = [];
    const mains = [];
    (cards || []).forEach((card, index) => {
      if (isLeaderCard(card)) leaders.push({ card, index });
      else mains.push({ card, index });
    });
    return { leaders, mains };
  }

  // กรอบพื้นที่วางการ์ดให้ตรงกับที่ renderCanvas ใช้ (หัวกระดาษ / แถบโน้ต / รหัสใต้การ์ด)
  function contentFrame(preset, { note = false, showCode = false, hasHeader = true } = {}) {
    const width = preset.width;
    const pad = width >= 1200 ? 36 : 32;
    const headH = hasHeader ? (preset.id === 'landscape' ? 88 : 112) : pad;
    const footH = note ? 54 : pad;
    const labelH = showCode ? 20 : 0;
    const fixedHeight = preset.height > 0;
    const areaW = width - pad * 2;
    const areaH = fixedHeight ? Math.max(120, preset.height - headH - footH) : 0;
    return { width, pad, headH, footH, labelH, areaW, areaH, fixedHeight, gap: 12 };
  }

  // จำนวนคอลัมน์ในโซน Leader: ใบเดียวเป็นคอลัมน์ใหญ่, หลายใบเรียงลงหรือแตกกริดย่อย
  function leaderColumnCount(count, presetId) {
    const land = presetId === 'landscape';
    if (count <= 1) return 1;
    if (count === 2) return land ? 2 : 1;
    if (count === 3) return land ? 3 : 1;
    if (count === 4) return 2;
    if (count <= 6) return land ? 3 : 2;
    if (count <= 9) return land ? 4 : 3;
    return land ? 5 : 4;
  }

  function leaderGap(count) {
    if (count <= 1) return 0;
    if (count >= 8) return 6;
    if (count >= 4) return 8;
    return 10;
  }

  // งบความกว้างต่อการ์ด Leader — ยิ่งมีหลายใบ ยิ่งเหลือน้อยลง เพื่อย่อขนาดอัตโนมัติ
  function leaderWidthBudget(presetId, count, areaW, solo) {
    const land = presetId === 'landscape';
    if (solo) {
      if (count <= 1) return areaW * (land ? 0.36 : 0.46);
      if (count === 2) return areaW * (land ? 0.22 : 0.30);
      if (count <= 4) return areaW * (land ? 0.18 : 0.22);
      return areaW * (land ? 0.12 : 0.16);
    }
    if (land) {
      if (count <= 1) return areaW * 0.28;
      if (count === 2) return areaW * 0.155;
      if (count === 3) return areaW * 0.125;
      if (count === 4) return areaW * 0.12;
      if (count <= 6) return areaW * 0.112;
      return areaW * 0.092;
    }
    if (count <= 1) return areaW * 0.33;
    if (count === 2) return areaW * 0.245;
    if (count === 3) return areaW * 0.205;
    if (count === 4) return areaW * 0.172;
    if (count <= 6) return areaW * 0.142;
    if (count <= 9) return areaW * 0.118;
    return areaW * 0.098;
  }

  // บล็อกชื่อใต้การ์ด Leader (จองความสูงไว้ก่อน แล้วค่อยวาดให้พอดีบล็อกนี้)
  function leaderCaptionSpec(count, presetId, showCode) {
    const land = presetId === 'landscape';
    const nameSize = count <= 1 ? (land ? 22 : 28)
      : count === 2 ? (land ? 14 : 18)
        : count === 3 ? (land ? 12 : 15)
          : count <= 6 ? (land ? 11 : 13)
            : (land ? 10 : 11);
    const underline = count <= 2;
    const codeSize = showCode && count <= 4 ? (count <= 1 ? (land ? 11 : 13) : 10) : 0;
    const topGap = count <= 1 ? (land ? 6 : 8) : 3;
    const barH = underline ? (count <= 1 ? 3 : 2) : 0;
    const barGap = underline ? 4 : 0;
    const codeGap = codeSize ? 3 : 0;
    const nameH = topGap + nameSize + 2 + (underline ? barGap + barH : 0) + (codeSize ? codeGap + codeSize : 0) + 2;
    return { nameSize, codeSize, underline, nameH, topGap, barH, barGap, codeGap };
  }

  function leaderCardCap({ presetId, count, areaW, areaH, fixedHeight, solo, nameH, cols, rows, gap }) {
    const byW = leaderWidthBudget(presetId, count, areaW, solo);
    if (!fixedHeight) return Math.max(36, Math.floor(byW));
    const rowsGap = Math.max(0, rows - 1) * gap;
    const usable = areaH - rows * nameH - rowsGap - 16;
    const byH = (usable / Math.max(1, rows)) * CARD_RATIO;
    return Math.max(36, Math.floor(Math.min(byW, byH)));
  }

  function minMainCardWidth(presetId, mainCount) {
    const land = presetId === 'landscape';
    if (mainCount <= 8) return land ? 64 : 84;
    if (mainCount <= 18) return land ? 52 : 68;
    if (mainCount <= 30) return land ? 42 : 52;
    return land ? 34 : 40;
  }

  function measureLeaderBox(cardW, cols, rows, nameH, gap) {
    const cardH = Math.max(1, Math.floor(cardW / CARD_RATIO));
    const gridW = cols * cardW + Math.max(0, cols - 1) * gap;
    const gridH = rows * (cardH + nameH) + Math.max(0, rows - 1) * gap;
    return { cardW, cardH, gridW, gridH };
  }

  // เลย์เอาต์ทั้งใบ: ไม่มี Leader = กริดเต็มพื้นที่, มี Leader = โซนซ้าย + กริดหลักด้านขวา
  // ฟังก์ชันบริสุทธิ์ ใช้ในเทสได้โดยไม่ต้องมี canvas
  function computeDeckLayout({
    leaderCount = 0,
    mainCount = 0,
    areaW,
    areaH,
    fixedHeight,
    gap = 12,
    labelH = 0,
    presetId = 'portrait',
    showCode = false,
  } = {}) {
    const leaders = Math.max(0, Math.floor(Number(leaderCount) || 0));
    const mains = Math.max(0, Math.floor(Number(mainCount) || 0));
    if (leaders <= 0) {
      return {
        mode: 'full',
        gutter: 0,
        leader: null,
        main: computeGrid({ count: mains, areaW, areaH, fixedHeight, gap, labelH }),
      };
    }

    const spec = leaderCaptionSpec(leaders, presetId, showCode);
    const cols = leaderColumnCount(leaders, presetId);
    const rows = Math.ceil(leaders / cols);
    const lg = leaderGap(leaders);
    const solo = mains <= 0;
    const gutter = solo ? 0 : (presetId === 'landscape' ? (leaders >= 4 ? 14 : 16) : (leaders >= 4 ? 20 : 26));
    const cap = leaderCardCap({
      presetId,
      count: leaders,
      areaW,
      areaH,
      fixedHeight,
      solo,
      nameH: spec.nameH,
      cols,
      rows,
      gap: lg,
    });
    const pack = (cardW) => ({
      count: leaders,
      cols,
      rows,
      nameH: spec.nameH,
      gap: lg,
      spec,
      ...measureLeaderBox(cardW, cols, rows, spec.nameH, lg),
    });

    if (!fixedHeight) {
      const leader = pack(cap);
      const mainW = Math.max(1, areaW - (solo ? 0 : leader.gridW + gutter));
      const main = computeGrid({ count: mains, areaW: mainW, areaH: 0, fixedHeight: false, gap, labelH });
      return { mode: solo ? 'leaders' : 'split', gutter, leader, main };
    }

    const minMain = minMainCardWidth(presetId, mains);
    let fallback = null;
    let chosen = null;
    for (let cardW = cap; cardW >= 28; cardW -= 2) {
      const leader = pack(cardW);
      if (leader.gridW > areaW + 0.5 || leader.gridH > areaH + 0.5) continue;
      const mainW = solo ? areaW : areaW - leader.gridW - gutter;
      if (!solo && mainW < 36) continue;
      const main = computeGrid({
        count: mains,
        areaW: Math.max(1, mainW),
        areaH,
        fixedHeight: true,
        gap,
        labelH,
      });
      if (!solo && (main.gridH > areaH + 1 || main.cardW <= 0)) continue;
      const candidate = { leader, main };
      if (!fallback) fallback = candidate;
      if (solo || main.cardW + 0.01 >= minMain) {
        chosen = candidate;
        break;
      }
    }

    const best = chosen || fallback || {
      leader: pack(Math.max(28, Math.min(cap, 36))),
      main: computeGrid({ count: mains, areaW: Math.max(1, Math.floor(areaW * 0.5)), areaH, fixedHeight: true, gap, labelH }),
    };
    return { mode: solo ? 'leaders' : 'split', gutter, leader: best.leader, main: best.main };
  }

  function canvasHeight(preset, frame, layout) {
    if (frame.fixedHeight) return preset.height;
    const leaderH = layout.leader ? layout.leader.gridH : 0;
    const mainH = layout.main ? layout.main.gridH : 0;
    const block = layout.mode === 'full' ? mainH : Math.max(leaderH, mainH);
    return Math.max(360, frame.headH + block + frame.footH + 16);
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

  // ชื่อใต้การ์ด Leader — ตัดวงเล็บรหัสท้ายชื่อที่แคชใส่มา เช่น "Enel (OP15-058)"
  function leaderDisplayName(card) {
    const raw = String((card && (card.name || card.code)) || '').trim();
    const cleaned = raw.replace(/\s*\((?:[A-Z]{1,4}\d*-\d+|\d+)\)\s*$/i, '').trim();
    return cleaned || raw;
  }

  function slotOrigin(index, count, grid, originX, originY, cellH) {
    const col = index % grid.cols;
    const row = Math.floor(index / grid.cols);
    const itemsInRow = row === grid.rows - 1 ? count - row * grid.cols : grid.cols;
    const rowOffset = itemsInRow < grid.cols
      ? Math.round(((grid.cols - itemsInRow) * (grid.cardW + grid.gap)) / 2)
      : 0;
    return {
      x: originX + rowOffset + col * (grid.cardW + grid.gap),
      y: originY + row * (cellH + grid.gap),
    };
  }

  // วาดตัวการ์ด + ป้าย ×N (ใช้ร่วมกันทั้งกริดหลักและโซน Leader)
  function paintCard(ctx, theme, img, card, x, y, cardW, cardH) {
    const radius = Math.max(4, Math.round(cardW * 0.055));
    ctx.save();
    roundRect(ctx, x, y, cardW, cardH, radius);
    ctx.clip();
    if (img) {
      ctx.drawImage(img, x, y, cardW, cardH);
    } else {
      const g = ctx.createLinearGradient(x, y, x + cardW, y + cardH);
      g.addColorStop(0, theme.cardBg1);
      g.addColorStop(1, theme.cardBg2);
      ctx.fillStyle = g;
      ctx.fillRect(x, y, cardW, cardH);
      const fSize = Math.max(11, Math.min(20, Math.round(cardW * 0.11)));
      ctx.fillStyle = theme.text;
      ctx.font = `700 ${fSize}px ${FONT}`;
      ctx.textAlign = 'center';
      const lines = wrap(ctx, card.name || card.code, cardW - 14, 3);
      lines.forEach((l, k) => {
        ctx.fillText(l, x + cardW / 2, y + cardH / 2 - (lines.length - 1) * (fSize * 0.65) + k * (fSize * 1.3));
      });
      ctx.fillStyle = theme.muted;
      ctx.font = `500 ${Math.max(10, Math.round(fSize * 0.78))}px ui-monospace, Consolas, monospace`;
      ctx.fillText(card.code, x + cardW / 2, y + cardH / 2 + lines.length * (fSize * 0.65) + fSize);
    }
    ctx.restore();

    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 1;
    roundRect(ctx, x + 0.5, y + 0.5, cardW - 1, cardH - 1, radius);
    ctx.stroke();

    const qtyText = `×${card.qty}`;
    const qSize = Math.max(12, Math.min(24, Math.round(cardW * 0.155)));
    ctx.font = `800 ${qSize}px ${FONT}`;
    const qw = ctx.measureText(qtyText).width + qSize * 0.85;
    const qh = qSize * 1.45;
    const qx = x + cardW - qw - Math.max(4, Math.round(cardW * 0.04));
    const qy = y + cardH - qh - Math.max(4, Math.round(cardW * 0.04));
    ctx.fillStyle = 'rgba(10, 12, 16, 0.86)';
    roundRect(ctx, qx, qy, qw, qh, Math.max(4, qh * 0.28));
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(qtyText, qx + qSize * 0.42, qy + qh / 2 + 1);
    ctx.textBaseline = 'alphabetic';
  }

  function drawCodeLabel(ctx, theme, code, x, y, cardW, cardH) {
    const cSize = Math.max(10, Math.min(13, Math.round(cardW * 0.095)));
    ctx.fillStyle = theme.muted;
    ctx.font = `600 ${cSize}px ui-monospace, Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(ellipsize(ctx, code, cardW), x + cardW / 2, y + cardH + cSize + 4);
    ctx.textAlign = 'left';
  }

  function drawLeaderCaption(ctx, theme, card, x, y, w, spec) {
    const cx = x + w / 2;
    let cursor = y + spec.topGap;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = theme.text;
    ctx.font = `800 ${spec.nameSize}px ${FONT}`;
    const name = ellipsize(ctx, leaderDisplayName(card), Math.max(8, w - 2));
    ctx.fillText(name, cx, cursor);
    cursor += spec.nameSize + 2;
    if (spec.underline) {
      const textW = ctx.measureText(name).width;
      const barW = Math.max(18, Math.min(w * 0.36, textW * 0.46));
      ctx.fillStyle = theme.accent;
      roundRect(ctx, cx - barW / 2, cursor + spec.barGap - 1, barW, spec.barH, spec.barH);
      ctx.fill();
      cursor += spec.barGap + spec.barH;
    }
    if (spec.codeSize > 0 && card.code) {
      cursor += spec.codeGap;
      ctx.fillStyle = theme.muted;
      ctx.font = `600 ${spec.codeSize}px ui-monospace, Consolas, monospace`;
      ctx.fillText(ellipsize(ctx, String(card.code), Math.max(8, w - 2)), cx, cursor);
    }
    ctx.restore();
  }

  // เงาบางๆ ให้ Leader ใบเดียวลอยออกจากพื้นหลัง โดยไม่ไปทับชื่อด้านล่างมาก
  function drawLeaderShadow(ctx, themeName, x, y, cardW, cardH) {
    const radius = Math.max(4, Math.round(cardW * 0.055));
    ctx.save();
    ctx.shadowColor = themeName === 'light' ? 'rgba(20, 24, 32, 0.22)' : 'rgba(0, 0, 0, 0.42)';
    ctx.shadowBlur = Math.max(8, Math.round(cardW * 0.045));
    ctx.shadowOffsetY = Math.max(3, Math.round(cardW * 0.018));
    ctx.fillStyle = themeName === 'light' ? '#d5d8e0' : '#0a0c10';
    roundRect(ctx, x, y, cardW, cardH, radius);
    ctx.fill();
    ctx.restore();
  }

  // options: { title, price, note, preset, theme, showCode, cards: [{ code, name, qty, sources, type, category, isLeader }] }
  // คืน HTMLCanvasElement (เอาไป preview หรือแปลงเป็น JPEG/PNG blob ได้ทั้งคู่)
  async function renderCanvas(options) {
    const preset = PRESETS[options.preset] || PRESETS.portrait;
    const themeName = THEMES[options.theme] ? options.theme : 'dark';
    const t = THEMES[themeName];
    const cards = options.cards || [];
    const showCode = !!options.showCode;
    const noteText = String(options.note || '').trim();
    const frame = contentFrame(preset, {
      note: !!noteText,
      showCode,
      hasHeader: !!(options.title || options.price || cards.length),
    });
    const grouped = splitLeaderCards(cards);
    const layout = computeDeckLayout({
      leaderCount: grouped.leaders.length,
      mainCount: grouped.mains.length,
      areaW: frame.areaW,
      areaH: frame.areaH,
      fixedHeight: frame.fixedHeight,
      gap: frame.gap,
      labelH: frame.labelH,
      presetId: preset.id,
      showCode,
    });

    const { width, pad, headH, footH, labelH, areaH, fixedHeight } = frame;
    const height = canvasHeight(preset, frame, layout);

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

    // วาดการ์ด — ไม่มี Leader ใช้กริดเต็มใบ, มี Leader แยกโซนซ้ายออกจากกริดหลัก
    if (cards.length > 0) {
      const images = await Promise.all(cards.map((c) => loadImage(c.sources)));
      // ไม่มี Leader: จัดกริดกึ่งกลางทั้งใบเหมือนเดิม
      // มี Leader: จัดบล็อกทั้งก้อนให้อยู่กลาง แล้วชิดบนให้คอลัมน์ Leader เสมอกับแถวแรกของกริด
      const centerY = (gridH) => {
        const contentTop = fixedHeight ? headH : headH + 6;
        const contentH = fixedHeight ? areaH : gridH;
        return contentTop + Math.max(0, Math.round((contentH - gridH) / 2));
      };

      const drawEntries = (entries, grid, originX, originY, { caption } = {}) => {
        const cellH = grid.cardH + (caption ? grid.nameH : labelH);
        entries.forEach((entry, i) => {
          const pos = slotOrigin(i, entries.length, grid, originX, originY, cellH);
          if (caption && entries.length === 1) drawLeaderShadow(ctx, themeName, pos.x, pos.y, grid.cardW, grid.cardH);
          paintCard(ctx, t, images[entry.index], entry.card, pos.x, pos.y, grid.cardW, grid.cardH);
          if (caption) drawLeaderCaption(ctx, t, entry.card, pos.x, pos.y + grid.cardH, grid.cardW, grid.spec);
          else if (showCode) drawCodeLabel(ctx, t, entry.card.code, pos.x, pos.y, grid.cardW, grid.cardH);
        });
      };

      if (layout.mode === 'full') {
        const grid = layout.main;
        const startX = Math.round((width - grid.gridW) / 2);
        drawEntries(cards.map((card, index) => ({ card, index })), grid, startX, centerY(grid.gridH));
      } else {
        const leader = layout.leader;
        const main = layout.main;
        const leaderX = grouped.mains.length === 0
          ? Math.round((width - leader.gridW) / 2)
          : pad;
        const sharedTop = grouped.mains.length === 0
          ? centerY(leader.gridH)
          : centerY(Math.max(leader.gridH, main.gridH));
        drawEntries(grouped.leaders, leader, leaderX, sharedTop, { caption: true });
        if (grouped.mains.length > 0) {
          const mainAreaX = pad + leader.gridW + layout.gutter;
          const mainAreaW = width - pad - mainAreaX;
          const mainX = mainAreaX + Math.max(0, Math.round((mainAreaW - main.gridW) / 2));
          drawEntries(grouped.mains, main, mainX, sharedTop);
        }
      }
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

  const api = {
    PRESETS,
    computeGrid,
    computeDeckLayout,
    contentFrame,
    isLeaderCard,
    sortCards,
    compareCode,
    renderCanvas,
    renderBlob,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SellShot = api;
})(typeof window !== 'undefined' ? window : globalThis);

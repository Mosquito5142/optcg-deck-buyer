// วาดรูปปกขายเด็ค Cardfight!! Vanguard (ค่าเริ่มต้น 1080×1080 ธีมสว่างแบบ Shopee)
(function (root) {
  'use strict';

  const Core = typeof module !== 'undefined' && module.exports ? require('./vg-core.js') : root.VgCore;
  const FONT = '"Sarabun", "Leelawadee UI", "Noto Sans Thai", system-ui, sans-serif';

  const THEMES = {
    dark: {
      bg: '#10131a',
      cardBg1: '#252a36',
      cardBg2: '#1b1f29',
      accent: '#ef4a3c',
      priceBg: '#ef4a3c',
      priceFg: '#ffffff',
      text: '#f4f6fb',
      muted: '#9aa3b5',
      border: 'rgba(255,255,255,0.16)',
      footBg: 'rgba(255,255,255,0.05)',
      eraBg: '#3d6adf',
      eraFg: '#ffffff',
      clanBg: 'rgba(255,255,255,0.08)',
      clanFg: '#d7e2ff',
      clanBorder: 'rgba(255,255,255,0.22)',
      gzoneBg: 'rgba(61,106,223,0.18)',
      gzoneFg: '#d7e2ff',
      chip: 'rgba(8,12,20,0.82)',
    },
    light: {
      bg: '#f5f6f8',
      cardBg1: '#e7ebf2',
      cardBg2: '#d5dbe6',
      accent: '#d93829',
      priceBg: '#d93829',
      priceFg: '#ffffff',
      text: '#14171f',
      muted: '#5c6578',
      border: 'rgba(20,24,33,0.14)',
      footBg: 'rgba(20,24,33,0.04)',
      eraBg: '#1e3a6e',
      eraFg: '#ffffff',
      clanBg: '#ffffff',
      clanFg: '#1e3a6e',
      clanBorder: 'rgba(30,58,110,0.28)',
      gzoneBg: '#e6eef8',
      gzoneFg: '#1e3a6e',
      chip: 'rgba(10,12,16,0.86)',
    },
  };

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
    const value = String(text || '');
    if (max <= 0) return '';
    if (ctx.measureText(value).width <= max) return value;
    let t = value;
    while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
    return `${t}…`;
  }

  function wrap(ctx, text, max, lines) {
    const out = [];
    let line = '';
    const chars = Array.from(String(text || ''));
    chars.forEach((ch) => {
      if (ctx.measureText(line + ch).width > max && line) {
        out.push(line);
        line = ch;
      } else line += ch;
    });
    if (line) out.push(line);
    if (out.length > lines) {
      out.length = lines;
      out[lines - 1] = ellipsize(ctx, out[lines - 1], max);
    }
    return out;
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

  function drawPill(ctx, text, x, y, h, bg, fg, border, maxRight) {
    const size = Math.max(11, h - 14);
    ctx.font = `700 ${size}px ${FONT}`;
    const maxW = Math.max(36, maxRight - x);
    const label = ellipsize(ctx, text, maxW - 18);
    const w = Math.min(maxW, Math.ceil(ctx.measureText(label).width + 18));
    ctx.fillStyle = bg;
    roundRect(ctx, x, y, w, h, h / 2);
    ctx.fill();
    if (border) {
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.fillStyle = fg;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 9, y + h / 2 + 0.5);
    ctx.textBaseline = 'alphabetic';
    return x + w;
  }

  function paintCard(ctx, theme, img, card, x, y, cardW, cardH, { chip } = {}) {
    const radius = Math.max(4, Math.round(cardW * 0.06));
    ctx.save();
    roundRect(ctx, x, y, cardW, cardH, radius);
    ctx.clip();
    if (img && img.width) {
      if (img.width > img.height * 1.05) {
        ctx.save();
        ctx.translate(x + cardW / 2, y + cardH / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.drawImage(img, -cardH / 2, -cardW / 2, cardH, cardW);
        ctx.restore();
      } else {
        ctx.drawImage(img, x, y, cardW, cardH);
      }
    } else {
      const g = ctx.createLinearGradient(x, y, x + cardW, y + cardH);
      g.addColorStop(0, theme.cardBg1);
      g.addColorStop(1, theme.cardBg2);
      ctx.fillStyle = g;
      ctx.fillRect(x, y, cardW, cardH);
      ctx.fillStyle = theme.text;
      ctx.textAlign = 'center';
      const fSize = Math.max(10, Math.min(18, Math.round(cardW * 0.11)));
      ctx.font = `700 ${fSize}px ${FONT}`;
      const lines = wrap(ctx, card.name || card.code, cardW - 12, 3);
      lines.forEach((line, i) => {
        ctx.fillText(line, x + cardW / 2, y + cardH / 2 + (i - (lines.length - 1) / 2) * (fSize + 2));
      });
      ctx.textAlign = 'left';
    }
    ctx.restore();

    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 1;
    roundRect(ctx, x + 0.5, y + 0.5, cardW - 1, cardH - 1, radius);
    ctx.stroke();

    if (chip) {
      const cSize = Math.max(10, Math.min(14, Math.round(cardW * 0.13)));
      ctx.font = `800 ${cSize}px ${FONT}`;
      const cw = ctx.measureText(chip).width + cSize * 0.9;
      const ch = cSize + 8;
      ctx.fillStyle = theme.eraBg;
      roundRect(ctx, x + 4, y + 4, cw, ch, 6);
      ctx.fill();
      ctx.fillStyle = theme.eraFg;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(chip, x + 4 + cSize * 0.45, y + 4 + ch / 2 + 0.5);
      ctx.textBaseline = 'alphabetic';
    }

    const qtyText = `×${card.qty || 1}`;
    const qSize = Math.max(11, Math.min(22, Math.round(cardW * 0.16)));
    ctx.font = `800 ${qSize}px ${FONT}`;
    const qw = ctx.measureText(qtyText).width + qSize * 0.9;
    const qh = qSize + 8;
    const qx = x + cardW - qw - 4;
    const qy = y + cardH - qh - 4;
    ctx.fillStyle = theme.chip;
    roundRect(ctx, qx, qy, qw, qh, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(qtyText, qx + qSize * 0.42, qy + qh / 2 + 0.5);
    ctx.textBaseline = 'alphabetic';
  }

  function drawCode(ctx, theme, code, x, y, cardW, cardH) {
    const size = Math.max(9, Math.min(12, Math.round(cardW * 0.09)));
    ctx.fillStyle = theme.muted;
    ctx.font = `600 ${size}px ui-monospace, Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(ellipsize(ctx, code, cardW), x + cardW / 2, y + cardH + size + 2);
    ctx.textAlign = 'left';
  }

  function drawHeroCaption(ctx, theme, card, x, y, w, spec) {
    const name = String((card && (card.name || card.code)) || '').trim();
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = theme.text;
    ctx.font = `800 ${spec.nameSize}px ${FONT}`;
    const lines = wrap(ctx, name, Math.max(8, w - 4), spec.lines);
    let cursor = y + spec.topGap;
    lines.forEach((line) => {
      ctx.fillText(line, x + w / 2, cursor);
      cursor += spec.nameSize + 3;
    });
    if (spec.barH) {
      const widest = lines.reduce((max, line) => Math.max(max, ctx.measureText(line).width), 0);
      const barW = Math.max(16, Math.min(w * 0.42, widest * 0.55));
      ctx.fillStyle = theme.accent;
      roundRect(ctx, x + (w - barW) / 2, cursor + spec.barGap, barW, spec.barH, spec.barH);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawHeroShadow(ctx, themeName, x, y, cardW, cardH) {
    const radius = Math.max(4, Math.round(cardW * 0.06));
    ctx.save();
    ctx.shadowColor = themeName === 'light' ? 'rgba(20, 24, 32, 0.22)' : 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = Math.max(8, Math.round(cardW * 0.05));
    ctx.shadowOffsetY = Math.max(3, Math.round(cardW * 0.02));
    ctx.fillStyle = themeName === 'light' ? '#d5d8e0' : '#0a0c10';
    roundRect(ctx, x, y, cardW, cardH, radius);
    ctx.fill();
    ctx.restore();
  }

  function gradeChip(card) {
    if (Core.isTrigger(card) && Number(card.grade) === 0) return 'TR';
    if (card.grade == null || card.grade === '') return '';
    return `G${card.grade}`;
  }

  function drawBand(ctx, theme, band, cards, images, originX, originY, alignW, showCode, labelH) {
    let y = originY;
    if (band.rowLabelH && band.label) {
      ctx.fillStyle = theme.muted;
      ctx.font = `700 ${Math.max(11, band.rowLabelH - 3)}px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(band.label, originX, originY + band.rowLabelH - 4);
      y += band.rowLabelH;
    }
    const rowW = band.gridW;
    const x0 = originX + Math.max(0, Math.round((alignW - rowW) / 2));
    cards.forEach((card, i) => {
      const col = i % band.cols;
      const row = Math.floor(i / band.cols);
      const x = x0 + col * (band.cardW + band.gap);
      const yy = y + row * (band.cardH + labelH + band.gap);
      paintCard(ctx, theme, images[i], card, x, yy, band.cardW, band.cardH);
      if (showCode) drawCode(ctx, theme, card.code, x, yy, band.cardW, band.cardH);
    });
  }

  // options: { title, price, note, preset, theme, showCode, eraLabel, clan, cards }
  async function renderCanvas(options) {
    const preset = Core.PRESETS[options.preset] || Core.PRESETS.square;
    const themeName = options.theme === 'dark' ? 'dark' : 'light';
    const theme = THEMES[themeName];
    const cards = options.cards || [];
    const showCode = !!options.showCode;
    const noteText = String(options.note || '').trim();
    const frame = Core.contentFrame(preset, { note: !!noteText, showCode });
    const sort = options.sort === 'set' || options.sort === 'set-grade' || options.sort === 'input' ? options.sort : 'grade';
    const grouped = Core.arrangeDeck(cards, sort);
    const bands = sort === 'grade'
      ? Core.mainBands(grouped.main)
      : (grouped.main.length ? [{ id: 'flow', label: '', count: grouped.main.length }] : []);
    const layout = Core.computeVgLayout({
      heroCount: grouped.heroes.length,
      mainBands: bands.map((band) => ({ id: band.id, label: band.label, grade: band.grade, count: band.count })),
      gCount: grouped.gzone.length,
      areaW: frame.areaW,
      areaH: frame.areaH,
      fixedHeight: frame.fixedHeight,
      gap: frame.gap,
      labelH: frame.labelH,
      presetId: preset.id,
    });

    if (typeof document !== 'undefined' && document.fonts && document.fonts.load) {
      try {
        await document.fonts.load(`800 32px ${FONT}`);
        await document.fonts.ready;
      } catch (_) { /* ใช้ฟอนต์สำรองได้ */ }
    }

    const gBlock = layout.gzone ? layout.gzoneGap + layout.gzone.bandH : 0;
    const actualUpper = Math.max(layout.hero ? layout.hero.gridH : 0, layout.main && layout.main.gridH ? layout.main.gridH : 0);
    const blockH = actualUpper + gBlock;
    const height = frame.fixedHeight
      ? preset.height
      : Math.max(420, frame.headH + blockH + frame.footH + 20);

    const canvas = document.createElement('canvas');
    canvas.width = frame.width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, frame.width, height);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, 0, frame.width, 6);

    const priceText = String(options.price || '').trim();
    let priceBoxW = 0;
    if (priceText) {
      const pSize = preset.id === 'landscape' ? 26 : 32;
      ctx.font = `800 ${pSize}px ${FONT}`;
      const pw = ctx.measureText(priceText).width + 32;
      const ph = pSize + 18;
      const px = frame.width - frame.pad - pw;
      const py = Math.round((frame.headH - ph) / 2);
      priceBoxW = pw + 16;
      ctx.fillStyle = theme.priceBg;
      roundRect(ctx, px, py, pw, ph, 12);
      ctx.fill();
      ctx.fillStyle = theme.priceFg;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(priceText, px + 16, py + ph / 2 + 1);
      ctx.textBaseline = 'alphabetic';
    }

    const title = String(options.title || '').trim() || 'ขายเด็ค Cardfight!! Vanguard';
    const titleSize = preset.id === 'landscape' ? 26 : 32;
    ctx.fillStyle = theme.text;
    ctx.font = `800 ${titleSize}px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(ellipsize(ctx, title, frame.width - frame.pad * 2 - priceBoxW), frame.pad, preset.id === 'landscape' ? 38 : 46);

    const totalQty = cards.reduce((sum, card) => sum + (Number(card.qty) || 0), 0);
    const countText = cards.length ? `${totalQty} ใบ · ${cards.length} แบบ` : '';
    const subY = preset.id === 'landscape' ? 58 : 72;
    const maxRight = frame.width - frame.pad - priceBoxW;
    if (countText) {
      ctx.fillStyle = theme.muted;
      ctx.font = `600 ${preset.id === 'landscape' ? 14 : 16}px ${FONT}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(ellipsize(ctx, countText, maxRight - frame.pad), frame.pad, subY);
      ctx.textBaseline = 'alphabetic';
    }

    const sequence = [...grouped.heroes, ...grouped.main, ...grouped.gzone];
    const images = await Promise.all(sequence.map((card) => loadImage(card.sources)));
    let imageAt = 0;
    const take = (list) => {
      const slice = images.slice(imageAt, imageAt + list.length);
      imageAt += list.length;
      return slice;
    };
    const heroImages = take(grouped.heroes);
    const mainImages = take(grouped.main);
    const gImages = take(grouped.gzone);

    const contentTop = frame.headH + (frame.fixedHeight ? 0 : 8);
    const room = frame.fixedHeight ? frame.areaH : blockH;
    const top = contentTop + (frame.fixedHeight ? Math.max(0, Math.round((room - blockH) / 2)) : 0);
    const { pad, width } = frame;

    if (layout.hero && grouped.heroes.length) {
      const hero = layout.hero;
      const heroX = grouped.main.length ? pad : Math.round((width - hero.gridW) / 2);
      if (grouped.heroes.length === 1) drawHeroShadow(ctx, themeName, heroX, top, hero.cardW, hero.cardH);
      grouped.heroes.forEach((card, i) => {
        const col = i % hero.cols;
        const row = Math.floor(i / hero.cols);
        const x = heroX + col * (hero.cardW + hero.gap);
        const y = top + row * (hero.cardH + hero.nameH + hero.gap);
        paintCard(ctx, theme, heroImages[i], card, x, y, hero.cardW, hero.cardH);
        drawHeroCaption(ctx, theme, card, x, y + hero.cardH, hero.cardW, hero.spec);
      });
    }

    if (layout.main && layout.main.bands && layout.main.bands.length) {
      const mainAreaX = layout.hero && grouped.heroes.length ? pad + layout.hero.gridW + layout.gutter : pad;
      const mainAreaW = width - pad - mainAreaX;
      const mainX = mainAreaX + Math.max(0, Math.round((mainAreaW - layout.main.gridW) / 2));
      let y = top;
      let cardFrom = 0;
      layout.main.bands.forEach((band, index) => {
        if (index > 0) y += band.gap;
        const slice = grouped.main.slice(cardFrom, cardFrom + band.count);
        const pics = mainImages.slice(cardFrom, cardFrom + band.count);
        drawBand(ctx, theme, band, slice, pics, mainX, y, layout.main.gridW, showCode, frame.labelH);
        y += band.gridH;
        cardFrom += band.count;
      });
    }

    if (layout.gzone && grouped.gzone.length) {
      const zone = layout.gzone;
      const bandX = pad;
      const bandW = width - pad * 2;
      const bandY = top + actualUpper + layout.gzoneGap;
      ctx.fillStyle = theme.gzoneBg;
      roundRect(ctx, bandX, bandY, bandW, zone.bandH, 14);
      ctx.fill();
      ctx.fillStyle = theme.gzoneFg;
      ctx.font = `800 ${preset.id === 'landscape' ? 12 : 14}px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('G-ZONE', bandX + 14, bandY + 16);
      const gridX = bandX + Math.max(0, Math.round((bandW - zone.gridW) / 2));
      const gridY = bandY + zone.titleH;
      grouped.gzone.forEach((card, i) => {
        const col = i % zone.bands[0].cols;
        const row = Math.floor(i / zone.bands[0].cols);
        const x = gridX + col * (zone.cardW + zone.bands[0].gap);
        const y = gridY + row * (zone.cardH + frame.labelH + zone.bands[0].gap);
        paintCard(ctx, theme, gImages[i], card, x, y, zone.cardW, zone.cardH);
        if (showCode) drawCode(ctx, theme, card.code, x, y, zone.cardW, zone.cardH);
      });
    }

    if (noteText) {
      ctx.fillStyle = theme.footBg;
      ctx.fillRect(0, height - frame.footH, width, frame.footH);
      ctx.fillStyle = theme.text;
      ctx.font = `600 ${preset.id === 'landscape' ? 16 : 18}px ${FONT}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(ellipsize(ctx, noteText, width - pad * 2), pad, height - frame.footH / 2);
      ctx.textBaseline = 'alphabetic';
    }

    canvas.dataset.ready = '1';
    return canvas;
  }

  function fitGrid(count, areaW, areaH, gap) {
    let best = null;
    for (let cols = 1; cols <= count; cols += 1) {
      const rows = Math.ceil(count / cols);
      const cardW = Math.floor((areaW - gap * (cols - 1)) / cols);
      if (cardW < 56) continue;
      const cardH = Math.floor(cardW / Core.CARD_RATIO);
      const gridH = rows * cardH + gap * Math.max(0, rows - 1);
      if (gridH > areaH + 1) continue;
      const gridW = cols * cardW + gap * Math.max(0, cols - 1);
      if (!best || cardW > best.cardW) best = { cols, rows, cardW, cardH, gridW, gridH };
    }
    if (best) return best;
    const cols = Math.max(1, Math.min(count, Math.ceil(Math.sqrt(count))));
    const rows = Math.ceil(count / cols);
    const cardW = Math.max(40, Math.floor((areaW - gap * (cols - 1)) / cols));
    const cardH = Math.max(40, Math.floor((areaH - gap * (rows - 1)) / rows));
    return {
      cols,
      rows,
      cardW,
      cardH: Math.min(cardH, Math.floor(cardW / Core.CARD_RATIO)),
      gridW: areaW,
      gridH: areaH,
    };
  }

  function bulkChip(card) {
    if (Core.isGZone(card)) return 'GZ';
    return gradeChip(card);
  }

  function drawStamp(ctx, text, xRight, y, h, bg, fg) {
    ctx.font = `800 ${Math.max(14, h - 12)}px ${FONT}`;
    const w = Math.ceil(ctx.measureText(text).width + 22);
    const x = xRight - w;
    ctx.fillStyle = bg;
    roundRect(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 11, y + h / 2 + 0.5);
    ctx.textBaseline = 'alphabetic';
    return w;
  }

  // ปกขายเหมาเป็นสี่เหลี่ยม 1080 เสมอ: หน้าไฮไลต์ หรือแผ่นรายการ
  async function renderBulkCanvas(options) {
    const themeName = options.theme === 'dark' ? 'dark' : 'light';
    const theme = THEMES[themeName];
    const width = 1080;
    const height = 1080;
    const pad = 32;
    const kind = options.kind === 'list' ? 'list' : 'cover';
    const cards = options.cards || [];
    const noteText = String(options.note || '').trim();
    const footH = noteText ? 56 : 24;
    const headH = kind === 'list' ? 84 : 106;
    const gap = kind === 'list' ? 8 : 12;

    if (typeof document !== 'undefined' && document.fonts && document.fonts.load) {
      try {
        await document.fonts.load(`800 32px ${FONT}`);
        await document.fonts.ready;
      } catch (_) { /* ใช้ฟอนต์สำรองได้ */ }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, 0, width, 6);

    const priceText = String(options.price || '').trim();
    const showPrice = options.showPrice !== undefined ? !!options.showPrice : kind === 'cover';
    let priceBoxW = 0;
    if (priceText && showPrice) {
      ctx.font = '800 30px ' + FONT;
      const pw = ctx.measureText(priceText).width + 32;
      const ph = 48;
      const px = width - pad - pw;
      const py = kind === 'list' ? 18 : 22;
      ctx.fillStyle = theme.priceBg;
      roundRect(ctx, px, py, pw, ph, 12);
      ctx.fill();
      ctx.fillStyle = theme.priceFg;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(priceText, px + 16, py + ph / 2 + 1);
      ctx.textBaseline = 'alphabetic';
      priceBoxW = pw + 16;
    }

    const title = String(options.title || '').trim() || 'ขายเหมา Cardfight!! Vanguard';
    const titleSize = kind === 'list' ? 26 : 32;
    ctx.fillStyle = theme.text;
    ctx.font = `800 ${titleSize}px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(ellipsize(ctx, title, width - pad * 2 - priceBoxW), pad, kind === 'list' ? 42 : 48);

    const maxRight = width - pad - (showPrice ? priceBoxW : 0);
    const countText = String(options.countLabel || '').trim();
    if (countText) {
      ctx.fillStyle = kind === 'cover' ? theme.text : theme.muted;
      ctx.font = (kind === 'cover' ? '800 20px ' : '600 16px ') + FONT;
      ctx.textBaseline = 'middle';
      ctx.fillText(ellipsize(ctx, countText, maxRight - pad), pad, kind === 'cover' ? 78 : 66);
      ctx.textBaseline = 'alphabetic';
    }

    const contentTop = headH;
    const contentH = height - headH - footH;
    const areaW = width - pad * 2;
    const showCode = !!options.showCode;
    const grouped = kind === 'list' && !!options.grouped;
    const images = await Promise.all(cards.map((card) => loadImage(card.sources)));
    if (grouped && cards.length) {
      const bands = Core.bulkPageBands(cards, options.sort);
      const labelH = showCode ? 16 : 0;
      const layout = Core.computeSetLayout({
        bands: bands.map((b) => ({ id: b.id, label: b.label, count: b.count })),
        areaW,
        areaH: contentH - 8,
        fixedHeight: true,
        gap,
        labelH,
        presetId: 'square',
      });
      const startY = contentTop + Math.max(0, Math.round((contentH - layout.gridH) / 2));
      drawLabeledBands(ctx, theme, layout, bands, images, width, pad, startY, showCode, labelH);
    } else {
      const grid = cards.length ? fitGrid(cards.length, areaW, contentH - 8, gap) : null;
      if (grid) {
        const originY = contentTop + Math.max(0, Math.round((contentH - grid.gridH) / 2));
        cards.forEach((card, i) => {
          const col = i % grid.cols;
          const row = Math.floor(i / grid.cols);
          const rowCount = Math.min(grid.cols, cards.length - row * grid.cols);
          const rowW = rowCount * grid.cardW + gap * Math.max(0, rowCount - 1);
          const originX = pad + Math.round((areaW - rowW) / 2);
          const x = originX + col * (grid.cardW + gap);
          const y = originY + row * (grid.cardH + gap);
          paintCard(ctx, theme, images[i], card, x, y, grid.cardW, grid.cardH);
        });
      }
    }

    if (noteText) {
      ctx.fillStyle = theme.footBg;
      ctx.fillRect(0, height - footH, width, footH);
      ctx.fillStyle = theme.text;
      ctx.font = '600 18px ' + FONT;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(ellipsize(ctx, noteText, width - pad * 2), pad, height - footH / 2);
      ctx.textBaseline = 'alphabetic';
    }

    canvas.dataset.ready = '1';
    return canvas;
  }

  function drawLabeledBands(ctx, theme, layout, bands, images, fullWidth, pad, startY, showCode, labelH) {
    const areaW = fullWidth - pad * 2;
    const offsetX = pad + Math.max(0, Math.round((areaW - layout.gridW) / 2));
    let imgAt = 0;
    layout.bands.forEach((band, idx) => {
      const cards = bands[idx] ? bands[idx].cards : [];
      const pics = images.slice(imgAt, imgAt + cards.length);
      imgAt += cards.length;
      const bx = offsetX + (band.x || 0);
      const bw = band.boxW || band.gridW || areaW;
      let rowY = startY + (band.y || 0);
      if (band.rowLabelH && band.label) {
        const labelSize = Math.max(12, Math.min(16, band.rowLabelH - 6));
        ctx.fillStyle = theme.text;
        ctx.font = `800 ${labelSize}px ${FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const midY = rowY + band.rowLabelH / 2 - 1;
        const labelText = ellipsize(ctx, band.label, bw);
        ctx.fillText(labelText, bx, midY);
        const textW = ctx.measureText(labelText).width;
        const lineX = bx + textW + 8;
        const lineEnd = bx + bw;
        if (lineX < lineEnd - 10) {
          ctx.strokeStyle = theme.border;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(lineX, Math.round(midY) + 0.5);
          ctx.lineTo(lineEnd, Math.round(midY) + 0.5);
          ctx.stroke();
        }
        ctx.textBaseline = 'alphabetic';
        rowY += band.rowLabelH;
      }
      cards.forEach((card, i) => {
        const col = i % band.cols;
        const row = Math.floor(i / band.cols);
        const x = bx + col * (band.cardW + band.gap);
        const yy = rowY + row * (band.cardH + labelH + band.gap);
        paintCard(ctx, theme, pics[i], card, x, yy, band.cardW, band.cardH);
        if (showCode) drawCode(ctx, theme, card.code, x, yy, band.cardW, band.cardH);
      });
    });
  }

  // รูปแยกตามชุด (1 ชุด = 1 รูป): หัวรูปเป็นชื่อชุด แบ่งแถวตามเกรด (เกรด 0 → เกรด 1 → …)
  async function renderSetCanvas(options) {
    const preset = Core.PRESETS[options.preset] || Core.PRESETS.square;
    const themeName = options.theme === 'dark' ? 'dark' : 'light';
    const theme = THEMES[themeName];
    const showCode = !!options.showCode;
    const noteText = String(options.note || '').trim();
    const frame = Core.contentFrame(preset, { note: !!noteText, showCode });
    const bands = Array.isArray(options.bands) ? options.bands.filter((b) => b && b.cards && b.cards.length) : [];
    const layout = Core.computeSetLayout({
      bands: bands.map((b) => ({ id: b.id, label: b.label, grade: b.grade, count: b.cards.length })),
      areaW: frame.areaW,
      areaH: frame.areaH,
      fixedHeight: frame.fixedHeight,
      gap: frame.gap,
      labelH: frame.labelH,
      presetId: preset.id,
    });

    if (typeof document !== 'undefined' && document.fonts && document.fonts.load) {
      try {
        await document.fonts.load(`800 32px ${FONT}`);
        await document.fonts.ready;
      } catch (_) { /* ใช้ฟอนต์สำรองได้ */ }
    }

    const height = frame.fixedHeight
      ? preset.height
      : Math.max(420, frame.headH + layout.gridH + frame.footH + 20);

    const canvas = document.createElement('canvas');
    canvas.width = frame.width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, frame.width, height);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, 0, frame.width, 6);

    const priceText = String(options.price || '').trim();
    let priceBoxW = 0;
    if (priceText) {
      const pSize = preset.id === 'landscape' ? 24 : 30;
      ctx.font = `800 ${pSize}px ${FONT}`;
      const pw = ctx.measureText(priceText).width + 32;
      const ph = pSize + 18;
      const px = frame.width - frame.pad - pw;
      const py = Math.round((frame.headH - ph) / 2);
      priceBoxW = pw + 16;
      ctx.fillStyle = theme.priceBg;
      roundRect(ctx, px, py, pw, ph, 12);
      ctx.fill();
      ctx.fillStyle = theme.priceFg;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(priceText, px + 16, py + ph / 2 + 1);
      ctx.textBaseline = 'alphabetic';
    }

    const setCode = String(options.setCode || '').trim() || 'SET';
    const customTitle = String(options.title || '').trim();
    const heading = customTitle ? `${setCode} · ${customTitle}` : setCode;
    const titleSize = preset.id === 'landscape' ? 26 : 32;
    ctx.fillStyle = theme.text;
    ctx.font = `800 ${titleSize}px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(ellipsize(ctx, heading, frame.width - frame.pad * 2 - priceBoxW), frame.pad, preset.id === 'landscape' ? 38 : 46);

    const countText = String(options.countLabel || '').trim();
    if (countText) {
      ctx.fillStyle = theme.muted;
      ctx.font = `600 ${preset.id === 'landscape' ? 14 : 16}px ${FONT}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(ellipsize(ctx, countText, frame.width - frame.pad * 2 - priceBoxW), frame.pad, preset.id === 'landscape' ? 58 : 72);
      ctx.textBaseline = 'alphabetic';
    }

    const allCards = bands.flatMap((b) => b.cards);
    const images = await Promise.all(allCards.map((card) => loadImage(card.sources)));

    const contentTop = frame.headH + (frame.fixedHeight ? 0 : 8);
    const room = frame.fixedHeight ? frame.areaH : layout.gridH;
    const startY = contentTop + (frame.fixedHeight ? Math.max(0, Math.round((room - layout.gridH) / 2)) : 0);
    drawLabeledBands(ctx, theme, layout, bands, images, frame.width, frame.pad, startY, showCode, frame.labelH);

    if (noteText) {
      ctx.fillStyle = theme.footBg;
      ctx.fillRect(0, height - frame.footH, frame.width, frame.footH);
      ctx.fillStyle = theme.text;
      ctx.font = `600 ${preset.id === 'landscape' ? 16 : 18}px ${FONT}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(ellipsize(ctx, noteText, frame.width - frame.pad * 2), frame.pad, height - frame.footH / 2);
      ctx.textBaseline = 'alphabetic';
    }

    canvas.dataset.ready = '1';
    return canvas;
  }

  async function renderBlob(options, type = 'image/jpeg', quality = 0.92) {
    let canvas;
    if (options && options.kind === 'set') canvas = await renderSetCanvas(options);
    else if (options && (options.kind === 'cover' || options.kind === 'list')) canvas = await renderBulkCanvas(options);
    else canvas = await renderCanvas(options);
    return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  }

  const api = { THEMES, renderCanvas, renderBulkCanvas, renderSetCanvas, renderBlob, loadImage };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VgShot = api;
})(typeof window !== 'undefined' ? window : globalThis);

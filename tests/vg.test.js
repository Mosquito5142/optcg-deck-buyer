const test = require('node:test');
const assert = require('node:assert/strict');
const {
  PRESETS,
  eraOf,
  inferEra,
  isGZone,
  isTrigger,
  splitDeck,
  sortMain,
  mainBands,
  parseDeckText,
  contentFrame,
  computeVgLayout,
  formatDeckList,
  codeMatchRank,
  importGZone,
  planBulkPages,
  bulkPageBands,
  planSetPages,
  computeSetLayout,
  BULK_MAX_PAGES,
  arrangeDeck,
  applyEnrich,
  mapLimit,
  withRetry,
  stripLangSuffix,
  queryCodeForLang,
  sameCardCode,
} = require('../vg-core.js');
const { handleSearch, handleDeck } = require('../api/_vg.js');
const { handleImage } = require('../api/_image.js');

const PRESET_LIST = [PRESETS.portrait, PRESETS.square, PRESETS.landscape, PRESETS.auto];

function layoutFor(preset, heroCount, bands, gCount, extra = {}) {
  const frame = contentFrame(preset, { note: extra.note !== false, showCode: !!extra.showCode });
  const layout = computeVgLayout({
    heroCount,
    mainBands: bands,
    gCount,
    areaW: frame.areaW,
    areaH: frame.areaH,
    fixedHeight: frame.fixedHeight,
    gap: frame.gap,
    labelH: frame.labelH,
    presetId: preset.id,
  });
  return { frame, layout };
}

function assertFits(preset, heroCount, bands, gCount, extra) {
  const { frame, layout } = layoutFor(preset, heroCount, bands, gCount, extra);
  const mainCount = (bands || []).reduce((sum, band) => sum + band.count, 0);
  const tag = `${preset.id} H=${heroCount} M=${mainCount} G=${gCount}`;
  const usedUpper = Math.max(layout.hero ? layout.hero.gridH : 0, layout.main.gridH || 0);
  if (frame.fixedHeight) {
    const gBlock = layout.gzone ? layout.gzoneGap + layout.gzone.bandH : 0;
    assert.ok(usedUpper + gBlock <= frame.areaH + 1, `${tag}: block ${usedUpper + gBlock} > ${frame.areaH}`);
    if (layout.hero) assert.ok(layout.hero.gridH <= layout.upperH + 1, tag);
    if (mainCount > 0) assert.ok(layout.main.gridH <= layout.upperH + 1, tag);
  }
  if (layout.hero) {
    assert.ok(layout.hero.cardW > 0 && layout.hero.cardH > 0, tag);
    assert.ok(layout.hero.cols * layout.hero.rows >= heroCount, tag);
    assert.ok(layout.hero.gridW <= frame.areaW + 1, tag);
  }
  if (mainCount > 0) {
    assert.ok(layout.main.gridW <= frame.areaW + 1, tag);
    assert.ok(layout.main.bands.reduce((sum, band) => sum + band.count, 0) >= mainCount, tag);
    if (layout.hero) {
      assert.ok(layout.hero.gridW + layout.gutter + layout.main.gridW <= frame.areaW + 1, `${tag}: width`);
    }
  }
  if (gCount > 0) {
    assert.ok(layout.gzone, tag);
    assert.ok(layout.gzone.bandH > 0 && layout.gzone.cardW > 0, tag);
    assert.ok(layout.gzone.gridW <= frame.areaW + 1, tag);
    assert.equal(layout.gzone.label, 'G-ZONE', tag);
  } else {
    assert.equal(layout.gzone, null, tag);
  }
  return layout;
}

const GRADE_BANDS = [
  { id: 'g3', label: 'G3', grade: 3, count: 4 },
  { id: 'g2', label: 'G2', grade: 2, count: 4 },
  { id: 'g1', label: 'G1', grade: 1, count: 4 },
  { id: 'g0', label: 'G0 · Trigger', grade: 0, count: 4 },
];

test('ยุคการ์ด: ตัด BT01–BT09 และรับ BT10–BT17, G, V, D/DZ ตามชุด', () => {
  for (let n = 1; n <= 9; n += 1) assert.equal(eraOf(`BT0${n}/001EN`), null, `BT0${n}`);
  for (let n = 1; n <= 5; n += 1) assert.equal(eraOf(`EB0${n}/001`), null, `EB0${n}`);
  assert.equal(eraOf('TD07/001EN'), null);
  assert.equal(eraOf('BT18/001EN'), null);
  assert.equal(eraOf('FC03/001'), null);
  assert.equal(eraOf('FC01/003').id, 'break-ride');
  assert.equal(eraOf('FC01/S05EN').id, 'break-ride');
  assert.equal(eraOf('FC02/002EN').id, 'legion');
  assert.equal(eraOf('FC02/S05EN').id, 'legion');
  assert.equal(eraOf('G-FC01/003').id, 'g-era');
  assert.equal(eraOf('G-FC02/002EN').id, 'g-era');

  for (let n = 10; n <= 15; n += 1) assert.equal(eraOf(`BT${n}/001EN`).id, 'break-ride');
  assert.equal(eraOf('BT16/001EN').id, 'legion');
  assert.equal(eraOf('BT17/004').id, 'legion');
  assert.equal(eraOf('EB06/001').id, 'break-ride');
  assert.equal(eraOf('EB10/012EN').id, 'break-ride');
  assert.equal(eraOf('EB11/001').id, 'legion');
  assert.equal(eraOf('EB12/008EN').id, 'legion');
  assert.equal(eraOf('TD08/001').id, 'break-ride');
  assert.equal(eraOf('TD13/001EN').id, 'break-ride');
  assert.equal(eraOf('TD14/002').id, 'legion');
  assert.equal(eraOf('TD17/001EN').id, 'legion');

  for (const code of ['G-BT01/001EN', 'G-CB01/001', 'G-EB01/001EN', 'G-TD01/002EN', 'G-FC01/001', 'G-LD01/001', 'G-CHB01/001EN', 'G-TCB01/001']) {
    assert.equal(eraOf(code).id, 'g-era', code);
  }
  for (const code of ['V-BT01/001EN', 'V-EB07/003EN', 'V-SS01/001', 'V-TD09/001EN', 'V-PR/0012EN']) {
    assert.equal(eraOf(code).id, 'v-series', code);
  }
  for (const code of ['D-BT01/001EN', 'D-TD01/001', 'D-SS01/001EN', 'D-LBT01/001', 'D-VS01/036EN', 'DZ-BT07/001EN', 'DZ-TD01/001', 'DZ-SS01/001EN', 'DZ-LBT01/001']) {
    assert.equal(eraOf(code).id, 'd-standard', code);
  }
  assert.equal(eraOf('bt10/001en').label, 'ภาค 3 · Break Ride');
  assert.equal(eraOf('G-BT01/004EN').label, 'ภาค 5 · G Era');
  assert.equal(eraOf('DZ-BT01/001EN').label, 'ภาค D · Standard');
});

test('เรียงเกรด G3 → G2 → G1 → G0 และแยก Hero / เด็คหลัก / G-Zone', () => {
  const cards = [
    { code: 'TR', grade: 0, kind: 2, trigger: true },
    { code: 'G3', grade: 3, kind: 1, hero: true },
    { code: 'G1', grade: 1, kind: 1 },
    { code: 'G2', grade: 2, kind: 1 },
    { code: 'ST', grade: 0, kind: 1 },
    { code: 'STRIDE', grade: 4, kind: 3, era: 'g-era' },
    { code: 'DZ4', codeName: 'DZ-BT17/010EN', grade: 4, kind: 1, era: 'd-standard' },
    { code: 'MATE', grade: 3, kind: 1, hero: true },
  ];
  cards[6].code = 'DZ-BT17/010EN';
  assert.equal(isGZone(cards[5]), true);
  assert.equal(isGZone({ code: 'G-BT01/001EN', grade: 4 }), true);
  assert.equal(isGZone({ code: 'G-TD01/002EN', grade: 3, kind: 1, era: 'g-era' }), false);
  assert.equal(isGZone({ code: 'DZ-BT17/010EN', grade: 4, kind: 1, era: 'd-standard' }), false);
  assert.equal(isGZone({ code: 'G-BT01/001EN', grade: 4, kind: 3, gZone: false }), false);
  assert.equal(isTrigger(cards[0]), true);

  const split = splitDeck(cards);
  assert.deepEqual(split.heroes.map((card) => card.code), ['G3', 'MATE']);
  assert.deepEqual(split.gzone.map((card) => card.code), ['STRIDE']);
  assert.deepEqual(split.main.map((card) => card.code), ['DZ-BT17/010EN', 'G2', 'G1', 'ST', 'TR']);
  assert.deepEqual(mainBands(split.main).map((band) => band.label), ['G4', 'G2', 'G1', 'G0 · Trigger']);
  assert.deepEqual(sortMain(split.main).map((card) => card.code), ['DZ-BT17/010EN', 'G2', 'G1', 'ST', 'TR']);
});

test('inferEra ใช้ใบส่วนใหญ่ และให้ Hero ชนะเมื่อคะแนนเสมอ', () => {
  const mixed = inferEra([
    { code: 'BT10/001EN', qty: 4 },
    { code: 'BT16/001EN', qty: 4, hero: true },
  ]);
  assert.equal(mixed.id, 'legion');
  assert.equal(inferEra([{ code: 'DZ-BT01/001EN', qty: 8 }]).label, 'ภาค D · Standard');
});

test('parse ลิสต์เด็คและรหัส Deck Log โดยข้ามชุดก่อน Break Ride', () => {
  const list = parseDeckText('4x BT10/001\nG-BT01/001 x2\n4xBT16/001EN\n4 BT09/001\nV-BT01/001\n# comment\nDZ-BT07/001EN x3');
  assert.equal(list.decklog, null);
  assert.deepEqual(list.items, [
    { code: 'BT10/001', qty: 4 },
    { code: 'G-BT01/001', qty: 2 },
    { code: 'BT16/001EN', qty: 4 },
    { code: 'V-BT01/001', qty: 1 },
    { code: 'DZ-BT07/001EN', qty: 3 },
  ]);
  assert.deepEqual(list.skipped, ['4 BT09/001']);
  assert.equal(parseDeckText('1HF6L').decklog, '1HF6L');
  assert.equal(parseDeckText('  ab12  ').decklog, 'AB12');
  const merged = parseDeckText('2x TD09/001EN\nTD09/001EN x2');
  assert.deepEqual(merged.items, [{ code: 'TD09/001EN', qty: 4 }]);
});

test('เลย์เอาต์ 1 Hero ไม่มี G-Zone ใหญ่กว่าการ์ดหลักและไม่ล้นทุก preset', () => {
  for (const preset of PRESET_LIST) {
    const layout = assertFits(preset, 1, GRADE_BANDS, 0);
    assert.equal(layout.mode, 'split', preset.id);
    assert.equal(layout.hero.cols, 1, preset.id);
    assert.ok(layout.hero.cardW > layout.main.cardW, `${preset.id}: hero ${layout.hero.cardW} main ${layout.main.cardW}`);
    assert.equal(layout.main.bands.map((band) => band.label).join(','), 'G3,G2,G1,G0 · Trigger');
    assertFits(preset, 1, GRADE_BANDS, 0, { showCode: true });
  }
});

test('เลย์เอาต์ 2 Hero (Legion) ย่อเล็กลงและวางคู่กันโดยไม่ล้น', () => {
  for (const preset of PRESET_LIST) {
    const one = layoutFor(preset, 1, GRADE_BANDS, 0).layout;
    const two = assertFits(preset, 2, GRADE_BANDS, 0);
    assert.equal(two.hero.cols, 2, preset.id);
    assert.equal(two.hero.rows, 1, preset.id);
    assert.ok(two.hero.cardW < one.hero.cardW, `${preset.id}: 2=${two.hero.cardW} 1=${one.hero.cardW}`);
    assert.equal(two.gzone, null, preset.id);
  }
});

test('มี G-Zone จองแถบล่าง และไม่มี G-Zone คืนพื้นที่ให้เด็คหลัก', () => {
  for (const preset of PRESET_LIST) {
    const withG = assertFits(preset, 1, GRADE_BANDS, 6);
    const noG = assertFits(preset, 1, GRADE_BANDS, 0);
    assert.ok(withG.gzone.bandH > 0, preset.id);
    assert.equal(noG.gzone, null, preset.id);
    if (preset.height > 0) {
      assert.ok(withG.upperH < noG.upperH, `${preset.id}: upper ${withG.upperH} vs ${noG.upperH}`);
      assert.ok(noG.main.gridH >= withG.main.gridH, preset.id);
    } else {
      assert.ok(withG.gzone.gridH > 0, preset.id);
    }
    assert.equal(withG.mode, 'split', preset.id);
  }
});

test('ไม่มี Hero ใช้กริดเต็ม และมีแต่ Hero ไม่ทำให้กรอบล้น', () => {
  for (const preset of PRESET_LIST) {
    const full = assertFits(preset, 0, GRADE_BANDS, 0);
    assert.equal(full.mode, 'full', preset.id);
    assert.equal(full.hero, null, preset.id);
    assert.equal(full.gutter, 0, preset.id);
    const only = assertFits(preset, 2, [], 0);
    assert.equal(only.mode, 'heroes', preset.id);
    assert.equal(only.gzone, null, preset.id);
  }
});

function jsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
    headers: { get: () => 'application/json' },
  };
}

test('ค้นการ์ดตัด BT01–BT09 และรวม G Unit จาก Deck Log', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push({ url, body });
    const deckType = body.param.deck_type;
    if (deckType === 'G') {
      return jsonResponse([{
        card_number: 'G-BT01/001EN', name: 'Chronoscommand Dragon', card_kind: 3,
        img: 'gbt01/GBT01_001EN.jpg', g_param: { g0: '4' }, rare: 'RRR',
      }]);
    }
    return jsonResponse([
      { card_number: 'BT09/001EN', name: 'Old', card_kind: 1, img: 'bt09/old.jpg', g_param: { g0: '3' } },
      { card_number: 'BT01/008EN', name: 'Older', card_kind: 1, img: 'bt01/old.jpg', g_param: { g0: '0' } },
      { card_number: 'BT10/001EN', name: 'Ashlei', card_kind: 1, img: 'bt10/BT10_001EN.jpg', g_param: { g0: '3' }, rare: 'RRR' },
      { card_number: 'BT10/S01EN', name: 'Ashlei SP', card_kind: 1, img: 'bt10/BT10_S01EN.jpg', g_param: { g0: '3' }, rare: 'SP' },
      { card_number: 'DZ-BT10/001EN', name: 'Later', card_kind: 1, img: 'dzbt10/dzbt10_001.png', g_param: { g0: '3' } },
    ]);
  };
  const out = await handleSearch({ query: { q: 'BT10', era: 'break-ride', lang: 'en' } }, { fetchImpl });
  assert.equal(out.status, 200);
  assert.deepEqual(out.body.cards.map((card) => card.code), ['BT10/001EN']);
  assert.equal(out.body.cards[0].era, 'break-ride');
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body.param.keyword_type[0], 'no');

  const all = await handleSearch({ query: { q: 'dragon', lang: 'jp' } }, { fetchImpl });
  assert.equal(all.body.lang, 'jp');
  assert.ok(all.body.cards.some((card) => card.code === 'G-BT01/001EN' && card.gZone === true));
  assert.ok(!all.body.cards.some((card) => card.code.startsWith('BT09') || card.code.startsWith('BT01')));
  assert.equal((await handleSearch({ query: {} }, { fetchImpl })).status, 400);
});

test('ค้นตามยุคเดินหน้าเมื่อหน้าแรกเป็นรีปริ้นต์นอกยุค', async () => {
  const pages = [];
  const fetchImpl = async (url, opts) => {
    const body = JSON.parse(opts.body);
    pages.push(body.page);
    if (body.page === 1) {
      return jsonResponse(Array.from({ length: 20 }, (_, i) => ({
        card_number: `DZ-BT01/${String(i + 1).padStart(3, '0')}EN`,
        name: 'Reprint',
        card_kind: 1,
        img: 'dzbt01/dzbt01_001.png',
        g_param: { g0: '3' },
      })));
    }
    return jsonResponse([{
      card_number: 'BT10/006EN',
      name: 'Eradicator, Dragonic Descendant',
      card_kind: 1,
      img: 'bt10/BT10_006EN.jpg',
      g_param: { g0: '3' },
    }]);
  };
  const out = await handleSearch({ query: { q: 'Eradicator', era: 'break-ride', lang: 'en' } }, { fetchImpl });
  assert.equal(out.status, 200);
  assert.deepEqual(out.body.cards.map((card) => card.code), ['BT10/006EN']);
  assert.ok(pages.includes(2));
});

test('นำเข้า Deck Log แยก G-Zone จาก sub_list และทิ้งชุดนอกยุค', async () => {
  const fetchImpl = async () => jsonResponse({
    title: 'Eradicator',
    game_title_id: 1,
    deck_param1: 'P',
    deck_param2: 'Narukami',
    list: [
      { card_number: 'TD09/001EN', num: 4, name: 'Vowing Sword', card_kind: 1, img: 'td09/TD09_001EN.jpg', g_param: { g0: '3' } },
      { card_number: 'BT09/001EN', num: 4, name: 'Dropped', card_kind: 1, img: 'bt09/x.jpg', g_param: { g0: '3' } },
    ],
    sub_list: [
      { card_number: 'G-BT01/001EN', num: 2, name: 'Chronoscommand', card_kind: 3, img: 'gbt01/GBT01_001EN.jpg', g_param: { g0: '4' } },
    ],
  });
  const out = await handleDeck({ query: { code: '1hf6l', lang: 'en' } }, { fetchImpl });
  assert.equal(out.status, 200);
  assert.equal(out.body.clan, 'Narukami');
  assert.deepEqual(out.body.cards.map((card) => [card.code, card.qty, card.gZone]), [
    ['TD09/001EN', 4, false],
    ['G-BT01/001EN', 2, true],
  ]);
  assert.equal((await handleDeck({ query: { code: 'BAD CODE' } }, { fetchImpl })).status, 400);
  const other = await handleDeck({ query: { code: 'ABCD' } }, {
    fetchImpl: async () => jsonResponse({ game_title_id: 2, list: [], title: 'WS' }),
  });
  assert.equal(other.status, 422);
});

function imageResponse(status, type, bytes = [1, 2, 3]) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (key) => (String(key).toLowerCase() === 'content-type' ? type : null) },
    arrayBuffer: async () => Uint8Array.from(bytes).buffer,
  };
}

test('พร็อกซีรูป Vanguard อนุญาตเฉพาะไฟล์บนโดเมน Bushiroad', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return imageResponse(200, 'image/jpeg', [9, 8, 7]);
  };
  const ok = await handleImage({ query: { vg: 'en', file: 'bt10/BT10_001EN.jpg' } }, { fetchImpl });
  assert.equal(calls[0], 'https://en.cf-vanguard.com/wordpress/wp-content/images/cardlist/bt10/BT10_001EN.jpg');
  assert.equal(ok.status, 200);
  assert.equal(ok.headers['Content-Type'], 'image/jpeg');
  assert.deepEqual([...ok.body], [9, 8, 7]);

  const jp = await handleImage({ query: { vg: 'jp', file: 'G-BT01/gbt01_001.png' } }, { fetchImpl });
  assert.equal(jp.status, 200);
  assert.match(calls.at(-1), /^https:\/\/cf-vanguard\.com\/wordpress\/wp-content\/images\/cardlist\//);

  calls.length = 0;
  for (const file of ['../etc/passwd', 'https://evil.example/a.jpg', 'bt10/../../x.jpg', '/bt10/a.jpg', 'bt10\\a.jpg', 'a.jpg']) {
    const blocked = await handleImage({ query: { vg: 'en', file } }, { fetchImpl });
    assert.equal(blocked.status, 400, file);
  }
  assert.equal(calls.length, 0);
  const lang = await handleImage({ query: { vg: 'fr', file: 'bt10/BT10_001EN.jpg' } }, { fetchImpl });
  assert.equal(lang.status, 400);
});

function cardOf(code, extra) {
  return { code, qty: 4, name: code, era: 'g-era', grade: 0, kind: 1, rare: 'C', ...extra };
}

test('แบ่งหน้าขายเหมาเป็นปกไฮไลต์แล้วเรียง G-Zone → G0 ไม่เกิน 9 แผ่น', () => {
  const cards = [];
  for (let i = 1; i <= 10; i += 1) {
    cards.push(cardOf(`G-BT01/${String(i).padStart(3, '0')}EN`, { grade: 4, kind: 3, rare: i === 1 ? 'RRR' : 'R', gZone: true }));
  }
  for (let grade = 3; grade >= 0; grade -= 1) {
    for (let i = 1; i <= 20; i += 1) {
      cards.push(cardOf(`G-TD0${grade}/${String(i).padStart(3, '0')}EN`, {
        grade,
        kind: grade === 0 && i > 4 ? 2 : 1,
        trigger: grade === 0 && i > 4,
        rare: grade === 3 && i === 1 ? 'RRR' : 'C',
      }));
    }
  }
  const pinned = cards.find((card) => card.code === 'G-TD03/002EN');
  pinned.hero = true;
  const plan = planBulkPages({ cards, coverCount: 12, perPage: 28, totalText: 'รวม 1,000+ ใบ' });
  assert.ok(plan.pages.length >= 2);
  assert.ok(plan.pages.length <= BULK_MAX_PAGES);
  assert.equal(plan.pages[0].kind, 'cover');
  assert.equal(plan.pages[0].badge, `1/${plan.pages.length}`);
  assert.equal(plan.pages[0].label, 'ไฮไลต์');
  assert.equal(plan.countLabel, 'รวม 1,000+ ใบ');
  assert.equal(plan.pages[0].cards[0].code, 'G-TD03/002EN');
  assert.ok(plan.pages[0].cards.some((card) => card.code === 'G-BT01/001EN'));
  assert.ok(plan.pages[0].cards.length <= 12);
  const flat = plan.pages.slice(1).flatMap((page) => page.cards.map((card) => card.code));
  assert.equal(flat.length, cards.length);
  assert.deepEqual(flat.slice(0, 10), cards.filter((card) => isGZone(card)).map((card) => card.code));
  const ranks = flat.map((code) => {
    const card = cards.find((item) => item.code === code);
    if (isGZone(card)) return 5;
    return card.grade;
  });
  for (let i = 1; i < ranks.length; i += 1) assert.ok(ranks[i] <= ranks[i - 1], `${flat[i]} after ${flat[i - 1]}`);
  assert.equal(plan.pages[1].kind, 'list');
  assert.equal(plan.pages[1].badge, `2/${plan.pages.length}`);
  assert.match(plan.pages[1].zoneLabel, /G-Zone/);
  assert.equal(plan.pages[1].cards.length <= 28, true);
});

test('ขายเหมาที่แน่นเกิน 9 แผ่นจะเพิ่มจำนวนแบบต่อแผ่นและเตือน', () => {
  const cards = [];
  for (let i = 1; i <= 300; i += 1) {
    cards.push(cardOf(`G-BT02/${String(i).padStart(3, '0')}EN`, { grade: i % 4, rare: 'C' }));
  }
  const plan = planBulkPages({ cards, coverCount: 16, perPage: 28, totalText: '   ' });
  assert.equal(plan.pages.length, BULK_MAX_PAGES);
  assert.ok(plan.perPage > 28);
  assert.match(plan.warning, /9/);
  assert.match(plan.countLabel, /300 แบบ/);
  const listed = plan.pages.slice(1).reduce((sum, page) => sum + page.cards.length, 0);
  assert.equal(listed, 300);
});

test('คัดลอกโค้ดลิสต์เป็น 4x CODE และวางกลับเข้า parser ได้', () => {
  const cards = [
    { code: 'g-bt12/008en', qty: 4, name: 'Stride' },
    { code: 'BT10/006EN', qty: 1 },
  ];
  const text = formatDeckList(cards);
  assert.equal(text, '4x G-BT12/008EN\n1x BT10/006EN');
  const parsed = parseDeckText(text);
  assert.deepEqual(parsed.items, [
    { code: 'G-BT12/008EN', qty: 4 },
    { code: 'BT10/006EN', qty: 1 },
  ]);
  assert.equal(formatDeckList([]), '');
});

test('นำเข้าแยก G-Zone อัตโนมัติจาก G4, G Unit และ G-Guardian', () => {
  assert.equal(importGZone({ code: 'G-BT01/001EN', grade: 4, era: 'g-era', kind: 1, gZone: false }), true);
  assert.equal(importGZone({ code: 'G-BT01/009EN', grade: 4, kind: 3 }), true);
  assert.equal(importGZone({ code: 'G-BT01/S01EN', grade: 4, type: 'G Guardian' }), true);
  assert.equal(importGZone({ code: 'G-BT01/S02EN', grade: 4, category: 'G-Unit' }), true);
  assert.equal(importGZone({ code: 'G-TD01/002EN', grade: 3, era: 'g-era', kind: 1 }), false);
  assert.equal(importGZone({ code: 'DZ-BT17/010EN', grade: 4, era: 'd-standard', kind: 1 }), false);
  assert.equal(importGZone({ code: 'G-BT01/001EN', grade: 4, era: 'g-era', gZone: false, gLock: true }), false);
});

function bare(code, extra) {
  return { code, qty: 1, name: code, grade: 1, kind: 1, ...extra };
}

test('เรียงตามชุดตามยุคที่ออกและเลขการ์ดแบบตัวเลข', () => {
  const codes = [
    'DZ-BT01/001EN', 'D-BT01/001EN', 'V-BT01/001EN', 'G-RC01/001EN', 'G-FC01/001EN',
    'G-BT02/001EN', 'G-BT01/010EN', 'G-BT01/002EN', 'BT16/001EN', 'TD09/001EN', 'BT11/001EN', 'BT10/001EN',
  ];
  const arranged = arrangeDeck(codes.map((code) => bare(code)), 'set');
  assert.deepEqual(arranged.main.map((card) => card.code), [
    'BT10/001EN', 'BT11/001EN', 'TD09/001EN', 'BT16/001EN',
    'G-BT01/002EN', 'G-BT01/010EN', 'G-BT02/001EN', 'G-FC01/001EN', 'G-RC01/001EN',
    'V-BT01/001EN', 'D-BT01/001EN', 'DZ-BT01/001EN',
  ]);
});

test('เรียงตามเกรดแยก G-Zone และเรียงตามลำดับที่ใส่ในเด็คกับขายเหมา', () => {
  const cards = [
    bare('G-BT01/004EN', { seq: 1, grade: 0 }),
    bare('G-BT01/001EN', { seq: 2, grade: 4, kind: 3, era: 'g-era', gZone: true }),
    bare('G-BT01/003EN', { seq: 3, grade: 3, hero: true }),
    bare('G-BT01/002EN', { seq: 4, grade: 2 }),
  ];
  const byGrade = arrangeDeck(cards, 'grade');
  assert.deepEqual(byGrade.heroes.map((card) => card.code), ['G-BT01/003EN']);
  assert.deepEqual(byGrade.main.map((card) => card.code), ['G-BT01/002EN', 'G-BT01/004EN']);
  assert.deepEqual(byGrade.gzone.map((card) => card.code), ['G-BT01/001EN']);

  const byInput = arrangeDeck(cards, 'input');
  assert.deepEqual(byInput.main.map((card) => card.code), ['G-BT01/004EN', 'G-BT01/002EN']);
  assert.deepEqual(byInput.gzone.map((card) => card.code), ['G-BT01/001EN']);

  const gradePages = planBulkPages({ cards, perPage: 28, sort: 'grade' });
  assert.deepEqual(gradePages.pages[1].cards.map((card) => card.code), [
    'G-BT01/001EN', 'G-BT01/003EN', 'G-BT01/002EN', 'G-BT01/004EN',
  ]);
  assert.match(gradePages.pages[1].zoneLabel, /G-Zone/);

  const inputPages = planBulkPages({ cards, perPage: 28, sort: 'input' });
  assert.deepEqual(inputPages.pages[1].cards.map((card) => card.code), cards.map((card) => card.code));
  assert.equal(inputPages.pages[1].zoneLabel, 'ลำดับที่ใส่');

  const setPages = planBulkPages({
    cards: [bare('G-BT02/001EN'), bare('BT10/001EN'), bare('BT11/002EN')],
    perPage: 28,
    sort: 'set',
  });
  assert.deepEqual(setPages.pages[0].cards.map((card) => card.code), ['BT10/001EN', 'BT11/002EN', 'G-BT02/001EN']);
  assert.deepEqual(setPages.pages[1].cards.map((card) => card.code), ['BT10/001EN', 'BT11/002EN', 'G-BT02/001EN']);
  assert.equal(setPages.pages[1].zoneLabel, 'BT10 → G-BT02');

  const setGradeCards = [
    bare('G-BT01/010EN', { grade: 1 }),
    bare('G-BT01/002EN', { grade: 1 }),
    bare('G-BT01/005EN', { grade: 3 }),
    bare('BT10/005EN', { grade: 0 }),
    bare('BT10/010EN', { grade: 2 }),
  ];
  const bySetGrade = arrangeDeck(setGradeCards, 'set-grade');
  assert.deepEqual(bySetGrade.main.map((card) => card.code), [
    'BT10/010EN', 'BT10/005EN', 'G-BT01/005EN', 'G-BT01/002EN', 'G-BT01/010EN',
  ]);
  // เรียงตามเกรด: ในเกรดเดียวกันเรียงตามชุดที่ออก (BT10 ก่อน G-BT01 ก่อน D-BT01)
  const sameGrade = [
    bare('D-BT01/001EN', { grade: 2 }),
    bare('G-BT01/001EN', { grade: 2 }),
    bare('BT10/001EN', { grade: 2 }),
  ];
  assert.deepEqual(arrangeDeck(sameGrade, 'grade').main.map((card) => card.code), [
    'BT10/001EN', 'G-BT01/001EN', 'D-BT01/001EN',
  ]);
  const sgPages = planBulkPages({ cards: setGradeCards, perPage: 28, sort: 'set-grade' });
  assert.deepEqual(sgPages.pages[0].cards.map((card) => card.code), [
    'BT10/010EN', 'BT10/005EN', 'G-BT01/005EN', 'G-BT01/002EN', 'G-BT01/010EN',
  ]);
  assert.deepEqual(sgPages.pages[1].cards.map((card) => card.code), [
    'BT10/010EN', 'BT10/005EN', 'G-BT01/005EN', 'G-BT01/002EN', 'G-BT01/010EN',
  ]);

  // ปิดภาพปก (includeCover: false) → มีเฉพาะแผ่นรายการ ใช้โควตา 9 แผ่นเต็ม
  const noCover = planBulkPages({ cards: setGradeCards, perPage: 28, sort: 'set-grade', includeCover: false });
  assert.equal(noCover.includeCover, false);
  assert.equal(noCover.coverCount, 0);
  assert.equal(noCover.pages.length, 1);
  assert.equal(noCover.pages[0].kind, 'list');
  assert.equal(noCover.pages[0].badge, '1/1');
  assert.deepEqual(noCover.pages[0].cards.map((card) => card.code), [
    'BT10/010EN', 'BT10/005EN', 'G-BT01/005EN', 'G-BT01/002EN', 'G-BT01/010EN',
  ]);
  const full9 = Array.from({ length: 252 }, (_, i) => bare(`G-BT01/${String(i + 1).padStart(3, '0')}EN`));
  const nineLists = planBulkPages({ cards: full9, perPage: 28, includeCover: false });
  assert.equal(nineLists.pages.length, BULK_MAX_PAGES);
  assert.equal(nineLists.perPage, 28);
  assert.equal(nineLists.warning, '');
});

test('ดึงการ์ดพร้อมกันไม่เกินเพดาน และ retry จนสำเร็จหรือยอมแพ้', async () => {
  let active = 0;
  let peak = 0;
  const items = Array.from({ length: 18 }, (_, index) => index);
  await mapLimit(items, 6, async (value) => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 12));
    active -= 1;
    return value;
  });
  assert.ok(peak <= 6);
  assert.ok(peak > 1);

  let tries = 0;
  const sleeps = [];
  const recovered = await withRetry(async () => {
    tries += 1;
    if (tries < 3) return { retry: true, status: 502 };
    return { retry: false, status: 200, card: { code: 'G-BT01/001EN', grade: 4, kind: 3, era: 'g-era' } };
  }, { sleep: async (ms) => { sleeps.push(ms); }, jitter: (ms) => ms });
  assert.equal(tries, 3);
  assert.deepEqual(sleeps, [400, 900]);
  const enriched = applyEnrich({ code: 'G-BT01/001EN', gZone: false, name: 'G-BT01/001EN' }, recovered.card);
  assert.equal(enriched.gZone, true);
  assert.equal(enriched.grade, 4);

  let failedTries = 0;
  const givenUp = await withRetry(async () => {
    failedTries += 1;
    throw new Error('network');
  }, { sleep: async () => {}, jitter: (ms) => ms });
  assert.equal(failedTries, 4);
  assert.equal(givenUp.retry, true);
});

test('เทียบและแปลงรหัสการ์ดข้ามภาษา EN/JP ได้ถูกต้อง (BT10/006EN ↔ BT10/006)', () => {
  assert.equal(stripLangSuffix('BT10/006EN'), 'BT10/006');
  assert.equal(stripLangSuffix('g-bt02/003en'), 'G-BT02/003');
  assert.equal(stripLangSuffix('G-BT02/003'), 'G-BT02/003');
  assert.equal(queryCodeForLang('BT10/006EN', 'jp'), 'BT10/006');
  assert.equal(queryCodeForLang('BT10/006EN', 'en'), 'BT10/006EN');
  assert.equal(sameCardCode('BT10/006EN', 'BT10/006'), true);
  assert.equal(sameCardCode('G-RC01/034EN', 'G-RC01/034EN'), true);
  assert.equal(sameCardCode('BT10/006EN', 'BT10/007EN'), false);
});

test('โหมดแยกตามชุด (planSetPages): 1 ชุด = 1 รูป เรียงตามชุดที่ออก และแบ่งแถว เกรด 0 → เกรด 1 → … ไม่ล้นกรอบ', () => {
  const cards = [
    bare('G-BT02/003EN', { grade: 4, kind: 3, qty: 4 }),
    bare('G-BT02/046EN', { grade: 0, kind: 2, trigger: true, qty: 4 }),
    bare('BT10/006EN', { grade: 3, qty: 4 }),
    bare('BT10/079EN', { grade: 0, qty: 4 }),
    bare('BT10/088EN', { grade: 0, kind: 2, trigger: true, qty: 4 }),
    bare('BT10/034EN', { grade: 1, qty: 4 }),
    bare('BT10/016EN', { grade: 2, qty: 4 }),
    bare('TD09/001EN', { grade: 3, qty: 4 }),
  ];
  const plan = planSetPages({ cards });
  assert.deepEqual(plan.pages.map((p) => p.setCode), ['BT10', 'TD09', 'G-BT02']);
  assert.deepEqual(plan.pages.map((p) => p.badge), ['1/3', '2/3', '3/3']);

  const bt10 = plan.pages[0];
  assert.deepEqual(bt10.bands.map((b) => b.label), ['เกรด 0', 'เกรด 1', 'เกรด 2', 'เกรด 3']);
  // ในเกรด 0 ใบปกติมาก่อน Trigger
  assert.deepEqual(bt10.bands[0].cards.map((c) => c.code), ['BT10/079EN', 'BT10/088EN']);
  assert.equal(bt10.totalQty, 20);
  assert.equal(bt10.cardCount, 5);

  const gbt02 = plan.pages[2];
  assert.deepEqual(gbt02.bands.map((b) => b.label), ['เกรด 0', 'เกรด 4']);

  // ชุดใหญ่ 39 ใบ (เหมือน BT16) ต้องจัดลงได้ไม่ล้นทุก preset
  const bigBands = [
    { id: 'g0', label: 'เกรด 0', grade: 0, count: 10 },
    { id: 'g1', label: 'เกรด 1', grade: 1, count: 10 },
    { id: 'g2', label: 'เกรด 2', grade: 2, count: 10 },
    { id: 'g3', label: 'เกรด 3', grade: 3, count: 9 },
  ];
  for (const preset of PRESET_LIST) {
    const frame = contentFrame(preset, { note: true, showCode: false });
    const laid = computeSetLayout({
      bands: bigBands,
      areaW: frame.areaW,
      areaH: frame.areaH,
      fixedHeight: frame.fixedHeight,
      gap: frame.gap,
      labelH: frame.labelH,
      presetId: preset.id,
    });
    assert.ok(laid.bands.length === 4, preset.id);
    assert.ok(laid.gridW <= frame.areaW + 1, preset.id);
    if (frame.fixedHeight) assert.ok(laid.gridH <= frame.areaH + 1, `${preset.id}: ${laid.gridH} > ${frame.areaH}`);
  }
});

test('bulkPageBands: แบ่งหัวข้อแถวในแผ่นขายเหมา รองรับหลายชุดใน 1 รูปทั้งแบบ set, set-grade และ grade', () => {
  const cards = [
    bare('BT10/006EN', { grade: 3 }),
    bare('BT10/034EN', { grade: 1 }),
    bare('BT11/006EN', { grade: 3 }),
    bare('BT11/016EN', { grade: 2 }),
  ];
  assert.deepEqual(
    bulkPageBands(cards, 'set').map((b) => [b.label, b.count]),
    [['BT10', 2], ['BT11', 2]]
  );
  assert.deepEqual(
    bulkPageBands(cards, 'set-grade').map((b) => [b.label, b.count]),
    [['BT10 · เกรด 3', 1], ['BT10 · เกรด 1', 1], ['BT11 · เกรด 3', 1], ['BT11 · เกรด 2', 1]]
  );
  const byGrade = planBulkPages({ cards, perPage: 28, sort: 'grade', includeCover: false }).pages[0].cards;
  assert.deepEqual(
    bulkPageBands(byGrade, 'grade').map((b) => [b.label, b.count]),
    [['เกรด 3', 2], ['เกรด 2', 1], ['เกรด 1', 1]]
  );

  // กลุ่มสั้นหลายกลุ่มต้องจัดวางข้างกันใช้พื้นที่ด้านขวา (x > 0) และไม่ล้นกรอบ 1080×1080
  const packed = computeSetLayout({
    bands: [
      { id: '1', label: 'BT10 · เกรด 3', count: 4 },
      { id: '2', label: 'BT10 · เกรด 2', count: 5 },
      { id: '3', label: 'BT10 · เกรด 1', count: 5 },
      { id: '4', label: 'BT10 · เกรด 0', count: 5 },
      { id: '5', label: 'BT11 · เกรด 3', count: 3 },
      { id: '6', label: 'BT11 · เกรด 2', count: 2 },
    ],
    areaW: 1016,
    areaH: 930,
    fixedHeight: true,
    gap: 8,
    labelH: 0,
    presetId: 'square',
  });
  assert.ok(packed.bands.some((b) => b.x > 0), 'ต้องวางกลุ่มข้างกันใช้พื้นที่ด้านขวา');
  assert.ok(packed.gridW <= 1016 + 1);
  assert.ok(packed.gridH <= 930 + 1);
  assert.ok(packed.cardW >= 90, `การ์ดควรใหญ่ขึ้น (ได้ ${packed.cardW}px)`);
});

test('FC01 อยู่ Break Ride, FC02 อยู่ Legion และไม่ปนกับ G-FC', () => {
  const parsed = parseDeckText('4x FC01/003\nFC02/002EN x2\nG-FC01/003 x1\nG-FC02/002EN');
  assert.deepEqual(parsed.items, [
    { code: 'FC01/003', qty: 4 },
    { code: 'FC02/002EN', qty: 2 },
    { code: 'G-FC01/003', qty: 1 },
    { code: 'G-FC02/002EN', qty: 1 },
  ]);
  assert.equal(eraOf('FC01/003').id, 'break-ride');
  assert.equal(eraOf('FC02/002EN').id, 'legion');
  assert.equal(codeMatchRank('FC01/003', 'FC01/003'), 0);
  assert.equal(codeMatchRank('FC01/003EN', 'FC01/003'), 1);
  assert.equal(codeMatchRank('G-FC01/003', 'FC01/003'), -1);
  assert.equal(codeMatchRank('G-FC02/002EN', 'FC02/002EN'), -1);
  assert.equal(codeMatchRank('FC02/002EN', 'FC02/002EN'), 0);
  assert.equal(codeMatchRank('G-FC01/001', 'FC01'), -1);
  assert.equal(codeMatchRank('FC01/012', 'FC01'), 0);

  const arranged = arrangeDeck([
    bare('G-FC02/001EN'),
    bare('G-FC01/003'),
    bare('FC02/002EN'),
    bare('FC01/010'),
    bare('FC01/002'),
    bare('BT16/001EN'),
    bare('EB10/001'),
    bare('BT15/001EN'),
  ], 'set');
  assert.deepEqual(arranged.main.map((card) => card.code), [
    'BT15/001EN', 'EB10/001', 'FC01/002', 'FC01/010', 'BT16/001EN', 'FC02/002EN', 'G-FC01/003', 'G-FC02/001EN',
  ]);
});

test('ค้นรหัส FC01/003 ไม่หยิบ G-FC01 แม้หน้าแรกจะมีแต่ชุด G', async () => {
  const pages = [];
  const fetchImpl = async (url, opts) => {
    const body = JSON.parse(opts.body);
    pages.push(body.page);
    if (body.page === 1) {
      return jsonResponse(Array.from({ length: 20 }, (_, i) => ({
        card_number: `G-FC01/${String(i + 1).padStart(3, '0')}`,
        name: 'G reprint',
        card_kind: 1,
        img: 'gfc01/gfc01_003.jpg',
        g_param: { g0: '3' },
      })));
    }
    return jsonResponse([{
      card_number: 'FC01/003',
      name: 'Eradicator, Electric Shaper Dragon',
      card_kind: 1,
      img: 'fc01/fc01_003.png',
      g_param: { g0: '3' },
    }]);
  };
  const out = await handleSearch({ query: { q: 'FC01/003', lang: 'jp' } }, { fetchImpl });
  assert.equal(out.status, 200);
  assert.deepEqual(out.body.cards.map((card) => card.code), ['FC01/003']);
  assert.equal(out.body.cards[0].era, 'break-ride');
  assert.ok(pages.includes(2));

  const both = await handleSearch({
    query: { q: 'FC02/002EN', lang: 'en' },
  }, {
    fetchImpl: async () => jsonResponse([
      { card_number: 'G-FC02/002EN', name: 'Wrong', card_kind: 1, img: 'gfc02/x.jpg', g_param: { g0: '3' } },
      { card_number: 'FC02/002EN', name: 'Brawler, Shotgun Blow Dragon', card_kind: 1, img: 'fc02/FC02_002EN.jpg', g_param: { g0: '3' } },
    ]),
  });
  assert.deepEqual(both.body.cards.map((card) => [card.code, card.era]), [['FC02/002EN', 'legion']]);
});

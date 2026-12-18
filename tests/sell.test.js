const test = require('node:test');
const assert = require('node:assert/strict');
const { PRESETS, computeGrid, computeDeckLayout, contentFrame, isLeaderCard, sortCards } = require('../sell-shot.js');
const SellStore = require('../sell-store.js');

const PRESET_LIST = [PRESETS.portrait, PRESETS.square, PRESETS.landscape, PRESETS.auto];

function layoutFor(preset, leaderCount, mainCount, extra = {}) {
  const frame = contentFrame(preset, {
    note: extra.note !== false,
    showCode: !!extra.showCode,
    hasHeader: true,
  });
  const layout = computeDeckLayout({
    leaderCount,
    mainCount,
    areaW: frame.areaW,
    areaH: frame.areaH,
    fixedHeight: frame.fixedHeight,
    gap: frame.gap,
    labelH: frame.labelH,
    presetId: preset.id,
    showCode: !!extra.showCode,
  });
  return { frame, layout };
}

function assertFits(preset, leaderCount, mainCount, extra) {
  const { frame, layout } = layoutFor(preset, leaderCount, mainCount, extra);
  const tag = `${preset.id} L=${leaderCount} M=${mainCount}${extra && extra.showCode ? ' code' : ''}`;
  if (leaderCount <= 0) {
    assert.equal(layout.mode, 'full', tag);
    assert.equal(layout.leader, null, tag);
    assert.ok(layout.main.gridW <= frame.areaW + 1, tag);
    if (frame.fixedHeight && mainCount > 0) assert.ok(layout.main.gridH <= frame.areaH + 1, tag);
    return layout;
  }
  assert.ok(layout.mode === 'split' || layout.mode === 'leaders', tag);
  assert.equal(layout.leader.count, leaderCount, tag);
  assert.ok(layout.leader.cols >= 1 && layout.leader.cols * layout.leader.rows >= leaderCount, tag);
  assert.ok(layout.leader.cardW > 0 && layout.leader.cardH > 0, tag);
  const usedW = layout.leader.gridW + layout.gutter + (mainCount > 0 ? layout.main.gridW : 0);
  assert.ok(usedW <= frame.areaW + 1, `${tag}: usedW ${usedW} > ${frame.areaW}`);
  if (frame.fixedHeight) {
    assert.ok(layout.leader.gridH <= frame.areaH + 1, `${tag}: leaderH ${layout.leader.gridH} > ${frame.areaH}`);
    if (mainCount > 0) assert.ok(layout.main.gridH <= frame.areaH + 1, `${tag}: mainH ${layout.main.gridH} > ${frame.areaH}`);
  }
  if (mainCount > 0) {
    assert.equal(layout.mode, 'split', tag);
    assert.ok(layout.main.cols * layout.main.rows >= mainCount, tag);
    assert.ok(layout.gutter > 0, tag);
  }
  return layout;
}

test('ขนาดมาตรฐาน Facebook ครบทั้งแนวตั้ง สี่เหลี่ยม แนวนอน และขยายอัตโนมัติ', () => {
  assert.deepEqual([PRESETS.portrait.width, PRESETS.portrait.height], [1080, 1350]);
  assert.deepEqual([PRESETS.square.width, PRESETS.square.height], [1080, 1080]);
  assert.deepEqual([PRESETS.landscape.width, PRESETS.landscape.height], [1200, 630]);
  assert.deepEqual([PRESETS.auto.width, PRESETS.auto.height], [1200, 0]);
});

test('computeGrid แบบขนาดคงที่: การ์ดไม่ล้นกรอบทั้งกรณี 1 ใบ, 17 ใบ และ 60 ใบ', () => {
  for (const preset of [PRESETS.portrait, PRESETS.square, PRESETS.landscape]) {
    const areaW = preset.width - 64;
    const areaH = preset.height - 166;
    for (const count of [1, 4, 12, 17, 30, 60]) {
      const g = computeGrid({ count, areaW, areaH, fixedHeight: true, gap: 12, labelH: 20 });
      assert.ok(g.cardW > 0 && g.cardH > 0, `${preset.id} count=${count}`);
      assert.ok(g.cols * g.rows >= count, `${preset.id} count=${count}`);
      assert.ok(g.gridW <= areaW + 1, `${preset.id} count=${count}: gridW ${g.gridW} > ${areaW}`);
      assert.ok(g.gridH <= areaH + 1, `${preset.id} count=${count}: gridH ${g.gridH} > ${areaH}`);
    }
  }
});

test('computeGrid แบบขยายความสูงอัตโนมัติ: ความกว้างพอดีกรอบและขยายแถวตามจำนวนการ์ด', () => {
  const g1 = computeGrid({ count: 18, areaW: 1128, areaH: 0, fixedHeight: false });
  const g2 = computeGrid({ count: 60, areaW: 1128, areaH: 0, fixedHeight: false });
  assert.ok(g1.gridW <= 1128);
  assert.ok(g2.gridW <= 1128);
  assert.ok(g2.gridH > g1.gridH);
  assert.equal(computeGrid({ count: 0, areaW: 1000, areaH: 1000, fixedHeight: true }).rows, 0);
});

test('isLeaderCard รองรับ type, category และ isLeader', () => {
  assert.equal(isLeaderCard({ type: 'Leader' }), true);
  assert.equal(isLeaderCard({ type: ' leader ' }), true);
  assert.equal(isLeaderCard({ category: 'Leader' }), true);
  assert.equal(isLeaderCard({ type: 'Character', category: 'Leader' }), true);
  assert.equal(isLeaderCard({ isLeader: true, type: 'Character' }), true);
  assert.equal(isLeaderCard({ type: 'Character', isLeader: false }), false);
  assert.equal(isLeaderCard({ category: 'Character' }), false);
  assert.equal(isLeaderCard({}), false);
  assert.equal(isLeaderCard(null), false);
});

test('computeDeckLayout: 0 Leader เป็นกริดเต็มพื้นที่เท่ากับ computeGrid ทุก preset', () => {
  for (const preset of PRESET_LIST) {
    const { frame, layout } = layoutFor(preset, 0, 17);
    const grid = computeGrid({
      count: 17,
      areaW: frame.areaW,
      areaH: frame.areaH,
      fixedHeight: frame.fixedHeight,
      gap: frame.gap,
      labelH: frame.labelH,
    });
    assert.equal(layout.mode, 'full', preset.id);
    assert.equal(layout.leader, null, preset.id);
    assert.equal(layout.gutter, 0, preset.id);
    assert.equal(layout.main.cols, grid.cols, preset.id);
    assert.equal(layout.main.cardW, grid.cardW, preset.id);
    assert.equal(layout.main.gridW, grid.gridW, preset.id);
    assert.equal(layout.main.gridH, grid.gridH, preset.id);
    assertFits(preset, 0, 17);
  }
});

test('computeDeckLayout: 1 Leader อยู่โซนซ้ายและใหญ่กว่าการ์ดหลักทุก preset', () => {
  for (const preset of PRESET_LIST) {
    const layout = assertFits(preset, 1, 16);
    assert.equal(layout.leader.cols, 1, preset.id);
    assert.equal(layout.leader.rows, 1, preset.id);
    assert.ok(layout.leader.cardW > layout.main.cardW, `${preset.id}: leader ${layout.leader.cardW} <= main ${layout.main.cardW}`);
    assert.ok(layout.leader.spec.nameH > 0, preset.id);
    assertFits(preset, 1, 16, { showCode: true });
  }
});

test('computeDeckLayout: 2 Leader ย่อเล็กลงและยังไม่ล้นทุก preset', () => {
  for (const preset of PRESET_LIST) {
    const one = layoutFor(preset, 1, 16).layout;
    const two = assertFits(preset, 2, 16);
    assert.ok(two.leader.cardW < one.leader.cardW, `${preset.id}: 2=${two.leader.cardW} 1=${one.leader.cardW}`);
    if (preset.id === 'landscape') {
      assert.equal(two.leader.cols, 2, preset.id);
      assert.equal(two.leader.rows, 1, preset.id);
    } else {
      assert.equal(two.leader.cols, 1, preset.id);
      assert.equal(two.leader.rows, 2, preset.id);
    }
    assert.ok(two.leader.cardW > two.main.cardW * 0.9, `${preset.id}: leader ${two.leader.cardW} main ${two.main.cardW}`);
  }
});

test('computeDeckLayout: 4+ Leader จัดกริดย่อย ย่อต่อเนื่อง และไม่ล้นทุก preset', () => {
  for (const preset of PRESET_LIST) {
    const two = layoutFor(preset, 2, 16).layout;
    const four = assertFits(preset, 4, 16);
    const six = assertFits(preset, 6, 12);
    const eight = assertFits(preset, 8, 10);
    assert.ok(four.leader.cols >= 2, `${preset.id}: cols ${four.leader.cols}`);
    assert.equal(four.leader.cols, 2, preset.id);
    assert.ok(four.leader.cardW < two.leader.cardW, `${preset.id}: 4=${four.leader.cardW} 2=${two.leader.cardW}`);
    assert.ok(six.leader.cardW < four.leader.cardW, `${preset.id}: 6=${six.leader.cardW} 4=${four.leader.cardW}`);
    assert.ok(eight.leader.cardW <= six.leader.cardW, `${preset.id}: 8=${eight.leader.cardW} 6=${six.leader.cardW}`);
    assert.ok(four.leader.gridW + four.gutter < layoutFor(preset, 4, 16).frame.areaW, preset.id);
  }
});

test('computeDeckLayout: ไม่มี Leader กับมีแต่ Leader ไม่ทำให้กริดหลักล้น และธีมไม่กระทบขนาด', () => {
  for (const preset of PRESET_LIST) {
    const solo = assertFits(preset, 1, 0);
    assert.equal(solo.mode, 'leaders', preset.id);
    assert.equal(solo.gutter, 0, preset.id);
    assert.ok(solo.leader.gridW <= layoutFor(preset, 1, 0).frame.areaW, preset.id);
    const many = assertFits(preset, 4, 0);
    assert.equal(many.mode, 'leaders', preset.id);
    assert.ok(many.leader.cardW < solo.leader.cardW, preset.id);
  }
});

test('sortCards: เรียงตาม Cost (Leader ขึ้นก่อน → Cost น้อย→มาก / มาก→น้อย) และเรียงตามชุด OP', () => {
  const items = [
    { code: 'ST14-004', qty: 2 },
    { code: 'OP10-005', qty: 4 },
    { code: 'EB05-028', qty: 2 },
    { code: 'OP05-098', qty: 1 },
    { code: 'P-084', qty: 2 },
    { code: 'OP02-013', qty: 4 },
  ];
  const cards = {
    'OP05-098': { type: 'Leader', cost: null },
    'OP02-013': { type: 'Character', cost: 2 },
    'EB05-028': { type: 'Character', cost: 4 },
    'OP10-005': { type: 'Event', cost: 4 },
    'ST14-004': { type: 'Character', cost: 8 },
    // P-084 ยังไม่มีข้อมูล cost → อยู่ท้ายสุด
  };

  assert.deepEqual(
    sortCards(items, cards, 'cost').map((i) => i.code),
    ['OP05-098', 'OP02-013', 'EB05-028', 'OP10-005', 'ST14-004', 'P-084']
  );
  assert.deepEqual(
    sortCards(items, cards, 'cost-desc').map((i) => i.code),
    ['OP05-098', 'ST14-004', 'EB05-028', 'OP10-005', 'OP02-013', 'P-084']
  );
  assert.deepEqual(
    sortCards(items, cards, 'set').map((i) => i.code),
    ['OP02-013', 'OP05-098', 'OP10-005', 'EB05-028', 'ST14-004', 'P-084']
  );
  assert.deepEqual(
    sortCards(items, cards, 'input').map((i) => i.code),
    items.map((i) => i.code)
  );
});

test('SellStore: เพิ่มสินค้าใหม่โดยไม่ทับอันเก่า สลับไปมา และลบได้อย่างปลอดภัย', () => {
  const { state } = SellStore.normalizeState(null, null);
  assert.equal(state.sellListings.length, 1);

  const first = SellStore.activeListing(state);
  first.title = 'ขายเด็ค Enel';
  first.preset = 'square';
  first.theme = 'light';
  first.items.push({ code: 'OP05-098', qty: 1 }, { code: 'OP05-100', qty: 4 });

  const second = SellStore.addListing(state);
  assert.equal(state.sellListings.length, 2);
  assert.equal(state.currentSellId, second.id);
  assert.equal(second.title, '');
  assert.deepEqual(second.items, []);
  // สืบทอดค่าตั้งค่าการแสดงผลจากอันก่อนหน้า
  assert.equal(second.preset, 'square');
  assert.equal(second.theme, 'light');

  second.title = 'ขายแยกใบ P';
  second.items.push({ code: 'P-084', qty: 2 });

  // สลับกลับไปอันแรก ข้อมูลเดิมอยู่ครบไม่ถูกทับ
  state.currentSellId = first.id;
  assert.equal(SellStore.activeListing(state).title, 'ขายเด็ค Enel');
  assert.equal(SellStore.activeListing(state).items.length, 2);
  assert.equal(SellStore.listingLabel(first, 0), 'ขายเด็ค Enel (5 ใบ)');
  assert.equal(SellStore.listingLabel(second, 1), 'ขายแยกใบ P (2 ใบ)');

  // ลบอันแรก → สลับไปอันที่สอง
  SellStore.deleteListing(state, first.id);
  assert.equal(state.sellListings.length, 1);
  assert.equal(SellStore.activeListing(state).id, second.id);

  // ลบอันสุดท้าย → เหลืออันว่างใหม่ 1 อันเสมอ
  SellStore.deleteListing(state, second.id);
  assert.equal(state.sellListings.length, 1);
  assert.equal(SellStore.hasSellContent(state), false);
});

test('SellStore: ย้ายข้อมูลหน้าขายเก่า (sell.v1) เข้า sellListings โดยไม่กระทบเด็คหน้าซื้อ', () => {
  const buyState = {
    decks: [{ id: 'd1', name: 'Imu', items: [{ code: 'OP09-001', qty: 1 }], purchases: [], sellers: [] }],
    currentDeckId: 'd1',
    cards: { 'OP09-001': { name: 'Imu' } },
  };
  const legacy = {
    title: 'ขายชุดเดิม',
    price: '999',
    note: 'ส่งฟรี',
    items: [{ code: 'OP05-119', qty: 4 }],
    cards: { 'OP05-119': { name: 'Luffy' } },
  };
  const { state, migrated } = SellStore.normalizeState(buyState, legacy);
  assert.equal(migrated, true);
  assert.equal(state.decks[0].name, 'Imu');
  assert.equal(state.sellListings.length, 1);
  assert.equal(state.sellListings[0].title, 'ขายชุดเดิม');
  assert.equal(state.sellListings[0].price, '999');
  assert.equal(state.cards['OP09-001'].name, 'Imu');
  assert.equal(state.cards['OP05-119'].name, 'Luffy');
  assert.equal(SellStore.hasSellContent(state), true);
});

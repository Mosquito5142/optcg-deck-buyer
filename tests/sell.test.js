const test = require('node:test');
const assert = require('node:assert/strict');
const { PRESETS, computeGrid, sortCards } = require('../sell-shot.js');
const SellStore = require('../sell-store.js');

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

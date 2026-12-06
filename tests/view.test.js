const test = require('node:test');
const assert = require('node:assert/strict');
const {
  summarizeView,
  findBoxContainer,
  promoteSellerToShared,
  cleanupSharedForDeck,
  pickTargetDeck,
} = require('../view.js');
const { planBuy } = require('../plan.js');

function sampleState() {
  return {
    decks: [
      {
        id: 'enel',
        name: 'Enel',
        items: [{ code: 'OP05-098', qty: 1 }, { code: 'OP05-100', qty: 4 }],
        sellers: [{ id: 's-enel', name: 'ร้านพี่บอย', shipping: 50 }],
        purchases: [{ id: 'p1', sellerId: 's-enel', code: 'OP05-100', qty: 2, price: 30 }],
      },
      {
        id: 'luffy',
        name: 'ลูฟี่คุก',
        items: [{ code: 'OP05-100', qty: 2 }, { code: 'EB05-028', qty: 2 }],
        sellers: [],
        purchases: [],
      },
    ],
    currentDeckId: 'enel',
    cards: {},
  };
}

test('ดูรวมหลายเด็ค: รวมการ์ดสดจากเด็คจริง และแก้เด็คหลักแล้วมุมมองรวมอัปเดตทันที', () => {
  const state = sampleState();
  const combined = summarizeView(state, ['enel', 'luffy']);
  assert.equal(combined.isCombined, true);
  // Enel เหลือ OP05-098 (1) + OP05-100 (2) = 3; ลูฟี่คุก เหลือ OP05-100 (2) + EB05-028 (2) = 4 → รวม 7
  assert.equal(combined.missingCount, 7);
  assert.equal(combined.cardCost, 60);
  assert.equal(combined.shippingCost, 50);

  // แก้เด็คหลัก Enel โดยตรง (ซื้อ OP05-098 เพิ่ม) → มุมมองรวมเห็นทันที
  state.decks[0].purchases.push({ id: 'p2', sellerId: 's-enel', code: 'OP05-098', qty: 1, price: 20 });
  const after = summarizeView(state, ['enel', 'luffy']);
  assert.equal(after.missingCount, 6);
  assert.equal(after.cardCost, 80);
});

test('ลากการ์ดอีกเด็คใส่กล่องเดิม → ย้ายเป็นกล่องร่วม (ค่าส่งรอบเดียว) และกลับไปดูแยกเด็คยังเห็นการ์ดของแต่ละเด็คครบ', () => {
  const state = sampleState();
  // ย้ายร้านพี่บอย (เดิมอยู่ Enel) ขึ้นเป็นกล่องร่วม แล้วเพิ่มการ์ดของลูฟี่คุกเข้าไป
  promoteSellerToShared(state, 'enel', 's-enel', ['luffy']);
  state.shared.purchases.push({
    id: 'p-luffy',
    sellerId: 's-enel',
    code: 'EB05-028',
    qty: 2,
    price: 25,
    pricing: 'each',
    deckId: 'luffy',
  });

  // ในมุมมองรวม: ร้านพี่บอยมี 1 กล่อง ค่าส่ง 50 รอบเดียว ค่าการ์ด 2*30 + 2*25 = 110
  const combined = summarizeView(state, ['enel', 'luffy']);
  assert.equal(combined.sellers.length, 1);
  assert.equal(combined.sellers[0].scope, 'shared');
  assert.equal(combined.cardCost, 110);
  assert.equal(combined.shippingCost, 50);
  assert.equal(combined.total, 160);

  // กลับไปดูแยกเด็ค Enel: เห็น OP05-100 ที่ซื้อแล้ว 2 ใบ + รู้ว่ากล่องนี้ซื้อรวมกับลูฟี่คุก
  const enelOnly = summarizeView(state, ['enel']);
  assert.equal(enelOnly.isCombined, false);
  assert.equal(enelOnly.remaining.find((r) => r.code === 'OP05-100').left, 2);
  assert.equal(enelOnly.sellers.length, 1);
  assert.deepEqual(enelOnly.sellers[0].otherDeckNames, ['ลูฟี่คุก']);
  assert.equal(enelOnly.sellers[0].otherPieces, 2);
  assert.equal(enelOnly.sellers[0].cardCost, 60);

  // กลับไปดูแยกเด็คลูฟี่คุก: เห็น EB05-028 ครบแล้ว (left = 0) จากร้านพี่บอย + รู้ว่าซื้อรวมกับ Enel
  const luffyOnly = summarizeView(state, ['luffy']);
  assert.equal(luffyOnly.remaining.find((r) => r.code === 'EB05-028').left, 0);
  assert.equal(luffyOnly.sellers.length, 1);
  assert.deepEqual(luffyOnly.sellers[0].otherDeckNames, ['Enel']);
  assert.equal(luffyOnly.sellers[0].cardCost, 50);

  // findBoxContainer เจอกล่องร่วมใน state.shared
  const found = findBoxContainer(state, 's-enel');
  assert.equal(found.scope, 'shared');
  assert.equal(found.seller.name, 'ร้านพี่บอย');
});

test('ซื้อเกินในเด็คหนึ่งไม่ไปลบจำนวนที่ยังขาดของอีกเด็ค และ pickTargetDeck เลือกเด็คที่ยังขาดก่อน', () => {
  const state = sampleState();
  // ซื้อ OP05-100 ใน Enel เกินไป 5 ใบ (ต้องการ 4)
  state.decks[0].purchases[0].qty = 5;
  const combined = summarizeView(state, ['enel', 'luffy']);
  const row = combined.remaining.find((r) => r.code === 'OP05-100');
  assert.equal(row.left, 2); // ลูฟี่คุกยังขาด 2 ใบ ไม่โดน Enel ที่ซื้อเกินมาหัก
  assert.equal(row.over, 1);
  assert.equal(pickTargetDeck(combined, 'OP05-100'), 'luffy');
});

test('เทียบราคาในมุมมองรวม: เลือกคนขายที่มีของทั้ง 2 เด็คเพื่อประหยัดค่าส่ง', () => {
  const state = {
    decks: [
      {
        id: 'enel',
        name: 'Enel',
        items: [{ code: 'OP05-098', qty: 1 }],
        sellers: [{ id: 's-a', name: 'ร้าน A (มีแต่ Enel)', shipping: 50 }],
        purchases: [{ id: 'p1', sellerId: 's-a', code: 'OP05-098', qty: 1, price: 30 }],
        offers: { 's-a': true },
      },
      {
        id: 'luffy',
        name: 'ลูฟี่คุก',
        items: [{ code: 'EB05-028', qty: 1 }],
        sellers: [{ id: 's-b', name: 'ร้าน B (มีแต่ลูฟี่)', shipping: 50 }],
        purchases: [{ id: 'p2', sellerId: 's-b', code: 'EB05-028', qty: 1, price: 30 }],
        offers: { 's-b': true },
      },
    ],
    shared: {
      sellers: [{ id: 's-both', name: 'ร้านรวม (มีทั้งคู่)', shipping: 50, deckIds: ['enel', 'luffy'] }],
      purchases: [
        { id: 'p3', sellerId: 's-both', code: 'OP05-098', qty: 1, price: 35, deckId: 'enel' },
        { id: 'p4', sellerId: 's-both', code: 'EB05-028', qty: 1, price: 35, deckId: 'luffy' },
      ],
      offers: { 's-both': true },
    },
    currentDeckId: 'enel',
    cards: {},
  };

  const s = summarizeView(state, ['enel', 'luffy']);
  const needs = s.remaining.filter((r) => r.left > 0).map((r) => ({ code: r.code, left: r.left }));
  const offers = s.sellers.filter((b) => b.offer).map((b) => ({ id: b.id, shipping: b.shipping, lines: b.lines }));
  const plan = planBuy({ needs, sellers: offers });
  // แยกซื้อ A+B = (30+50)+(30+50) = 160; ซื้อร้านรวม = 35+35+50 = 120 → ต้องเลือกร้านรวม
  assert.equal(plan.total, 120);
  assert.deepEqual(plan.sellers.map((x) => x.id), ['s-both']);
});

test('ลบเด็คแล้ว cleanupSharedForDeck ล้างรายการของเด็คนั้นออกจากกล่องร่วมโดยไม่กระทบอีกเด็ค', () => {
  const state = sampleState();
  promoteSellerToShared(state, 'enel', 's-enel', ['luffy']);
  state.shared.purchases.push({ id: 'p-l', sellerId: 's-enel', code: 'EB05-028', qty: 1, price: 20, deckId: 'luffy' });

  cleanupSharedForDeck(state, 'enel');
  assert.equal(state.shared.purchases.length, 1);
  assert.equal(state.shared.purchases[0].deckId, 'luffy');
  assert.deepEqual(state.shared.sellers[0].deckIds, ['luffy']);

  cleanupSharedForDeck(state, 'luffy');
  assert.equal(state.shared.sellers.length, 0);
  assert.equal(state.shared.purchases.length, 0);
});

test('คนขายจากเด็คเก่าที่มี seller.id ซ้ำกันข้ามเด็ค: findBoxContainer แยกตาม ownerDeckId ได้ถูกต้อง ไม่ปนกัน', () => {
  const state = {
    decks: [
      {
        id: 'luffy',
        name: 'ฟี่คุก',
        items: [{ code: 'A', qty: 1 }],
        sellers: [{ id: 'dup', name: 'Pob (ฟี่คุก)', shipping: 30 }],
        purchases: [{ id: 'p1', sellerId: 'dup', code: 'A', qty: 1, price: 10 }],
      },
      {
        id: 'enal',
        name: 'enal',
        items: [{ code: 'B', qty: 1 }],
        sellers: [{ id: 'dup', name: 'Pob (enal)', shipping: 40 }],
        purchases: [{ id: 'p2', sellerId: 'dup', code: 'B', qty: 1, price: 20 }],
      },
    ],
    cards: {},
  };

  const inEnal = findBoxContainer(state, 'dup', 'enal');
  assert.equal(inEnal.scope, 'deck');
  assert.equal(inEnal.deck.id, 'enal');
  assert.equal(inEnal.seller.name, 'Pob (enal)');

  // แก้ชื่อใน enal ต้องไม่กระทบฟี่คุก
  inEnal.seller.name = 'ป๊อป enal ใหม่';
  assert.equal(findBoxContainer(state, 'dup', 'luffy').seller.name, 'Pob (ฟี่คุก)');
});

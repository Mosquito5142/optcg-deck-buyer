const test = require('node:test');
const assert = require('node:assert/strict');
const { mergeDecks, missingItems } = require('../merge.js');
const { isValid } = require('../sellers.js');
const { deckSummary } = require('../buy.js');

function seqUid() {
  let n = 0;
  return () => `id${++n}`;
}

test('โหมดเฉพาะใบที่ยังขาด: หักใบที่ซื้อแล้ว (ไม่หักข้อเสนอ) และบวกใบซ้ำพร้อมติดป้ายเด็คเดิม', () => {
  const enel = {
    id: 'd1',
    name: 'Enel',
    items: [{ code: 'OP05-098', qty: 1 }, { code: 'OP05-100', qty: 4 }, { code: 'EB01-056', qty: 4 }],
    sellers: [{ id: 's1', name: 'ร้าน A', shipping: 40 }, { id: 's2', name: 'ร้าน B', shipping: 50 }],
    purchases: [
      { id: 'p1', sellerId: 's1', code: 'OP05-098', qty: 1, price: 20 }, // ซื้อแล้ว ครบ
      { id: 'p2', sellerId: 's1', code: 'OP05-100', qty: 2, price: 30 }, // ซื้อแล้ว 2 เหลือ 2
      { id: 'p3', sellerId: 's2', code: 'EB01-056', qty: 4, price: 50 }, // ยังเป็นข้อเสนอ ไม่หัก
    ],
    offers: { s2: true },
  };
  const luffy = {
    id: 'd2',
    name: 'ลูฟี่คุก',
    items: [{ code: 'OP05-100', qty: 2 }, { code: 'EB05-028', qty: 2 }],
    sellers: [],
    purchases: [],
  };

  const merged = mergeDecks([enel, luffy], { mode: 'missing', uid: seqUid() });
  assert.equal(merged.name, 'Enel + ลูฟี่คุก');
  assert.deepEqual(merged.items, [
    { code: 'OP05-100', qty: 4 }, // 2 (Enel เหลือ) + 2 (ลูฟี่คุก)
    { code: 'EB01-056', qty: 4 },
    { code: 'EB05-028', qty: 2 },
  ]);
  assert.deepEqual(merged.sources, {
    'OP05-100': ['Enel', 'ลูฟี่คุก'],
    'EB01-056': ['Enel'],
    'EB05-028': ['ลูฟี่คุก'],
  });
  assert.deepEqual(merged.sellers, []);
  assert.deepEqual(merged.purchases, []);
  assert.equal(isValid({ decks: [enel, luffy, merged], currentDeckId: merged.id, cards: {} }), true);
});

test('โหมดทั้งหมด: รวมคนขายชื่อเดียวกันที่ไม่ใช่ราคารวมเป็นกล่องเดียว คิดค่าส่งรอบเดียว และคงยอดเดิม', () => {
  const enel = {
    id: 'd1',
    name: 'Enel',
    items: [{ code: 'OP05-100', qty: 4 }],
    sellers: [
      { id: 's1', name: 'ร้านพี่เอ', shipping: 40 },
      { id: 's2', name: 'ร้านเหมา', shipping: 50 },
    ],
    purchases: [
      { id: 'p1', sellerId: 's1', code: 'OP05-100', qty: 2, price: 25 },
      { id: 'p2', sellerId: 's2', code: 'OP05-100', qty: 2, price: 0, pricing: 'lot' },
    ],
    sellerTotals: { s2: 100 },
  };
  const luffy = {
    id: 'd2',
    name: 'ลูฟี่คุก',
    items: [{ code: 'EB05-028', qty: 2 }],
    sellers: [
      { id: 's3', name: 'ร้านพี่เอ', shipping: 50 }, // ชื่อเดียวกับ Enel (แยกใบทั้งคู่) → รวมกล่องเดียว ค่าส่ง 50
      { id: 's4', name: 'ร้านเหมา', shipping: 50 },   // ชื่อเดียวแต่เป็นราคารวมทั้งคู่ → แยกกล่องเพื่อไม่ให้ยอดเพี้ยน
    ],
    purchases: [
      { id: 'p3', sellerId: 's3', code: 'EB05-028', qty: 2, price: 30 },
      { id: 'p4', sellerId: 's4', code: 'EB05-028', qty: 1, price: 0, pricing: 'lot' },
    ],
    sellerTotals: { s4: 80 },
    offers: { s4: true },
  };

  const merged = mergeDecks([enel, luffy], { name: 'รวม 2 เด็ค', mode: 'all', uid: seqUid() });
  assert.equal(merged.name, 'รวม 2 เด็ค');
  assert.equal(merged.sellers.length, 3);
  assert.equal(merged.sellers[0].name, 'ร้านพี่เอ');
  assert.equal(merged.sellers[0].shipping, 50);
  assert.equal(merged.sellers[1].name, 'ร้านเหมา');
  assert.equal(merged.sellers[2].name, 'ร้านเหมา (ลูฟี่คุก)');
  assert.equal(merged.offers[merged.sellers[2].id], true);
  assert.equal(merged.sellerTotals[merged.sellers[1].id], 100);
  assert.equal(merged.sellerTotals[merged.sellers[2].id], 80);

  const sellersWithMeta = merged.sellers.map((s) => ({
    ...s,
    ...(typeof (merged.sellerTotals || {})[s.id] === 'number' ? { total: merged.sellerTotals[s.id] } : {}),
    offer: !!(merged.offers || {})[s.id],
  }));
  const sum = deckSummary(merged, sellersWithMeta);
  // ร้านพี่เอ: 2*25 + 2*30 = 110 + ค่าส่ง 50 = 160; ร้านเหมา (Enel): 100 + 50 = 150; ร้านเหมา (ลูฟี่คุก): ข้อเสนอไม่นับ
  assert.equal(sum.cardCost, 210);
  assert.equal(sum.shippingCost, 100);
  assert.equal(sum.total, 310);
  assert.equal(sum.missingCount, 0);
});

test('ส่งเด็คไม่ถึง 2 เด็ค คืน null และรวมเด็คที่เคยรวมแล้วยังรักษาป้ายเด็คเดิม', () => {
  assert.equal(mergeDecks([]), null);
  assert.equal(mergeDecks([{ id: '1', name: 'A', items: [], purchases: [], sellers: [] }]), null);

  const already = {
    id: 'm1',
    name: 'Enel + ลูฟี่คุก',
    items: [{ code: 'OP05-100', qty: 2 }],
    purchases: [],
    sellers: [],
    sources: { 'OP05-100': ['Enel', 'ลูฟี่คุก'] },
  };
  const third = {
    id: 'd3',
    name: 'Buggy',
    items: [{ code: 'OP05-100', qty: 1 }],
    purchases: [],
    sellers: [],
  };
  const merged = mergeDecks([already, third], { mode: 'missing', uid: seqUid() });
  assert.deepEqual(merged.sources['OP05-100'], ['Enel', 'ลูฟี่คุก', 'Buggy']);
  assert.deepEqual(missingItems(third), [{ code: 'OP05-100', qty: 1 }]);
});

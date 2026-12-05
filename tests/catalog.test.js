const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeCatalog, searchCatalog, suggestCards } = require('../catalog.js');

const RAW = [
  { card_set_id: 'OP05-098', card_image_id: 'OP05-098', card_name: 'Enel', card_type: 'Leader', card_color: 'Yellow', card_cost: null, sub_types: 'Sky Island', card_image: 'https://x/OP05-098.jpg' },
  { card_set_id: 'OP05-098', card_image_id: 'OP05-098_p1', card_name: 'Enel (Alt)', card_type: 'Leader', card_color: 'Yellow', card_cost: null, sub_types: 'Sky Island', card_image: 'https://x/OP05-098_p1.jpg' },
  { card_set_id: 'OP05-100', card_image_id: 'OP05-100', card_name: 'Enel', card_type: 'Character', card_color: 'Yellow', card_cost: '7', sub_types: 'Sky Island', card_image: 'https://x/OP05-100.jpg' },
  { card_set_id: 'OP05-102', card_image_id: 'OP05-102', card_name: 'Gedatsu', card_type: 'Character', card_color: 'Yellow', card_cost: '5', sub_types: 'Sky Island', card_image: 'https://x/OP05-102.jpg' },
  { card_set_id: 'OP05-119', card_image_id: 'OP05-119', card_name: 'Monkey.D.Luffy', card_type: 'Character', card_color: 'Purple', card_cost: '10', sub_types: 'Straw Hat Crew', card_image: 'https://x/OP05-119.jpg' },
  { card_set_id: 'EB05-028', card_image_id: 'EB05-028', card_name: 'Boa Hancock', card_type: 'Character', card_color: 'Blue', card_cost: '4', sub_types: 'Kuja Pirates / Impel Down', card_image: 'https://x/EB05-028.jpg' },
  { card_set_id: 'OP02-072', card_image_id: 'OP02-072', card_name: 'Zephyr', card_type: 'Leader', card_color: 'Black', card_cost: null, sub_types: 'FILM / Navy', card_image: 'https://x/OP02-072.jpg' },
];

test('normalizeCatalog ยุบรหัสซ้ำโดยเลือกใบหลัก (card_image_id === card_set_id)', () => {
  const cat = normalizeCatalog(RAW);
  assert.equal(cat.length, 6);
  const enel = cat.find((c) => c.code === 'OP05-098');
  assert.equal(enel.name, 'Enel');
  assert.deepEqual(enel.colors, ['Yellow']);
  assert.deepEqual(enel.subTypes, ['Sky Island']);
});

test('searchCatalog ค้นหาได้ทั้งชื่อ รหัส เผ่า สี และประเภท', () => {
  const cat = normalizeCatalog(RAW);
  assert.deepEqual(searchCatalog(cat, { query: 'impel down' }).map((c) => c.code), ['EB05-028']);
  assert.deepEqual(searchCatalog(cat, { query: 'enel', type: 'Character' }).map((c) => c.code), ['OP05-100']);
  assert.deepEqual(searchCatalog(cat, { color: 'Yellow', type: 'Leader' }).map((c) => c.code), ['OP05-098']);
});

test('suggestCards แนะนำการ์ดสีและเผ่าเดียวกับ Leader และไม่แนะนำสีอื่นหรือ Leader ซ้ำ', () => {
  const cat = normalizeCatalog(RAW);
  const sug = suggestCards(cat, [{ code: 'OP05-098', qty: 1 }]);
  assert.deepEqual(sug.colors, ['Yellow']);
  assert.deepEqual(sug.archetypes, ['Sky Island']);
  // ต้องแนะนำเฉพาะการ์ดสี Yellow ที่ไม่ใช่ Leader (OP05-100, OP05-102) ไม่แนะนำ Purple/Blue/Black
  assert.deepEqual(sug.cards.map((c) => c.code).sort(), ['OP05-100', 'OP05-102']);
  assert.equal(sug.cards[0].reason, 'Sky Island');

  // ถ้าใส่ OP05-100 ครบ 4 ใบแล้ว ต้องไม่แนะนำซ้ำ
  const sug2 = suggestCards(cat, [{ code: 'OP05-098', qty: 1 }, { code: 'OP05-100', qty: 4 }]);
  assert.deepEqual(sug2.cards.map((c) => c.code), ['OP05-102']);
});

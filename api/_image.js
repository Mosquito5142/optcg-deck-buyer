// ดึงรูปการ์ดฝั่งเซิร์ฟเวอร์ แล้วส่งให้หน้าเว็บจากโดเมนเดียวกัน
// เหตุผล: แหล่งรูปไม่ส่ง header CORS เบราว์เซอร์จึงไม่ยอมให้วาดรูปของเขาลงในภาพที่ส่งออก (canvas)
// OPTCG รับแค่รหัสการ์ด / Vanguard รับแค่พาธไฟล์ใต้โฟลเดอร์รูปของ Bushiroad จึงใช้เป็นตัวดึงเว็บอื่นไม่ได้
'use strict';

const SOURCE = 'https://optcgapi.com/media/static/Card_Images';
const CODE = /^[A-Z0-9]{1,6}-[A-Z0-9]{1,6}$/;
const MAX_BYTES = 5 * 1024 * 1024;
const VG_HOSTS = {
  en: 'https://en.cf-vanguard.com',
  jp: 'https://cf-vanguard.com',
};
// หนึ่งโฟลเดอร์ + ชื่อไฟล์เท่านั้น เช่น bt10/BT10_001EN.jpg หรือ G-TD01/gtd01_002.png
const VG_FILE = /^[A-Za-z0-9][A-Za-z0-9_-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*\.(?:png|jpe?g|webp)$/;

function vgImageTarget(query) {
  const lang = String((query && query.vg) || 'en').toLowerCase();
  if (lang !== 'en' && lang !== 'jp') return { error: 400 };
  const file = String((query && query.file) || '').trim();
  if (!file || file.length > 180 || file.includes('..') || file.includes('\\') || file.includes('//') || !VG_FILE.test(file)) {
    return { error: 400 };
  }
  const host = VG_HOSTS[lang];
  return { host, url: `${host}/wordpress/wp-content/images/cardlist/${file}` };
}

async function fetchAllowed(fetchImpl, url, host) {
  const res = await fetchImpl(url, { redirect: 'manual' });
  if (!res) return null;
  if (res.status >= 300 && res.status < 400) {
    const loc = res.headers && res.headers.get && res.headers.get('location');
    let next = '';
    try { next = new URL(loc || '', url).href; } catch (_) { return null; }
    const prefix = `${host}/wordpress/wp-content/images/cardlist/`;
    if (!next.startsWith(prefix)) return null;
    return fetchImpl(next, { redirect: 'manual' });
  }
  return res;
}

async function imageResult(res) {
  const type = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
  if (!res.ok || !type.startsWith('image/')) {
    return { status: 404, headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=86400' }, body: null };
  }
  const body = Buffer.from(await res.arrayBuffer());
  if (body.length > MAX_BYTES) return { status: 502, headers: {}, body: null };
  return {
    status: 200,
    headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=604800, s-maxage=2592000' },
    body,
  };
}

// รูป Vanguard: ประกอบ URL จากโฮสต์ที่อนุญาตเองเท่านั้น
async function handleVgImage(query, fetchImpl) {
  const target = vgImageTarget(query);
  if (target.error) return { status: target.error, headers: {}, body: null };
  let res;
  try {
    res = await fetchAllowed(fetchImpl, target.url, target.host);
  } catch (_) {
    return { status: 502, headers: {}, body: null };
  }
  if (!res) return { status: 502, headers: {}, body: null };
  return imageResult(res);
}

// req: { query: { code } } หรือ { query: { vg, file } } → { status, headers, body (Buffer|null) }
async function handleImage(req, { fetchImpl = fetch } = {}) {
  const query = (req && req.query) || {};
  if (query.file != null || (query.vg != null && query.code == null)) return handleVgImage(query, fetchImpl);
  const code = String(query.code || '').trim().toUpperCase();
  if (!CODE.test(code)) return { status: 400, headers: {}, body: null };
  let res;
  try {
    res = await fetchImpl(`${SOURCE}/${code}.jpg`);
  } catch (_) {
    return { status: 502, headers: {}, body: null };
  }
  return imageResult(res);
}

module.exports = { handleImage, vgImageTarget };

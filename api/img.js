// Vercel serverless function: GET /api/img?code=OP01-016 รูป OPTCG
// หรือ GET /api/img?vg=en&file=bt10/BT10_001EN.jpg รูป Vanguard (allowlist โดเมน Bushiroad)
'use strict';

const { handleImage } = require('./_image.js');

module.exports = async (req, res) => {
  const query = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  const out = await handleImage({ query });
  for (const [k, v] of Object.entries(out.headers)) res.setHeader(k, v);
  if (out.body) res.status(out.status).send(out.body);
  else res.status(out.status).end();
};

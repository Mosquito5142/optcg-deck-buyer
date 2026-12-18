// Vercel serverless: GET /api/vg-cards?q=Eradicator&era=break-ride&clan=Narukami&grade=3&lang=en
'use strict';

const { handleSearch } = require('./_vg.js');

module.exports = async (req, res) => {
  const query = req.query || Object.fromEntries(new URL(req.url || '/', 'http://x').searchParams);
  const out = await handleSearch({ query, method: req.method });
  res.status(out.status).json(out.body);
};

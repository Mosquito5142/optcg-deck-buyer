// Vercel serverless: GET /api/vg-decklog?code=1HF6L&lang=en เปิดเด็คจากรหัส Deck Log
'use strict';

const { handleDeck } = require('./_vg.js');

module.exports = async (req, res) => {
  const query = req.query || Object.fromEntries(new URL(req.url || '/', 'http://x').searchParams);
  const out = await handleDeck({ query, method: req.method });
  res.status(out.status).json(out.body);
};

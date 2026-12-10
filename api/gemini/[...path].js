'use strict';
/* Transparent passthrough to generativelanguage.googleapis.com with the server key injected.
   A page built around a Gemini key only has to swap its host to https://<app>.vercel.app/api/gemini
   and can keep every path it already uses (v1beta/models, :generateContent, :streamGenerateContent).
   Any key= query the page sends is replaced with the server key. */

const core = require('../chat.js');

const ALLOWED_ORIGINS = [
  'https://maytark9-web.github.io',
  'http://localhost:8080',
  'http://127.0.0.1:8080'
];

function cors(req, res) {
  const origin = req.headers.origin || '';
  if (ALLOWED_ORIGINS.indexOf(origin) >= 0) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function readRaw(req) {
  return new Promise(function (resolve, reject) {
    if (req.body) {
      if (typeof req.body === 'string') return resolve(req.body);
      if (Buffer.isBuffer(req.body)) return resolve(req.body);
      try { return resolve(JSON.stringify(req.body)); } catch (e) { return resolve(''); }
    }
    const chunks = [];
    req.on('data', function (c) { chunks.push(c); if (chunks.length > 4000) { reject(new Error('body too large')); req.destroy(); } });
    req.on('end', function () { resolve(Buffer.concat(chunks)); });
    req.on('error', reject);
  });
}

module.exports = async function handler(req, res) {
  cors(req, res);
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }

  const key = process.env.GEMINI_API_KEY || '';
  if (!key.trim()) {
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: { message: 'مفيش مفتاح Gemini على السيرفر', status: 'UNAVAILABLE' } }));
  }

  const rawUrl = req.url || '';
  const q = rawUrl.indexOf('?');
  let path = q >= 0 ? rawUrl.slice(0, q) : rawUrl;
  const query = new URLSearchParams(q >= 0 ? rawUrl.slice(q + 1) : '');
  path = path.replace(/^\/api\/gemini/, '');
  if (path.charAt(0) !== '/') path = '/' + path;
  query.delete('key');
  query.set('key', key.trim());

  const target = 'https://generativelanguage.googleapis.com' + path + '?' + query.toString();

  let upstream;
  try {
    const init = { method: req.method, headers: { 'Content-Type': req.headers['content-type'] || 'application/json' } };
    if (req.method !== 'GET' && req.method !== 'HEAD') init.body = await readRaw(req);
    upstream = await fetch(target, init);
  } catch (e) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: { message: String((e && e.message) || e), status: 'UPSTREAM' } }));
  }

  res.statusCode = upstream.status;
  const ct = upstream.headers.get('content-type') || 'application/json; charset=utf-8';
  res.setHeader('Content-Type', ct);
  if (/event-stream/.test(ct)) {
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
  }

  if (!upstream.body) return res.end();
  const reader = upstream.body.getReader();
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    res.write(Buffer.from(chunk.value));
  }
  return res.end();
};

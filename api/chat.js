'use strict';
/* Model proxy for the AI studio pages.
   Holds provider keys server-side (env vars). The page never sees a key.
   POST /api/chat
     { provider?: 'gemini'|'groq'|'openrouter', model, system, user,
       maxTokens?, temp?, stream?: bool }
     -> { text } (json)  or  SSE: data: {"text":"..."} ... data: {"done":true}
   POST /api/chat  { image: true, prompt, model? }
     -> { image: 'data:image/...;base64,...' }
   GET /api/chat  -> { ok, providers: {gemini:true, groq:false, ...} }
*/

const ALLOWED_ORIGINS = [
  'https://maytark9-web.github.io',
  'http://localhost:8080',
  'http://127.0.0.1:8080'
];

const ENV = {
  gemini: 'GEMINI_API_KEY',
  groq: 'GROQ_API_KEY',
  openrouter: 'OPENROUTER_API_KEY'
};

function cors(req, res) {
  const origin = req.headers.origin || '';
  if (ALLOWED_ORIGINS.indexOf(origin) >= 0) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function keyFor(provider) {
  const envName = ENV[provider];
  return envName ? (process.env[envName] || '').trim() : '';
}

function available() {
  const out = {};
  Object.keys(ENV).forEach(function (p) { out[p] = !!keyFor(p); });
  return out;
}

const HITS = new Map();
const WINDOW_MS = 60 * 1000;
const MAX_PER_WINDOW = 30;

function rateLimited(req) {
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket && req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const cur = HITS.get(ip);
  if (!cur || now - cur.start > WINDOW_MS) { HITS.set(ip, { start: now, n: 1 }); return false; }
  cur.n += 1;
  return cur.n > MAX_PER_WINDOW;
}

function sseWrite(res, obj) {
  res.write('data: ' + JSON.stringify(obj) + '\n\n');
}

function readBody(req) {
  return new Promise(function (resolve, reject) {
    if (req.body && typeof req.body === 'object') return resolve(req.body);
    let raw = '';
    req.on('data', function (c) { raw += c; if (raw.length > 2e6) { reject(new Error('body too large')); req.destroy(); } });
    req.on('end', function () {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch (e) { reject(new Error('bad json')); }
    });
    req.on('error', reject);
  });
}

/* --- SSE reader over a fetch response body, yields parsed json per event --- */
async function eachEvent(r, onData) {
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    buf += dec.decode(chunk.value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line || line.charAt(0) === ':') continue;
      if (line.indexOf('event:') === 0) continue;
      const data = line.indexOf('data:') === 0 ? line.slice(5).trim() : line;
      if (!data || data === '[DONE]') continue;
      try { onData(JSON.parse(data)); } catch (e) { /* ignore keep-alive junk */ }
    }
  }
}

/* ------------------------------ Gemini ------------------------------ */
function geminiBody(body) {
  return JSON.stringify({
    systemInstruction: { parts: [{ text: body.system || '' }] },
    contents: [{ role: 'user', parts: [{ text: body.user || '' }] }],
    generationConfig: {
      temperature: body.temp == null ? 0.8 : body.temp,
      maxOutputTokens: body.maxTokens || 900
    }
  });
}

async function geminiCall(body) {
  const key = keyFor('gemini');
  const model = body.model || 'gemini-2.5-flash';
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(key);
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: geminiBody(body) });
  const j = await r.json().catch(function () { return {}; });
  if (!r.ok) throw upstreamError(j, r);
  const parts = ((j.candidates || [])[0] || {}).content ? j.candidates[0].content.parts || [] : [];
  const text = parts.map(function (p) { return p.text || ''; }).join('').trim();
  if (!text) throw new Error('رد فاضي من Gemini');
  return text;
}

async function geminiStream(body, res) {
  const key = keyFor('gemini');
  const model = body.model || 'gemini-2.5-flash';
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(model) + ':streamGenerateContent?alt=sse&key=' + encodeURIComponent(key);
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: geminiBody(body) });
  if (!r.ok) { const j = await r.json().catch(function () { return {}; }); throw upstreamError(j, r); }
  let full = '';
  await eachEvent(r, function (obj) {
    const parts = (((obj.candidates || [])[0] || {}).content || {}).parts || [];
    parts.forEach(function (p) {
      if (p && p.text) { full += p.text; sseWrite(res, { text: p.text }); }
    });
  });
  if (!full.trim()) throw new Error('رد فاضي من Gemini');
  return full;
}

async function geminiImage(body) {
  const key = keyFor('gemini');
  const models = body.model ? [body.model] : [
    'gemini-2.5-flash-image',
    'gemini-2.5-flash-image-preview',
    'gemini-2.0-flash-preview-image-generation'
  ];
  let last = null;
  for (const model of models) {
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
      encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(key);
    const r = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: body.prompt || body.user || '' }] }],
        generationConfig: { responseModalities: ['TEXT', 'IMAGE'] }
      })
    });
    const j = await r.json().catch(function () { return {}; });
    if (!r.ok) { last = upstreamError(j, r); continue; }
    const parts = (((j.candidates || [])[0] || {}).content || {}).parts || [];
    const p = parts.find(function (x) { return x.inlineData && x.inlineData.data; });
    if (p) return 'data:' + (p.inlineData.mimeType || 'image/png') + ';base64,' + p.inlineData.data;
    const txt = parts.map(function (x) { return x.text || ''; }).join(' ').trim();
    last = new Error(txt ? 'الموديل رد بنص مش صورة: ' + txt.slice(0, 120) : 'رد من غير صورة');
  }
  throw last || new Error('مفيش صورة');
}

/* --------------------------- OpenAI-style --------------------------- */
function oaBase(provider) {
  if (provider === 'groq') return 'https://api.groq.com/openai/v1/chat/completions';
  return 'https://openrouter.ai/api/v1/chat/completions';
}

function oaBody(body) {
  return JSON.stringify({
    model: body.model,
    temperature: body.temp == null ? 0.8 : body.temp,
    max_tokens: body.maxTokens || 900,
    messages: [
      { role: 'system', content: body.system || '' },
      { role: 'user', content: body.user || '' }
    ]
  });
}

function oaHeaders(provider) {
  const h = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + keyFor(provider) };
  if (provider === 'openrouter') { h['X-Title'] = 'AI studio'; }
  return h;
}

async function oaCall(provider, body) {
  const r = await fetch(oaBase(provider), { method: 'POST', headers: oaHeaders(provider), body: oaBody(body) });
  const j = await r.json().catch(function () { return {}; });
  if (!r.ok) throw upstreamError(j, r);
  const text = (((j.choices || [])[0] || {}).message || {}).content || '';
  if (!String(text).trim()) throw new Error('رد فاضي');
  return String(text).trim();
}

async function oaStream(provider, body, res) {
  const payload = JSON.parse(oaBody(body));
  payload.stream = true;
  const r = await fetch(oaBase(provider), { method: 'POST', headers: oaHeaders(provider), body: JSON.stringify(payload) });
  if (!r.ok) { const j = await r.json().catch(function () { return {}; }); throw upstreamError(j, r); }
  let full = '';
  await eachEvent(r, function (obj) {
    const d = (((obj.choices || [])[0] || {}).delta || {}).content;
    if (d) { full += d; sseWrite(res, { text: d }); }
  });
  if (!full.trim()) throw new Error('رد فاضي');
  return full;
}

function upstreamError(j, r) {
  const e = j && j.error;
  const m = (e && e.message) || (typeof e === 'string' ? e : null) || (j && j.message) || ('HTTP ' + r.status);
  const err = new Error(m);
  err.status = r.status;
  return err;
}

module.exports = async function handler(req, res) {
  cors(req, res);
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  if (req.method === 'GET') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.statusCode = 200;
    return res.end(JSON.stringify({ ok: true, providers: available() }));
  }
  if (req.method !== 'POST') { res.statusCode = 405; return res.end(JSON.stringify({ error: 'method not allowed' })); }

  let body;
  try { body = await readBody(req); } catch (e) { res.statusCode = 400; return res.end(JSON.stringify({ error: e.message })); }

  if (rateLimited(req)) { res.statusCode = 429; return res.end(JSON.stringify({ error: 'طلبات كتير في وقت قصير، استنى شوية' })); }

  if (body.maxTokens && body.maxTokens > 4000) body.maxTokens = 4000;

  const provider = body.provider || 'gemini';
  if (!ENV[provider]) { res.statusCode = 400; return res.end(JSON.stringify({ error: 'مزوّد غير مدعوم: ' + provider })); }
  if (!keyFor(provider)) {
    res.statusCode = 503;
    return res.end(JSON.stringify({ error: 'مفيش مفتاح ' + provider + ' على السيرفر' }));
  }

  try {
    if (body.image) {
      const image = await geminiImage(body);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify({ image: image }));
    }

    if (body.stream) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      const text = provider === 'gemini' ? await geminiStream(body, res) : await oaStream(provider, body, res);
      sseWrite(res, { done: true, text: text });
      return res.end();
    }

    const text = provider === 'gemini' ? await geminiCall(body) : await oaCall(provider, body);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ text: text }));
  } catch (e) {
    const status = e && e.status ? (e.status >= 400 && e.status < 600 ? e.status : 502) : 502;
    if (res.headersSent) { try { sseWrite(res, { error: String((e && e.message) || e) }); } catch (x) {} return res.end(); }
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: String((e && e.message) || e) }));
  }
};

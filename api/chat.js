'use strict';
/* Model proxy for the AI studio pages.
   Holds one provider key per provider server-side (env vars). The page never sees a key.

   POST /api/chat
     { provider: 'gemini'|'hf'|'groq'|'openrouter'|'anthropic'|'openai'|'xai',
       model, system, user, maxTokens?, temp?, stream?: bool }
     -> { text }  (json)   or   SSE: data: {"text":"..."} ... data: {"done":true,"text":"..."}
   POST /api/chat  { image: true, prompt, model? }  -> { image: 'data:image/...;base64,...' }
   GET  /api/chat  -> { ok, providers: { gemini: true, groq: false, ... } }

   /api/gemini/* is a transparent passthrough to generativelanguage.googleapis.com with
   the server key injected, so a Gemini-shaped page only has to change its host.
*/

const ALLOWED_ORIGINS = [
  'https://maytark9-web.github.io',
  'http://localhost:8080',
  'http://127.0.0.1:8080'
];

const ENV = {
  gemini: 'GEMINI_API_KEY',
  hf: 'HF_TOKEN',
  groq: 'GROQ_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  openai: 'OPENAI_API_KEY',
  xai: 'XAI_API_KEY'
};

const DEFAULT_MODEL = {
  gemini: 'gemini-3.5-flash-lite',
  hf: 'Qwen/Qwen2.5-72B-Instruct',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'openrouter/auto',
  anthropic: 'claude-3-5-haiku-latest',
  openai: 'gpt-4o-mini',
  xai: 'grok-4'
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
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    (req.socket && req.socket.remoteAddress) || 'unknown';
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
      try { onData(JSON.parse(data)); } catch (e) { /* keep-alive junk */ }
    }
  }
}

function upstreamError(j, r) {
  const e = j && j.error;
  const m = (e && e.message) || (typeof e === 'string' ? e : null) || (j && j.message) || ('HTTP ' + r.status);
  const err = new Error(m);
  err.status = r.status;
  return err;
}

/* ------------------------------ Gemini ------------------------------ */
function geminiBody(body, model, withThinking) {
  const gen = {
    temperature: body.temp == null ? 0.8 : body.temp,
    maxOutputTokens: body.maxTokens || 900
  };
  // Some gemini 3.x models spend the whole output budget on thinking, which
  // starves the small budgets these pages use. Ask for no thinking where the
  // model accepts it; models that reject the field are retried without it.
  if (withThinking && /^gemini-3/.test(model || '')) gen.thinkingConfig = { thinkingBudget: 0 };
  return JSON.stringify({
    systemInstruction: { parts: [{ text: body.system || '' }] },
    contents: [{ role: 'user', parts: [{ text: body.user || '' }] }],
    generationConfig: gen
  });
}

function rejectsThinking(status, message) {
  return status === 400 && /invalid argument|thinking/i.test(String(message || ''));
}

function geminiUrl(model, kind) {
  return 'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(model) + ':' + kind + '?key=' + encodeURIComponent(keyFor('gemini'));
}

async function geminiCall(body) {
  const model = body.model || DEFAULT_MODEL.gemini;
  const url = geminiUrl(model, 'generateContent');
  const send = function (withThinking) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: geminiBody(body, model, withThinking) });
  };
  let r = await send(true);
  let j = await r.json().catch(function () { return {}; });
  if (!r.ok && rejectsThinking(r.status, (j.error && j.error.message) || j.message)) {
    r = await send(false);
    j = await r.json().catch(function () { return {}; });
  }
  if (!r.ok) throw upstreamError(j, r);
  const parts = ((j.candidates || [])[0] || {}).content ? j.candidates[0].content.parts || [] : [];
  const text = parts.map(function (p) { return p.text || ''; }).join('').trim();
  if (!text) throw new Error('رد فاضي من Gemini');
  return text;
}

async function geminiStream(body, res) {
  const model = body.model || DEFAULT_MODEL.gemini;
  const url = geminiUrl(model, 'streamGenerateContent') + '&alt=sse';
  const send = function (withThinking) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: geminiBody(body, model, withThinking) });
  };
  let r = await send(true);
  if (!r.ok) {
    let j = await r.json().catch(function () { return {}; });
    if (rejectsThinking(r.status, (j.error && j.error.message) || j.message)) {
      r = await send(false);
      if (!r.ok) j = await r.json().catch(function () { return {}; });
    }
    if (!r.ok) throw upstreamError(j, r);
  }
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
  const models = body.model ? [body.model] : ['gemini-3.1-flash-image', 'gemini-3-pro-image', 'gemini-2.5-flash-image'];
  let last = null;
  for (const model of models) {
    const url = geminiUrl(model, 'generateContent');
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

/* --------------------------- OpenAI-compatible --------------------------- */
const OA_BASE = {
  hf: 'https://router.huggingface.co/v1/chat/completions',
  groq: 'https://api.groq.com/openai/v1/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  openai: 'https://api.openai.com/v1/chat/completions',
  xai: 'https://api.x.ai/v1/chat/completions'
};

function oaHeaders(provider) {
  const h = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + keyFor(provider) };
  if (provider === 'openrouter') h['X-Title'] = 'AI studio';
  return h;
}

function oaBody(body, provider, stream) {
  const out = {
    model: body.model || DEFAULT_MODEL[provider],
    temperature: body.temp == null ? 0.8 : body.temp,
    max_tokens: body.maxTokens || 900,
    messages: [
      { role: 'system', content: body.system || '' },
      { role: 'user', content: body.user || '' }
    ]
  };
  if (stream) out.stream = true;
  return JSON.stringify(out);
}

async function oaCall(provider, body) {
  const r = await fetch(OA_BASE[provider], { method: 'POST', headers: oaHeaders(provider), body: oaBody(body, provider, false) });
  const j = await r.json().catch(function () { return {}; });
  if (!r.ok) throw upstreamError(j, r);
  const text = (((j.choices || [])[0] || {}).message || {}).content || '';
  if (!String(text).trim()) throw new Error('رد فاضي');
  return String(text).trim();
}

async function oaStream(provider, body, res) {
  const r = await fetch(OA_BASE[provider], { method: 'POST', headers: oaHeaders(provider), body: oaBody(body, provider, true) });
  if (!r.ok) { const j = await r.json().catch(function () { return {}; }); throw upstreamError(j, r); }
  let full = '';
  await eachEvent(r, function (obj) {
    const d = (((obj.choices || [])[0] || {}).delta || {}).content;
    if (d) { full += d; sseWrite(res, { text: d }); }
  });
  if (!full.trim()) throw new Error('رد فاضي');
  return full;
}

/* ------------------------------ Anthropic ------------------------------ */
function anthropicHeaders() {
  return {
    'Content-Type': 'application/json',
    'x-api-key': keyFor('anthropic'),
    'anthropic-version': '2023-06-01'
  };
}

function anthropicBody(body, stream) {
  const out = {
    model: body.model || DEFAULT_MODEL.anthropic,
    max_tokens: body.maxTokens || 900,
    temperature: body.temp == null ? 0.8 : body.temp,
    system: body.system || '',
    messages: [{ role: 'user', content: body.user || '' }]
  };
  if (stream) out.stream = true;
  return JSON.stringify(out);
}

async function anthropicCall(body) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', headers: anthropicHeaders(), body: anthropicBody(body, false)
  });
  const j = await r.json().catch(function () { return {}; });
  if (!r.ok) throw upstreamError(j, r);
  const text = ((j.content) || []).filter(function (c) { return c.type === 'text'; }).map(function (c) { return c.text; }).join('').trim();
  if (!text) throw new Error('رد فاضي');
  return text;
}

async function anthropicStream(body, res) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', headers: anthropicHeaders(), body: anthropicBody(body, true)
  });
  if (!r.ok) { const j = await r.json().catch(function () { return {}; }); throw upstreamError(j, r); }
  let full = '';
  await eachEvent(r, function (obj) {
    if (obj.type === 'content_block_delta' && obj.delta && obj.delta.text) {
      full += obj.delta.text;
      sseWrite(res, { text: obj.delta.text });
    }
  });
  if (!full.trim()) throw new Error('رد فاضي');
  return full;
}

/* ------------------------------- handler ------------------------------- */
async function handleChat(req, res) {
  let body;
  try { body = await readBody(req); } catch (e) { res.statusCode = 400; return res.end(JSON.stringify({ error: e.message })); }

  if (body.maxTokens && body.maxTokens > 8000) body.maxTokens = 8000;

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
      let text;
      if (provider === 'gemini') text = await geminiStream(body, res);
      else if (provider === 'anthropic') text = await anthropicStream(body, res);
      else text = await oaStream(provider, body, res);
      sseWrite(res, { done: true, text: text });
      return res.end();
    }

    let text;
    if (provider === 'gemini') text = await geminiCall(body);
    else if (provider === 'anthropic') text = await anthropicCall(body);
    else text = await oaCall(provider, body);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ text: text }));
  } catch (e) {
    const status = e && e.status && e.status >= 400 && e.status < 600 ? e.status : 502;
    if (res.headersSent) { try { sseWrite(res, { error: String((e && e.message) || e) }); } catch (x) {} return res.end(); }
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: String((e && e.message) || e) }));
  }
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
  if (rateLimited(req)) { res.statusCode = 429; return res.end(JSON.stringify({ error: 'طلبات كتير في وقت قصير، استنى شوية' })); }
  return handleChat(req, res);
};

module.exports.handleChat = handleChat;
module.exports.cors = cors;
module.exports.keyFor = keyFor;
module.exports.rateLimited = rateLimited;

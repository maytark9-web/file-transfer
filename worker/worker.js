/**
 * Upload backend for https://maytark9-web.github.io/file-transfer/
 *
 * The GitHub token lives here as a Worker secret, so it never ships in the page.
 * Storage stays the same as before: each 8 MB part is a git blob on a branch
 * f-, plus manifest.json, so the download page keeps reading from
 * raw.githubusercontent.com.
 *
 * Routes
 * GET /health -> { ok, repo }
 * POST /api/blob?id&i&sha -> body = raw bytes (or JSON {content: base64}); returns { ok, sha }
 * POST /api/check -> { shas: [] } -> { ok, have: [bool] }
 * POST /api/finish -> { id, name, size, sha256, part_size, parts, shas: [] } -> { ok, link }
 * GET /api/list -> { ok, files: [{ id, manifest }] }
 * GET /api/manifest?id -> { ok, manifest }
 * DELETE /api/file?id -> { ok, deleted }
 * POST /api/verify -> { ok } (بيتأكد من كود الرفع بس)
 *
 * كل مسار بيكتب (blob / finish / file DELETE) محتاج كود الرفع في هيدر
 * X-Upload-Code، والكود نفسه secret اسمه UPLOAD_CODE — مابيجيش في الصفحة
 * ولا في المستودع. وفيه كمان حد طلبات لكل IP في الذاكرة.
 */

const GH_API = 'https://api.github.com';
const MAX_PART = 12 * 1024 * 1024;
const MAX_TOTAL = 2 * 1024 * 1024 * 1024;
const MAX_PARTS = 400;

// ---- كود الرفع ----
const CODE_HEADER = 'x-upload-code';
const normCode = s => String(s || '').replace(/[^0-9a-zA-Z]+/g, '').toLowerCase();

function sameCode(a, b) {
 const x = normCode(a), y = normCode(b);
 if (!x || !y || x.length !== y.length) return false;
 let d = 0;
 for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
 return d === 0;
}

function requireCode(req, env) {
 const want = String(env.UPLOAD_CODE || '');
 if (!normCode(want)) {
 throw fail('CODE_NOT_SET', 'كود الرفع مش متظبط على السيرفر، والرفع مقفول لحد ما يتظبط', '', 503);
 }
 const given = req.headers.get(CODE_HEADER) || '';
 if (!normCode(given)) {
 throw fail('CODE_REQUIRED', 'اكتب كود الرفع الأول — بيتطلب مرة واحدة بس وبيتحفظ في المتصفح', '', 401);
 }
 if (!sameCode(given, want)) throw fail('CODE_BAD', 'كود الرفع غلط', '', 401);
}

// ---- حد الطلبات لكل IP ----
// عدّاد في الذاكرة لكل نسخة من الوركر (بست-إيفورت، مش مخزّن على طول).
// الكود هو القفل الأساسي؛ ده بس بيمنع الطرق على الباب بمحاولات كتير.
const RL_WINDOW = 10 * 60 * 1000;
const RL_MAX = 500;       // كل الطلبات من نفس الـ IP في 10 دقايق (ملف 2 جيجا = 256 جزء)
const RL_BAD_MAX = 12;    // كود غلط كام مرة في 10 دقايق
const RL_ACTIVE_MAX = 12; // طلبات شغالة في نفس اللحظة من نفس الـ IP
const RL = new Map();

function rlEntry(ip) {
 const now = Date.now();
 let e = RL.get(ip);
 if (!e || now - e.start > RL_WINDOW) {
 e = { start: now, hits: 0, bad: 0, active: 0 };
 RL.set(ip, e);
 }
 if (RL.size > 4000) {
 for (const [k, v] of RL) { if (!v.active && now - v.start > RL_WINDOW) RL.delete(k); }
 }
 return e;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

function fail(code, error, detail, status) {
 const e = new Error(error);
 e.code = code;
 e.detail = detail || '';
 e.status = status || 400;
 return e;
}

function corsHeaders(origin, env) {
 const allowed = String(env.ALLOWED || '').split(',').map(s => s.trim()).filter(Boolean);
 const ok = !origin || allowed.includes(origin);
 const h = new Headers();
 h.set('Access-Control-Allow-Origin', ok ? (origin || '*') : 'https://blocked.invalid');
 h.set('Vary', 'Origin');
 h.set('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
 h.set('Access-Control-Allow-Headers', 'Content-Type,X-Upload-Code');
 h.set('Access-Control-Max-Age', '86400');
 return h;
}

function jsonRes(obj, status, cors) {
 const h = new Headers(cors);
 h.set('Content-Type', 'application/json; charset=utf-8');
 h.set('Cache-Control', 'no-store');
 return new Response(JSON.stringify(obj), { status, headers: h });
}

function b64Of(u8) {
 if (typeof Buffer !== 'undefined') {
 return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString('base64');
 }
 let out = '';
 const CH = 8184; // multiple of 3 so each piece is valid base64 on its own
 for (let i = 0; i < u8.length; i += CH) {
 out += btoa(String.fromCharCode.apply(null, u8.subarray(i, Math.min(u8.length, i + CH))));
 }
 return out;
}

async function gh(env, path, opts = {}) {
 const url = path.startsWith('http') ? path : GH_API + path;
 const headers = Object.assign({
 Authorization: 'Bearer ' + env.GH_TOKEN,
 Accept: 'application/vnd.github+json',
 'X-GitHub-Api-Version': '2022-11-28',
 'User-Agent': 'maytark-file-transfer',
 }, opts.headers || {});
 let last = null;
 for (let attempt = 1; attempt <= 3; attempt++) {
 let r;
 try {
 r = await fetch(url, { method: opts.method || 'GET', headers, body: opts.body });
 } catch (e) {
 last = fail('NETWORK', 'الوركر مش قادر يوصل GitHub', String((e && e.message) || e), 502);
 if (attempt < 3) { await sleep(400 * attempt); continue; }
 throw last;
 }
 if (r.ok) return r;
 let text = '';
 try { text = (await r.text()).slice(0, 300); } catch (e) {}
 const retryAfter = Number(r.headers.get('retry-after') || 0);
 const rateLimited = r.status === 429 || (r.status === 403 && /rate limit/i.test(text));
 let err;
 if (r.status === 401) {
 err = fail('GH_401', 'GitHub رفض التوكن (401 Bad credentials) — التوكن اللي في الوركر بايظ أو اتشال', text, 502);
 } else if (rateLimited) {
 err = fail('GH_RATE', 'GitHub rate limit' + (retryAfter ? ' — استنى ' + retryAfter + ' ثانية' : ''), text, 429);
 } else if (r.status === 404) {
 err = fail('GH_404', 'GitHub: مش موجود (404)', text, 404);
 } else if (r.status === 422) {
 err = fail('GH_422', 'GitHub رفض الطلب (422)', text, 422);
 } else if (r.status >= 500) {
 err = fail('GH_5XX', 'GitHub نفسه واقع أو بيرجع ' + r.status, text, 502);
 } else {
 err = fail('GH_' + r.status, 'GitHub رجّع ' + r.status, text, 502);
 }
 if ((r.status >= 500 || rateLimited) && attempt < 3) {
 last = err;
 await sleep(retryAfter ? Math.min(retryAfter * 1000, 5000) : 500 * attempt);
 continue;
 }
 throw err;
 }
 throw last;
}

async function ghJson(env, path, opts = {}) {
 const r = await gh(env, path, opts);
 return r.json();
}

async function uploadBytes(env, u8) {
 const body = JSON.stringify({ content: b64Of(u8), encoding: 'base64' });
 const j = await ghJson(env, `/repos/${env.REPO}/git/blobs`, {
 method: 'POST', body, headers: { 'Content-Type': 'application/json' },
 });
 if (!j || !j.sha) throw fail('BAD_BLOB', 'GitHub مقدرش يخزّن الجزء', '', 502);
 return j.sha;
}

async function readManifest(env, id) {
 const url = `https://raw.githubusercontent.com/${env.REPO}/f-${id}/manifest.json?t=${Date.now()}`;
 try {
 const r = await fetch(url, { cache: 'no-store' });
 if (!r.ok) return null;
 return await r.json();
 } catch (e) {
 return null;
 }
}

function checkId(id) {
 const s = String(id || '');
 if (!/^[A-Za-z0-9][A-Za-z0-9_-]{2,48}$/.test(s)) throw fail('BAD_ID', 'معرّف الرفع غلط', '', 400);
 return s;
}

async function route(req, url, env) {
 const p = url.pathname.replace(/\/+$/, '') || '/';

 if (p === '/health' || p === '/') {
 return { status: 200, body: { ok: true, service: 'file-transfer upload', repo: env.REPO } };
 }

 if (p === '/api/blob' && req.method === 'POST') {
 requireCode(req, env);
 const id = checkId(url.searchParams.get('id'));
 const i = Number(url.searchParams.get('i'));
 if (!(i >= 1 && i <= MAX_PARTS)) throw fail('BAD_INDEX', 'رقم الجزء غلط', '', 400);
 const ct = (req.headers.get('content-type') || '').toLowerCase();
 let bytes;
 if (ct.includes('application/json')) {
 const j = await req.json();
 const s = String((j && j.content) || '');
 if (!s) throw fail('BAD_BODY', 'الجزء فاضي', '', 400);
 bytes = Uint8Array.from(atob(s), c => c.charCodeAt(0));
 } else {
 const buf = await req.arrayBuffer();
 if (!buf.byteLength) throw fail('BAD_BODY', 'الجزء فاضي', '', 400);
 bytes = new Uint8Array(buf);
 }
 if (bytes.length > MAX_PART) {
 throw fail('PART_TOO_BIG', 'الجزء أكبر من الحد (' + Math.round(bytes.length / 1048576) + ' ميجا)', '', 413);
 }
 const sha = await uploadBytes(env, bytes);
 return { status: 200, body: { ok: true, id, i, sha, bytes: bytes.length } };
 }

 if (p === '/api/verify') {
 requireCode(req, env);
 return { status: 200, body: { ok: true, code: 'ok' } };
 }

 if (p === '/api/check' && req.method === 'POST') {
 requireCode(req, env);
 const j = await req.json();
 const shas = Array.isArray(j && j.shas) ? j.shas.slice(0, MAX_PARTS) : [];
 const have = [];
 for (let k = 0; k < shas.length; k += 8) {
 const batch = shas.slice(k, k + 8);
 const res = await Promise.all(batch.map(async s => {
 if (!/^[0-9a-f]{40}$/.test(String(s))) return false;
 try { await gh(env, `/repos/${env.REPO}/git/blobs/${s}`, { method: 'HEAD' }); return true; }
 catch (e) { return false; }
 }));
 have.push(...res);
 }
 return { status: 200, body: { ok: true, have } };
 }

 if (p === '/api/finish' && req.method === 'POST') {
 requireCode(req, env);
 const b = await req.json();
 const id = checkId(b && b.id);
 const parts = Number(b.parts), partSize = Number(b.part_size), size = Number(b.size);
 const name = String((b && b.name) || 'file').slice(0, 200);
 const sha256 = String((b && b.sha256) || '');
 if (!(parts >= 1 && parts <= MAX_PARTS)) throw fail('BAD_PARTS', 'عدد الأجزاء غلط', '', 400);
 if (!(size > 0 && size <= MAX_TOTAL)) throw fail('TOO_BIG', 'حجم الملف أكبر من الحد (2 جيجا)', '', 413);
 if (!(partSize > 0 && partSize <= MAX_PART)) throw fail('BAD_PART_SIZE', 'حجم الجزء غلط', '', 400);
 if (Math.ceil(size / partSize) !== parts) throw fail('BAD_PARTS', 'عدد الأجزاء مش مطابق للحجم', '', 400);
 if (!Array.isArray(b.shas) || b.shas.length !== parts) throw fail('BAD_SHAS', 'قائمة الأجزاء ناقصة', '', 400);
 if (!b.shas.every(s => /^[0-9a-f]{40}$/.test(String(s)))) throw fail('BAD_SHAS', 'فيه جزء مش متسجل صح', '', 400);

 // Already finished for this exact content?
 try {
 const r = await gh(env, `/repos/${env.REPO}/git/ref/heads/f-${id}`);
 if (r.ok) {
 const m = await readManifest(env, id);
 return { status: 200, body: { ok: true, existed: true, id, link: `${env.SITE}?f=${id}`, manifest: m } };
 }
 } catch (e) {
 if (e.code !== 'GH_404') throw e;
 }

 const missing = [];
 for (let k = 0; k < parts; k += 8) {
 const batch = b.shas.slice(k, k + 8);
 const res = await Promise.all(batch.map(async s => {
 try { await gh(env, `/repos/${env.REPO}/git/blobs/${s}`, { method: 'HEAD' }); return true; }
 catch (e) { return false; }
 }));
 res.forEach((ok, n) => { if (!ok) missing.push(k + n + 1); });
 }
 if (missing.length) {
 throw fail('MISSING_PARTS', 'أجزاء مش موجودة على GitHub: ' + missing.slice(0, 12).join(', '), '', 409);
 }

 const manifest = {
 version: 3,
 id,
 name: String(name).replace(/[^\w.\-]+/g, '_').replace(/^\.+/, '') || 'file',
 original_name: name,
 size,
 sha256,
 parts,
 part_size_hint: partSize,
 created: new Date().toISOString(),
 };
 const manifestSha = await uploadBytes(env, new TextEncoder().encode(JSON.stringify(manifest)));
 const tree = [{ path: 'manifest.json', mode: '100644', type: 'blob', sha: manifestSha }];
 for (let i = 0; i < parts; i++) {
 tree.push({ path: `parts/part${String(i + 1).padStart(5, '0')}`, mode: '100644', type: 'blob', sha: b.shas[i] });
 }
 const tr = await ghJson(env, `/repos/${env.REPO}/git/trees`, {
 method: 'POST', body: JSON.stringify({ tree }), headers: { 'Content-Type': 'application/json' },
 });
 const co = await ghJson(env, `/repos/${env.REPO}/git/commits`, {
 method: 'POST',
 body: JSON.stringify({ message: 'upload ' + id + ' — ' + name, tree: tr.sha, parents: [] }),
 headers: { 'Content-Type': 'application/json' },
 });
 await gh(env, `/repos/${env.REPO}/git/refs`, {
 method: 'POST',
 body: JSON.stringify({ ref: 'refs/heads/f-' + id, sha: co.sha }),
 headers: { 'Content-Type': 'application/json' },
 });
 return { status: 200, body: { ok: true, id, branch: 'f-' + id, link: `${env.SITE}?f=${id}`, manifest } };
 }

 if (p === '/api/list' && req.method === 'GET') {
 const branches = await ghJson(env, `/repos/${env.REPO}/branches?per_page=100`);
 const ids = (branches || []).map(b => b && b.name).filter(n => typeof n === 'string' && n.startsWith('f-')).map(n => n.slice(2));
 const files = [];
 for (let k = 0; k < ids.length; k += 10) {
 const batch = ids.slice(k, k + 10);
 const res = await Promise.all(batch.map(async id => {
 const m = await readManifest(env, id);
 return m && m.size ? { id, manifest: m } : null;
 }));
 res.forEach(x => { if (x) files.push(x); });
 }
 return { status: 200, body: { ok: true, files } };
 }

 if (p === '/api/manifest' && req.method === 'GET') {
 const id = checkId(url.searchParams.get('id'));
 const m = await readManifest(env, id);
 if (!m) throw fail('NOT_FOUND', 'الملف ده مش موجود', '', 404);
 return { status: 200, body: { ok: true, manifest: m } };
 }

 if (p === '/api/file' && req.method === 'DELETE') {
 requireCode(req, env);
 const id = checkId(url.searchParams.get('id'));
 try {
 await gh(env, `/repos/${env.REPO}/git/refs/heads/f-${id}`, { method: 'DELETE' });
 } catch (e) {
 if (e.code !== 'GH_404') throw e;
 }
 return { status: 200, body: { ok: true, deleted: id } };
 }

 throw fail('NO_ROUTE', 'مفيش مسار بالاسم ده', p, 404);
}

export default {
 async fetch(req, env) {
 const url = new URL(req.url);
 const origin = req.headers.get('Origin') || '';
 const cors = corsHeaders(origin, env);
 if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

 const p = url.pathname.replace(/\/+$/, '') || '/';
 let entry = null;
 if (p.startsWith('/api/')) {
 const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || 'unknown';
 entry = rlEntry(ip);
 if (entry.bad >= RL_BAD_MAX) {
 return jsonRes({
 ok: false, code: 'CODE_BLOCKED',
 error: 'كود الرفع غلط كتير — استنى 10 دقايق وجرب تاني', detail: '',
 }, 429, cors);
 }
 entry.hits++;
 if (entry.hits > RL_MAX) {
 return jsonRes({
 ok: false, code: 'RATE_LIMITED',
 error: 'طلبات كتير بسرعة من الجهاز ده — استنى شوية وجرب تاني', detail: '',
 }, 429, cors);
 }
 if (entry.active >= RL_ACTIVE_MAX) {
 return jsonRes({
 ok: false, code: 'TOO_BUSY',
 error: 'فيه طلبات كتير شغالة في نفس اللحظة — استنى ثانية وجرب تاني', detail: '',
 }, 429, cors);
 }
 entry.active++;
 }

 try {
 const out = await route(req, url, env);
 return jsonRes(out.body, out.status, cors);
 } catch (e) {
 if (entry && e && e.code === 'CODE_BAD') entry.bad++;
 return jsonRes({
 ok: false,
 code: e.code || 'ERROR',
 error: e.message || 'خطأ غير معروف',
 detail: e.detail || '',
 }, e.status || 500, cors);
 } finally {
 if (entry) entry.active--;
 }
 },
};


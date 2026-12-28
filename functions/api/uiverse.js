/* Kino × Uiverse — مخزن مكوّنات UI مجانية (MIT) من uiverse.io.
   GET  /api/uiverse?q=&cat=&limit=   -> الفهرس للبحث
   GET  /api/uiverse/<id>             -> المكوّن كامل (HTML + CSS)
   POST /api/uiverse                  -> استيراد دفعة (من uiverse.io بس)  */

const ALLOWED_ORIGINS = ['https://kino-maytark.pages.dev', 'https://uiverse.io', 'https://www.uiverse.io'];
const CATS = ['buttons', 'loaders', 'cards', 'inputs', 'switches', 'checkboxes', 'radio-buttons', 'tooltips', 'forms', 'patterns'];

function cors(origin) {
  const ok = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'access-control-allow-origin': ok,
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'Content-Type',
    'access-control-max-age': '86400',
    vary: 'Origin'
  };
}
const json = (obj, status, origin) => new Response(JSON.stringify(obj), {
  status: status || 200,
  headers: Object.assign({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  }, cors(origin || ''))
});

export async function onRequestOptions({ request }) {
  return new Response(null, { status: 204, headers: cors(request.headers.get('Origin') || '') });
}

async function readIndex(env) {
  const raw = await env.UIVERSE.get('u:index');
  if (!raw) return [];
  try { return JSON.parse(raw); } catch (e) { return []; }
}

function score(item, q) {
  if (!q) return 1;
  const hay = (item.name + ' ' + item.cat + ' ' + (item.tags || '') + ' ' + (item.author || '')).toLowerCase();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  let s = 0;
  words.forEach((w) => { if (hay.indexOf(w) >= 0) s += 2; if ((item.name || '').toLowerCase().indexOf(w) >= 0) s += 3; });
  return s;
}

export async function onRequestGet({ env, request }) {
  const origin = request.headers.get('Origin') || '';
  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean); // api, uiverse, <id?>
  const id = url.searchParams.get('id') || parts[2] || '';
  if (id) {
    const raw = await env.UIVERSE.get('u:' + id);
    if (!raw) return json({ ok: false, error: 'مفيش مكوّن بالمعرّف ده' }, 404, origin);
    return json(Object.assign({ ok: true }, JSON.parse(raw)), 200, origin);
  }
  const q = (url.searchParams.get('q') || '').trim();
  const cat = (url.searchParams.get('cat') || '').trim();
  const limit = Math.min(parseInt(url.searchParams.get('limit') || '60', 10) || 60, 200);
  let list = await readIndex(env);
  if (cat) list = list.filter((x) => x.cat === cat);
  if (q) {
    list = list.map((x) => ({ x, s: score(x, q) })).filter((r) => r.s > 0)
      .sort((a, b) => b.s - a.s).map((r) => r.x);
  }
  const counts = {};
  (await readIndex(env)).forEach((x) => { counts[x.cat] = (counts[x.cat] || 0) + 1; });
  return json({ ok: true, total: list.length, counts, items: list.slice(0, limit) }, 200, origin);
}

export async function onRequestPost({ env, request }) {
  const origin = request.headers.get('Origin') || '';
  /* الاستيراد من صفحات uiverse.io بس — مفيش كتابة من أي مكان تاني */
  if (!/^https:\/\/(www\.)?uiverse\.io$/.test(origin)) {
    return json({ ok: false, error: 'الاستيراد من uiverse.io بس' }, 403, origin);
  }
  let body;
  try { body = await request.json(); } catch (e) { return json({ ok: false, error: 'JSON غلط' }, 400, origin); }
  const items = Array.isArray(body && body.items) ? body.items.slice(0, 40) : [];
  if (!items.length) return json({ ok: false, error: 'مفيش عناصر' }, 400, origin);

  const index = await readIndex(env);
  const byId = new Map(index.map((x) => [x.id, x]));
  let added = 0, skipped = 0;

  for (const it of items) {
    const id = String(it.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80);
    const url = String(it.url || '');
    const lic = String(it.license || '');
    if (!id || !/^https:\/\/uiverse\.io\/[^/]+\/[^/]+$/.test(url)) { skipped++; continue; }
    if (lic && !/MIT|opensource\.org\/licenses\/mit/i.test(lic)) { skipped++; continue; }  // المجاني MIT بس
    const html = String(it.html || '').slice(0, 20000);
    const css = String(it.css || '').slice(0, 20000);
    if (!html && !css) { skipped++; continue; }
    const rec = {
      id, name: String(it.name || '').slice(0, 120), cat: CATS.includes(it.cat) ? it.cat : 'patterns',
      tags: String(it.tags || '').slice(0, 300),
      author: String(it.author || '').slice(0, 80), authorUrl: String(it.authorUrl || '').slice(0, 200),
      url, license: 'MIT — https://opensource.org/licenses/MIT',
      html, css, added: new Date().toISOString().slice(0, 10)
    };
    await env.UIVERSE.put('u:' + id, JSON.stringify(rec));
    byId.set(id, { id, name: rec.name, cat: rec.cat, tags: rec.tags, author: rec.author, url, license: 'MIT' });
    added++;
  }
  await env.UIVERSE.put('u:index', JSON.stringify([...byId.values()]));
  return json({ ok: true, added, skipped, total: byId.size }, 200, origin);
}

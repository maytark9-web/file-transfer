/* Kino × وصفات التكامل — خدمات جاهزة (ترخيص + خطة مجانية + كود) مخزّنة في KV.
   GET /api/recipes?q=&cat=&limit=   -> فهرس للبحث
   GET /api/recipes?id=<id>          -> الوصفة كاملة (بالكود)
   القراءة مفتوحة (الكود بيظهر في أي محادثة)؛ الكتابة بتتم من الأدمن بس. */

const ALLOWED_ORIGINS = ['https://kino-maytark.pages.dev', 'https://kino-maytark.pages.dev/'];
const KEY_INDEX = 'r:index';

function cors(origin) {
  const ok = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'access-control-allow-origin': ok,
    'access-control-allow-methods': 'GET, OPTIONS',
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
  const raw = await env.RECIPES.get(KEY_INDEX);
  if (!raw) return [];
  try { const j = JSON.parse(raw); return Array.isArray(j) ? j : (j.items || []); } catch (e) { return []; }
}

function score(item, q) {
  if (!q) return 1;
  const hay = (item.name + ' ' + item.cat + ' ' + (item.ar || '') + ' ' + (item.when || '') + ' ' + (item.lic || '') + ' ' + (item.free || '')).toLowerCase();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  let s = 0;
  words.forEach((w) => {
    if (hay.indexOf(w) >= 0) s += 2;
    if ((item.name || '').toLowerCase().indexOf(w) >= 0) s += 3;
    if ((item.cat || '').toLowerCase() === w) s += 3;
  });
  return s;
}

export async function onRequestGet({ env, request }) {
  const origin = request.headers.get('Origin') || '';
  const url = new URL(request.url);
  const id = url.searchParams.get('id') || '';
  if (id) {
    const raw = await env.RECIPES.get('r:' + id);
    if (!raw) return json({ ok: false, error: 'مفيش وصفة بالمعرّف ده' }, 404, origin);
    let rec;
    try { rec = JSON.parse(raw); } catch (e) { return json({ ok: false, error: 'بيانات تالفة' }, 500, origin); }
    return json(Object.assign({ ok: true }, rec), 200, origin);
  }
  const q = (url.searchParams.get('q') || '').trim();
  const cat = (url.searchParams.get('cat') || '').trim();
  const limit = Math.min(parseInt(url.searchParams.get('limit') || '200', 10) || 200, 200);
  const all = await readIndex(env);
  const counts = {};
  all.forEach((x) => { counts[x.cat] = (counts[x.cat] || 0) + 1; });
  let list = all;
  if (cat) list = list.filter((x) => x.cat === cat);
  if (q) {
    list = list.map((x) => ({ x, s: score(x, q) })).filter((r) => r.s > 0)
      .sort((a, b) => b.s - a.s).map((r) => r.x);
  }
  return json({ ok: true, total: list.length, counts, items: list.slice(0, limit) }, 200, origin);
}

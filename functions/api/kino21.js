/* Kino × 21st.dev — مكتبة مكوّنات أعيد بناؤها HTML/CSS على هوية Kino.
   كل سجل بيحمل صاحب التصميم الأصلي + رابط المصدر + الرخصة.
   GET  /api/kino21?q=&cat=&limit=   -> الفهرس
   GET  /api/kino21?id=<id>          -> المكوّن كامل (html + css)
   POST /api/kino21                  -> استيراد دفعة (من 21st.dev بس)  */

const ALLOWED_ORIGINS = ['https://kino-maytark.pages.dev', 'https://21st.dev', 'https://www.21st.dev'];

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
  const raw = await env.UIVERSE.get('k:index');
  if (!raw) return [];
  try { return JSON.parse(raw); } catch (e) { return []; }
}

function score(item, q) {
  if (!q) return 1;
  const hay = [item.name, item.name_en, item.cat, item.author, item.inspiredBy].join(' ').toLowerCase();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  let s = 0;
  words.forEach((w) => {
    if (hay.indexOf(w) >= 0) s += 2;
    if ((item.name || '').toLowerCase().indexOf(w) >= 0) s += 3;
  });
  return s;
}

export async function onRequestGet({ env, request }) {
  const origin = request.headers.get('Origin') || '';
  const url = new URL(request.url);
  const id = (url.searchParams.get('id') || '').trim();
  if (id) {
    const raw = await env.UIVERSE.get('k:' + id);
    if (!raw) return json({ ok: false, error: 'مفيش مكوّن بالمعرّف ده' }, 404, origin);
    return json(Object.assign({ ok: true }, JSON.parse(raw)), 200, origin);
  }
  const q = (url.searchParams.get('q') || '').trim();
  const cat = (url.searchParams.get('cat') || '').trim();
  const limit = Math.min(parseInt(url.searchParams.get('limit') || '60', 10) || 60, 200);
  const all = await readIndex(env);
  let list = all;
  if (cat) list = list.filter((x) => x.cat === cat);
  if (q) {
    list = list.map((x) => ({ x, s: score(x, q) })).filter((r) => r.s > 0)
      .sort((a, b) => b.s - a.s).map((r) => r.x);
  }
  const counts = {};
  all.forEach((x) => { counts[x.cat] = (counts[x.cat] || 0) + 1; });
  return json({ ok: true, total: list.length, counts, items: list.slice(0, limit) }, 200, origin);
}

export async function onRequestPost({ env, request }) {
  const origin = request.headers.get('Origin') || '';
  if (!/^https:\/\/(www\.)?21st\.dev$/.test(origin)) {
    return json({ ok: false, error: 'الاستيراد من 21st.dev بس' }, 403, origin);
  }
  let body;
  try { body = await request.json(); } catch (e) { return json({ ok: false, error: 'JSON غلط' }, 400, origin); }
  const items = Array.isArray(body && body.items) ? body.items.slice(0, 20) : [];
  if (!items.length) return json({ ok: false, error: 'مفيش عناصر' }, 400, origin);

  const index = await readIndex(env);
  const byId = {};
  index.forEach((x) => { byId[x.id] = x; });
  let added = 0, skipped = 0;
  for (const it of items) {
    const id = String(it.id || '').replace(/[^a-z0-9-]/gi, '').slice(0, 60);
    if (!id || !it.html) { skipped++; continue; }
    if (!it.authorName || !it.license) { skipped++; continue; }  /* مفيش حقوق = مفيش تخزين */
    const rec = {
      id, name_ar: it.name_ar || it.id, name_en: it.name_en || it.id, cat: it.cat || 'مزايا',
      author: it.author || '', authorName: it.authorName, license: it.license,
      source: it.source || '', inspiredBy: it.inspiredBy || '', published: it.published || '',
      note: it.note || '', origin: '21st.dev', lang: 'html', framework: 'plain html/css',
      html: String(it.html).slice(0, 40000), css: String(it.css || '').slice(0, 40000)
    };
    await env.UIVERSE.put('k:' + id, JSON.stringify(rec));
    byId[id] = { id, name: rec.name_ar, name_en: rec.name_en, cat: rec.cat, author: rec.authorName, license: rec.license, source: rec.source, inspiredBy: rec.inspiredBy };
    added++;
  }
  await env.UIVERSE.put('k:index', JSON.stringify(Object.values(byId)));
  return json({ ok: true, added, skipped, total: Object.keys(byId).length }, 200, origin);
}

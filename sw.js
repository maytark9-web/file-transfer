/* Kino offline shell.
   الصفحة بتتخزن عشان كينو يفتح من غير نت، بس الكود (HTML/JS/CSS) بيجيب الجديد الأول
   ولو النت وقع بيرجع للنسخة المخزنة. النسخة القديمة كانت بتجيب الملفات من التخزين
   الأول على طول، يعني أي تحديث للصفحة ماكانش بيوصل، وصفحة جديدة مع ملف جافاسكريبت
   قديم = شاشة فاضية. الـ API مابيتخزنش أبداً. */
const CACHE = 'kino-shell-v4';
const SHELL = [
  '/studio/', '/studio/index.html',
  '/studio/shell.css', '/studio/style.css',
  '/auth.js', '/signin-card.css', '/offline/',
  '/settings/', '/settings/settings.js', '/settings/settings.css',
  '/kino-skills/', '/kino-skills/style.css', '/kino-skills/app.js',
  '/kino-skills/runtime.js', '/kino-skills/zip.js', '/kino-skills/docgen.js',
  '/kino-recipes/', '/kino-recipes/style.css', '/kino-recipes/app.js', '/kino-recipes/recipes.json'
];
const NET_TIMEOUT = 6000;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function timeout(ms) {
  return new Promise((resolve) => setTimeout(() => resolve(null), ms));
}

function put(req, res) {
  if (!res || !res.ok || res.redirected || res.status !== 200) return res;
  const cp = res.clone();
  caches.open(CACHE).then((c) => c.put(req, cp)).catch(() => {});
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== location.origin) return;   /* الـ Worker على دومين تاني */
  if (url.pathname.indexOf('/api/') === 0) return;

  /* الصفحة نفسها: الجديد الأول، ولو الشبكة اتأخرت أو وقعت نرجع للمخزّن */
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const net = fetch(req).then((r) => put(req, r)).catch(() => null);
      const fast = await Promise.race([net, timeout(NET_TIMEOUT)]);
      if (fast) return fast;
      const hit = (await caches.match(req)) || (await caches.match('/studio/')) || (await caches.match('/offline/'));
      if (hit) return hit;
      return (await net) || Response.error();
    })());
    return;
  }

  /* كود وألوان: الجديد الأول برضه، عشان مايفضلش ملف قديم محفوظ للأبد */
  const path = url.pathname;
  const isCode = /\.(js|css|html)$/i.test(path) || path.indexOf('/studio/') === 0 || path.indexOf('/settings/') === 0;

  if (isCode) {
    e.respondWith((async () => {
      try {
        const r = await fetch(req);
        if (r && r.ok) return put(req, r);
        throw new Error('bad');
      } catch (err) {
        const hit = await caches.match(req);
        return hit || Response.error();
      }
    })());
    return;
  }

  /* صور وفونتات: المخزّن الأول (مش بتتغير)، والتحديث في الخلفية */
  e.respondWith((async () => {
    const hit = await caches.match(req);
    if (hit) {
      fetch(req).then((r) => put(req, r)).catch(() => {});
      return hit;
    }
    try {
      const r = await fetch(req);
      return put(req, r);
    } catch (err) {
      return Response.error();
    }
  })());
});

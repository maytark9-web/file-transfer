/* Kino offline shell: بيخزّن الصفحة والملفات عشان كينو يفتح من غير نت.
   الـ API مابيتخزنش أبدًا — أي نداء للسيرفر لازم يروح للشبكة. */
const CACHE = 'kino-shell-v1';
const SHELL = [
  '/studio/', '/studio/index.html',
  '/studio/app.js', '/studio/shell.js', '/studio/shell.css', '/studio/style.css',
  '/auth.js', '/signin-card.css', '/offline/',
  '/settings/', '/settings/settings.js', '/settings/settings.css'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) =>
      Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== location.origin) return;      /* الـ Worker على دومين تاني */
  if (url.pathname.indexOf('/api/') === 0) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then((r) => {
        const cp = r.clone();
        caches.open(CACHE).then((c) => c.put(req, cp)).catch(() => {});
        return r;
      }).catch(() => caches.match(req).then((hit) => hit || caches.match('/studio/')).then((hit) => hit || caches.match('/offline/')))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((r) => {
      const cp = r.clone();
      caches.open(CACHE).then((c) => c.put(req, cp)).catch(() => {});
      return r;
    }).catch(() => hit))
  );
});

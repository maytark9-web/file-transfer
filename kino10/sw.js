/* Kino 1.0 — service worker.
   وظيفته حاجتين بس: إن التطبيق يفتح وهو متثبت حتى لو النت قطع، وإن المتصفح
   يعتبره تطبيق قابل للتثبيت. مابيلمسش أي طلب رايح للسيرفر (maytark-ai…):
   كل حاجة بره مسار /kino10/ بتعدي على الشبكة زي ما هي. */
'use strict';

var CACHE = 'kino10-v2';
var SCOPE_PATH = new URL(self.registration.scope).pathname;
var SHELL = [
  './',
  'index.html',
  'style.css',
  'shell.css',
  'app.js',
  'shell.js',
  'install.js',
  'manifest.json',
  'vendor/marked.min.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil((async function () {
    var c = await caches.open(CACHE);
    /* واحدة واحدة: لو ملف واحد ناقص، الباقي يتحفظ والتطبيق يشتغل. */
    await Promise.all(SHELL.map(function (u) {
      return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
    }));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', function (e) {
  e.waitUntil((async function () {
    var keys = await caches.keys();
    await Promise.all(keys.map(function (k) { return k === CACHE ? null : caches.delete(k); }));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;      /* السيرفر: مفيش تدخل */
  if (url.pathname.indexOf(SCOPE_PATH) !== 0) return;   /* بره التطبيق: مفيش تدخل */

  if (req.mode === 'navigate') {
    /* الصفحة: الشبكة الأول، ولو مفيش نت نفتح النسخة المحفوظة. */
    e.respondWith((async function () {
      try {
        var fresh = await fetch(req);
        var c = await caches.open(CACHE);
        c.put('index.html', fresh.clone()).catch(function () {});
        return fresh;
      } catch (err) {
        var cached = await caches.match('index.html', { ignoreSearch: true });
        return cached || new Response('', { status: 503, statusText: 'offline' });
      }
    })());
    return;
  }

  /* ملفات التطبيق: الجديد الأول. الكاش الأول على طول معناه إن صفحة جديدة تشتغل
     بملف جافاسكريبت قديم، وده اللي بيعمل شاشة فاضية. ولو النت وقع، الكاش. */
  e.respondWith((async function () {
    var hit = await caches.match(req, { ignoreSearch: true });
    try {
      var res = await fetch(req);
      if (res && res.ok && !res.redirected) {
        var cp = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, cp); }).catch(function () {});
      }
      return res;
    } catch (err) {
      return hit || new Response('', { status: 503, statusText: 'offline' });
    }
  })());
});

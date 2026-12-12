/* Kino 1.0 — التثبيت على الشاشة.
   بيسجّل الـservice worker، وبيوري زرار تثبيت صغير لما المتصفح يسمح.
   مابيغيّرش أي حاجة في التطبيق نفسه. */
(function () {
  'use strict';

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function () {});
    });
  }

  var isStandalone = function () {
    try {
      return window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: minimal-ui)').matches ||
        window.navigator.standalone === true;
    } catch (e) { return false; }
  };
  if (isStandalone()) return;

  var DISMISS_KEY = 'kino_install_dismissed';
  var dismissed = false;
  try { dismissed = sessionStorage.getItem(DISMISS_KEY) === '1'; } catch (e) {}
  if (dismissed) return;

  var deferred = null;
  var bar = null;

  function hide() {
    if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
    bar = null;
  }

  /* مكان الشريط: فوق صندوق الكتابة بالظبط، مش فوقه. بنقيس الصندوق نفسه
     لأنه بيطول ويقصر، وبنعيد القياس مع أي تغيير في حجم الشاشة. */
  function place() {
    if (!bar) return;
    var box = document.querySelector('.composer-area') || document.querySelector('.composer-box');
    var h = 0;
    if (box) {
      var r = box.getBoundingClientRect();
      /* المسافة من آخر الشاشة لحد أول صندوق الكتابة. */
      if (r.height > 0 && r.bottom > window.innerHeight - 80) h = window.innerHeight - r.top;
    }
    bar.style.bottom = 'calc(env(safe-area-inset-bottom, 0px) + ' + Math.round(h + 10) + 'px)';
  }

  function build(text, onClick) {
    bar = document.createElement('div');
    bar.setAttribute('dir', 'rtl');
    bar.style.cssText = [
      'position:fixed', 'inset-inline:0', 'left:0', 'right:0',
      'bottom:calc(env(safe-area-inset-bottom, 0px) + 96px)',
      'display:flex', 'justify-content:center', 'pointer-events:none',
      'z-index:60', 'padding:0 12px'
    ].join(';');

    var card = document.createElement('div');
    card.style.cssText = [
      'pointer-events:auto', 'display:flex', 'align-items:center', 'gap:8px',
      'max-width:420px', 'width:100%', 'padding:9px 10px 9px 12px',
      'border-radius:14px', 'background:#1d2025', 'color:#e9ebef',
      'border:1px solid #343944', 'box-shadow:0 8px 24px rgba(0,0,0,.45)',
      'font:500 13px/1.5 system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif'
    ].join(';');

    var label = document.createElement('span');
    label.textContent = text;
    label.style.cssText = 'flex:1;';

    var go = document.createElement('button');
    go.type = 'button';
    go.textContent = 'تثبيت';
    go.style.cssText = [
      'flex:0 0 auto', 'border:0', 'border-radius:10px', 'padding:7px 14px',
      'background:#4285f4', 'color:#fff', 'font:inherit', 'font-weight:700',
      'cursor:pointer'
    ].join(';');
    go.addEventListener('click', onClick);

    var x = document.createElement('button');
    x.type = 'button';
    x.setAttribute('aria-label', 'اقفل');
    x.textContent = '✕';
    x.style.cssText = [
      'flex:0 0 auto', 'border:0', 'background:transparent', 'color:#8a919b',
      'font:inherit', 'font-size:15px', 'padding:4px 2px', 'cursor:pointer'
    ].join(';');
    x.addEventListener('click', function () {
      try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch (e) {}
      hide();
    });

    card.appendChild(label);
    card.appendChild(go);
    card.appendChild(x);
    bar.appendChild(card);
    document.body.appendChild(bar);
    place();
    window.addEventListener('resize', place);
    if (window.ResizeObserver) {
      var box = document.querySelector('.composer-area') || document.querySelector('.composer-box');
      if (box) { try { new ResizeObserver(place).observe(box); } catch (e) {} }
    }
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    if (bar) return;
    build('ثبّت كينو على الشاشة', async function () {
      if (!deferred) return;
      deferred.prompt();
      try { await deferred.userChoice; } catch (err) {}
      deferred = null;
      hide();
    });
  });

  window.addEventListener('appinstalled', function () {
    deferred = null;
    hide();
    try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch (e) {}
  });

  /* سفاري على الآيفون مابيديش قبل التثبيت، فبنقول الطريقة بس. */
  var ua = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  if (isIOS && isSafari) {
    window.addEventListener('load', function () {
      setTimeout(function () {
        if (bar) return;
        build('علشان تحط كينو على الشاشة: زرار المشاركة ⬆️ ثم «إضافة إلى الشاشة الرئيسية»', function () { hide(); });
      }, 1200);
    });
  }
})();

/* =========================================================================
   Kino Beta — استوديو الصور
   نفس مسارات الاستوديو الحقيقية: POST /api/image (توليد) و POST /api/edit (تعديل).
   المسارين دول محتاجين تسجيل دخول على السيرفر، فالزائر بيشوف نفس حالة المنع
   اللي بيشوفها في الاستوديو (رسالة السيرفر + زرار دخول)، مش صور وهمية.
   ========================================================================= */
(function () {
  'use strict';

  var WORKER = 'https://maytark-ai.maytark.workers.dev';
  var SESSION_KEY = 'kino_session';
  var DEVICE_KEY = 'kino_device';

  function token() { try { return localStorage.getItem(SESSION_KEY) || ''; } catch (e) { return ''; } }
  function deviceId() {
    try { if (window.kinoDeviceId) { var d = String(window.kinoDeviceId() || ''); if (d) return d; } } catch (e) {}
    try { return localStorage.getItem(DEVICE_KEY) || ''; } catch (e) { return ''; }
  }
  function headers(extra) {
    var h = Object.assign({}, extra || {});
    var t = token(); if (t) h.Authorization = 'Bearer ' + t;
    var d = deviceId(); if (d) h['X-Kino-Device'] = d;
    return h;
  }
  function $(id) { return document.getElementById(id); }
  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  var tiles = [];
  var stopBatch = false;

  function pickImageUrl(j) {
    if (!j) return '';
    if (typeof j.image === 'string' && /^data:image\//.test(j.image)) return j.image;
    if (typeof j.url === 'string' && /^https?:\/\//.test(j.url)) return j.url;
    return '';
  }

  function paint() {
    var grid = $('kbImgGrid');
    if (!grid) return;
    if (!tiles.length) { grid.innerHTML = '<p class="kb-img-hint">لسه مفيش صور. اكتب وصف ودوس «ولّد».</p>'; return; }
    grid.innerHTML = tiles.map(function (t, i) {
      if (t.state === 'run') return '<div class="kb-img-tile run"><span class="kb-img-msg">بيتولد…</span></div>';
      if (t.state === 'fail') return '<div class="kb-img-tile fail"><span class="kb-img-msg">' + esc(t.err || 'مش راضي يتولد') + '</span></div>';
      return '<div class="kb-img-tile ok"><img src="' + esc(t.url) + '" alt="' + esc(t.prompt) + '" />' +
        '<button type="button" class="kb-img-edit" data-edit="' + i + '">عدّل الصورة دي</button></div>';
    }).join('');
    grid.querySelectorAll('[data-edit]').forEach(function (b) {
      b.addEventListener('click', function () { openEdit(Number(b.getAttribute('data-edit'))); });
    });
  }

  function setStatus(text, kind) {
    var s = $('kbImgStatus');
    if (!s) return;
    s.textContent = text || '';
    s.className = 'kb-img-status' + (kind ? ' ' + kind : '');
  }

  /* حالة المنع نفسها اللي في الاستوديو: رسالة السيرفر + زرار دخول */
  function gateBox(msg, withSignIn) {
    var box = $('kbImgGate');
    if (!box) return;
    box.hidden = !msg;
    box.innerHTML = msg
      ? '<p class="kb-img-gate-msg">' + esc(msg) + '</p>' +
        (withSignIn ? '<button type="button" class="kb-guest" data-kb-signin>سجّل دخول بجوجل</button>' : '')
      : '';
    var b = box.querySelector('[data-kb-signin]');
    if (b) b.addEventListener('click', function () {
      if (window.kinoOpenSignIn) window.kinoOpenSignIn(false).then(function (ok) { if (ok && window.kinoCheckSession) window.kinoCheckSession(); });
    });
  }

  function generate(prompt, count) {
    stopBatch = false;
    tiles = [];
    for (var i = 0; i < count; i++) tiles.push({ prompt: prompt, state: 'run', url: '', err: '' });
    paint();
    setStatus('بيتولد… (' + count + ')');
    var idx = 0;
    function next() {
      if (idx >= tiles.length) { setStatus('خلص.'); if (window.kinoRefreshAccount) window.kinoRefreshAccount(); return; }
      if (stopBatch) { tiles[idx].state = 'fail'; tiles[idx].err = 'اتأجل لأن الرصيد خلص'; idx++; paint(); return next(); }
      var t = tiles[idx];
      fetch(WORKER + '/api/image', {
        method: 'POST',
        headers: headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ prompt: t.prompt })
      }).then(function (r) {
        return r.text().then(function (raw) {
          var j = null; try { j = JSON.parse(raw); } catch (e) {}
          return { status: r.status, j: j, raw: raw };
        });
      }).then(function (x) {
        var j = x.j;
        if (x.status === 401 && j && (j.code === 'NEED_SIGN_IN' || j.code === 'BAD_SESSION')) {
          stopBatch = true;
          tiles = [];
          paint();
          setStatus('');
          gateBox(String(j.error || 'الحاجة دي محتاجة تسجيل دخول بجوجل.'), true);
          return;
        }
        if (j && j.code === 'AI_DAILY_LIMIT') {
          stopBatch = true;
          tiles[idx].state = 'fail';
          tiles[idx].err = String(j.error || 'خلص الرصيد اليومي للصور');
          paint();
          setStatus('الرصيد اليومي خلص.', 'bad');
          if (window.kinoRefreshAccount) window.kinoRefreshAccount();
          idx++; return next();
        }
        var url = x.status < 400 ? pickImageUrl(j) : '';
        if (!url) {
          tiles[idx].state = 'fail';
          tiles[idx].err = String((j && (j.error || j.message)) || x.raw || ('HTTP ' + x.status)).slice(0, 160);
        } else {
          tiles[idx].state = 'ok';
          tiles[idx].url = url;
        }
        paint();
        idx++;
        next();
      }).catch(function (e) {
        tiles[idx].state = 'fail';
        tiles[idx].err = String((e && e.message) || e).slice(0, 160);
        paint();
        idx++;
        next();
      });
    }
    next();
  }

  function openEdit(i) {
    var t = tiles[i];
    if (!t || t.state !== 'ok') return;
    var box = $('kbImgEditBox');
    if (!box) return;
    box.hidden = false;
    box.innerHTML = '<div class="kb-img-editrow">' +
      '<img src="' + esc(t.url) + '" alt="" class="kb-img-editthumb" />' +
      '<input id="kbImgEditPrompt" type="text" placeholder="عايز أغيّر إيه في الصورة دي؟" />' +
      '<button type="button" class="kb-canvas-go" id="kbImgEditGo">عدّل</button></div>' +
      '<p class="kb-img-hint">التعديل بيروح لـ/api/edit بنفس حدود الاستوديو (أقصى ضلع 480 بكسل قبل الإرسال).</p>';
    $('kbImgEditGo').addEventListener('click', function () {
      var pr = String($('kbImgEditPrompt').value || '').trim();
      if (pr.length < 2) { $('kbImgEditPrompt').focus(); return; }
      setStatus('بيعدّل…');
      var img = t.url;
      shrink(img, 480).then(function (small) {
        return fetch(WORKER + '/api/edit', {
          method: 'POST',
          headers: headers({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ prompt: pr, image: small })
        });
      }).then(function (r) {
        return r.text().then(function (raw) {
          var j = null; try { j = JSON.parse(raw); } catch (e) {}
          return { status: r.status, j: j, raw: raw };
        });
      }).then(function (x) {
        var j = x.j;
        if (x.status === 401 && j && (j.code === 'NEED_SIGN_IN' || j.code === 'BAD_SESSION')) {
          gateBox(String(j.error || 'التعديل محتاج تسجيل دخول بجوجل.'), true);
          setStatus('');
          return;
        }
        var url = x.status < 400 ? pickImageUrl(j) : '';
        if (!url) { setStatus('التعديل مش راضي يتم: ' + String((j && (j.error || j.message)) || ('HTTP ' + x.status)).slice(0, 140), 'bad'); return; }
        tiles.push({ prompt: pr, state: 'ok', url: url });
        paint();
        setStatus('التعديل خلص.');
        if (window.kinoRefreshAccount) window.kinoRefreshAccount();
      }).catch(function (e) { setStatus('التعديل مش راضي يتم: ' + String((e && e.message) || e).slice(0, 140), 'bad'); });
    });
  }

  /* نفس حد الاستوديو قبل /api/edit */
  function shrink(dataUrl, maxSide) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        var w = img.width, h = img.height;
        var k = Math.min(1, (maxSide || 480) / Math.max(w, h));
        if (k === 1 && dataUrl.length < 900000) return resolve(dataUrl);
        var cv = document.createElement('canvas');
        cv.width = Math.round(w * k); cv.height = Math.round(h * k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        try { resolve(cv.toDataURL('image/jpeg', 0.86)); } catch (e) { resolve(dataUrl); }
      };
      img.onerror = function () { resolve(dataUrl); };
      img.src = dataUrl;
    });
  }

  function openSheet() {
    if ($('kbImgSheet')) return;
    var wrap = document.createElement('div');
    wrap.id = 'kbImgSheet';
    wrap.className = 'kb-scrim';
    wrap.setAttribute('dir', 'rtl');
    wrap.innerHTML =
      '<div class="kb-card kb-img" role="dialog" aria-modal="true" aria-label="استوديو الصور">' +
        '<div class="kb-hist-head"><h2>استوديو الصور</h2><button class="kb-x" type="button" data-kb-close aria-label="إغلاق">✕</button></div>' +
        '<p class="kb-sub">نفس مسار الاستوديو: توليد بـ/api/image وتعديل بـ/api/edit. المسارين محتاجين حساب مسجّل، وكل صورة بتتحسب من رصيد باقتك.</p>' +
        '<div id="kbImgGate" class="kb-img-gate" hidden></div>' +
        '<div class="kb-canvas-ask">' +
          '<input id="kbImgPrompt" type="text" placeholder="وصف الصورة… مثال: قطة بتقرا كتاب" />' +
          '<select id="kbImgCount" class="kb-img-count"><option value="1">1</option><option value="2">2</option><option value="3">3</option><option value="4">4</option></select>' +
          '<button id="kbImgGo" type="button" class="kb-canvas-go">ولّد</button>' +
        '</div>' +
        '<p id="kbImgStatus" class="kb-img-status"></p>' +
        '<div id="kbImgGrid" class="kb-img-grid"><p class="kb-img-hint">لسه مفيش صور. اكتب وصف ودوس «ولّد».</p></div>' +
        '<div id="kbImgEditBox" class="kb-img-editbox" hidden></div>' +
      '</div>';
    document.body.appendChild(wrap);
    wrap.addEventListener('click', function (e) {
      if (e.target === wrap || (e.target.closest && e.target.closest('[data-kb-close]'))) wrap.remove();
    });
    $('kbImgGo').addEventListener('click', function () {
      var v = String($('kbImgPrompt').value || '').trim();
      if (v.length < 3) { $('kbImgPrompt').focus(); return; }
      gateBox('', false);
      generate(v, Number($('kbImgCount').value || 1));
    });
  }
  window.kinoOpenImages = openSheet;

  function wire() {
    var b = $('kbImgBtn');
    if (b) b.addEventListener('click', openSheet);
  }
  if (document.readyState === 'complete') setTimeout(wire, 0);
  else document.addEventListener('DOMContentLoaded', function () { setTimeout(wire, 0); });
})();

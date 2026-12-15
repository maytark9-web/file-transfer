/* =========================================================================
   Kino Beta — كانفس الكود
   نفس فكرة الاستوديو: الموديل يكتب برنامج، يتشغّل في sandbox معزول (iframe
   بـsandbox="allow-scripts" وملف runner.html)، ولو طلع خطأ بيرجع للموديل
   بالخطأ لحد ٣ محاولات. كل نداء موديل على /api/chat الحقيقي.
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

  var frame = null, pendingRun = null;

  function ensureFrame() {
    if (frame) return frame;
    frame = $('kbCanvasFrame');
    return frame;
  }

  window.addEventListener('message', function (ev) {
    var f = ensureFrame();
    if (!f || ev.source !== f.contentWindow) return;
    var d = ev.data || {};
    if (d.kino === 'ready') { if (pendingRun && pendingRun.deliver) pendingRun.deliver(); return; }
    if (d.kino !== 'ok' && d.kino !== 'err') return;
    if (!pendingRun) return;
    var p = pendingRun;
    pendingRun = null;
    if (d.kino === 'ok') p.finish({ ok: true });
    else p.finish({ ok: false, msg: (d.msg || 'خطأ') + (d.line ? ' (سطر ' + d.line + ')' : '') });
  });

  function runAndWait(code, timeoutMs) {
    return new Promise(function (resolve) {
      var f = ensureFrame();
      if (!f) { resolve({ ok: false, msg: 'المعاينة مش موجودة' }); return; }
      if (pendingRun) { clearTimeout(pendingRun.timer); pendingRun.finish({ ok: false, msg: 'اتلغى عشان في تشغيل جديد' }); }
      var sent = false, settled = false;
      var timer = setTimeout(function () {
        finish({ ok: false, msg: 'مفيش أي رد من المعاينة في ' + Math.round((timeoutMs || 6000) / 1000) + ' ثانية، يمكن الكود واقف في حلقة لا نهائية' });
      }, timeoutMs || 6000);
      function finish(r) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (pendingRun && pendingRun.finish === finish) pendingRun = null;
        resolve(r);
      }
      pendingRun = {
        finish: finish,
        timer: timer,
        deliver: function () {
          if (sent || settled) return;
          sent = true;
          try { f.contentWindow.postMessage({ type: 'run', code: String(code || '') }, '*'); }
          catch (e) { finish({ ok: false, msg: 'مش قادر أبعت الكود للمعاينة' }); }
        }
      };
      try { f.src = 'runner.html?t=' + Date.now(); } catch (e) { finish({ ok: false, msg: 'مش قادر أفتح المعاينة' }); }
    });
  }

  function extractCode(raw) {
    var t = String(raw || '');
    var m = /```(?:html|HTML)?\s*\n([\s\S]*?)```/.exec(t);
    var code = m ? m[1] : '';
    if (!code) {
      var i = t.indexOf('<!DOCTYPE');
      if (i < 0) i = t.indexOf('<html');
      if (i >= 0) code = t.slice(i);
    }
    if (!code && /<[a-zA-Z]/.test(t)) code = t;
    return String(code || '').trim();
  }

  /* نداء موديل واحد لكتابة/تصليح كود — نفس /api/chat */
  function askCode(prompt) {
    var body = {
      user: prompt,
      system: 'انت كاتب برامج. رجّع مستند HTML واحد كامل (DOCTYPE + html) فيه كل الستايل والسكريبت جواه، من غير أي مكتبات خارجية، ومن غير أي شرح. لازم يشتغل من غير أخطاء في الكونسول. غلّف الكود في بلوك ```html.',
      maxTokens: 4000,
      stream: false
    };
    return fetch(WORKER + '/api/chat', { method: 'POST', headers: headers({ 'Content-Type': 'application/json' }), body: JSON.stringify(body) })
      .then(function (r) {
        return r.json().then(function (j) { return { ok: r.ok, status: r.status, j: j }; })
          .catch(function () { return { ok: false, status: r.status, j: null }; });
      })
      .then(function (x) {
        if (!x.ok || !x.j || x.j.ok === false || x.j.error) {
          var err = new Error(String((x.j && x.j.error) || ('HTTP ' + x.status)).slice(0, 240));
          err.code = (x.j && x.j.code) || '';
          throw err;
        }
        return String(x.j.text || '');
      });
  }

  var busy = false;

  function paintLog(rows) {
    var log = $('kbCanvasLog');
    if (!log) return;
    log.innerHTML = rows.map(function (r) {
      var cls = r.state === 'pass' ? 'ok' : r.state === 'fail' ? 'bad' : '';
      return '<div class="kb-canvas-row ' + cls + '">' + esc(r.text) + '</div>';
    }).join('');
  }

  function runLoop(prompt) {
    if (busy) return;
    busy = true;
    var rows = [{ text: 'بيطلب من الموديل يكتب البرنامج…' }];
    paintLog(rows);
    var attempt = 0, lastError = '', code = '';

    function step() {
      attempt++;
      if (attempt > 3) {
        rows.push({ state: 'fail', text: 'ال٣ محاولات خلصوا والكود لسه بيفشل. آخر خطأ: ' + lastError });
        paintLog(rows);
        busy = false;
        refresh();
        return;
      }
      var q = attempt === 1
        ? prompt
        : prompt + '\n\nالكود اللي قبله طلع خطأ في التشغيل: "' + lastError + '"\nصلّحه ورجّع المستند كامل تاني.';
      askCode(q).then(function (raw) {
        var c = extractCode(raw);
        if (!c) { lastError = 'الرد مجاش فيه كود.'; rows.push({ state: 'fail', text: 'المحاولة ' + attempt + ': الرد مفيهوش كود.' }); paintLog(rows); return step(); }
        code = c;
        var ed = $('kbCanvasEditor'); if (ed) ed.value = c;
        rows.push({ text: 'المحاولة ' + attempt + ': بيتشغّل في المعاينة…' });
        paintLog(rows);
        return runAndWait(c, 6000).then(function (r) {
          if (r.ok) {
            rows.push({ state: 'pass', text: 'المحاولة ' + attempt + ': شغال، مفيش أخطاء ظاهرة.' });
            paintLog(rows);
            var st = $('kbCanvasStatus'); if (st) { st.textContent = 'شغال، مفيش أخطاء ظاهرة.'; st.className = 'kb-canvas-status ok'; }
            busy = false;
            refresh();
            return;
          }
          lastError = r.msg;
          rows.push({ state: 'fail', text: 'المحاولة ' + attempt + ': ' + r.msg });
          paintLog(rows);
          return step();
        });
      }).catch(function (e) {
        lastError = String((e && e.message) || e);
        rows.push({ state: 'fail', text: 'المحاولة ' + attempt + ': ' + lastError });
        paintLog(rows);
        if (e && (e.code === 'NEED_SIGN_IN' || e.code === 'BAD_SESSION')) { busy = false; refresh(); return; }
        return step();
      });
    }
    step();
  }

  function refresh() {
    if (window.kinoRefreshAccount) window.kinoRefreshAccount();
  }

  function openCanvas() {
    if ($('kbCanvasSheet')) return;
    var wrap = document.createElement('div');
    wrap.id = 'kbCanvasSheet';
    wrap.className = 'kb-scrim';
    wrap.setAttribute('dir', 'rtl');
    wrap.innerHTML =
      '<div class="kb-card kb-canvas" role="dialog" aria-modal="true" aria-label="كانفس الكود">' +
        '<div class="kb-hist-head"><h2>كانفس الكود</h2><button class="kb-x" type="button" data-kb-close aria-label="إغلاق">✕</button></div>' +
        '<p class="kb-sub">اطلب برنامج، وأنا أكتبه وأشغّله في معاينة معزولة، ولو طلع خطأ أصلحه لوحدي لحد ٣ محاولات. كل محاولة بتتحسب رسالة من باقتك زي الشات.</p>' +
        '<div class="kb-canvas-ask"><input id="kbCanvasPrompt" type="text" placeholder="مثال: لعبة ثعبان بسيطة بالكيبورد" />' +
        '<button id="kbCanvasGo" type="button" class="kb-canvas-go">اكتب وشغّل</button></div>' +
        '<textarea id="kbCanvasEditor" spellcheck="false" placeholder="أو الصق كود HTML هنا ودوس تشغيل"></textarea>' +
        '<div class="kb-canvas-actions"><button id="kbCanvasRun" type="button" class="kb-canvas-go">تشغيل اللي في المحرر</button>' +
        '<span id="kbCanvasStatus" class="kb-canvas-status"></span></div>' +
        '<div id="kbCanvasLog" class="kb-canvas-log"></div>' +
        '<div class="kb-canvas-frame"><iframe id="kbCanvasFrame" sandbox="allow-scripts" title="معاينة"></iframe></div>' +
      '</div>';
    document.body.appendChild(wrap);
    frame = $('kbCanvasFrame');
    wrap.addEventListener('click', function (e) {
      if (e.target === wrap || (e.target.closest && e.target.closest('[data-kb-close]'))) wrap.remove();
    });
    $('kbCanvasGo').addEventListener('click', function () {
      var v = String($('kbCanvasPrompt').value || '').trim();
      if (v.length < 3) { $('kbCanvasPrompt').focus(); return; }
      runLoop(v);
    });
    $('kbCanvasRun').addEventListener('click', function () {
      var c = String($('kbCanvasEditor').value || '').trim();
      if (!c) return;
      var st = $('kbCanvasStatus'); if (st) { st.textContent = 'بيتشغّل…'; st.className = 'kb-canvas-status'; }
      runAndWait(c, 6000).then(function (r) {
        if (st) { st.textContent = r.ok ? 'شغال، مفيش أخطاء ظاهرة.' : 'خطأ: ' + r.msg; st.className = 'kb-canvas-status ' + (r.ok ? 'ok' : 'bad'); }
      });
    });
  }
  window.kinoOpenCanvas = openCanvas;

  function wire() {
    var b = $('kbCanvasBtn');
    if (b) b.addEventListener('click', openCanvas);
  }
  if (document.readyState === 'complete') setTimeout(wire, 0);
  else document.addEventListener('DOMContentLoaded', function () { setTimeout(wire, 0); });
})();

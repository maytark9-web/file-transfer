/* kino-auth.js — بيحط جلسة الدخول على أي طلب للسيرفر، ولو الطلب اترفض بسبب
   إن مفيش حساب، بيطلّع شاشة دخول، وبعد ما يسجل بيعيد نفس الطلب لوحده.
   الصفحات اللي بتستخدمه: /gw/ و /train/. صفحة /studio/ عندها نسختها بنفسها.
   الصفحة نفسها مش بتتقفل: أي حد يفتح ويشوف ويجرّب، والدخول بيطلب وقت الطلب اللي بيكلّف رصيد بس. */
(function () {
  'use strict';

  var WORKER = 'https://maytark-ai.maytark.workers.dev';
  var CLIENT_ID = '387154253037-b0qo7u8pe3llb2mfibpc8os8t1ajejkg.apps.googleusercontent.com';
  var KEY = 'kino_session';
  var nativeFetch = window.fetch.bind(window);
  var pending = null;          /* promise لما شاشة الدخول مفتوحة */

  function token() {
    try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; }
  }

  function setToken(t) {
    try {
      if (t) localStorage.setItem(KEY, t);
      else localStorage.removeItem(KEY);
    } catch (e) {}
  }

  function withAuth(headers) {
    var h = new Headers(headers || {});
    var t = token();
    if (t) h.set('Authorization', 'Bearer ' + t);
    return h;
  }

  /* جوه تطبيق أندرويد: جوجل بتمنع تسجيل الدخول في WebView، فالتطبيق بيعمل
     الدخول بنفسه (Google Identity على أندرويد) وبيبعت الـID token هنا. */
  var nativeAuth = !!(window.KinoNative && window.KinoNative.signIn);
  window.kinoAuthNative = nativeAuth;

  window.kinoGoogleToken = function (credential) {
    if (!credential) { if (window.kinoAuthClose) window.kinoAuthClose(false, 'مفيش توكن من جوجل'); return; }
    onCredential({ credential: credential }, null, function (ok) {
      if (window.kinoAuthClose) window.kinoAuthClose(!!ok);
    });
  };
  window.kinoGoogleError = function (msg) {
    if (window.kinoAuthClose) window.kinoAuthClose(false, String(msg || 'الدخول اتلغى'));
  };

  window.kinoSession = token;
  window.kinoSignIn = function () { return askToSignIn(false); };

  /* كل طلب للسيرفر: بياخد الجلسة لو موجودة، ولو رجع 401 بيفتح شاشة الدخول
     وبعد التسجيل بيعيد نفس الطلب — بنفس الرسالة اللي المستخدم بعتها. */
  window.fetch = function (input, init) {
    try {
      return wrapped(input, init);
    } catch (e) {
      /* لو حصل أي خطأ هنا، الصفحة تفضل شغالة بطلبها العادي. */
      return nativeFetch(input, init);
    }
  };

  function wrapped(input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf(WORKER) !== 0) return nativeFetch(input, init);

    function once() {
      var o = Object.assign({}, init || {});
      o.headers = withAuth(o.headers);
      return nativeFetch(input, o);
    }

    return once().then(function (res) {
      if (res.status !== 401) return res;
      return res.clone().json().catch(function () { return null; }).then(function (j) {
        var code = j && j.code;
        if (code !== 'NEED_SIGN_IN' && code !== 'BAD_SESSION') return res;
        if (code === 'BAD_SESSION') setToken('');
        window.kinoNeedsSignIn = true;
        /* الشاشة بتظهر عند الطلب اللي بيعمل حاجة (إرسال، توليد، تعديل) — مش عند فتح الصفحة
           ولا عند فحص الحالة، عشان الصفحة تفضل مفتوحة وشغالة للكل. */
        var isAction = !!(init && init.body);
        if (!isAction) return res;
        return askToSignIn(code === 'BAD_SESSION').then(function (ok) {
          if (!ok) return res;
          return once();
        });
      });
    });
  }

  var CARD_CSS = '\n.kscrim{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;\n  background:rgba(6,8,12,.9);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);\n  font-family:"Segoe UI","Noto Kufi Arabic",system-ui,-apple-system,sans-serif;color:#f2f4f8}\n.kcard{position:relative;width:100%;max-width:360px;background:#14171f;border:1px solid #232833;border-radius:22px;\n  padding:22px 20px 18px;box-shadow:0 24px 60px rgba(0,0,0,.6),0 1px 0 rgba(255,255,255,.04) inset;text-align:center}\n.kx{position:absolute;top:12px;left:12px;width:34px;height:34px;padding:0;display:grid;place-items:center;\n  border:1px solid #232833;border-radius:50%;background:#1b1f29;color:#9aa3b2;cursor:pointer;-webkit-tap-highlight-color:transparent}\n.kx:hover{background:#232833;color:#f2f4f8}\n.kx svg{width:15px;height:15px;display:block}\n.kav{width:74px;height:74px;margin:6px auto 12px;border-radius:50%;display:grid;place-items:center;\n  background:linear-gradient(135deg,#7c8cff,#e46bb0);box-shadow:0 0 0 1px #232833,0 0 0 4px rgba(124,140,255,.10);\n  color:#fff;font-size:26px;font-weight:700}\n.kt{font-size:19px;margin:0 0 4px;font-weight:700}\n.ksub{margin:0 0 16px;color:#9aa3b2;font-size:13px;line-height:1.65}\n.kg{display:flex;justify-content:center;min-height:44px}\n.kg > div{width:100% !important}\n.kfine{margin:12px 0 0;color:#9aa3b2;font-size:11.5px;line-height:1.65}\n.kalt{margin:8px 0 0;color:#7b8393;font-size:11.5px;line-height:1.6;border-top:1px solid #232833;padding-top:9px}\n.kerr{margin:10px 0 0;color:#f0a7a7;font-size:12.5px;line-height:1.6;min-height:0}\n';
  var CARD_HTML = '<div class="kcard" role="dialog" aria-modal="true" aria-label="تسجيل الدخول">\n  <button class="kx" type="button" aria-label="إغلاق" title="إغلاق"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>\n  <div class="kav">K</div>\n  <h2 class="kt">تسجيل الدخول</h2>\n  <p class="ksub">__SUB__</p>\n  <div class="kg" id="__SLOT__"></div>\n  <p class="kfine">بنستخدم حساب جوجل عشان نعرف إنك إنت. مش بننشر حاجة، ومش بنبعت رسايل لأي حد.</p>\n  <p class="kalt">طريقة تانية للدخول (زي رقم الموبايل) هتتضاف بعدين.</p>\n  <p class="kerr" id="__ERR__"></p>\n</div>';

  /* الستايل في ملف من نفس الموقع، لأن سياسة الصفحة بتمنع الستايل الجوّه الصفحة. */
  function ensureCardCss() {
    if (document.getElementById('kinoCardCss')) return;
    var l = document.createElement('link');
    l.id = 'kinoCardCss';
    l.rel = 'stylesheet';
    l.href = '../signin-card.css?v=4';
    document.head.appendChild(l);
  }

  function askToSignIn(expired) {
    if (pending) return pending;
    pending = new Promise(function (resolve) {
      var wrap = document.createElement('div');
      wrap.id = 'kinoSignInScreen';
      wrap.className = 'kscrim';
      wrap.setAttribute('dir', 'rtl');
      var sub = expired
        ? 'الجلسة انتهت. سجّل بجوجل تاني ورسالتك هتتبعت لوحدها زي ما هي.'
        : 'الذكاء الاصطناعي بيتكلف رصيد، عشان كده محتاج حساب. سجّل بجوجل ورسالتك هتتبعت لوحدها من غير ما تعيد كتابتها.';
      ensureCardCss();
      wrap.innerHTML =
        CARD_HTML.replace('__SUB__', sub).replace('__SLOT__', 'kinoGslot').replace('__ERR__', 'kinoErr');
      document.body.appendChild(wrap);

      var slot = wrap.querySelector('#kinoGslot');
      var err = wrap.querySelector('#kinoErr');

      function close(ok) {
        if (wrap.parentNode) wrap.remove();
        pending = null;
        resolve(ok);
      }

      wrap.querySelector('.kx').addEventListener('click', function () { close(false); });

      var tries = 0;
      function paint() {
        tries++;
        if (nativeAuth) {
          var nb = document.createElement('button');
          nb.type = 'button';
          nb.className = 'kbtn';
          nb.textContent = 'الدخول بحساب جوجل';
          nb.addEventListener('click', function () {
            err.textContent = 'بنجهّز الدخول…';
            try { window.KinoNative.signIn(); }
            catch (e) { err.textContent = 'مش قادر أفتح تسجيل الدخول.'; }
          });
          slot.textContent = '';
          slot.appendChild(nb);
          window.kinoAuthClose = function (ok, msg) {
            window.kinoAuthClose = null;
            if (ok) { close(true); return; }
            if (err) err.textContent = msg || 'الدخول اتلغى. جرّب تاني.';
          };
          return;
        }
        if (!(window.google && window.google.accounts && window.google.accounts.id)) {
          if (tries < 24) { setTimeout(paint, 500); return; }
          err.textContent = 'زرار جوجل مش نازل على الصفحة دي. حدّث الصفحة وجرّب تاني.';
          return;
        }
        try {
          window.google.accounts.id.initialize({
            client_id: CLIENT_ID,
            callback: function (resp) { onCredential(resp, err, close); },
            auto_select: false,
            cancel_on_tap_outside: false
          });
          window.google.accounts.id.renderButton(slot, {
            theme: 'filled_white', size: 'large', text: 'signin_with', shape: 'pill', locale: 'ar', width: 300
          });
        } catch (e) {
          err.textContent = 'زرار جوجل مش راضي ينزل. حدّث الصفحة وجرّب تاني.';
        }
      }
      paint();
    });
    return pending;
  }

  function onCredential(resp, err, close) {
    if (!resp || !resp.credential) return;
    nativeFetch(WORKER + '/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: resp.credential })
    }).then(function (r) {
      return r.json().then(function (j) { return { ok: r.ok, j: j }; });
    }).then(function (x) {
      if (!x.ok || !x.j || !x.j.ok) throw new Error((x.j && x.j.error) || 'تسجيل الدخول مش راضي يتم');
      setToken(x.j.token);
      close(true);
    }).catch(function (e) {
      if (err) err.textContent = 'تسجيل الدخول مش راضي يتم: ' + String((e && e.message) || e);
    });
  }

  function renderButton(slot, err, tries) {
    tries = tries || 0;
    if (!(window.google && window.google.accounts && window.google.accounts.id)) {
      /* جوجل مش نازل: بنستنى شوية وبنسيب الشاشة تقول الحقيقة، ومش بنفضل نحاول للأبد. */
      if (tries >= 20) {
        if (err) err.textContent = 'زرار جوجل مش نازل على الصفحة دي. جرّب تحدّث الصفحة، أو افتحها في تاب تاني.';
        return;
      }
      setTimeout(function () { renderButton(slot, err, tries + 1); }, 500);
      return;
    }
    try {
      window.google.accounts.id.initialize({
        client_id: CLIENT_ID,
        callback: function (resp) { onCredential(resp, err); },
        auto_select: false,
        cancel_on_tap_outside: false
      });
      window.google.accounts.id.renderButton(slot, {
        theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill', locale: 'ar'
      });
    } catch (e) {
      err.textContent = 'زرار جوجل مش راضي ينزل. حدّث الصفحة وجرّب تاني.';
    }
  }

  function onCredential(resp, err) {
    if (!resp || !resp.credential) return;
    nativeFetch(WORKER + '/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: resp.credential })
    }).then(function (r) {
      return r.json().then(function (j) { return { ok: r.ok, j: j }; });
    }).then(function (x) {
      if (!x.ok || !x.j || !x.j.ok) throw new Error((x.j && x.j.error) || 'تسجيل الدخول مش راضي يتم');
      setToken(x.j.token);
      var wrap = document.getElementById('kinoSignInScreen');
      if (wrap && wrap.kinoClose) wrap.kinoClose(true);
    }).catch(function (e) {
      if (err) err.textContent = 'تسجيل الدخول مش راضي يتم: ' + String((e && e.message) || e);
    });
  }
})();

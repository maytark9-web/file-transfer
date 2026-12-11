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

  function askToSignIn(expired) {
    if (pending) return pending;
    pending = new Promise(function (resolve) {
      var wrap = document.createElement('div');
      wrap.id = 'kinoSignInScreen';
      wrap.setAttribute('dir', 'rtl');
      wrap.style.cssText = [
        'position:fixed', 'inset:0', 'z-index:2147483000', 'background:rgba(8,10,14,.72)',
        'display:flex', 'align-items:center', 'justify-content:center', 'padding:18px',
        'font-family:system-ui,-apple-system,sans-serif'
      ].join(';');

      var card = document.createElement('div');
      card.style.cssText = [
        'background:#1b1d22', 'color:#eceef2', 'border:1px solid #343942', 'border-radius:18px',
        'padding:22px 20px', 'max-width:420px', 'width:100%', 'text-align:center',
        'box-shadow:0 18px 50px rgba(0,0,0,.5)'
      ].join(';');

      var h = document.createElement('div');
      h.style.cssText = 'font-size:18px;font-weight:800;margin-bottom:8px';
      h.textContent = 'تسجيل الدخول';
      card.appendChild(h);

      var p = document.createElement('div');
      p.style.cssText = 'font-size:13.5px;line-height:1.75;color:#c3c9d4;margin-bottom:16px';
      p.textContent = expired
        ? 'الجلسة انتهت. سجّل بجوجل تاني ورسالتك هتتبعت لوحدها زي ما هي.'
        : 'الذكاء الاصطناعي بيتكلف رصيد، عشان كده محتاج حساب. سجّل بجوجل ورسالتك هتتبعت لوحدها من غير ما تعيد كتابتها.';
      card.appendChild(p);

      var slot = document.createElement('div');
      slot.style.cssText = 'display:flex;justify-content:center;margin-bottom:14px';
      card.appendChild(slot);

      var alt = document.createElement('div');
      alt.style.cssText = 'font-size:12px;color:#8b93a1;line-height:1.7;border-top:1px solid #2c3038;padding-top:10px';
      alt.textContent = 'طريقة تانية للدخول (زي رقم الموبايل) هتتضاف هنا بعدين.';
      card.appendChild(alt);

      var skip = document.createElement('button');
      skip.type = 'button';
      skip.textContent = 'مش دلوقتي';
      skip.style.cssText = 'margin-top:12px;background:none;border:0;color:#9aa2b1;font-size:13px;cursor:pointer';
      skip.onclick = function () { close(false); };
      card.appendChild(skip);

      var err = document.createElement('div');
      err.style.cssText = 'color:#f28b82;font-size:12.5px;margin-top:8px';
      card.appendChild(err);

      wrap.appendChild(card);
      document.body.appendChild(wrap);

      function close(ok) {
        if (wrap.parentNode) wrap.remove();
        pending = null;
        resolve(ok);
      }
      wrap.kinoClose = close;

      renderButton(slot, err);
    });
    return pending;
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

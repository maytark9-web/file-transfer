/* =========================================================================
   Kino Beta — المحرّك الحقيقي
   كل حاجة هنا بتتكلم مع نفس الوركر ونفس مسارات الاستوديو:
   /api/chat (نص/صورة/أخبار)، /api/auth/google، /api/plan، /api/plans،
   /api/upgrade-request، /api/chats. مفيش أي بيانات وهمية في المسار ده.
   أزرار «اختبار سريع» في التصميم لسه محاكاة، ومكتوب عليها كده.
   ========================================================================= */
(function () {
  'use strict';

  var WORKER = 'https://maytark-ai.maytark.workers.dev';
  var SESSION_KEY = 'kino_session';
  var DEVICE_KEY = 'kino_device';
  var GOOGLE_CLIENT_ID = '387154253037-b0qo7u8pe3llb2mfibpc8os8t1ajejkg.apps.googleusercontent.com';
  var RX_NEWS = /(أخبار|اخبار|خبر|آخر تطورات|اخر تطورات|\bnews\b|headlines)/i;

  function token() { try { return localStorage.getItem(SESSION_KEY) || ''; } catch (e) { return ''; } }
  function setToken(t) { try { if (t) localStorage.setItem(SESSION_KEY, t); else localStorage.removeItem(SESSION_KEY); } catch (e) {} }
  function deviceId() {
    try {
      var d = localStorage.getItem(DEVICE_KEY);
      if (!d || !/^[A-Za-z0-9_-]{8,64}$/.test(d)) {
        d = (crypto && crypto.randomUUID) ? crypto.randomUUID().replace(/-/g, '') : (Date.now().toString(36) + Math.random().toString(36).slice(2));
        d = String(d).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
        localStorage.setItem(DEVICE_KEY, d);
      }
      return d;
    } catch (e) { return ''; }
  }
  window.kinoDeviceId = deviceId;
  function headers(extra) {
    var h = Object.assign({}, extra || {});
    var t = token(); if (t) h.Authorization = 'Bearer ' + t;
    var d = deviceId(); if (d) h['X-Kino-Device'] = d;
    return h;
  }
  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  /* ---------------- صورة مرفقة: تصغيرها قبل الإرسال ---------------- */
  var pendingImage = '';
  var pendingAudio = '';
  window.kinoSetAudio = function (dataUrl) { pendingAudio = dataUrl || ''; };
  window.kinoSetImageFile = function (file) {
    if (!file || !/^image\//.test(file.type)) { pendingImage = ''; return Promise.resolve(''); }
    return downscale(file, 1280).then(function (d) { pendingImage = d || ''; return pendingImage; });
  };
  function downscale(file, maxSide) {
    return new Promise(function (resolve) {
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          var w = img.width, h = img.height, m = maxSide || 1280;
          if (Math.max(w, h) > m) { var k = m / Math.max(w, h); w = Math.round(w * k); h = Math.round(h * k); }
          var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
          cv.getContext('2d').drawImage(img, 0, 0, w, h);
          try { resolve(cv.toDataURL('image/jpeg', 0.82)); } catch (e) { resolve(String(fr.result || '')); }
        };
        img.onerror = function () { resolve(''); };
        img.src = String(fr.result || '');
      };
      fr.onerror = function () { resolve(''); };
      fr.readAsDataURL(file);
    });
  }
  document.addEventListener('DOMContentLoaded', function () {
    var input = document.getElementById('realFileInput');
    if (input) {
      input.addEventListener('change', function () {
        var f = input.files && input.files[0];
        if (!f || !/^image\//.test(f.type)) { pendingImage = ''; return; }
        downscale(f, 1280).then(function (d) { pendingImage = d || ''; });
      });
    }
  });

  /* ---------------- النداء الحقيقي للشات ---------------- */
  function readSSE(res, onEvent) {
    var reader = res.body.getReader();
    var dec = new TextDecoder();
    var buf = '';
    return (function pump() {
      return reader.read().then(function (r) {
        if (r.done) return;
        buf += dec.decode(r.value, { stream: true });
        var idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          var chunk = buf.slice(0, idx); buf = buf.slice(idx + 2);
          var lines = chunk.split('\n');
          for (var i = 0; i < lines.length; i++) {
            var line = lines[i];
            if (line.indexOf('data:') !== 0) continue;
            var raw = line.slice(5).trim();
            if (!raw || raw === '[DONE]') continue;
            try { onEvent(JSON.parse(raw)); } catch (e) {}
          }
        }
        return pump();
      });
    })();
  }

  function askOnce(prompt, opts) {
    var body = { user: prompt, stream: true };
    if (opts.image) body.image = opts.image;
    if (opts.audio) body.audio = opts.audio;
    if (!opts.image && RX_NEWS.test(prompt)) body.news = true;
    return fetch(WORKER + '/api/chat', {
      method: 'POST',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body)
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (raw) {
          var j = null; try { j = JSON.parse(raw); } catch (e) {}
          var err = new Error(String((j && j.error) || raw || ('HTTP ' + res.status)).slice(0, 240));
          err.status = res.status; err.code = (j && j.code) || '';
          throw err;
        });
      }
      var acc = '', sources = [], model = '';
      return readSSE(res, function (ev) {
        if (Array.isArray(ev.sources)) sources = ev.sources;
        if (typeof ev.text === 'string' && ev.text) {
          acc = ev.done ? ev.text : (ev.text.indexOf(acc) === 0 ? ev.text : acc + ev.text);
          onPartial(acc);
        }
        if (ev.model) model = ev.model;
      }).then(function () { return { text: acc, sources: sources, model: model }; });
    });
  }

  var onPartial = function () {};

  window.kinoAskReal = function (prompt, files, thinkingId) {
    var kb = window.__kb;
    if (!kb) return Promise.reject(new Error('no state'));
    var image = pendingImage; pendingImage = '';
    var audio = pendingAudio; pendingAudio = '';
    var st = kb.state;

    /* الموديل بيرجّع **نجوم** ماركداون، وكارت التصميم بيعرض النص زي ما هو،
       فبنشيل النجوم بدل ما تظهر حرفياً في الرد. */
    function plain(t) {
      return String(t == null ? '' : t)
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/^#{1,6}\s*/gm, '');
    }

    function paint(text, sources, model) {
      var idx = st.messages.findIndex(function (m) { return m.id === thinkingId; });
      var msg = { id: 'a_' + Date.now(), role: 'assistant', real: { text: plain(text), sources: sources || [], model: model || '', partial: true } };
      if (idx >= 0) st.messages[idx] = msg; else st.messages.push(msg);
      thinkingId = msg.id;
      kb.renderMessages();
    }

    onPartial = function (t) { paint(t, [], ''); };

    /* المهارات: لو فيه مهارة مطابقة Kino بيقراها الأول ويحقنها في الطلب */
    var askFn = (window.KinoSkills && window.KinoSkills.ask) ? window.KinoSkills.ask : askOnce;
    var askOpts = { image: image, audio: audio, onPartial: function (t) { onPartial(t); } };

    return askFn(prompt, askOpts)
      .catch(function (e) {
        if (e && (e.code === 'NEED_SIGN_IN' || e.code === 'BAD_SESSION')) {
          return openSignIn(e.code === 'BAD_SESSION').then(function (ok) {
            if (!ok) throw e;
            return askFn(prompt, askOpts);
          });
        }
        throw e;
      })
      .then(function (r) {
        var raw = String(r.text || '');
        var cut = window.KinoSkills ? window.KinoSkills.extractArtifacts(raw) : { text: raw, artifacts: [] };
        paint(cut.text, r.sources, r.model);
        var idx = st.messages.findIndex(function (m) { return m.id === thinkingId; });
        if (idx >= 0) {
          st.messages[idx].real.partial = false;
          if (cut.artifacts.length) {
            st.messages[idx].real.artifacts = cut.artifacts;
            if (window.KinoSkills) window.KinoSkills.registerSpecs(st.messages[idx].id, cut.artifacts);
          }
          if (r.skill) st.messages[idx].real.skill = r.skill;
        }
        kb.renderMessages();
        saveThread();
        return r;
      })
      .catch(function (e) {
        var msg = 'مفيش رد. ' + plain(String((e && e.message) || e));
        var idx = st.messages.findIndex(function (m) { return m.id === thinkingId; });
        var card = { id: 'a_' + Date.now(), role: 'assistant', real: { text: msg, sources: [], model: '', partial: false } };
        if (idx >= 0) st.messages[idx] = card; else st.messages.push(card);
        kb.renderMessages();
        throw e;
      });
  };

  /* ---------------- حفظ المحادثة على الحساب (نفس مسار الاستوديو) ---------------- */
  function currentChatId() {
    if (!window.kinoChatId) window.kinoChatId = 'c-' + Date.now().toString(36);
    return window.kinoChatId;
  }
  function saveThread() {
    if (!token()) { report('guest'); return; }   /* الزائر محادثته على الجهاز بس */
    var kb = window.__kb; if (!kb) return;
    var list = kb.state.messages.filter(function (m) { return (m.text || (m.real && m.real.text)); })
      .slice(-120)
      .map(function (m) {
        return m.role === 'user'
          ? { role: 'user', text: String(m.text || '').slice(0, 6000) }
          : { role: 'assistant', text: String((m.real && m.real.text) || '').slice(0, 6000), sources: (m.real && m.real.sources) || [] };
      });
    if (!list.length) return;
    var id = currentChatId();
    report('saving');
    fetch(WORKER + '/api/chats', {
      method: 'POST',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ id: id, title: String(list[0].text || 'محادثة').slice(0, 60), messages: list })
    }).then(function (res) {
      return res.json().then(function (j) { return { ok: res.ok && j && j.ok !== false, j: j, status: res.status }; })
        .catch(function () { return { ok: false, j: null, status: res.status }; });
    }).then(function (x) {
      if (x.ok) report('saved', x.j);
      else report('failed', x.j);
    }).catch(function (e) { report('failed', { error: String((e && e.message) || e) }); });
  }
  /* الحالة الحقيقية للحفظ، من رد السيرفر نفسه — مش نص ثابت في الصفحة. */
  function report(kind, data) {
    try {
      document.dispatchEvent(new CustomEvent('kino-save-state', { detail: { kind: kind, data: data || null } }));
    } catch (e) {}
  }

  /* ---------------- كارت الدخول ---------------- */
  var signInPending = null;
  function openSignIn(expired) {
    if (signInPending) return signInPending;
    signInPending = new Promise(function (resolve) {
      var wrap = document.createElement('div');
      wrap.className = 'kb-scrim';
      wrap.setAttribute('dir', 'rtl');
      wrap.innerHTML =
        '<div class="kb-card" role="dialog" aria-modal="true" aria-label="تسجيل الدخول">' +
        '<button class="kb-x" type="button" aria-label="إغلاق">✕</button>' +
        '<img class="kb-logo" src="kino-icon.png" alt="Kino" />' +
        '<h2>أهلًا بيك في كينو</h2>' +
        '<p class="kb-sub">' + (expired ? 'الجلسة انتهت. سجّل تاني ورسالتك هتتبعت لوحدها.' : 'الذكاء الاصطناعي بيتكلف رصيد، عشان كده محتاج حساب. سجّل ورسالتك هتتبعت لوحدها.') + '</p>' +
        '<div class="kb-slot" id="kbSlot"></div>' +
        '<button class="kb-guest" type="button">كمّل من غير حساب (زائر)</button>' +
        '<p class="kb-note">المحادثات اللي اتزامنت مع حسابك بس هي اللي بتظهر على أي جهاز تاني. الزائر: 30 رسالة في اليوم ومحادثته على الجهاز بس.</p>' +
        '<p class="kb-fine">بنستخدم حساب جوجل عشان نعرف إنك إنت. مش بننشر حاجة، ومش بنبعت رسايل لأي حد.</p>' +
        '<p class="kb-err" id="kbErr"></p>' +
        '</div>';
      document.body.appendChild(wrap);
      function close(ok) { if (wrap.parentNode) wrap.remove(); signInPending = null; resolve(ok); }
      wrap.querySelector('.kb-x').addEventListener('click', function () { close(false); });
      wrap.querySelector('.kb-guest').addEventListener('click', function () { close(false); });
      var err = wrap.querySelector('#kbErr');
      var slot = wrap.querySelector('#kbSlot');
      var tries = 0;
      (function paint() {
        tries++;
        if (!(window.google && window.google.accounts && window.google.accounts.id)) {
          if (tries < 30) return setTimeout(paint, 400);
          err.textContent = 'زرار جوجل مش نازل على الصفحة دي. حدّث الصفحة وجرّب تاني.';
          return;
        }
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          auto_select: false,
          cancel_on_tap_outside: false,
          callback: function (resp) {
            if (!resp || !resp.credential) return;
            fetch(WORKER + '/api/auth/google', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ credential: resp.credential })
            }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
              .then(function (x) {
                if (!x.ok || !x.d || x.d.ok === false) throw new Error(String((x.d && x.d.error) || 'فشل الدخول'));
                setToken(x.d.token);
                close(true);
              })
              .catch(function (e) { err.textContent = 'تسجيل الدخول مش راضي يتم: ' + String(e.message || e); });
          }
        });
        try {
          window.google.accounts.id.renderButton(slot, { theme: 'filled_white', size: 'large', text: 'signin_with', shape: 'pill', locale: 'ar', width: 300 });
        } catch (e) { err.textContent = 'زرار جوجل مش راضي ينزل. حدّث الصفحة وجرّب تاني.'; }
      })();
    });
    return signInPending;
  }
  window.kinoOpenSignIn = openSignIn;

  /* ---------------- الباقات: بيانات حقيقية ---------------- */
  var plansCache = null;
  function loadPlans() {
    if (plansCache) return Promise.resolve(plansCache);
    return fetch(WORKER + '/api/plans').then(function (r) { return r.json(); }).then(function (j) {
      plansCache = (j && j.tiers) || [];
      return plansCache;
    });
  }
  var pricesCache = null;
  function loadPrices() {
    if (pricesCache) return Promise.resolve(pricesCache);
    return fetch('/plans/plans.js', { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (t) {
      var out = { currency: 'ج.م', discount: 0.15, plans: {} };
      var cur = /currency:\s*'([^']+)'/.exec(t); if (cur) out.currency = cur[1];
      var dis = /yearlyDiscount:\s*([0-9.]+)/.exec(t); if (dis) out.discount = parseFloat(dis[1]);
      var re = /id:\s*'(\w+)'[\s\S]{0,400}?monthly:\s*(\d+)/g, m;
      while ((m = re.exec(t))) out.plans[m[1]] = Number(m[2]);
      pricesCache = out;
      return out;
    }).catch(function () { return null; });
  }

  function fmt(n) { return (Math.round(n * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }); }

  var renderToken = 0;
  window.kinoRenderPlans = function (mount, yearly) {
    if (!mount) return;
    var myToken = ++renderToken;
    if (!plansCache) mount.innerHTML = '<p class="p-4 text-xs opacity-70">جاري تحميل الباقات الحقيقية…</p>';
    Promise.all([loadPlans(), loadPrices()]).then(function (arr) {
      if (myToken !== renderToken) return;   /* في رسم أحدث شغال، سيب اللي بعده */
      if (!arr[0]) return;
      var tiers = arr[0] || [], pr = arr[1] || { currency: 'ج.م', discount: 0.15, plans: {} };
      var mine = null;
      return fetch(WORKER + '/api/plan', { headers: headers() })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .catch(function () { return { ok: false, d: null }; })
        .then(function (x) {
          if (myToken !== renderToken) return;
          if (x.ok && x.d && x.d.plan) mine = x.d.plan;
          var cards = tiers.map(function (t) {
            var monthly = pr.plans[t.plan];
            var price = (typeof monthly === 'number') ? (yearly ? monthly * (1 - pr.discount) : monthly) : null;
            var active = mine === t.plan;
            var badge = active ? '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#6d011a] text-white">باقتك الحالية</span>' : '';
            var priceHtml = price === null
              ? '<span class="text-sm font-bold opacity-70">السعر من صفحة الباقات</span>'
              : '<span class="text-3xl font-black">' + fmt(price) + '</span><span class="text-xs opacity-70">' + esc(pr.currency) + ' / شهر</span>' +
                (yearly ? '<span class="text-[11px] opacity-70">تُدفع سنويًا: ' + fmt(price * 12) + ' ' + esc(pr.currency) + '</span>' : '');
            return '<div class="rounded-2xl border p-5 flex flex-col justify-between" style="border-color:' + (active ? '#6d011a' : 'var(--border-subtle)') + '; background-color: var(--bg-base);">' +
              '<div><div class="flex items-center justify-between gap-2"><span class="text-lg font-extrabold text-[#6d011a]">كينو ' + esc(t.name) + '</span>' + badge + '</div>' +
              '<div class="mt-1 text-[11px] font-bold opacity-70">' + esc(t.plan) + ' · ' + t.limit + ' رسالة يوميًا · ' + t.liveMinutes + ' دقيقة شاشة حية</div>' +
              '<div class="mt-3 flex flex-col gap-1">' + priceHtml + '</div></div>' +
              (t.plan === 'free'
                ? '<div class="mt-5 w-full py-2.5 rounded-xl text-xs font-extrabold text-center bg-[#6d011a]/10 text-[#6d011a]">مجاني — من غير حساب</div>'
                : '<button type="button" data-request-plan="' + esc(t.plan) + '" class="mt-5 w-full py-2.5 rounded-xl text-xs font-extrabold text-white bg-[#8b1538] hover:bg-[#6d011a] transition">اطلب الترقية</button>') +
              '</div>';
          }).join('');
          mount.innerHTML = '<div class="rounded-3xl border p-6 sm:p-8 shadow-xl" style="background: var(--glass-bg); border-color: var(--border-subtle);">' +
            '<div class="flex flex-wrap items-center justify-between gap-3 mb-5">' +
            '<div><span class="text-xs font-bold px-3 py-1 rounded-full bg-[#6d011a]/15 text-[#6d011a]">باقات كينو الحقيقية</span>' +
            '<h2 class="text-2xl sm:text-3xl font-black mt-2 text-[#6d011a]">الأسعار والحدود</h2></div>' +
            '<div class="inline-flex items-center gap-2 p-1 rounded-xl border" style="border-color: var(--border-subtle);">' +
            '<button id="kbMonthly" type="button" class="px-3 py-1.5 rounded-lg text-xs font-bold ' + (!yearly ? 'bg-[#6d011a] text-white' : '') + '">شهري</button>' +
            '<button id="kbYearly" type="button" class="px-3 py-1.5 rounded-lg text-xs font-bold ' + (yearly ? 'bg-[#6d011a] text-white' : '') + '">سنوي (-' + Math.round(pr.discount * 100) + '%)</button>' +
            '</div></div>' +
            '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">' + cards + '</div>' +
            '<p class="mt-5 text-[11px] leading-relaxed font-semibold text-[#8b1538]">الترقية مش بتتفعّل لوحدها: بتسيب طريقة توصلك، وبيوصلك تفاصيل الدفع، والتفعيل بيتم يدويًا بعد التحويل. مفيش أي دفع على الصفحة دي.</p>' +
            '</div>';
          var bm = mount.querySelector('#kbMonthly'), by = mount.querySelector('#kbYearly');
          if (bm) bm.addEventListener('click', function () { window.kinoRenderPlans(mount, false); });
          if (by) by.addEventListener('click', function () { window.kinoRenderPlans(mount, true); });
          mount.querySelectorAll('[data-request-plan]').forEach(function (b) {
            b.addEventListener('click', function () { requestUpgrade(b.getAttribute('data-request-plan'), yearly ? 'yearly' : 'monthly'); });
          });
        });
    }).catch(function (e) {
      mount.innerHTML = '<p class="p-4 text-xs font-bold text-[#b91c1c]">مش قادر أجيب الباقات دلوقتي: ' + esc(e.message || e) + '</p>';
    });
  };

  function requestUpgrade(plan, cycle) {
    var run = function () {
      var contact = window.prompt('اكتب طريقة توصلك (تليجرام أو إيميل أو رقم) عشان يوصلك تفاصيل الدفع:');
      if (!contact || contact.trim().length < 3) return;
      fetch(WORKER + '/api/upgrade-request', {
        method: 'POST',
        headers: headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ plan: plan, cycle: cycle, contact: contact.trim() })
      }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (x) {
          if (!x.ok || !x.d || x.d.ok === false) throw new Error(String((x.d && x.d.error) || 'الطلب مش راضي يتم'));
          window.alert(x.d.duplicate ? 'الطلب ده متسجل قبل كده، مستني الرد.' : 'تم تسجيل طلب الترقية. هيوصلك تفاصيل الدفع، والتفعيل يدوي بعد التحويل.');
        })
        .catch(function (e) { window.alert('مش راضي يسجل الطلب: ' + String(e.message || e)); });
    };
    if (token()) return run();
    openSignIn(false).then(function (ok) { if (ok) run(); });
  }

  /* ---------------- مودال المصادر الحقيقية ---------------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-real-sources]');
    if (!b) return;
    var kb = window.__kb; if (!kb) return;
    var id = b.getAttribute('data-real-sources');
    var msg = kb.state.messages.filter(function (m) { return m.id === id; })[0];
    var list = (msg && msg.real && msg.real.sources) || [];
    var wrap = document.createElement('div');
    wrap.className = 'kb-scrim';
    wrap.setAttribute('dir', 'rtl');
    wrap.innerHTML = '<div class="kb-card kb-src"><h2>المصادر</h2><div class="kb-srclist">' +
      list.map(function (s, i) {
        var url = String(s.url || '');
        var host = '';
        try { host = new URL(url).hostname; } catch (err) {}
        return '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" class="kb-srcitem">' +
          '<div class="t">[' + (i + 1) + '] ' + esc(s.title || s.source || host || 'مصدر') + '</div>' +
          '<div class="u">' + esc(host || url) + '</div></a>';
      }).join('') + '</div><button class="kb-guest" type="button">إغلاق</button></div>';
    document.body.appendChild(wrap);
    wrap.addEventListener('click', function (ev) { if (ev.target === wrap || ev.target.classList.contains('kb-guest')) wrap.remove(); });
  });
})();

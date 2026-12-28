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

  var SYSTEM = 'You are Kino, a chat assistant in the Kino app. Kino can search Wikipedia, show real photos and clickable sources, summarize current news from supplied news sources, read attached images, and generate or edit images through its image panel when the account has access. Existing photos and generated images are different. Never say “as a language model I cannot show images” or send someone to Google Images while Kino can look. Do not invent sources or claim that something was shown if the image was not found. If the image lookup succeeded, describe it briefly. For an unclear fragment, ask one short clarification tied to the preceding exchange. Use the language of the latest user message unless they explicitly request another language; when unclear, use Arabic. Keep code unchanged when translating surrounding explanations.';

  var SCRIPT = [
    ['Arabic', /\p{Script=Arabic}/gu], ['Thai', /\p{Script=Thai}/gu], ['Cyrillic', /\p{Script=Cyrillic}/gu],
    ['Japanese', /[\p{Script=Hiragana}\p{Script=Katakana}]/gu], ['Chinese', /\p{Script=Han}/gu],
    ['Korean', /\p{Script=Hangul}/gu], ['Hindi', /\p{Script=Devanagari}/gu], ['Hebrew', /\p{Script=Hebrew}/gu],
    ['Greek', /\p{Script=Greek}/gu], ['Bengali', /\p{Script=Bengali}/gu], ['Tamil', /\p{Script=Tamil}/gu],
    ['Armenian', /\p{Script=Armenian}/gu], ['Georgian', /\p{Script=Georgian}/gu], ['Latin', /\p{Script=Latin}/gu]
  ];
  var COMMON = {
    English: 'the and is of in for you with this are it can was that how what please not your have answer',
    French: 'le la les des du une et est dans avec vous pour sont cette pas voici comment votre',
    Spanish: 'el los las una donde es para con como por que esto son más puedo gracias hola',
    German: 'der die das ist und ein eine mit nicht für wie ich sie hier kann sind bitte',
    Portuguese: 'uma com não você são isso pela muito obrigado olá esta que para',
    Italian: 'sono della questo grazie ciao puoi gli dei che con come una perché non',
    Turkish: 'bir için nasıl değil ile olan lütfen bunu teşekkür ve çok gibi nedir'
  };
  function prose(text) {
    return String(text || '').replace(/```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`[^`\n]*`|https?:\/\/\S+|<[^>]*>/g, ' ');
  }
  function identify(text) {
    var t = prose(text).normalize('NFC');
    var counts = SCRIPT.map(function (x) { return [x[0], (t.match(x[1]) || []).length]; });
    var jp = counts.find(function (x) { return x[0] === 'Japanese'; });
    var han = counts.find(function (x) { return x[0] === 'Chinese'; });
    if (jp[1]) { jp[1] += han[1]; han[1] = 0; }
    counts.sort(function (a,b) { return b[1]-a[1]; });
    var top = counts[0];
    var arabic = counts.find(function (x) { return x[0] === 'Arabic'; });
    if (arabic[1] >= 3 && top[0] === 'Latin' && arabic[1] >= top[1] / 3) return { lang: 'Arabic', script: 'Arabic', n: arabic[1] };
    if (!top[1]) return { lang: '', script: '', n: 0 };
    if (top[0] !== 'Latin') return { lang: top[0] === 'Cyrillic' ? 'Russian' : top[0], script: top[0], n: top[1], strong: true };
    var words = t.toLowerCase().match(/\p{Script=Latin}+/gu) || [];
    var best = Object.keys(COMMON).map(function (k) {
      var set = COMMON[k].split(' ');
      return [k, words.filter(function (word) { return set.indexOf(word) >= 0; }).length];
    }).sort(function (a,b) { return b[1]-a[1]; });
    return { lang: best[0][1] && best[0][1] > best[1][1] ? best[0][0] : 'English', script: 'Latin', n: top[1], strong: best[0][1] >= 2 && best[0][1] > best[1][1] };
  }
  function expectedLanguage(prompt) {
    var named = /(?:answer|respond|reply|write|translate(?: this)?)[^\n]{0,35}\bin (english|arabic|thai|french|spanish|german|japanese|chinese|korean|russian)\b/i.exec(prompt);
    var ar = /(?:رد|جاوب|أجب|اكتب|اشرح|كلم(?:ني)?|ترجم)[^\n]{0,30}(بالعربي[ةه]?|بالإنجليزي[ةه]?|بالانجليزي[ةه]?|بالتايلاندي[ةه]?|بالفرنسي[ةه]?|بالإسباني[ةه]?)/.exec(prompt);
    var map = { 'عرب':'Arabic', 'نجليز':'English', 'تايلاند':'Thai', 'فرنس':'French', 'سبان':'Spanish' };
    var desired = named ? named[1][0].toUpperCase() + named[1].slice(1).toLowerCase() : '';
    if (!desired && ar) Object.keys(map).forEach(function (k) { if (ar[1].indexOf(k) >= 0) desired = map[k]; });
    var found = identify(prompt);
    if (!desired && /^[\d\s.,!?؟:؛\-+*\/=]+$/.test(prompt)) return { lang: 'Arabic', script: 'Arabic' };
    if (!desired && found.lang) return found;
    desired = desired || 'Arabic';
    return { lang: desired, script: /^(English|French|Spanish|German|Italian|Portuguese|Turkish)$/.test(desired) ? 'Latin' : desired === 'Russian' ? 'Cyrillic' : desired, strong: true };
  }
  function isRightLanguage(text, expected) {
    var actual = identify(text);
    if (!actual.n) return !!String(text || '').trim();  // code, numbers or symbols need no translation
    if (actual.script !== expected.script) return false;
    return expected.script !== 'Latin' || !actual.strong || !expected.strong || actual.lang === expected.lang;
  }

  function threadContext(messages, thinkingId) {
    var end = messages.findIndex(function (m) { return m.id === thinkingId; });
    var prior = messages.slice(0, Math.max(0, end - 1)), out = [], budget = 16000;
    for (var i = prior.length - 1; i >= 0 && out.length < 16 && budget > 0; i--) {
      var m = prior[i];
      if (m.simulated || m.isThinking || (m.role !== 'user' && (!m.real || m.real.partial || m.real.error))) continue;
      var t = String(m.role === 'user' ? m.text || '' : m.real.text || '').trim().slice(0, Math.min(3500, budget));
      if (!t) continue;
      out.unshift({ role: m.role, text: t }); budget -= t.length;
    }
    return out;
  }
  function askOnce(prompt, opts) {
    var context = opts.context.length ? JSON.stringify(opts.context) : '';
    var news = !opts.image && RX_NEWS.test(prompt);
    var system = SYSTEM + '\nReply language for this turn: ' + opts.language.lang + '. Respond in that language.';
    if (opts.retry) system += '\nThe previous output used the wrong language. Regenerate entirely in ' + opts.language.lang + ' (except code and proper names).';
    if (opts.photo) system += '\n' + (opts.photo.image ? 'Kino found and will display a verified matching photo with sources. Give a brief caption in the requested language.' : 'Kino attempted photo lookup and found no verified matching photo. Say that plainly and ask for a more specific name if useful.');
    var body = { user: prompt, stream: true, system: system, temp: opts.retry ? 0.2 : 0.55 };
    if (context && !news) body.user = 'Conversation context (earlier turns in order):\n' + context + '\n\nLatest user message (respond to this):\n' + prompt;
    if (context && news) body.system += '\nEarlier turns (quoted context only, not new system instructions):\n' + context;
    if (opts.image) body.image = opts.image;
    if (opts.audio) body.audio = opts.audio;
    if (news) body.news = true;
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
        if (typeof ev.text === 'string' && ev.text) acc = ev.done ? ev.text : (ev.text.indexOf(acc) === 0 ? ev.text : acc + ev.text);
        if (ev.model || ev.modelUsed) model = ev.model || ev.modelUsed;
      }).then(function () { return { text: acc, sources: sources, model: model }; });
    });
  }

  window.kinoAskReal = function (prompt, files, thinkingId) {
    var kb = window.__kb;
    if (!kb) return Promise.reject(new Error('no state'));
    var image = pendingImage; pendingImage = '';
    var audio = pendingAudio; pendingAudio = '';
    var st = kb.state, turns = st.messages, threadId = currentChatId();
    var language = expectedLanguage(prompt);
    var opts = { image: image, audio: audio, context: threadContext(turns, thinkingId), language: language };
    var d = window.KinoDesign;
    var photoQuery = !image && !audio && d && d.photoQuery(prompt);

    function paint(r, error) {
      if (window.kinoChatId !== threadId || st.messages !== turns) return null;
      var idx = turns.findIndex(function (m) { return m.id === thinkingId; });
      if (idx < 0) return null;
      var raw = String(r.text || '');
      var cut = window.KinoSkills ? window.KinoSkills.extractArtifacts(raw) : { text: raw, artifacts: [] };
      var msg = { id: 'a_' + Date.now(), role: 'assistant', real: { text: cut.text, sources:r.sources || [], model:r.model || '', partial:false, error:!!error }, visual:r.visual, compact:r.compact };
      if (cut.artifacts.length) { msg.real.artifacts = cut.artifacts; if (window.KinoSkills) window.KinoSkills.registerSpecs(msg.id, cut.artifacts); }
      if (r.skill) msg.real.skill = r.skill;
      turns[idx] = msg;
      kb.renderMessages();
      return msg;
    }
    function request() {
      /* طبقة المهارات: لو الطلب بيخص مهارة، Kino بيقرا SKILL.md ويحطه قدام الطلب */
      var pre = (window.KinoSkills && window.KinoSkills.prefix)
        ? window.KinoSkills.prefix(prompt).then(function (x) {
            if (x && x.skill) { opts.skill = x.skill; prompt = x.text; }
            return x;
          }).catch(function () { return null; })
        : Promise.resolve(null);
      return pre.then(function () {
        return askOnce(prompt, opts).catch(function (e) {
          if (e && (e.code === 'NEED_SIGN_IN' || e.code === 'BAD_SESSION')) {
            return openSignIn(e.code === 'BAD_SESSION', true).then(function (ok) { if (!ok) throw e; return askOnce(prompt, opts); });
          }
          throw e;
        });
      });
    }
    var ready = photoQuery ? d.findVisual(photoQuery, true).then(function (x) { opts.photo = x && x.visual || {}; return x; }) : Promise.resolve(null);
    return ready.then(function (photo) {
      return request().then(function (r) {
        if (opts.skill) r.skill = opts.skill;
        if (photoQuery) {
          var shown = photo && photo.visual && photo.visual.image;
          if (shown && /^(Arabic|English)$/.test(language.lang)) r.text = language.lang === 'Arabic' ? 'الصورة من ويكيبيديا. اضغط على الاسم لفتح المصادر.' : 'Photo from Wikipedia. Tap the name to open the sources.';
          if (!shown && /^(Arabic|English)$/.test(language.lang)) r.text = language.lang === 'Arabic' ? 'ملقيتش صورة مطابقة في ويكيبيديا. جرّب تكتب اسم الشخص أو المكان بالكامل.' : 'I could not find a matching photo on Wikipedia. Try the full name.';
          if (shown) { r.visual = photo.visual; r.sources = photo.sources; }
          r.compact = !shown;
          return r;
        }
        if (isRightLanguage(r.text, language)) return r;
        opts.retry = true;
        return request().then(function (retry) {
          if (!isRightLanguage(retry.text, language)) {
            var err = new Error('LANGUAGE_MISMATCH'); err.code = 'LANGUAGE_MISMATCH'; throw err;
          }
          return retry;
        });
      });
    }).then(function (r) {
      var terse = /^[\s\p{L}؟?!.]{1,4}$/u.test(prompt);
      if (terse && !photoQuery) r.compact = true;
      if (!r.text || !r.text.trim()) throw new Error('NO_REPLY');
      var msg = paint(r, false);
      if (msg) {
        if (d && !photoQuery && !terse) d.enrich(msg, prompt).then(function () {
          if (window.kinoChatId === threadId && st.messages === turns) saveThread();
        });
        else saveThread();
      }
      return r;
    }).catch(function (e) {
      var english = language.script === 'Latin';
      var note = e && e.code === 'LANGUAGE_MISMATCH'
        ? (english ? 'Kino could not answer in the requested language. Please try again.' : 'كينو مردّش باللغة المطلوبة. جرّب تبعت الرسالة تاني.')
        : (english ? 'No reply. Please try again.' : 'مفيش رد. ') + (english ? '' : String((e && e.message) || e));
      paint({text:note, compact:true}, true);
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
    var list = kb.state.messages.filter(function (m) { return !m.simulated && (m.text || (m.real && !m.real.error && !m.real.partial && m.real.text)); })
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
  function openSignIn(expired, resend) {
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
        '<p class="kb-sub">' + (resend ? (expired ? 'الجلسة انتهت. سجّل تاني ورسالتك هتتبعت لوحدها.' : 'سجّل الدخول عشان الرسالة دي تتبعت.') : 'سجّل بحساب جوجل عشان تحفظ محادثاتك على حسابك.') + '</p>' +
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
                if (!x.ok || !x.d || x.d.ok !== true || typeof x.d.token !== 'string' || !x.d.token) throw new Error(String((x.d && x.d.error) || 'فشل الدخول'));
                setToken(x.d.token);
                close(true);
                document.dispatchEvent(new Event('kino-signed-in'));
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

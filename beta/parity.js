/* =========================================================================
   Kino Beta — طبقة التكافؤ
   حالة الحساب الحقيقية · سجل المحادثات · المايك والكاميرا ومشاركة الشاشة
   كلها على نفس الوركر ونفس المسارات اللي الاستوديو بيستخدمها:
   /api/plan، /api/profile، /api/auth/me، /api/chats، /api/live/beat، /api/live/frame
   مفيش حاجة هنا وهمية، ومفيش توكن جلسة بيتنسخ من مكان لمكان.
   ========================================================================= */
(function () {
  'use strict';

  var WORKER = 'https://maytark-ai.maytark.workers.dev';
  var SESSION_KEY = 'kino_session';
  var DEVICE_KEY = 'kino_device';

  function token() { try { return localStorage.getItem(SESSION_KEY) || ''; } catch (e) { return ''; } }
  function deviceId() {
    /* نفس معرّف الجهاز اللي المحرّك بيولّده ويبعته — مفيش معرّف تاني */
    try {
      if (window.kinoDeviceId) {
        var made = String(window.kinoDeviceId() || '');
        if (made) return made;
      }
    } catch (e) {}
    try {
      var d = localStorage.getItem(DEVICE_KEY);
      if (!d || !/^[A-Za-z0-9_-]{8,64}$/.test(d)) return '';
      return d;
    } catch (e) { return ''; }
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
  function kb() { return window.__kb || null; }

  /* =======================================================================
     1) حالة الحساب الحقيقية: الباقة، العدّاد، وقت الشاشة، مين مسجّل
     ======================================================================= */
  var PLAN_AR = { free: 'مجاني', plus: 'بلس', pro: 'برو', max: 'ماكس', guest: 'زائر' };
  var acct = { plan: '', used: 0, limit: 0, liveLeft: 0, liveLimit: 0, guest: true, name: '', email: '', loaded: false, expired: false };

  function paintAccount() {
    var el = $('kbAccountStrip');
    if (!el || !acct.loaded) return;
    var who = acct.expired ? 'الجلسة مش صالحة — زائر' : acct.guest ? 'زائر — من غير حساب' : (acct.name || acct.email || 'حساب مسجّل');
    var chips = [
      '<span class="kb-chip kb-chip-who">' + esc(who) + '</span>',
      '<span class="kb-chip">باقة ' + esc(PLAN_AR[acct.plan] || acct.plan || '—') + '</span>',
      '<span class="kb-chip">' + acct.used + '/' + acct.limit + ' رسالة النهارده</span>'
    ];
    if (acct.liveLimit) chips.push('<span class="kb-chip">شاشة حية: فاضل ' + Math.floor(acct.liveLeft / 60) + ' دقيقة</span>');
    el.innerHTML = chips.join('');
    el.hidden = false;

    /* اسم الحساب الحقيقي في شاشة الترحيب بدل «زائر تجريبي» */
    if (!acct.guest && acct.name) {
      ['welcomeUserName', 'updatesUserName'].forEach(function (id) {
        var n = $(id); if (n) n.textContent = acct.name;
      });
    }
  }

  function refreshAccount() {
    return fetch(WORKER + '/api/plan', { headers: headers(), cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || j.ok !== true) return null;
        acct.plan = j.plan || ''; acct.used = Number(j.used || 0); acct.limit = Number(j.limit || 0);
        acct.liveLeft = Number(j.live_left_secs || 0); acct.liveLimit = Number(j.live_limit || 0);
        acct.guest = !!j.guest; acct.loaded = true;
        paintAccount();
        if (acct.guest) return null;
        return fetch(WORKER + '/api/profile', { headers: headers(), cache: 'no-store' })
          .then(function (r) { return r.json(); })
          .then(function (p) {
            var pr = (p && p.profile) || {};
            acct.name = String(pr.name || '').trim();
            acct.email = String(pr.email || acct.email || '').trim();
            paintAccount();
          }).catch(function () {});
      })
      .catch(function () { return null; });
  }
  window.kinoRefreshAccount = refreshAccount;

  /* =======================================================================
     2) سجل المحادثات: نفس الجدول اللي الاستوديو بيكتب فيه
     ======================================================================= */
  function fmtWhen(ms) {
    var n = Number(ms || 0);
    if (!n) return '';
    var d = new Date(n), now = new Date();
    var sameDay = d.toDateString() === now.toDateString();
    try {
      return sameDay
        ? d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
        : d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });
    } catch (e) { return ''; }
  }

  function scrim(inner) {
    var wrap = document.createElement('div');
    wrap.className = 'kb-scrim';
    wrap.setAttribute('dir', 'rtl');
    wrap.innerHTML = '<div class="kb-card kb-hist">' + inner + '</div>';
    document.body.appendChild(wrap);
    wrap.addEventListener('click', function (e) {
      if (e.target === wrap || (e.target.closest && e.target.closest('[data-kb-close]'))) wrap.remove();
    });
    return wrap;
  }

  function openHistory() {
    if (!token()) {
      var local = readLocalThread();
      var localRow = local
        ? '<div class="kb-histrow" data-chat-id="__local"><button class="kb-histopen" type="button">' +
            '<span class="kb-histtitle">' + esc(String((local.messages[0] && local.messages[0].text) || 'المحادثة الحالية').slice(0, 60)) + '</span>' +
            '<span class="kb-histmeta">' + esc(fmtWhen(local.at)) + ' · على الجهاز بس</span></button></div>'
        : '';
      scrim('<h2>السجل</h2><p class="kb-sub">' +
        (local ? 'المحادثة اللي على الجهاز دلوقتي: ' : 'مفيش محادثات محفوظة على الجهاز دلوقتي. ') +
        'الزائر محادثته على الجهاز بس ومابتظهرش على أي جهاز تاني. سجّل دخول بجوجل عشان السجل يبقى في حسابك.</p>' +
        localRow +
        '<button class="kb-guest" type="button" data-kb-signin>سجّل دخول بجوجل</button>' +
        '<button class="kb-guest" type="button" data-kb-close>إغلاق</button>');
      var b = document.querySelector('[data-kb-signin]');
      if (b) b.addEventListener('click', function () {
        var w = b.closest('.kb-scrim'); if (w) w.remove();
        if (window.kinoOpenSignIn) window.kinoOpenSignIn(false).then(function (ok) {
          if (ok) { acct.expired = false; checkSession(); refreshAccount(); openHistory(); }
        });
      });
      return;
    }
    var wrap = scrim('<div class="kb-hist-head"><h2>محادثاتك</h2><button class="kb-x" type="button" data-kb-close aria-label="إغلاق">✕</button></div>' +
      '<div id="kbHistList" class="kb-histlist"><p class="kb-sub">جاري التحميل…</p></div>');
    var list = wrap.querySelector('#kbHistList');
    fetch(WORKER + '/api/chats', { headers: headers(), cache: 'no-store' })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j, status: r.status }; }); })
      .then(function (x) {
        if (!x.ok || !x.j || x.j.ok === false) {
          list.innerHTML = '<p class="kb-sub kb-err">مش قادر أجيب السجل: ' + esc((x.j && x.j.error) || ('HTTP ' + x.status)) + '</p>';
          return;
        }
        var chats = x.j.chats || [];
        if (!chats.length) {
          list.innerHTML = '<p class="kb-sub">مفيش محادثات محفوظة على الحساب ده لسه.</p>';
          return;
        }
        list.innerHTML = chats.map(function (c) {
          return '<div class="kb-histrow" data-chat-id="' + esc(c.id) + '">' +
            '<button class="kb-histopen" type="button">' +
            '<span class="kb-histtitle">' + esc(String(c.title || 'محادثة').slice(0, 70)) + '</span>' +
            '<span class="kb-histmeta">' + esc(fmtWhen(c.updated_at)) + ' · ' + Number(c.count || 0) + ' رسالة</span>' +
            '</button>' +
            '<button class="kb-histdel" type="button" title="امسح المحادثة" aria-label="امسح المحادثة">🗑</button>' +
            '</div>';
        }).join('');
        list.querySelectorAll('.kb-histopen').forEach(function (b) {
          b.addEventListener('click', function () {
            var row = b.closest('[data-chat-id]');
            loadChat(row.getAttribute('data-chat-id'), wrap);
          });
        });
        list.querySelectorAll('.kb-histdel').forEach(function (b) {
          b.addEventListener('click', function () {
            var row = b.closest('[data-chat-id]');
            var id = row.getAttribute('data-chat-id');
            if (!window.confirm('تمسح المحادثة دي من حسابك؟')) return;
            fetch(WORKER + '/api/chats/' + encodeURIComponent(id), { method: 'DELETE', headers: headers() })
              .then(function (r) { return r.json(); })
              .then(function (j) {
                if (!j || j.ok === false) throw new Error((j && j.error) || 'مش راضي يمسح');
                row.remove();
              })
              .catch(function (e) { window.alert('مش راضي يمسح: ' + String(e.message || e)); });
          });
        });
      })
      .catch(function (e) {
        list.innerHTML = '<p class="kb-sub kb-err">الشبكة وقعت: ' + esc(String(e.message || e)) + '</p>';
      });
  }

  function loadChat(id, wrap) {
    fetch(WORKER + '/api/chats/' + encodeURIComponent(id), { headers: headers(), cache: 'no-store' })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j, status: r.status }; }); })
      .then(function (x) {
        var chat = x.ok && x.j && x.j.chat;
        if (!chat || !Array.isArray(chat.messages)) throw new Error((x.j && x.j.error) || 'المحادثة مش موجودة');
        var k = kb(); if (!k) return;
        window.kinoChatId = id;
        k.state.messages = chat.messages.map(function (m, i) {
          if (m.role === 'user') return { id: 'h_u_' + i, role: 'user', text: String(m.text || '') };
          return {
            id: 'h_a_' + i, role: 'assistant',
            real: { text: String(m.text || ''), sources: Array.isArray(m.sources) ? m.sources : [], model: String(m.model || ''), partial: false }
          };
        });
        k.state.activeSection = 'chat';
        if (typeof window.kinoShowChat === 'function') window.kinoShowChat();
        k.renderMessages();
        if (wrap) wrap.remove();
        showSaveState('loaded');
        refreshAccount();
      })
      .catch(function (e) { window.alert('مش راضي يفتح المحادثة: ' + String(e.message || e)); });
  }

  /* حالة الحفظ الحقيقية، جاية من رد السيرفر (engine.js بيبعت الحدث ده) */
  var SAVE_TEXT = {
    guest: 'زائر: المحادثة دي على الجهاز بس ومش بتتحفظ في حساب.',
    signed: 'مسجّل: المحادثة بتتحفظ في حسابك بعد كل رد.',
    expired: 'الجلسة انتهت. مش هتتحفظ لحد ما تسجّل دخول تاني.',
    saving: 'بيتحفظ في حسابك…',
    saved: 'اتحفظت في حسابك ✓',
    loaded: 'محادثة محفوظة من حسابك.',
    failed: 'ماتحفظتش في حسابك.'
  };
  /* الجلسة الحقيقية: /api/auth/me هي اللي بتقول مسجّل ولا لأ. مفيش تخمين من وجود توكن. */
  function checkSession() {
    return fetch(WORKER + '/api/auth/me', { headers: headers(), cache: 'no-store' })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (x.ok && x.j && x.j.ok) {
          acct.expired = false;
          acct.email = String(x.j.email || acct.email || '');
          showSaveState('signed');
        } else {
          acct.expired = true;
          showSaveState('expired');
        }
        paintAccount();
        return x.ok;
      })
      .catch(function () { return false; });
  }
  window.kinoCheckSession = checkSession;

  function showSaveState(kind, data) {
    var el = $('kbSaveLine');
    if (!el) return;
    var text = SAVE_TEXT[kind] || '';
    if (kind === 'failed' && data && (data.error || data.code)) {
      text += ' السبب: ' + String(data.error || data.code).slice(0, 140);
    }
    el.textContent = text;
    el.hidden = !text;
    el.className = 'kb-saveline' + (kind === 'failed' ? ' bad' : kind === 'saved' ? ' good' : '');
  }
  document.addEventListener('kino-save-state', function (e) {
    var d = e.detail || {};
    showSaveState(d.kind, d.data);
    if (d.kind === 'saved' || d.kind === 'guest') { saveLocalThread(); refreshAccount(); }
  });

  /* =======================================================================
     2.5) نسخة على الجهاز: نفس سلوك الاستوديو — المحادثة مابتضيعش لو الصفحة اتحدثت
     ======================================================================= */
  var LOCAL_KEY = 'kino_beta_thread';

  function saveLocalThread() {
    var k = kb(); if (!k) return;
    try {
      var msgs = k.state.messages.filter(function (m) {
        return (m.text && String(m.text).trim()) || (m.real && String(m.real.text || '').trim());
      }).slice(-60).map(function (m) {
        if (m.role === 'user') return { role: 'user', text: String(m.text || '').slice(0, 4000) };
        return {
          role: 'assistant',
          text: String((m.real && m.real.text) || '').slice(0, 4000),
          sources: ((m.real && m.real.sources) || []).slice(0, 8).map(function (x) {
            return { title: String((x && x.title) || ''), url: String((x && x.url) || '') };
          })
        };
      });
      if (!msgs.length) return;
      localStorage.setItem(LOCAL_KEY, JSON.stringify({ id: window.kinoChatId || '', at: Date.now(), messages: msgs }));
    } catch (e) { /* المساحة اتملت: مش هنكسر الصفحة */ }
  }

  function readLocalThread() {
    try {
      var raw = localStorage.getItem(LOCAL_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || !Array.isArray(o.messages) || !o.messages.length) return null;
      return o;
    } catch (e) { return null; }
  }

  function restoreLocalThread() {
    var o = readLocalThread();
    if (!o) return false;
    var k = kb(); if (!k) return false;
    if (k.state.messages.length) return false;   /* في محادثة شغالة بالفعل */
    if (o.id) window.kinoChatId = o.id;
    k.state.messages = o.messages.map(function (m, i) {
      if (m.role === 'user') return { id: 'l_u_' + i, role: 'user', text: String(m.text || '') };
      return {
        id: 'l_a_' + i, role: 'assistant',
        real: { text: String(m.text || ''), sources: Array.isArray(m.sources) ? m.sources : [], model: '', partial: false }
      };
    });
    k.renderMessages();
    return true;
  }

  /* =======================================================================
     3) المايك: تسجيل PCM وتحويله WAV، ونفس مسار /api/chat
     ======================================================================= */
  var rec = { on: false, ctx: null, stream: null, node: null, buf: [], t0: 0, timer: null };

  function wavFromChunks(chunks, rate) {
    var total = chunks.reduce(function (n, c) { return n + c.length; }, 0);
    if (!total) return '';
    var all = new Float32Array(total), off = 0;
    chunks.forEach(function (c) { all.set(c, off); off += c.length; });
    var target = 16000, ratio = rate / target;
    var n = Math.max(1, Math.floor(all.length / ratio));
    var pcm = new Int16Array(n);
    for (var i = 0; i < n; i++) {
      var s = all[Math.floor(i * ratio)] || 0;
      s = Math.max(-1, Math.min(1, s));
      pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    var ab = new ArrayBuffer(44 + n * 2), dv = new DataView(ab);
    var ws = function (o, str) { for (var i2 = 0; i2 < str.length; i2++) dv.setUint8(o + i2, str.charCodeAt(i2)); };
    ws(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); ws(8, 'WAVE'); ws(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, target, true); dv.setUint32(28, target * 2, true);
    dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    ws(36, 'data'); dv.setUint32(40, n * 2, true);
    new Int16Array(ab, 44).set(pcm);
    var bytes = new Uint8Array(ab), bin = '';
    for (var j = 0; j < bytes.length; j += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(j, j + 8192));
    return 'data:audio/wav;base64,' + btoa(bin);
  }

  function paintMic() {
    var b = $('kbMicBtn');
    if (!b) return;
    b.classList.toggle('kb-on', rec.on);
    b.setAttribute('aria-label', rec.on ? 'وقف التسجيل' : 'سجّل رسالة صوتية');
    b.title = rec.on ? 'وقف التسجيل (' + Math.floor((Date.now() - rec.t0) / 1000) + ' ث)' : 'رسالة صوتية';
  }

  function micStart() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      window.alert('المتصفح ده مش بيدعم التسجيل.');
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      var ctx = new Ctx();
      var src = ctx.createMediaStreamSource(stream);
      var node = ctx.createScriptProcessor(4096, 1, 1);
      var mute = ctx.createGain(); mute.gain.value = 0;
      rec.on = true; rec.ctx = ctx; rec.stream = stream; rec.node = node; rec.buf = []; rec.t0 = Date.now();
      node.onaudioprocess = function (e) { if (rec.on) rec.buf.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
      src.connect(node); node.connect(mute); mute.connect(ctx.destination);
      rec.timer = setInterval(function () { paintMic(); if (Date.now() - rec.t0 > 60000) micStop(); }, 400);
      paintMic();
    }).catch(function () { window.alert('محتاج إذن الميكروفون عشان تسجل.'); });
  }

  function micStop() {
    if (!rec.on) return;
    rec.on = false;
    clearInterval(rec.timer);
    try { rec.node.disconnect(); } catch (e) {}
    try { rec.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    var rate = rec.ctx ? rec.ctx.sampleRate : 44100;
    try { rec.ctx.close(); } catch (e) {}
    var wav = wavFromChunks(rec.buf, rate);
    rec.buf = [];
    paintMic();
    if (!wav) { window.alert('مفيش صوت اتسجل.'); return; }
    if (window.kinoSetAudio) window.kinoSetAudio(wav);
    var k = kb();
    if (k && !k.textarea.value.trim()) {
      k.textarea.value = 'رسالة صوتية';
      k.textarea.dispatchEvent(new Event('input'));
    }
    if (k) k.sendBtn.click();
  }

  /* =======================================================================
     4) الكاميرا: صورة من الكاميرا على نفس مسار الصور
     ======================================================================= */
  function onCameraFile(file) {
    if (!file) return;
    if (!window.kinoSetImageFile) return;
    window.kinoSetImageFile(file).then(function (data) {
      if (!data) { window.alert('الصورة مش مقروءة.'); return; }
      var k = kb(); if (!k) return;
      k.state.attachments.push({ name: file.name || 'صورة من الكاميرا', size: file.size });
      k.renderAttachments();
      k.updateSendButtonState();
    });
  }

  /* =======================================================================
     5) مشاركة الشاشة: /api/live/beat + /api/live/frame (نفس بوابات السيرفر)
     ======================================================================= */
  var LIVE_GAP = 4000;
  var live = { on: false, stream: null, video: null, canvas: null, timer: null, beat: null, busy: false, last: '', lastAt: 0, left: 0, limit: 0 };

  var speakOn = true;
  try { speakOn = localStorage.getItem('kino_voice') !== '0'; } catch (e) { speakOn = true; }

  function speakOut(text) {
    if (!speakOn || !window.speechSynthesis) return;
    var t = String(text || '').replace(/[*_`#>]/g, ' ').trim();
    if (!t) return;
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(t.slice(0, 400));
      u.lang = 'ar-EG';
      var vs = window.speechSynthesis.getVoices() || [];
      for (var i = 0; i < vs.length; i++) {
        if (/^ar/i.test(vs[i].lang)) { u.voice = vs[i]; break; }
      }
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }

  /* «اسمعني»: تحويل الكلام لنص في المتصفح (زي الاستوديو) — مش بيتبعت صوت للسيرفر */
  var listen = null;
  function listenStart() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { window.alert('المتصفح ده مش بيدعم تحويل الكلام لنص. استخدم زرار المايك.'); return; }
    if (listen) return;
    var r = new SR();
    r.lang = 'ar-EG'; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
    r.onresult = function (ev) {
      var fin = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) if (ev.results[i].isFinal) fin += ev.results[i][0].transcript;
      fin = fin.trim();
      if (!fin) return;
      var k = kb(); if (!k) return;
      k.textarea.value = (k.textarea.value ? k.textarea.value.replace(/\s+$/, '') + ' ' : '') + fin;
      k.textarea.dispatchEvent(new Event('input'));
    };
    r.onerror = function () {};
    r.onend = function () { if (listen === r) { listen = null; paintLiveBar(); } };
    try { r.start(); listen = r; } catch (e) { listen = null; }
    paintLiveBar();
  }
  function listenStop() {
    if (!listen) return;
    try { listen.stop(); } catch (e) {}
    listen = null;
    paintLiveBar();
  }

  function liveBar(show, html) {
    var bar = $('kbLiveBar');
    if (!bar) return;
    bar.hidden = !show;
    document.body.classList.toggle('kb-live-open', !!show);
    if (html != null) bar.innerHTML = html;
  }
  function paintLiveBar(caption) {
    if (!live.on) return;
    var left = Math.max(0, Math.floor(live.left / 60));
    liveBar(true,
      '<div class="kb-live-in"><span class="kb-live-dot"></span><span class="kb-live-t">مشاركة الشاشة شغالة · فاضل ' + left + ' دقيقة</span>' +
      '<span class="kb-live-btns">' +
        '<button type="button" class="kb-live-mini' + (listen ? ' on' : '') + '" data-kb-listen>' + (listen ? 'بيسمعك' : 'اسمعني') + '</button>' +
        '<button type="button" class="kb-live-mini' + (speakOn ? '' : ' on') + '" data-kb-mute>' + (speakOn ? 'اكتم الصوت' : 'شغّل الصوت') + '</button>' +
        '<button type="button" class="kb-live-stop" data-kb-livestop>وقف</button>' +
      '</span></div>' +
      (caption ? '<div class="kb-live-cap">' + esc(String(caption).slice(0, 200)) + '</div>' : ''));
    var b = document.querySelector('[data-kb-livestop]');
    if (b) b.addEventListener('click', function () { listenStop(); liveStop('وقفت مشاركة الشاشة.'); });
    var lm = document.querySelector('[data-kb-listen]');
    if (lm) lm.addEventListener('click', function () { if (listen) listenStop(); else listenStart(); });
    var mu = document.querySelector('[data-kb-mute]');
    if (mu) mu.addEventListener('click', function () {
      speakOn = !speakOn;
      try { localStorage.setItem('kino_voice', speakOn ? '1' : '0'); } catch (e) {}
      if (!speakOn) { try { window.speechSynthesis.cancel(); } catch (e) {} }
      paintLiveBar();
    });
  }

  function liveStop(note) {
    if (!live.on && !note) return;
    live.on = false;
    clearInterval(live.timer); clearInterval(live.beat);
    try { live.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    live.stream = null; live.video = null;
    listenStop();
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {}
    liveBar(false);
    if (note) liveBar(true, '<div class="kb-live-in"><span class="kb-live-t">' + esc(note) + '</span><button type="button" class="kb-live-stop" data-kb-liveclose>تم</button></div>');
    var c = document.querySelector('[data-kb-liveclose]');
    if (c) c.addEventListener('click', function () { liveBar(false); });
    var btn = $('kbScreenBtn'); if (btn) btn.classList.remove('kb-on');
  }

  function liveOutOfTime() {
    liveStop('');
    liveBar(true, '<div class="kb-live-in kb-live-out"><span class="kb-live-t">خلص وقت الشاشة الحية بتاع النهارده، فوقفت التصوير.</span><button type="button" class="kb-live-stop" data-kb-liveclose>تم</button></div>');
    var c = document.querySelector('[data-kb-liveclose]');
    if (c) c.addEventListener('click', function () { liveBar(false); });
    refreshAccount();
  }

  function liveBeat(first) {
    var secs = first ? 0 : 15;
    return fetch(WORKER + '/api/live/beat', { method: 'POST', headers: headers({ 'Content-Type': 'application/json' }), body: JSON.stringify({ secs: secs }) })
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, j: j }; }); })
      .then(function (x) {
        if (x.status === 429 && x.j && x.j.code === 'LIVE_LIMIT') { liveOutOfTime(); return; }
        if (x.j && x.j.ok) {
          if (typeof x.j.live_left_secs === 'number') live.left = x.j.live_left_secs;
          if (typeof x.j.live_limit === 'number') live.limit = x.j.live_limit;
          paintLiveBar();
        }
      })
      .catch(function () {});
  }

  function liveSend(dataUrl) {
    live.busy = true;
    fetch(WORKER + '/api/live/frame', {
      method: 'POST',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ user: 'دي لقطة من شاشتي دلوقتي. في سطر أو اتنين بس: أهم حاجة عليها، أو أي مشكلة باينة.', image: dataUrl, stream: false, maxTokens: 160 })
    }).then(function (r) { return r.json().then(function (j) { return { status: r.status, j: j }; }); })
      .then(function (x) {
        if (x.status >= 400) {
          if (x.j && x.j.code === 'LIVE_LIMIT') return liveOutOfTime();
          if (x.status === 401) return liveStop('محتاج تسجيل دخول عشان أبعت الفريمات.');
          return;
        }
        if (x.j && typeof x.j.live_left_secs === 'number') { live.left = x.j.live_left_secs; paintLiveBar(); }
        var text = String((x.j && x.j.text) || '').trim();
        if (!text) return;
        paintLiveBar(text);
        speakOut(text);
        var k = kb(); if (!k) return;
        k.state.messages.push({
          id: 'a_' + Date.now(), role: 'assistant',
          real: { text: 'على شاشتك: ' + text, sources: [], model: '', partial: false, live: true }
        });
        k.renderMessages();
      })
      .catch(function () {})
      .then(function () { live.busy = false; });
  }

  function liveTick() {
    if (!live.on || live.busy) return;
    var v = live.video, cv = live.canvas;
    if (!v || !cv || !v.videoWidth) return;
    var ctx = cv.getContext('2d');
    cv.height = Math.max(144, Math.round(cv.width * v.videoHeight / v.videoWidth));
    ctx.drawImage(v, 0, 0, cv.width, cv.height);
    var now = Date.now();
    if (now - live.lastAt < LIVE_GAP) return;
    live.lastAt = now;
    liveSend(cv.toDataURL('image/jpeg', 0.6));
  }

  function liveStart() {
    if (live.on) { liveStop('وقفت مشاركة الشاشة.'); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      window.alert('مشاركة الشاشة شغالة على الكمبيوتر بس (كروم أو إيدج). متصفح الموبايل مش بيدعمها.');
      return;
    }
    navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 2 }, audio: false }).then(function (stream) {
      live.on = true; live.stream = stream; live.last = ''; live.lastAt = 0; live.busy = false;
      var v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.srcObject = stream;
      var cv = document.createElement('canvas'); cv.width = 384; cv.height = 216;
      live.video = v; live.canvas = cv;
      var track = stream.getVideoTracks()[0];
      if (track) track.addEventListener('ended', function () { liveStop('وقفت مشاركة الشاشة.'); });
      var btn = $('kbScreenBtn'); if (btn) btn.classList.add('kb-on');
      return v.play().catch(function () {}).then(function () {
        paintLiveBar('باصص على شاشتك…');
        liveBeat(true);
        live.beat = setInterval(function () { if (live.on) liveBeat(false); }, 15000);
        live.timer = setInterval(liveTick, 1500);
      });
    }).catch(function () { /* قفل نافذة الاختيار: مفيش حاجة تحصل */ });
  }

  /* =======================================================================
     6) تركيب الأزرار والشرائط في صفحة التصميم
     ======================================================================= */
  function wire() {
    var micBtn = $('kbMicBtn');
    if (micBtn) micBtn.addEventListener('click', function () { if (rec.on) micStop(); else micStart(); });

    var camBtn = $('kbCamBtn'), camInput = $('kbCamInput');
    if (camBtn && camInput) {
      camBtn.addEventListener('click', function () { camInput.click(); });
      camInput.addEventListener('change', function () {
        var f = camInput.files && camInput.files[0];
        var copy = f;
        setTimeout(function () { camInput.value = ''; }, 0);
        onCameraFile(copy);
      });
    }

    var screenBtn = $('kbScreenBtn');
    if (screenBtn) screenBtn.addEventListener('click', liveStart);

    var histBtn = $('kbHistoryBtn');
    if (histBtn) histBtn.addEventListener('click', openHistory);

    /* «محادثة جديدة» بتفتح محادثة جديدة على الحساب كمان، مش بس في الشاشة */
    var newChat = $('newChatBtn');
    if (newChat) newChat.addEventListener('click', function () {
      window.kinoChatId = 'c-' + Date.now().toString(36);
      try { localStorage.removeItem(LOCAL_KEY); } catch (e) {}
      if (!token()) showSaveState('guest');
      else if (acct.expired) showSaveState('expired');
      else showSaveState('signed');
      refreshAccount();
    });

    var brand = $('brandHomeBtn');
    if (brand) brand.addEventListener('click', function () { setTimeout(refreshAccount, 50); });

    ['welcomeViewBtn', 'updatesViewBtn', 'pricingViewBtn'].forEach(function (id) {
      var b = $(id);
      if (b) b.addEventListener('click', function () { setTimeout(refreshAccount, 50); });
    });

    restoreLocalThread();
    refreshAccount();
    if (!token()) showSaveState('guest');
    else checkSession();
  }

  /* المحرّك والتصميم بيتركبوا في ملفات منفصلة، فلازم نستنى بعدهم كلهم:
     سكريبتات defer بتشتغل وdocument في حالة interactive، يعني __kb لسه مش موجود. */
  if (document.readyState === 'complete') setTimeout(wire, 0);
  else document.addEventListener('DOMContentLoaded', function () { setTimeout(wire, 0); });
})();

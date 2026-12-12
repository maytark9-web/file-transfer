/* الشكل بتاع إبراهيم: بيوصّل السايدبار والتوب بار والكبسولات بالمنطق اللي في app.js.
   مابيلمسش المنطق نفسه: بيستخدم store و renderChat و save اللي app.js بيعرّفهم. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------- السايدبار ---------- */
  var sb = $('#sidebar'), scrim = $('#scrim');
  function openSb() { if (sb) sb.classList.add('open'); if (scrim) scrim.classList.add('open'); }
  function closeSb() { if (sb) sb.classList.remove('open'); if (scrim) scrim.classList.remove('open'); }
  if ($('#menuBtn')) $('#menuBtn').addEventListener('click', openSb);
  if ($('#closeSbBtn')) $('#closeSbBtn').addEventListener('click', closeSb);
  if (scrim) scrim.addEventListener('click', closeSb);

  /* ---------- التابات ---------- */
  function showView(id) {
    $$('.tab-btn').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.view === id)); });
    $$('.view').forEach(function (v) { v.classList.toggle('active', v.id === id); });
  }
  $$('.tab-btn').forEach(function (b) {
    b.addEventListener('click', function () { showView(b.dataset.view); closeSb(); });
  });
  if ($('#profileBtn')) $('#profileBtn').addEventListener('click', async function () { closeSb(); var t=''; try{t=localStorage.getItem('kino_session')||'';}catch(e){} if(!t){ if(typeof requireSignIn==='function') await requireSignIn(false); return; } var st=kinoStore(); say('حسابك: '+(st&&st.name?st.name:'من غير اسم')+'\nقواعدك: '+((st&&st.rules&&st.rules.length)||0)+'\nتذكيراتك: '+((st&&st.reminders&&st.reminders.length)||0)+'\n\nتقدر تغيّر أي حاجة بالكلام: «من دلوقتي …» لقاعدة، و«فكرني كل يوم …» لتذكير.', { intent: 'حسابك' }); });
  if ($('#modelPill')) $('#modelPill').addEventListener('click', function () { say('الموديل بيتختار تلقائيًا من السيرفر حسب الطلب. مفيش اختيار تدوس عليه.', { intent: 'الموديل' }); });

  /* ---------- قائمة المحادثات (محادثة واحدة دلوقتي) ---------- */
  function kinoStore() { try { return (typeof store !== 'undefined' && store) ? store : null; } catch (e) { return null; } }
  function repaint() {
    if (typeof window.renderChat === 'function') window.renderChat();
  }
  function renderList() {
    var box = $('#chatList');
    if (!box) return;
    box.textContent = '';
    var st = kinoStore();
    var msgs = (st && st.messages) || [];
    var title = 'محادثة جديدة';
    for (var i = 0; i < msgs.length; i++) {
      if (msgs[i] && msgs[i].role === 'user' && msgs[i].text) { title = String(msgs[i].text).slice(0, 30); break; }
    }
    var item = document.createElement('button');
    item.type = 'button';
    item.className = 'chat-item active';
    var span = document.createElement('span');
    span.textContent = title;
    item.appendChild(span);
    box.appendChild(item);
    var val = $('#statusVal');
    if (val) {
      var signed = false;
      try { signed = !!localStorage.getItem('kino_session'); } catch (e) { signed = false; }
      val.textContent = signed ? 'جاهز · جوجل' : 'جاهز · مش مسجل';
      val.style.color = signed ? '#81c995' : '#9aa0a6';
    }
    paintHero();
    var mp = $('#modelPillText');
    if (mp) mp.textContent = (st && st.model) ? st.model : 'تلقائي';
  }

  function newChat() {
    var st = kinoStore();
    if (st) { st.messages = []; st.draft = null; }
    try { if (typeof window.save === 'function') window.save(); } catch (e) {}
    repaint();
    renderList();
    closeSb();
    var ta = $('#chatInput');
    if (ta) ta.focus();
  }
  if ($('#newChatBtn')) $('#newChatBtn').addEventListener('click', newChat);
  if ($('#topPlusBtn')) $('#topPlusBtn').addEventListener('click', newChat);

  /* ---------- الهيرو: سطر ترحيب واحد، بالاسم لو داخل بحسابه ---------- */
  function paintHero() {
    var el = $('#heroLine');
    if (!el) return;
    var st = kinoStore();
    var signed = false;
    try { signed = !!localStorage.getItem('kino_session'); } catch (e) { signed = false; }
    var name = '';
    if (signed && st) {
      name = String(st.name || '').trim();
      if (!name) name = String(st.googleName || '').trim();
    }
    el.textContent = name ? ('أهلاً يا ' + name + '.') : 'أهلاً بيك.';
  }

  /* ---------- الكومبوزر: الخانة بتكبر لوحدها ---------- */
  var ta0 = $('#chatInput');
  if (ta0) {
    ta0.addEventListener('input', function () {
      ta0.style.height = 'auto';
      ta0.style.height = Math.min(ta0.scrollHeight, 150) + 'px';
    });
  }

  /* ---------- صناديق الكود: نسخ وتنزيل وتشغيل ---------- */
  function decorate(root) {
    $$('pre', root).forEach(function (pre) {
      if (pre.closest('.code-box')) return;
      var code = pre.querySelector('code');
      if (!code) return;
      var raw = code.textContent || '';
      var box = document.createElement('div');
      box.className = 'code-box';
      var head = document.createElement('div');
      head.className = 'code-head';
      var lang = document.createElement('span');
      var cls = Array.prototype.filter.call(code.classList, function (c) { return c.indexOf('language-') === 0; })[0];
      lang.textContent = cls ? cls.replace('language-', '') : 'code';
      var acts = document.createElement('div');
      acts.className = 'code-actions';
      var cp = document.createElement('button');
      cp.type = 'button'; cp.className = 'c-btn'; cp.textContent = 'نسخ';
      cp.addEventListener('click', function () {
        (navigator.clipboard ? navigator.clipboard.writeText(raw) : Promise.reject())
          .then(function () { cp.textContent = 'اتنسخ'; setTimeout(function () { cp.textContent = 'نسخ'; }, 1200); })
          .catch(function () { cp.textContent = 'مرفوض'; setTimeout(function () { cp.textContent = 'نسخ'; }, 1500); });
      });
      var dl = document.createElement('button');
      dl.type = 'button'; dl.className = 'c-btn'; dl.textContent = 'تنزيل';
      dl.addEventListener('click', function () {
        var blob = new Blob([raw], { type: 'text/plain;charset=utf-8' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'kino-code.txt';
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      });
      var run = document.createElement('button');
      run.type = 'button'; run.className = 'c-btn'; run.textContent = 'تشغيل';
      var frame = document.createElement('iframe');
      frame.className = 'run-frame';
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.title = 'معاينة الكود';
      run.addEventListener('click', function () {
        if (frame.classList.contains('open')) { frame.classList.remove('open'); return; }
        var html = /<html[\s>]/i.test(raw)
          ? raw
          : '<!doctype html><meta charset="utf-8"><style>body{font-family:system-ui;margin:16px}</style>' + raw;
        frame.srcdoc = html;
        frame.classList.add('open');
      });
      acts.appendChild(cp); acts.appendChild(dl); acts.appendChild(run);
      head.appendChild(lang); head.appendChild(acts);
      pre.parentNode.insertBefore(box, pre);
      box.appendChild(head); box.appendChild(pre); box.appendChild(frame);
    });
  }

  /* app.js بيرسم كارت ترحيب لما مفيش رسايل؛ الهيرو بتاعنا هو اللي بيقوم بالدور */
  function dropWelcome() {
    var st = kinoStore();
    if (!st || !Array.isArray(st.messages) || st.messages.length) return;
    var inner = $('#chatInner');
    if (inner && inner.children.length) inner.textContent = '';
  }

  var t = null;
  function scheduleDecorate() {
    if (t) clearTimeout(t);
    t = setTimeout(function () {
      var inner = $('#chatInner');
      if (inner) decorate(inner);
      dropWelcome();
      renderList();
    }, 400);
  }
  var inner0 = $('#chatInner');
  if (inner0 && window.MutationObserver) {
    new MutationObserver(scheduleDecorate).observe(inner0, { childList: true, subtree: true, characterData: true });
  }

  if ($('#nameInput')) $('#nameInput').addEventListener('input', paintHero);
  if ($('#saveProfileBtn')) $('#saveProfileBtn').addEventListener('click', function () { setTimeout(paintHero, 300); });


  /* ---------- راوتر: Kino بقى سطح واحد، والموديل هو اللي يفهم المطلوب ---------- */
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function pushMsg(m) {
    var st = kinoStore();
    if (!st) return false;
    st.messages.push(m);
    repaint();
    try { if (typeof save === 'function') save(); } catch (e) {}
    return true;
  }
  function say(text, extra) {
    var m = { role: 'assistant', text: text };
    if (extra && extra.image) m.image = extra.image;
    if (extra && extra.intent) m.intent = extra.intent;
    return pushMsg(m);
  }

  /* ---------- التذكيرات: محفوظة على الجهاز، وبتظهر لما يفتح Kino ---------- */
  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function parseTime(t) {
    var h = null, mi = 0;
    var m = t.match(/(\d{1,2})\s*[:.]\s*(\d{2})/);
    if (m) { h = parseInt(m[1], 10); mi = parseInt(m[2], 10); }
    else {
      var m2 = t.match(/(?:الساعة|الساعه)\s*(\d{1,2})/);
      if (m2) h = parseInt(m2[1], 10);
    }
    if (h === null || isNaN(h)) return '';
    var evening = /مساء|بالليل|الليل|العصر|بعد الضهر|بعد الظهر/.test(t);
    var morning = /الصبح|صباح|الفجر/.test(t);
    if (evening && h < 12) h += 12;
    if (morning && h === 12) h = 0;
    if (h > 23 || mi > 59) return '';
    return (h < 10 ? '0' : '') + h + ':' + (mi < 10 ? '0' : '') + mi;
  }
  function checkReminders() {
    var st = kinoStore();
    if (!st || !Array.isArray(st.reminders) || !st.reminders.length) return;
    var now = new Date(), hh = now.getHours(), mm = now.getMinutes(), tk = todayKey(), fired = false;
    st.reminders.forEach(function (r) {
      if (!r || !r.time || r.last === tk) return;
      var p = String(r.time).split(':'), rh = parseInt(p[0], 10), rm = parseInt(p[1], 10);
      if (hh > rh || (hh === rh && mm >= rm)) {
        r.last = tk;
        fired = true;
        say('⏰ تذكير: ' + r.text);
        try {
          if (window.Notification && Notification.permission === 'granted') new Notification('Kino', { body: r.text });
        } catch (e) {}
      }
    });
    if (fired) { try { if (typeof save === 'function') save(); } catch (e) {} }
  }
  setInterval(checkReminders, 30000);
  setTimeout(checkReminders, 3000);

  /* ---------- تنفيذ المطلوب ---------- */
  async function runCode(text) {
    var cp = $('#codePrompt'), b = $('#buildBtn');
    if (!cp || !b) return;
    say('بكتب البرنامج وأجرّبه في الـsandbox...', { intent: 'برمجة' });
    var holder = kinoStore().messages[kinoStore().messages.length - 1];
    cp.value = text;
    b.click();
    var waited = 0;
    while (b.disabled && waited < 150000) { await sleep(600); waited += 600; }
    var code = $('#canvasEditor') ? $('#canvasEditor').value : '';
    var status = $('#runStatus') ? $('#runStatus').textContent : '';
    holder.text = status
      ? 'جرّبته: ' + status + (code ? '\n\n```html\n' + code + '\n```' : '')
      : (code ? '```html\n' + code + '\n```' : 'مقدرتش أطلّع كود المرة دي.');
    holder.intent = 'برمجة';
    repaint();
    try { if (typeof save === 'function') save(); } catch (e) {}
  }

  async function runImage(text) {
    say('بجهّز الصورة...', { intent: 'صورة' });
    var holder = kinoStore().messages[kinoStore().messages.length - 1];
    try {
      var res = await fetch(API_IMAGE, {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
        body: JSON.stringify({ prompt: text })
      });
      var raw = await res.text().catch(function () { return ''; });
      var j = null;
      try { j = JSON.parse(raw); } catch (e) {}
      if (!res.ok && j && j.code === 'PLAN_LIMIT') {
        holder.text = String(j.error || 'خلصت رسايل النهارده.');
        holder.intent = 'الخطة';
        showUpgrade(holder.text);
      } else if (!res.ok) {
        var msg = (j && (j.error || j.message)) || ('HTTP ' + res.status);
        var quota = /QUOTA|AI_DAILY_LIMIT|429|رصيد|RESOURCE_EXHAUSTED/i.test(raw + ' ' + String(res.status));
        holder.text = quota
          ? 'مش قادر أولّد صورة دلوقتي: رصيد صور Cloudflare مقفول. مش عيب في الطلب، جرّب تاني بعد ما الرصيد يرجع.'
          : 'الصورة ما اتولدتش: ' + String(msg).slice(0, 200);
        holder.intent = 'صورة';
      } else {
        var url = (typeof pickImageUrl === 'function') ? pickImageUrl(j) : '';
        if (!url) { holder.text = 'السيرفر رد من غير صورة.'; holder.intent = 'صورة'; }
        else { holder.text = 'الصورة جاهزة: ' + text; holder.image = url; holder.intent = 'صورة'; }
      }
    } catch (e) {
      holder.text = 'الصورة ما اتولدتش: ' + String((e && e.message) || e);
      holder.intent = 'صورة';
    }
    repaint();
    try { if (typeof save === 'function') save(); } catch (e) {}
  }

  /* شاشة الترقية: بتتفتح لما العدّاد اليومي يخلص. الصفحة نفسها في /plans/ */
  function showUpgrade(msg) {
    var old = document.getElementById('kinoUpgrade');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var wrap = document.createElement('div');
    wrap.id = 'kinoUpgrade';
    wrap.className = 'upg-wrap';
    var bar = document.createElement('div');
    bar.className = 'upg-bar';
    var title = document.createElement('span');
    title.className = 'upg-title';
    title.textContent = msg === '' ? 'الباقات' : 'خطتك اليومية خلصت';
    var x = document.createElement('button');
    x.type = 'button';
    x.className = 'upg-x';
    x.textContent = 'إغلاق';
    x.addEventListener('click', function () { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); });
    bar.appendChild(title);
    bar.appendChild(x);
    var line = document.createElement('p');
    line.className = 'upg-line';
    if (msg === '') line.style.display = 'none';
    else line.textContent = msg || 'وصلت لآخر رسالة في خطتك النهارده. العداد بيترجع بعد نص الليل بتوقيت القاهرة.';
    var fr = document.createElement('iframe');
    fr.className = 'upg-frame';
    fr.setAttribute('title', 'الباقات');
    fr.src = '../plans/?embed=1&v=7';
    wrap.appendChild(bar);
    wrap.appendChild(line);
    wrap.appendChild(fr);
    document.body.appendChild(wrap);
  }
  window.showUpgrade = showUpgrade;

  /* ---------- الشاشة الحية: بيبدأها بضغطة، وفريم كل شوية أو لما الشاشة تتغير ---------- */
  var live = { on: false, stream: null, timer: 0, video: null, canvas: null, last: '', lastAt: 0, sent: 0, busy: false };

  function liveCount() {
    var c = document.getElementById('liveCount');
    if (c) c.textContent = String(live.sent);
  }

  function liveStop(reason) {
    live.on = false;
    if (live.timer) { clearInterval(live.timer); live.timer = 0; }
    if (live.stream) {
      try { live.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    }
    live.stream = null;
    live.video = null;
    live.busy = false;
    var bar = document.getElementById('liveBar');
    if (bar) bar.hidden = true;
    var btn = document.getElementById('screenBtn');
    if (btn) btn.classList.remove('on');
    if (reason) say(reason, { intent: 'الشاشة' });
  }

  function liveHash(ctx, w, h) {
    var d = ctx.getImageData(0, 0, w, h).data;
    var acc = 0;
    for (var i = 0; i < d.length; i += 64) acc = (acc * 31 + d[i] + d[i + 1] * 7 + d[i + 2] * 13) % 1000000007;
    return String(acc);
  }

  async function liveStart() {
    if (live.on) { liveStop('وقفت مشاركة الشاشة.'); return; }
    var t = '';
    try { t = localStorage.getItem('kino_session') || ''; } catch (e) { t = ''; }
    if (!t) { say('سجّل دخول الأول عشان Kino يقدر يبعت الفريمات.', { intent: 'الشاشة' }); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      say('مشاركة الشاشة شغالة على الكمبيوتر بس (كروم أو إيدج). متصفح الموبايل مش بيدعمها.', { intent: 'الشاشة' });
      return;
    }
    var stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 2 }, audio: false });
    } catch (e) {
      return; /* قفل نافذة الاختيار: مفيش حاجة تحصل */
    }
    live.on = true;
    live.stream = stream;
    live.sent = 0;
    live.last = '';
    live.lastAt = 0;
    liveCount();
    var bar = document.getElementById('liveBar');
    if (bar) bar.hidden = false;
    var btn = document.getElementById('screenBtn');
    if (btn) btn.classList.add('on');
    var v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.srcObject = stream;
    try { await v.play(); } catch (e) {}
    live.video = v;
    var cv = document.createElement('canvas');
    cv.width = 384;
    cv.height = 216;
    live.canvas = cv;
    var track = stream.getVideoTracks()[0];
    if (track) track.addEventListener('ended', function () { liveStop('وقفت مشاركة الشاشة.'); });
    placeLiveBar();
    live.timer = setInterval(liveTick, 1000);
    say('الشاشة شغالة. Kino بيبعت فريم لما الشاشة تتغير، مرة كل ٦ ثواني على الأكثر. كل فريم بيتحسب رسالة من رسايلك النهارده.', { intent: 'الشاشة' });
  }

  /* الشريط عايم فوق الكومبوزر، وبيتحرك معاه لما الصندوق يكبر */
  function placeLiveBar() {
    var b = document.getElementById('liveBar');
    if (!b || b.hidden) return;
    var c = document.querySelector('.composer-box');
    if (!c) return;
    var r = c.getBoundingClientRect();
    b.style.bottom = Math.max(8, Math.round(window.innerHeight - r.top + 8)) + 'px';
  }
  window.addEventListener('resize', placeLiveBar);

  function liveTick() {
    if (!live.on || live.busy) return;
    placeLiveBar();
    var v = live.video, cv = live.canvas;
    if (!v || !cv || !v.videoWidth) return;
    var ctx = cv.getContext('2d');
    cv.height = Math.max(144, Math.round(cv.width * v.videoHeight / v.videoWidth));
    ctx.drawImage(v, 0, 0, cv.width, cv.height);
    var thumb = document.getElementById('liveThumb');
    if (thumb) thumb.src = cv.toDataURL('image/jpeg', 0.45);
    var now = Date.now();
    if (now - live.lastAt < 6000) return;
    var h = liveHash(ctx, cv.width, cv.height);
    if (h === live.last) return;
    live.last = h;
    live.lastAt = now;
    liveSend(cv.toDataURL('image/jpeg', 0.6));
  }

  async function liveSend(dataUrl) {
    live.busy = true;
    try {
      var res = await fetch(API_CHAT, {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
        body: JSON.stringify({
          user: 'دي لقطة من شاشتي دلوقتي. في سطر أو اتنين بس: أهم حاجة عليها، أو أي مشكلة باينة.',
          image: dataUrl,
          stream: false,
          maxTokens: 160
        })
      });
      var j = null;
      try { j = await res.json(); } catch (e) {}
      if (!res.ok) {
        if (j && j.code === 'PLAN_LIMIT') { liveStop(''); showUpgrade(j.error); return; }
        if (res.status === 401) { liveStop('سجّل دخول الأول عشان Kino يقدر يبعت الفريمات.'); return; }
        return;
      }
      var text = (j && j.text) || '';
      if (!text) return;
      live.sent++;
      liveCount();
      say('**على شاشتك:** ' + String(text).trim(), { intent: 'شاشة' });
    } catch (e) {
      /* الشبكة وقعت: نسيبها شغالة ونحاول تاني */
    } finally {
      live.busy = false;
    }
  }

  /* خطته اليومية: العداد واحد للشات والكود والصور، وبيظهر في الشريط الجانبي */
  var planAt = 0;
  var PLAN_NAMES = { free: 'مجاني', plus: 'بلس', pro: 'برو', max: 'ماكس' };
  function paintPlan(j) {
    var c = document.getElementById('planChip');
    if (!c || !j) return;
    c.textContent = (PLAN_NAMES[j.plan] || j.plan) + ' · ' + j.used + '/' + j.limit;
  }
  function loadPlan(force) {
    var c = document.getElementById('planChip');
    var t = '';
    try { t = localStorage.getItem('kino_session') || ''; } catch (e) { t = ''; }
    if (!t) { if (c) c.textContent = 'مش مسجل دخول'; return; }
    var now = Date.now();
    if (!force && now - planAt < 15000) return;
    planAt = now;
    try {
      fetch(WORKER + '/api/plan', { headers: authHeaders() })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { if (j && j.ok) paintPlan(j); })
        .catch(function () {});
    } catch (e) {}
  }
  window.loadPlan = loadPlan;

  function saveRule(text) {
    var st = kinoStore();
    if (!st) return;
    if (!Array.isArray(st.rules)) st.rules = [];
    if (st.rules.indexOf(text) === -1) st.rules.push(text);
    try { if (typeof save === 'function') save(); } catch (e) {}
    try { if (typeof scheduleProfileSync === 'function') scheduleProfileSync(); } catch (e) {}
    try { if (typeof renderRules === 'function') renderRules(); } catch (e) {}
    say('اتحفظت قاعدة وهتتحط في كل طلب من دلوقتي:\n\n«' + text + '»', { intent: 'قاعدة' });
  }

  function saveReminder(text, time) {
    var st = kinoStore();
    if (!st) return;
    if (!Array.isArray(st.reminders)) st.reminders = [];
    var r = { text: text, time: time || '', at: Date.now(), last: '' };
    st.reminders.push(r);
    try { if (typeof save === 'function') save(); } catch (e) {}
    var when = time ? ('كل يوم الساعة ' + time) : 'كل مرة تفتح Kino';
    say('تمام، هفكرك بـ«' + text + '» ' + when + '.\n\n'
      + 'بصراحة: التذكير بيظهر جوه Kino لما تفتحه، أو كإشعار من المتصفح لو الصفحة مفتوحة وسمحت بالإشعارات. لو التاب مقفول مش هيوصلك حاجة، لأن الصفحة مش سيرفر.', { intent: 'تذكير' });
  }

  function classify(t) {
    var s = String(t || '');
    if (/(كل يوم|يومي|كل صباح|كل مساء|فكرني|ذكرني|افتكرني|remind me|every day)/i.test(s)) return 'reminder';
    if (/(ازاي|إزاي|كيف)\s*(ا)?(درب|درّب|اتعلم|أعلم)/i.test(s)) return 'howtrain';
    if (/(قاعدة|قواعد|من دلوقتي|خليك|اتعلم|اتدرب|درّبك|دربك|افتكر|تذكر|خد بالك|rule|remember)/i.test(s)) return 'rule';
    if (/(ارسم|ارسملي|صورة|صور لي|صوّر|صمم لي صورة|generate.*image|draw)/i.test(s)) return 'image';
    if (/(اكتب|اعمل|سوي|سوّي|برمج|كود|لعبة|صفحة|موقع|تطبيق|برنامج|game|code|app|page)/i.test(s)) return 'code';
    return 'chat';
  }

  async function handledFlow(text, kind) {
    if (kind !== 'reminder') {
      var tok = '';
      try { tok = localStorage.getItem('kino_session') || ''; } catch (e) { tok = ''; }
      if (!tok) {
        var ok = (typeof requireSignIn === 'function') ? await requireSignIn(false) : false;
        if (!ok) {
          var ta0 = $('#chatInput');
          if (ta0 && !ta0.value.trim()) ta0.value = text;
          return;
        }
      }
    }
    pushMsg({ role: 'user', text: text });
    var ta = $('#chatInput');
    if (ta) { ta.value = ''; ta.style.height = 'auto'; }

    if (kind === 'reminder') {
      var time = parseTime(text);
      var body = text.replace(/(كل يوم|يومي|كل صباح|كل مساء|فكرني|ذكرني|افتكرني|remind me|every day)/gi, ' ')
                     .replace(/(الساعة|الساعه)\s*\d{1,2}([:.]\d{2})?/g, ' ')
                     .replace(/(الصبح|صباحاً|صباحا|بالليل|مساءً|مساء|العصر|الليل)/g, ' ')
                     .replace(/\s+/g, ' ').trim();
      saveReminder(body || text, time);
      return;
    }
    if (kind === 'howtrain') {
      say('تدرّبني بطريقتين، وكلهم من الشات نفسه:\n\n'
        + '١. قول لي القاعدة اللي عايزها بصيغة أمر، زي «من دلوقتي اشرح بالعامية وباختصار» أو «خليك دقيق في الأرقام» — هحفظها في بروفايلك وأطبّقها في كل طلب.\n'
        + '٢. قول «فكرني كل يوم الساعة ٩ الصبح بكذا» — هحفظها كتذكير وأعرضها لك لما تفتح Kino.\n\n'
        + 'القواعد بتتحفظ على السيرفر وبتفضل معاك على أي جهاز بعد ما تسجل دخول. التذكيرات على الجهاز ده بس.', { intent: 'تدريب' });
      return;
    }
    if (kind === 'rule') {
      var rule = text.replace(/^(من دلوقتي|خليك|اتعلم|اتدرب|خد بالك|افتكر|تذكر)\s*/i, '').trim();
      saveRule(rule || text);
      return;
    }
    if (kind === 'image') { runImage(text); return; }
    if (kind === 'code') { runCode(text); return; }
  }

  var sendBtn2 = $('#chatSend');
  if (sendBtn2) {
    sendBtn2.addEventListener('click', function (ev) {
      var ta = $('#chatInput');
      var text = ta ? ta.value.trim() : '';
      if (!text) return;
      var kind = classify(text);
      if (kind === 'chat') return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      handledFlow(text, kind);
    }, true);
  }

  /* ---------- أول رسم ---------- */
  renderList();
  paintHero();
  scheduleDecorate();
  window.addEventListener('kino:rendered', renderList);
  window.addEventListener('kino:rendered', function () { loadPlan(false); });
  var sb2 = document.getElementById('screenBtn');
  if (sb2) sb2.addEventListener('click', function () { liveStart(); });
  var lb = document.getElementById('liveStop');
  if (lb) lb.addEventListener('click', function () { liveStop('وقفت مشاركة الشاشة.'); });
  var pb = document.getElementById('planBtn');
  if (pb) pb.addEventListener('click', function () { if (typeof closeSb === 'function') closeSb(); showUpgrade(''); });
  loadPlan(true);
})();

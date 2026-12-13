(function () {
  'use strict';
  var API = 'https://maytark-ai.maytark.workers.dev';
  var LANGS = [
    { code: 'en', native: 'English', ar: 'إنجليزي' },
    { code: 'zh', native: '中文（普通话）', ar: 'الصينية' },
    { code: 'hi', native: 'हिन्दी', ar: 'الهندية' },
    { code: 'es', native: 'Español', ar: 'الإسبانية' },
    { code: 'fr', native: 'Français', ar: 'الفرنسية' },
    { code: 'bn', native: 'বাংলা', ar: 'البنغالية' },
    { code: 'pt', native: 'Português', ar: 'البرتغالية' },
    { code: 'ru', native: 'Русский', ar: 'الروسية' },
    { code: 'ur', native: 'اردو', ar: 'الأردية' },
    { code: 'ar', native: 'العربية', ar: 'العربية' }
  ];
  var TOPICS = ['الأكل', 'السفر', 'مقابلة شغل', 'الرياضة', 'الدراسة', 'البرمجة', 'الصحة', 'الفلوس'];

  var state = { lang: '', topic: '', n: 10, stats: null, busy: false };
  var $ = function (s) { return document.querySelector(s); };

  function token() { try { return localStorage.getItem('kino_session') || ''; } catch (e) { return ''; } }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function api(path, opt) {
    opt = opt || {};
    var headers = { 'Content-Type': 'application/json' };
    var t = token();
    if (t) headers.Authorization = 'Bearer ' + t;
    return fetch(API + path, { method: opt.method || 'GET', headers: headers, body: opt.body ? JSON.stringify(opt.body) : undefined })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (r.status === 401) { showGate(); throw new Error('signin'); }
          if (!r.ok) {
            var err = new Error((j && j.error) || 'خطأ من السيرفر');
            err.code = (j && j.code) || '';
            throw err;
          }
          return j;
        });
      });
  }

  function showGate() {
    $('#gate').hidden = false;
    $('#review').hidden = true;
  }

  function renderLangs() {
    var box = $('#langs');
    box.textContent = '';
    LANGS.forEach(function (L) {
      var b = el('button', 'lang');
      b.type = 'button';
      b.setAttribute('aria-pressed', state.lang === L.code ? 'true' : 'false');
      b.appendChild(el('span', 'n', L.native));
      b.appendChild(el('span', 'a', L.ar));
      b.addEventListener('click', function () {
        state.lang = L.code;
        renderLangs();
      });
      box.appendChild(b);
    });
  }

  function renderTopics() {
    var box = $('#topics');
    box.textContent = '';
    TOPICS.forEach(function (t) {
      var b = el('button', 'chip', t);
      b.type = 'button';
      b.addEventListener('click', function () { $('#topic').value = t; state.topic = t; });
      box.appendChild(b);
    });
  }

  function renderSizes() {
    var box = $('#sizes');
    box.textContent = '';
    [5, 10, 20].forEach(function (n) {
      var b = el('button', 'size', String(n) + ' زوج');
      b.type = 'button';
      b.setAttribute('aria-pressed', state.n === n ? 'true' : 'false');
      b.addEventListener('click', function () { state.n = n; renderSizes(); renderCost(); });
      box.appendChild(b);
    });
  }

  function renderCost() {
    var p = $('#cost');
    var base = 'كل دفعة = طلب واحد لجيميني على الموديل gemini-3.5-flash-lite. التكلفة بتتقاس بالتوكنات: ';
    var est = state.n <= 5 ? 'تقدير الدفعة دي من ٣٥٠ لـ ٦٠٠ توكن خروج'
      : state.n <= 10 ? 'تقدير الدفعة دي من ٧٠٠ لـ ١٢٠٠ توكن خروج'
      : 'تقدير الدفعة دي من ١٤٠٠ لـ ٢٤٠٠ توكن خروج';
    p.textContent = base + est + '. الرقم الحقيقي بيظهر هنا بعد أول دفعة.';
    if (state.stats && state.stats.batches) {
      var s = state.stats;
      p.textContent += ' طلبت لحد دلوقتي ' + s.batches + ' دفعة، واستهلكت ' + s.tokens + ' توكن.';
    }
  }

  function renderStats() {
    var s = state.stats;
    if (!s) return;
    var box = $('#stats');
    box.textContent = '';
    function item(label, val) {
      var w = el('span');
      w.appendChild(document.createTextNode(label + ' '));
      w.appendChild(el('b', null, String(val)));
      box.appendChild(w);
    }
    item('أزواج محفوظة:', s.pairs);
    item('صلّحتهم بنفسك:', s.corrected);
    item('دفعات:', s.batches);
    item('توكنات:', s.tokens);
    $('#statsCard').hidden = false;
  }

  function showLimit(msg) {
    var g = $('#gate');
    $('#gateText').textContent = msg;
    var link = g.querySelector('a.link');
    if (link) { link.textContent = 'شوف الباقات'; link.href = '../plans/'; }
    g.hidden = false;
  }

  function setErr(msg) {
    var e = $('#err');
    if (!msg) { e.hidden = true; e.textContent = ''; return; }
    e.hidden = false;
    e.textContent = msg;
  }

  function generate() {
    if (state.busy) return;
    setErr('');
    if (!token()) { showGate(); setErr('سجّل دخول من Kino الأول، وبعدها ارجع هنا.'); return; }
    state.topic = ($('#topic').value || '').trim();
    if (!state.lang) { setErr('اختار اللغة الأول.'); return; }
    if (!state.topic) { setErr('اكتب الموضوع.'); return; }
    state.busy = true;
    var btn = $('#gen');
    btn.disabled = true;
    btn.textContent = 'بيكتب…';
    api('/api/teacher/generate', { method: 'POST', body: { lang: state.lang, topic: state.topic, n: state.n } })
      .then(function (j) {
        if (j.stats) { state.stats = j.stats; renderStats(); renderCost(); }
        if (j.usage) {
          $('#cost').textContent = 'آخر دفعة: ' + (j.usage.total || 0) + ' توكن (' + (j.usage.in || 0) + ' إدخال + ' + (j.usage.out || 0) + ' خروج). '
            + 'طلبت لحد دلوقتي ' + (state.stats ? state.stats.batches : 1) + ' دفعة، واستهلكت ' + (state.stats ? state.stats.tokens : (j.usage.total || 0)) + ' توكن.';
        }
        renderBatch(j.pairs || []);
      })
      .catch(function (e) {
        if (e.message === 'signin') return;
        if (e.code === 'PLAN_LIMIT') { showLimit(e.message); return; }
        setErr(e.message || 'حصل خطأ');
      })
      .then(function () {
        state.busy = false;
        btn.disabled = false;
        btn.textContent = 'اكتب دفعة';
      });
  }

  function renderBatch(pairs, meta) {
    var box = $('#cards');
    box.textContent = '';
    if (!pairs.length) { $('#review').hidden = true; return; }
    var m = meta || { lang: state.lang, topic: state.topic };
    pairs.forEach(function (p) { box.appendChild(pairCard(p, m)); });
    $('#review').hidden = false;
    updateLeft();
    $('#review').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function updateLeft() {
    var left = document.querySelectorAll('#cards .pair:not(.saved):not(.gone)').length;
    $('#left').textContent = left ? '(' + left + ' لسه)' : '(خلصت الدفعة)';
  }

  function pairCard(p, meta) {
    var card = el('div', 'pair');
    if (p.src) card.appendChild(el('p', 'src', 'من ملف: ' + p.src));
    var uLine = el('p', 'line');
    uLine.appendChild(el('span', 'tag', 'سطر المستخدم'));
    var u = el('span', 'txt', p.user);
    u.setAttribute('dir', 'auto');
    uLine.appendChild(u);

    var bLine = el('p', 'line bot');
    bLine.appendChild(el('span', 'tag', 'رد Kino'));
    var b = el('span', 'txt', p.bot);
    b.setAttribute('dir', 'auto');
    bLine.appendChild(b);

    card.appendChild(uLine);
    card.appendChild(bLine);

    var acts = el('div', 'acts');
    var okBtn = el('button', 'ok', 'قبول');
    var edBtn = el('button', 'edit', 'تعديل الرد');
    var noBtn = el('button', 'no', 'رفض');
    okBtn.type = edBtn.type = noBtn.type = 'button';
    acts.appendChild(okBtn);
    acts.appendChild(edBtn);
    acts.appendChild(noBtn);
    card.appendChild(acts);

    function done(status, note) {
      card.classList.add('saved');
      acts.textContent = '';
      acts.appendChild(el('span', 'saved-tag', note));
      if (editWrap) editWrap.remove();
      updateLeft();
      if (status) { /* stats already refreshed below */ }
    }

    function save(status, botText) {
      okBtn.disabled = edBtn.disabled = noBtn.disabled = true;
      api('/api/teacher/pairs', {
        method: 'POST',
        body: { lang: (meta && meta.lang) || '', topic: (meta && meta.topic) || '', user: p.user, bot: botText, status: status }
      }).then(function (j) {
        if (j.stats) { state.stats = j.stats; renderStats(); renderCost(); }
        done(status, status === 'corrected' ? 'محفوظ بتصحيحك ✓' : 'محفوظ ✓');
      }).catch(function (e) {
        okBtn.disabled = edBtn.disabled = noBtn.disabled = false;
        if (e.message !== 'signin') setErr(e.message || 'مش قادر يحفظ');
      });
    }

    okBtn.addEventListener('click', function () { save('accepted', p.bot); });

    noBtn.addEventListener('click', function () {
      card.classList.add('gone');
      card.hidden = true;
      updateLeft();
    });

    var editWrap = null;
    edBtn.addEventListener('click', function () {
      if (editWrap) { editWrap.remove(); editWrap = null; return; }
      editWrap = el('div');
      var ta = document.createElement('textarea');
      ta.value = p.bot;
      ta.setAttribute('dir', 'auto');
      editWrap.appendChild(ta);
      var saveBtn = el('button', 'save', 'احفظ التصحيح');
      var cancel = el('button', '', 'إلغاء');
      saveBtn.type = cancel.type = 'button';
      var row = el('div', 'acts');
      row.appendChild(saveBtn);
      row.appendChild(cancel);
      editWrap.appendChild(row);
      card.insertBefore(editWrap, acts);
      ta.focus();
      cancel.addEventListener('click', function () { editWrap.remove(); editWrap = null; });
      saveBtn.addEventListener('click', function () {
        var v = (ta.value || '').trim();
        if (!v) { setErr('الرد فاضي.'); return; }
        p.bot = v;
        b.textContent = v;
        save('corrected', v);
      });
    });

    return card;
  }

  function boot() {
    renderLangs();
    renderTopics();
    renderSizes();
    renderCost();
    $('#gen').addEventListener('click', generate);
    $('#topic').addEventListener('keydown', function (e) { if (e.key === 'Enter') generate(); });
    if (!token()) { showGate(); return; }
    api('/api/teacher/stats')
      .then(function (j) { state.stats = j.stats; renderStats(); renderCost(); })
      .catch(function () { /* the gate already shows on 401 */ });
  }

  /* files.js بيستخدم نفس شاشة المراجعة ونفس الحفظ، عشان الملفات والدفعات
     المكتوبة يبقوا في نفس مكان واحد. */
  window.KinoTeach = {
    token: token,
    showGate: showGate,
    showLimit: showLimit,
    setErr: setErr,
    renderPairs: renderBatch,
    setStats: function (s) { if (s) { state.stats = s; renderStats(); renderCost(); } }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

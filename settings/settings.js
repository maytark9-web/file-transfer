/* إعدادات Kino: نفس تصميم الملف اللي إبراهيم بعته، بمحتوى Kino الحقيقي بس. */
(function () {
  'use strict';

  var WORKER = 'https://maytark-ai.maytark.workers.dev';
  var THEME_KEY = 'kino_theme';
  var VOICE_KEY = 'kino_voice';
  var STORE_KEY = 'kino_studio_v2';

  var view = document.getElementById('view');
  var titleEl = document.getElementById('screenTitle');
  var backBtn = document.getElementById('backBtn');
  var toastEl = document.getElementById('toast');
  var toastTimer = 0;
  var screen = 'root';
  var plan = null;

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1800);
  }

  function ls(key, fallback) {
    try { var v = localStorage.getItem(key); return v === null ? fallback : v; } catch (e) { return fallback; }
  }
  function session() { return ls('kino_session', ''); }
  function store() {
    try { return JSON.parse(ls(STORE_KEY, '{}')) || {}; } catch (e) { return {}; }
  }
  function themePref() {
    var p = ls(THEME_KEY, 'system');
    return p === 'light' || p === 'dark' || p === 'system' ? p : 'system';
  }
  function voiceOn() { return ls(VOICE_KEY, '1') !== '0'; }

  function applyTheme() {
    var p = themePref();
    var dark = p === 'dark' || (p === 'system' && !(window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches));
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function row(title, desc, control, opts) {
    opts = opts || {};
    return '<div class="item' + (opts.plain ? ' plain' : '') + '"' + (opts.act ? ' data-act="' + esc(opts.act) + '"' : '') + '>' +
      '<div class="meta"><div class="title">' + esc(title) + '</div>' +
      (desc ? '<div class="desc">' + esc(desc) + '</div>' : '') + '</div>' +
      (control || '') + '</div>';
  }
  function badge(t) { return '<span class="badge">' + esc(t) + '</span>'; }
  function card(inner) { return '<div class="card">' + inner + '</div>'; }
  function label(t) { return '<div class="section-label">' + esc(t) + '</div>'; }

  function paint() {
    applyTheme();
    backBtn.classList.toggle('visible', screen !== 'root');
    var s = store();
    var rules = Array.isArray(s.rules) ? s.rules : [];
    var rems = Array.isArray(s.reminders) ? s.reminders : [];
    var signed = !!session();
    var html = '';

    if (screen === 'rules') {
      titleEl.textContent = 'قواعدك وتذكيراتك';
      html += label('القواعد');
      html += card(rules.length
        ? rules.map(function (r) { return '<div class="list-item">' + esc(r) + '</div>'; }).join('')
        : '<div class="empty">مفيش قواعد لسه. قول في الشات «من دلوقتي …» وهي تتضاف.</div>');
      html += label('التذكيرات');
      html += card(rems.length
        ? rems.map(function (r) {
            var t = typeof r === 'string' ? r : (r.text || r.title || '');
            var at = typeof r === 'string' ? '' : (r.time || r.at || '');
            return '<div class="list-item">' + esc(t) + (at ? ' · <span class="desc">' + esc(at) + '</span>' : '') + '</div>';
          }).join('')
        : '<div class="empty">مفيش تذكيرات. قول «فكرني …» في الشات.</div>');
      view.innerHTML = html;
      return;
    }

    titleEl.textContent = 'الإعدادات';

    /* الحساب */
    html += label('الحساب');
    html += card(
      row('الاسم', signed ? 'الاسم اللي Kino بينادي بيه' : 'مش مسجل دخول', badge(s.name || 'من غير اسم'), { plain: true }) +
      row('الحالة', signed ? 'الجلسة شغالة على الجهاز ده' : 'سجّل بجوجل عشان تبعت رسايل', badge(signed ? 'مسجل' : 'مش مسجل'), { plain: true }) +
      (signed ? row('تسجيل الخروج', 'بيمسح الجلسة من الجهاز ده بس', '<button class="btn-sm danger" type="button" data-act="signout">خروج</button>') : '')
    );

    /* الخطة */
    var chatBadge = plan ? badge(plan.used + '/' + plan.limit) : badge('—');
    var liveBadge = plan ? badge((plan.live_used_messages || 0) + '/' + plan.live_limit + ' · فاضل ' + (plan.live_minutes_left || 0) + ' د') : badge('—');
    html += label('الخطة والعدادات');
    html += card(
      row('خطتك', 'بتتغير لما تطلب ترقية', badge(plan ? planName(plan.plan) : '—'), { plain: true }) +
      row('رسايل النهارده', 'رسايل الشات والكود والصور', chatBadge, { plain: true }) +
      row('الشاشة الحية', 'كل ٣٠ ثانية شاشة = رسالة شاشة، وليها عدّادها لوحدها', liveBadge, { plain: true }) +
      row('طلب ترقية', 'اختار باقة وسيب طريقة توصلك', '<span class="chevron">‹</span>', { act: 'upgrade' })
    );

    /* المظهر */
    var p = themePref();
    html += label('المظهر');
    html += card(
      row('الوضع', 'فاتح أو غامق أو زي النظام', '<select class="select-pill" data-act="theme">' +
        opt('dark', 'غامق', p) + opt('light', 'فاتح', p) + opt('system', 'حسب النظام', p) + '</select>')
    );

    /* الشاشة الحية */
    html += label('الشاشة الحية');
    html += card(
      row('صوت Kino', 'يتكلم عربي ويقرا ردوده، وكل حاجة بتتكتب في الشات',
        '<label class="switch"><input type="checkbox" id="voiceSwitch"' + (voiceOn() ? ' checked' : '') + ' /><span class="slider"></span></label>') +
      row('الفريمات', 'فريم كل ثانيتين، ولو الشاشة ما اتغيرتش مش بيبعت', badge('٢ ثانية'), { plain: true }) +
      row('نافذة فوق', 'عشان يفضل شايف الشاشة وانت بره Kino (كروم أو إيدج على الكمبيوتر)', '<span class="desc">من شريط الشاشة</span>', { plain: true })
    );

    /* اللغة والموديل */
    html += label('اللغة والموديل');
    html += card(
      row('اللغة', 'الإنجليزي لسه مش مبني، فمش هحط زرار بيكدب', badge('العربي'), { plain: true }) +
      row('الموديل', 'السيرفر بيختار الموديل المناسب لكل طلب', badge('تلقائي'), { plain: true })
    );

    /* بياناتك */
    html += label('بياناتك');
    html += card(
      row('قواعدك وتذكيراتك', 'القواعد بتتحط في كل طلب', badge(String(rules.length + rems.length)) + '<span class="chevron">‹</span>', { act: 'rules' }) +
      row('نزّل بياناتك', 'كل محادثاتك وأزواج المدرّب كملف JSON', '<button class="btn-sm" type="button" data-act="export">تنزيل</button>')
    );

    view.innerHTML = html;
  }

  function planName(p) {
    return { free: 'مجاني', plus: 'بلس', pro: 'برو', max: 'ماكس' }[p] || p || '—';
  }
  function opt(v, t, cur) { return '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + t + '</option>'; }

  /* آخر أرقام شافها من السيرفر: بتتعرض فورًا بدل شرطات، وبعدها بتتحدث */
  function cachedPlan() {
    try { return JSON.parse(localStorage.getItem('kino_plan_cache') || 'null'); } catch (e) { return null; }
  }

  function loadPlan() {
    var t = session();
    if (!t) { plan = null; paint(); return; }
    fetch(WORKER + '/api/plan', { headers: { Authorization: 'Bearer ' + t } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j && j.ok) { plan = j; paint(); } })
      .catch(function () {});
  }

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!el) return;
    var act = el.getAttribute('data-act');
    if (act === 'rules') { screen = 'rules'; paint(); window.scrollTo(0, 0); return; }
    if (act === 'upgrade') { location.href = '../plans/'; return; }
    if (act === 'signout') {
      try { localStorage.removeItem('kino_session'); } catch (e) {}
      toast('خرجت من الجهاز ده');
      setTimeout(function () { location.href = '../studio/'; }, 700);
      return;
    }
    if (act === 'export') { doExport(); return; }
  });

  document.addEventListener('change', function (ev) {
    var el = ev.target;
    if (el && el.id === 'voiceSwitch') {
      try { localStorage.setItem(VOICE_KEY, el.checked ? '1' : '0'); } catch (e) {}
      toast(el.checked ? 'صوت Kino شغال' : 'صوت Kino مقفول');
      return;
    }
    if (el && el.getAttribute && el.getAttribute('data-act') === 'theme') {
      var v = el.value;
      try { localStorage.setItem(THEME_KEY, v); } catch (e) {}
      applyTheme();
      toast('الوضع: ' + (v === 'light' ? 'فاتح' : v === 'dark' ? 'غامق' : 'حسب النظام'));
    }
  });

  backBtn.addEventListener('click', function () {
    if (screen === 'rules') { screen = 'root'; paint(); window.scrollTo(0, 0); }
  });

  function doExport() {
    var t = session();
    if (!t) { toast('سجّل دخول الأول'); return; }
    toast('بنجهّز الملف…');
    fetch(WORKER + '/api/export', { headers: { Authorization: 'Bearer ' + t } })
      .then(function (r) {
        if (!r.ok) throw new Error('export ' + r.status);
        return r.blob();
      })
      .then(function (b) {
        var url = URL.createObjectURL(b);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'kino-export.json';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
        toast('نزل الملف');
      })
      .catch(function () { toast('التنزيل مشي، جرّب تاني'); });
  }

  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: light)');
    var onMq = function () { if (themePref() === 'system') applyTheme(); };
    if (mq.addEventListener) mq.addEventListener('change', onMq);
  }

  plan = cachedPlan();
  paint();
  loadPlan();
})();

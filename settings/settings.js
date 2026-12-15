/* إعدادات Kino — نفس شكل الملف اللي إبراهيم بعته، بمحتوى Kino الحقيقي بس. */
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
  function ls(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
  function session() { return ls('kino_session', ''); }
  function store() { try { return JSON.parse(ls(STORE_KEY, '{}')) || {}; } catch (e) { return {}; } }
  function themePref() { var p = ls(THEME_KEY, 'system'); return (p === 'light' || p === 'dark' || p === 'system') ? p : 'system'; }
  function voiceOn() { return ls(VOICE_KEY, '1') !== '0'; }
  function cachedPlan() { try { return JSON.parse(ls('kino_plan_cache', 'null')); } catch (e) { return null; } }
  function planName(p) { return { free: 'مجاني', plus: 'بلس', pro: 'برو', max: 'ماكس' }[p] || p || '—'; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function applyTheme() {
    var p = themePref();
    var light = p === 'light' || (p === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches);
    document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark');
  }

  /* صف بيتا: أيقونة + عنوان + وصف على اليمين، وتحكم على الشمال */
  function row(o) {
    var right = '<div class="item-right"><span class="icon">' + esc(o.icon || '') + '</span>' +
      '<div class="meta"><span class="title">' + esc(o.title) + '</span>' +
      (o.desc ? '<span class="desc">' + esc(o.desc) + '</span>' : '') + '</div></div>';
    var left = o.left || (o.go ? '<span class="chevron">‹</span>' : '');
    return '<div class="item' + (o.plain ? ' plain' : '') + '"' + (o.go ? ' data-go="' + esc(o.go) + '"' : '') + '>' + right + left + '</div>';
  }
  function card(inner) { return '<div class="card">' + inner + '</div>'; }
  function label(t) { return '<div class="section-label">' + esc(t) + '</div>'; }
  function badge(t) { return '<span class="badge">' + esc(t) + '</span>'; }
  function opt(v, t, cur) { return '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + t + '</option>'; }

  function paint() {
    applyTheme();
    backBtn.classList.toggle('visible', screen !== 'root');
    var s = store();
    var rules = Array.isArray(s.rules) ? s.rules : [];
    var rems = Array.isArray(s.reminders) ? s.reminders : [];
    var signed = !!session();
    var html = '';

    if (screen === 'account') {
      titleEl.textContent = 'الحساب';
      html += card(
        row({ icon: '☺', title: 'الاسم', desc: signed ? 'الاسم اللي Kino بينادي بيه' : 'مش مسجل دخول', left: badge(s.name || 'من غير اسم'), plain: true }) +
        row({ icon: '◔', title: 'الحالة', desc: signed ? 'الجلسة شغالة على الجهاز ده' : 'سجّل بجوجل عشان تبعت رسايل', left: badge(signed ? 'مسجل' : 'مش مسجل'), plain: true }) +
        row({ icon: '⌂', title: 'المحادثة', desc: 'عدد الرسايل المحفوظة على الجهاز ده', left: badge(String((s.messages || []).length)), plain: true })
      );
      html += label('الجلسة');
      html += card(
        row({ icon: '⏻', title: 'تسجيل الخروج', desc: 'بيمسح الجلسة من الجهاز ده بس، مش من السيرفر', left: '<button class="btn-sm danger" type="button" data-act="signout">خروج</button>' })
      );
      view.innerHTML = html;
      return;
    }

    if (screen === 'quota') {
      titleEl.textContent = 'سقف الاستخدام';
      html += card(
        row({ icon: '✦', title: 'خطتك', desc: 'بتتغير لما تطلب ترقية', left: badge(plan ? planName(plan.plan) : '—'), plain: true }) +
        row({ icon: '✉', title: 'رسايل النهارده', desc: 'رسايل الشات والكود والصور', left: badge(plan ? plan.used + '/' + plan.limit : '—'), plain: true }) +
        row({ icon: '▣', title: 'الشاشة الحية', desc: 'كل ٣٠ ثانية شاشة = رسالة شاشة، وليها عدّادها لوحدها', left: badge(plan ? (plan.live_used_messages || 0) + '/' + plan.live_limit + ' · فاضل ' + (plan.live_minutes_left || 0) + ' د' : '—'), plain: true })
      );
      html += label('الترقية');
      html += card(
        row({ icon: '⬆', title: 'طلب ترقية', desc: 'اختار باقة وسيب طريقة توصلك', go: 'plans' })
      );
      view.innerHTML = html;
      return;
    }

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

    if (screen === 'data') {
      titleEl.textContent = 'بياناتك';
      html += card(
        row({ icon: '⬇', title: 'نزّل بياناتك', desc: 'كل محادثاتك وأزواج المدرّب كملف JSON', left: '<button class="btn-sm" type="button" data-act="export">تنزيل</button>' }) +
        row({ icon: '⌸', title: 'فين بياناتك', desc: 'المحادثات والذاكرة على D1 في حسابك، والجلسة والوضع على الجهاز ده', plain: true })
      );
      view.innerHTML = html;
      return;
    }

    /* الجذر */
    titleEl.textContent = 'الإعدادات';
    html += card(
      row({ icon: '☺', title: 'إدارة الحساب', desc: signed ? (s.name || 'من غير اسم') : 'مش مسجل دخول', go: 'account' }) +
      row({ icon: '◔', title: 'سقف الاستخدام', desc: plan ? ('الرسايل ' + plan.used + '/' + plan.limit + ' · الشاشة ' + (plan.live_used_messages || 0) + '/' + plan.live_limit) : 'بيتحمّل…', go: 'quota' })
    );

    html += label('الإعدادات المفضّلة');
    html += card(
      row({ icon: '◐', title: 'المظهر', desc: 'فاتح أو غامق أو زي النظام', left: '<select class="select-pill" data-act="theme">' + opt('dark', 'داكن', themePref()) + opt('light', 'فاتح', themePref()) + opt('system', 'النظام', themePref()) + '</select>' }) +
      row({ icon: '♫', title: 'صوت Kino', desc: 'يتكلم عربي ويقرا ردوده، وكل حاجة بتتكتب في الشات', left: '<label class="switch"><input type="checkbox" id="voiceSwitch"' + (voiceOn() ? ' checked' : '') + ' /><span class="slider"></span></label>' }) +
      row({ icon: '▣', title: 'الشاشة الحية', desc: 'فريم كل ثانيتين، ولو الشاشة ما اتغيرتش مش بيبعت', left: badge('٢ ثانية'), plain: true }) +
      row({ icon: '⌘', title: 'اللغة', desc: 'الإنجليزي لسه مش مبني، فمش هحط زرار بيكدب', left: badge('العربي'), plain: true }) +
      row({ icon: '✦', title: 'الموديل', desc: 'السيرفر بيختار الموديل المناسب لكل طلب', left: badge('تلقائي'), plain: true })
    );

    html += label('البيانات');
    html += card(
      row({ icon: '☰', title: 'قواعدك وتذكيراتك', desc: 'القواعد بتتحط في كل طلب', left: badge(String(rules.length + rems.length)) + '<span class="chevron">‹</span>', go: 'rules' }) +
      row({ icon: '⬇', title: 'بياناتك', desc: 'تنزيل نسخة من كل حاجة', go: 'data' })
    );


/* رقم البناء اللي جوه الـ APK نفسه: عشان نعرف من الشاشة إيه النسخة المثبتة بالظبط */
function appBuild() {
  try {
    if (window.KinoNative && window.KinoNative.version) return String(window.KinoNative.version());
  } catch (e) {}
  return 'المتصفح';
}
    html += label('عن Kino');
    html += card(
      row({ icon: 'ℹ', title: 'Kino App', desc: 'إصدار 1.0.20261215 · نسخة تجريبية ممكن تتمسح في أي وقت', left: badge('تجريبي'), plain: true })
      + row({ icon: '📱', title: 'نسخة التطبيق', desc: appBuild(), left: badge(appBuild()), plain: true })
    );

    view.innerHTML = html;
  }

  function loadPlan() {
    var t = session();
    if (!t) return;
    fetch(WORKER + '/api/plan', { headers: { Authorization: 'Bearer ' + t } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j && j.ok) { plan = j; paint(); } })
      .catch(function () {});
  }

  document.addEventListener('click', function (ev) {
    var go = ev.target.closest ? ev.target.closest('[data-go]') : null;
    if (go) {
      var g = go.getAttribute('data-go');
      if (g === 'plans') { location.href = '../plans/'; return; }
      screen = g; paint(); window.scrollTo(0, 0); return;
    }
    var act = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!act) return;
    if (act.getAttribute('data-act') === 'signout') {
      try { localStorage.removeItem('kino_session'); } catch (e) {}
      toast('خرجت من الجهاز ده');
      setTimeout(function () { location.href = '../studio/'; }, 700);
      return;
    }
    if (act.getAttribute('data-act') === 'export') { doExport(); return; }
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
      toast('المظهر: ' + (v === 'light' ? 'فاتح' : v === 'dark' ? 'داكن' : 'النظام'));
    }
  });

  backBtn.addEventListener('click', function () {
    if (screen !== 'root') { screen = 'root'; paint(); window.scrollTo(0, 0); }
  });

  function doExport() {
    var t = session();
    if (!t) { toast('سجّل دخول الأول'); return; }
    toast('بنجهّز الملف…');
    fetch(WORKER + '/api/export', { headers: { Authorization: 'Bearer ' + t } })
      .then(function (r) { if (!r.ok) throw new Error('export'); return r.blob(); })
      .then(function (b) {
        var url = URL.createObjectURL(b);
        var a = document.createElement('a');
        a.href = url; a.download = 'kino-export.json';
        document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
        toast('نزل الملف');
      })
      .catch(function () { toast('التنزيل مشي، جرّب تاني'); });
  }

  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').addEventListener) {
    window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', function () {
      if (themePref() === 'system') applyTheme();
    });
  }

  plan = cachedPlan();
  paint();
  loadPlan();
})();

/* تخزين الصفحة عشان كينو يفتح من غير نت (لازم في ملف خارجي: سياسة الصفحة بتمنع سكربت جوه الصفحة) */
function kinoWarmCache() {
  if (!('caches' in window)) return;
  var urls = [location.href];
  var els = document.querySelectorAll('link[rel="stylesheet"][href], script[src]');
  for (var i = 0; i < els.length; i++) {
    var u = els[i].getAttribute('href') || els[i].getAttribute('src');
    try { var a = new URL(u, location.href); if (a.origin === location.origin) urls.push(a.href); } catch (e) {}
  }
  caches.open('kino-shell-v1').then(function (c) {
    urls.forEach(function (u) {
      c.match(u).then(function (hit) {
        if (hit) return;
        return fetch(u).then(function (r) { if (r.ok) return c.put(u, r); }).catch(function () {});
      });
    });
  }).catch(function () {});
}
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/sw.js').then(kinoWarmCache).catch(function () {});
    kinoWarmCache();
  });
}

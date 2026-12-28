(function () {
  'use strict';
  var M = window.Mizaj;
  var $ = function (id) { return document.getElementById(id); };
  var state = { cands: [], picked: 0, dark: false, locked: [null, null, null, null, null] };
  var MOODS = [['غامق وفخم', 'dark'], ['مبهج', 'playful'], ['هادي وبسيط', 'calm'], ['طبيعي', 'natural'], ['تقني', 'tech'], ['موقع عام', 'website']];

  function toast(m) { var t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t.__x); t.__x = setTimeout(function () { t.classList.remove('on'); }, 2200); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }

  (function theme() {
    var s = ''; try { s = localStorage.getItem('kino_skills_theme') || ''; } catch (e) {}
    document.documentElement.setAttribute('data-theme', s === 'dark' ? 'dark' : 'light');
    $('themeBtn').textContent = s === 'dark' ? '☀️' : '🌙';
  })();
  $('themeBtn').addEventListener('click', function () {
    var d = document.documentElement.getAttribute('data-theme') === 'dark';
    var n = d ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', n);
    try { localStorage.setItem('kino_skills_theme', n); } catch (e) {}
    $('themeBtn').textContent = n === 'dark' ? '☀️' : '🌙';
  });

  function mockHtml(res) {
    var t = state.dark ? res.dark : res.light;
    return '<div class="mock" style="background:' + t.bg + ';color:' + t.text + '">' +
      '<div class="nav" style="border-bottom:1px solid ' + t.text + '22">' +
        '<span><span class="dot" style="background:' + t.primary + '"></span>علامة</span>' +
        '<span style="opacity:.8">الرئيسية · الأسعار · تواصل</span></div>' +
      '<div class="hero"><h4>عنوان الصفحة هنا</h4>' +
        '<p>نص توضيحي قصير بيوريك شكل القراية والألوان في الواجهة الحقيقية.</p></div>' +
      '<div class="btns">' +
        '<span class="b1" style="background:' + t.primary + ';color:' + t.onPrimary + '">ابدأ</span>' +
        '<span class="b2" style="border-color:' + t.primary + ';color:' + t.primary + '">اعرف أكتر</span></div>' +
      '<div class="card" style="background:' + t.secondary + '33;border:1px solid ' + t.accent + '55">' +
        '<b style="color:' + t.accent + '">كارت</b> — تفاصيل صغيرة بلون التمييز</div></div>';
  }

  function swatches(res) {
    var names = ['text', 'bg', 'primary', 'secondary', 'accent'];
    var labels = ['نص', 'خلفية', 'أساسي', 'ثانوي', 'تمييز'];
    return '<div class="swatches">' + names.map(function (n, i) {
      var v = res.light[n];
      return '<div class="sw' + (state.locked[i] ? ' locked' : '') + '" data-lock="' + i + '" style="background:' + v + '" title="اضغط لتثبيت اللون">' +
        '<span style="color:' + (M.contrast('#fff', v) > 3 ? '#fff' : '#111') + '">' + v + '</span></div>';
    }).join('') + '</div>';
  }

  function render() {
    var box = $('cands');
    box.innerHTML = '';
    state.cands.forEach(function (res, i) {
      var el = document.createElement('div');
      el.className = 'cand' + (i === state.picked ? ' picked' : '');
      el.innerHTML = mockHtml(res) + swatches(res) +
        '<div class="foot">' +
          '<button class="btn ' + (i === state.picked ? 'primary' : 'ghost') + '" data-pick="' + i + '" type="button">' + (i === state.picked ? 'مختارة ✓' : 'اختار') + '</button>' +
          '<button class="btn ghost" data-live="' + i + '" type="button">نسخ CSS</button>' +
          '<a class="btn ghost" href="' + esc(M.realtimeLink(res)) + '" target="_blank" rel="noopener noreferrer">Realtime Colors ↗</a>' +
        '</div>';
      box.appendChild(el);
    });
    var res = state.cands[state.picked];
    if (!res) return;
    var checks = $('checks');
    checks.innerHTML = res.checks.map(function (c) {
      return '<div class="chk"><span>' + (c.theme === 'light' ? 'فاتح' : 'غامق') + ' — ' + esc(c.pair) + '</span>' +
        '<b class="' + (c.pass ? 'ok' : 'bad') + '">' + c.ratio + ':1 ' + (c.pass ? '✓' : '✕ لازم ' + c.need) + '</b></div>';
    }).join('');
    $('cssOut').value = M.css(res);
    $('twOut').value = M.tailwind(res);
  }

  function genAll(mood) {
    var ctx = $('ctx').value, scheme = $('scheme').value || null;
    state.cands = [];
    for (var i = 0; i < 3; i++) {
      var g;
      if (mood) {
        g = M.fromMood(mood + ' ' + (i === 0 ? '' : i === 1 ? 'فاتح' : 'هادئ')).res.gen;
      } else {
        g = M.generate({ context: ctx, scheme: scheme, locked: state.locked, baseHue: mood ? undefined : undefined });
      }
      state.cands.push(M.apply(g));
    }
    state.picked = 0;
    render();
  }

  $('moods').innerHTML = MOODS.map(function (m, i) { return '<button class="chip" type="button" data-mood="' + i + '">' + m[0] + '</button>'; }).join('');
  $('moods').addEventListener('click', function (e) {
    var b = e.target.closest('[data-mood]');
    if (!b) return;
    Array.prototype.forEach.call(document.querySelectorAll('[data-mood]'), function (x) { x.setAttribute('aria-pressed', 'false'); });
    b.setAttribute('aria-pressed', 'true');
    genAll(MOODS[+b.getAttribute('data-mood')][1]);
  });
  $('gen').addEventListener('click', function () { genAll(); });
  $('ctx').addEventListener('change', function () { genAll(); });
  $('scheme').addEventListener('change', function () { genAll(); });
  $('darkBtn').addEventListener('click', function () {
    state.dark = !state.dark;
    this.textContent = state.dark ? 'اعرض الفاتح' : 'اعرض الغامق';
    render();
  });
  document.addEventListener('click', function (e) {
    var pick = e.target.closest('[data-pick]');
    if (pick) { state.picked = +pick.getAttribute('data-pick'); render(); return; }
    var live = e.target.closest('[data-live]');
    if (live) {
      var r = state.cands[+live.getAttribute('data-live')];
      navigator.clipboard.writeText(M.css(r)).then(function () { toast('CSS اتنسخ ✓'); }).catch(function () { toast('النسخ ممنوع هنا — انسخ من خانة التصدير'); });
      return;
    }
    var sw = e.target.closest('[data-lock]');
    if (sw) {
      var i = +sw.getAttribute('data-lock');
      state.locked[i] = state.locked[i] ? null : state.cands[state.picked].light[['text', 'bg', 'primary', 'secondary', 'accent'][i]];
      toast(state.locked[i] ? 'اللون اتثبّت' : 'اللون اتفكّ');
      render();
      return;
    }
    var cp = e.target.closest('[data-copy]');
    if (cp) {
      var val = cp.getAttribute('data-copy') === 'css' ? $('cssOut').value : $('twOut').value;
      navigator.clipboard.writeText(val).then(function () { toast('اتنسخ ✓'); }).catch(function () { toast('اختار النص وانسخه'); });
    }
  });

  genAll('website');
})();

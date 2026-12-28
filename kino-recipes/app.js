(function () {
  'use strict';
  var API = 'https://kino-skills-api.pages.dev/api/recipes';
  var $ = function (id) { return document.getElementById(id); };
  var CATS = [
    ['all', 'الكل'], ['icons', 'أيقونات'], ['images', 'صور'], ['illustrations', 'رسومات'],
    ['backgrounds', 'خلفيات'], ['avatars', 'أفاتارات'], ['fonts', 'خطوط'], ['anim', 'حركة و3D'],
    ['ui', 'مكوّنات واجهة'], ['charts', 'رسوم بيانية'], ['maps', 'خرايط'], ['media', 'ميديا'],
    ['audio', 'صوت'], ['backend', 'باك-إند'], ['payments', 'دفع'], ['email', 'إيميل'], ['cdn', 'أدوات CDN']
  ];
  var state = { items: [], q: '', cat: 'all' };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function toast(m) { var t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t.__x); t.__x = setTimeout(function () { t.classList.remove('on'); }, 1900); }

  (function theme() {
    var s = ''; try { s = localStorage.getItem('kino_recipes_theme') || ''; } catch (e) {}
    document.documentElement.setAttribute('data-theme', s === 'dark' ? 'dark' : 'light');
    $('themeBtn').textContent = s === 'dark' ? '☀️' : '🌙';
  })();
  $('themeBtn').addEventListener('click', function () {
    var d = document.documentElement.getAttribute('data-theme') === 'dark';
    document.documentElement.setAttribute('data-theme', d ? 'light' : 'dark');
    try { localStorage.setItem('kino_recipes_theme', d ? 'light' : 'dark'); } catch (e) {}
    $('themeBtn').textContent = d ? '🌙' : '☀️';
  });

  function badges(it) {
    var out = [];
    var comm = it.comm === 'yes' ? ['ok', 'مسموح تجارياً'] : it.comm === 'no' ? ['no', 'مش مسموح تجارياً'] : ['warn', 'تجاري بشروط'];
    out.push('<span class="badge ' + comm[0] + '">' + comm[1] + '</span>');
    var attr = it.attr === 'yes' ? ['warn', 'النسبة مطلوبة'] : it.attr === 'maybe' ? ['warn', 'النسبة حسب المصدر'] : ['ok', 'بدون نسبة'];
    out.push('<span class="badge ' + attr[0] + '">' + attr[1] + '</span>');
    if (it.server) out.push('<span class="badge srv">محتاج سيرفر/مفتاح سري</span>');
    out.push('<span class="badge">' + esc(it.lic) + '</span>');
    return out.join('');
  }

  function card(it) {
    var catName = (CATS.filter(function (c) { return c[0] === it.cat; })[0] || ['', it.cat])[1];
    return '<article class="rec" data-id="' + esc(it.id) + '">' +
      '<h3>' + esc(it.name) + ' <span class="badge">' + esc(catName) + '</span></h3>' +
      '<div class="ar">' + esc(it.ar) + '</div>' +
      '<div class="row">' + badges(it) + '</div>' +
      '<div class="free"><b>المجاني:</b> ' + esc(it.free) + '</div>' +
      '<div class="when"><b>امتى تستخدمها:</b> ' + esc(it.when) + '</div>' +
      (it.note ? '<div class="cav">⚠ ' + esc(it.note) + '</div>' : '') +
      '<details><summary>الكود</summary><div class="codebox"><pre>' + esc(it.snippet) + '</pre>' +
      '<button class="copy" type="button" data-copy="' + esc(it.id) + '">كوبي</button></div></details>' +
      '<div class="foot"><span>' + esc(it.lang || 'html') + '</span>' +
      (it.url ? '<a href="' + esc(it.url) + '" target="_blank" rel="noopener noreferrer">الموقع</a>' : '<span></span>') +
      (it.src ? '<a href="' + esc(it.src) + '" target="_blank" rel="noopener noreferrer">مصدر الترخيص/السعر</a>' : '') +
      '</div></article>';
  }

  function render() {
    var q = state.q.toLowerCase().trim();
    var list = state.items.filter(function (it) {
      if (state.cat !== 'all' && it.cat !== state.cat) return false;
      if (!q) return true;
      var hay = (it.name + ' ' + it.ar + ' ' + it.when + ' ' + it.lic + ' ' + it.free + ' ' + it.cat).toLowerCase();
      return q.split(/\s+/).every(function (w) { return hay.indexOf(w) >= 0; });
    });
    $('list').innerHTML = list.map(card).join('');
    $('empty').hidden = list.length > 0;
    $('stats').innerHTML = '<span><b>' + state.items.length + '</b> وصفة</span>' +
      '<span>ظاهر دلوقتي: <b>' + list.length + '</b></span>' +
      '<span>محققة من صفحات الخدمات نفسها</span>';
  }

  function chips() {
    var counts = {};
    state.items.forEach(function (it) { counts[it.cat] = (counts[it.cat] || 0) + 1; });
    $('chips').innerHTML = CATS.filter(function (c) { return c[0] === 'all' || counts[c[0]]; }).map(function (c) {
      var n = c[0] === 'all' ? state.items.length : counts[c[0]];
      return '<button class="chip' + (state.cat === c[0] ? ' on' : '') + '" data-cat="' + c[0] + '" type="button">' +
        c[1] + ' <span class="n">' + n + '</span></button>';
    }).join('');
  }

  document.addEventListener('click', function (e) {
    var chip = e.target.closest('.chip');
    if (chip) { state.cat = chip.getAttribute('data-cat'); chips(); render(); return; }
    var cp = e.target.closest('.copy');
    if (cp) {
      var id = cp.getAttribute('data-copy');
      var it = state.items.filter(function (x) { return String(x.id) === id; })[0];
      if (!it) return;
      copyText(it.snippet, cp);
      return;
    }
  });
  function copyText(txt, btn) {
    var settled = false;
    var ok = function (good) {
      if (settled) return;
      settled = true;
      if (good) { toast('اتنسخ'); btn.textContent = 'تم ✓'; setTimeout(function () { btn.textContent = 'كوبي'; }, 1600); }
      else toast('انسخ يدوي: علّم الكود واعمل كوبي');
    };
    var fallback = function () {
      var ta = document.createElement('textarea');
      ta.value = txt; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.top = '-1000px';
      document.body.appendChild(ta); ta.select();
      var good = false;
      try { good = document.execCommand('copy'); } catch (e) { good = false; }
      document.body.removeChild(ta);
      ok(good);
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(function () { ok(true); }, function () { fallback(); });
        setTimeout(function () { if (!settled) fallback(); }, 600);
      } else fallback();
    } catch (e) { fallback(); }
  }
  $('q').addEventListener('input', function (e) { state.q = e.target.value; render(); });

  function load(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); });
  }
  load('recipes.json')
    .then(function (d) { return d.items || d; })
    .catch(function () {
      return load(API).then(function (d) {
        return Promise.all((d.items || []).map(function (x) { return load(API + '?id=' + encodeURIComponent(x.id)); }));
      });
    })
    .then(function (items) {
      state.items = items;
      chips(); render();
    })
    .catch(function (e) {
      $('list').innerHTML = '<div class="empty">مش قادر أحمّل الوصفات: ' + esc(e.message) + '</div>';
    });
})();

(function () {
  'use strict';
  var API = 'https://kino-skills-api.pages.dev/api/uiverse';
  var LIMIT = 48;
  var state = { q: '', cat: '', offset: 0, items: [], counts: {}, total: 0 };
  var $ = function (id) { return document.getElementById(id); };
  var LABEL = { buttons: 'أزرار', loaders: 'لودرز', cards: 'كروت', inputs: 'حقول', switches: 'مفاتيح', checkboxes: 'تشيك بوكس', 'radio-buttons': 'راديو', tooltips: 'تولتيبس', forms: 'فورم', patterns: 'أنماط' };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }

  function toast(msg) { var t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(t.__x); t.__x = setTimeout(function () { t.classList.remove('on'); }, 2200); }

  (function theme() {
    var s = ''; try { s = localStorage.getItem('kino_skills_theme') || ''; } catch (e) {}
    document.documentElement.setAttribute('data-theme', s === 'dark' ? 'dark' : 'light');
    $('themeBtn').textContent = s === 'dark' ? '☀️' : '🌙';
  })();
  $('themeBtn').addEventListener('click', function () {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    var next = dark ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('kino_skills_theme', next); } catch (e) {}
    $('themeBtn').textContent = next === 'dark' ? '☀️' : '🌙';
  });

  function credit(c) {
    return '<!-- ' + c.name + ' by ' + (c.author || 'Uiverse') + ' — ' + c.url + ' (MIT License, Uiverse.io) -->';
  }

  function previewDoc(c) {
    return '<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%}body{display:grid;place-items:center;font-family:system-ui,Tahoma,Arial,sans-serif;background:transparent}' + c.css + '</style></head><body>' + c.html + '</body></html>';
  }

  function fullCode(c) {
    return credit(c) + '\n<style>\n' + c.css + '\n</style>\n' + c.html;
  }

  var io = null;
  function observe(el, fn) {
    if (!('IntersectionObserver' in window)) { fn(); return; }
    if (!io) io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); e.target.__hydrate && e.target.__hydrate(); } });
    }, { rootMargin: '200px' });
    io.observe(el);
  }

  function card(c) {
    var el = document.createElement('div');
    el.className = 'uv';
    var stage = document.createElement('div');
    stage.className = 'stage';
    var ph = document.createElement('div');
    ph.style.cssText = 'display:grid;place-items:center;height:100%;color:var(--muted);font-size:12px';
    ph.textContent = '…';
    stage.appendChild(ph);
    var body = document.createElement('div');
    body.className = 'body';
    body.innerHTML =
      '<h3>' + esc(c.name) + '</h3>' +
      '<div class="who">بواسطة <a href="' + esc(c.authorUrl || c.url) + '" target="_blank" rel="noopener noreferrer">' + esc(c.author || 'Uiverse') + '</a> · ' + esc(LABEL[c.cat] || c.cat) + '</div>' +
      '<div class="row">' +
        '<button class="btn primary" type="button" data-copy="1">نسخ الكود</button>' +
        '<button class="btn ghost" type="button" data-code="1">الكود</button>' +
        '<a class="btn ghost" href="' + esc(c.url) + '" target="_blank" rel="noopener noreferrer">Uiverse ↗</a>' +
      '</div>';
    var code = document.createElement('div');
    code.className = 'code';
    code.innerHTML = '<pre>بيتحمّل…</pre>';
    el.appendChild(stage); el.appendChild(body); el.appendChild(code);

    var full = null;
    function hydrate() {
      if (full) return;
      full = 'loading';
      fetch(API + '?id=' + encodeURIComponent(c.id), { cache: 'force-cache' })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (!j || !j.ok) throw new Error('no');
          full = j;
          stage.innerHTML = '';
          var f = document.createElement('iframe');
          f.setAttribute('sandbox', 'allow-scripts');
          f.srcdoc = previewDoc(j);
          stage.appendChild(f);
          code.querySelector('pre').textContent = fullCode(j);
        })
        .catch(function () { ph.textContent = 'مش قادر أحمّل المعاينة'; full = null; });
    }
    el.__hydrate = hydrate;
    observe(el, hydrate);

    body.querySelector('[data-code]').addEventListener('click', function () {
      code.classList.toggle('on');
      if (code.classList.contains('on')) hydrate();
    });
    body.querySelector('[data-copy]').addEventListener('click', function () {
      hydrate();
      var run = function () {
        if (!full || full === 'loading') { toast('استنى لحظة…'); return; }
        navigator.clipboard.writeText(fullCode(full)).then(function () { toast('اتنسخ مع تعليق الحقوق ✓'); })
          .catch(function () { toast('المتصفح منع النسخ — افتح «الكود» وانسخه'); });
      };
      if (full && full !== 'loading') run();
      else fetch(API + '?id=' + encodeURIComponent(c.id)).then(function (r) { return r.json(); }).then(function (j) { full = j; run(); });
    });
    return el;
  }

  function renderChips() {
    var box = $('chips');
    var cats = Object.keys(state.counts).sort(function (a, b) { return state.counts[b] - state.counts[a]; });
    box.innerHTML = '';
    var all = document.createElement('button');
    all.className = 'chip'; all.type = 'button'; all.setAttribute('aria-pressed', String(!state.cat));
    all.innerHTML = 'الكل <small>' + Object.keys(state.counts).reduce(function (n, k) { return n + state.counts[k]; }, 0) + '</small>';
    all.addEventListener('click', function () { state.cat = ''; state.offset = 0; load(); });
    box.appendChild(all);
    cats.forEach(function (c) {
      var b = document.createElement('button');
      b.className = 'chip'; b.type = 'button'; b.setAttribute('aria-pressed', String(state.cat === c));
      b.innerHTML = esc(LABEL[c] || c) + ' <small>' + state.counts[c] + '</small>';
      b.addEventListener('click', function () { state.cat = c; state.offset = 0; load(); });
      box.appendChild(b);
    });
  }

  function load(more) {
    if (!more) { state.items = []; state.offset = 0; }
    var url = API + '?limit=' + LIMIT + '&q=' + encodeURIComponent(state.q) + '&cat=' + encodeURIComponent(state.cat);
    return fetch(url, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      state.counts = j.counts || {};
      state.total = j.total || 0;
      var items = (j.items || []).slice(state.offset, state.offset + LIMIT);
      state.offset += items.length;
      var grid = $('grid');
      if (!more) grid.innerHTML = '';
      items.forEach(function (c) { grid.appendChild(card(c)); });
      if (!more && !items.length) grid.innerHTML = '<div class="empty" style="grid-column:1/-1">مفيش مكوّنات بالبحث ده.</div>';
      renderChips();
      $('more').hidden = state.offset >= state.total;
      $('stat').textContent = ' — ' + state.total + ' مكوّن في المتجر';
    }).catch(function () {
      $('grid').innerHTML = '<div class="empty" style="grid-column:1/-1">مش قادر أحمّل المكوّنات دلوقتي.</div>';
    });
  }

  var t;
  $('q').addEventListener('input', function (e) {
    clearTimeout(t);
    var v = e.target.value;
    t = setTimeout(function () { state.q = v; load(); }, 260);
  });
  $('more').addEventListener('click', function () { load(true); });
  load();
})();

/* =========================================================================
   Kino Skills — طبقة المهارات (Anthropic Agent Skills) جوه Kino
   الفكرة: الكتالوج (اسم + وصف بس) بيتحط في الطلب. لو الموديل شاف مهارة
   مناسبة بيرد بسطر [[skill:slug]]، وقتها بنقرا SKILL.md كامل ونعيد السؤال
   بيه. ولو المهارة طلبت ملف من ملفاتها بنقراه ونكمل. مفيش تحميل لمهارة
   مش مستخدمة.
   ========================================================================= */
(function (root) {
  'use strict';

  var API = 'https://kino-skills-api.pages.dev/api/skills';
  var CATALOG_URL = '/kino-skills/catalog.json';
  var MANIFEST_URLS = ['/skills/kino-skills.json', '/skills/manifest.json'];
  var UV_API = 'https://kino-skills-api.pages.dev/api/uiverse';
  var MOOD_RX = /(باليت|ألوان|الوان|لون |ثيم|theme|palette|غامق|داكن|فخم|فخمة|مبهج|ملون|هادي|هادئ|طبي|تقني|مستقبل|موقع|صفحة|واجهة|لاندنج|landing|site|page)/i;
  var COMP_RX = /(زرار|أزرار|زر |buttons?\b|لودر|لودنج|loaders?\b|spinner|كارت|كروت|cards?\b|انبوت|إنبوت|inputs?\b|حقل|مفتاح|مفاتيح|toggle|switch|تشيك|checkbox|راديو|radio|تولتيب|tooltips?\b)/i;
  var COMP_CAT = { 'زرار':'buttons','أزرار':'buttons','زر':'buttons','لودر':'loaders','لودنج':'loaders','spinner':'loaders','كارت':'cards','كروت':'cards','انبوت':'inputs','إنبوت':'inputs','حقل':'inputs','مفتاح':'switches','مفاتيح':'switches','toggle':'switches','switch':'switches','تشيك':'checkboxes','checkbox':'checkboxes','راديو':'radio','radio':'radio-buttons','تولتيب':'tooltips' };
  var WORKER = 'https://maytark-ai.maytark.workers.dev';
  var SESSION_KEY = 'kino_session';
  var DEVICE_KEY = 'kino_device';
  var MAX_ROUNDS = 2;

  var state = { loaded: false, libraryLoaded: false, catalog: [], enabled: {}, custom: [], library: [], error: '' };
  var bodyCache = {};
  var routeCache = {};

  function headers(extra) {
    var h = Object.assign({ 'Content-Type': 'application/json' }, extra || {});
    try {
      var t = localStorage.getItem(SESSION_KEY);
      if (t) h.Authorization = 'Bearer ' + t;
      var d = localStorage.getItem(DEVICE_KEY);
      if (d) h['X-Kino-Device'] = d;
    } catch (e) {}
    return h;
  }

  function load() {
    if (state.loaded) return Promise.resolve(state);
    return fetch(CATALOG_URL, { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : { skills: [] }; })
      .then(function (cat) {
        state.catalog = (cat && cat.skills) || [];
        return fetch(API, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
      })
      .then(function (srv) {
        if (srv && Array.isArray(srv.custom)) state.custom = srv.custom;
        if (srv && srv.enabled && typeof srv.enabled === 'object') state.enabled = srv.enabled;
        state.loaded = true;
        return state;
      })
      .catch(function (e) {
        state.error = String(e && e.message || e);
        state.loaded = true;
        return state;
      });
  }

  function fetchManifest() {
    var i = 0;
    function next() {
      if (i >= MANIFEST_URLS.length) return Promise.resolve(null);
      var url = MANIFEST_URLS[i++];
      return fetch(url, { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : next(); })
        .catch(function () { return next(); });
    }
    return next();
  }

  /* مكتبة المهارات المشتركة: /skills/manifest.json — أسماء وأوصاف وروابط SKILL.md */
  function normalizeManifest(man) {
    var list = [];
    if (!man) return list;
    var base = String(man.base || '/skills/');
    if (base.slice(-1) !== '/') base += '/';
    var arr = Array.isArray(man) ? man : (man.skills || man.items || man.entries || []);
    if (!Array.isArray(arr)) return list;
    arr.forEach(function (x) {
      if (!x || typeof x !== 'object') return;
      var name = String(x.name || x.n || x.title || x.slug || '').trim();
      var desc = String(x.description || x.d || x.desc || x.summary || '').replace(/\s+/g, ' ').trim();
      var url = String(x.path || x.url || x.skillUrl || x.skill_url || x.href || x.link || '').trim();
      if (!name) return;
      var id = String(x.id || x.i || x.slug || name);
      if (url && !/^https?:|^\//.test(url)) url = base + url.replace(/^\.?\//, '');
      list.push({
        id: id,
        slug: name.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60),
        name: name, description: desc,
        category: String(x.category || x.c || x.group || 'عام'),
        url: url
      });
    });
    return list;
  }

  /* مكتبة المهارات (1,837 مهارة) بتتحمّل بس في صفحة المهارات، مش في الشات */
  function loadLibrary() {
    if (state.libraryLoaded) return Promise.resolve(state.library);
    return fetchManifest().then(function (man) {
      state.library = normalizeManifest(man);
      state.libraryLoaded = true;
      return state.library;
    }).catch(function () { state.libraryLoaded = true; return state.library; });
  }

  function installedSlugs() {
    var m = {};
    installed().forEach(function (s) { m[s.slug] = true; });
    return m;
  }

  function library() {
    var names = {};
    installed().forEach(function (s) { names[String(s.name).toLowerCase()] = true; });
    return state.library.filter(function (s) { return !names[String(s.name).toLowerCase()]; });
  }

  function installFromLibrary(entry) {
    if (!entry || !entry.url) return Promise.reject(new Error('المهارة دي مش متاحة للتحميل'));
    return fetch(entry.url, { cache: 'force-cache' }).then(function (r) {
      if (!r.ok) throw new Error('مش قادر أحمّل المهارة (' + r.status + ')');
      return r.text();
    }).then(function (md) {
      if (!/^---/.test(md.trim())) {
        md = '---\nname: ' + entry.name + '\ndescription: ' + entry.description.replace(/\n/g, ' ') + '\n---\n' + md;
      }
      return fetch(API, { method: 'POST', headers: headers(), body: JSON.stringify({ action: 'add', markdown: md }) })
        .then(function (r) { return r.json(); });
    }).then(function (res) {
      if (!res || !res.ok) throw new Error(String((res && res.error) || 'التثبيت فشل'));
      state.loaded = false; bodyCache = {}; routeCache = {};
      return load().then(function () { return res.skill; });
    });
  }

  function installed() {
    var out = [];
    state.catalog.forEach(function (s) {
      if (state.enabled[s.slug] === false) return;
      out.push({ slug: s.slug, name: s.name, description: s.description, source: 'bundled' });
    });
    state.custom.forEach(function (s) {
      if (state.enabled[s.slug] === false) return;
      out.push({ slug: s.slug, name: s.name, description: s.description, source: 'custom' });
    });
    return out;
  }

  function skillData(slug) {
    if (bodyCache[slug]) return Promise.resolve(bodyCache[slug]);
    var custom = state.custom.filter(function (s) { return s.slug === slug; })[0];
    if (custom) { bodyCache[slug] = custom; return Promise.resolve(custom); }
    return fetch('/kino-skills/lib/' + encodeURIComponent(slug) + '.json', { cache: 'force-cache' })
      .then(function (r) { if (!r.ok) throw new Error('skill ' + slug + ' not found'); return r.json(); })
      .then(function (j) { bodyCache[slug] = j; return j; });
  }

  /* ---------------- نداء الموديل ---------------- */
  function readSSE(res, onEvent, shouldStop) {
    var reader = res.body.getReader();
    var dec = new TextDecoder();
    var buf = '';
    return (function pump() {
      return reader.read().then(function (r) {
        if (r.done) return;
        buf += dec.decode(r.value, { stream: true });
        var idx, stopNow = false;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          var chunk = buf.slice(0, idx); buf = buf.slice(idx + 2);
          var lines = chunk.split('\n');
          for (var i = 0; i < lines.length; i++) {
            var line = lines[i];
            if (line.indexOf('data:') !== 0) continue;
            var raw = line.slice(5).trim();
            if (!raw || raw === '[DONE]') continue;
            try {
              var ev = JSON.parse(raw);
              if (onEvent(ev) === false) { stopNow = true; break; }
            } catch (e) {}
          }
          if (stopNow) break;
        }
        if (stopNow || (shouldStop && shouldStop())) { try { reader.cancel(); } catch (e) {} return; }
        return pump();
      });
    })();
  }

  function chat(prompt, opts) {
    opts = opts || {};
    var body = { user: prompt, stream: true };
    if (opts.system) body.system = opts.system;
    if (opts.image) body.image = opts.image;
    if (opts.audio) body.audio = opts.audio;
    return fetch(WORKER + '/api/chat', { method: 'POST', headers: headers(), body: JSON.stringify(body) })
      .then(function (res) {
        if (!res.ok) {
          return res.text().then(function (raw) {
            var j = null; try { j = JSON.parse(raw); } catch (e) {}
            var err = new Error(String((j && j.error) || raw || ('HTTP ' + res.status)).slice(0, 240));
            err.status = res.status; err.code = (j && j.code) || '';
            throw err;
          });
        }
        var acc = '', head = '', sources = [], model = '', stopped = false;
        return readSSE(res, function (ev) {
          if (Array.isArray(ev.sources)) sources = ev.sources;
          if (ev.model) model = ev.model;
          if (typeof ev.text === 'string' && ev.text) {
            var next = ev.done ? ev.text : (ev.text.indexOf(acc) === 0 ? ev.text : acc + ev.text);
            acc = next;
            if (head.length < 40) head = acc.slice(0, 40);
            if (/^\s*\[\[skill:/.test(head)) {
              /* الموديل اختار مهارة: بنقطع الستريم وبنقرا المهارة كاملة */
              if (/\]\]/.test(acc) || acc.length > 30) { stopped = true; return false; }
              return;
            }
            if (acc.length < 40) return;               /* ما نرسمش نص ناقص ممكن يطلع سطر مهارة */
            if (opts.onPartial) opts.onPartial(acc);
          }
        }).then(function () { return { text: acc, sources: sources, model: model, stopped: stopped }; });
      });
  }

  /* ---------------- الكتالوج في الطلب ---------------- */
  function catalogBlock() {
    var list = installed();
    if (!list.length) return '';
    var lines = list.map(function (s) {
      return '- ' + s.slug + ': ' + String(s.description || '').replace(/\s+/g, ' ').slice(0, 700);
    });
    return '[Kino Skills — مهارات متاحة]\n' +
      'المهارات دي تعليمات جاهزة. لو طلب المستخدم داخل في وصف مهارة منهم، اكتب أول سطر في الرد كده بالظبط وما تكتبش أي كلمة قبله:\n' +
      '[[skill:slug]]\n' +
      'وبعد السطر ده ما تكملش رد — Kino هيقرا ملف المهارة كامل ويبعتلك الطلب تاني.\n' +
      'لو مفيش مهارة مناسبة، ما تكتبش السطر ده وجاوب الطلب عادي.\n' +
      lines.join('\n') +
      '\n[نهاية المهارات]\n\n';
  }

  function skillBlock(data) {
    var files = (data.files || []).map(function (f) { return f.path; });
    var txt = '[مهارة Kino: ' + data.name + ']\n' +
      'المستخدم طلب حاجة داخلة في المهارة دي. اتبع التعليمات اللي تحت حرفيًا في الرد، وبعدها رد على طلب المستخدم.\n\n' +
      String(data.body || '') + '\n';
    if (data.kino) txt += '\n## إزاي تشتغل جوه Kino\n' + data.kino + '\n';
    if (files.length) {
      txt += '\n[ملفات المهارة — لو التعليمات قالت اقرا ملف، اكتب في أول الرد سطر: [[read: المسار]] وما تكملش، وهنبعتلك الملف]\n' +
        files.map(function (f) { return '- ' + f; }).join('\n') + '\n';
    }
    txt += '\n[نهاية المهارة]\n\n';
    return txt;
  }

  function readMarker(text) {
    var m = /^\s*\[\[read:\s*([^\]]+)\]\]/i.exec(String(text || ''));
    return m ? m[1].trim() : '';
  }
  function skillMarker(text) {
    /* بنقبل السطر حتى لو الستريم اتقطع قبل آخر قوسين */
    var m = /^\s*\[\[skill:\s*([a-z0-9_-]+)/i.exec(String(text || ''));
    return m ? m[1].toLowerCase() : '';
  }

  function fileText(data, path) {
    var p = String(path || '').replace(/^\.?\//, '');
    var f = (data.files || []).filter(function (x) { return x.path === p; })[0];
    return f ? f.text : '';
  }

  /* ---------------- المخرجات: docx / xlsx ---------------- */
  function extractArtifacts(text) {
    var out = [];
    var clean = String(text || '');
    var re = /```kino-(docx|xlsx)\s*\n([\s\S]*?)```/g, m;
    while ((m = re.exec(clean))) {
      var kind = m[1];
      var spec = null;
      try { spec = JSON.parse(m[2].trim()); } catch (e) { spec = null; }
      if (spec) out.push({ kind: kind, spec: spec });
      clean = clean.replace(m[0], '');
    }
    return { text: clean.replace(/\n{3,}/g, '\n\n').trim(), artifacts: out };
  }

  var specs = {};

  function buildArtifact(a) {
    if (a.kind === 'docx') return root.KinoDoc.docx(a.spec);
    if (a.kind === 'xlsx') return root.KinoDoc.xlsx(a.spec);
    return null;
  }

  function download(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
  }

  function mountArtifacts(container) {
    if (!container) return;
    var nodes = container.querySelectorAll('[data-kino-artifacts]');
    Array.prototype.forEach.call(nodes, function (node) {
      if (node.getAttribute('data-mounted') === '1') return;
      var list = specs[node.getAttribute('data-kino-artifacts')] || [];
      node.setAttribute('data-mounted', '1');
      list.forEach(function (a, i) {
        var built = null;
        try { built = buildArtifact(a); } catch (e) { built = null; }
        var card = document.createElement('div');
        card.className = 'kino-file-card';
        var label = a.kind === 'docx' ? 'ملف Word' : 'ملف Excel';
        var name = built ? built.name : (a.kind === 'docx' ? 'kino.docx' : 'kino.xlsx');
        card.innerHTML = '<span class="kino-file-icon">' + (a.kind === 'docx' ? 'W' : 'X') + '</span>' +
          '<span class="kino-file-meta"><b></b><small>' + label + '</small></span>' +
          '<button type="button" class="kino-file-btn">تحميل</button>';
        card.querySelector('b').textContent = name;
        card.querySelector('button').addEventListener('click', function () {
          var b = null;
          try { b = buildArtifact(a); } catch (e) { b = null; }
          if (!b) return;
          download(b.blob, b.name);
          card.querySelector('button').textContent = 'اتحمّل ✓';
        });
        node.appendChild(card);
      });
    });
  }

  /* ---------------- الواجهة اللي المحرك بيستخدمها ---------------- */
  /* مكوّنات Uiverse: لو الطلب بيدور على عنصر واجهة، بنجيب 2 من المتجر
     وبنحقنهم في الطلب بالكود الكامل وتعليق الحقوق. */
  function componentBlock(prompt) {
    var text = String(prompt || '');
    var m = COMP_RX.exec(text);
    if (!m) return Promise.resolve('');
    var cat = COMP_CAT[m[1].toLowerCase()] || '';
    var url = UV_API + '?limit=2&cat=' + encodeURIComponent(cat) + (cat ? '' : '&q=' + encodeURIComponent(text.slice(0, 80)));
    return fetch(url, { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var items = (j && j.items || []).slice(0, 2);
        if (!items.length) return '';
        return Promise.all(items.map(function (it) {
          return fetch(UV_API + '?id=' + encodeURIComponent(it.id), { cache: 'force-cache' })
            .then(function (r) { return r.json(); }).catch(function () { return null; });
        })).then(function (full) {
          var out = '[مكوّنات جاهزة من Uiverse — مكوّنات حقيقية، استخدمها زي ما هي]\n';
          var n = 0;
          full.forEach(function (c) {
            if (!c || !c.ok) return;
            n++;
            out += '\n<!-- ' + c.name + ' by ' + (c.author || 'Uiverse') + ' — ' + c.url + ' (MIT License, Uiverse.io) -->\n' +
              '<style>\n' + c.css + '\n</style>\n' + c.html + '\n';
          });
          if (!n) return '';
          out += '\nقواعد: حُط الكود ده حرفيًا جوه اللي بتبنيه، وما تشيلش تعليق الحقوق (الاسم والرابط والترخيص). عدّل النص أو المقاس لو المستخدم طلب كده وسيب الحقوق.\n[نهاية المكوّنات]\n\n';
          return out;
        });
      })
      .catch(function () { return ''; });
  }

  /* مِزاج: لو الطلب بيبني موقع/صفحة، بنولّد باليتة ونحقنها بالأدوار الخمسة */
  function paletteBlock(prompt) {
    if (!root.Mizaj || !MOOD_RX.test(String(prompt || ''))) return '';
    try {
      var x = root.Mizaj.fromMood(prompt);
      var r = x.res;
      var vars = '  --text: ' + r.light.text + ';\n  --background: ' + r.light.bg + ';\n  --primary: ' + r.light.primary + ';\n  --secondary: ' + r.light.secondary + ';\n  --accent: ' + r.light.accent + ';';
      var dk = '  --text: ' + r.dark.text + ';\n  --background: ' + r.dark.bg + ';\n  --primary: ' + r.dark.primary + ';\n  --secondary: ' + r.dark.secondary + ';\n  --accent: ' + r.dark.accent + ';';
      var fails = r.checks.filter(function (c) { return !c.pass; }).length;
      return '[باليتة مِزاج — استخدمها زي ما هي واذكر الألوان في ردك]\n' +
        'المزاج: ' + x.mood + ' · المخطط: ' + r.gen.scheme + '\n' +
        'الألوان: text ' + r.light.text + ' · bg ' + r.light.bg + ' · primary ' + r.light.primary + ' · secondary ' + r.light.secondary + ' · accent ' + r.light.accent + '\n' +
        'CSS:\n:root {\n' + vars + '\n}\n@media (prefers-color-scheme: dark) {\n  :root {\n' + dk.split('\n').map(function (l) { return '  ' + l; }).join('\n') + '\n  }\n}\n' +
        'التباين: ' + (fails ? fails + ' فحص محتاج تعديل — قول كده بصراحة' : 'كله عدّى WCAG AA') + '\n' +
        'قواعد: استخدم المتغيرات دي في كل الألوان، وما تخترعش ألوان تانية، واذكر الخمس ألوان في آخر الرد.\n[نهاية الباليتة]\n\n';
    } catch (e) { return ''; }
  }

  /* وصفات التكامل: خدمات جاهزة (دفع، تسجيل دخول، إيميل، صور، خطوط، رسوم، صوت...) */
  var RECIPE_API = 'https://kino-skills-api.pages.dev/api/recipes';
  var RECIPE_RX = /(دفع|سلة|اشتراك|شراء|payment|stripe|paymob|fawry|فوري|بيموب|كاش عند الاستلام|تسجيل دخول|تسجيل|لوجين|login|sign ?in|auth|إيميل|ايميل|email|رسالة|فورم|form|تواصل|contact|قاعدة بيانات|داتابيز|database|supabase|firebase|appwrite|pocketbase|clerk|صور|image|أيقون|ايقون|icons|خطوط|font|chart|رسم بياني|خريطة|map|slider|سلايدر|فيديو|video|صوت|audio|موسيقى|أنيميشن|انيميشن|animation|avatar|أفاتار|toast|markdown|syntax|نسخ كود)/i;
  /* مكوّنات 21st.dev اللي اتعاد بناؤها HTML/CSS على هوية Kino:
     لو الطلب بيطلب قسم كامل (هيرو، أسعار، تذييل…) بنجيب واحد من /21st/data.json
     ونحقنه بالكود والحقوق. مصدر البيانات نفس الموقع — مفيش خدمة برّه. */
  var PRO_DATA = '/21st/data.json';
  var PRO_RX = /(هيرو|hero|أسعار|اسعار|باقات|pricing|تذييل|فوتر|footer|شريط تنقل|ناف ?بار|navbar|كانبان|kanban|خط زمني|timeline|شهادات|آراء|testimonial|بينتو|bento|تسجيل دخول|sign ?in|صفحة هبوط|landing)/i;
  var PRO_CAT = { 'هيرو':'أقسام','hero':'أقسام','أسعار':'أسعار','اسعار':'أسعار','باقات':'أسعار','pricing':'أسعار',
    'تذييل':'تذييل','فوتر':'تذييل','footer':'تذييل','شريط تنقل':'تنقل','ناف بار':'تنقل','navbar':'تنقل',
    'كانبان':'لوحات','kanban':'لوحات','خط زمني':'خط زمني','timeline':'خط زمني','شهادات':'شهادات','آراء':'شهادات',
    'testimonial':'شهادات','بينتو':'مزايا','bento':'مزايا','تسجيل دخول':'حسابات','sign in':'حسابات','signin':'حسابات',
    'صفحة هبوط':'أقسام','landing':'أقسام' };
  var proCache = null;
  function proLoad() {
    if (proCache) return Promise.resolve(proCache);
    return fetch(PRO_DATA, { cache: 'force-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { proCache = (j && j.items) || []; return proCache; })
      .catch(function () { proCache = []; return proCache; });
  }
  function proBlock(prompt) {
    var m = PRO_RX.exec(String(prompt || ''));
    if (!m) return Promise.resolve('');
    var cat = PRO_CAT[m[1].toLowerCase()] || '';
    return proLoad().then(function (items) {
      if (!items.length) return '';
      var c = null;
      for (var i = 0; i < items.length; i++) { if (cat && items[i].cat === cat) { c = items[i]; break; } }
      c = c || items[0];
      if (!c || !c.html) return '';
      return '\n<!-- ' + c.inspiredBy + ' — ' + c.authorName + ' (' + c.author + ') · 21st.dev · ' + c.license + ' — source: ' + c.source + ' -->\n' +
        '<style>\n' + c.css + '\n</style>\n' + c.html + '\n' +
        '\nقاعدة: المكوّن ده HTML/CSS عادي على هوية Kino — حُطه زي ما هو جوه الصفحة، وسيب تعليق الحقوق، وما تحطش أي لينك لموقع تاني.\n';
    });
  }

  function recipeBlock(prompt) {
    var text = String(prompt || '');
    if (!RECIPE_RX.test(text)) return Promise.resolve('');
    var q = (text.match(RECIPE_RX) || [''])[0];
    return fetch(RECIPE_API + '?q=' + encodeURIComponent(q) + '&limit=3', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var items = (j && j.items || []).slice(0, 3);
        if (!items.length) return '';
        return Promise.all(items.map(function (it) {
          return fetch(RECIPE_API + '?id=' + encodeURIComponent(it.id), { cache: 'force-cache' })
            .then(function (r) { return r.json(); }).catch(function () { return null; });
        })).then(function (full) {
          var out = '[وصفات جاهزة من مكتبة Kino — خدمات حقيقية بكود شغّال]\n';
          var n = 0;
          full.forEach(function (r) {
            if (!r || !r.ok) return;
            n++;
            out += '\n### ' + r.name + ' — ' + r.lic + (r.attr === 'yes' ? ' (النسبة مطلوبة)' : r.attr === 'maybe' ? ' (النسبة حسب المصدر)' : ' (بدون نسبة)') + '\n' +
              'المجاني: ' + r.free + '\n' +
              (r.server ? 'محتاج سيرفر/مفتاح سري: أيوه — ما تشغّلوش في صفحة ساكنة، وقول للمستخدم إنه محتاج سيرفر.\n' : '') +
              'امتى: ' + r.when + '\n' + (r.note ? 'تحذير: ' + r.note + '\n' : '') +
              'الكود:\n```\n' + r.snippet + '\n```\n' + (r.url ? 'المصدر: ' + r.url + '\n' : '');
          });
          if (!n) return '';
          out += '\nقواعد: اختار واحدة بس من دول لو مناسبة للطلب، واذكر في أول الرد سطر واحد: «اخترت X لأنه …». استخدم الكود زي ما هو أو عدّله على الطلب. لو الخدمة محتاجة سيرفر أو مفتاح سري، قول ده صريح للمستخدم. لو مفيش واحدة مناسبة، تجاهلهم.\n[نهاية الوصفات]\n\n';
          return out;
        });
      })
      .catch(function () { return ''; });
  }

  function ask(prompt, opts) {
    opts = opts || {};
    return Promise.all([componentBlock(prompt), recipeBlock(prompt), proBlock(prompt)]).then(function (pre) {
      var cpre = pre[0], rpre = pre[1], ppre = pre[2];
      var pal = paletteBlock(prompt);
      var p = (pal || '') + (rpre || '') + (ppre || '') + (cpre || '') + prompt;
      return load().then(function () {
        var list = installed();
        if (!list.length) return chat(p, opts);
        var key = String(prompt).slice(0, 200);
        if (routeCache[key] !== undefined) return pass2(p, routeCache[key], opts);
        return route(prompt).then(function (slug) {
          routeCache[key] = slug || '__none__';
          return pass2(p, routeCache[key], opts);
        });
      });
    });
  }

  /* الراوتر: نداء صغير منفصل بيختار مهارة واحدة أو مفيش. أوضح وأثبت من
     إننا نطلب من الموديل نفسه يكتب سطر خاص وسط رده. */
  var CASUAL = /^\s*(هاي|هلا|أهلا|اهلا|السلام|سلام|صباح|مساء|ازيك|إزيك|عامل|اخبارك|شكرا|شكرًا|تسلم|تمام|ماشي|اوك|أوك|ok|hi|hey|hello|thanks|thank you|bye|سلامو)\b/i;

  function route(prompt) {
    var list = installed();
    if (!list.length) return Promise.resolve('');
    var text = String(prompt || '').trim();
    if (text.length < 12 || CASUAL.test(text)) return Promise.resolve('');
    var lines = list.map(function (s) {
      return '- ' + s.slug + ': ' + String(s.description || '').replace(/\s+/g, ' ').slice(0, 500);
    }).join('\n');
    var q = 'المهارات المتاحة:\n' + lines + '\n\nطلب المستخدم:\n' + text.slice(0, 1500) +
      '\n\nاختر مهارة واحدة بس لو الطلب داخل في وصفها، واكتب اسمها زي ما هو مكتوب (مثال: docx). ' +
      'لو مفيش مهارة مناسبة اكتب: none. اكتب كلمة واحدة بس ومفيش أي شرح.';
    return chat(q, {
      system: 'You are a skill router. Read the available skills and the user request, then reply with exactly one skill id from the list, or the word none. No other text.',
      onPartial: null
    }).then(function (r) { return pickSlug(r.text, list); }).catch(function () { return ''; });
  }

  function pickSlug(text, list) {
    var t = String(text || '').toLowerCase();
    if (!t.trim()) return '';
    if (/\bnone\b/.test(t) && !list.some(function (s) { return t.indexOf(s.slug) === 0; })) return '';
    var best = '';
    list.forEach(function (s) {
      var re = new RegExp('(^|[^a-z0-9_-])' + s.slug.replace(/[-]/g, '\\-') + '([^a-z0-9_-]|$)', 'i');
      if (re.test(t) && s.slug.length > best.length) best = s.slug;
    });
    return best;
  }

  /* نسخة خفيفة للمحركات اللي بتبني الطلب بنفسها (بيتا): بترجّع نص الطلب
     بعد ما تحط قدامه تعليمات المهارة المناسبة */
  function prefix(prompt, opts) {
    opts = opts || {};
    return Promise.all([componentBlock(prompt), recipeBlock(prompt), proBlock(prompt)]).then(function (pre) {
      var cpre = pre[0], rpre = pre[1], ppre = pre[2];
      var base = paletteBlock(prompt) + (rpre || '') + (ppre || '') + (cpre ? cpre + prompt : prompt);
      return load().then(function () {
      if (!installed().length) return { text: base, skill: null };
      return route(prompt).then(function (slug) {
        if (!slug) return { text: base, skill: null };
        return skillData(slug).then(function (data) {
          return { text: skillBlock(data) + 'طلب المستخدم:\n' + base, skill: { slug: slug, name: data.name }, data: data };
        });
      });
      });
    }).catch(function () { return { text: prompt, skill: null }; });
  }

  function pass2(prompt, slug, opts, round) {
    round = round || 0;
    if (slug === '__none__') return chat(prompt, opts);
    return skillData(slug).then(function (data) {
      var body = skillBlock(data) + 'طلب المستخدم:\n' + prompt;
      var o = Object.assign({}, opts, { watchSkill: false, skill: data });
      var seen = {};
      function once(text) {
        var want = readMarker(text);
        if (!want || round >= MAX_ROUNDS) return Promise.resolve(null);
        var ft = fileText(data, want);
        if (!ft) return Promise.resolve(null);
        seen[want] = true;
        var extra = '[محتوى الملف ' + want + ' من المهارة]\n' + String(ft).slice(0, 24000) + '\n[نهاية الملف]\n\n';
        return chat(extra + body, o).then(function (r) {
          return once(r.text).then(function (later) { return later || r; });
        });
      }
      return chat(body, o).then(function (r) {
        return once(r.text).then(function (again) {
          var out = again || r;
          out.skill = { slug: slug, name: data.name };
          return out;
        });
      });
    }).catch(function (e) {
      var err = new Error(String(e && e.message || e));
      err.skillFailed = slug;
      throw err;
    });
  }

  root.KinoSkills = {
    load: load,
    list: installed,
    library: library,
    loadLibrary: loadLibrary,
    installFromLibrary: installFromLibrary,
    ask: ask,
    prefix: prefix,
    componentBlock: componentBlock,
    recipeBlock: recipeBlock,
    proBlock: proBlock,
    paletteBlock: paletteBlock,
    extractArtifacts: extractArtifacts,
    mountArtifacts: mountArtifacts,
    registerSpecs: function (id, list) { specs[id] = list || []; },
    state: state,
    invalidate: function () { state.loaded = false; bodyCache = {}; routeCache = {}; }
  };
})(window);

/* =========================================================================
   Kino beta — طبقة التصميم الحقيقية
   كل صورة هنا من صوره، وكل بيانات هنا من رد السيرفر أو من ويكيبيديا.
   اللي لسه محاكاة بيبان عليه وسم «محاكاة».
   ========================================================================= */
(function () {
  'use strict';

  var WORKER = 'https://maytark-ai.maytark.workers.dev';

  var ART = {
    bg: {
      curve: 'art/bg-curve.jpg',
      sun: 'art/bg-sun.jpg',
      twofaces: 'art/bg-twofaces.jpg',
      face: 'art/bg-face.jpg',
      tower: 'art/bg-tower.jpg'
    },
    k: 'art/k-raw.jpg',
    statues: [
      { src: 'art/st-philosopher-cut.png', label: 'تمثال مفكر مع لابتوب', masked: false },
      { src: 'art/st-phone-cut.png', label: 'تمثال جالس بهاتف أحمر', masked: false },
      { src: 'art/st-book.jpg', label: 'تمثال يقرأ في كتاب', masked: true },
      { src: 'art/st-think.jpg', label: 'تمثال حجري متأمل', masked: true }
    ]
  };

  /* الخلفيات الفنية للردود العادية: لكل صورة سكريم ولون نص يناسبها */
  var ART_CARDS = [
    { key: 'curve', scrim: 'linear-gradient(180deg, rgba(255,255,255,.90) 0%, rgba(255,255,255,.82) 55%, rgba(109,1,26,.30) 100%)', color: '#18070c', tagBg: 'rgba(109,1,26,.10)', tagColor: '#6D011A' },
    { key: 'sun', scrim: 'linear-gradient(180deg, rgba(0,0,0,.42) 0%, rgba(0,0,0,.55) 60%, rgba(0,0,0,.78) 100%)', color: '#ffffff', tagBg: 'rgba(0,0,0,.5)', tagColor: '#ffc9d5' },
    { key: 'twofaces', scrim: 'linear-gradient(180deg, rgba(0,0,0,.30) 0%, rgba(0,0,0,.48) 55%, rgba(0,0,0,.76) 100%)', color: '#ffffff', tagBg: 'rgba(0,0,0,.5)', tagColor: '#ffc9d5' },
    { key: 'face', scrim: 'linear-gradient(180deg, rgba(0,0,0,.34) 0%, rgba(0,0,0,.52) 55%, rgba(0,0,0,.80) 100%)', color: '#ffffff', tagBg: 'rgba(0,0,0,.5)', tagColor: '#ffc9d5' },
    { key: 'tower', scrim: 'linear-gradient(180deg, rgba(0,0,0,.30) 0%, rgba(0,0,0,.50) 55%, rgba(0,0,0,.80) 100%)', color: '#ffffff', tagBg: 'rgba(0,0,0,.5)', tagColor: '#ffc9d5' }
  ];

  var TIERS = { free: '', plus: 'plus', pro: 'pro', max: 'max', guest: '' };
  var tier = 'free';

  function $(id) { return document.getElementById(id); }
  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function token() { try { return localStorage.getItem('kino_session') || ''; } catch (e) { return ''; } }
  function device() { try { return window.kinoDeviceId ? String(window.kinoDeviceId() || '') : ''; } catch (e) { return ''; } }
  function headers(extra) {
    var h = Object.assign({}, extra || {});
    var t = token(); if (t) h.Authorization = 'Bearer ' + t;
    var d = device(); if (d) h['X-Kino-Device'] = d;
    return h;
  }
  function todayText() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
  }
  function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }

  /* ---------------- الشارات: من الباقة الحقيقية ---------------- */
  function badgeSvg() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
  }
  function badgeHtml(t) {
    var k = TIERS[t] || '';
    if (!k) return '';
    return '<span class="k-badge k-badge--' + k + '" title="' + esc(k.toUpperCase()) + '">' + badgeSvg() + '</span>';
  }
  function setTier(t) {
    tier = TIERS.hasOwnProperty(t) ? t : 'free';
    /* الشارة بترسم في مكان واحد: renderUserAvatars في app.js من نفس state.tier */
    if (typeof window.kinoSetTier === 'function') window.kinoSetTier(tier);
  }
  function refreshTier() {
    return fetch(WORKER + '/api/plan', { headers: headers(), cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || j.ok !== true) return;
        setTier(j.guest ? 'guest' : String(j.plan || 'free'));
      })
      .catch(function () {});
  }

  /* ---------------- علامة K الكريستال على عنابي ---------------- */
  function markHtml(size) {
    var s = size || 36;
    return '<span class="k-mark" style="width:' + s + 'px;height:' + s + 'px;border-radius:' + Math.round(s / 3.6) + 'px">' +
      '<img src="' + ART.k + '" alt="Kino"></span>';
  }
  function paintBrand() {
    var btn = $('brandHomeBtn');
    if (!btn) return;
    var box = btn.querySelector('div');
    if (!box || box.querySelector('.k-mark')) return;
    box.className = 'shrink-0';
    box.innerHTML = markHtml(38);
  }

  /* ---------------- شاشة الترحيب ---------------- */
  function paintWelcome() {
    var el = $('welcomeScreen');
    if (!el) return;
    el.className = 'k-poster animate-fade-up my-5 shadow-2xl';
    el.setAttribute('data-k-overlay','welcome');
    el.removeAttribute('style');
    el.innerHTML =
      '<div class="k-poster__art" aria-hidden="true"><img src="' + ART.k + '" alt=""></div>' +
      '<div class="k-poster__body">' +
        '<div class="k-poster__top">' +
          '<div class="k-chip">' +
            '<div id="welcomeAvatarBox" class="relative w-11 h-11 shrink-0"></div>' +
            '<div><div id="welcomeUserName" class="k-chip__name">زائر</div>' +
            '<div id="welcomeUserHandle" class="k-chip__handle">@visitor</div></div>' +
          '</div>' +
          '<div class="k-year"><b id="posterYear">2026</b><span>KINO</span></div>' +
        '</div>' +
        '<div class="k-dateblock">' +
          '<div id="liveDateDisplay" class="k-big">15 ديسمبر</div>' +
          '<div id="liveTimeDisplay" class="k-time">08:32 PM</div>' +
        '</div>' +
        '<div>' +
          '<div id="welcomeGreetingMessage" class="k-copy"></div>' +
          '<button type="button" class="k-cta" data-k-start>ابدا</button>' +
        '</div>' +
      '</div>';
    var start = el.querySelector('[data-k-start]');
    if (start) start.addEventListener('click', function () {
      document.body.classList.remove('kb-gate-on');
      try { sessionStorage.setItem('kino_beta_entered','1'); } catch (e) {}
      if (window.kinoSetSection) window.kinoSetSection('chat');
      window.scrollTo(0, 0);
    });
  }

  /* ---------------- بطاقة التحديث: من updates.json ---------------- */
  var UPDATES_URL = 'updates.json';
  var SEEN_KEY = 'kino_seen_update';

  function loadUpdates() {
    return fetch(UPDATES_URL, { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .catch(function () { return null; });
  }
  function paintUpdate(data) {
    var el = $('updatesScreen');
    if (!el) return;
    var wasHidden = el.classList.contains('hidden');
    el.className = 'k-update animate-fade-up my-5 shadow-2xl' + (wasHidden ? ' hidden' : '');
    el.setAttribute('data-k-overlay', 'updates');
    el.removeAttribute('style');
    var items = (data && data.items) || [];
    el.innerHTML =
      '<div class="k-update__art" aria-hidden="true"><img src="' + ART.k + '" alt=""></div>' +
      '<div class="k-update__body">' +
        '<div class="k-poster__top">' +
          '<div class="k-chip">' +
            '<div id="updatesAvatarBox" class="relative w-11 h-11 shrink-0"></div>' +
            '<div><div id="updatesUserName" class="k-chip__name">زائر</div>' +
            '<div id="updatesUserHandle" class="k-chip__handle">@visitor</div></div>' +
          '</div>' +
          '<div class="k-year"><b id="updatesYear">2026</b><span>UPDATE</span></div>' +
        '</div>' +
        '<div class="k-update__label">تاريخ اليوم</div>' +
        '<div id="updateTodayDate" class="k-update__big">—</div>' +
        '<h2 id="updateMainTitle" class="k-update__under">' + esc((data && data.title) || 'تحديث جديد') + '</h2>' +
        '<span class="k-update__pill">' + esc((data && data.version) || 'إشعار النظام') + '</span>' +
        '<ul id="updateBodyText" class="k-update__list">' +
          items.map(function (it) { return '<li>' + esc(it) + '</li>'; }).join('') +
        '</ul>' +
        '<div class="k-update__foot">' +
          '<button type="button" id="backFromUpdatesBtn" class="k-cta">العودة للمحادثة</button>' +
        '</div>' +
      '</div>';
    var back = $('backFromUpdatesBtn');
    if (back) back.addEventListener('click', function () {
      try { localStorage.setItem(SEEN_KEY, String((data && data.version) || '1')); } catch (e) {}
      if (typeof window.kinoSetSection === 'function') window.kinoSetSection('chat');
    });
    if (typeof window.kinoRefreshAvatars === 'function') window.kinoRefreshAvatars();
    if (typeof window.kinoRefreshClock === 'function') window.kinoRefreshClock();
    var dEl = $('updateTodayDate');
    if (dEl) dEl.textContent = todayText();
    setTier(tier);
  }
  function bootUpdate() {
    return loadUpdates().then(function (data) {
      if (!data) return;
      paintUpdate(data);

    });
  }

  /* ---------------- ويكيبيديا: بحث حقيقي بمصادر حقيقية ---------------- */
  var WIKI = 'https://ar.wikipedia.org/w/api.php';
  var EN_WIKI = 'https://en.wikipedia.org/w/api.php';
  /* سؤال المستخدم مش عنوان موسوعة: نشيل كلمات السؤال قبل البحث */
  function searchQuery(p) {
    var q = String(p || '').replace(/[؟?.,!،:]/g, ' ').replace(/\s+/g, ' ').trim();
    q = q.replace(/^(ايه|إيه|ايه هي|إيه هي|ما هو|ما هي|مين|من هو|من هي|عرفني|عرفني عن|احكي لي|حكاية|قول لي|اشرح لي|ايه حكاية)\s+/, '');
    /* طلبات الأسلوب مش جزء من اسم الموضوع: "أفلاطون بجملة واحدة فقط" -> "أفلاطون" */
    q = q.replace(/(بجملة واحدة فقط|بجملة واحدة|بجمله واحده|في سطرين|في سطر واحد|باختصار|مختصر|فقط|لو سمحت|من فضلك|جاوبني|جاوب|اكتب لي|اكتب|قول لي|قولي)/g, ' ')
      .replace(/\s+/g, ' ').trim();
    return q.trim() || String(p || '').trim();
  }
  function wikiSearch(q) {
    var url = (/\p{Script=Arabic}/u.test(q) ? WIKI : EN_WIKI) + '?action=query&format=json&origin=*&generator=search' +
      '&gsrsearch=' + encodeURIComponent(q) + '&gsrlimit=5' +
      '&prop=extracts|pageimages|info&inprop=url&piprop=thumbnail&pithumbsize=1200' +
      '&exintro=1&explaintext=1&exsentences=4';
    var ctl = ('AbortController' in window) ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 7000);
    return fetch(url, { signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        clearTimeout(timer);
        var pages = (j && j.query && j.query.pages) ? j.query.pages : null;
        if (!pages) return null;
        var arr = Object.keys(pages).map(function (k) { return pages[k]; });
        arr.sort(function (a, b) { return (a.index || 99) - (b.index || 99); });
        /* اختيار أقرب صفحة للسؤال: الأولى في الترتيب اللي عنوانها فيه كلمة من السؤال */
        function norm(x) {
          return String(x || '').replace(/[\u064B-\u0652]/g, '')
            .split(/\s+/).map(function (w) { return w.replace(/^ال/, ''); }).join(' ')
            .replace(/[^\u0621-\u064Aa-zA-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
        }
        var toks = norm(q).split(' ').filter(function (t) { return t.length > 2; });
        var pick = null, bestScore = -1e9;
        arr.forEach(function (x) {
          var t = norm(x.title);
          var hits = toks.filter(function (k) { return t.indexOf(k) >= 0; }).length;
          var score = hits * 100 - t.length;
          if (score > bestScore) { bestScore = score; pick = x; }
        });
        var p = pick || arr[0];
        if (!p || !p.extract) return null;
        var match = toks.length ? toks.filter(function (k) { return norm(p.title).indexOf(k) >= 0; }).length / toks.length : 0;
        return {
          title: String(p.title || ''), match: match,
          extract: String(p.extract || ''),
          image: p.thumbnail ? String(p.thumbnail.source || '') : '',
          pageUrl: String(p.fullurl || ''),
          all: arr.map(function (x) { return { title: String(x.title || ''), url: String(x.fullurl || '') }; })
        };
      })
      .catch(function () { clearTimeout(timer); return null; });
  }

  function imageOrientation(src) {
    return new Promise(function (resolve) {
      if (!src) return resolve('');
      var img = new Image();
      var timer = setTimeout(function () { resolve(''); }, 5000);
      img.onload = function () {
        clearTimeout(timer);
        resolve(img.naturalWidth >= img.naturalHeight ? 'landscape' : 'portrait');
      };
      img.onerror = function () { clearTimeout(timer); resolve(''); };
      img.src = src;
    });
  }


  /* ---------------- ماركداون بسيط: الرد بييجي من الموديل بماركداون ---------------- */
  function inline(t) {
    var x = esc(t);
    x = x.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    x = x.replace(/`([^`]+)`/g, '<code class="k-md-code">$1</code>');
    x = x.replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    x = x.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    return x;
  }
  function md(src) {
    var lines = String(src || '').split('\n');
    var out = [], list = null, inFence = false, fence = [];
    function closeList() { if (list) { out.push('</' + list + '>'); list = null; } }
    function closeFence() {
      out.push('<div class="k-codeblock"><div class="k-copybar"><button type="button" class="k-copy-btn" data-k-copy aria-live="polite">كوبي</button></div><pre class="k-pre" dir="ltr" style="direction:ltr;text-align:left;unicode-bidi:isolate">' +
        '<code style="display:block;direction:ltr;text-align:left;unicode-bidi:isolate">' + esc(fence.join('\n')) + '</code></pre></div>');
      inFence = false; fence = [];
    }
    lines.forEach(function (raw) {
      if (/^\s*```/.test(raw)) {
        if (inFence) { closeFence(); } else { closeList(); inFence = true; fence = []; }
        return;
      }
      if (inFence) { fence.push(raw); return; }
      var line = raw.replace(/\s+$/, '');
      if (!line.trim()) { closeList(); return; }
      var h = /^(#{1,6})\s+(.*)$/.exec(line);
      if (h) { closeList(); out.push('<div class="k-md-h">' + inline(h[2]) + '</div>'); return; }
      var b = /^\s*([*\-•])\s+(.*)$/.exec(line);
      if (b) { if (list !== 'ul') { closeList(); out.push('<ul class="k-md-ul">'); list = 'ul'; } out.push('<li>' + inline(b[2]) + '</li>'); return; }
      var n = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
      if (n) { if (list !== 'ol') { closeList(); out.push('<ol class="k-md-ol">'); list = 'ol'; } out.push('<li>' + inline(n[2]) + '</li>'); return; }
      if (/^\s*(---|___|\*\*\*)\s*$/.test(line)) { closeList(); out.push('<hr class="k-md-hr">'); return; }
      closeList();
      out.push('<p>' + inline(line) + '</p>');
    });
    if (inFence) closeFence();
    closeList();
    return out.join('');
  }

  function paragraphs(text) {
    return String(text || '')
      .split(/\n{2,}/)
      .map(function (s) { return s.trim(); })
      .filter(Boolean);
  }

  /* هل الرد فيه كود حقيقي؟ نستخرج البلوك نفسه، مش مثال جاهز */
  function extractCode(text) {
    var src = String(text || '');
    var re = /```([a-zA-Z0-9+#._-]*)[ \t]*\r?\n([\s\S]*?)```/g;
    var best = null, m;
    while ((m = re.exec(src))) {
      if (!best || m[2].length > best.code.length) {
        best = { lang: m[1] || '', code: m[2], index: m.index, len: m[0].length };
      }
    }
    if (!best && src.indexOf('```') >= 0) {
      var i = src.indexOf('```');
      var rest = src.slice(i + 3).replace(/^[a-zA-Z0-9+#._-]*[ \t]*\r?\n/, '');
      if (rest.trim().length > 20) best = { lang: '', code: rest, index: i, len: src.length - i };
    }
    if (best) {
      var intro = (src.slice(0, best.index) + '\n' + src.slice(best.index + best.len))
        .replace(/```[a-zA-Z0-9+#._-]*/g, ' ').trim();
      return { lang: best.lang, code: best.code.replace(/\s+$/, ''), intro: intro.slice(0, 600) };
    }
    var t = src.trim();
    var lines = t.split('\n');
    if (lines.length >= 4) {
      var codeish = lines.filter(function (l) {
        return /^\s*(import |from |const |let |var |function |def |class |#include|public |private |return |if \(|for \(|while \(|<\/?[a-z]|\{|\}|;)\s*/.test(l);
      }).length;
      if (codeish / lines.length > 0.5) return { lang: '', code: t, intro: '' };
    }
    return null;
  }

  function looksLikeLookup(prompt, text) {
    var p = String(prompt || '').trim();
    if (!p || p.charAt(0) === '/') return false;
    var t = String(text || '').trim();
    if (t.length < 24) return false;                 /* رد فاضي أو رسالة خطأ */
    /* سلام/دردشة قصيرة: مش سؤال معرفة، تفضل على كارت الفن */
    if (/(الرسالة السابقة|الرسالة اللي فاتت|قلت(?:ها|ه)? لك|قلتها لك|في الكلام ده|earlier message|previous message|i told you)/i.test(p)) return false;
    if (/^(السلام|سلام|ازيك|إزيك|عامل ايه|صباح|مساء|شكرا|شكراً|تسلم|تمام|ماشي|اوك|أوك|hello|hi|hey|thanks)/i.test(p) && t.length < 180) return false;
    /* سؤال معرفة قصير لازم يتأثر برضه: البوستر الكامل للردود القصيرة */
    var looksQuestion = /[؟?]/.test(p) || /^(من|ما|ماذا|ايه|إيه|مين|امتى|إمتى|فين|أين|ازاي|إزاي|ليه|لماذا|كم|هل|كيف|متى|عرفني|احكي|اشرح|قول لي)(?:\s|$)/.test(p);
    if (looksQuestion) return true;
    return t.length >= 180;
  }

  /* ---------------- بناء بطاقات الرد ---------------- */
  function srcButton(msg, count) {
    if (!count) return '';
    return '<button type="button" class="k-srcbtn" data-k-src="' + msg.id + '">المصادر (' + count + ')</button>';
  }

  function headRow(model, srcBtn) {
    return '<div class="k-row">' +
      '<span class="k-brandline">Kino' + (model ? ' · ' + esc(model) : '') + '</span>' +
      (srcBtn || '') +
      '</div>';
  }

  function codeCard(msg, code, text, model, srcBtn) {
    return '<div class="k-code animate-fade-up" data-msg-id="' + msg.id + '">' +
      '<div class="k-code__head"><span>KINO<span class="k-dot">.</span> CODE</span><span>CHARACTER · 4–7s</span></div>' +
      '<div class="k-code__grid">' +
        '<div class="k-code__stage" data-k-overlay="statue" data-msg-id="' + msg.id + '">' +
          '<div class="k-halo"></div>' +
          '<div class="k-statue" data-k-statue="' + msg.id + '"><img src="' + ART.statues[0].src + '" alt=""></div>' +
          '<div class="k-code__label" data-k-statue-label="' + msg.id + '">' + esc(ART.statues[0].label) + '</div>' +
        '</div>' +
        '<div class="k-code__text">' +
          headRow(model, srcBtn) +
          '<div class="k-code__title">' + (code.lang ? '<span dir="ltr">' + esc(code.lang.toUpperCase()) + '</span> · ' : '') + 'كود من رد Kino</div>' +
          '<div class="k-code__sub">الكود اللي رجع فعلاً · مش مثال</div>' +
          '<div class="k-code__intro">' + md(text) + '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function fullBleed(msg, v, text, model, srcBtn) {
    var paras = paragraphs(text).slice(0, 4);
    return '<div class="k-full animate-fade-up" data-k-overlay="portrait" data-msg-id="' + msg.id + '">' +
      '<div class="k-full__art" aria-hidden="true"><img src="' + esc(v.image) + '" alt=""></div>' +
      '<div class="k-full__body">' +
        headRow(model, srcBtn) +
        '<button type="button" class="k-full__name" data-k-name="' + msg.id + '">' + esc(v.title) + '</button>' +
        '<div class="k-full__sub">' + esc(v.subtitle || '') + '</div>' +
        '<div class="k-full__details">' + md(text) + '</div>' +
      '</div>' +
    '</div>';
  }

  function searchCard(msg, v, text, model, srcBtn) {
    var paras = paragraphs(text).slice(0, 4);
    return '<div class="k-search animate-fade-up" ' + (v.image ? 'data-k-overlay="landscape" ' : '') + 'data-msg-id="' + msg.id + '">' +
      '<div class="k-search__grid">' +
        '<div class="k-search__text">' +
          headRow(model, srcBtn) +
          '<div class="k-search__kicker">نتيجة بحث · ويكيبيديا</div>' +
          '<button type="button" class="k-search__name" data-k-name="' + msg.id + '">' + esc(v.title) + '</button>' +
          '<div class="k-search__sub">' + esc(v.subtitle || '') + '</div>' +
          '<div class="k-search__details">' + md(text) + '</div>' +
          '<div class="k-search__hint">↑ اضغط على الاسم لعرض المصادر</div>' +
        '</div>' +
        (v.image ? '<div class="k-search__media"><img src="' + esc(v.image) + '" alt=""></div>' : '') +
      '</div>' +
    '</div>';
  }

  function artCard(msg, text, model, srcBtn) {
    var c = ART_CARDS[hash(String(text).slice(0, 40)) % ART_CARDS.length];
    return '<div class="k-art animate-fade-up" data-k-overlay="art" data-msg-id="' + msg.id + '">' +
      '<div class="k-art__bg" aria-hidden="true"><img src="' + ART.bg[c.key] + '" alt=""></div>' +
      '<div class="k-art__scrim" style="background:' + c.scrim + '"></div>' +
      '<div class="k-art__body">' +
        headRow(model, srcBtn) +
        '<div class="k-art__text" style="color:' + c.color + '">' + md(text) + '</div>' +
      '</div>' +
    '</div>';
  }

  function answerHtml(msg) {
    var r = msg.real || {};
    var text = String(r.text || '');
    var srcs = Array.isArray(r.sources) ? r.sources : [];
    var model = r.model || '';
    var btn = srcButton(msg, srcs.length);
    if (!text.trim() && !msg.visual) return '';
    if (msg.compact) return '<div class="kb-compact-reply">' + headRow(model, btn) + md(text) + '</div>';
    var code = extractCode(text);
    if (code) return codeCard(msg, code, text, model, btn);
    var v = msg.visual;
    /* البوستر بعرض كامل لما الرد قصير ومقروء فوق الصورة. الرد الطويل بيروح للكارت
       لأن النص الطويل فوق صورة بيبقى غير مقروء — اتغيّر عن الأصل ومذكور في التقرير. */
    var shortAnswer = text.length <= 700;
    if (v && v.title && v.image && v.orientation === 'portrait' && shortAnswer) return fullBleed(msg, v, text, model, btn);
    if (v && v.title && v.orientation) return searchCard(msg, v, text, model, btn);
    if (v && v.title && !v.image) return searchCard(msg, v, text, model, btn);
    return artCard(msg, text, model, btn);
  }

  /* ---------------- إثراء الرد بمصادر وصورة حقيقية ---------------- */
  function photoQuery(prompt) {
    var p = String(prompt || '').trim();
    if (/[\n]/.test(p) || p.length > 160) return '';
    var m = /^(?:(?:هات|وريني|اعرض(?: لي)?|أرني|ممكن|عايز|أريد)\s+)?(?:لي\s+)?(?:صورة|صوره|صور)\s+(?:لـ\s*)?(.+)$/iu.exec(p)
      || /^(?:show me |find me |find |give me )?(?:a |the )?(?:photo|picture|image) of (.+)$/i.exec(p);
    return m ? searchQuery(m[1]).replace(/^ل(?=ال)/, '').trim() : '';
  }
  function findVisual(q, exactPhoto) {
    return wikiSearch(q).then(function (w) {
      if (!w || (exactPhoto && (!w.image || w.match < 1))) return null;
      return imageOrientation(w.image).then(function (o) {
        if (exactPhoto && !o) return null;
        var goodImage = o ? w.image : '';
        return { visual: {
          title: w.title,
          subtitle: (/\p{Script=Arabic}/u.test(q) ? 'ويكيبيديا' : 'Wikipedia') + ' · ' + w.title,
          image: goodImage, pageUrl: w.pageUrl, orientation: o
        }, sources: (w.all || []).filter(function (a) { return !!a.url; }).map(function (a) {
          return {title:a.title, url:a.url, source:'Wikipedia'};
        }) };
      });
    });
  }
  var enrichQueue = new Set();
  function enrich(msg, prompt) {
    if (!msg || !msg.real || msg.visual || enrichQueue.has(msg.id)) return Promise.resolve();
    if (!looksLikeLookup(prompt, msg.real.text) || extractCode(msg.real.text)) return Promise.resolve();
    enrichQueue.add(msg.id);
    return findVisual(searchQuery(prompt), false).then(function (x) {
      if (!x || !x.visual) return;
      var srcs = (msg.real.sources || []).slice();
      x.sources.forEach(function (a) { if (!srcs.some(function (s) { return s.url === a.url; })) srcs.push(a); });
      msg.real.sources = srcs;
      msg.visual = x.visual;
      if (typeof window.kinoRerender === 'function') window.kinoRerender();
    }).catch(function () {}).finally(function () { enrichQueue.delete(msg.id); });
  }

  /* ---------------- المصادر ---------------- */
  function openSources(msgId) {
    var kb = window.__kb;
    var list = (kb && kb.state && kb.state.messages) ? kb.state.messages : [];
    var msg = null;
    for (var i = 0; i < list.length; i++) if (list[i].id === msgId) msg = list[i];
    if (!msg) return;
    var srcs = (msg.real && msg.real.sources) || [];
    var modal = $('sourcesModal'), title = $('sourcesModalTitle'), box = $('sourcesModalList');
    if (!modal || !box) return;
    var name = (msg.visual && msg.visual.title) || 'الرد';
    title.textContent = srcs.length ? 'المصادر: ' + name : 'مفيش مصادر لهذا الرد';
    box.innerHTML = srcs.length
      ? '<div class="k-src">' + srcs.map(function (s, i) {
          return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' +
            '<div class="k-srcitem__t">[' + (i + 1) + '] ' + esc(s.title || s.source || 'مصدر') + '</div>' +
            '<div class="k-srcitem__u">' + esc(s.url) + '</div></a>';
        }).join('') + '</div>'
      : '<div class="k-src"><div class="k-srcitem"><div class="k-srcitem__t">مفيش مصادر حقيقية مربوطة بالرد ده.</div>' +
        '<div class="k-srcitem__u">الرد جه من الموديل من غير روابط، ومش هنحط روابط وهمية.</div></div></div>';
    modal.classList.remove('hidden');
  }

  /* ---------------- دوران التماثيل 4–7 ثواني ---------------- */
  function startStatues(root) {
    var slots = (root || document).querySelectorAll('[data-k-statue]');
    Array.prototype.forEach.call(slots, function (slot) {
      if (slot.getAttribute('data-k-rotating') === '1') return;
      slot.setAttribute('data-k-rotating', '1');
      var idx = 0;
      var label = document.querySelector('[data-k-statue-label="' + slot.getAttribute('data-k-statue') + '"]');
      function next() {
        var delay = 4000 + Math.floor(Math.random() * 3001);
        setTimeout(function () {
          if (!document.body.contains(slot)) return;
          idx = (idx + 1) % ART.statues.length;
          var it = ART.statues[idx];
          slot.style.opacity = '0';
          setTimeout(function () {
            slot.className = 'k-statue' + (it.masked ? ' k-statue--masked' : '');
            slot.innerHTML = '<img src="' + it.src + '" alt="">';
            if (label) label.textContent = it.label;
            slot.style.opacity = '1';
          }, 200);
          next();
        }, delay);
      }
      next();
    });
  }

  var cleanPhotos = new Map();
  function overlayKey(card) { return card.dataset.kOverlay + ':' + (card.dataset.msgId || 'page'); }
  function photoOnly(card, clear) {
    var key = overlayKey(card);
    if (clear) cleanPhotos.set(key, true); else cleanPhotos.delete(key);
    if (cleanPhotos.size > 150) cleanPhotos.delete(cleanPhotos.keys().next().value);
    card.classList.toggle('kb-photo-only', clear);
    card.querySelectorAll('.k-full__body,.k-search__text,.k-art__body,.k-poster__body,.k-update__body,.k-code__label').forEach(function (content) { content.inert = clear; });
  }
  function wireOverlays() {
    var lastTap = null, lastTouchToggle = 0;
    function target(event) {
      if (!event.target.closest || event.target.closest('button,a,input,select,textarea')) return null;
      var card = event.target.closest('[data-k-overlay]');
      if (!card || (card.id === 'welcomeScreen' && document.body.classList.contains('kb-gate-on') && !document.documentElement.classList.contains('kb-gate-passed'))) return null;
      if (card.dataset.kOverlay === 'landscape' && !event.target.closest('.k-search__media')) return null;
      return card;
    }
    document.addEventListener('pointerup', function (e) {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      var card = target(e), now = performance.now();
      if (!card) { lastTap = null; return; }
      if (lastTap && lastTap.card === card && now - lastTap.at <= 365 && Math.hypot(lastTap.x-e.clientX, lastTap.y-e.clientY) <= 28) {
        lastTap = null; lastTouchToggle = now;
        photoOnly(card, !card.classList.contains('kb-photo-only'));
      } else lastTap = {card:card, at:now, x:e.clientX, y:e.clientY};
    });
    document.addEventListener('pointercancel', function () { lastTap = null; });
    document.addEventListener('dblclick', function (e) {
      if (lastTouchToggle && performance.now() - lastTouchToggle < 500) return;
      var card = target(e);
      if (card) { e.preventDefault(); photoOnly(card, !card.classList.contains('kb-photo-only')); }
    });
  }
  wireOverlays();

  function copyFallback(text, button) {
    var field = document.createElement('textarea');
    field.value = text;
    field.readOnly = true;
    field.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
    document.body.appendChild(field);
    field.select(); field.setSelectionRange(0, text.length);
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) {}
    field.remove(); button.focus({preventScroll:true});
    return ok;
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-k-copy]');
    if (!b) return;
    var code = b.closest('.k-codeblock').querySelector('pre code');
    if (!code) return;
    var text = code.textContent;
    var perform = (navigator.clipboard && navigator.clipboard.writeText)
      ? navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return copyFallback(text, b); })
      : Promise.resolve(copyFallback(text, b));
    perform.then(function (ok) {
      clearTimeout(b.kinoCopyTimeout);
      b.textContent = ok ? 'تم النسخ' : 'النسخ ما تمّش';
      b.classList.toggle('is-copied', ok);
      b.kinoCopyTimeout = setTimeout(function () { b.textContent = 'كوبي'; b.classList.remove('is-copied'); }, 1700);
    });
  });

  function hydrate(root) {
    var scope = root || document;
    scope.querySelectorAll('[data-k-overlay]').forEach(function (card) { if (cleanPhotos.has(overlayKey(card))) photoOnly(card, true); });
    Array.prototype.forEach.call(scope.querySelectorAll('[data-k-src]'), function (b) {
      if (b.getAttribute('data-k-bound') === '1') return;
      b.setAttribute('data-k-bound', '1');
      b.addEventListener('click', function () { openSources(b.getAttribute('data-k-src')); });
    });
    Array.prototype.forEach.call(scope.querySelectorAll('[data-k-name]'), function (b) {
      if (b.getAttribute('data-k-bound') === '1') return;
      b.setAttribute('data-k-bound', '1');
      b.addEventListener('click', function () { openSources(b.getAttribute('data-k-name')); });
    });
    startStatues(scope);
  }

  /* ---------------- تشغيل ---------------- */
  function boot() {
    paintBrand();
    paintWelcome();
    bootUpdate();
    refreshTier();
    var updBtn = $('updatesOpenBtn');
    if (updBtn) updBtn.addEventListener('click', function () { loadUpdates().then(paintUpdate); });
  }

  window.KinoDesign = {
    ART: ART,
    boot: boot,
    answerHtml: answerHtml,
    hydrate: hydrate,
    enrich: enrich,
    photoQuery: photoQuery,
    findVisual: findVisual,
    setTier: setTier,
    refreshTier: refreshTier,
    openSources: openSources,
    paintUpdate: paintUpdate,
    markHtml: markHtml
  };

  /* السكربتات defer، فالـ DOM جاهز هنا */
  boot();
})();

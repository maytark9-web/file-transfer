(function () {
  'use strict';
  var KS = window.KinoSkills;
  var WORKER = 'https://maytark-ai.maytark.workers.dev';
  var API_URL = 'https://kino-skills-api.pages.dev/api/skills';
  var GOOGLE_CLIENT_ID = '387154253037-b0qo7u8pe3llb2mfibpc8os8t1ajejkg.apps.googleusercontent.com';
  var SESSION_KEY = 'kino_session';
  var owner = false;
  var CATS = { programming: 'برمجة', web: 'مواقع', ecommerce: 'متاجر', ai: 'ذكاء اصطناعي', video: 'فيديو', design: 'تصميم', writing: 'كتابة', data: 'بيانات' };
  function catLabel(c) { var k = String(c || '').toLowerCase(); return CATS[k] || String(c || 'عام'); }

  var $ = function (id) { return document.getElementById(id); };

  function token() { try { return localStorage.getItem(SESSION_KEY) || ''; } catch (e) { return ''; } }
  function setToken(t) { try { if (t) localStorage.setItem(SESSION_KEY, t); else localStorage.removeItem(SESSION_KEY); } catch (e) {} }

  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('on');
    clearTimeout(el.__t);
    el.__t = setTimeout(function () { el.classList.remove('on'); }, 2600);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  /* ---------- الثيم ---------- */
  function paintTheme() {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    $('themeBtn').textContent = dark ? '☀️' : '🌙';
  }
  (function initTheme() {
    var saved = '';
    try { saved = localStorage.getItem('kino_skills_theme') || ''; } catch (e) {}
    if (!saved) { try { saved = localStorage.getItem('kino_theme') || ''; } catch (e) {} }
    document.documentElement.setAttribute('data-theme', saved === 'dark' ? 'dark' : 'light');
    paintTheme();
  })();
  $('themeBtn').addEventListener('click', function () {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    var next = dark ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('kino_skills_theme', next); } catch (e) {}
    paintTheme();
  });

  /* ---------- الجلسة ---------- */
  function refreshOwner() {
    return fetch(API_URL, { headers: token() ? { Authorization: 'Bearer ' + token() } : {}, cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        owner = !!(j && j.owner);
        $('banner').classList.toggle('on', !owner);
        $('signBtn').hidden = owner;
        $('addBtn').disabled = !owner;
        return j;
      })
      .catch(function () { return null; });
  }

  function signIn() {
    if (!(window.google && window.google.accounts && window.google.accounts.id)) {
      toast('زرار جوجل مش نازل، حدّث الصفحة وجرّب تاني');
      return;
    }
    var box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:0;background:rgba(12,4,8,.55);z-index:90;display:grid;place-items:center;padding:24px';
    box.innerHTML = '<div style="background:#fff;border-radius:18px;padding:24px;display:grid;gap:16px;justify-items:center;font-family:inherit">' +
      '<div style="font-weight:800;color:#6d011a">سجّل دخول بجوجل عشان تعدّل المهارات</div><div id="gslot"></div>' +
      '<button type="button" class="btn ghost" id="gclose">إلغاء</button></div>';
    document.body.appendChild(box);
    box.querySelector('#gclose').addEventListener('click', function () { box.remove(); });
    window.google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      auto_select: false,
      cancel_on_tap_outside: false,
      callback: function (resp) {
        if (!resp || !resp.credential) return;
        fetch(WORKER + '/api/auth/google', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ credential: resp.credential })
        }).then(function (r) { return r.json(); }).then(function (d) {
          if (!d || d.ok === false || !d.token) throw new Error(String((d && d.error) || 'فشل الدخول'));
          setToken(d.token);
          box.remove();
          KS.invalidate();
          return refreshOwner().then(function () { return load(); });
        }).then(function () { toast('اتسجّل الدخول ✓'); })
          .catch(function (e) { toast('الدخول مش راضي يتم: ' + String(e.message || e)); });
      }
    });
    window.google.accounts.id.renderButton(box.querySelector('#gslot'), {
      theme: 'filled_white', size: 'large', text: 'signin_with', shape: 'pill', locale: 'ar', width: 280
    });
  }
  $('signBtn').addEventListener('click', signIn);
  $('bannerSign').addEventListener('click', signIn);

  /* ---------- الكتابة على السيرفر ---------- */
  function post(payload) {
    if (!owner) return Promise.reject(new Error('محتاج تسجيل دخول'));
    return fetch(API_URL, {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, token() ? { Authorization: 'Bearer ' + token() } : {}),
      body: JSON.stringify(payload)
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.ok) throw new Error(String((j && j.error) || 'الحفظ فشل'));
      KS.invalidate();
      return j;
    });
  }

  /* ---------- عرض ---------- */
  function card(opts) {
    var el = document.createElement('div');
    el.className = 'card';
    el.innerHTML =
      '<div class="card-top">' +
        '<h3>' + esc(opts.name) + (opts.tags || '') + '</h3>' +
        (opts.control || '') +
      '</div>' +
      '<p>' + esc(opts.description || 'مفيش وصف') + '</p>' +
      '<div class="row">' + (opts.actions || '') + '</div>';
    return el;
  }

  function renderInstalled() {
    var list = $('installedList');
    var all = KS.state.catalog.concat(KS.state.custom);
    var enabled = KS.state.enabled || {};
    list.innerHTML = '';
    var shown = 0;
    all.forEach(function (s) {
      var isCustom = KS.state.custom.some(function (c) { return c.slug === s.slug; });
      var on = enabled[s.slug] !== false;
      shown++;
      var el = card({
        name: s.name,
        description: s.description,
        tags: '<span class="tag ' + (on ? 'on' : 'off') + '">' + (on ? 'مشتغّلة' : 'متوقفة') + '</span>' +
              '<span class="tag">' + (isCustom ? 'مضافة' : 'مدمجة') + '</span>',
        control: '<div class="switch' + (on ? ' on' : '') + '" data-toggle="' + esc(s.slug) + '" role="switch" aria-checked="' + on + '" tabindex="0" title="تشغيل/إيقاف"></div>',
        actions: '<button class="btn ghost" data-preview="' + esc(s.slug) + '" type="button">عرض SKILL.md</button>' +
                 (isCustom ? '<button class="btn ghost" data-remove="' + esc(s.slug) + '" type="button" style="color:var(--bad)">حذف</button>' : '')
      });
      list.appendChild(el);
    });
    if (!shown) list.innerHTML = '<div class="empty">مفيش مهارات مثبتة.</div>';
    $('installedCount').textContent = shown + ' مهارة — المتوقّف منها مش بيتحمّل في الشات';
  }

  function renderLibrary(filter) {
    var list = $('libraryList');
    var items = KS.library();
    var q = String(filter || '').trim().toLowerCase();
    if (q) {
      items = items.filter(function (s) {
        return (s.name + ' ' + s.description + ' ' + s.category).toLowerCase().indexOf(q) >= 0;
      });
    }
    list.innerHTML = '';
    items.slice(0, q ? 200 : 60).forEach(function (s) {
      var el = card({
        name: s.name,
        description: s.description,
        tags: '<span class="tag cat">' + esc(catLabel(s.category)) + '</span>',
        actions: '<button class="btn primary" data-install="' + esc(s.slug) + '" type="button">تثبيت</button>'
      });
      el.__entry = s;
      list.appendChild(el);
    });
    if (!items.length) {
      list.innerHTML = '<div class="empty">' + (q ? 'مفيش نتايج للبحث ده.' : 'المكتبة لسه بتتبني — هتظهر هنا أول ما تتحمّل.') + '</div>';
    }
    $('libraryCount').textContent = KS.state.library.length
      ? (KS.library().length + ' مهارة متاحة للتثبيت من المكتبة')
      : 'المكتبة لسه فاضية';
  }

  function preview(slug) {
    var custom = KS.state.custom.filter(function (c) { return c.slug === slug; })[0];
    var paint = function (data) {
      $('previewTitle').textContent = data.name + ' — SKILL.md';
      $('previewBody').textContent = (data.body || '') +
        ((data.files && data.files.length) ? '\n\n--- ملفات المهارة ---\n' + data.files.map(function (f) { return '· ' + f.path; }).join('\n') : '');
      $('preview').classList.add('on');
    };
    if (custom) return paint(custom);
    fetch('/kino-skills/lib/' + encodeURIComponent(slug) + '.json', { cache: 'force-cache' })
      .then(function (r) { return r.json(); }).then(paint)
      .catch(function () { toast('مش قادر أقرا المهارة'); });
  }

  $('previewClose').addEventListener('click', function () { $('preview').classList.remove('on'); });
  $('preview').addEventListener('click', function (e) { if (e.target === $('preview')) $('preview').classList.remove('on'); });

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-toggle],[data-remove],[data-preview],[data-install]');
    if (!t) return;
    if (t.hasAttribute('data-toggle')) {
      var slug = t.getAttribute('data-toggle');
      var on = !t.classList.contains('on');
      t.classList.toggle('on', on);
      t.setAttribute('aria-checked', String(on));
      post({ action: 'toggle', slug: slug, enabled: on })
        .then(function () { return load(); })
        .then(function () { toast(on ? 'المهارة اتشغّلت' : 'المهارة اتوقفت'); })
        .catch(function (err) { toast(String(err.message || err)); load(); });
    } else if (t.hasAttribute('data-remove')) {
      var slug2 = t.getAttribute('data-remove');
      if (!confirm('تحذف المهارة دي؟')) return;
      post({ action: 'remove', slug: slug2 })
        .then(function () { return load(); })
        .then(function () { toast('اتحذفت'); })
        .catch(function (err) { toast(String(err.message || err)); });
    } else if (t.hasAttribute('data-preview')) {
      preview(t.getAttribute('data-preview'));
    } else if (t.hasAttribute('data-install')) {
      var el = t.closest('.card');
      var entry = el && el.__entry;
      if (!entry) return;
      t.disabled = true;
      t.textContent = 'بيتثبّت…';
      KS.installFromLibrary(entry)
        .then(function () { return load(); })
        .then(function () { toast('المهارة اتثبتت ✓'); })
        .catch(function (err) {
          t.disabled = false; t.textContent = 'تثبيت';
          toast(String(err.message || err));
        });
    }
  });

  $('libSearch').addEventListener('input', function (e) { renderLibrary(e.target.value); });

  $('pasteBox').addEventListener('input', function (e) {
    var v = e.target.value.trim();
    var hint = $('addHint');
    if (!v) { hint.textContent = 'لسه مفيش حاجة'; hint.className = 'tag'; return; }
    var m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(v);
    var hasName = m && /(^|\n)name\s*:/.test(m[1]);
    var hasDesc = m && /(^|\n)description\s*:/.test(m[1]);
    if (hasName && hasDesc) { hint.textContent = 'جاهزة للإضافة ✓'; hint.className = 'tag on'; }
    else { hint.textContent = 'ناقص name أو description في الهيدر'; hint.className = 'tag off'; }
  });

  $('addBtn').addEventListener('click', function () {
    var md = $('pasteBox').value.trim();
    if (!md) return toast('الصق SKILL.md الأول');
    post({ action: 'add', markdown: md })
      .then(function (res) { return load().then(function () { return res; }); })
      .then(function (res) {
        $('pasteBox').value = '';
        $('addHint').textContent = 'لسه مفيش حاجة';
        $('addHint').className = 'tag';
        toast('اتضافت: ' + (res.skill && res.skill.name || 'مهارة'));
      })
      .catch(function (err) { toast(String(err.message || err)); });
  });
  $('clearBtn').addEventListener('click', function () {
    $('pasteBox').value = '';
    $('addHint').textContent = 'لسه مفيش حاجة';
    $('addHint').className = 'tag';
  });

  /* ---------- التحميل ---------- */
  function load() {
    return KS.load().then(function () {
      renderInstalled();
      return KS.loadLibrary();
    }).then(function () {
      renderLibrary($('libSearch').value);
    }).catch(function () {
      $('installedList').innerHTML = '<div class="empty">مش قادر أحمّل المهارات دلوقتي.</div>';
    });
  }

  refreshOwner().then(load);
})();

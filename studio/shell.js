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
  if ($('#profileBtn')) $('#profileBtn').addEventListener('click', function () { showView('trainView'); closeSb(); });
  if ($('#modelPill')) $('#modelPill').addEventListener('click', function () { showView('trainView'); });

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

  /* ---------- الهيرو: الكروت السريعة ---------- */
  $$('.quick-card').forEach(function (c) {
    c.addEventListener('click', function () {
      var ta = $('#chatInput');
      if (!ta) return;
      ta.value = c.dataset.quick || '';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.focus();
    });
  });

  /* ---------- أوضاع الكومبوزر ---------- */
  var PREFIX = {
    code: 'اكتب الكود كامل وجاهز للتشغيل، من غير شرح طويل.\n\n',
    explain: 'اشرح ببساطة وبالعامية المصرية، خطوة خطوة.\n\n'
  };
  var mode = 'chat';
  function paintModes() {
    $$('.mode-pill[data-mode]').forEach(function (p) { p.classList.toggle('active', p.dataset.mode === mode); });
  }
  $$('.mode-pill[data-mode]').forEach(function (p) {
    p.addEventListener('click', function () { mode = p.dataset.mode; paintModes(); });
  });
  var ta0 = $('#chatInput');
  if (ta0) {
    ta0.addEventListener('input', function () {
      ta0.style.height = 'auto';
      ta0.style.height = Math.min(ta0.scrollHeight, 150) + 'px';
    });
  }
  var sendBtn = $('#chatSend');
  if (sendBtn) {
    sendBtn.addEventListener('click', function () {
      var ta = $('#chatInput');
      var pre = PREFIX[mode] || '';
      if (pre && ta && ta.value.trim()) ta.value = pre + ta.value.trim();
      mode = 'chat';
      paintModes();
    }, true);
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

  /* ---------- أول رسم ---------- */
  renderList();
  scheduleDecorate();
  window.addEventListener('kino:rendered', renderList);
})();

/* تنزيل بيانات Kino كـJSONL من المتصفح.
   الطلب بيروح للسيرفر بتوكن الجلسة اللي على الجهاز، والسيرفر بيرجّع صفوف صاحب
   الجلسة بس. مفيش أي حاجة بتتحفظ على الموقع، ومفيش كاش: كل طلب بيروح بلا كاش. */
(function () {
  'use strict';
  var WORKER = 'https://maytark-ai.maytark.workers.dev';
  var $ = function (s) { return document.querySelector(s); };
  var state = $('#state');

  function token() {
    try { return localStorage.getItem('kino_session') || ''; } catch (e) { return ''; }
  }
  function setState(text, cls) {
    if (!state) return;
    state.textContent = text || '';
    state.className = 'state' + (cls ? ' ' + cls : '');
  }

  function needSignIn() {
    setState('محتاج تسجيل دخول. افتح Kino وسجّل بجوجل مرة واحدة، وبعدها ارجع هنا.', 'bad');
  }

  async function getCount() {
    var t = token();
    if (!t) { needSignIn(); return; }
    setState('بيسأل...');
    try {
      var r = await fetch(WORKER + '/api/export?count=1', {
        headers: { Authorization: 'Bearer ' + t },
        cache: 'no-store'
      });
      var j = await r.json().catch(function () { return null; });
      if (r.status === 401) { needSignIn(); return; }
      if (!r.ok || !j) { setState('السيرفر مردّش: HTTP ' + r.status, 'bad'); return; }
      var extra = j.teacher ? '، منهم ' + j.teacher + ' زوج من المدرّب' : '';
      setState('عندك ' + j.count + ' زوج في ' + j.chats + ' محادثة' + extra + '.', 'ok');
    } catch (e) {
      setState('مش قادر أوصل للسيرفر: ' + String((e && e.message) || e), 'bad');
    }
  }

  async function download() {
    var t = token();
    if (!t) { needSignIn(); return; }
    var btn = $('#dl');
    if (btn) btn.disabled = true;
    setState('بنجهّز الملف...');
    try {
      var r = await fetch(WORKER + '/api/export', {
        headers: { Authorization: 'Bearer ' + t },
        cache: 'no-store'
      });
      if (r.status === 401) { needSignIn(); return; }
      if (!r.ok) { setState('التصدير رجع HTTP ' + r.status, 'bad'); return; }
      var text = await r.text();
      var pairs = r.headers.get('X-Kino-Pairs') || '';
      if (!text.trim()) {
        setState('مفيش تبادلات لسه. اتكلم مع Kino شوية الأول.', 'bad');
        return;
      }
      var blob = new Blob([text], { type: 'application/x-ndjson;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'kino-data.jsonl';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      setState('اتنزّل' + (pairs ? ': ' + pairs + ' تبادل' : '') + '.', 'ok');
    } catch (e) {
      setState('التنزيل فشل: ' + String((e && e.message) || e), 'bad');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  var dl = $('#dl'), cnt = $('#cnt');
  if (dl) dl.addEventListener('click', download);
  if (cnt) cnt.addEventListener('click', getCount);
  if (token()) setState('مسجل دخول — تقدر تنزّل بياناتك.');
  else setState('مش مسجل دخول. سجّل من Kino الأول.');
})();

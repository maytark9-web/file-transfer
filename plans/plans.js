/* ================== عدّل هنا فقط ================== */
var CONFIG = {
  appName: 'كينو',
  currency: 'ج.م',
  yearlyDiscount: 0.15,
  studentText: 'بانتظارك اشتراك في كينو بلس لمدة 3 أشهر بسعر مخفّض للطلاب.',
  studentLink: '',
  plans: [
    {
      id: 'plus', name: 'كينو', accent: 'بلس', tag: 'خطة ننصح بها', recommended: true,
      chip: '☁️ ردود أسرع وسقف رسائل أعلى',
      monthly: 75, oldMonthly: 99,
      features: [
        'سقف رسائل يومي مضاعف مقارنةً بالخطة المجانية',
        'الوصول لموديل أقوى في الفهم والكتابة',
        'ذاكرة محادثة أطول',
        'بدون إعلانات'
      ]
    },
    {
      id: 'pro', name: 'كينو', accent: 'برو', tag: '',
      chip: '🚀 للمحترفين والمبرمجين',
      monthly: 225,
      features: [
        'سقف استخدام أعلى بأربعة أضعاف مقارنةً بالخطة المجانية',
        'أقوى موديل متاح في الموقع',
        'مساعدة متقدمة في البرمجة وتحليل الملفات',
        'أولوية في السرعة وقت الضغط',
        'ميزات تجريبية قبل الجميع'
      ]
    },
    {
      id: 'max', name: 'كينو', accent: 'ماكس', tag: '',
      chip: '⚡ بدون حدود تقريباً',
      monthly: 750,
      features: [
        'أعلى سقف استخدام، يعني خمسة أضعاف برو',
        'أولوية قصوى وأسرع ردود',
        'دعم فني مباشر',
        'الوصول المبكر لكل التحديثات'
      ]
    }
  ]
};
/* ================================================== */

(function () {
  'use strict';
  var API = 'https://maytark-ai.maytark.workers.dev';
  var yearly = false;
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function fmt(n) { return (Math.round(n * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }); }
  function monthlyPrice(p) { return yearly ? p.monthly * (1 - CONFIG.yearlyDiscount) : p.monthly; }
  function token() { try { return localStorage.getItem('kino_session') || ''; } catch (e) { return ''; } }

  function card(p) {
    var box = el('div', 'plan' + (p.recommended ? ' rec' : ''));
    if (p.tag) box.appendChild(el('div', 'tag', p.tag));
    var name = el('div', 'name');
    name.appendChild(document.createTextNode(p.name + ' '));
    name.appendChild(el('b', null, p.accent));
    box.appendChild(name);
    box.appendChild(el('div', 'chip', p.chip));

    var price = monthlyPrice(p);
    var old = yearly ? p.monthly : (p.oldMonthly || 0);
    box.appendChild(el('div', 'old', old ? fmt(old) + ' ' + CONFIG.currency : ''));
    var pr = el('p', 'price', fmt(price) + ' ');
    pr.appendChild(el('small', null, CONFIG.currency + ' في الشهر'));
    box.appendChild(pr);
    box.appendChild(el('div', 'note', yearly ? 'تُدفع سنوياً: ' + fmt(price * 12) + ' ' + CONFIG.currency : ''));

    var cta = el('button', 'cta', 'الحصول على ' + p.name + ' ' + p.accent);
    cta.type = 'button';
    cta.addEventListener('click', function () { openSheet(p, price); });
    box.appendChild(cta);

    box.appendChild(el('div', 'feat-title', 'ماذا ستحصل عليه'));
    var ul = el('ul');
    p.features.forEach(function (f) { ul.appendChild(el('li', null, f)); });
    box.appendChild(ul);
    return box;
  }

  function render() {
    $('save').textContent = 'توفير ' + Math.round(CONFIG.yearlyDiscount * 100) + '٪';
    $('studentText').textContent = CONFIG.studentText;
    $('bMonth').className = yearly ? '' : 'on';
    $('bYear').className = yearly ? 'on' : '';
    var box = $('plans');
    box.textContent = '';
    CONFIG.plans.forEach(function (p) { box.appendChild(card(p)); });
  }

  var picked = null;

  function openSheet(p, price) {
    picked = { plan: p.id, price: price };
    $('sheetPicked').textContent = 'الباقة المختارة: ' + p.name + ' ' + p.accent + ' — ' +
      (yearly ? 'سنوياً، ' + fmt(price * 12) + ' ' + CONFIG.currency + ' في السنة' : 'شهرياً، ' + fmt(price) + ' ' + CONFIG.currency + ' في الشهر');
    var m = $('sheetMsg');
    m.hidden = true;
    m.textContent = '';
    $('contact').value = '';
    $('sheetSend').disabled = false;
    $('sheetSend').textContent = 'ابعت الطلب';
    $('sheetWrap').hidden = false;
  }

  function sendRequest() {
    if (!picked) return;
    var m = $('sheetMsg');
    var contact = ($('contact').value || '').trim();
    m.hidden = false;
    if (contact.length < 3) { m.textContent = 'اكتب طريقة توصلك الأول.'; return; }
    if (!token()) { m.textContent = 'محتاج تسجيل دخول من Kino الأول عشان الطلب يتسجل على حسابك.'; return; }
    var btn = $('sheetSend');
    btn.disabled = true;
    btn.textContent = 'بيبعت…';
    fetch(API + '/api/upgrade-request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
      body: JSON.stringify({ plan: picked.plan, cycle: yearly ? 'yearly' : 'monthly', contact: contact })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401) { m.textContent = 'محتاج تسجيل دخول من Kino الأول عشان الطلب يتسجل على حسابك.'; return; }
        if (!r.ok || !j.ok) { m.textContent = String(j.error || 'الطلب مااتحفظش، جرّب تاني.'); return; }
        m.textContent = 'وصل الطلب. هيتواصل معاك حد بتفاصيل الدفع، والباقة بتتفعّل بإيدي بعد التحويل.';
        btn.textContent = 'تم';
      });
    }).catch(function () {
      m.textContent = 'الشبكة وقعت، جرّب تاني.';
      btn.disabled = false;
      btn.textContent = 'ابعت الطلب';
    });
  }

  function nameOf(k) {
    return k === 'plus' ? 'بلس' : k === 'pro' ? 'برو' : k === 'max' ? 'ماكس' : 'مجاني';
  }

  function showStatus() {
    if (!token()) return;
    fetch(API + '/api/plan', { headers: { Authorization: 'Bearer ' + token() } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.ok) return;
        var s = $('status');
        s.textContent = '';
        var line = el('div');
        line.appendChild(document.createTextNode('خطتك دلوقتي: '));
        line.appendChild(el('b', null, nameOf(j.plan)));
        line.appendChild(document.createTextNode(' · استخدمت ' + j.used + ' من ' + j.limit + ' رسالة النهارده'));
        s.appendChild(line);
        var id = el('div');
        id.style.fontSize = '12px';
        id.style.marginTop = '6px';
        id.appendChild(document.createTextNode('معرّف حسابك على السيرفر (مش باسورد): '));
        id.appendChild(el('span', 'mono', j.user || ''));
        s.appendChild(id);
        s.hidden = false;
      })
      .catch(function () {});
  }

  function boot() {
    render();
    $('bMonth').addEventListener('click', function () { yearly = false; render(); });
    $('bYear').addEventListener('click', function () { yearly = true; render(); });
    $('sheetClose').addEventListener('click', function () { $('sheetWrap').hidden = true; });
    $('sheetSend').addEventListener('click', sendRequest);
    $('sheetWrap').addEventListener('click', function (e) { if (e.target === $('sheetWrap')) $('sheetWrap').hidden = true; });
    $('studentBtn').addEventListener('click', function () {
      var m = $('studentMsg');
      if (CONFIG.studentLink) { location.href = CONFIG.studentLink; return; }
      m.hidden = false;
      m.textContent = 'عروض الطلاب لسه مش متاحة.';
    });
    showStatus();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

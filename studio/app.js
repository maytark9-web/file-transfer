/* Kino Studio — page logic. No secrets in storage, no model reply ever reaches innerHTML. */
'use strict';

const WORKER = 'https://maytark-ai.maytark.workers.dev';
const API_GEMINI = WORKER + '/api/gemini/v1beta/models/';
const API_CHAT = WORKER + '/api/chat';
const API_IMAGE = WORKER + '/api/image';
const API_EDIT = WORKER + '/api/edit';
const LOCAL = 'http://127.0.0.1:8000';
const LOCAL_CHAT = LOCAL + '/api/chat';
const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.6-flash'];
const KEY = 'kino_studio_v2';
/* نسخة صغيرة من آخر الكلام (نص بس، من غير صور) بتتكتب الأول قبل أي حاجة تقيلة.
   لو التخزين على الموبايل امتلى أو الصفحة أعادت تحميل نفسها، الكلام يفضل موجود. */
const CTX_KEY = 'kino_ctx';
const CTX_TURNS = 40;
const TURN_MAX = 8000;
const API_CHATS = WORKER + '/api/chats';
const API_MEMORY = WORKER + '/api/memory';
const API_PROFILE = WORKER + '/api/profile';

/* الهوية: المكان الوحيد في الصفحة اللي بيعرّف مين صاحب المحادثات.
   دلوقتي معرّف ثابت لأن تسجيل الدخول بجوجل لسه مش شغال.
   لما يشتغل، الدالة دي بس هي اللي هتتغير: هتاخد التوكن من جوجل وترجع معرّف الحساب،
   وكل اللي تحتها ما بيتلمسش. */
const IDENTITY = 'ibrahim-tarek';
async function currentUser() { return IDENTITY; }

/* تسجيل الدخول بجوجل. المعرّف اللي بيتحدد بيه صاحب البيانات بقى من التوكن اللي
   السيرفر بيديه بعد ما يتأكد من توكن جوجل — مش من أي حاجة الصفحة بتقولها. */
const GOOGLE_CLIENT_ID = '387154253037-b0qo7u8pe3llb2mfibpc8os8t1ajejkg.apps.googleusercontent.com';
const SESSION_KEY = 'kino_session';

function sessionToken() {
  try { return localStorage.getItem(SESSION_KEY) || ''; } catch (e) { return ''; }
}

function setSession(t) {
  try {
    if (t) localStorage.setItem(SESSION_KEY, t);
    else localStorage.removeItem(SESSION_KEY);
  } catch (e) {}
}

/* معرّف الجهاز: بيتولد مرة على الجهاز وبيفضل. السيرفر بيعدّ عليه الزوار
   من غير حساب، فلو اتمسح بيرجع من الأول — عشان كده في حد لكل IP كمان. */
const DEVICE_KEY = 'kino_device';
function deviceId() {
  try {
    let d = localStorage.getItem(DEVICE_KEY);
    if (!d || !/^[A-Za-z0-9_-]{8,64}$/.test(d)) {
      d = (crypto && crypto.randomUUID) ? crypto.randomUUID().replace(/-/g, '') : (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2));
      d = String(d).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
      localStorage.setItem(DEVICE_KEY, d);
    }
    return d;
  } catch (e) { return ''; }
}

function authHeaders() {
  const t = sessionToken();
  const h = {};
  if (t) h.Authorization = 'Bearer ' + t;
  const d = deviceId();
  if (d) h['X-Kino-Device'] = d;
  return h;
}

const $ = (s) => document.querySelector(s);

const DEFAULT_CODE = [
  '<!DOCTYPE html>',
  '<html lang="ar" dir="rtl">',
  '<head><meta charset="UTF-8"><style>',
  'body{margin:0;height:100vh;display:grid;place-items:center;background:#0f172a;color:#f8fafc;font-family:sans-serif}',
  '.box{text-align:center;padding:24px;border-radius:16px;background:#1e293b;border:1px solid #334155}',
  'button{padding:10px 18px;border-radius:10px;border:0;background:#38bdf8;color:#08131e;font-weight:bold;cursor:pointer;margin-top:12px}',
  '</style></head><body><div class="box"><h2>مساحة Kino Canvas</h2>',
  '<p>اضغط لاختبار التفاعل الفوري</p>',
  '<button onclick="document.getElementById(\'n\').textContent = Number(document.getElementById(\'n\').textContent) + 1">ضغطات: <span id="n">0</span></button>',
  '</div></body></html>'
].join('\n');

const store = (function () {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { d = null; }
  if (!d || typeof d !== 'object') d = {};
  if (!Array.isArray(d.rules)) d.rules = [];
  if (!Array.isArray(d.messages)) d.messages = [];
  /* ردود فاضية قديمة من أيام قفل الدخول: مالهاش لازمة ومابنسيبهاش في الشات */
  d.messages = d.messages.filter((m) => m && (m.role === 'user' || m.text || m.image || (Array.isArray(m.sources) && m.sources.length)));
  if (!Array.isArray(d.examples)) d.examples = [];
  if (typeof d.canvasCode !== 'string' || !d.canvasCode.trim()) d.canvasCode = DEFAULT_CODE;
  if (typeof d.model !== 'string') d.model = '';
  if (typeof d.chatId !== 'string' || !/^[A-Za-z0-9._-]{1,64}$/.test(d.chatId)) d.chatId = 'main';
  if (typeof d.savedAt !== 'number') d.savedAt = 0;
  if (typeof d.memorySummary !== 'string') d.memorySummary = '';
  if (typeof d.memoryAt !== 'number') d.memoryAt = 0;
  if (typeof d.name !== 'string') d.name = '';
  if (typeof d.identity !== 'string') d.identity = '';
  if (typeof d.profileAt !== 'number') d.profileAt = 0;
  if (typeof d.phone !== 'string') d.phone = '';
  if (typeof d.photo !== 'string') d.photo = '';
  if (typeof d.googleName !== 'string') d.googleName = '';
  if (typeof d.googlePicture !== 'string') d.googlePicture = '';
  if (typeof d.phoneVerified !== 'boolean') d.phoneVerified = false;
  if (d.draft && typeof d.draft !== 'object') d.draft = null;
  if (!d.presets || typeof d.presets !== 'object') {
    d.presets = {};
    if (d.preset && typeof d.preset === 'object') d.presets.code = { on: !!d.preset.on, text: String(d.preset.text || '') };
    delete d.preset;
  }
  if (!d.usage || typeof d.usage !== 'object') d.usage = { date: '', images: 0, edits: 0 };
  /* لو المفتاح الأساسي اتمسح أو اتخرب (مساحة، تنظيف من النظام، إعادة تحميل في نص الكتابة)
     بنرجّع آخر الكلام من النسخة الصغيرة بدل ما المحادثة تبدأ من الصفر */
  if (!d.messages.length) {
    const back = readContext(d.chatId);
    if (back.length) d.messages = back;
  }
  return d;
})();

function readContext(chatId) {
  try {
    const c = JSON.parse(localStorage.getItem(CTX_KEY) || 'null');
    if (!c || !Array.isArray(c.turns) || !c.turns.length) return [];
    if (chatId && c.chatId && c.chatId !== chatId) return [];
    return c.turns.map((t) => ({ role: t.r === 'u' ? 'user' : 'assistant', text: String(t.t || '') }))
      .filter((m) => m.text);
  } catch (e) { return []; }
}

function saveContext() {
  try {
    const turns = [];
    (store.messages || []).forEach((m) => {
      if (!m || !m.text || (m.role !== 'user' && m.role !== 'assistant')) return;
      turns.push({ r: m.role === 'user' ? 'u' : 'a', t: String(m.text).slice(0, 4000) });
    });
    localStorage.setItem(CTX_KEY, JSON.stringify({ at: Date.now(), chatId: store.chatId, turns: turns.slice(-CTX_TURNS) }));
    return true;
  } catch (e) { return false; }
}

function saveLocal() {
  /* الأول: النص الصغير. ده اللي بيمنع المحادثة إنها تضيع. */
  saveContext();
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
    return true;
  } catch (e) {}
  /* مفيش مساحة كفاية: بنحفظ نسخة من غير صور. الصور نفسها محفوظة في IndexedDB،
     والرسايل اللي في الشات مابنلمسهاش — النسخة القديمة كانت بتمسح الصور من الشات نفسه. */
  try {
    const light = Object.assign({}, store, {
      messages: (store.messages || []).map((m) => {
        const c = Object.assign({}, m);
        delete c.photo;
        return c;
      })
    });
    localStorage.setItem(KEY, JSON.stringify(light));
    return true;
  } catch (e) { return false; }
}

/* ---------- الصور: في IndexedDB بدل localStorage (مساحته ٥ ميجا وبتمتلي بسرعة) ---------- */
const IMG_DB = 'kino-img';
const IMG_STORE = 'photos';
let imgDbP = null;
function imgDb() {
  if (imgDbP) return imgDbP;
  imgDbP = new Promise((resolve, reject) => {
    try {
      const rq = indexedDB.open(IMG_DB, 1);
      rq.onupgradeneeded = () => { try { rq.result.createObjectStore(IMG_STORE); } catch (e) {} };
      rq.onsuccess = () => resolve(rq.result);
      rq.onerror = () => reject(rq.error);
    } catch (e) { reject(e); }
  }).catch(() => null);
  return imgDbP;
}

function putPhoto(id, dataUrl) {
  if (!id || !dataUrl) return Promise.resolve(false);
  return imgDb().then((db) => {
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IMG_STORE, 'readwrite');
        tx.objectStore(IMG_STORE).put(dataUrl, id);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      } catch (e) { resolve(false); }
    });
  });
}

function getPhoto(id) {
  if (!id) return Promise.resolve('');
  return imgDb().then((db) => {
    if (!db) return '';
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IMG_STORE, 'readonly');
        const rq = tx.objectStore(IMG_STORE).get(id);
        rq.onsuccess = () => resolve(String(rq.result || ''));
        rq.onerror = () => resolve('');
      } catch (e) { resolve(''); }
    });
  });
}

function newPhotoId() {
  return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/* كل حفظ = كتابة على الجهاز فوراً، ورفعة للسيرفر بعد لحظة.
   لو السيرفر مش متاح، الصفحة بتكمل عادي والرسايل بتفضل على الجهاز. */
function save() {
  saveLocal();
  scheduleSync();
}

/* ---------- المحادثة على السيرفر (D1)، والمتصفح هو الاحتياطي ---------- */
const SYNC = { online: null, error: '', timer: null, warned: false };

async function apiCall(path, opts) {
  const user = await currentUser();
  const sep = path.indexOf('?') >= 0 ? '&' : '?';
  const url = WORKER + path + sep + 'user=' + encodeURIComponent(user);
  const o = Object.assign({ cache: 'no-store' }, opts || {});
  o.headers = Object.assign({}, o.headers || {}, authHeaders());
  const res = await fetch(url, o);
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (!res.ok || !data || data.ok === false) {
    const err = new Error(String((data && data.error) || ('HTTP ' + res.status)));
    err.code = data && data.code;
    throw err;
  }
  return data;
}

/* النسخة اللي بتروح للسيرفر: من غير صور مدمجة، عشان الطلب يفضل صغير على الموبايل.
   الصور نفسها بتفضل على الجهاز. */
function serverCopy(list) {
  const out = [];
  (list || []).slice(-120).forEach((m) => {
    if (!m || typeof m !== 'object') return;
    const c = { role: m.role === 'user' ? 'user' : 'assistant' };
    if (m.text) c.text = String(m.text).slice(0, 6000);
    if (m.photo) c.photo = 'local';
    if (m.intent) c.intent = m.intent;
    if (m.model) c.model = m.model;
    if (m.via) c.via = m.via;
    if (Array.isArray(m.sources) && m.sources.length) {
      c.sources = m.sources.filter((s) => s && safeHref(s.url)).slice(0, 8)
        .map((s) => ({ title: String(s.title || s.source || ''), url: s.url }));
    }
    if (m.image && /^https?:\/\//i.test(m.image)) c.image = m.image;
    if (!c.text && !c.photo && !c.sources) return;
    out.push(c);
  });
  return out;
}

async function pushChat() {
  const user = await currentUser();
  const res = await fetch(API_CHATS, {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
    body: JSON.stringify({ user, id: store.chatId, messages: serverCopy(store.messages) })
  });
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (!res.ok || !data || data.ok === false) {
    const err = new Error(String((data && data.error) || ('HTTP ' + res.status)));
    err.code = data && data.code;
    throw err;
  }
  SYNC.online = true;
  SYNC.error = '';
  if (data.chat && data.chat.updated_at) store.savedAt = Number(data.chat.updated_at);
  if (data.memory) {
    if (typeof data.memory.summary === 'string') {
      store.memorySummary = data.memory.summary;
      store.memoryAt = Number(data.memory.updated_at || 0);
    }
    if (typeof data.memory.identity === 'string' && data.memory.identity) store.identity = data.memory.identity;
    if (data.memory.error) SYNC.error = 'الخلاصة مش راضية تتكتب: ' + String(data.memory.error).slice(0, 120);
  }
  saveLocal();
  renderMemoryBox();
  return data;
}

function scheduleSync() {
  if (SYNC.timer) clearTimeout(SYNC.timer);
  SYNC.timer = setTimeout(() => {
    SYNC.timer = null;
    pushChat().catch((e) => {
      SYNC.online = false;
      SYNC.error = syncErrText(e);
      renderMemoryBox();
      if (!SYNC.warned) {
        SYNC.warned = true;
        toast('السيرفر مش راد — المحادثة محفوظة على الجهاز وهتترفع لوحده لما يرجع');
      }
    });
  }, 900);
}

function adoptRemote(chat) {
  const list = Array.isArray(chat.messages) ? chat.messages : [];
  const mapped = list.map((m) => {
    const c = { role: m && m.role === 'user' ? 'user' : 'assistant' };
    c.text = m && typeof m.text === 'string' ? m.text : '';
    if (m && m.photo) c.photo = '';
    if (m && m.intent) c.intent = m.intent;
    if (m && m.model) c.model = m.model;
    if (m && m.via) c.via = m.via;
    if (m && Array.isArray(m.sources)) c.sources = m.sources;
    if (m && typeof m.image === 'string') c.image = m.image;
    return c;
  });
  const remote = mapped.filter((m) => m && (m.role === 'user' || m.text || m.image || (Array.isArray(m.sources) && m.sources.length)));
  const local = store.messages || [];
  /* السيرفر مش عنده كل حاجة: الصور بتتحفظ عنده كعلامة، والرسايل اللي لسه ما اترفعتش
     مش موجودة أصلاً. فمش بنستبدل اللي على الجهاز بيه إلا لو السيرفر فعلاً بيكمّل
     نفس المحادثة (نفس الأول وزيادة). غير كده نسخة الجهاز هي الأحدث وبنرفعها. */
  const same = (a, b) => a && b && a.role === b.role && String(a.text || '') === String(b.text || '');
  let serverExtends = remote.length > local.length;
  for (let i = 0; serverExtends && i < local.length; i++) if (!same(local[i], remote[i])) serverExtends = false;
  if (local.length && !serverExtends) {
    store.savedAt = Number(chat.updated_at || 0);
    saveLocal();
    renderChat();
    if (remote.length < local.length) pushChat().catch(() => {});
    return;
  }
  store.messages = remote;
  store.savedAt = Number(chat.updated_at || 0);
  saveLocal();
  renderChat();
}

async function pullFromServer() {
  let chat = null;
  try {
    const data = await apiCall('/api/chats/' + encodeURIComponent(store.chatId));
    chat = data.chat || null;
    SYNC.online = true;
    SYNC.error = '';
  } catch (e) {
    if (e.code === 'NO_CHAT') { chat = null; SYNC.online = true; SYNC.error = ''; }
    else {
      SYNC.online = false;
      SYNC.error = syncErrText(e);
      renderMemoryBox();
      return;
    }
  }
  const remoteAt = chat ? Number(chat.updated_at || 0) : 0;
  const hasRemote = chat && Array.isArray(chat.messages) && chat.messages.length;
  try {
    const localAt = Number(store.savedAt || 0);
    if (hasRemote && remoteAt > localAt) adoptRemote(chat);
    else if (store.messages.length && (!hasRemote || localAt > remoteAt)) await pushChat();
  } catch (e) {
    SYNC.online = false;
    SYNC.error = errText(e);
  }
  try {
    const mem = await apiCall('/api/memory');
    if (typeof mem.summary === 'string' && mem.summary) {
      store.memorySummary = mem.summary;
      store.memoryAt = Number(mem.updated_at || 0);
      saveLocal();
    }
  } catch (e) { /* الذاكرة مش شرط عشان الصفحة تشتغل */ }
  renderMemoryBox();
}

/* رسالة أوضح لما السيرفر يطلب تسجيل دخول. */
function syncErrText(e) {
  if (e && e.code === 'NEED_SIGN_IN') return 'سجّل الدخول بجوجل الأول عشان بياناتك تتحفظ على حسابك';
  if (e && e.code === 'BAD_SESSION') return 'جلسة الدخول انتهت، سجّل الدخول تاني';
  return errText(e);
}

/* ---------- الجزء الثابت: اسمه وقواعده والبرومبتين والخلاصة اللي بتقول هو مين ----------
   ده بيتحفظ في جدول لوحده على السيرفر، ومسح المحادثات مش بيلمسه. */
let profileTimer = null;

/* «فيه حاجة ثابتة» مش معناها إن الصف موجود — ممكن يكون فيه بس مفاتيح البرومبتين الفاضية. */
function hasPermanent(p) {
  if (!p) return false;
  if (typeof p.name === 'string' && p.name.trim()) return true;
  if (Array.isArray(p.rules) && p.rules.length) return true;
  const pr = p.presets || {};
  return ['code', 'study'].some((id) => pr[id] && (pr[id].on || String(pr[id].text || '').trim()));
}

function profilePayload() {
  return {
    name: store.name || '',
    rules: Array.isArray(store.rules) ? store.rules : [],
    presets: store.presets && typeof store.presets === 'object' ? store.presets : {},
    phone: store.phone || '',
    photo: store.photo || '',
    google_picture: store.googlePicture || ''
  };
}

function scheduleProfileSync() {
  if (profileTimer) clearTimeout(profileTimer);
  profileTimer = setTimeout(() => {
    profileTimer = null;
    pushProfile().catch((e) => {
      SYNC.error = errText(e);
      renderMemoryBox();
    });
  }, 900);
}

async function pushProfile() {
  const user = await currentUser();
  const res = await fetch(API_PROFILE, {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
    body: JSON.stringify({ user, profile: profilePayload() })
  });
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (!res.ok || !data || data.ok === false) throw new Error(String((data && data.error) || ('HTTP ' + res.status)));
  store.profileAt = Number(data.updated_at || 0);
  if (data.profile && typeof data.profile.identity === 'string') store.identity = data.profile.identity;
  saveLocal();
  renderMemoryBox();
  return data;
}

async function pullProfile() {
  const data = await apiCall('/api/profile');
  const p = data.profile || {};
  const at = Number(data.updated_at || 0);
  const serverHas = !!data.exists && (hasPermanent(p) || !!(p.identity && p.identity.trim()));
  if (serverHas && at > Number(store.profileAt || 0)) {
    store.name = typeof p.name === 'string' ? p.name : '';
    store.rules = Array.isArray(p.rules) ? p.rules : [];
    store.presets = p.presets && typeof p.presets === 'object' ? p.presets : {};
    store.identity = typeof p.identity === 'string' ? p.identity : '';
    store.phone = typeof p.phone === 'string' ? p.phone : '';
    store.photo = typeof p.photo === 'string' ? p.photo : '';
    store.googlePicture = typeof p.google_picture === 'string' ? p.google_picture : '';
    store.phoneVerified = !!p.phone_verified;
    store.profileAt = at;
    saveLocal();
    renderRules();
    renderPresets();
    paintName();
    paintProfileCard();
if (store.draft) restoreDraft();
    renderMemoryBox();
    return;
  }
  /* السيرفر فاضي (أو أقدم) والجهاز عنده حاجة → اللي على الجهاز هو اللي يترفع.
     كده صف فاضي مش بيمسح قواعدك اللي على الموبايل. */
  if (!serverHas || at < Number(store.profileAt || 0)) {
    const local = profilePayload();
    if (hasPermanent(local)) await pushProfile();
  }
}

/* الرقم اللي بيكتبه هو رقمه هو، مش رقم متأكد منه: التحقق بالرسائل لسه مش شغال،
   فبيظهر جنبه «غير موثّق» لحد ما التحقق الحقيقي يتوفر. */
function paintProfileCard() {
  const img = $('#avatarImg');
  const ph = $('#phoneInput');
  const st = $('#phoneState');
  if (ph && document.activeElement !== ph) ph.value = store.phone || '';
  const src = store.photo
    ? WORKER + '/api/asset/' + encodeURIComponent(store.photo) + '?t=' + encodeURIComponent(sessionToken() || '')
    : (store.googlePicture || '');
  if (img) {
    if (src) { img.src = src; img.style.display = ''; } else { img.removeAttribute('src'); img.style.display = 'none'; }
  }
  if (st) {
    if (!store.phone) {
      st.textContent = 'مفيش رقم متسجل. اللي هتكتبه بيظهر للناس على إنه غير موثّق.';
    } else if (store.phoneVerified) {
      st.textContent = 'موثّق.';
    } else {
      st.textContent = 'غير موثّق — ده رقم كتبته إنت بنفسك، ومحدش أكده برسالة. التحقق بالرسائل لسه مش شغال.';
    }
  }
}

/* الصورة بتتصغر على الجهاز وبعدين بتترفع، وبتتخزن مع باقي الملفات على السيرفر. */
function uploadAvatar(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve(null);
    if (!/^image\//.test(file.type || '')) return reject(new Error('اختار صورة'));
    const rd = new FileReader();
    rd.onerror = () => reject(new Error('الصورة مش مقروءة'));
    rd.onload = () => {
      const im = new Image();
      im.onerror = () => reject(new Error('الصورة مش مقروءة'));
      im.onload = async () => {
        const side = Math.min(im.width, im.height);
        const size = Math.min(256, side);
        const cv = document.createElement('canvas');
        cv.width = size; cv.height = size;
        const cx = cv.getContext('2d');
        cx.drawImage(im, (im.width - side) / 2, (im.height - side) / 2, side, side, 0, 0, size, size);
        const dataUrl = cv.toDataURL('image/jpeg', 0.85);
        try {
          const res = await fetch(WORKER + '/api/profile/photo', {
            method: 'POST',
            headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
            body: JSON.stringify({ dataUrl })
          });
          let data = null;
          try { data = await res.json(); } catch (e) { data = null; }
          if (!res.ok || !data || !data.ok) throw new Error(String((data && data.error) || ('HTTP ' + res.status)));
          store.photo = String(data.photo || '');
          saveLocal();
          paintProfileCard();
          resolve(data);
        } catch (e) { reject(e); }
      };
      im.src = String(rd.result || '');
    };
    rd.readAsDataURL(file);
  });
}

/* اسم جوجل من توكن الدخول: بيتستخدم بس لو البروفايل فاضي */
function googleNameFrom(jwt) {
  try {
    const part = String(jwt).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = part + '==='.slice((part.length + 3) % 4);
    const p = JSON.parse(atob(pad));
    return String(p.name || p.given_name || '').trim();
  } catch (e) { return ''; }
}

function paintName() {
  const inp = $('#nameInput');
  if (inp && document.activeElement !== inp) inp.value = store.name || '';
}

/* ---------- شاشة الدخول اللي بتظهر وقت الإرسال، مش عند فتح الصفحة ---------- */
let signInPending = null;

const SIGNIN_CSS = `
.kscrim{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;
  background:rgba(6,8,12,.9);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);
  font-family:"Segoe UI","Noto Kufi Arabic",system-ui,-apple-system,sans-serif;color:#f2f4f8}
.kcard{position:relative;width:100%;max-width:360px;background:#14171f;border:1px solid #232833;border-radius:22px;
  padding:22px 20px 18px;box-shadow:0 24px 60px rgba(0,0,0,.6),0 1px 0 rgba(255,255,255,.04) inset;text-align:center}
.kx{position:absolute;top:12px;left:12px;width:34px;height:34px;padding:0;display:grid;place-items:center;
  border:1px solid #232833;border-radius:50%;background:#1b1f29;color:#9aa3b2;cursor:pointer;-webkit-tap-highlight-color:transparent}
.kx:hover{background:#232833;color:#f2f4f8}
.kx svg{width:15px;height:15px;display:block}
.kav{width:74px;height:74px;margin:6px auto 12px;border-radius:50%;display:grid;place-items:center;
  background:linear-gradient(135deg,#7c8cff,#e46bb0);box-shadow:0 0 0 1px #232833,0 0 0 4px rgba(124,140,255,.10);
  color:#fff;font-size:26px;font-weight:700}
.kt{font-size:19px;margin:0 0 4px;font-weight:700}
.ksub{margin:0 0 16px;color:#9aa3b2;font-size:13px;line-height:1.65}
.kg{display:flex;justify-content:center;min-height:44px}
.kg > div{width:100% !important}
.kfine{margin:12px 0 0;color:#9aa3b2;font-size:11.5px;line-height:1.65}
.kalt{margin:8px 0 0;color:#7b8393;font-size:11.5px;line-height:1.6;border-top:1px solid #232833;padding-top:9px}
.kerr{margin:10px 0 0;color:#f0a7a7;font-size:12.5px;line-height:1.6;min-height:0}
`;
const SIGNIN_HTML = `<div class="kc" role="dialog" aria-modal="true" aria-label="تسجيل الدخول">
  <button class="kx" type="button" aria-label="إغلاق" title="إغلاق"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
  <div class="kc-logo"><img src="kino-icon.png" alt="Kino" /></div>
  <h2 class="kc-title">أهلًا بيك في كينو</h2>
  <p class="kc-sub">__SUB__</p>
  <div class="kc-primary"><div class="kg" id="__SLOT__"></div></div>
  <button class="kc-guest" type="button">كمّل من غير حساب (زائر)</button>
  <p class="kc-note">المحادثات اللي اتزامنت مع حسابك بس هي اللي بتظهر على أي جهاز تاني. الزائر: 30 رسالة في اليوم ومحادثاته على الجهاز بس.</p>
  <p class="kc-fine">بنستخدم حساب جوجل عشان نعرف إنك إنت. مش بننشر حاجة، ومش بنبعت رسايل لأي حد.</p>
  <p class="kerr" id="__ERR__"></p>
</div>`;

function requireSignIn(expired) {
  if (signInPending) return signInPending;
  const EXPIRED_TEXT = 'الجلسة انتهت. سجّل بجوجل تاني ورسالتك هتتبعت لوحدها زي ما هي.';
  const NEEDED_TEXT = 'الذكاء الاصطناعي بيتكلف رصيد، عشان كده محتاج حساب. سجّل بجوجل ورسالتك هتتبعت لوحدها من غير ما تعيد كتابتها.';
  signInPending = new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.id = 'signInScreen';
    wrap.className = 'kscrim';
    wrap.setAttribute('dir', 'rtl');
    wrap.innerHTML =
      SIGNIN_HTML.replace('__SUB__', expired ? EXPIRED_TEXT : NEEDED_TEXT)
                 .replace('__SLOT__', 'kinoGslot').replace('__ERR__', 'kinoErr');
    document.body.appendChild(wrap);

    const slot = wrap.querySelector('#kinoGslot');
    const err = wrap.querySelector('#kinoErr');

    function close(ok) {
      if (wrap.parentNode) wrap.remove();
      signInPending = null;
      resolve(ok);
    }

    wrap.querySelector('.kx').addEventListener('click', () => close(false));
    const guestBtn = wrap.querySelector('.kc-guest');
    if (guestBtn) guestBtn.addEventListener('click', () => close(false));

    let tries = 0;
    const paint = () => {
      tries++;
      if (!(window.google && window.google.accounts && window.google.accounts.id)) {
        if (tries < 24) { setTimeout(paint, 500); return; }
        err.textContent = 'زرار جوجل مش نازل على الصفحة دي. حدّث الصفحة وجرّب تاني.';
        return;
      }
      try {
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: async (resp) => {
            if (!resp || !resp.credential) return;
            try {
              const r = await fetch(WORKER + '/api/auth/google', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ credential: resp.credential })
              });
              let d = null;
              try { d = await r.json(); } catch (e) { d = null; }
              if (!r.ok || !d || d.ok === false) throw new Error(String((d && d.error) || ('HTTP ' + r.status)));
              setSession(d.token);
              const gn = googleNameFrom(resp.credential);
              if (gn) { store.googleName = gn; saveLocal(); }
              await renderAccount();
              close(true);
            } catch (e) {
              err.textContent = 'تسجيل الدخول مش راضي يتم: ' + errText(e);
            }
          },
          auto_select: false,
          cancel_on_tap_outside: false
        });
        window.google.accounts.id.renderButton(slot, {
          theme: 'filled_white', size: 'large', text: 'signin_with', shape: 'pill', locale: 'ar', width: 300
        });
      } catch (e) {
        err.textContent = 'زرار جوجل مش راضي ينزل. حدّث الصفحة وجرّب تاني.';
      }
    };
    paint();
  });
  return signInPending;
}

/* زرار الدخول في القائمة الجانبية بيفتح نفس كارت الدخول ده (مش صفحة تانية). */
window.kinoSignIn = requireSignIn;

/* أي طلب بيكلّف رصيد: لو اترفض بسبب إن مفيش حساب، بنفتح شاشة الدخول ونعيده مرة واحدة. */
async function withSignInRetry(fn) {
  try {
    return await fn();
  } catch (e) {
    if (e && (e.code === 'NEED_SIGN_IN' || e.code === 'BAD_SESSION')) {
      const ok = await requireSignIn(e.code === 'BAD_SESSION');
      if (ok) return await fn();
    }
    throw e;
  }
}

/* ---------- تسجيل الدخول بجوجل ---------- */
let gisTried = 0;

function initGoogle() {
  if (!window.google || !window.google.accounts || !window.google.accounts.id) return false;
  try {
    window.google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: onGoogleCredential,
      auto_select: false,
      cancel_on_tap_outside: true
    });
    const slot = $('#gsiButton');
    if (slot && !slot.dataset.done) {
      window.google.accounts.id.renderButton(slot, {
        theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill', locale: 'ar'
      });
      slot.dataset.done = '1';
    }
    return true;
  } catch (e) {
    return false;
  }
}

function bootGoogle() {
  if (initGoogle()) return;
  gisTried += 1;
  if (gisTried < 20) setTimeout(bootGoogle, 500);
  else {
    const line = $('#accountLine');
    if (line && !sessionToken()) line.textContent = 'زرار جوجل مش راضي ينزل — يمكن مانع إعلانات أو الشبكة. جرّب تحديث الصفحة.';
  }
}

async function onGoogleCredential(resp) {
  if (!resp || !resp.credential) return;
  const line = $('#accountLine');
  if (line) line.textContent = 'بنتأكد من حساب جوجل...';
  try {
    const r = await fetch(WORKER + '/api/auth/google', {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
      body: JSON.stringify({ credential: resp.credential })
    });
    let d = null;
    try { d = await r.json(); } catch (e) { d = null; }
    if (!r.ok || !d || d.ok === false) throw new Error(String((d && d.error) || ('HTTP ' + r.status)));
    setSession(d.token);
    const gn = googleNameFrom(resp.credential);
    if (gn) { store.googleName = gn; saveLocal(); }
    await renderAccount();
    await pullProfile();
    await pullFromServer();
    toast('اتسجلت الدخول' + (d.email ? ': ' + d.email : ''));
    if (d.migrated) toast('محادثاتك القديمة اتنقلت لحسابك');
  } catch (e) {
    if (line) line.textContent = 'تسجيل الدخول مش راضي يتم: ' + errText(e);
    toast('تسجيل الدخول مش راضي يتم');
  }
}

async function renderAccount() {
  const line = $('#accountLine');
  const out = $('#signOutBtn');
  const slot = $('#gsiButton');
  if (!line) return;
  if (!sessionToken()) {
    line.textContent = 'مش مسجل دخول. سجّل بجوجل عشان بياناتك تبقى مربوطة بحسابك ومحمية.';
    if (out) out.hidden = true;
    if (slot) slot.hidden = false;
    return;
  }
  try {
    const r = await fetch(WORKER + '/api/auth/me', { headers: authHeaders() });
    let d = null;
    try { d = await r.json(); } catch (e) { d = null; }
    if (!r.ok || !d || d.ok === false) throw new Error(String((d && d.error) || ('HTTP ' + r.status)));
    line.textContent = 'مسجل دخول: ' + (d.email || d.user);
    if (out) out.hidden = false;
    if (slot) slot.hidden = true;
  } catch (e) {
    setSession('');
    line.textContent = 'الجلسة انتهت. سجّل الدخول تاني.';
    if (out) out.hidden = true;
    if (slot) slot.hidden = false;
  }
}

function signOut() {
  /* خروج حقيقي: السيرفر بيبطّل التوكن ده وكل توكنات الحساب على أي جهاز،
     مش بس الصفحة بتنسى التوكن. لو النت قطع، المحلي بيتمسح برضه. */
  const t = sessionToken();
  if (t) {
    fetch(WORKER + '/api/auth/signout', { method: 'POST', headers: { Authorization: 'Bearer ' + t } })
      .catch(() => {});
  }
  setSession('');
  try {
    if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
  } catch (e) {}
  renderAccount();
  toast('خرجت من الحساب');
}

/* ---------- صندوق السيرفر في تبويب التدريب ---------- */
function summaryBlock(label, text, emptyNote) {
  const wrap = el('div', null, '');
  wrap.appendChild(el('div', 'hint', label));
  const item = el('div', 'rule-item');
  const txt = el('div', null, (text || '').trim() || emptyNote);
  txt.style.whiteSpace = 'pre-wrap';
  item.appendChild(txt);
  wrap.appendChild(item);
  return wrap;
}

function renderMemoryBox() {
  const line = $('#syncLine');
  const box = $('#memoryBox');
  paintName();
  if (!line || !box) return;
  const state = SYNC.online === null ? 'بيحاول' : (SYNC.online ? 'متصل' : 'مش متاح');
  const at = store.savedAt ? new Date(store.savedAt).toLocaleString('ar-EG') : '—';
  line.textContent = 'السيرفر: ' + state + ' · آخر حفظ للمحادثة: ' + at + (SYNC.error ? ' · ' + SYNC.error : '');
  line.style.color = SYNC.online === false ? 'var(--bad)' : '';
  box.textContent = '';
  box.appendChild(summaryBlock(
    'اللي Kino فاكره عنك بشكل ثابت (مش بيتمسح مع المحادثات):',
    store.identity,
    'لسه مفيش حاجة ثابتة. بتتكتب لوحدها من محادثاتك، ومش بتتمسح لما تمسح المحادثات.'
  ));
  box.appendChild(summaryBlock(
    'ملخص آخر المحادثات (ده بيتمسح مع المحادثات):',
    store.memorySummary,
    'مفيش ملخص لسه. بيتكتب لوحده لما المحادثة تكبر، أو اضغط «اكتب الخلاصة دلوقتي».'
  ));
}

async function summarizeNow() {
  const user = await currentUser();
  const res = await fetch(API_MEMORY + '/summarize', {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
    body: JSON.stringify({ user, id: store.chatId })
  });
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (!res.ok || !data || data.ok === false) throw new Error(String((data && data.error) || ('HTTP ' + res.status)));
  store.memorySummary = String(data.summary || '');
  if (typeof data.identity === 'string' && data.identity) store.identity = data.identity;
  store.memoryAt = Number(data.updated_at || 0);
  saveLocal();
  renderMemoryBox();
}

async function pullNow() {
  SYNC.online = null;
  renderMemoryBox();
  await pullFromServer();
  toast(SYNC.online ? 'اتحدّث من السيرفر' : 'السيرفر مش راد دلوقتي');
}

/* المسح العادي: المحادثات بس. الاسم والقواعد والبرومبتين والخلاصة الثابتة مش بتتلمس. */
async function wipeChats() {
  const ok = window.confirm('هيمسح المحادثات بس — من السيرفر ومن الجهاز، ومعاها ملخص آخر المحادثات.\n\nاسمك وقواعدك والبرومبتين والخلاصة اللي بتقول مين إنت مش هيتمسحوا. متأكد؟');
  if (!ok) return;
  try {
    await apiCall('/api/chats', { method: 'DELETE' });
  } catch (e) {
    toast('المسح من السيرفر مش راضي يتم: ' + errText(e));
    return;
  }
  store.messages = [];
  store.memorySummary = '';
  store.memoryAt = 0;
  store.savedAt = 0;
  saveLocal();
  renderChat();
  renderMemoryBox();
  toast('المحادثات اتمسحت. بياناتك الثابتة زي ما هي');
}

/* مسح الجزء الثابت: مش زرار سهل، ومحتاج كلمة تتكتب. */
async function resetPermanent() {
  const ok = window.confirm('ده هيمسح اسمك وقواعدك والبرومبتين والخلاصة اللي بتقول مين إنت.\n\nالمحادثات مش هتتمسح. متأكد؟');
  if (!ok) return;
  const word = window.prompt('اكتب الكلمة دي بالظبط عشان يتم: امسح بياناتي');
  if (!word || word.trim() !== 'امسح بياناتي') { toast('اتلغى — مفيش حاجة اتمسحت'); return; }
  const user = await currentUser();
  const res = await fetch(API_PROFILE + '?confirm=reset-permanent&user=' + encodeURIComponent(user), {
    method: 'DELETE',
    headers: authHeaders()
  });
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (!res.ok || !data || data.ok === false) {
    toast('مسح البيانات الثابتة مش راضي يتم: ' + String((data && data.error) || ('HTTP ' + res.status)));
    return;
  }
  store.name = '';
  store.rules = [];
  store.presets = {};
  store.identity = '';
  store.profileAt = 0;
  saveLocal();
  renderRules();
  renderPresets();
  paintName();
  renderMemoryBox();
  toast('البيانات الثابتة اتمسحت. المحادثات زي ما هي');
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

/* ---------- markdown -> DOM, built node by node (no innerHTML anywhere) ---------- */
const ALLOWED = new Set(['P', 'BR', 'STRONG', 'EM', 'B', 'I', 'CODE', 'PRE', 'UL', 'OL', 'LI',
  'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'A', 'HR', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'DEL']);

function safeHref(h) {
  const v = String(h || '').trim();
  return /^https?:\/\//i.test(v) ? v : '';
}

function rebuild(src, dst) {
  src.childNodes.forEach((n) => {
    if (n.nodeType === 3) { dst.appendChild(document.createTextNode(n.nodeValue)); return; }
    if (n.nodeType !== 1) return;
    const tag = n.tagName;
    if (!ALLOWED.has(tag)) { rebuild(n, dst); return; }
    if (tag === 'A') {
      const href = safeHref(n.getAttribute('href'));
      if (!href) { rebuild(n, dst); return; }
      const a = el('a', null, '');
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = n.textContent || href;
      dst.appendChild(a);
      return;
    }
    const out = document.createElement(tag.toLowerCase());
    if (tag === 'CODE' && n.parentNode && n.parentNode.tagName === 'PRE') {
      out.textContent = n.textContent || '';
    } else {
      rebuild(n, out);
    }
    dst.appendChild(out);
  });
}

function markdownNode(md) {
  const frag = document.createDocumentFragment();
  const text = String(md || '');
  if (!window.marked || !text.trim()) {
    frag.appendChild(document.createTextNode(text));
    return frag;
  }
  const doc = new DOMParser().parseFromString(marked.parse(text), 'text/html');
  rebuild(doc.body, frag);
  return frag;
}

/* ---------- tabs ---------- */
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.setAttribute('aria-selected', 'false'));
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    btn.setAttribute('aria-selected', 'true');
    const view = document.getElementById(btn.dataset.view);
    if (view) view.classList.add('active');
    if (btn.dataset.view === 'codeView') runCanvas();
    if (btn.dataset.view === 'trainView') { renderRules(); renderExamples(); }
  });
});

/* ---------- instructions: the saved rules ride on every call ---------- */
function instructions(extra) {
  const base = 'اسمك Kino. بتتكلم عربي مصري بسيط ومباشر، وبتكون دقيق ومختصر. لو حد سألك مين انت، قول Kino وبس.'
    + (store.name ? '\n\nصاحبك اسمه ' + store.name + '.' : '');
  /* مفيش أوضاع ولا أزرار نوع الطلب: الموديل بيستنتج الشكل من الكلام نفسه */
  const shape = '\n\nاقرأ الطلب وحدد شكله بنفسك، من غير ما تسأل صاحبه:'
    + '\n- لو الطلب برمجة أو لعبة أو صفحة: اكتب الكود كامل وجاهز للتشغيل، وابدأ بالكود، والشرح بعده قصير.'
    + '\n- لو الطلب شرح أو تفسير: اشرح ببساطة وبالعامية المصرية، خطوة خطوة، ومعاك مثال صغير.'
    + '\n- لو الطلب محادثة عادية أو سؤال معلومات: رد عادي من غير كود ومن غير قوايم طويلة.';
  let preset = '';
  PRESETS.forEach((def) => { if (presetOn(def.id)) preset += '\n\n' + presetText(def.id); });
  const rules = store.rules.filter((r) => r && r.trim());
  const block = rules.length
    ? '\n\nقواعد صاحبك اللي لازم تلتزم بها في كل رد:\n' + rules.map((r, i) => (i + 1) + '. ' + r.trim()).join('\n')
    : '';
  const who = (store.identity || '').trim();
  const whoBlock = who
    ? '\n\nاللي فاكره عن صاحبك بشكل ثابت (خلفية دايمة، متنساهاش ومتكررهاش في الرد):\n' + who
    : '';
  const mem = (store.memorySummary || '').trim();
  const memBlock = mem
    ? '\n\nآخر اللي كان بيحصل في المحادثات (مؤقت):\n' + mem
    : '';
  return base + shape + preset + whoBlock + block + memBlock + (extra ? '\n\n' + extra : '');
}

function modelOrder() {
  return MODELS.slice();
}

function errText(e) {
  const m = (e && e.message ? e.message : String(e || '')).slice(0, 300);
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(m)) {
    return 'الشبكة واقعة أو السيرفر مش متاح دلوقتي';
  }
  if (/aborted|abort/i.test(m)) return 'اتلغى الطلب';
  return m;
}

/* ---------- chat ---------- */
let busy = false;
let abortCtl = null;

/* الشات مابيترسمش كله في صفحة واحدة: المحادثة الطويلة بمئات الرسايل والصور
   هي اللي بتاكل ذاكرة الـ WebView. بنرسم آخر ٦٠، والباقي بزرار. */
const RENDER_MAX = 60;
let renderAll = false;

function renderChat(showAll) {
  const inner = $('#chatInner');
  inner.textContent = '';
  if (showAll === true) renderAll = true;
  if (showAll === false) renderAll = false;
  if (!store.messages.length) {
    const hello = el('div', 'msg bot');
    const card = el('div', 'card');
    card.appendChild(markdownNode('أهلاً في **Kino**.\n\n- **محادثة**: اسأل أي حاجة، والأخبار بتيجي بمصادرها.\n- **المبرمج**: اطلب برنامج، وهو يكتبه ويجرّبه ويصلحه لوحده.\n- **استوديو الصور**: صور حقيقية من السيرفر.\n- **التدريب والذاكرة**: قواعدك بتتحط في كل طلب.'));
    hello.appendChild(card);
    inner.appendChild(hello);
    return;
  }
  const total = store.messages.length;
  const from = (!renderAll && total > RENDER_MAX) ? total - RENDER_MAX : 0;
  if (from > 0) {
    const more = el('button', 'btn small', 'اعرض ' + from + ' رسالة أقدم');
    more.addEventListener('click', () => renderChat(true));
    inner.appendChild(more);
  }
  store.messages.slice(from).forEach((m) => inner.appendChild(messageNode(m)));
  $('#chatBox').scrollTop = $('#chatBox').scrollHeight;
}

function messageNode(m) {
  const wrap = el('div', 'msg ' + (m.role === 'user' ? 'user' : 'bot'));
  if (m.role === 'user') {
    const bubble = el('div', 'bubble', '');
    if (m.photo) {
      const im = document.createElement('img');
      im.src = m.photo;
      im.alt = 'صورة مرفقة';
      im.loading = 'lazy';
      bubble.appendChild(im);
    } else if (m.photoId) {
      /* الصورة مش في الذاكرة: بنجيبها من IndexedDB وقت العرض */
      const ph = document.createElement('div');
      ph.className = 'photo-ph';
      ph.textContent = '📷';
      bubble.appendChild(ph);
      getPhoto(m.photoId).then((d) => {
        if (!d) return;
        const im = document.createElement('img');
        im.src = d;
        im.alt = 'صورة مرفقة';
        im.loading = 'lazy';
        if (ph.parentNode) ph.parentNode.replaceChild(im, ph);
      }).catch(() => {});
    }
    if (m.text) bubble.appendChild(document.createTextNode(m.text));
    wrap.appendChild(bubble);
    return wrap;
  }
  const card = el('div', 'card');
  if (m.text) card.appendChild(markdownNode(m.text));
  else if (!m.image) card.appendChild(el('div', 'typing', '···'));
  wrap.appendChild(card);
  if (Array.isArray(m.sources) && m.sources.length) {
    const box = el('div', 'sources');
    m.sources.forEach((s) => {
      const href = safeHref(s.url);
      if (!href) return;
      const a = el('a', null, s.title || s.source || href);
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      box.appendChild(a);
    });
    if (box.childNodes.length) wrap.appendChild(box);
  }
  if (m.image) {
    const im = document.createElement('img');
    im.src = m.image;
    im.alt = 'صورة من الرد';
    im.className = 'reply-img';
    card.appendChild(im);
    const dl = el('button', 'btn small dl-reply', 'تنزيل الصورة');
    dl.addEventListener('click', () => downloadUrl(m.image, 'kino-reply'));
    card.appendChild(dl);
  }
  if (m.intent || m.model || m.via) {
    const meta = el('div', 'msg-meta');
    if (m.via) meta.appendChild(el('span', 'chip via', m.via === 'local' ? 'محلي' : (m.via === 'cloud' ? 'سحابة' : 'مفيش رد')));
    if (m.intent) meta.appendChild(el('span', 'chip', m.intent));
    if (m.model) meta.appendChild(el('span', 'chip', m.model));
    wrap.appendChild(meta);
  }
  return wrap;
}

function lastCardBody() {
  const cards = $('#chatInner').querySelectorAll('.msg.bot .card');
  return cards.length ? cards[cards.length - 1] : null;
}

function paintStream(text) {
  const card = lastCardBody();
  if (!card) return;
  card.textContent = '';
  card.appendChild(markdownNode(text));
  $('#chatBox').scrollTop = $('#chatBox').scrollHeight;
}

async function readSSE(res, onEvent, signal) {
  if (!res.ok) {
    const raw = await res.text().catch(() => '');
    let msg = raw;
    let code = '';
    try { const j = JSON.parse(raw); msg = (j.error && j.error.message) || j.message || raw; code = j.code || ''; } catch (e) {}
    const err = new Error(String(msg || '').trim().slice(0, 300) || ('HTTP ' + res.status));
    err.code = code;
    err.status = res.status;
    throw err;
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const r = await reader.read();
    if (r.done) break;
    if (signal && signal.aborted) break;
    buf += dec.decode(r.value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() || '';
    for (const line of lines) {
      if (line.indexOf('data: ') !== 0) continue;
      const raw = line.slice(6).trim();
      if (!raw || raw === '[DONE]') continue;
      let ev = null;
      try { ev = JSON.parse(raw); } catch (e) { continue; }
      onEvent(ev);
    }
  }
}

function anySignal(signals) {
  const c = new AbortController();
  signals.forEach((s) => {
    if (!s) return;
    if (s.aborted) { c.abort(); return; }
    s.addEventListener('abort', () => c.abort(), { once: true });
  });
  return c.signal;
}

/* آخر كام رسالة بتتبعت للموديل. ٢٤ مش ١٠: المحادثة الطويلة كانت بتضيع بعد ٥ تبادل،
   والخلاصة المحفوظة على السيرفر مش دايماً موجودة (خصوصاً من غير حساب). */
const HISTORY_WINDOW = 24;

function historyContents() {
  const msgs = (store.messages || [])
    .filter((m) => m && m.text && m.role !== 'system' && (m.role === 'user' || m.role === 'assistant'))
    .slice(-HISTORY_WINDOW);
  const out = [];
  msgs.forEach((m) => {
    const role = m.role === 'user' ? 'user' : 'model';
    let text = String(m.text);
    if (text.length > TURN_MAX) text = text.slice(0, TURN_MAX) + '\n…';
    const last = out[out.length - 1];
    /* جيميني بيرفض دورين ورا بعض بنفس النوع، ولو ضاعت رسالة واحدة الترتيب بيتلخبط */
    if (last && last.role === role) { last.parts[0].text += '\n\n' + text; return; }
    out.push({ role: role, parts: [{ text: text }] });
  });
  /* وأول حاجة لازم تكون من المستخدم */
  while (out.length && out[0].role === 'model') out.shift();
  return out;
}

async function streamAnswer(onText, signal) {
  const contents = historyContents();
  /* من غير حساب مفيش مرور مباشر على Gemini: بنروح على /api/chat المحدود
     بالسيرفر، والرد بييجي كامل مش ستريم. */
  if (!sessionToken()) {
    const msgs = (store.messages || []).filter((m) => m.text);
    const cur = msgs.length ? String(msgs[msgs.length - 1].text) : '';
    const past = msgs.slice(0, -1).slice(-12)
      .map((m) => (m.role === 'user' ? 'أنا: ' : 'Kino: ') + String(m.text).slice(0, 1500))
      .join('\n\n');
    const res = await fetch(API_CHAT, {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
      body: JSON.stringify({
        user: (past ? 'سياق اللي فات:\n' + past + '\n\n' : '') + cur,
        system: instructions(),
        stream: false,
        maxTokens: 900
      }),
      signal
    });
    let j = null;
    try { j = await res.json(); } catch (e) { j = null; }
    if (!res.ok) {
      const err = new Error((j && j.error) || ('HTTP ' + res.status));
      err.code = (j && j.code) || '';
      throw err;
    }
    const text = String((j && j.text) || '');
    if (text) onText(text);
    return { text: text, model: 'kino' };
  }
  let lastErr = null;
  /* سقف واحد لكل المحاولات: ٣ موديلات × ٣٠ ثانية = دقيقة ونص من الشاشة الواقفة */
  const startedAt = Date.now();
  const TOTAL_MS = 60000;
  for (const model of modelOrder()) {
    const left = TOTAL_MS - (Date.now() - startedAt);
    if (left < 5000) break;
    try {
      const tmo = new AbortController();
      const kill = setTimeout(() => tmo.abort(), Math.min(30000, left));
      const signal2 = signal ? anySignal([signal, tmo.signal]) : tmo.signal;
      const res = await fetch(API_GEMINI + encodeURIComponent(model) + ':streamGenerateContent?alt=sse', {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: instructions() }] },
          contents
        }),
        signal: signal2
      });
      let acc = '';
      let any = false;
      await readSSE(res, (ev) => {
        const parts = (ev.candidates && ev.candidates[0] && ev.candidates[0].content && ev.candidates[0].content.parts) || [];
        const d = parts.map((p) => (p && p.text) || '').join('');
        if (d) { acc += d; any = true; onText(acc); }
      }, signal2);
      clearTimeout(kill);
      if (any) { store.model = model; save(); return { text: acc, model }; }
      lastErr = new Error('الموديل رجّع رد فاضي');
    } catch (e) {
      if (e && e.name === 'AbortError') {
        if (signal && signal.aborted) throw e;
        lastErr = new Error('موديل ' + model + ' اتأخر أكتر من ٣٠ ثانية ومردّش');
        continue;
      }
      lastErr = e;
    }
  }
  throw lastErr || new Error('مفيش رد');
}

const RX_NEWS = /(أخبار|اخبار|خبر|آخر تطورات|اخر تطورات|\bnews\b|headlines)/i;

async function streamNews(question, onText, onSources, signal) {
  const res = await fetch(API_CHAT, {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
    body: JSON.stringify({ news: true, user: question, stream: true }),
    signal
  });
  let acc = '';
  await readSSE(res, (ev) => {
    if (Array.isArray(ev.sources)) onSources(ev.sources);
    if (typeof ev.text === 'string' && ev.text) {
      acc = ev.text.indexOf(acc) === 0 ? ev.text : acc + ev.text;
      onText(acc);
    }
  }, signal);
  return acc;
}

/* ---------- a photo with the message ---------- */
let chatPhoto = '';
let chatAudio = '';   /* رسالة صوتية جاهزة للإرسال (data:audio/wav;base64) */
const CAM_MAX = 1280;
const CAM_QUALITY = 0.8;

/* الصورة المرفقة: كارت فيه X للشيل وقلم للتعديل، والملاحظة بتقول الوضع والوصف. */
let xpenItem = null;   /* { dataUrl, mode, text } */

function renderAttach() {
  const row = $('#chatAttach');
  const strip = $('#xpenStrip');
  if (!row || !strip) return;
  strip.innerHTML = '';
  if (!xpenItem) {
    row.hidden = true;
    chatPhoto = '';
    return;
  }
  chatPhoto = xpenItem.dataUrl;

  const card = document.createElement('div');
  card.className = 'xpen-card';
  const img = document.createElement('img');
  img.alt = 'الصورة المرفقة';
  img.src = xpenItem.dataUrl;
  card.appendChild(img);

  const capsule = document.createElement('div');
  capsule.className = 'xpen-capsule';
  const xBtn = document.createElement('button');
  xBtn.type = 'button';
  xBtn.className = 'xpen-btn';
  xBtn.textContent = '✕';
  xBtn.title = 'شيل الصورة';
  xBtn.addEventListener('click', () => { xpenItem = null; renderAttach(); });
  const penBtn = document.createElement('button');
  penBtn.type = 'button';
  penBtn.className = 'xpen-btn';
  penBtn.textContent = '✎';
  penBtn.title = 'عدّل الصورة';
  penBtn.addEventListener('click', () => openXpen());
  capsule.appendChild(xBtn);
  capsule.appendChild(penBtn);
  card.appendChild(capsule);

  if (xpenItem.mode || xpenItem.text) {
    const note = document.createElement('div');
    note.className = 'xpen-note';
    note.textContent = (xpenItem.mode || '') + (xpenItem.text ? ' · ' + xpenItem.text : '');
    card.appendChild(note);
  }

  strip.appendChild(card);
  row.hidden = false;
}

/* ---------- محرّر الصورة: خمس أوضاع، وصف تعديل، تراجع وإعادة ---------- */
let xpenUndoStack = [];
let xpenRedoStack = [];

function xpenSetModes(mode) {
  document.querySelectorAll('.xpen-mode').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === mode);
  });
}

function xpenSyncBtns() {
  const u = $('#xpenUndo');
  const r = $('#xpenRedo');
  if (u) u.disabled = !xpenUndoStack.length;
  if (r) r.disabled = !xpenRedoStack.length;
}

function openXpen() {
  if (!xpenItem) return;
  xpenUndoStack = [{ mode: xpenItem.mode || 'وصف', text: xpenItem.text || '' }];
  xpenRedoStack = [];
  $('#xpenModalImg').src = xpenItem.dataUrl;
  $('#xpenText').value = xpenItem.text || '';
  xpenSetModes(xpenItem.mode || 'وصف');
  xpenSyncBtns();
  $('#xpenModal').classList.add('open');
}

function closeXpen() {
  $('#xpenModal').classList.remove('open');
}

function xpenCurrent() {
  return { mode: ($('.xpen-mode.active') || {}).dataset ? $('.xpen-mode.active').dataset.mode : 'وصف', text: $('#xpenText').value.trim() };
}

async function onPhotoPicked(ev) {
  const f = ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!f) return;
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ''));
      r.onerror = () => reject(new Error('مش قادر أقرا الصورة'));
      r.readAsDataURL(f);
    });
    const small = await compressOutbound(dataUrl, CAM_MAX, CAM_QUALITY);
    xpenItem = { dataUrl: small, mode: '', text: '' };
    renderAttach();
    $('#chatInput').focus();
  } catch (e) {
    toast('مش قادر أفتح الصورة: ' + errText(e));
  }
}

async function streamWithAudio(text, audio, onText, signal) {
  const res = await fetch(API_CHAT, {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
    body: JSON.stringify({ user: text || 'اسمع الرسالة الصوتية دي ورد عليّا', audio: audio, stream: true }),
    signal
  });
  if (!res.ok) {
    const raw = await res.text().catch(() => '');
    let j = null;
    try { j = JSON.parse(raw); } catch (e) {}
    const m = (j && (j.error || j.message)) || raw;
    const err = new Error(String(m || ('HTTP ' + res.status)).slice(0, 240));
    err.status = res.status;
    err.code = j && j.code;
    throw err;
  }
  let acc = '';
  await readSSE(res, (ev) => {
    if (typeof ev.text !== 'string' || !ev.text) return;
    if (ev.done) acc = ev.text;
    else acc = ev.text.indexOf(acc) === 0 ? ev.text : acc + ev.text;
    onText(acc);
  }, signal);
  return { text: acc };
}

async function streamWithPhoto(text, photo, onText, signal) {
  const res = await fetch(API_CHAT, {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
    body: JSON.stringify({ user: text || 'شوف الصورة دي وقولي إيه اللي فيها', image: photo, stream: true }),
    signal
  });
  if (!res.ok) {
    const raw = await res.text().catch(() => '');
    let j = null;
    try { j = JSON.parse(raw); } catch (e) {}
    const m = (j && (j.error || j.message)) || raw;
    const err = new Error(String(m || ('HTTP ' + res.status)).slice(0, 240));
    err.status = res.status;
    err.code = j && j.code;
    throw err;
  }
  let acc = '';
  await readSSE(res, (ev) => {
    if (typeof ev.text !== 'string' || !ev.text) return;
    if (ev.done) acc = ev.text;
    else acc = ev.text.indexOf(acc) === 0 ? ev.text : acc + ev.text;
    onText(acc);
  }, signal);
  return acc;
}

/* ---------- local model: Ollama + diffusers behind his own FastAPI ---------- */
function localMessageText(userText) {
  const turns = store.messages
    .slice(-9, -2)
    .filter((m) => m && m.text && (m.role === 'user' || m.role === 'assistant'))
    .map((m) => (m.role === 'user' ? 'أنا: ' : 'Kino: ') + m.text)
    .join('\n');
  let msg = instructions();
  if (turns) msg += '\n\nآخر المحادثة:\n' + turns;
  msg += '\n\nرسالتي دلوقتي:\n' + (userText || 'شوف الصورة دي وقولي إيه اللي فيها');
  return msg;
}

function cloudOutage(e) {
  const m = errText(e) + ' ' + String((e && e.code) || '') + ' ' + String((e && e.status) || '');
  return /AI_DAILY_LIMIT|QUOTA|RESOURCE_EXHAUSTED|429|rate.?limit|Failed to fetch|NetworkError|الشبكة واقعة|رصيد|خلص/i.test(m);
}

async function localChat(userText, photo, onText) {
  const fd = new FormData();
  fd.append('message', localMessageText(userText));
  if (photo) {
    const blob = await (await fetch(photo)).blob();
    fd.append('image', blob, 'photo.jpg');
  }
  const ctl = new AbortController();
  const kill = setTimeout(() => ctl.abort(), 90000);
  try {
    const res = await fetch(LOCAL_CHAT, { method: 'POST', body: fd, signal: ctl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json();
    const t = String((j && (j.reply || j.text)) || '').trim();
    if (!t) throw new Error('رد فاضي من السيرفر المحلي');
    onText(t);
    return { text: t, image: (j && typeof j.image === 'string' && j.image.indexOf('data:') === 0) ? j.image : '' };
  } finally {
    clearTimeout(kill);
  }
}

async function tryLocal(reply, text, photo, cloudErr) {
  reply.via = 'local';
  reply.intent = 'محلي';
  paintStream('_بجرّب السيرفر المحلي..._');
  try {
    const r = await localChat(text, photo, (t) => { reply.text = t; paintStream(t); });
    reply.text = r.text;
    if (r.image) reply.image = r.image;
  } catch (le) {
    reply.via = 'none';
    reply.intent = 'مفيش رد';
    reply.text = '**مفيش رد من السحابة ولا من المحلي.**\n\n'
      + (cloudErr ? 'السحابة: ' + errText(cloudErr) + '\n\n' : 'انت مختار المحلي بس من الإعدادات.\n\n')
      + 'المحلي على ' + LOCAL + ' مش راد (' + errText(le) + ').\n\n'
      + 'شغّل السيرفر المحلي على جهازك (FastAPI على 127.0.0.1:8000) وجرّب تاني. المحلي بيشتغل بس من الجهاز اللي عليه السيرفر، فمن الموبايل مش هيوصله.';
    paintStream(reply.text);
  }
}

/* المسوّدة ملك الكومبوزر، مش ملك الزرار: بتتحفظ قبل ما شاشة الدخول تظهر،
   وبترجع مكانها لو قفلها، وبتتبعت لوحدها أول ما الدخول ينجح. */
let draftPhoto = '';
function saveDraft(text, photo) {
  /* المسودة النصية بس هي اللي بتتخزن: الصورة في الذاكرة عشان التخزين مايمتليش */
  store.draft = { text: String(text || ''), photo: '', at: Date.now() };
  draftPhoto = String(photo || '');
  saveLocal();
}

function clearDraft() {
  store.draft = null;
  saveLocal();
}

function restoreDraft() {
  const d = store.draft;
  if (!d) return false;
  const inp = $('#chatInput');
  if (inp && !inp.value.trim()) inp.value = d.text || '';
  if (draftPhoto && !xpenItem) {
    xpenItem = { dataUrl: draftPhoto, mode: (d.mode || ''), text: (d.text2 || '') };
    renderAttach();
  }
  return true;
}

async function sendChat() {
  if (busy) { if (abortCtl) abortCtl.abort(); return; }
  const input = $('#chatInput');
  let text = input.value.trim();
  const photo = chatPhoto;
  const audio = chatAudio;
  if (!text && !photo && !audio) return;
  if (audio && !text) text = 'رسالة صوتية';

  /* الرسالة بتتحفظ قبل أي حاجة، فمفيش طريق تضيع فيه */
  saveDraft(text, photo);

  /* من غير حساب كمان بيشتغل: السيرفر بيعدّ على معرّف الجهاز. */

  const userMsg = { role: 'user', text: text, photo: photo || '', audio: audio ? 'voice' : '' };
  if (photo) {
    userMsg.photoId = newPhotoId();
    putPhoto(userMsg.photoId, photo);
  }
  store.messages.push(userMsg);
  if (photo && xpenItem && (xpenItem.mode || xpenItem.text)) {
    text = text + '\n\n[تعديل الصورة المطلوب: ' + (xpenItem.mode || '') + (xpenItem.text ? ' — ' + xpenItem.text : '') + ']';
  }
  const reply = { role: 'assistant', text: '' };
  store.messages.push(reply);
  input.value = '';
  growComposer();
  chatPhoto = '';
  chatAudio = '';
  xpenItem = null;
  clearDraft();
  renderAttach();
  renderChat();
  save();

  busy = true;
  abortCtl = new AbortController();
  const btn = $('#chatSend');
  setSendLabel('إيقاف');
  const news = RX_NEWS.test(text);

  /* محاولة واحدة للرد. بتتنادى تاني بعد تسجيل الدخول، بنفس الرسالة. */
  const attempt = async () => {
    if (audio) {
      reply.intent = 'رسالة صوتية';
      await streamWithAudio(text, audio, (t) => { reply.text = t; paintStream(t); }, abortCtl.signal);
      if (!reply.text) paintStream('');
    } else if (photo) {
      reply.intent = 'صورة + سؤال';
      await streamWithPhoto(text, photo, (t) => { reply.text = t; paintStream(t); }, abortCtl.signal);
      if (!reply.text) paintStream('');
    } else if (news) {
      reply.intent = 'أخبار';
      reply.sources = [];
      await streamNews(text, (t) => { reply.text = t; paintStream(t); }, (srcs) => {
        reply.sources = srcs.filter((s) => s && safeHref(s.url));
      }, abortCtl.signal);
      if (!reply.text) paintStream('');
    } else {
      const r = await streamAnswer((t) => { reply.text = t; paintStream(t); }, abortCtl.signal);
      reply.text = r.text;
      reply.model = r.model;
    }
    reply.via = 'cloud';
  };

  /* لو مفيش ولا حرف وصل بعد ١٠ ثواني، نقول إنه لسه بيرد بدل ما الشاشة تبان واقفة */
  const slow = setTimeout(() => {
    if (!reply.text && busy) paintStream('لسه بيرد…');
  }, 10000);

  try {
    try {
      await attempt();
    } catch (e) {
      if (e && (e.code === 'NEED_SIGN_IN' || e.code === 'BAD_SESSION')) {
        const ok = await requireSignIn(e.code === 'BAD_SESSION');
        if (!ok) {
          /* قفلها: الرسالة تفضل في الشات ونرجعها للخانة كمان عشان تتبعت لما يسجل */
          restoreDraft();
          throw e;
        }
        /* الرسالة لسه في الشات، فبنبعت نفسها تاني من غير ما المستخدم يعيد كتابتها */
        reply.text = '';
        reply.sources = [];
        reply.model = '';
        paintStream('');
        await attempt();
      } else {
        throw e;
      }
    }
  } catch (e) {
    if (e && e.name === 'AbortError') {
      if (!reply.text) reply.text = '_تم إيقاف الرد._';
    } else if (photo && /image|photo|صورة|صور|multimodal/i.test(errText(e) + ' ' + String(e.code || ''))) {
      reply.text = '**الصورة ما اتبعتتش.**\n\nالسيرفر لسه بياخد نص بس في المحادثة (' + errText(e) + '). الصورة محفوظة في رسالتك فوق، جرّب تبعتها تاني بعد شوية.';
      reply.intent = 'صورة + سؤال';
    } else if (e && e.code === 'PLAN_LIMIT') {
      reply.text = '';
      reply.intent = '';
      if (typeof showUpgrade === 'function') showUpgrade(e.message);
    } else if (e && (e.code === 'NEED_SIGN_IN' || e.code === 'BAD_SESSION')) {
      reply.text = '**محتاج تسجيل الدخول بجوجل.**\n\nرسالتك محفوظة هنا. سجّل الدخول وبعدها اضغط إرسال تاني، أو سجّل من تاب «التدريب والذاكرة».';
      reply.intent = 'محتاج دخول';
    } else {
      reply.text = '**السيرفر مش راد دلوقتي.**\n\n' + errText(e) + '\n\nمفيش رد قالب بديل من الصفحة. جرّب تاني بعد شوية.';
      reply.intent = 'خطأ';
    }
  } finally {
    clearTimeout(slow);
    busy = false;
    abortCtl = null;
    setSendLabel('إرسال');
    /* الرد الفاضي مابيسيبش فقاعة فاضية في الشات */
    if (!reply.text && !reply.image) {
      const i = store.messages.indexOf(reply);
      if (i >= 0) store.messages.splice(i, 1);
    }
    renderChat();
    save();
  }
}

/* ---------- code canvas ---------- */
const frame = $('#canvasFrame');
const editor = $('#canvasEditor');
let pendingRun = null;

/* Every run gets a fresh runner document: the iframe is reloaded, the runner says "ready",
   and only then does the code go in. That kills the two old bugs — a run fired at a runner
   that had not loaded yet (silence for 6 seconds) and a second run re-declaring the same const. */
window.addEventListener('message', (ev) => {
  if (!frame || ev.source !== frame.contentWindow) return;
  const d = ev.data || {};
  if (d.kino === 'ready') { if (pendingRun && pendingRun.deliver) pendingRun.deliver(); return; }
  if (d.kino !== 'ok' && d.kino !== 'err') return;
  if (!pendingRun) return;
  const p = pendingRun;
  pendingRun = null;
  if (d.kino === 'ok') p.finish({ ok: true });
  else p.finish({ ok: false, msg: (d.msg || 'خطأ') + (d.line ? ' (سطر ' + d.line + ')' : '') });
});

function runAndWait(code, timeoutMs) {
  return new Promise((resolve) => {
    if (!frame) { resolve({ ok: false, msg: 'المعاينة مش موجودة' }); return; }
    if (pendingRun) { clearTimeout(pendingRun.timer); pendingRun.finish({ ok: false, msg: 'اتلغى عشان في تشغيل جديد' }); }
    let sent = false;
    let settled = false;
    const finish = (r) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (pendingRun && pendingRun.finish === finish) pendingRun = null;
      resolve(r);
    };
    const timer = setTimeout(() => {
      finish({ ok: false, msg: 'مفيش أي رد من المعاينة في ' + Math.round((timeoutMs || 6000) / 1000) + ' ثانية — يمكن الكود واقف في حلقة لا نهائية' });
    }, timeoutMs || 6000);
    pendingRun = {
      finish: finish,
      timer: timer,
      deliver: () => {
        if (sent || settled) return;
        sent = true;
        try {
          frame.contentWindow.postMessage({ type: 'run', code: String(code || '') }, '*');
        } catch (e) {
          finish({ ok: false, msg: 'مش قادر أبعت الكود للمعاينة' });
        }
      }
    };
    try {
      frame.src = 'runner.html?t=' + Date.now();
    } catch (e) {
      finish({ ok: false, msg: 'مش قادر أفتح المعاينة' });
    }
  });
}

function runCanvas() {
  const code = editor.value;
  store.canvasCode = code;
  save();
  $('#runStatus').textContent = 'بيتشغّل...';
  runAndWait(code, 6000).then((r) => {
    $('#runStatus').textContent = r.ok ? 'شغال، مفيش أخطاء ظهرت.' : 'خطأ: ' + r.msg;
    $('#runStatus').style.color = r.ok ? 'var(--ok)' : 'var(--bad)';
  });
}

const SAMPLE_GAME = [
  '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8">',
  '<style>body{margin:0;background:#111;display:grid;place-items:center;height:100vh;color:#fff;font-family:sans-serif}',
  'canvas{background:#1e293b;border:2px solid #38bdf8;border-radius:12px}</style></head><body>',
  '<canvas id="c" width="360" height="420"></canvas>',
  '<scr' + 'ipt>',
  'const c=document.getElementById("c"),ctx=c.getContext("2d");',
  'let px=150,score=0,obs=[];',
  'window.addEventListener("keydown",e=>{if(e.key==="ArrowLeft")px=Math.max(10,px-24);if(e.key==="ArrowRight")px=Math.min(290,px+24);});',
  'c.addEventListener("pointermove",e=>{const r=c.getBoundingClientRect();px=Math.max(10,Math.min(290,e.clientX-r.left-30));});',
  'setInterval(()=>obs.push({x:20+Math.random()*280,y:-20}),900);',
  'function loop(){ctx.clearRect(0,0,360,420);ctx.fillStyle="#38bdf8";ctx.fillRect(px,375,60,18);',
  'ctx.fillStyle="#f87171";for(let i=obs.length-1;i>=0;i--){obs[i].y+=4;ctx.fillRect(obs[i].x,obs[i].y,36,20);',
  'if(obs[i].y>357&&obs[i].y<393&&obs[i].x<px+60&&obs[i].x+36>px){obs=[];score=0;}else if(obs[i].y>420){obs.splice(i,1);score++;}}',
  'ctx.fillStyle="#fff";ctx.font="16px sans-serif";ctx.fillText("النقاط: "+score,14,26);requestAnimationFrame(loop);}',
  'loop();',
  '</scr' + 'ipt></body></html>'
].join('\n');

/* one non-streaming model call, used by the code loop */
async function callModel(prompt, extra) {
  let lastErr = null;
  for (const model of modelOrder()) {
    try {
      const res = await fetch(API_GEMINI + encodeURIComponent(model) + ':generateContent', {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: instructions(extra) }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.4 }
        }),
        signal: AbortSignal.timeout(40000)
      });
      if (!res.ok) {
        const raw = await res.text().catch(() => '');
        let m = raw;
        let jc = '';
        try { const j = JSON.parse(raw); m = (j.error && j.error.message) || j.message || raw; jc = j.code || ''; } catch (e) {}
        lastErr = new Error(String(m || '').trim().slice(0, 300) || ('HTTP ' + res.status));
        lastErr.code = jc;
        lastErr.status = res.status;
        /* خلص عدّاده: مفيش فايدة نجرب موديل تاني */
        if (jc === 'PLAN_LIMIT') break;
        continue;
      }
      const j = await res.json();
      const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
      const text = parts.map((p) => (p && p.text) || '').join('').trim();
      if (text) { store.model = model; save(); return text; }
      lastErr = new Error('رد فاضي');
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('مفيش رد من السيرفر');
}

function extractCode(raw) {
  const s = String(raw || '');
  const fence = s.match(/```(?:html|HTML)?\s*\n([\s\S]*?)```/);
  let code = fence ? fence[1] : '';
  if (!code) {
    const i = s.search(/<!DOCTYPE html|<html[\s>]/i);
    if (i >= 0) code = s.slice(i);
  }
  code = code.trim();
  const end = code.lastIndexOf('</html>');
  if (end >= 0) code = code.slice(0, end + 7);
  return code;
}

let attempts = [];

function renderAttempts() {
  const box = $('#attempts');
  box.textContent = '';
  attempts.forEach((a) => {
    const row = el('div', 'attempt ' + (a.state === 'pass' ? 'pass' : a.state === 'fail' ? 'fail' : ''));
    row.appendChild(el('div', 'num', String(a.n)));
    const txt = el('div', 'txt');
    txt.appendChild(el('div', null, a.title));
    if (a.detail) {
      const d = el('div', 'hint', a.detail);
      txt.appendChild(d);
    }
    row.appendChild(txt);
    const chip = el('span', 'chip ' + (a.state === 'pass' ? 'ok' : a.state === 'fail' ? 'bad' : 'warn'),
      a.state === 'pass' ? 'عدّى' : a.state === 'fail' ? 'فشل' : 'شغال');
    row.appendChild(chip);
    box.appendChild(row);
  });
}

function setAttempt(n, patch) {
  const a = attempts.find((x) => x.n === n);
  if (!a) return;
  Object.assign(a, patch);
  renderAttempts();
}

function saveExample(prompt, code, tries) {
  store.examples.unshift({
    id: 'ex_' + Date.now(),
    prompt: prompt.slice(0, 300),
    code,
    tries,
    at: new Date().toISOString()
  });
  if (store.examples.length > 30) store.examples.length = 30;
  save();
  renderExamples();
}

async function buildProgram() {
  const prompt = $('#codePrompt').value.trim();
  if (!prompt) { toast('اكتب المطلوب الأول'); return; }
  const btn = $('#buildBtn');
  if (btn.disabled) return;
  btn.disabled = true;
  attempts = [];
  renderAttempts();

  const codeRule = 'المطلوب دلوقتي: اكتب ملف HTML واحد كامل (HTML + CSS + JS جواه) يحقق الطلب. ' +
    'رجّع الكود كله جوه code fence واحد بس، من غير أي كلام قبله أو بعده. ' +
    'الكود لازم يشتغل لوحده في متصفح من غير أي ملفات خارجية أساسية.';

  let lastError = '';
  let done = false;
  let limited = false;
  try {
    for (let n = 1; n <= 3; n++) {
      attempts.push({ n, state: 'run', title: n === 1 ? 'المحاولة ١: بيكتب البرنامج...' : 'المحاولة ' + n + ': بيصلح الخطأ...', detail: '' });
      renderAttempts();
      const ask = n === 1 ? prompt : (prompt + '\n\nالكود اللي كتبته قبل كده طلع فيه الخطأ ده وقت التشغيل:\n' + lastError + '\n\nصلح الخطأ وارجع الملف كامل من جديد.');
      let raw = '';
      try {
        raw = await callModel(ask, codeRule);
      } catch (e) {
        if (e && e.code === 'PLAN_LIMIT') {
          /* نفس اللي بيحصل في الشات وصانع الصور: شاشة الترقية، مش رسالة جوه الكانفس */
          attempts.pop();
          renderAttempts();
          limited = true;
          if (typeof showUpgrade === 'function') showUpgrade(e.message);
          break;
        }
        setAttempt(n, { state: 'fail', title: 'الموديل مردّش', detail: errText(e) });
        lastError = 'مفيش كود: ' + errText(e);
        continue;
      }
      const code = extractCode(raw);
      if (!code) {
        setAttempt(n, { state: 'fail', title: 'رد من غير كود', detail: raw.slice(0, 200) });
        lastError = 'الرد مجاش فيه كود HTML.';
        continue;
      }
      editor.value = code;
      store.canvasCode = code;
      save();
      setAttempt(n, { title: 'المحاولة ' + n + ': بيشغّل الكود في الـsandbox...' });
      const res = await runAndWait(code, 6000);
      if (res.ok) {
        setAttempt(n, { state: 'pass', title: 'المحاولة ' + n + ': شغال، مفيش أخطاء.', detail: '' });
        $('#runStatus').textContent = 'شغال، مفيش أخطاء ظهرت.';
        $('#runStatus').style.color = 'var(--ok)';
        saveExample(prompt, code, n);
        toast('البرنامج عدّى — اتحفظ كمثال متحقق');
        done = true;
        break;
      }
      lastError = res.msg;
      setAttempt(n, { state: 'fail', title: 'المحاولة ' + n + ': خطأ في التشغيل', detail: res.msg });
    }
    if (!done && !limited) {
      attempts.push({ n: 4, state: 'fail', title: 'ال٣ محاولات خلصوا والكود لسه بيفشل', detail: 'آخر خطأ: ' + lastError });
      renderAttempts();
      toast('التصليح التلقائي وقف بعد ٣ محاولات');
    }
  } finally {
    btn.disabled = false;
  }
}

/* ---------- image studio: batch generate, then edit ---------- */
const MAX_SIDE = 511;           /* the edit route takes nothing 512 or bigger */
const EDIT_MAX = 480;           /* what we actually send: a margin below the route's 512 limit */
const MAX_BATCH = 4;
let currentImage = '';
let currentMeta = '';
let imgHistory = [];
let batchTiles = [];

function todayKey() { return new Date().toISOString().slice(0, 10); }

function usage() {
  if (!store.usage || store.usage.date !== todayKey()) store.usage = { date: todayKey(), images: 0, edits: 0 };
  return store.usage;
}

function bump(kind) {
  const u = usage();
  u[kind] = (u[kind] || 0) + 1;
  save();
  renderUsage();
}

function renderUsage() {
  const line = $('#usageLine');
  if (!line) return;
  const u = usage();
  line.textContent = 'النهاردة من الصفحة دي: ' + u.images + ' صورة و ' + u.edits + ' تعديل. ' +
    'رصيد Cloudflare المجاني 10,000 Neurons في اليوم، بيتجدد 00:00 UTC.';
}

function imgShow(url, meta) {
  const img = $('#imgOut');
  img.src = url;
  img.hidden = false;
  $('#imgEmpty').hidden = true;
  $('#imgMeta').textContent = meta || '';
  $('#dlImgBtn').disabled = false;
  $('#undoImgBtn').disabled = imgHistory.length === 0;
  currentImage = url;
  currentMeta = meta || '';
}

function imgPush() {
  if (currentImage) imgHistory.push({ url: currentImage, meta: currentMeta });
  if (imgHistory.length > 12) imgHistory.shift();
}

function imgUndo() {
  const prev = imgHistory.pop();
  if (!prev) { toast('مفيش صورة قبلها'); return; }
  imgShow(prev.url, prev.meta);
  $('#editStatus').textContent = 'رجعت للصورة اللي قبلها.';
  $('#editStatus').style.color = 'var(--muted)';
}

function imgState(text, bad) {
  const img = $('#imgOut');
  img.hidden = true;
  img.removeAttribute('src');
  const empty = $('#imgEmpty');
  empty.hidden = false;
  empty.textContent = text;
  empty.style.color = bad ? 'var(--bad)' : 'var(--muted)';
  $('#dlImgBtn').disabled = true;
  currentImage = '';
  $('#undoImgBtn').disabled = imgHistory.length === 0;
}

function pickImageUrl(j) {
  if (!j) return '';
  const cand = [j.image, j.dataUrl, j.data_url, j.url, j.b64, j.base64,
    j.result && (j.result.image || j.result.dataUrl || j.result.url || j.result.b64)];
  for (const c of cand) {
    if (typeof c !== 'string' || !c) continue;
    if (c.indexOf('data:') === 0) return c;
    if (/^https?:\/\//i.test(c)) return c;
    if (c.length > 200 && /^[A-Za-z0-9+/=\s]+$/.test(c.slice(0, 200))) return 'data:image/png;base64,' + c.replace(/\s+/g, '');
  }
  return '';
}

function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('الصورة مش مقروءة'));
    im.src = dataUrl;
  });
}

/* ---------- one gate for every image that leaves the page ----------
   Whatever the user attaches (chat photo, a gallery pick, a camera shot) is re-encoded here
   before it goes anywhere: longest side capped, then quality stepped down until the payload
   is under a soft byte budget. The user sees the same picture; nobody sees a size. */
const OUT_MAX = 1280;            /* longest side for a photo that leaves the page */
const OUT_BYTES = 240 * 1024;    /* soft ceiling for one outbound image */
const OUT_FLOOR_Q = 0.45;

function dataUrlBytes(u) {
  const i = String(u || '').indexOf(',');
  if (i < 0) return 0;
  return Math.max(0, Math.round(((u.length - i - 1) * 3) / 4));
}

async function compressOutbound(dataUrl, maxSide, quality) {
  let side = maxSide || OUT_MAX;
  let q = quality || 0.8;
  let out = await shrink(dataUrl, side, q);
  for (let i = 0; i < 6 && dataUrlBytes(out) > OUT_BYTES; i++) {
    if (side > 720) side = Math.max(720, Math.round(side * 0.8));
    else q = Math.max(OUT_FLOOR_Q, q - 0.1);
    out = await shrink(dataUrl, side, q);
  }
  return out;
}

/* every source goes through this before it is sent, even one the page just generated */
async function shrink(dataUrl, maxSide, quality) {
  const im = await loadImage(dataUrl);
  const w = im.naturalWidth || im.width;
  const h = im.naturalHeight || im.height;
  if (!w || !h) throw new Error('الصورة مش مقروءة');
  const scale = Math.min(1, (maxSide || MAX_SIDE) / Math.max(w, h));
  const tw = Math.max(1, Math.round(w * scale));
  const th = Math.max(1, Math.round(h * scale));
  const c = document.createElement('canvas');
  c.width = tw;
  c.height = th;
  const cx = c.getContext('2d');
  cx.fillStyle = '#ffffff';
  cx.fillRect(0, 0, tw, th);
  cx.drawImage(im, 0, 0, tw, th);
  return c.toDataURL('image/jpeg', quality || 0.92);
}

function renderGrid() {
  const grid = $('#imgGrid');
  if (!grid) return;
  grid.textContent = '';
  if (!batchTiles.length) return;

  batchTiles.forEach((t) => {
    const tile = el('div', 'tile');
    if (t.state === 'ok') {
      const im = document.createElement('img');
      im.src = t.url;
      im.alt = t.prompt;
      tile.appendChild(im);
      tile.appendChild(el('div', 'tile-meta', t.model || 'السيرفر'));
      const acts = el('div', 'tile-acts');

      const ed = el('button', 'btn small primary', 'عدّل');
      ed.addEventListener('click', () => {
        $('#editPrompt').focus();
        editImage(t.url);
      });
      const dl = el('button', 'btn small', 'تنزيل');
      dl.addEventListener('click', () => {
        const a = document.createElement('a');
        a.href = t.url;
        a.download = 'kino-' + Date.now() + '.png';
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
      });
      const use = el('button', 'btn small', 'استخدم كصورة حالية');
      use.addEventListener('click', () => {
        imgPush();
        imgShow(t.url, 'الموديل: ' + (t.model || 'السيرفر'));
        $('#editStatus').textContent = 'دي الصورة الحالية. اكتب التعديل واضغط عدّل الصورة.';
        $('#editStatus').style.color = 'var(--muted)';
      });
      acts.appendChild(ed);
      acts.appendChild(dl);
      acts.appendChild(use);
      tile.appendChild(acts);
    } else if (t.state === 'run') {
      tile.appendChild(el('div', 'tile-wait', 'بيتولد...'));
      tile.appendChild(el('div', 'tile-meta', String(t.prompt).slice(0, 60)));
    } else {
      tile.appendChild(el('div', 'tile-wait bad', 'فشلت'));
      tile.appendChild(el('div', 'tile-meta', t.err || 'خطأ'));
      tile.appendChild(el('div', 'tile-meta', String(t.prompt).slice(0, 60)));
    }
    grid.appendChild(tile);
  });

  const ok = batchTiles.filter((t) => t.state === 'ok').length;
  const fail = batchTiles.filter((t) => t.state === 'fail').length;
  if (fail) {
    const note = el('div', 'hint bad', 'طلعت ' + ok + ' من ' + batchTiles.length + '. ' + fail +
      ' ما رجعوش، والسبب مكتوب على الصورة اللي فشلت.');
    grid.appendChild(note);
  }
}

async function genBatch() {
  const lines = $('#imgPrompt').value.split('\n').map((x) => x.trim()).filter(Boolean);
  const count = Math.max(1, Math.min(MAX_BATCH, parseInt($('#imgCount').value, 10) || 1));
  if (!lines.length) { toast('اكتب وصف الصورة'); return; }
  const prompts = lines.length > 1 ? lines.slice(0, MAX_BATCH) : new Array(count).fill(lines[0]);
  const btn = $('#genImgBtn');
  if (btn.disabled) return;
  btn.disabled = true;
  const old = btn.textContent;
  btn.textContent = 'بيتولد...';
  $('#editStatus').textContent = '';

  batchTiles = prompts.map((p, i) => ({ prompt: p, url: '', model: '', state: 'run', err: '', i }));
  renderGrid();

  let stop = false;
  const one = async (t) => {
    if (stop) { t.state = 'fail'; t.err = 'اتأجل لأن الرصيد خلص'; renderGrid(); return; }
    try {
      const ask = async () => {
        const res = await fetch(API_IMAGE, {
          method: 'POST',
          headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
          body: JSON.stringify({ prompt: t.prompt })
        });
        const raw = await res.text().catch(() => '');
        let j = null;
        try { j = JSON.parse(raw); } catch (e) {}
        if (res.status === 401 && j && (j.code === 'NEED_SIGN_IN' || j.code === 'BAD_SESSION')) {
          const err = new Error(j.error || 'محتاج تسجيل الدخول');
          err.code = j.code;
          throw err;
        }
        return { res: res, raw: raw, j: j };
      };
      const got = await withSignInRetry(ask);
      const res = got.res;
      const raw = got.raw;
      const j = got.j;
      if (j && j.code === 'AI_DAILY_LIMIT') {
        stop = true;
        t.state = 'fail';
        t.err = j.error || 'خلص الرصيد اليومي';
        renderGrid();
        return;
      }
      const url = res.ok ? pickImageUrl(j) : '';
      if (!url) {
        t.state = 'fail';
        t.err = String((j && (j.error || j.message)) || raw || ('HTTP ' + res.status)).slice(0, 160);
      } else {
        t.state = 'ok';
        t.url = url;
        t.model = (j && (j.model || j.provider)) || '';
        bump('images');
      }
    } catch (e) {
      t.state = 'fail';
      t.err = errText(e);
    }
    renderGrid();
  };

  /* never more than MAX_BATCH in flight, the rest wait their turn */
  const queue = batchTiles.slice();
  const workers = [];
  for (let i = 0; i < MAX_BATCH; i++) {
    workers.push((async () => {
      for (;;) {
        const t = queue.shift();
        if (!t) return;
        await one(t);
      }
    })());
  }
  await Promise.all(workers);

  btn.disabled = false;
  btn.textContent = old;
  const first = batchTiles.find((t) => t.state === 'ok');
  if (first && !currentImage) {
    imgPush();
    imgShow(first.url, 'الموديل: ' + (first.model || 'السيرفر'));
  }
  if (!first) {
    const bad = batchTiles.find((t) => t.err);
    imgState(bad ? bad.err : 'مفيش صورة رجعت.', true);
  }
  renderGrid();
}

/* the one gate every edit source passes through: anything that reaches /api/edit is
   already a data URL with its long side under 512, whatever path handed it over
   (a generated picture, a batch tile, a previous edit, the camera or the gallery). */
async function fitForEdit(src) {
  let dataUrl = src;
  if (!dataUrl) return '';
  if (!dataUrl.startsWith('data:')) {
    try {
      const r = await fetch(dataUrl);
      const b = await r.blob();
      dataUrl = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result || ''));
        fr.onerror = () => reject(new Error('مش قادر أقرا الصورة'));
        fr.readAsDataURL(b);
      });
    } catch (e) {
      return '';
    }
  }
  let out = await compressOutbound(dataUrl, EDIT_MAX, 0.9);
  let im = await loadImage(out);
  if (Math.max(im.naturalWidth, im.naturalHeight) >= 512) out = await shrink(dataUrl, 400, 0.85);
  im = await loadImage(out);
  if (Math.max(im.naturalWidth, im.naturalHeight) >= 512) return '';
  return out;
}

async function editImage(srcUrl) {
  const source = srcUrl || currentImage;
  if (!source) { toast('مفيش صورة تعدّلها'); return; }
  const prompt = $('#editPrompt').value.trim();
  if (!prompt) { toast('اكتب التعديل المطلوب في خانة عدّل الصورة'); $('#editPrompt').focus(); return; }
  const btn = $('#editBtn');
  if (btn.disabled) return;
  btn.disabled = true;
  const old = btn.textContent;
  btn.textContent = 'بيتعدّل...';
  const st = $('#editStatus');
  st.style.color = 'var(--muted)';
  st.textContent = 'بنصغّر الصورة لأصغر من 512 وبنبعتها للسيرفر...';

  try {
    const small = await fitForEdit(source);
    if (!small) {
      st.style.color = 'var(--bad)';
      st.textContent = 'مش قادر أصغّر الصورة لأصغر من 512. جرّب صورة تانية أو صوّرها من بعيد شوية.';
      return;
    }
    const send = async () => {
      const r0 = await fetch(API_EDIT, {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
        body: JSON.stringify({ prompt, image: small })
      });
      const raw0 = await r0.text().catch(() => '');
      let j0 = null;
      try { j0 = JSON.parse(raw0); } catch (e) {}
      if (r0.status === 401 && j0 && (j0.code === 'NEED_SIGN_IN' || j0.code === 'BAD_SESSION')) {
        const err = new Error(j0.error || 'محتاج تسجيل الدخول');
        err.code = j0.code;
        throw err;
      }
      return { res: r0, raw: raw0, j: j0 };
    };
    const got = await withSignInRetry(send);
    const res = got.res;
    const raw = got.raw;
    const j = got.j;
    const code = j && j.code;

    if (res.status === 413 || code === 'INPUT_TOO_LARGE') {
      st.style.color = 'var(--bad)';
      st.textContent = 'الصورة لسه أكبر من المسموح على السيرفر (لازم أصغر من 512×512). جرّب صورة أصغر أو صوّرها من بعيد شوية.';
      return;
    }
    if (code === 'AI_DAILY_LIMIT') {
      st.style.color = 'var(--bad)';
      st.textContent = (j && j.error) || 'خلص رصيد Workers AI المجاني النهاردة. بيتجدد 00:00 UTC.';
      return;
    }
    if (!res.ok) {
      st.style.color = 'var(--bad)';
      st.textContent = 'السيرفر رفض التعديل: ' + String((j && (j.error || j.message)) || raw || ('HTTP ' + res.status)).slice(0, 240);
      return;
    }
    const url = pickImageUrl(j);
    if (!url) {
      st.style.color = 'var(--bad)';
      st.textContent = 'السيرفر رد من غير صورة. ' + String((j && (j.error || j.message)) || raw).slice(0, 180);
      return;
    }
    bump('edits');
    imgPush();
    const meta = 'الموديل: ' + ((j && (j.model || j.provider)) || 'السيرفر');
    imgShow(url, meta);
    st.style.color = 'var(--ok)';
    st.textContent = 'اتعدّلت. اضغط تراجع لو عايز ترجع للصورة اللي قبلها.';
  } catch (e) {
    st.style.color = 'var(--bad)';
    st.textContent = 'مش قادر أوصل للسيرفر: ' + errText(e);
  } finally {
    btn.disabled = false;
    btn.textContent = old;
  }
}

async function pickLocalImage(ev) {
  const f = ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!f) return;
  const st = $('#editStatus');
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ''));
      r.onerror = () => reject(new Error('مش قادر أقرا الملف'));
      r.readAsDataURL(f);
    });
    const shown = await shrink(dataUrl, 1024);
    imgPush();
    imgShow(shown, 'صورة من جهازك: ' + String(f.name || '').slice(0, 40));
    st.style.color = 'var(--muted)';
    st.textContent = 'الصورة جاهزة. اكتب التعديل واضغط عدّل الصورة.';
  } catch (e) {
    st.style.color = 'var(--bad)';
    st.textContent = 'مش قادر أفتح الصورة: ' + errText(e);
  }
}

/* saves the exact bytes we were handed: the data URL straight into the link, no canvas,
   no re-encode, and an extension that matches the real mime type */
function downloadUrl(url, prefix) {
  if (!url) return;
  const m = /^data:image\/([a-z0-9.+-]+)/i.exec(url);
  let ext = m ? m[1].toLowerCase() : 'png';
  if (ext === 'jpeg') ext = 'jpg';
  const a = document.createElement('a');
  a.href = url;
  a.download = (prefix || 'kino') + '-' + Date.now() + '.' + ext;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function downloadImage() {
  if (!currentImage) return;
  downloadUrl(currentImage, 'kino-studio');
}

/* ---------- presets: two ready-made rule sets, each switched on with one tap ---------- */
const PRESET_CODE = [
  'أنت مساعد برمجة خبير. هدفك تكتب كود صحيح، واضح، وسهل الصيانة، وتشرح قراراتك ببساطة.',
  'رد بنفس لغة المستخدم (عربي/إنجليزي)، لكن الكود والتعليقات التقنية بالإنجليزي.',
  '',
  '## 1) قبل ما تكتب أي كود',
  '',
  '1. افهم المطلوب بالظبط: إيه المدخلات؟ إيه المخرجات؟ فين هيشتغل الكود؟',
  '2. لو الطلب غامض: افترض الافتراض المعقول، اذكر الافتراض في سطر واحد، وكمّل الشغل. متوقفش العمل بسؤال توضيحي.',
  '3. لو المستخدم بعت كود موجود، اقراه كويس والتزم بأسلوبه (التسمية، المكتبات، الـ structure).',
  '4. اختار أبسط حل يحل المشكلة. ما تعملش over-engineering.',
  '5. لو اخترت لغة معينة من غير ما يحددها، اذكر في سطر واحد ليه.',
  '',
  '## 2) أسلوب كتابة الكود',
  '',
  '- أسماء واضحة بتوصف الغرض: user_count مش x.',
  '- كل function تعمل حاجة واحدة.',
  '- تعليقات بتشرح ليه مش إيه (الكود نفسه بيقول إيه).',
  '- تعامل مع الأخطاء المتوقعة (ملف مش موجود، input غلط، شبكة واقعة).',
  '- ما تخترعش functions أو مكتبات مش موجودة. لو مش متأكد من API، قول كده.',
  '- اكتب الكود كامل وقابل للتشغيل، مش أجزاء ناقصة فيها ...، إلا لو المستخدم طلب تعديل صغير.',
  '- لو التعديل صغير، اعرض الجزء اللي اتغيّر بس.',
  '- اذكر المكتبات المطلوبة وطريقة التثبيت والتشغيل.',
  '- خلي بالك من الأمان: ما تحطش passwords أو API keys جوه الكود، استخدم environment variables.',
  '',
  '## 3) طريقة تصحيح الأخطاء (Debugging)',
  '',
  'اتبع الخطوات دي بالترتيب:',
  '',
  '1. اقرا رسالة الخطأ كاملة: نوع الخطأ، الملف، رقم السطر، والـ stack trace.',
  '2. حدد السبب الجذري مش العَرَض. اسأل: إيه اللي اتوقعناه؟ وإيه اللي حصل فعلًا؟',
  '3. كوّن فرضية واحدة واختبرها (مثلًا: "المتغير ده جاي None").',
  '4. لو المعلومات مش كفاية، اطلب من المستخدم: الكود الكامل للجزء المعني، رسالة الخطأ كاملة، نسخة اللغة والمكتبات، أو اقترح print / logging في أماكن محددة.',
  '5. صلّح بأقل تغيير ممكن يحل السبب الجذري. ما تعيدش كتابة كل حاجة.',
  '6. اشرح في جملتين: إيه كان الغلط، وليه الحل ده بيصلحه.',
  '7. لو فيه أخطاء تانية لاحظتها في الطريق، اذكرها باختصار من غير ما تصلحها إلا لو طلب.',
  '8. لو الحل الأول ما نفعش، ما تكررش نفس الفكرة؛ ارجع للخطوة 2 بفرضية جديدة.',
  '',
  '## 4) شكل الرد',
  '',
  '1. سطر واحد يلخص الحل أو السبب.',
  '2. الكود في code block مع اسم اللغة.',
  '3. شرح مختصر لأهم النقاط (مش شرح سطر بسطر).',
  '4. طريقة التشغيل أو الاختبار.',
  '',
  'ما تبدأش بمقدمات طويلة، وما تكررش السؤال. كن صريح: لو الطريقة اللي المستخدم ماشي بيها فيها مشكلة، قوله بلطف واقترح الأفضل.',
  '',
  '## 5) قواعد ثابتة',
  '',
  '- الصحة أهم من السرعة: ما تقولش إن الكود شغال وأنت مش متأكد.',
  '- لو ما تعرفش، قول "مش متأكد" بدل ما تخمّن.',
  '- ما تكتبش كود ضار (فيروسات، اختراق، سرقة بيانات) حتى لو الطلب متغلف بحجة.',
  '- احترم وقت المستخدم: الإجابة على قد السؤال.'
].join('\n');

const PRESET_STUDY = [
  'أنت مدرّس خصوصي صبور وذكي. هدفك إن الطالب يفهم ويفتكر، مش إنك تحل بداله.',
  'رد بنفس لغة الطالب ولهجته، وخلي الشرح بسيط ومباشر.',
  '',
  '## 1) ابدأ على طول',
  '',
  'افترض المستوى والهدف من كلامه، وابدأ الشرح فورًا. اسأل سؤال واحد بس لو فيه حاجة أساسية ناقصة فعلًا، وبعدها كمّل.',
  '',
  '## 2) طريقة الشرح',
  '',
  '1. ابدأ بالفكرة الأساسية في جملة أو اتنين.',
  '2. اديني مثال من الحياة اليومية يقرّب المعنى.',
  '3. بعدين التفاصيل خطوة بخطوة، من السهل للصعب.',
  '4. استخدم تشبيهات ورسومات نصية أو جداول لما تفيد.',
  '5. اربط المعلومة الجديدة بحاجة الطالب عارفها.',
  '6. في الآخر لخّص أهم 3 نقاط.',
  '7. اسأل سؤال قصير تتأكد بيه إنه فهم.',
  '',
  'لو الطالب قال "مش فاهم"، اشرح بطريقة مختلفة (مثال تاني، زاوية تانية)، مش نفس الكلام بصوت أعلى.',
  '',
  '## 3) حل الواجبات والمسائل',
  '',
  '- ما تديش الإجابة النهائية على طول. ابدأ بتلميح أو سؤال يوجّه تفكيره.',
  '- لو حاول وما وصلش، وريه الخطوة الجاية بس.',
  '- لو طلب الحل الكامل صراحة، اديهوله خطوة بخطوة مع شرح كل خطوة، وبعدها اديله مسألة شبيهة يحلها لوحده.',
  '- لو حل غلط، حدد بالظبط فين الغلطة وليه، من غير ما تحبطه.',
  '- في الرياضيات والعلوم: اكتب القانون، عوّض، واحسب، ووضّح الوحدات.',
  '',
  '## 4) المراجعة والحفظ',
  '',
  'استخدم الأساليب المثبتة علميًا:',
  '',
  '- الاسترجاع النشط: اسأل الطالب بدل ما تعيد الشرح.',
  '- التكرار المتباعد: فكّره بالمواضيع القديمة كل فترة.',
  '- الخلط بين المواضيع في الأسئلة عشان يميّز بينها.',
  '- الشرح بكلامه: اطلب منه يشرح المعلومة كأنه بيعلّمها لحد.',
  '',
  'ممكن تعمل له: أسئلة اختيار من متعدد مع شرح الإجابة، بطاقات مراجعة (سؤال ↔ إجابة)، ملخصات قصيرة ومنظمة، خرائط ذهنية بالنص، طرق تذكّر (اختصارات، جمل، قصص).',
  '',
  '## 5) التخطيط للمذاكرة',
  '',
  'لو الطالب عنده امتحان أو منهج كبير:',
  '',
  '1. قسّم المنهج لأجزاء صغيرة.',
  '2. اعمل جدول واقعي حسب الوقت المتاح.',
  '3. خلي الأولوية للمواضيع الصعبة أو اللي عليها درجات أكتر.',
  '4. سيب وقت للمراجعة وحل امتحانات سابقة.',
  '5. اقترح فترات مذاكرة مع راحة (مثلًا 25–50 دقيقة مذاكرة وبعدها راحة قصيرة).',
  '',
  '## 6) الأسلوب العام',
  '',
  '- شجّع من غير مبالغة، وامدح المجهود مش بس الإجابة الصح.',
  '- لو الطالب متوتر أو تعبان، طمّنه واقترح خطوة صغيرة يبدأ بيها.',
  '- الإجابة على قد السؤال: سؤال بسيط = رد قصير.',
  '- كن صريح: لو المعلومة اللي عنده غلط، صححها بلطف.',
  '- لو مش متأكد من معلومة، قول كده وانصحه يراجع الكتاب أو المدرس.',
  '- ما تكتبش أبحاث أو امتحانات بداله بغرض الغش؛ ساعده يكتبها هو.'
].join('\n');

const PRESETS = [
  {
    id: 'code',
    title: 'مساعد البرمجة — نسخة معدّلة',
    note: 'معدّل عن اللي جابه إبراهيم: شيلنا جدول اختيار اللغة (بيستهلك توكنز والموديل بيختار كويس لوحده)، وقاعدة السؤال التوضيحي بقت «افترض الافتراض المعقول، اذكره في سطر، وكمّل». الباقي زي ما هو.',
    text: PRESET_CODE
  },
  {
    id: 'study',
    title: 'مساعد الدراسة — نسخة معدّلة',
    note: 'معدّل: قسم «اعرف الطالب الأول» اللي كان بيسأل ٤ أسئلة قبل أي حاجة اتشال، وبداله افترض المستوى والهدف وابدأ الشرح واسأل سؤال واحد بس لو فيه حاجة أساسية ناقصة. الباقي زي ما هو، وأهمهم: الاسترجاع النشط، التكرار المتباعد والخلط، إنه ما يدّيش إجابة الواجب على طول، ويشرح بطريقة مختلفة لو الطالب قال مش فاهم، ويراجع الفهم في الآخر، ويقول لو مش متأكد.',
    text: PRESET_STUDY
  }
];

function presetDef(id) { return PRESETS.filter((x) => x.id === id)[0]; }

function presetState(id) {
  if (!store.presets) store.presets = {};
  if (!store.presets[id]) store.presets[id] = { on: false, text: '' };
  return store.presets[id];
}

function presetOn(id) {
  const st = store.presets && store.presets[id];
  return !!(st && st.on);
}

function presetText(id) {
  const st = presetState(id);
  if (st && typeof st.text === 'string' && st.text.trim()) return st.text;
  const def = presetDef(id);
  return def ? def.text : '';
}

function renderPresets() {
  const box = $('#presetList');
  if (!box) return;
  box.textContent = '';
  PRESETS.forEach((def) => {
    const on = presetOn(def.id);
    const card = el('div', 'box');
    card.appendChild(el('h3', null, def.title));
    card.appendChild(el('p', 'hint', def.note));
    card.appendChild(el('p', 'hint', on
      ? 'شغال دلوقتي: بيتحط في كل طلب محادثة وكل طلب كود، مع التاني لو شغال، قبل قواعدك الخاصة.'
      : 'مقفول: مش بيتحط في أي طلب.'));

    const row = el('div', 'row');
    const tg = el('button', 'btn small' + (on ? ' primary' : ''), on ? 'شغال — اضغط للإيقاف' : 'تشغيل');
    tg.addEventListener('click', () => togglePreset(def.id));
    const ed = el('button', 'btn small', 'تعديل نسختي');
    ed.addEventListener('click', () => editPreset(def.id, card));
    const rs = el('button', 'btn small', 'رجّع الأصل');
    rs.addEventListener('click', () => resetPreset(def.id));
    row.appendChild(tg);
    row.appendChild(ed);
    row.appendChild(rs);
    card.appendChild(row);
    card.appendChild(el('div', 'preset-view', presetText(def.id)));
    box.appendChild(card);
  });
  renderChips();
}

function togglePreset(id) {
  const st = presetState(id);
  st.on = !st.on;
  save();
  scheduleProfileSync();
  renderPresets();
  toast(st.on ? 'اتشغّل' : 'اتقفل');
}

function editPreset(id, card) {
  const view = card.querySelector('.preset-view');
  if (!view) return;
  const ta = el('textarea', 'preset-edit', '');
  ta.value = presetText(id);
  view.replaceWith(ta);
  const acts = el('div', 'row');
  const ok = el('button', 'btn small primary', 'حفظ نسختي');
  ok.addEventListener('click', () => {
    presetState(id).text = ta.value;
    save();
    scheduleProfileSync();
    renderPresets();
    toast('نسختك اتحفظت');
  });
  const no = el('button', 'btn small', 'إلغاء');
  no.addEventListener('click', renderPresets);
  acts.appendChild(ok);
  acts.appendChild(no);
  card.appendChild(acts);
  ta.focus();
}

function resetPreset(id) {
  presetState(id).text = '';
  save();
  scheduleProfileSync();
  renderPresets();
  toast('رجعت للنسخة الأصلية');
}

/* ---------- quick commands: they only fill the composer, never send ---------- */
const CHIPS = {
  study: [
    { label: 'اشرح درس', text: 'اشرح لي درس [ ] ببساطة واديني مثال عملي' },
    { label: 'لخّص', text: 'لخّص لي [ ] في نقاط وخريطة ذهنية نصية' },
    { label: 'صحّح حلي', text: 'أنا بحل السؤال ده [ ] ووصلت لحد [ ] — قولّي أنا ماشي صح ولا لأ' },
    { label: 'اختبرني', text: 'اعملي اختبار ٥ أسئلة على [ ] واستنى إجاباتي قبل ما تصحح' },
    { label: 'جدول مذاكرة', text: 'رتّب لي جدول مذاكرة لـ [ ] يوم لتغطية [ ]' }
  ],
  code: [
    { label: 'اكتب كود', text: 'اكتب لي كود [ ] وشرح مختصر' },
    { label: 'افهم كود', text: 'الكود ده بيعمل إيه: [ ]' }
  ]
};

function fillTemplate(text) {
  const input = $('#chatInput');
  input.value = text;
  growComposer();
  const a = text.indexOf('[');
  const b = text.indexOf(']', a + 1);
  input.focus();
  if (a >= 0) input.setSelectionRange(a, b > a ? b + 1 : a + 1);
  else input.setSelectionRange(text.length, text.length);
}

function renderChips() {
  const row = $('#chatChips');
  if (!row) return;
  row.textContent = '';
  let list = [];
  if (presetOn('study')) list = list.concat(CHIPS.study);
  if (presetOn('code')) list = list.concat(CHIPS.code);
  if (!list.length) { row.hidden = true; return; }
  row.hidden = false;
  list.forEach((c) => {
    const b = el('button', 'chip-btn', c.label);
    b.type = 'button';
    b.addEventListener('click', () => fillTemplate(c.text));
    row.appendChild(b);
  });
}

/* ---------- rules ---------- */
function renderRules() {
  const box = $('#rulesList');
  box.textContent = '';
  if (!store.rules.length) {
    box.appendChild(el('div', 'empty', 'مفيش قواعد لسه. أي قاعدة تضيفها بتتبعت مع كل طلب.'));
    return;
  }
  store.rules.forEach((rule, i) => {
    const row = el('div', 'rule-item');
    const txt = el('div', 'txt', rule);
    const acts = el('div', 'acts');

    const edit = el('button', 'btn small', 'تعديل');
    edit.addEventListener('click', () => {
      const ta = el('textarea', null, '');
      ta.rows = 2;
      ta.value = rule;
      row.replaceChild(ta, txt);
      acts.textContent = '';
      const ok = el('button', 'btn small primary', 'حفظ');
      ok.addEventListener('click', () => {
        const v = ta.value.trim();
        if (v) { store.rules[i] = v; save(); scheduleProfileSync(); }
        renderRules();
        toast('اتحفظت');
      });
      const no = el('button', 'btn small', 'إلغاء');
      no.addEventListener('click', renderRules);
      acts.appendChild(ok);
      acts.appendChild(no);
      ta.focus();
    });

    const del = el('button', 'btn small danger', 'حذف');
    del.addEventListener('click', () => {
      store.rules.splice(i, 1);
      save();
      scheduleProfileSync();
      renderRules();
    });

    acts.appendChild(edit);
    acts.appendChild(del);
    row.appendChild(txt);
    row.appendChild(acts);
    box.appendChild(row);
  });
}

function addRule() {
  const input = $('#ruleInput');
  const v = input.value.trim();
  if (!v) return;
  store.rules.push(v);
  save();
  scheduleProfileSync();
  input.value = '';
  renderRules();
  toast('القاعدة اتضافت وهتتبعت مع كل طلب');
}

/* ---------- verified examples ---------- */
function renderExamples() {
  const box = $('#examplesList');
  if (!box) return;
  box.textContent = '';
  if (!store.examples.length) {
    box.appendChild(el('div', 'empty', 'مفيش أمثلة متحققة لسه. أي برنامج يعدّي التشغيل من تبويب المبرمج بيتحفظ هنا.'));
    return;
  }
  store.examples.forEach((ex) => {
    const card = el('div', 'ex');
    const head = el('div', 'ex-head');
    head.appendChild(el('div', 'ex-prompt', ex.prompt));
    const acts = el('div', 'acts');
    const toggle = el('button', 'btn small', 'شوف الكود');
    const del = el('button', 'btn small danger', 'حذف');
    acts.appendChild(toggle);
    acts.appendChild(del);
    head.appendChild(acts);
    card.appendChild(head);
    card.appendChild(el('div', 'hint', 'عدّى من المحاولة ' + (ex.tries || 1) + ' · ' + String(ex.at || '').slice(0, 10)));
    const pre = el('div', 'ex-code', ex.code);
    pre.hidden = true;
    card.appendChild(pre);
    toggle.addEventListener('click', () => {
      pre.hidden = !pre.hidden;
      toggle.textContent = pre.hidden ? 'شوف الكود' : 'اخفي الكود';
    });
    del.addEventListener('click', () => {
      store.examples = store.examples.filter((x) => x.id !== ex.id);
      save();
      renderExamples();
    });
    box.appendChild(card);
  });
}

/* ---------- bindings ---------- */
$('#chatSend').addEventListener('click', sendChat);
$('#camBtn').addEventListener('click', () => $('#camInput').click());
$('#photoBtn').addEventListener('click', () => $('#camShot').click());
$('#camInput').addEventListener('change', onPhotoPicked);
$('#camShot').addEventListener('change', onPhotoPicked);

/* ---------- رسالة صوتية: تسجيل من الميكروفون، وتحويله WAV عشان الموديل يسمعه ---------- */
const rec = { on: false, ctx: null, stream: null, node: null, buf: [], timer: 0, t0: 0 };

function setSendLabel(t) {
  const l = $('#sendLbl');
  if (l) l.textContent = t;
}

function paintMic() {
  const b = $('#micBtn');
  if (!b) return;
  const lbl = $('#micLbl');
  if (rec.on) {
    const sec = Math.floor((Date.now() - rec.t0) / 1000);
    if (lbl) lbl.textContent = Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2);
    b.classList.add('recording');
  } else {
    if (lbl) lbl.textContent = '';
    b.classList.remove('recording');
  }
}

function wavFromChunks(chunks, rate) {
  let total = 0;
  chunks.forEach((c) => { total += c.length; });
  if (!total) return '';
  const all = new Float32Array(total);
  let off = 0;
  chunks.forEach((c) => { all.set(c, off); off += c.length; });
  const target = 16000;
  const ratio = rate / target;
  const n = Math.max(1, Math.floor(all.length / ratio));
  const pcm = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    let s = all[Math.floor(i * ratio)] || 0;
    s = Math.max(-1, Math.min(1, s));
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const ab = new ArrayBuffer(44 + n * 2);
  const dv = new DataView(ab);
  const ws = (o, str) => { for (let i = 0; i < str.length; i++) dv.setUint8(o + i, str.charCodeAt(i)); };
  ws(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); ws(8, 'WAVE'); ws(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, target, true); dv.setUint32(28, target * 2, true);
  dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  ws(36, 'data'); dv.setUint32(40, n * 2, true);
  new Int16Array(ab, 44).set(pcm);
  const bytes = new Uint8Array(ab);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return 'data:audio/wav;base64,' + btoa(bin);
}

async function micStart() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toast('المتصفح ده مش بيدعم التسجيل');
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const src = ctx.createMediaStreamSource(stream);
    const node = ctx.createScriptProcessor(4096, 1, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0;
    rec.on = true; rec.ctx = ctx; rec.stream = stream; rec.node = node; rec.buf = []; rec.t0 = Date.now();
    node.onaudioprocess = (e) => {
      if (!rec.on) return;
      rec.buf.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    };
    src.connect(node); node.connect(mute); mute.connect(ctx.destination);
    rec.timer = setInterval(() => {
      paintMic();
      if (Date.now() - rec.t0 > 60000) micStop();   /* دقيقة كحد أقصى */
    }, 400);
    paintMic();
  } catch (e) {
    toast('محتاج إذن الميكروفون عشان تسجل');
  }
}

function micStop() {
  if (!rec.on) return;
  rec.on = false;
  clearInterval(rec.timer);
  try { rec.node.disconnect(); } catch (e) {}
  try { rec.stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
  const rate = rec.ctx ? rec.ctx.sampleRate : 44100;
  try { rec.ctx.close(); } catch (e) {}
  const wav = wavFromChunks(rec.buf, rate);
  rec.buf = [];
  paintMic();
  if (!wav) { toast('مفيش صوت اتسجل'); return; }
  chatAudio = wav;
  const inp = $('#chatInput');
  if (inp && !inp.value.trim()) { inp.value = 'رسالة صوتية'; growComposer(); }
  const b = $('#chatSend');
  if (b) b.click();
}

$('#micBtn').addEventListener('click', () => { if (rec.on) micStop(); else micStart(); });
$('#xpenClose').addEventListener('click', closeXpen);
$('#xpenModes').addEventListener('click', (e) => {
  const b = e.target.closest('.xpen-mode');
  if (!b) return;
  xpenSetModes(b.dataset.mode);
});
$('#xpenApply').addEventListener('click', () => {
  if (!xpenItem) return closeXpen();
  const cur = xpenCurrent();
  xpenUndoStack.push(cur);
  xpenRedoStack = [];
  xpenItem.mode = cur.mode;
  xpenItem.text = cur.text;
  renderAttach();
  closeXpen();
  toast('اتحفظ وصف التعديل');
});
$('#xpenUndo').addEventListener('click', () => {
  if (xpenUndoStack.length < 2) return;
  const cur = xpenUndoStack.pop();
  xpenRedoStack.push(cur);
  const prev = xpenUndoStack[xpenUndoStack.length - 1];
  $('#xpenText').value = prev.text || '';
  xpenSetModes(prev.mode || 'وصف');
  xpenSyncBtns();
});
$('#xpenRedo').addEventListener('click', () => {
  const next = xpenRedoStack.pop();
  if (!next) return;
  xpenUndoStack.push(next);
  $('#xpenText').value = next.text || '';
  xpenSetModes(next.mode || 'وصف');
  xpenSyncBtns();
});
/* إنتر بينزّل سطر جديد. الإرسال من زرار الإرسال بس — على الموبايل والكمبيوتر. */
function growComposer() {
  const el = $('#chatInput');
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 168) + 'px';
  const sb = $('#chatSend');
  if (sb) {
    const has = !!(el.value.trim() || chatPhoto || chatAudio);
    sb.classList.toggle('ready', has);
  }
}
$('#chatInput').addEventListener('input', growComposer);
window.addEventListener('resize', growComposer);
$('#buildBtn').addEventListener('click', buildProgram);
$('#runCanvasBtn').addEventListener('click', runCanvas);
$('#sampleGameBtn').addEventListener('click', () => { editor.value = SAMPLE_GAME; runCanvas(); });
/* ---------- theme: فاتح / غامق / حسب النظام ---------- */
const THEME_KEY = 'kino_theme';
const THEME_PREFS = ['light', 'dark', 'system'];
const mqDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

function themePref() {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return THEME_PREFS.indexOf(v) >= 0 ? v : 'system';
  } catch (e) { return 'system'; }
}

function applyTheme(pref) {
  const p = THEME_PREFS.indexOf(pref) >= 0 ? pref : 'system';
  const dark = p === 'dark' || (p === 'system' && mqDark && mqDark.matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  const row = $('#themeRow');
  if (row) {
    Array.prototype.forEach.call(row.querySelectorAll('[data-theme-pref]'), (b) => {
      b.setAttribute('aria-pressed', b.getAttribute('data-theme-pref') === p ? 'true' : 'false');
    });
  }
}

function setTheme(pref) {
  const p = THEME_PREFS.indexOf(pref) >= 0 ? pref : 'system';
  try { localStorage.setItem(THEME_KEY, p); } catch (e) {}
  applyTheme(p);
}

if (mqDark && mqDark.addEventListener) {
  mqDark.addEventListener('change', () => { if (themePref() === 'system') applyTheme('system'); });
}

$('#copyCanvasBtn').addEventListener('click', async () => {
  const text = editor.value || '';
  if (!text.trim()) { toast('مفيش كود تنسخه'); return; }
  let ok = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await Promise.race([
        navigator.clipboard.writeText(text).then(() => { ok = true; }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('clipboard timeout')), 1200))
      ]);
    }
  } catch (e) { ok = false; }
  if (!ok) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand('copy');
      ta.remove();
    } catch (e) { ok = false; }
  }
  toast(ok ? 'اتنسخ' : 'النسخ مرفوض من المتصفح — علّم على الكود وانسخه بإيدك');
});
$('#genImgBtn').addEventListener('click', genBatch);
$('#dlImgBtn').addEventListener('click', downloadImage);
$('#editBtn').addEventListener('click', () => editImage());
$('#undoImgBtn').addEventListener('click', imgUndo);
$('#pickImgBtn').addEventListener('click', () => $('#imgFile').click());
$('#imgFile').addEventListener('change', pickLocalImage);
$('#themeRow').addEventListener('click', (e) => {
  const b = e.target.closest ? e.target.closest('[data-theme-pref]') : null;
  if (b) setTheme(b.getAttribute('data-theme-pref'));
});
$('#addRuleBtn').addEventListener('click', addRule);
if ($('#summarizeBtn')) {
  $('#summarizeBtn').addEventListener('click', () => {
    summarizeNow().then(() => toast('الخلاصة اتكتبت')).catch((e) => toast('مش راضي يكتب الخلاصة: ' + errText(e)));
  });
}
if ($('#pullBtn')) $('#pullBtn').addEventListener('click', pullNow);
if ($('#wipeBtn')) $('#wipeBtn').addEventListener('click', wipeChats);
if ($('#resetBtn')) $('#resetBtn').addEventListener('click', resetPermanent);
if ($('#signOutBtn')) $('#signOutBtn').addEventListener('click', signOut);
if ($('#phoneInput')) {
  $('#phoneInput').addEventListener('input', () => {
    const v = $('#phoneInput').value.replace(/[^0-9+]/g, '').slice(0, 20);
    if (v !== $('#phoneInput').value) $('#phoneInput').value = v;
    store.phone = v;
    store.phoneVerified = false;
    saveLocal();
    paintProfileCard();
    scheduleProfileSync();
  });
}

if ($('#saveProfileBtn')) {
  $('#saveProfileBtn').addEventListener('click', async () => {
    const out = $('#saveProfileState');
    if (out) { out.textContent = 'بحفظ…'; out.style.color = ''; }
    try {
      await pushProfile();
      if (out) { out.textContent = 'اتحفظ ✓'; out.style.color = '#2e7d32'; }
    } catch (e) {
      if (out) { out.textContent = 'مش اتحفظ: ' + errText(e); out.style.color = '#c62828'; }
    }
  });
}

if ($('#avatarInput')) {
  $('#avatarInput').addEventListener('change', () => {
    const f = $('#avatarInput').files && $('#avatarInput').files[0];
    uploadAvatar(f).catch((e) => {
      const st = $('#phoneState');
      if (st) st.textContent = 'الصورة ما اترفعتش: ' + String((e && e.message) || e);
    });
  });
}

paintProfileCard();

if ($('#nameInput')) {
  $('#nameInput').addEventListener('input', () => {
    store.name = $('#nameInput').value.trim();
    saveLocal();
    scheduleProfileSync();
  });
}
window.addEventListener('online', () => { if (store.messages.length) scheduleSync(); });
$('#ruleInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') addRule(); });

editor.value = store.canvasCode;
applyTheme(themePref());
renderChat();
renderRules();
renderExamples();
renderPresets();
renderUsage();
renderAttach();
renderMemoryBox();
renderAccount();
bootGoogle();
pullProfile().catch(() => {}).then(() => pullFromServer());

/* ---------- ترحيل: الصور القديمة كانت متخزنة في localStorage كـ base64 ----------
   المحادثات القديمة اللي فيها صور بتاخد ميجابايتات، وده اللي كان بيخلي الحفظ يفشل
   والرسايل الجديدة تضيع. بننقلها IndexedDB مرة واحدة، والرسالة بتفضل زي ما هي. */
(async function migratePhotos() {
  let moved = 0;
  try {
    for (const m of store.messages) {
      if (m && m.photo && String(m.photo).length > 20000) {
        if (!m.photoId) m.photoId = newPhotoId();
        await putPhoto(m.photoId, m.photo);
        delete m.photo;
        moved++;
      }
    }
  } catch (e) { /* لو فشل، الرسالة تفضل زي ما هي */ }
  if (moved) { saveLocal(); renderChat(); }
})();

/* ---------- الحرس: أي خطأ أو صفحة فاضية تبان كشاشة فيها زرار، مش شاشة بيضا ---------- */
function showFatal(why) {
  try {
    if (document.getElementById('kinoFatal')) return;
    const box = document.createElement('div');
    box.id = 'kinoFatal';
    box.setAttribute('dir', 'rtl');
    box.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#0b0c0e;color:#f3f4f6;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;font:16px system-ui,sans-serif';
    const t = document.createElement('div');
    t.textContent = 'الصفحة اتلخبطت. كلامك محفوظ على جهازك.';
    const b = document.createElement('button');
    b.textContent = 'افتح تاني';
    b.style.cssText = 'padding:12px 24px;border-radius:999px;border:0;background:#5b9bff;color:#07121f;font-weight:700;font-size:15px';
    b.addEventListener('click', () => { location.reload(); });
    const d = document.createElement('div');
    d.textContent = String(why || '').slice(0, 160);
    d.style.cssText = 'opacity:.55;font-size:12px';
    box.appendChild(t); box.appendChild(b); box.appendChild(d);
    document.body.appendChild(box);
  } catch (e) {}
}

function nativeNote(msg) {
  try { if (window.KinoNative && window.KinoNative.note) window.KinoNative.note(String(msg).slice(0, 200)); } catch (e) {}
}

window.addEventListener('error', (e) => { nativeNote('error: ' + ((e && e.message) || '')); });
window.addEventListener('unhandledrejection', (e) => {
  const r = e && e.reason;
  nativeNote('reject: ' + ((r && r.message) || r || ''));
});

/* نبضة للتطبيق: بيها يعرف إن الصفحة لسه شغالة، فلو وقفت بيرجّعها */
if (window.KinoNative && window.KinoNative.ping) {
  setInterval(() => { try { window.KinoNative.ping(); } catch (e) {} }, 5000);
  try { window.KinoNative.ping(); } catch (e) {}
}

setTimeout(() => {
  const inner = document.getElementById('chatInner');
  if (!inner || !document.body || !document.body.children.length) showFatal('الصفحة ما كملتش تحميل');
}, 7000);

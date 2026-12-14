const PART = 8 * 1024 * 1024; // 8 MB للجزء: بيخلي تاب الموبايل عايش والبار بيتحرك
const API = 'https://file-transfer.maytark.workers.dev';
const REPO = 'maytark9-web/file-transfer';
const $ = id => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const fmt = n => n >= 1073741824 ? (n / 1073741824).toFixed(2) + ' GB' : (n / 1048576).toFixed(1) + ' MB';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const safe = n => n.replace(/[^\w.\-]+/g, '_').replace(/^\.+/, '') || 'file';
const log = m => { const l = $('log'); l.textContent += m + '\n'; };

// التوكن مابقاش في الصفحة. الرفع بيعدي على سيرفر الموقع وهو اللي بيكلم GitHub.
try { localStorage.removeItem('ft_token'); localStorage.removeItem('ft_repo'); } catch (e) {}

// ---- كود الرفع: بيتطلب مرة واحدة بس وبيتحفظ في المتصفح ----
const CODE_KEY = 'ft_code';
const getCode = () => { try { return (localStorage.getItem(CODE_KEY) || '').trim(); } catch (e) { return ''; } };
const setCode = v => { try { localStorage.setItem(CODE_KEY, String(v || '').trim()); } catch (e) {} };
const dropCode = () => { try { localStorage.removeItem(CODE_KEY); } catch (e) {} };
const codeErr = c => c === 'CODE_REQUIRED' || c === 'CODE_BAD' || c === 'CODE_BLOCKED';
const NEEDS_CODE = p => /^\/api\/(blob|check|finish|file|verify)/.test(p);

function showCodeCard(msg) {
 const c = $('codecard'); if (!c) return;
 c.hidden = false;
 if (msg) $('codestatus').textContent = msg;
 try { if (!$('code').value) $('code').focus(); } catch (e) {}
}

function paintCode() {
 const line = $('codeline'); if (!line) return;
 line.textContent = '';
 if (getCode()) {
 line.append('كود الرفع محفوظ على الجهاز ده ✓ ');
 const a = document.createElement('a'); a.href = '#'; a.textContent = 'تغيير'; a.style.color = '#2b6';
 a.onclick = ev => { ev.preventDefault(); $('code').value = ''; showCodeCard('اكتب الكود الجديد.'); };
 line.append(a);
 } else {
 line.textContent = 'لسه مفيش كود رفع محفوظ على الجهاز ده — اكتبه الأول عشان تقدر ترفع.';
 }
}

async function saveCode() {
 const v = ($('code').value || '').trim();
 const st = $('codestatus');
 if (!v) { st.textContent = 'اكتب الكود الأول.'; return; }
 $('codesave').disabled = true; st.textContent = 'بتأكد من الكود...';
 try {
 const r = await fetch(API + '/api/verify', { method: 'POST', headers: { 'X-Upload-Code': v } });
 let j = null; try { j = await r.json(); } catch (e) {}
 if (r.ok && j && j.ok) {
 setCode(v); $('code').value = ''; $('codecard').hidden = true;
 st.textContent = ''; paintCode();
 } else if (j && codeErr(j.code)) {
 st.textContent = 'الكود غلط. اتأكد منه وجرب تاني.';
 } else {
 st.textContent = 'مقدرتش أتأكد من الكود: ' + why(r.status, j);
 }
 } catch (e) {
 st.textContent = 'مقدرتش أوصل لسيرفر الرفع. اتأكد من النت وجرب تاني.';
 } finally {
 $('codesave').disabled = false;
 }
}

function why(status, j) {
 const d = j && j.detail ? ' — ' + String(j.detail).replace(/\s+/g, ' ').slice(0, 160) : '';
 if (j && j.error) return j.error + d;
 return (status ? 'السيرفر رجّع ' + status : 'مفيش رد من السيرفر') + d;
}

function apiErr(msg, code, status) { const e = new Error(msg); e.code = code; e.status = status || 0; return e; }

async function api(path, opts) {
 opts = opts || {};
 if (NEEDS_CODE(path)) {
 const c = getCode();
 if (c) opts.headers = Object.assign({}, opts.headers || {}, { 'X-Upload-Code': c });
 }
 let r;
 try { r = await fetch(API + path, opts); }
 catch (e) {
 throw apiErr(navigator.onLine === false ? 'النت واقف على الجهاز' : 'مقدرتش أوصل لسيرفر الرفع (file-transfer.maytark.workers.dev)', 'OFFLINE', 0);
 }
 let j = null;
 try { j = await r.json(); } catch (e) {}
 if (!r.ok || (j && j.ok === false)) {
 const code = (j && j.code) || ('HTTP_' + r.status);
 if (codeErr(code)) { dropCode(); paintCode(); showCodeCard(code === 'CODE_BLOCKED' ? 'كود الرفع غلط كتير. استنى شوية وجرب تاني.' : 'كود الرفع غلط أو ناقص. اكتبه تاني.'); }
 throw apiErr(why(r.status, j), code, r.status);
 }
 return j || {};
}

// إعادة المحاولة بس للأخطاء اللي ممكن تنجح تاني
function retriable(e) {
 if (!e) return true;
 if (e.code === 'CODE_REQUIRED' || e.code === 'CODE_BAD' || e.code === 'CODE_BLOCKED') return false;
 return e.code === 'OFFLINE' || e.code === 'NETWORK' || e.code === 'STALL' || e.code === 'GH_RATE' || e.code === 'GH_5XX' || e.code === 'TOO_BUSY' || e.status === 0 || e.status === 408 || e.status === 429 || e.status >= 500;
}

// SHA-256 تدريجي على الملف
function Sha256() {
 const K = new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
 const h = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
 const w = new Uint32Array(64), buf = new Uint8Array(64); let bl = 0, total = 0;
 function block(b, o) {
 for (let i = 0; i < 16; i++) w[i] = (b[o+i*4]<<24)|(b[o+i*4+1]<<16)|(b[o+i*4+2]<<8)|b[o+i*4+3];
 for (let i = 16; i < 64; i++) {
 const a = w[i-15], c = w[i-2];
 const s0 = ((a>>>7)|(a<<25))^((a>>>18)|(a<<14))^(a>>>3), s1 = ((c>>>17)|(c<<15))^((c>>>19)|(c<<13))^(c>>>10);
 w[i] = (w[i-16]+s0+w[i-7]+s1)|0;
 }
 let a=h[0],b2=h[1],c=h[2],d=h[3],e=h[4],f=h[5],g=h[6],hh=h[7];
 for (let i = 0; i < 64; i++) {
 const S1=((e>>>6)|(e<<26))^((e>>>11)|(e<<21))^((e>>>25)|(e<<7)), ch=(e&f)^(~e&g);
 const t1=(hh+S1+ch+K[i]+w[i])|0;
 const S0=((a>>>2)|(a<<30))^((a>>>13)|(a<<19))^((a>>>22)|(a<<10)), mj=(a&b2)^(a&c)^(b2&c);
 const t2=(S0+mj)|0;
 hh=g;g=f;f=e;e=(d+t1)|0;d=c;c=b2;b2=a;a=(t1+t2)|0;
 }
 h[0]+=a;h[1]+=b2;h[2]+=c;h[3]+=d;h[4]+=e;h[5]+=f;h[6]+=g;h[7]+=hh;
 }
 return {
 update(u8) {
 total += u8.length; let i = 0;
 if (bl) { while (i < u8.length && bl < 64) buf[bl++] = u8[i++]; if (bl === 64) { block(buf, 0); bl = 0; } }
 for (; i + 64 <= u8.length; i += 64) block(u8, i);
 while (i < u8.length) buf[bl++] = u8[i++];
 },
 hex() {
 const bits = total * 8, pad = new Uint8Array(((bl < 56) ? 56 - bl : 120 - bl) + 8);
 pad[0] = 0x80;
 const dv = new DataView(pad.buffer);
 dv.setUint32(pad.length - 8, Math.floor(bits / 4294967296)); dv.setUint32(pad.length - 4, bits >>> 0);
 const t = total; this.update(pad); total = t;
 return [...h].map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
 }
 };
}
async function hashBlob(blob, onProgress) {
 const s = Sha256(), r = blob.stream().getReader(); let n = 0;
 for (;;) { const { done, value } = await r.read(); if (done) break; s.update(value); n += value.length; onProgress && onProgress(n); }
 return s.hex();
}

const raw = (id, path) => `https://raw.githubusercontent.com/${REPO}/f-${id}/${path}`;
const partPath = i => `parts/part${String(i).padStart(5, '0')}`;
const pageLink = id => location.origin + location.pathname + '?f=' + id;
async function getManifest(id) {
 const r = await fetch(raw(id, 'manifest.json') + '?t=' + Date.now());
 if (r.status === 404) throw new Error('اللينك ده مش موجود. يا اتمسح يا غلط.');
 if (!r.ok) throw new Error('GitHub رجّع ' + r.status + ' وهو بيقرا بيانات الملف');
 const m = await r.json();
 if (!m || !m.parts || !m.size || !m.sha256) throw new Error('بيانات الملف ناقصة');
 return m;
}

// ---- رفع جزء واحد لسيرفر الموقع ----
const ACTIVE = new Set(); let CANCEL = false;
function putPart(id, index, blob, onProgress, onState) {
 return new Promise((resolve, reject) => {
 const x = new XMLHttpRequest();
 x.open('POST', API + '/api/blob?id=' + encodeURIComponent(id) + '&i=' + index);
 x.setRequestHeader('Content-Type', 'application/octet-stream');
 const cc = getCode(); if (cc) x.setRequestHeader('X-Upload-Code', cc);
 ACTIVE.add(x);
 let frac = 0, last = Date.now(), stalled = false, done = false;
 const timer = setInterval(() => {
 if (done) return;
 const idle = Date.now() - last;
 if (idle > 90000) {
 done = true; clearInterval(timer); try { x.abort(); } catch (e) {}
 reject(apiErr('السيرفر ماردش 90 ثانية والجزء ' + index + ' واقف عند ' + Math.round(frac * 100) + '%', 'STALL', 0));
 } else if (idle > 15000 && !stalled) { stalled = true; onState('waiting'); }
 }, 1000);
 x.upload.onprogress = ev => { last = Date.now(); if (ev.lengthComputable) { frac = ev.loaded / ev.total; onProgress(frac); } if (stalled) { stalled = false; onState('uploading'); } };
 x.upload.onload = () => { last = Date.now(); onState('waiting'); };
 x.onload = () => {
 done = true; clearInterval(timer); ACTIVE.delete(x);
 let j = null; try { j = JSON.parse(x.responseText); } catch (e) {}
 if (x.status >= 200 && x.status < 300 && j && j.sha) return resolve(j);
 const code = (j && j.code) || ('HTTP_' + x.status);
 if (codeErr(code)) { dropCode(); paintCode(); showCodeCard(code === 'CODE_BLOCKED' ? 'كود الرفع غلط كتير. استنى شوية وجرب تاني.' : 'كود الرفع غلط أو ناقص. اكتبه تاني.'); }
 reject(apiErr(why(x.status, j), code, x.status));
 };
 x.onerror = () => {
 if (done) return; done = true; clearInterval(timer); ACTIVE.delete(x);
 const tail = navigator.onLine === false ? ' — النت واقف على الجهاز' : ' — السيرفر مقدرش يستقبل الباقي';
 reject(apiErr('الاتصال قطع في نص الجزء ' + index + ' عند ' + Math.round(frac * 100) + '%' + tail, 'NETWORK', 0));
 };
 x.onabort = () => {
 if (done) return; done = true; clearInterval(timer); ACTIVE.delete(x);
 reject(apiErr(CANCEL ? 'اتلغى' : 'اتوقف', 'ABORT', 0));
 };
 onState('uploading');
 x.send(blob);
 });
}

const STATE = { queued: 'في الانتظار', uploading: 'بيترفع', waiting: 'استنى GitHub يقبله', stalled: 'واقف', retry: 'إعادة محاولة', done: 'اتقبل ✓' };
function setBar(label, frac) { $('plabel').textContent = label; $('p').max = 1; $('p').value = Math.max(0, Math.min(1, frac)); }
function renderChunks(c) {
 $('chunks').textContent = c.map((x, i) => `جزء ${i + 1}: ${STATE[x.state] || x.state}${x.state === 'uploading' ? ' ' + Math.round(x.frac * 100) + '%' : ''}${x.tries > 1 ? ' (محاولة ' + x.tries + ')' : ''}${x.resumed ? ' (من الرفع القديم)' : ''}`).join('\n');
}

let busy = false;
window.addEventListener('beforeunload', e => { if (busy) { e.preventDefault(); e.returnValue = ''; } });
$('cancel').onclick = () => { CANCEL = true; ACTIVE.forEach(x => { try { x.abort(); } catch (e) {} }); };

const fmtEst = s => Math.max(1, Math.round(s / 1048576 / 4 / 60 + 0.5));
$('file').onchange = () => {
 const f = $('file').files[0]; const i = $('fileinfo'); if (!f) { i.textContent = ''; return; }
 if (f.size === 0) { i.textContent = 'الملف فاضي (٠ بايت). اختار ملف تاني.'; return; }
 const parts = Math.ceil(f.size / PART);
 i.textContent = `${f.name} • ${fmt(f.size)} • ${parts} جزء • تقدير: حوالي ${fmtEst(f.size)} دقيقة على رفع 4 ميجا/ث (حسب نتيجك)` +
 (f.size > 4 * 1073741824 ? '\nتحذير: فوق 4 جيجا هيملا المستودع، امسح الملفات القديمة بعد التنزيل.' : '');
};

$('send').onclick = async () => {
 const f = $('file').files[0];
 if (!f) return alert('اختار ملف');
 if (f.size === 0) return alert('الملف فاضي');
 if (busy) return;
 if (!getCode()) { showCodeCard('اكتب كود الرفع الأول عشان تقدر ترفع.'); return; }
 // بنتأكد من الكود قبل ما نبدأ: لو الكود بايظ الرسالة تبان واضحة
 // بدل ما أول جزء يفشل بـ"الاتصال قطع".
 try { await api('/api/verify', { method: 'POST' }); }
 catch (e) { showCodeCard('كود الرفع مش مقبول: ' + e.message); return; }
 busy = true; CANCEL = false; $('cancel').hidden = false; $('send').disabled = true;
 $('log').textContent = ''; $('chunks').textContent = ''; $('p').hidden = false; $('plabel').hidden = false;
 let rkey = null, resumedAny = false;
 try {
 setBar('1/4 بحسب SHA-256 للملف: 0%', 0);
 const sha = await hashBlob(f, n => setBar('1/4 بحسب SHA-256 للملف: ' + Math.round(n / f.size * 100) + '%', n / f.size));
 log('SHA-256: ' + sha);
 const id = sha.slice(0, 12);
 const parts = Math.max(1, Math.ceil(f.size / PART));
 const c = Array.from({ length: parts }, (_, i) => ({ state: 'queued', frac: 0, tries: 0, resumed: false }));
 const cache = {};
 rkey = 'ft_up_' + id;
 try { const old = JSON.parse(localStorage.getItem(rkey) || '{}'); Object.keys(old).forEach(k => { const n = Number(k); if (n >= 1 && n <= parts && /^[0-9a-f]{40}$/.test(String(old[k]))) cache[n] = old[k]; }); } catch (e) {}
 const known = Object.keys(cache).map(Number);
 if (known.length) {
 log('فيه رفع سابق لنفس الملف (' + known.length + '/' + parts + ' جزء). بتأكد إن الأجزاء دي لسه على GitHub...');
 try {
 const chk = await api('/api/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ shas: known.map(n => cache[n]) }) });
 const have = chk.have || [];
 let kept = 0;
 known.forEach((n, k) => { if (have[k]) { c[n - 1].sha = cache[n]; c[n - 1].state = 'done'; c[n - 1].resumed = true; kept++; } else { delete cache[n]; } });
 resumedAny = kept > 0;
 log(kept ? 'هكمّل من ' + kept + ' جزء اتقبلوا قبل كده.' : 'الرفع القديم مش موجود على GitHub — هبدأ من الأول.');
 } catch (e) { log('مقدرتش أتأكد من الرفع القديم (' + e.message + ') — هبدأ من الأول.'); Object.keys(cache).forEach(k => delete cache[k]); }
 }
 const saveCache = () => { try { localStorage.setItem(rkey, JSON.stringify(cache)); } catch (e) {} };
 saveCache();

 const upd = () => {
 renderChunks(c);
 const acc = c.reduce((s, x) => s + (x.state === 'done' ? 1 : x.state === 'uploading' ? Math.min(x.frac, 0.99) * 0.95 : (x.state === 'waiting' || x.state === 'stalled') ? 0.95 : 0), 0);
 const ok = c.filter(x => x.state === 'done').length;
 setBar('2/4 رفع: ' + ok + '/' + parts + ' جزء، ' + Math.floor(acc / parts * 100) + '%', acc / parts);
 };
 let next = 0;
 const worker = async () => {
 for (;;) {
 const i = next++; if (i >= parts) return;
 const k = c[i];
 if (k.state === 'done') continue;
 const blob = f.slice(i * PART, Math.min(f.size, (i + 1) * PART));
 for (;;) {
 if (CANCEL) throw new Error('اتلغى');
 k.tries++; k.frac = 0; k.state = 'uploading'; upd();
 try {
 const r = await putPart(id, i + 1, blob, fr => { k.frac = fr; upd(); }, st => { k.state = st; upd(); });
 k.sha = r.sha; cache[i + 1] = r.sha; saveCache(); k.state = 'done'; upd();
 break;
 } catch (e) {
 if (e.code === 'ABORT' || CANCEL) throw new Error('اتلغى');
 k.state = 'retry'; upd();
 log('جزء ' + (i + 1) + ' محاولة ' + k.tries + ': ' + e.message);
 if (!retriable(e) || k.tries >= 5) throw new Error('جزء ' + (i + 1) + ' فشل بعد ' + k.tries + ' محاولة: ' + e.message);
 await sleep(Math.min(3000 * k.tries, 15000));
 }
 }
 }
 };
 upd();
 await Promise.all(Array.from({ length: Math.min(3, parts) }, worker));

 setBar('3/4 بسجّل الملف على GitHub...', 1);
 const fin = await api('/api/finish', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, name: f.name, size: f.size, sha256: sha, part_size: PART, parts, shas: c.map(k => k.sha) }) });
 log(fin.existed ? 'الملف ده كان مرفوع قبل كده بنفس المحتوى بالظبط — مش محتاج ترفعه تاني.' : 'اتسجل على GitHub.');

 setBar('4/4 بتأكد من الملف على GitHub...', 1);
 const m = await getManifest(id);
 if (m.size !== f.size || m.sha256 !== sha || m.parts !== parts) throw new Error('الملف اللي على GitHub مش مطابق للملف اللي عندك (الحجم أو الـ SHA-256)');
 for (let i = 1; i <= parts; i++) {
 const psize = Math.min(f.size, i * PART) - (i - 1) * PART;
 let ok = false, lastErr = '';
 for (let t = 0; t < 5 && !ok; t++) {
 try {
 const r = await fetch(raw(id, partPath(i)) + '?v=' + t, { method: 'HEAD', cache: 'no-store' });
 if (!r.ok) throw new Error('GitHub رجّع ' + r.status);
 const len = Number(r.headers.get('content-length'));
 if (len !== psize) throw new Error('حجمه ' + len + ' مش ' + psize);
 ok = true;
 } catch (e) { lastErr = e.message; await sleep(1500 * (t + 1)); }
 }
 if (!ok) throw new Error('جزء ' + i + ' مش متأكد منه على GitHub (' + lastErr + ')');
 setBar('4/4 بتأكد من الملف على GitHub: ' + i + '/' + parts, i / parts);
 }
 localStorage.removeItem(rkey); rkey = null;
 setBar('تم: الملف مرفوع ومتأكد منه ✓', 1);
 const link = pageLink(id);
 log('تم. لينك التحميل (أي حد معاه اللينك يقدر ينزّل الملف):\n' + link);
 try { await navigator.clipboard.writeText(link); log('اللينك اتنسخ.'); } catch (e) {}
 refresh();
 } catch (e) {
 const cancelled = e.message === 'اتلغى';
 setBar(cancelled ? 'اتلغى' : 'فشل', 0);
 log(cancelled ? 'اتلغى الرفع.' : 'فشل: ' + e.message);
 if (rkey) log('دوس «ارفع» تاني وهيكمّل من الأجزاء اللي اتقبلت، مش من الأول.');
 } finally {
 $('send').disabled = false; busy = false; $('cancel').hidden = true;
 }
};

// ---- تحميل ----
async function fetchPart(id, i, size, onBytes) {
 const url = raw(id, partPath(i)); const out = []; let got = 0;
 for (let t = 1; got < size; t++) {
 try {
 const r = await fetch(url, got ? { headers: { Range: `bytes=${got}-` } } : {});
 if (r.status === 404) throw Object.assign(new Error('جزء ' + i + ' مش موجود على GitHub'), { fatal: true });
 if (!(r.status === 200 && got === 0) && r.status !== 206) throw new Error('GitHub رجّع ' + r.status + ' لجزء ' + i);
 const rd = r.body.getReader();
 for (;;) { const { done, value } = await rd.read(); if (done) break; out.push(value); got += value.length; onBytes(value.length); if (got > size) throw Object.assign(new Error('جزء ' + i + ' حجمه غلط'), { fatal: true }); }
 } catch (e) {
 if (e.fatal || t >= 6) throw e;
 onBytes(0, `النت قطع، بكمّل جزء ${i} من ${fmt(got)} (محاولة ${t + 1})`);
 await sleep(2000 * t);
 }
 }
 return out;
}
let dlBusy = false;
async function download(id, btn, statusEl) {
 if (dlBusy) return alert('فيه تحميل شغال');
 dlBusy = true; busy = true;
 const old = btn.textContent; btn.disabled = true;
 const say = t => { if (statusEl) statusEl.textContent = t; };
 try {
 const m = await getManifest(id); const name = m.original_name || m.name;
 const sha = Sha256(); const chunks = []; let w = null, total = 0, t0 = Date.now();
 if (window.showSaveFilePicker) w = await (await window.showSaveFilePicker({ suggestedName: name })).createWritable();
 else if (m.size > 1.5 * 1073741824) say('تحذير: المتصفح ده هيحمّل الملف في الذاكرة. استخدم Chrome على كمبيوتر لو وقف.');
 for (let i = 1; i <= m.parts; i++) {
 const ps = m.part_size_hint || PART; const psize = Math.min(m.size, i * ps) - (i - 1) * ps;
 const ch = await fetchPart(id, i, psize, (n, msg) => {
 total += n;
 if (msg) say(msg);
 else { const sp = total / ((Date.now() - t0) / 1000) / 1048576; say(`جزء ${i}/${m.parts} • ${Math.floor(total / m.size * 100)}% • ${sp.toFixed(1)} ميجا/ث`); btn.textContent = Math.floor(total / m.size * 100) + '%'; }
 });
 for (const c of ch) { sha.update(c); if (w) await w.write(c); else chunks.push(c); }
 }
 if (total !== m.size || sha.hex() !== m.sha256) { if (w) await w.abort(); throw new Error('الملف تالف (الحجم أو SHA-256 مش مطابق). حمّله تاني.'); }
 if (w) await w.close();
 else { const x = document.createElement('a'); x.href = URL.createObjectURL(new Blob(chunks)); x.download = name; x.click(); }
 btn.textContent = 'تم ✓'; say('اتحمّل واتأكد: SHA-256 مطابق 100%');
 } catch (e) { say('فشل: ' + e.message); btn.textContent = old; }
 btn.disabled = false; dlBusy = false; busy = false;
}

// ---- قائمة الملفات ----
let RSEQ = 0;
async function refresh() {
 const my = ++RSEQ; const list = $('list'); list.textContent = 'بيحمّل...';
 try {
 const j = await api('/api/list');
 if (my !== RSEQ) return;
 const items = (j.files || []).filter(x => x && x.manifest && x.manifest.size);
 items.sort((a, b) => String(b.manifest.created || b.id).localeCompare(String(a.manifest.created || a.id)));
 list.textContent = '';
 for (const { id, manifest: m } of items) {
 const row = document.createElement('div'); row.className = 'row'; row.style.flexWrap = 'wrap';
 const label = document.createElement('span'); label.textContent = `${m.original_name || m.name} (${fmt(m.size)})`;
 const st = document.createElement('div'); st.className = 'small'; st.style.width = '100%';
 const dl = document.createElement('button'); dl.textContent = 'تحميل'; dl.onclick = () => download(id, dl, st);
 const sh = document.createElement('button'); sh.textContent = 'لينك'; sh.onclick = async () => { try { await navigator.clipboard.writeText(pageLink(id)); st.textContent = 'اتنسخ'; } catch (e) { prompt('لينك المشاركة', pageLink(id)); } };
 const del = document.createElement('button'); del.textContent = 'مسح'; del.style.background = '#a33';
 del.onclick = async () => {
 if (!confirm('تمسح الملف ده؟ اللينك هيبطل يشتغل.')) return;
 del.disabled = true; st.textContent = 'بيمسح...';
 try { await api('/api/file?id=' + encodeURIComponent(id), { method: 'DELETE' }); refresh(); }
 catch (e) { st.textContent = 'فشل المسح: ' + e.message; del.disabled = false; }
 };
 row.append(label, sh, dl, del, st); list.append(row);
 }
 if (!items.length) list.textContent = 'مفيش ملفات لسه. ارفع أول ملف من فوق.';
 } catch (e) { list.textContent = 'مقدرتش أحمّل القائمة: ' + e.message; }
}
$('refresh').onclick = refresh;

// ---- الحالة ----
(async () => {
 const s = $('srv');
 try {
 const h = await api('/health');
 if (s) { s.textContent = 'سيرفر الرفع شغال. مفيش توكن في المتصفح — الرفع بيعدي على السيرفر.'; s.style.color = '#999'; }
 } catch (e) {
 if (s) { s.textContent = 'سيرفر الرفع مش راد دلوقتي: ' + e.message; s.style.color = '#e96'; }
 }
})();

if ($('codesave')) $('codesave').onclick = saveCode;
if ($('code')) $('code').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); saveCode(); } });

if (qs.get('f')) {
 document.querySelectorAll('.card').forEach(c => { if (c.id !== 'one') c.hidden = true; });
 const one = $('one'); one.hidden = false; one.textContent = 'جاري التحميل...';
 getManifest(qs.get('f')).then(m => {
 one.textContent = '';
 const t = document.createElement('div'); t.textContent = (m.original_name || m.name) + ' (' + fmt(m.size) + ')';
 const b = document.createElement('button'); b.textContent = 'تحميل';
 const st = document.createElement('div'); st.className = 'small';
 b.onclick = () => download(qs.get('f'), b, st);
 const s = document.createElement('div'); s.className = 'small'; s.textContent = 'الملف بيتجمّع في المتصفح ويتأكد من SHA-256. لو الاتصال قطع بيكمّل لوحده.';
 one.append(t, b, st, s);
 }).catch(e => { one.textContent = e.message; });
} else {
 paintCode();
 if (!getCode()) showCodeCard('اكتب كود الرفع — بيتطلب مرة واحدة بس وبيتحفظ في المتصفح ده.');
 refresh();
}


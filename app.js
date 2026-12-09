const PART = 8 * 1024 * 1024;  // 8 MB: keeps a phone tab alive and the bar moving
const $ = id => document.getElementById(id);
const log = m => { $('log').textContent += m + '\n'; };
const DEFAULT_REPO = 'maytark9-web/file-transfer';
const qs = new URLSearchParams(location.search);
const TOK = () => localStorage.getItem('ft_token');
const R = () => qs.get('repo') || localStorage.getItem('ft_repo') || DEFAULT_REPO;
const H = () => { const o = { Accept: 'application/vnd.github+json' }; if (TOK()) o.Authorization = 'Bearer ' + TOK(); return o; };
$('repo').value = localStorage.getItem('ft_repo') || DEFAULT_REPO;
$('token').value = TOK() || '';
async function checkToken() {
  const st = $('status'); const repo = ($('repo').value || '').trim(); const tok = ($('token').value || '').trim();
  if (!tok) { st.textContent = 'حط التوكن'; return false; }
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { st.textContent = 'اسم المستودع غلط، الشكل: owner/repo'; return false; }
  try {
    const h = { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + tok };
    const u = await fetch('https://api.github.com/user', { headers: h });
    if (u.status === 401) { st.textContent = 'التوكن غلط أو منتهي. اعمل واحد جديد.'; return false; }
    if (!u.ok) { st.textContent = 'GitHub رجّع ' + u.status; return false; }
    const scopes = u.headers.get('x-oauth-scopes');
    const r = await fetch('https://api.github.com/repos/' + repo, { headers: h });
    if (r.status === 404) { st.textContent = 'المستودع مش موجود أو التوكن ملوش وصول ليه.'; return false; }
    const j = await r.json();
    if (!j.permissions || !j.permissions.push) { st.textContent = 'التوكن يقدر يقرا بس. محتاج صلاحية repo (كتابة).'; return false; }
    if (j.private) { st.textContent = 'تنبيه: المستودع خاص، فمحدش غيرك هيقدر ينزّل. لازم يبقى عام.'; return false; }
    st.textContent = 'تمام ✓ ' + (await u.json()).login + (scopes ? ' (صلاحيات: ' + scopes + ')' : ''); return true;
  } catch (e) { st.textContent = 'مفيش اتصال بـ GitHub'; return false; }
}
$('save').onclick = async () => {
  const ok = await checkToken();
  if (ok) { localStorage.setItem('ft_repo', $('repo').value.trim()); localStorage.setItem('ft_token', $('token').value.trim()); refresh(); }
};
if (TOK()) checkToken();
let busy = false;
window.addEventListener('beforeunload', e => { if (busy) { e.preventDefault(); e.returnValue = ''; } });
const fmt = n => n >= 1073741824 ? (n / 1073741824).toFixed(2) + ' GB' : (n / 1048576).toFixed(1) + ' MB';
$('file').onchange = () => {
  const f = $('file').files[0]; const i = $('fileinfo'); if (!f) { i.textContent = ''; return; }
  if (f.size === 0) { i.textContent = 'الملف فاضي (٠ بايت). اختار ملف تاني.'; return; }
  const parts = Math.ceil(f.size / PART);
  i.textContent = `${f.name} • ${fmt(f.size)} • ${parts} جزء • تقدير: حوالي ${Math.max(1, Math.round(f.size / 1048576 / 4 / 60 + 0.5))} دقيقة على سرعة رفع 4 ميجا/ث (حسب نتيجك)` + (f.size > 4 * 1073741824 ? '\nتحذير: فوق 4 جيجا هيملا المستودع، امسح الملفات القديمة بعد التنزيل.' : '');
};
// incremental SHA-256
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

const mb = n => (n / 1048576).toFixed(1) + ' MB';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b64 = blob => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result.slice(fr.result.indexOf(',') + 1)); fr.onerror = rej; fr.readAsDataURL(blob); });
async function gh(method, path, body) {
  for (let t = 1; ; t++) {
    try {
      const r = await fetch('https://api.github.com' + path, { method, headers: H(), body: body ? JSON.stringify(body) : undefined });
      if (r.ok) return r.status === 204 ? null : r.json();
      if (t >= 4 || r.status < 500 && r.status !== 403 && r.status !== 429) throw new Error(method + ' ' + path.split('?')[0] + ' ' + r.status + ' ' + (await r.text()).slice(0, 150));
    } catch (e) { if (/^(GET|POST|PUT|PATCH|DELETE) /.test(e.message)) throw e; if (t >= 4) throw new Error('انقطع الاتصال بـ GitHub'); }
    await sleep(3000 * t);
  }
}
const safe = n => n.replace(/[^\w.\-]+/g, '_').replace(/^\.+/, '') || 'file';

const ACTIVE = new Set(); let CANCEL = false;
function postBlob(repo, blob, onP, onState) {
  // returns {sha}. Progress = bytes the server has received; accepted only when the response arrives.
  return new Promise(async (res, rej) => {
    const body = new Blob(['{"encoding":"base64","content":"', await b64(blob), '"}'], { type: 'application/json' });
    const x = new XMLHttpRequest(); x.open('POST', `https://api.github.com/repos/${repo}/git/blobs`);
    x.setRequestHeader('Authorization', 'Bearer ' + TOK()); x.setRequestHeader('Accept', 'application/vnd.github+json');
    let last = Date.now(), stalled = false; ACTIVE.add(x);
    const timer = setInterval(() => {
      const idle = Date.now() - last;
      if (idle > 45000) { clearInterval(timer); x.abort(); rej(new Error('توقف أكتر من 45 ثانية')); }
      else if (idle > 10000 && !stalled) { stalled = true; onState('stalled'); }
    }, 1000);
    x.upload.onprogress = e => { last = Date.now(); if (stalled) { stalled = false; onState('uploading'); } onP(e.loaded / e.total); };
    x.upload.onload = () => { last = Date.now(); onState('waiting'); };
    x.onload = () => { ACTIVE.delete(x); clearInterval(timer); x.status < 300 ? res(JSON.parse(x.responseText)) : rej(new Error('GitHub ' + x.status + ' ' + x.responseText.slice(0, 120))); };
    x.onerror = () => { ACTIVE.delete(x); clearInterval(timer); rej(new Error('انقطع الاتصال')); };
    x.onabort = () => { ACTIVE.delete(x); clearInterval(timer); rej(new Error(CANCEL ? 'اتلغى' : 'توقف')); };
    onState('uploading'); x.send(body);
  });
}
const STATE = { queued: 'في الانتظار', encoding: 'تجهيز', uploading: 'بيترفع', waiting: 'استنى GitHub يقبله', stalled: 'واقف، مفيش تقدم', retry: 'إعادة محاولة', done: 'اتقبل ✓' };
let ui = null;
function setBar(label, frac) { $('plabel').textContent = label; $('p').max = 1; $('p').value = Math.max(0, Math.min(1, frac)); }
function renderChunks(c) { $('chunks').textContent = c.map((x, i) => `جزء ${i + 1}: ${STATE[x.state]}${x.state === 'uploading' ? ' ' + Math.round(x.frac * 100) + '%' : ''}${x.tries > 1 ? ' (محاولة ' + x.tries + ')' : ''}`).join('\n'); }

function cache0() { try { return JSON.parse(localStorage.getItem(LASTKEY) || '{}'); } catch (e) { return {}; } }
let LASTKEY = '';
$('cancel').onclick = () => { CANCEL = true; ACTIVE.forEach(x => x.abort()); };
$('send').onclick = async () => {
  const f = $('file').files[0]; if (!f) return alert('اختار ملف');
  if (!TOK()) return alert('احفظ التوكن الأول');
  if (f.size === 0) return alert('الملف فاضي');
  if (busy) return;
  if (!(await checkToken())) return alert('التوكن أو المستودع فيهم مشكلة. شوف الرسالة تحت خانة التوكن.');
  busy = true; CANCEL = false; $('cancel').hidden = false;
  $('send').disabled = true; $('log').textContent = ''; $('chunks').textContent = ''; $('p').hidden = false; $('plabel').hidden = false;
  try {
    const repo = R();
    setBar('1/4 حساب SHA-256 للملف: 0%', 0);
    const sha = await hashBlob(f, n => setBar('1/4 حساب SHA-256 للملف: ' + Math.round(n / f.size * 100) + '%', n / f.size)); log('SHA-256: ' + sha);
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const parts = Math.max(1, Math.ceil(f.size / PART)), CONC = 3;
    const c = Array.from({ length: parts }, (_, i) => ({ state: 'queued', frac: 0, tries: 0, size: Math.min(f.size, (i + 1) * PART) - i * PART, sha: null }));
    const upd = () => { renderChunks(c); const acc = c.reduce((s, x) => s + (x.state === 'done' ? x.size : x.state === 'uploading' ? x.size * Math.min(x.frac, 0.99) * 0.95 : x.state === 'waiting' || x.state === 'stalled' ? x.size * 0.95 : 0), 0); const ok = c.filter(x => x.state === 'done').length; setBar(`2/4 رفع: ${ok}/${parts} جزء مقبول، ${Math.floor(acc / f.size * 100)}%`, acc / f.size); };
    const rkey = 'ft_resume_' + [repo, f.name, f.size, f.lastModified, PART].join('|');
    LASTKEY = rkey; let cache = {}; try { cache = JSON.parse(localStorage.getItem(rkey) || '{}'); } catch (e) {}
    const saveCache = () => localStorage.setItem(rkey, JSON.stringify(cache));
    if (Object.keys(cache).length) log('لقيت رفع سابق ناقص لنفس الملف، هكمل منه.');
    let next = 0;
    const worker = async () => {
      for (;;) {
        const i = next++; if (i >= parts) return; const k = c[i];
        const blob = f.slice(i * PART, Math.min(f.size, (i + 1) * PART));
        for (;;) {
          if (CANCEL) throw new Error('اتلغى');
          k.tries++; k.frac = 0; k.state = 'encoding'; upd();
          if (cache[i]) { try { const hr = await fetch(`https://api.github.com/repos/${repo}/git/blobs/${cache[i]}`, { method: 'HEAD', headers: H() }); if (hr.ok) { k.sha = cache[i]; k.state = 'done'; k.resumed = true; upd(); break; } } catch (e) {} }
          try { const r = await postBlob(repo, blob, fr => { k.frac = fr; upd(); }, st => { k.state = st; upd(); }); k.sha = r.sha; cache[i] = r.sha; saveCache(); k.state = 'done'; upd(); break; }
          catch (e) { k.state = 'retry'; upd(); log(`جزء ${i + 1}: ${e.message}`); if (k.tries >= 4) throw new Error(`جزء ${i + 1} فشل بعد 4 محاولات`); await sleep(3000 * k.tries); }
        }
      }
    };
    upd(); await Promise.all(Array.from({ length: Math.min(CONC, parts) }, worker));
    setBar('3/4 تسجيل الملف على GitHub...', 1);
    const entries = c.map((k, i) => ({ path: `parts/part${String(i + 1).padStart(5, '0')}`, mode: '100644', type: 'blob', sha: k.sha }));
    const manifest = { version: 2, id, name: safe(f.name), original_name: f.name, size: f.size, sha256: sha, parts, part_size_hint: PART };
    const mb_ = await gh('POST', `/repos/${repo}/git/blobs`, { content: JSON.stringify(manifest), encoding: 'utf-8' });
    entries.push({ path: 'manifest.json', mode: '100644', type: 'blob', sha: mb_.sha });
    const tree = await gh('POST', `/repos/${repo}/git/trees`, { tree: entries });
    const commit = await gh('POST', `/repos/${repo}/git/commits`, { message: 'upload ' + id, tree: tree.sha, parents: [] });
    await gh('POST', `/repos/${repo}/git/refs`, { ref: 'refs/heads/f-' + id, sha: commit.sha });
    // 4/4: read everything back from GitHub and check the SHA-256. Only then is it "done".
    const vs = Sha256(); let got = 0;
    for (let i = 1; i <= parts; i++) {
      let ok = false;
      for (let t = 0; t < 6 && !ok; t++) {
        try {
          const r = await fetch(raw(id, `parts/part${String(i).padStart(5, '0')}`) + '?v=' + t); if (!r.ok) throw new Error(r.status);
          const part = Sha256(); const rd = r.body.getReader(); const buf = []; let n = 0;
          for (;;) { const { done, value } = await rd.read(); if (done) break; buf.push(value); n += value.length; setBar(`4/4 تحقق من الملف على GitHub: ${Math.floor((got + n) / f.size * 100)}%`, (got + n) / f.size); }
          if (n !== c[i - 1].size) throw new Error('size');
          for (const b of buf) vs.update(b); got += n; ok = true;
        } catch (e) { await sleep(2000 * (t + 1)); }
      }
      if (!ok) throw new Error('مش قادر أقرا جزء ' + i + ' من GitHub للتحقق. الملف ممكن يكون ناقص');
    }
    if (vs.hex() !== sha) throw new Error('الهاش مش مطابق بعد الرفع. الملف تالف، ارفعه تاني');
    localStorage.removeItem(rkey);
    setBar('تم الرفع والتحقق: SHA-256 مطابق 100%', 1);
    const link = location.origin + location.pathname + '?repo=' + repo + '&f=' + id;
    log('تم، والملف اتقرا تاني من GitHub واتأكد. لينك التحميل (أي حد معاه اللينك يقدر ينزّل الملف):\n' + link);
    try { await navigator.clipboard.writeText(link); log('اتنسخ'); } catch (e) {}
    refresh();
  } catch (e) { log('فشل: ' + e.message + (Object.keys(cache0()).length ? '\nدوس "ارفع" تاني، هيكمّل من الأجزاء اللي اتقبلت.' : '')); setBar('فشل', 0); } finally { $('send').disabled = false; busy = false; $('cancel').hidden = true; }
};
const raw = (id, path) => `https://raw.githubusercontent.com/${R()}/f-${id}/${path}`;
const pageLink = id => location.origin + location.pathname + '?repo=' + R() + '&f=' + id;
async function getManifest(id) {
  const r = await fetch(raw(id, 'manifest.json') + '?t=' + Date.now());
  if (r.status === 404) throw new Error('اللينك ده مش موجود. يا اتمسح يا غلط.');
  if (!r.ok) throw new Error('GitHub رجّع ' + r.status);
  const m = await r.json(); if (!m || !m.parts || !m.size || !m.sha256) throw new Error('بيانات الملف ناقصة'); return m;
}
async function fetchPart(id, i, size, onBytes) {
  // returns chunks of one part, resuming with Range after a drop
  const url = raw(id, `parts/part${String(i).padStart(5, '0')}`); const out = []; let got = 0;
  for (let t = 1; got < size; t++) {
    try {
      const r = await fetch(url, got ? { headers: { Range: `bytes=${got}-` } } : {});
      if (r.status === 404) throw Object.assign(new Error('جزء ' + i + ' مش موجود على GitHub'), { fatal: true });
      if (!(r.status === 200 && got === 0) && r.status !== 206) throw new Error('GitHub ' + r.status);
      const rd = r.body.getReader();
      for (;;) { const { done, value } = await rd.read(); if (done) break; out.push(value); got += value.length; onBytes(value.length); if (got > size) throw Object.assign(new Error('جزء ' + i + ' حجمه غلط'), { fatal: true }); }
    } catch (e) { if (e.fatal || t >= 6) throw e; onBytes(0, `انقطع الاتصال، بكمّل جزء ${i} من ${fmt(got)} (محاولة ${t})`); await sleep(2000 * t); }
  }
  return out;
}
let dlBusy = false;
async function download(id, btn, statusEl) {
  if (dlBusy) return alert('فيه تحميل شغال'); dlBusy = true; busy = true;
  const old = btn.textContent; btn.disabled = true; const say = t => { if (statusEl) statusEl.textContent = t; };
  try {
    const m = await getManifest(id); const name = m.original_name || m.name;
    const sha = Sha256(); const chunks = []; let w = null, total = 0, t0 = Date.now();
    if (window.showSaveFilePicker) w = await (await window.showSaveFilePicker({ suggestedName: name })).createWritable();
    else if (m.size > 1.5 * 1073741824) say('تحذير: المتصفح ده هيحمّل الملف في الذاكرة. استخدم Chrome على كمبيوتر لو وقف.');
    for (let i = 1; i <= m.parts; i++) {
      const ps = m.part_size_hint || PART; const psize = Math.min(m.size, i * ps) - (i - 1) * ps;
      const ch = await fetchPart(id, i, psize, (n, msg) => { total += n; if (msg) say(msg); else { const sp = total / ((Date.now() - t0) / 1000) / 1048576; say(`جزء ${i}/${m.parts} • ${Math.floor(total / m.size * 100)}% • ${sp.toFixed(1)} ميجا/ث`); btn.textContent = Math.floor(total / m.size * 100) + '%'; } });
      for (const c of ch) { sha.update(c); if (w) await w.write(c); else chunks.push(c); }
    }
    if (total !== m.size || sha.hex() !== m.sha256) { if (w) await w.abort(); throw new Error('الملف تالف (الحجم أو SHA-256 مش مطابق). حمّله تاني.'); }
    if (w) await w.close(); else { const x = document.createElement('a'); x.href = URL.createObjectURL(new Blob(chunks)); x.download = name; x.click(); }
    btn.textContent = 'تم ✓'; say('اتحمّل واتأكد: SHA-256 مطابق 100%');
  } catch (e) { say('فشل: ' + e.message); btn.textContent = old; }
  btn.disabled = false; dlBusy = false; busy = false;
}
let RSEQ = 0;
async function refresh() {
  const my = ++RSEQ; const list = $('list'); list.textContent = 'بيحمّل...';
  try {
    const br = (await gh('GET', `/repos/${R()}/branches?per_page=100`)).filter(b => b.name.startsWith('f-'));
    const items = (await Promise.all(br.map(async b => { const id = b.name.slice(2); try { return { id, m: await getManifest(id) }; } catch (e) { return null; } }))).filter(Boolean);
    if (my !== RSEQ) return;
    list.textContent = '';
    items.sort((x, y) => y.id.localeCompare(x.id));
    for (const { id, m } of items) {
      const row = document.createElement('div'); row.className = 'row'; row.style.flexWrap = 'wrap';
      const label = document.createElement('span'); label.textContent = `${m.original_name || m.name} (${fmt(m.size)})`;
      const st = document.createElement('div'); st.className = 'small'; st.style.width = '100%';
      const dl = document.createElement('button'); dl.textContent = 'تحميل'; dl.onclick = () => download(id, dl, st);
      const sh = document.createElement('button'); sh.textContent = 'لينك'; sh.onclick = async () => { try { await navigator.clipboard.writeText(pageLink(id)); st.textContent = 'اتنسخ'; } catch (e) { prompt('لينك المشاركة', pageLink(id)); } };
      const del = document.createElement('button'); del.textContent = 'مسح'; del.style.background = '#a33';
      del.onclick = async () => { if (!TOK()) return alert('احفظ التوكن الأول'); if (!confirm('تمسح الملف ده؟ اللينك هيبطل يشتغل.')) return; try { await gh('DELETE', `/repos/${R()}/git/refs/heads/f-${id}`); refresh(); } catch (e) { st.textContent = 'فشل المسح: ' + e.message; } };
      row.append(label, sh, dl, del, st); list.append(row);
    }
    if (!items.length) list.textContent = 'مفيش ملفات لسه. ارفع أول ملف من فوق.';
  } catch (e) { list.textContent = 'مقدرتش أحمّل القائمة: ' + e.message; }
}
$('refresh').onclick = refresh;
if (qs.get('f')) {
  document.querySelectorAll('.card').forEach(c => { if (c.id !== 'one') c.hidden = true; });
  const one = $('one'); one.hidden = false; one.textContent = 'جاري التحميل...';
  getManifest(qs.get('f')).then(m => {
    one.textContent = ''; const t = document.createElement('div'); t.textContent = (m.original_name || m.name) + ' (' + fmt(m.size) + ')'; one.append(t);
    const b = document.createElement('button'); b.textContent = 'تحميل'; const st = document.createElement('div'); st.className = 'small';
    b.onclick = () => download(qs.get('f'), b, st); one.append(b, st);
    const s = document.createElement('div'); s.className = 'small'; s.textContent = 'الملف بيتجمّع في المتصفح ويتأكد من SHA-256. لو الاتصال قطع بيكمّل لوحده.'; one.append(s);
  }).catch(e => { one.textContent = e.message; });
} else refresh();

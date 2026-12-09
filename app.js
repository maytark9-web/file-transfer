const PART = 40 * 1024 * 1024;
const $ = id => document.getElementById(id);
const log = m => { $('log').textContent += m + '\n'; };
const DEFAULT_REPO = 'maytark9-web/file-transfer';
const qs = new URLSearchParams(location.search);
const TOK = () => localStorage.getItem('ft_token');
const R = () => qs.get('repo') || localStorage.getItem('ft_repo') || DEFAULT_REPO;
const H = () => { const o = { Accept: 'application/vnd.github+json' }; if (TOK()) o.Authorization = 'Bearer ' + TOK(); return o; };
$('repo').value = localStorage.getItem('ft_repo') || DEFAULT_REPO;
$('token').value = TOK() || '';
$('save').onclick = () => { localStorage.setItem('ft_repo', $('repo').value.trim()); localStorage.setItem('ft_token', $('token').value.trim()); alert('اتحفظ'); refresh(); };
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
    } catch (e) { if (t >= 4 || /^(GET|POST|PUT|PATCH|DELETE) /.test(e.message)) throw e; }
    await sleep(3000 * t);
  }
}
const safe = n => n.replace(/[^\w.\-]+/g, '_').replace(/^\.+/, '') || 'file';

$('send').onclick = async () => {
  const f = $('file').files[0]; if (!f) return alert('اختار ملف');
  if (!TOK()) return alert('احفظ التوكن الأول');
  $('send').disabled = true; $('log').textContent = ''; const p = $('p'); p.hidden = false;
  try {
    const repo = R();
    log('حساب SHA-256...'); p.max = f.size; p.value = 0;
    const sha = await hashBlob(f, n => p.value = n); log('SHA-256: ' + sha);
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const parts = Math.max(1, Math.ceil(f.size / PART)), CONC = 3, done = new Array(parts).fill(0);
    const entries = []; let next = 0, n = 0;
    log(`رفع ${parts} جزء (${Math.min(CONC, parts)} في نفس الوقت)`);
    const worker = async () => {
      for (;;) {
        const i = next++; if (i >= parts) return;
        const blob = f.slice(i * PART, Math.min(f.size, (i + 1) * PART));
        const content = await b64(blob);
        const r = await gh('POST', `/repos/${repo}/git/blobs`, { content, encoding: 'base64' });
        done[i] = blob.size; p.max = f.size; p.value = done.reduce((s, x) => s + x, 0);
        entries[i] = { path: `parts/part${String(i + 1).padStart(5, '0')}`, mode: '100644', type: 'blob', sha: r.sha };
        log(`خلص جزء ${i + 1} (${++n}/${parts})`);
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONC, parts) }, worker));
    const manifest = { version: 2, id, name: safe(f.name), original_name: f.name, size: f.size, sha256: sha, parts };
    const mb_ = await gh('POST', `/repos/${repo}/git/blobs`, { content: JSON.stringify(manifest), encoding: 'utf-8' });
    entries.push({ path: 'manifest.json', mode: '100644', type: 'blob', sha: mb_.sha });
    const tree = await gh('POST', `/repos/${repo}/git/trees`, { tree: entries });
    const commit = await gh('POST', `/repos/${repo}/git/commits`, { message: 'upload ' + id, tree: tree.sha, parents: [] });
    await gh('POST', `/repos/${repo}/git/refs`, { ref: 'refs/heads/f-' + id, sha: commit.sha });
    const link = location.origin + location.pathname + '?repo=' + repo + '&f=' + id;
    log('تم. لينك التحميل (أي حد معاه اللينك يقدر ينزّل الملف):\n' + link);
    try { await navigator.clipboard.writeText(link); log('اتنسخ'); } catch (e) {}
    refresh();
  } catch (e) { log('فشل: ' + e.message); } finally { $('send').disabled = false; p.hidden = true; }
};
const raw = (id, path) => `https://raw.githubusercontent.com/${R()}/f-${id}/${path}`;
const pageLink = id => location.origin + location.pathname + '?repo=' + R() + '&f=' + id;
async function getManifest(id) { const r = await fetch(raw(id, 'manifest.json') + '?t=' + Date.now()); if (!r.ok) throw new Error('manifest ' + r.status); return r.json(); }
async function download(id, btn) {
  const old = btn.textContent; btn.disabled = true;
  try {
    const m = await getManifest(id);
    const sha = Sha256(), chunks = []; let w = null, total = 0;
    if (window.showSaveFilePicker) w = await (await window.showSaveFilePicker({ suggestedName: m.original_name || m.name })).createWritable();
    for (let i = 1; i <= m.parts; i++) {
      const r = await fetch(raw(id, `parts/part${String(i).padStart(5, '0')}`));
      if (!r.ok) throw new Error('جزء ' + i + ' ' + r.status);
      const rd = r.body.getReader();
      for (;;) {
        const { done, value } = await rd.read(); if (done) break;
        sha.update(value); total += value.length; if (w) await w.write(value); else chunks.push(value);
        btn.textContent = Math.round(total / m.size * 100) + '%';
      }
    }
    if (total !== m.size || sha.hex() !== m.sha256) { if (w) await w.abort(); throw new Error('الملف تالف (الهاش مش مطابق)'); }
    if (w) await w.close(); else { const x = document.createElement('a'); x.href = URL.createObjectURL(new Blob(chunks)); x.download = m.original_name || m.name; x.click(); }
    btn.textContent = 'تم، وتم التحقق من الملف';
  } catch (e) { alert('فشل: ' + e.message); btn.textContent = old; }
  btn.disabled = false;
}
async function refresh() {
  const list = $('list'); list.textContent = '';
  try {
    const br = (await gh('GET', `/repos/${R()}/branches?per_page=100`)).filter(b => b.name.startsWith('f-'));
    for (const b of br) {
      const id = b.name.slice(2); let m; try { m = await getManifest(id); } catch (e) { continue; }
      const row = document.createElement('div'); row.className = 'row';
      const label = document.createElement('span'); label.textContent = `${m.original_name || m.name} (${mb(m.size)})`;
      const dl = document.createElement('button'); dl.textContent = 'تحميل'; dl.onclick = () => download(id, dl);
      const sh = document.createElement('button'); sh.textContent = 'لينك'; sh.onclick = async () => { try { await navigator.clipboard.writeText(pageLink(id)); } catch (e) {} prompt('لينك المشاركة', pageLink(id)); };
      row.append(label, sh, dl); list.append(row);
    }
    if (!list.children.length) list.textContent = 'مفيش ملفات';
  } catch (e) { list.textContent = 'خطأ: ' + e.message; }
}
$('refresh').onclick = refresh;
if (qs.get('f')) {
  document.querySelectorAll('.card').forEach(c => { if (c.id !== 'one') c.hidden = true; });
  const one = $('one'); one.hidden = false; one.textContent = 'جاري التحميل...';
  getManifest(qs.get('f')).then(m => {
    one.textContent = ''; const t = document.createElement('div'); t.textContent = (m.original_name || m.name) + ' (' + mb(m.size) + ')'; one.append(t);
    const b = document.createElement('button'); b.textContent = 'تحميل'; b.onclick = () => download(qs.get('f'), b); one.append(b);
    const s = document.createElement('div'); s.className = 'small'; s.textContent = 'الملف بيتجمّع في المتصفح ويتأكد من SHA-256. على الموبايل الملفات الكبيرة جداً ممكن تحتاج كمبيوتر.'; one.append(s);
  }).catch(e => one.textContent = 'مش لاقي الملف: ' + e.message);
} else refresh();

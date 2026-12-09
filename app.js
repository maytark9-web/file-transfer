const PART = 500 * 1024 * 1024;
const $ = id => document.getElementById(id);
const log = m => { $('log').textContent += m + '\n'; };
$('repo').value = localStorage.getItem('ft_repo') || DEFAULT_REPO;
$('token').value = localStorage.getItem('ft_token') || '';
$('save').onclick = () => { localStorage.setItem('ft_repo', $('repo').value.trim()); localStorage.setItem('ft_token', $('token').value.trim()); alert('اتحفظ'); refresh(); };
const H = () => { const t = localStorage.getItem('ft_token'); const o = { Accept: 'application/vnd.github+json' }; if (t) o.Authorization = 'Bearer ' + t; return o; };
const DEFAULT_REPO = 'maytark9-web/file-transfer';
const qs = new URLSearchParams(location.search);
const R = () => qs.get('repo') || localStorage.getItem('ft_repo') || DEFAULT_REPO;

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

function xhrUpload(url, blob, onP) {
  return new Promise((res, rej) => {
    const x = new XMLHttpRequest(); x.open('POST', url);
    x.setRequestHeader('Authorization', 'Bearer ' + localStorage.getItem('ft_token'));
    x.setRequestHeader('Accept', 'application/vnd.github+json');
    x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.upload.onprogress = e => onP(e.loaded);
    x.onload = () => x.status < 300 ? res(JSON.parse(x.responseText)) : rej(new Error('upload ' + x.status + ' ' + x.responseText));
    x.onerror = () => rej(new Error('network error')); x.send(blob);
  });
}

$('send').onclick = async () => {
  const f = $('file').files[0]; if (!f) return alert('اختار ملف');
  if (!localStorage.getItem('ft_token')) return alert('احفظ التوكن الأول');
  $('send').disabled = true; $('log').textContent = ''; const p = $('p'); p.hidden = false;
  try {
    log('حساب SHA-256...'); p.max = f.size; 
    const sha = await hashBlob(f, n => p.value = n); log('SHA-256: ' + sha);
    const parts = Math.max(1, Math.ceil(f.size / PART));
    const tag = 't-' + Date.now().toString(36);
    let r = await fetch(`https://api.github.com/repos/${R()}/releases`, { method: 'POST', headers: H(), body: JSON.stringify({ tag_name: tag, name: f.name, body: 'file transfer', target_commitish: undefined }) });
    if (!r.ok) throw new Error('create release ' + r.status + ' ' + await r.text());
    const rel = await r.json(); const up = rel.upload_url.replace(/\{.*$/, '');
    const manifest = { version: 1, name: f.name, size: f.size, sha256: sha, part_size: PART, parts: [] };
    const CONC = 3, loaded = new Array(parts).fill(0); let next = 0, doneN = 0;
    const tick = () => { p.max = f.size; p.value = loaded.reduce((s, x) => s + x, 0); };
    log(`رفع ${parts} جزء، ${Math.min(CONC, parts)} في نفس الوقت`);
    const worker = async () => {
      for (;;) {
        const i = next++; if (i >= parts) return;
        const blob = f.slice(i * PART, Math.min(f.size, (i + 1) * PART));
        const name = parts === 1 ? f.name.replace(/[^\w.\-]+/g, '_') : `part${String(i + 1).padStart(4, '0')}`;
        for (let t = 1; ; t++) {
          try { await xhrUpload(`${up}?name=${encodeURIComponent(name)}`, blob, n => { loaded[i] = n; tick(); }); break; }
          catch (e) { loaded[i] = 0; if (t >= 3) throw e; log('إعادة محاولة جزء ' + (i + 1)); await new Promise(r => setTimeout(r, 2000 * t)); }
        }
        manifest.parts[i] = { index: i + 1, asset: name, size: blob.size }; log(`خلص جزء ${i + 1} (${++doneN}/${parts})`);
      }
    };
    p.max = f.size; p.value = 0;
    await Promise.all(Array.from({ length: Math.min(CONC, parts) }, worker));
    await xhrUpload(`${up}?name=manifest.json`, new Blob([JSON.stringify(manifest, null, 1)], { type: 'application/json' }), () => {});
    const link = location.origin + location.pathname + '?repo=' + R() + '&t=' + tag;
    log('تم. لينك المشاركة (أي حد يقدر ينزّل منه):\n' + link); try { await navigator.clipboard.writeText(link); log('اتنسخ'); } catch (e) {} refresh();
  } catch (e) { log('فشل: ' + e.message); } finally { $('send').disabled = false; }
};

async function api(path) { const r = await fetch('https://api.github.com' + path, { headers: H() }); if (!r.ok) throw new Error(r.status); return r.json(); }
async function getAsset(id) {
  const r = await fetch(`https://api.github.com/repos/${R()}/releases/assets/${id}`, { headers: { ...H(), Accept: 'application/octet-stream' } });
  if (!r.ok) throw new Error('asset ' + r.status); return r;
}
async function refresh() {
  const list = $('list'); list.textContent = '';
  try {
    const rels = await api(`/repos/${R()}/releases?per_page=30`);
    for (const rel of rels) {
      const m = rel.assets.find(a => a.name === 'manifest.json'); if (!m) continue;
      const row = document.createElement('div'); row.className = 'row';
      const label = document.createElement('span'); label.textContent = `${rel.name} (${mb(rel.assets.filter(a => a !== m).reduce((s, a) => s + a.size, 0))})`;
      const b = document.createElement('button'); b.textContent = 'تحميل';
      b.onclick = () => download(rel, b);
      const sh = document.createElement('button'); sh.textContent = 'لينك'; sh.onclick = async () => { const l = location.origin + location.pathname + '?repo=' + R() + '&t=' + rel.tag_name; try { await navigator.clipboard.writeText(l); } catch (e) {} prompt('لينك المشاركة', l); };
      row.append(label, sh, b); list.append(row);
    }
    if (!list.children.length) list.textContent = 'مفيش ملفات';
  } catch (e) { list.textContent = 'خطأ: ' + e.message; }
}
$('refresh').onclick = refresh;

async function download(rel, btn) {
  btn.disabled = true; const old = btn.textContent;
  try {
    const m = await (await getAsset(rel.assets.find(a => a.name === 'manifest.json').id)).json();
    const sha = Sha256(); const chunks = []; let w = null, total = 0;
    if (window.showSaveFilePicker) w = await (await window.showSaveFilePicker({ suggestedName: m.name })).createWritable();
    for (const part of m.parts) {
      const asset = rel.assets.find(a => a.name === part.asset); if (!asset) throw new Error('جزء ناقص ' + part.asset);
      const r = await getAsset(asset.id), rd = r.body.getReader(); let got = 0;
      for (;;) {
        const { done, value } = await rd.read(); if (done) break;
        sha.update(value); got += value.length; total += value.length;
        if (w) await w.write(value); else chunks.push(value);
        btn.textContent = `${Math.round(total / m.size * 100)}%`;
      }
      if (got !== part.size) throw new Error('حجم الجزء غلط ' + part.asset);
    }
    if (total !== m.size || sha.hex() !== m.sha256) { if (w) await w.abort(); throw new Error('الهاش مش مطابق، الملف تالف'); }
    if (w) await w.close(); else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(chunks)); a.download = m.name; a.click();
    }
    btn.textContent = 'تم وتم التحقق';
  } catch (e) { alert('فشل: ' + e.message); btn.textContent = old; }
  btn.disabled = false;
}
refresh();

if (qs.get('t')) {
  $('setup').hidden = true; document.querySelectorAll('.card').forEach(c => { if (c.id !== 'one') c.hidden = true; });
  const one = $('one'); one.hidden = false; one.textContent = 'جاري التحميل...';
  api(`/repos/${R()}/releases/tags/${encodeURIComponent(qs.get('t'))}`).then(rel => {
    one.textContent = ''; const m = rel.assets.find(a => a.name === 'manifest.json');
    const t = document.createElement('div'); t.textContent = rel.name; one.append(t);
    const b = document.createElement('button'); b.textContent = 'تحميل'; b.onclick = () => download(rel, b); one.append(b);
    if (!m) { const s = document.createElement('div'); s.className = 'small'; s.textContent = 'الرفع لسه شغال أو ناقص'; one.append(s); }
  }).catch(e => one.textContent = 'مش لاقي الملف: ' + e.message);
}

/* /train/bench — compare image models on the same numbered prompt list */
const $ = id => document.getElementById(id);
const LS = {
  get(k, d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} }
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const pad3 = n => String(n).padStart(3, '0');
async function timedFetch(url, opt, ms){
  ms = ms || 120000;
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try{ return await fetch(url, Object.assign({}, opt || {}, { signal: ac.signal })); }
  catch(e){
    if (e && (e.name === 'AbortError' || /abort/i.test(String(e.message)))) throw new Error('انتهى الوقت · ' + Math.round(ms/1000) + ' ثانية ومفيش رد من السيرفر');
    throw e;
  }
  finally{ clearTimeout(t); }
}

/* ---------- providers (order = run order; Gemini never first) ---------- */
const PROVS = [
  { id:'cf',     name:'Cloudflare', model:'@cf/black-forest-labs/flux-1-schnell', tag:'Cloudflare · flux-1-schnell', free:false,
    note:'مجاني على حسابك · من غير علامة مائية · مش محتاج مفتاح' },
  { id:'hf',     name:'Hugging Face', model:'black-forest-labs/FLUX.1-schnell', tag:'Hugging Face · FLUX.1-schnell', free:false,
    note:'بمفتاح HF · من غير علامة مائية' },
  { id:'poll',   name:'Pollinations', model:'flux', tag:'Pollinations (مجاني · بعلامة مائية)', free:true,
    note:'مفيش مفتاح · بعلامة مائية · صورة كل ٤٥ ثانية من نفس الشبكة' },
  { id:'gemini', name:'Gemini', model:'gemini-3.1-flash-image', tag:'Gemini · flash-image', free:false,
    note:'رصيد الصور المجاني بيخلص بسرعة · بيتجرّب آخر واحد' }
];
const P = id => PROVS.find(p => p.id === id) || { id, tag:id };

/* ---------- state ---------- */
const DEF = () => ({ prompts:[], sections:[], provs:['cf'], results:{}, running:false, lastPoll:0, gap:3000, filter:'all', savedAt:0 });
let S = DEF();

/* ---------- IndexedDB ---------- */
let _db = null;
function dbOpen(){
  return new Promise((res, rej) => {
    const r = indexedDB.open('bench1', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
      if (!d.objectStoreNames.contains('img')) d.createObjectStore('img');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function db(){ if (_db) return _db; _db = await dbOpen(); return _db; }
function req(r){ return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function mget(k){ const d = await db(); return req(d.transaction('meta','readonly').objectStore('meta').get(k)); }
async function mput(k,v){ const d = await db(); const t = d.transaction('meta','readwrite'); t.objectStore('meta').put(v,k);
  return new Promise((res, rej) => { t.oncomplete = () => res(1); t.onerror = () => rej(t.error); }); }
async function iget(k){ const d = await db(); return req(d.transaction('img','readonly').objectStore('img').get(k)); }
async function iput(k,v){ const d = await db(); const t = d.transaction('img','readwrite'); t.objectStore('img').put(v,k);
  return new Promise((res, rej) => { t.oncomplete = () => res(1); t.onerror = () => rej(t.error); }); }
async function idel(k){ const d = await db(); const t = d.transaction('img','readwrite'); t.objectStore('img').delete(k);
  return new Promise((res, rej) => { t.oncomplete = () => res(1); t.onerror = () => rej(t.error); }); }
async function ikeys(){ const d = await db(); return req(d.transaction('img','readonly').objectStore('img').getAllKeys()); }
async function saveS(){ S.savedAt = Date.now(); try{ await mput('state', JSON.parse(JSON.stringify(S))); }catch(e){} }

/* ---------- list parsing ---------- */
const digit = ch => { const i = '٠١٢٣٤٥٦٧٨٩'.indexOf(ch); return i >= 0 ? String(i) : ch; };
const num = s => Number(String(s).split('').map(digit).join('')) || 0;

function parseList(text){
  const lines = String(text || '').split(/\r?\n/);
  const prompts = [], sections = [];
  let cur = null, ignored = 0;
  for (const raw of lines){
    const line = raw.replace(/[\u200B-\u200F\uFEFF\u00A0]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!line) continue;
    if (/^(?:القسم|Section)/.test(line)){
      cur = { title: line, from: null, to: null, nums: [] };
      const rng = line.match(/([0-9٠-٩]+)\s*[-–—]\s*([0-9٠-٩]+)/);
      if (rng){ cur.from = num(rng[1]); cur.to = num(rng[2]); }
      sections.push(cur);
      continue;
    }
    const pm = line.match(/^([0-9٠-٩]{1,3})\s*[.)\-–—:]\s*(.+)$/);
    if (pm){
      const n = num(pm[1]), txt = pm[2].trim();
      if (n > 0 && txt.length > 3 && !prompts.some(p => p.n === n)){
        prompts.push({ n, text: txt, sec: cur ? sections.length - 1 : -1 });
        if (cur) cur.nums.push(n);
        continue;
      }
    }
    ignored++;
  }
  prompts.sort((a, b) => a.n - b.n);
  sections.forEach(s => { if (s.nums.length){ s.from = Math.min.apply(null, s.nums); s.to = Math.max.apply(null, s.nums); } });
  return { prompts, sections, ignored };
}

/* ---------- generation ---------- */
async function genHF(prompt){
  const t = (LS.get('hf_key','') || '').trim();
  if (!t) throw new Error('مفيش مفتاح Hugging Face — حطه في الخانة فوق');
  const r = await timedFetch('https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell', {
    method:'POST', headers:{ 'Authorization':'Bearer ' + t, 'Content-Type':'application/json' },
    body: JSON.stringify({ inputs: String(prompt).slice(0,900), parameters:{ width:1024, height:640 } })
  });
  const ct = r.headers.get('content-type') || '';
  if (!r.ok || ct.indexOf('image/') !== 0){
    const txt = await r.text().catch(() => '');
    let m = txt;
    try{ const j = JSON.parse(txt); m = (j.error && (j.error.message || j.error)) || j.message || txt; }catch(e){}
    const s = String(m);
    if (r.status === 403 || /insufficient permission|authentication method/i.test(s))
      throw new Error('HF 403 · التوكن مالوش إذن ينادي موديلات الصور · اعمل توكن Fine-grained وفعّل "Make calls to Inference Providers"');
    if (r.status === 401) throw new Error('HF 401 · المفتاح غلط أو مش متفعّل');
    throw new Error('HF ' + r.status + ' · ' + s.slice(0,150));
  }
  return { blob: await r.blob(), model:'Hugging Face · FLUX.1-schnell', free:false };
}

async function genCF(prompt){
  const r = await timedFetch('https://maytark-ai.maytark.workers.dev/api/image', {
    method:'POST', headers:{ 'Content-Type':'application/json' },
    body: JSON.stringify({ prompt: String(prompt).slice(0,900) })
  }, 180000);
  const j = await r.json().catch(() => ({}));
  if (r.status === 429 || j.code === 'AI_DAILY_LIMIT')
    throw new Error('Cloudflare: خلص رصيد Workers AI المجاني النهاردة (10,000 Neurons) · بيتجدد 00:00 UTC');
  if (!r.ok || !j.ok || !j.image)
    throw new Error('Cloudflare ' + r.status + ' · ' + String(j.error || 'مفيش صورة رجعت').replace(/\s+/g,' ').slice(0,150));
  let blob;
  try{ blob = await (await fetch(j.image)).blob(); }
  catch(e){ throw new Error('Cloudflare: الصورة رجعت بس مش قادر أقراها'); }
  const m = String(j.model || '@cf/black-forest-labs/flux-1-schnell').replace('@cf/','');
  return { blob, model:'Cloudflare · ' + m, free:false };
}

async function genPoll(prompt){
  const seed = Math.floor(Math.random() * 1000000);
  const u = 'https://image.pollinations.ai/prompt/' + encodeURIComponent(String(prompt).slice(0,900)) +
    '?width=1024&height=640&nologo=true&referrer=maytark9-web.github.io&seed=' + seed;
  const r = await timedFetch(u, { cache:'no-store' }, 150000);
  const ct = r.headers.get('content-type') || '';
  if (ct.indexOf('image/') !== 0){
    const txt = await r.text().catch(() => '');
    throw new Error('Pollinations ' + r.status + ' · ' + String(txt).replace(/\s+/g,' ').slice(0,150));
  }
  return { blob: await r.blob(), model:'Pollinations · flux (مجاني · بعلامة مائية)', free:true };
}

async function genGem(prompt){
  const keys = LS.get('ai_keys', {}) || {};
  const key = (keys.gemini || '').trim();
  if (!key) throw new Error('مفيش مفتاح Gemini');
  const models = ['gemini-3.1-flash-image', 'gemini-3-pro-image'];
  let last = null;
  for (const m of models){
    try{
      const r = await timedFetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(m) + ':generateContent?key=' + encodeURIComponent(key), {
        method:'POST', headers:{ 'Content-Type':'application/json' },
        body: JSON.stringify({ contents:[{ role:'user', parts:[{ text:String(prompt) }] }], generationConfig:{ responseModalities:['TEXT','IMAGE'] } })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok){
        const e = ((j.error || {}).message) || ('HTTP ' + r.status);
        last = new Error('Gemini ' + r.status + ' · ' + String(e).slice(0,150));
        continue;
      }
      const parts = ((((j.candidates || [])[0] || {}).content) || {}).parts || [];
      const p = parts.find(x => x.inlineData && x.inlineData.data);
      if (!p){ last = new Error('Gemini رد من غير صورة: ' + parts.map(x => x.text || '').join(' ').slice(0,100)); continue; }
      const bin = atob(p.inlineData.data);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      return { blob: new Blob([u8], { type: p.inlineData.mimeType || 'image/png' }), model:'Gemini · ' + m, free:false };
    }catch(e){ last = e; }
  }
  throw last || new Error('Gemini فشل');
}

/* ---------- keys ---------- */
function paintKeys(){
  const hf = (LS.get('hf_key','') || '').trim();
  const g = ((LS.get('ai_keys', {}) || {}).gemini || '').trim();
  $('hfkey').value = hf;
  $('gkey').value = g;
  $('keystate').innerHTML = 'HF: ' + (hf ? '<span class="ok">مفتاح موجود</span>' : '<span class="bad">مفيش مفتاح — Cloudflare بيشتغل من غير مفتاح، Pollinations اختياري</span>') +
    ' · Gemini: ' + (g ? '<span class="ok">مفتاح موجود</span>' : 'مفيش مفتاح') +
    ' · Cloudflare: <span class="ok">مش محتاج مفتاح</span>';
}

/* ---------- providers UI ---------- */
function paintProvs(){
  const box = $('provs');
  box.innerHTML = '';
  PROVS.forEach(p => {
    const on = S.provs.indexOf(p.id) >= 0;
    const d = document.createElement('div');
    d.className = 'prov' + (on ? '' : ' off');
    d.innerHTML = '<div class="prow"><input type="checkbox" id="pv_' + p.id + '" ' + (on ? 'checked' : '') + '>' +
      '<span class="pname">' + esc(p.name) + '</span></div><div class="psub">' + esc(p.note) + '</div>';
    d.querySelector('input').onchange = e => {
      if (e.target.checked){ if (S.provs.indexOf(p.id) < 0) S.provs.push(p.id); }
      else S.provs = S.provs.filter(x => x !== p.id);
      S.provs.sort((a, b) => PROVS.findIndex(x => x.id === a) - PROVS.findIndex(x => x.id === b));
      saveS(); paintProvs(); paintProg(); renderGrid();
    };
    box.appendChild(d);
  });
}

/* ---------- sections / filter ---------- */
function paintSections(){
  const c = $('secfilter');
  c.innerHTML = '';
  const mk = (label, val, title) => {
    const b = document.createElement('div');
    b.className = 'chip' + (S.filter === val ? ' on' : '');
    b.textContent = label;
    if (title) b.title = title;
    b.onclick = () => { S.filter = val; saveS(); paintSections(); renderGrid(); };
    c.appendChild(b);
  };
  mk('الكل', 'all');
  S.sections.forEach((s, i) => { if (s.nums.length) mk((s.from || '?') + '-' + (s.to || '?'), i, s.title); });
  const s2 = $('secs');
  s2.innerHTML = '';
  S.sections.forEach(s => {
    if (!s.nums.length) return;
    const b = document.createElement('div');
    b.className = 'chip';
    b.textContent = (s.from || '?') + '-' + (s.to || '?');
    b.title = s.title;
    s2.appendChild(b);
  });
}

/* ---------- grid ---------- */
let urls = [], cmpUrls = [];
let gridTimer = null, gridAt = 0;
function renderGridSoon(){
  if (gridTimer) return;
  const left = 4000 - (Date.now() - gridAt);
  if (left <= 0){ gridAt = Date.now(); renderGrid(); return; }
  gridTimer = setTimeout(() => { gridTimer = null; gridAt = Date.now(); renderGrid(); }, left);
}
function clearUrls(){ urls.forEach(u => { try{ URL.revokeObjectURL(u); }catch(e){} }); urls = []; }

async function renderGrid(){
  clearUrls();
  const g = $('grid');
  const list = S.prompts.filter(p => S.filter === 'all' || p.sec === S.filter);
  g.innerHTML = '';
  let shown = 0;
  for (const p of list){
    for (const pid of S.provs){
      const k = p.n + '|' + pid, r = S.results[k];
      const d = document.createElement('div');
      shown++;
      if (r && r.st === 'ok'){
        const b = await iget(k);
        if (b && b.blob){
          const u = URL.createObjectURL(b.blob);
          urls.push(u);
          d.className = 'tile';
          d.innerHTML = '<img class="ph" src="' + u + '" alt=""><div class="n">' + p.n + '</div><div class="m">' + esc(r.model || P(pid).tag) + '</div>';
          d.onclick = () => openLB(u, '#' + p.n + ' · ' + (r.model || P(pid).tag));
        } else {
          d.className = 'tile bad';
          d.innerHTML = '<div class="n">' + p.n + '</div><div class="err">الصورة مش متخزنة في المتصفح</div>';
        }
      } else if (r && r.st === 'err'){
        d.className = 'tile bad';
        d.innerHTML = '<div class="n">' + p.n + '</div><div class="err">' + esc(P(pid).tag) + '<br>' + esc(r.err || 'فشل') + '</div>';
      } else {
        d.className = 'tile';
        d.innerHTML = '<div class="n">' + p.n + '</div><div class="m" style="color:#8a938f">' + esc(P(pid).tag) + ' · لسه</div>';
      }
      g.appendChild(d);
    }
  }
  $('gridinfo').textContent = shown ? (list.length + ' وصف × ' + S.provs.length + ' موديل = ' + shown + ' خانه') : 'مفيش حاجة معروضة.';
}

function openLB(u, t){ $('lbimg').src = u; $('lbt').textContent = t; $('lb').classList.add('on'); }
$('lb').onclick = () => { $('lb').classList.remove('on'); $('lbimg').src = ''; };

/* ---------- progress ---------- */
function counts(){
  let ok = 0, err = 0, pend = 0;
  const fails = [];
  for (const p of S.prompts) for (const pid of S.provs){
    const r = S.results[p.n + '|' + pid];
    if (!r || r.st === 'pending'){ pend++; continue; }
    if (r.st === 'ok') ok++; else { err++; fails.push({ n:p.n, pid, err:r.err || '' }); }
  }
  return { ok, err, pend, fails, total: S.prompts.length * S.provs.length };
}
function paintProg(){
  const c = counts();
  $('barin').style.width = c.total ? (100 * (c.ok + c.err) / c.total) + '%' : '0';
  $('progline').textContent = 'خلص ' + (c.ok + c.err) + ' من ' + c.total + ' · نجح ' + c.ok + ' · فشل ' + c.err + (c.pend ? ' · فاضل ' + c.pend : '');
  const pollLeft = countPollLeft();
  const otherLeft = c.pend - pollLeft;
  const secs = pollLeft * 46 + otherLeft * ((S.gap || 3000) / 1000);
  $('etaline').textContent = c.pend ? ('الوقت الباقي تقريبًا ' + Math.ceil(secs / 60) + ' دقيقة') : '';
  const f = $('fails');
  f.innerHTML = '';
  c.fails.slice(0, 12).forEach(x => {
    const d = document.createElement('div');
    d.className = 'failrow';
    d.textContent = '#' + x.n + ' · ' + P(x.pid).tag + ' — ' + x.err;
    f.appendChild(d);
  });
  if (c.fails.length > 12){
    const d = document.createElement('div');
    d.className = 'failrow';
    d.textContent = 'و' + (c.fails.length - 12) + ' فشل كمان · كلهم في zip/manifest';
    f.appendChild(d);
  }
}
function countPollLeft(){
  let n = 0;
  for (const p of S.prompts){
    const r = S.results[p.n + '|poll'];
    if (S.provs.indexOf('poll') >= 0 && (!r || r.st === 'pending')) n++;
  }
  return n;
}

/* ---------- run engine ---------- */
function nextJob(){
  for (const p of S.prompts) for (const pid of S.provs){
    const r = S.results[p.n + '|' + pid];
    if (!r || r.st === 'pending') return { p, pid };
  }
  return null;
}
async function pollGate(){
  const wait = 46000 - (Date.now() - (S.lastPoll || 0));
  if (wait > 0 && wait < 46000){
    $('etaline').textContent = 'مستني ' + Math.ceil(wait / 1000) + ' ثانية لحد ما Pollinations تسمح بصورة تانية…';
    await sleep(wait);
  }
  S.lastPoll = Date.now();
  await saveS();
}
async function one(pid, text){
  if (pid === 'poll'){
    try{ return await genPoll(text); }
    catch(e){
      if (/FREE_LIMIT|45 second|429|rate|limit/i.test(String(e && e.message || e))){
        S.lastPoll = Date.now(); await saveS();
        await sleep(47000);
        const out = await genPoll(text);
        S.lastPoll = Date.now();
        return out;
      }
      throw e;
    }
  }
  if (pid === 'cf') return genCF(text);
  if (pid === 'hf') return genHF(text);
  return genGem(text);
}
async function run(){
  if (!S.prompts.length){ $('parseinfo').textContent = 'اقرا القايمة الأول.'; return; }
  if (!S.provs.length){ $('parseinfo').textContent = 'اختار موديل واحد على الأقل.'; return; }
  S.running = true;
  S.gap = Number($('gap').value) || 3000;
  $('start').disabled = true;
  $('stop').style.display = 'inline-block';
  await saveS();
  try{
  while (S.running){
    const job = nextJob();
    if (!job) break;
    const key = job.p.n + '|' + job.pid;
    S.results[key] = { st:'pending', ts:Date.now() };
    await saveS();
    try{
      if (job.pid === 'poll') await pollGate();
      $('etaline').textContent = 'بيرسم #' + job.p.n + ' على ' + P(job.pid).tag + '…';
      const out = await one(job.pid, job.p.text);
      if (job.pid === 'poll') S.lastPoll = Date.now();
      await iput(key, { blob: out.blob, n: job.p.n, prov: job.pid, model: out.model, ts: Date.now() });
      S.results[key] = { st:'ok', model: out.model, ts: Date.now() };
    }catch(e){
      S.results[key] = { st:'err', err:String(e && e.message || e).replace(/\s+/g,' ').slice(0,220), ts: Date.now() };
    }
    await saveS();
    paintProg();
    renderGridSoon();
    if (S.running) await sleep(S.gap);
  }
  }catch(e){
    $('parseinfo').textContent = 'الاختبار وقف بسبب خطأ: ' + String(e && e.message || e).slice(0,160) + ' · اضغط ابدأ تاني وهيكمّل من اللي خلص.';
  }
  S.running = false;
  $('start').disabled = false;
  $('stop').style.display = 'none';
  await saveS();
  paintProg();
  renderGrid();
}

/* ---------- compare ---------- */
async function compare(){
  const n = Number($('cmpn').value);
  const box = $('cmp');
  box.innerHTML = '';
  cmpUrls.forEach(u => { try{ URL.revokeObjectURL(u); }catch(e){} });
  cmpUrls = [];
  if (!n){ box.innerHTML = '<div class="hint">اكتب رقم وصف.</div>'; return; }
  const p = S.prompts.find(x => x.n === n);
  for (const pid of PROVS.map(x => x.id)){
    const r = S.results[n + '|' + pid];
    const d = document.createElement('div');
    d.className = 'col';
    if (r && r.st === 'ok'){
      const b = await iget(n + '|' + pid);
      const u = b && b.blob ? URL.createObjectURL(b.blob) : '';
      if (u) cmpUrls.push(u);
      d.innerHTML = (u ? '<img src="' + u + '" alt="">' : '') + '<div class="cm"><b>' + esc(r.model || P(pid).tag) + '</b></div>';
      if (u) d.onclick = () => openLB(u, '#' + n + ' · ' + (r.model || P(pid).tag));
    } else if (r && r.st === 'err'){
      d.innerHTML = '<div class="cm"><b>' + esc(P(pid).tag) + '</b><br><span class="bad">' + esc(r.err || 'فشل') + '</span></div>';
    } else {
      d.innerHTML = '<div class="cm" style="color:#8a938f">' + esc(P(pid).tag) + ' · مفيش نتيجة للوصف ده</div>';
    }
    box.appendChild(d);
  }
  if (p){
    const t = document.createElement('div');
    t.className = 'hint';
    t.style.gridColumn = '1/-1';
    t.textContent = '#' + n + ': ' + p.text;
    box.appendChild(t);
  }
}

/* ---------- export ---------- */
function download(blob, name){
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
function loadImg(src){
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
}
function drawCover(x, im, px, py, w, h){
  const s = Math.max(w / im.width, h / im.height);
  const dw = im.width * s, dh = im.height * s;
  x.save(); x.beginPath(); x.rect(px, py, w, h); x.clip();
  x.drawImage(im, px + (w - dw) / 2, py + (h - dh) / 2, dw, dh);
  x.restore();
}
async function sheetFor(pid){
  const items = [];
  for (const p of S.prompts){
    const r = S.results[p.n + '|' + pid];
    if (r && r.st === 'ok') items.push({ n:p.n, model:r.model || P(pid).tag, key:p.n + '|' + pid });
  }
  if (!items.length) return null;
  const cols = 5, tw = 340, th = 212, lh = 40, pad = 14, head = 62;
  const rows = Math.ceil(items.length / cols);
  const c = document.createElement('canvas');
  c.width = pad + cols * (tw + pad);
  c.height = head + rows * (th + lh + pad);
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#075E54'; x.font = 'bold 26px system-ui'; x.textAlign = 'right'; x.direction = 'rtl';
  x.fillText(P(pid).free ? (P(pid).tag + ' — نتائج مجانية بعلامة مائية') : P(pid).tag, c.width - pad, 40);
  for (let i = 0; i < items.length; i++){
    const it = items[i];
    const col = i % cols, row = Math.floor(i / cols);
    const px = pad + col * (tw + pad), py = head + row * (th + lh + pad);
    const b = await iget(it.key);
    if (b && b.blob){
      const u = URL.createObjectURL(b.blob);
      try{ const im = await loadImg(u); drawCover(x, im, px, py, tw, th); }catch(e){}
      URL.revokeObjectURL(u);
    }
    x.fillStyle = '#111'; x.font = 'bold 17px system-ui'; x.textAlign = 'left'; x.direction = 'ltr';
    x.fillText('#' + it.n, px, py + th + 22);
    x.fillStyle = '#666'; x.font = '12px system-ui';
    x.fillText(String(it.model).slice(0, 46), px, py + th + 37);
  }
  return await new Promise(res => c.toBlob(res, 'image/png'));
}
async function sheetAll(){
  $('expinfo').textContent = 'بجهز اللوحات…';
  let made = 0;
  for (const pid of PROVS.map(x => x.id)){
    if (!S.provs.includes(pid) && !Object.keys(S.results).some(k => k.endsWith('|' + pid))) continue;
    const b = await sheetFor(pid);
    if (b){ download(b, 'bench-' + pid + '-sheet.png'); made++; }
  }
  $('expinfo').textContent = made ? ('نزّلت ' + made + ' لوحة.') : 'مفيش نتائج ناجحة تتصدّر.';
}

const CRC_T = (() => { const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++){ let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; }
  return t; })();
function crc32(u8){ let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zipStore(files){
  const enc = new TextEncoder(), parts = [], central = [];
  let off = 0, csize = 0;
  const d = new Date();
  const dt = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const tm = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  for (const f of files){
    const name = enc.encode(f.name), crc = crc32(f.u8), len = f.u8.length;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, tm, true); lh.setUint16(12, dt, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, len, true); lh.setUint32(22, len, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, f.u8);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 0, true); ch.setUint16(12, tm, true); ch.setUint16(14, dt, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, len, true); ch.setUint32(24, len, true); ch.setUint16(28, name.length, true);
    ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), name);
    csize += 46 + name.length;
    off += 30 + name.length + len;
  }
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true); eocd.setUint16(8, files.length, true); eocd.setUint16(10, files.length, true);
  eocd.setUint32(12, csize, true); eocd.setUint32(16, off, true);
  return new Blob(parts.concat(central, [new Uint8Array(eocd.buffer)]), { type:'application/zip' });
}
function extOf(mime){ mime = String(mime || ''); return mime.indexOf('jpeg') >= 0 ? 'jpg' : mime.indexOf('webp') >= 0 ? 'webp' : 'png'; }
function manifestRows(){
  const rows = [];
  for (const p of S.prompts) for (const pid of S.provs){
    const r = S.results[p.n + '|' + pid];
    const sec = S.sections[p.sec];
    rows.push({
      prompt: p.n, section: sec ? (sec.from + '-' + sec.to) : '', provider: pid,
      model: (r && r.model) || P(pid).tag, status: r ? r.st : 'missing',
      error: (r && r.err) || '',
      freetier_watermarked: P(pid).free ? 'yes' : 'no',
      prompt_text: p.text
    });
  }
  return rows;
}
function csvOf(rows){
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const head = ['prompt','section','provider','model','file','status','error','freetier_watermarked','prompt_text'];
  const lines = [head.join(',')];
  rows.forEach(r => lines.push([r.prompt, r.section, r.provider, r.model, r.file || '', r.status, r.error, r.freetier_watermarked, r.prompt_text].map(q).join(',')));
  return '\ufeff' + lines.join('\r\n');
}
async function makeZip(){
  $('expinfo').textContent = 'بجهز الملف…';
  const rows = manifestRows(), files = [];
  for (const r of rows){
    const key = r.prompt + '|' + r.provider;
    const b = await iget(key);
    if (!b || !b.blob) continue;
    const ext = extOf(b.blob.type);
    r.file = pad3(r.prompt) + '-' + r.provider + '.' + ext;
    const u8 = new Uint8Array(await b.blob.arrayBuffer());
    files.push({ name: r.file, u8 });
  }
  files.push({ name:'manifest.csv', u8: new TextEncoder().encode(csvOf(rows)) });
  files.push({ name:'manifest.json', u8: new TextEncoder().encode(JSON.stringify({ made:new Date().toISOString(), note:'Pollinations rows are the free watermarked fallback', rows }, null, 1)) });
  if (!files.length) { $('expinfo').textContent = 'مفيش نتائج.'; return; }
  download(zipStore(files), 'bench-' + Date.now() + '.zip');
  $('expinfo').textContent = 'نزّلت ' + files.length + ' ملف جوه الـ zip (منهم manifest).';
}

/* ---------- keys test ---------- */
async function testHF(){
  const t = (LS.get('hf_key','') || '').trim();
  if (!t){ $('hfstat').innerHTML = '<span class="bad">مفيش مفتاح</span>'; return; }
  $('hfstat').textContent = 'بختبر…';
  try{
    const r = await timedFetch('https://huggingface.co/api/whoami-v2', { headers:{ Authorization:'Bearer ' + t } }, 20000);
    if (r.ok){ const j = await r.json(); $('hfstat').innerHTML = '<span class="ok">شغال · ' + esc(j.name || '') + '</span>'; }
    else $('hfstat').innerHTML = '<span class="bad">' + r.status + ' · مفتاح مرفوض</span>';
  }catch(e){ $('hfstat').innerHTML = '<span class="bad">' + esc(String(e.message || e).slice(0,60)) + '</span>'; }
}
async function testGem(){
  const keys = LS.get('ai_keys', {}) || {};
  const k = (keys.gemini || '').trim();
  if (!k){ $('gstat').innerHTML = '<span class="bad">مفيش مفتاح</span>'; return; }
  $('gstat').textContent = 'بختبر…';
  try{
    const r = await timedFetch('https://generativelanguage.googleapis.com/v1beta/models?key=' + encodeURIComponent(k), {}, 20000);
    const j = await r.json().catch(() => ({}));
    if (r.ok) $('gstat').innerHTML = '<span class="ok">شغال · ' + ((j.models || []).length) + ' موديل</span>';
    else $('gstat').innerHTML = '<span class="bad">' + r.status + ' · ' + esc((((j.error || {}).message) || 'مرفوض').slice(0,70)) + '</span>';
  }catch(e){ $('gstat').innerHTML = '<span class="bad">' + esc(String(e.message || e).slice(0,60)) + '</span>'; }
}

/* ---------- wiring ---------- */
$('hfkey').onchange = e => { LS.set('hf_key', e.target.value.trim()); paintKeys(); };
$('gkey').onchange = e => { const k = LS.get('ai_keys', {}) || {}; k.gemini = e.target.value.trim(); LS.set('ai_keys', k); paintKeys(); };
$('hftest').onclick = testHF;
$('gtest').onclick = testGem;

$('parse').onclick = () => {
  const r = parseList($('list').value);
  S.prompts = r.prompts; S.sections = r.sections; S.filter = 'all'; S.listText = $('list').value;
  S.results = {}; S.lastPoll = 0;
  saveS();
  $('parseinfo').textContent = 'قرأت ' + r.prompts.length + ' وصف في ' + r.sections.length + ' قسم' + (r.ignored ? ' · تجاهلت ' + r.ignored + ' سطر مش مرقّم' : '') + ' · النتائج القديمة اتمسحت.';
  paintSections(); paintProg(); renderGrid();
};
$('load100').onclick = () => {
  if (!window.LIST100){ $('parseinfo').textContent = 'القايمة الجاهزة مش موجودة.'; return; }
  $('list').value = window.LIST100;
  $('parse').click();
};
$('clearlist').onclick = () => { $('list').value = ''; };
$('gap').onchange = e => { S.gap = Number(e.target.value) || 3000; saveS(); paintProg(); };
$('start').onclick = run;
$('stop').onclick = () => { S.running = false; };
$('cmpgo').onclick = compare;
$('cmpn').onkeydown = e => { if (e.key === 'Enter') compare(); };
$('sheetall').onclick = sheetAll;
$('zip').onclick = makeZip;
$('csv').onclick = () => {
  const rows = manifestRows();
  download(new Blob([csvOf(rows)], { type:'text/csv' }), 'bench-manifest.csv');
};
$('wipe').onclick = async () => {
  if (!confirm('امسح كل النتائج؟ الصور هتتمسح من المتصفح.')) return;
  const ks = await ikeys();
  for (const k of ks) await idel(k);
  S.results = {}; S.lastPoll = 0; await saveS();
  paintProg(); renderGrid();
};

/* ---------- boot ---------- */
(async () => {
  paintKeys();
  const saved = await mget('state');
  if (saved && saved.prompts && saved.prompts.length){
    S = Object.assign(DEF(), saved);
    S.running = false;
    if (S.listText) $('list').value = S.listText;
  }
  if (S.listText) $('list').value = S.listText;
  paintProvs(); paintSections(); paintProg();
  await renderGrid();
  $('gap').value = String(S.gap || 3000);
  if (Object.keys(S.results).length) $('parseinfo').textContent = 'رجعت النتائج المحفوظة من قبل · ' + S.prompts.length + ' وصف.';
})();

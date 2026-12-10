/* /train/bench — code benchmark: 6 axes, fixed tasks, real execution in a sandboxed iframe */
const CPROVS = [
  { id:'hf',     name:'Hugging Face', note:'موديل محادثة على مفتاحك' },
  { id:'gemini', name:'Gemini',       note:'نص · بيختار موديل flash متاح لوحده' }
];
let CS = { provs:['hf','gemini'], hfmodel:'Qwen/Qwen2.5-72B-Instruct', gemModel:'', results:{}, running:false,
           axisFilter:'all', taskFilter:null, pick:null };

/* ---------- storage (own db, so it never fights the image benchmark) ---------- */
let _cdb = null;
function cdbOpen(){
  return new Promise((res, rej) => {
    const r = indexedDB.open('bench-code', 1);
    r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('cmeta')) d.createObjectStore('cmeta'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function cdb(){ if (_cdb) return _cdb; _cdb = await cdbOpen(); return _cdb; }
async function cget(k){ const d = await cdb(); return new Promise((res, rej) => { const q = d.transaction('cmeta','readonly').objectStore('cmeta').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
async function cput(k,v){ const d = await cdb(); const t = d.transaction('cmeta','readwrite'); t.objectStore('cmeta').put(v,k);
  return new Promise((res, rej) => { t.oncomplete = () => res(1); t.onerror = () => rej(t.error); }); }
async function csave(){ try{ await cput('cstate', JSON.parse(JSON.stringify(CS))); }catch(e){} }

/* ---------- providers ---------- */
async function askHF(prompt){
  const t = (LS.get('hf_key','') || '').trim();
  if (!t) throw new Error('مفيش مفتاح Hugging Face — حطه في تبويب الصور فوق');
  const model = (CS.hfmodel || 'Qwen/Qwen2.5-72B-Instruct').trim();
  const r = await timedFetch('https://router.huggingface.co/v1/chat/completions', {
    method:'POST', headers:{ 'Authorization':'Bearer ' + t, 'Content-Type':'application/json' },
    body: JSON.stringify({ model, messages:[{ role:'user', content:prompt }], max_tokens:2000, temperature:0.2 })
  }, 180000);
  const txt = await r.text().catch(() => '');
  if (!r.ok) throw new Error('HF ' + r.status + ' · ' + String(txt).replace(/\s+/g,' ').slice(0,170));
  let j = {};
  try{ j = JSON.parse(txt); }catch(e){ throw new Error('HF رد مش JSON · ' + txt.slice(0,120)); }
  const out = (((j.choices || [])[0] || {}).message || {}).content || '';
  if (!out) throw new Error('HF رد فاضي · ' + JSON.stringify(j).slice(0,140));
  return { text:out, model:'HF · ' + model };
}
async function pickGemModel(key){
  if (CS.gemModel) return CS.gemModel;
  try{
    const r = await timedFetch('https://generativelanguage.googleapis.com/v1beta/models?key=' + encodeURIComponent(key), {}, 20000);
    const j = await r.json().catch(() => ({}));
    const list = (j.models || []).filter(m => (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0);
    const pick = list.find(m => /2\.5-flash$/i.test(m.name || '')) || list.find(m => /flash/i.test(m.name || '')) || list[0];
    if (pick && pick.name){ CS.gemModel = String(pick.name).replace(/^models\//,''); await csave(); return CS.gemModel; }
  }catch(e){}
  return 'gemini-2.5-flash';
}
async function askGem(prompt){
  const keys = LS.get('ai_keys', {}) || {};
  const k = (keys.gemini || '').trim();
  if (!k) throw new Error('مفيش مفتاح Gemini');
  const model = await pickGemModel(k);
  const r = await timedFetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(k), {
    method:'POST', headers:{ 'Content-Type':'application/json' },
    body: JSON.stringify({ contents:[{ role:'user', parts:[{ text:prompt }] }], generationConfig:{ temperature:0.2, maxOutputTokens:2048 } })
  }, 180000);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Gemini ' + r.status + ' · ' + String(((j.error || {}).message) || '').slice(0,170));
  const parts = ((((j.candidates || [])[0] || {}).content) || {}).parts || [];
  const out = parts.map(p => p.text || '').join('').trim();
  if (!out) throw new Error('Gemini رد فاضي');
  return { text:out, model:'Gemini · ' + model };
}
const ask = (pid, prompt) => pid === 'hf' ? askHF(prompt) : askGem(prompt);

/* ---------- code extraction ---------- */
function extractBlock(text, kind){
  const s = String(text || '');
  const re = new RegExp('```(?:' + (kind === 'html' ? 'html?' : 'js|javascript') + ')\\s*([\\s\\S]*?)```', 'i');
  const m = s.match(re);
  if (m) return m[1].trim();
  const any = s.match(/```[a-z]*\s*([\s\S]*?)```/i);
  if (any) return any[1].trim();
  return s.trim();
}

/* ---------- sandbox runner ----------
   One execution path only. The frame is sandbox="allow-scripts" with NO allow-same-origin, so the document
   gets an opaque origin: model code cannot touch this page's DOM, cookies or localStorage. On top of that:
   - a CSP meta inside the runner document: default-src 'none', no connect-src, no frame-src, no object-src;
   - a network shim installed BEFORE any model code, so fetch/XHR/WebSocket/sendBeacon are refused even if
     the CSP were ever dropped. One task (4a) gets a canned fetch for one URL so its test is deterministic
     and still leaves the machine: nothing in the runner can reach the real network. */
const RUNNER_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; font-src 'none'; media-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'";
const S_OPEN = '<scr' + 'ipt>', S_CLOSE = '</scr' + 'ipt>';

function runnerShim(netAllow){
  const allow = JSON.stringify(netAllow || '');
  return S_OPEN + '(function(){' +
    'window.__ls={};window.__lsW=0;window.__lsR=0;' +
    'var m={getItem:function(k){window.__lsR++;return (k in window.__ls)?window.__ls[k]:null},setItem:function(k,v){window.__lsW++;window.__ls[k]=String(v)},removeItem:function(k){delete window.__ls[k]},clear:function(){window.__ls={}},key:function(i){return Object.keys(window.__ls)[i]||null}};' +
    'try{Object.defineProperty(window,"localStorage",{value:m,configurable:true})}catch(e){}' +
    'window.__netBlocked=0;window.__allowUrl=' + allow + ';' +
    'var canned=[{id:1,title:"a"},{id:2,title:"b"}];' +
    'window.fetch=function(u){var url=String((u&&u.url)||u);' +
      'if(window.__allowUrl&&url.indexOf(window.__allowUrl)===0){return Promise.resolve(new Response(JSON.stringify(canned),{status:200,headers:{"Content-Type":"application/json"}}));}' +
      'window.__netBlocked++;return Promise.reject(new Error("الشبكة مقفولة جوه صندوق الاختبار"));};' +
    'var blk=function(n){return function(){window.__netBlocked++;throw new Error("الشبكة مقفولة جوه صندوق الاختبار: "+n)}};' +
    'window.XMLHttpRequest=blk("xhr");window.WebSocket=blk("ws");window.EventSource=blk("sse");' +
    'try{if(navigator&&navigator.sendBeacon)navigator.sendBeacon=function(){window.__netBlocked++;return false}}catch(e){}' +
    'window.onerror=function(msg){window.__err=String(msg)};' +
    'window.addEventListener("unhandledrejection",function(e){window.__err=String((e.reason&&e.reason.message)||e.reason)});' +
    '})();' + S_CLOSE;
}

function runnerPayload(id, opts){
  return S_OPEN + '(function(){setTimeout(function(){(async function(){' +
    'var out=[];' +
    'var T=async function(name,fn){try{var r=await fn();out.push({name:name,pass:!!(r&&r.pass),got:String(r&&r.got!==undefined?r.got:"").slice(0,180),want:String(r&&r.want!==undefined?r.want:"").slice(0,110)});}catch(e){out.push({name:name,pass:false,got:"threw: "+String((e&&e.message)||e).slice(0,180),want:""});}};' +
    'if(window.__err&&/SyntaxError|Unexpected token/i.test(window.__err)){out.push({name:"الكود بيتنفّذ",pass:false,got:String(window.__err).slice(0,150),want:""});}' +
    'var run=async function(){' + (opts.harness || '') + '\n};' +
    'try{await run();}catch(e){out.push({name:"الهارنس نفسه",pass:false,got:"threw: "+String((e&&e.message)||e).slice(0,160),want:""});}' +
    'parent.postMessage({bench:' + JSON.stringify(id) + ',results:out,err:window.__err||null,netBlocked:window.__netBlocked||0},"*");' +
    '})();},' + (opts.kind === 'html' ? 700 : 0) + ');})();' + S_CLOSE;
}

function runHarness(opts){
  return new Promise(resolve => {
    const id = 'j' + Math.random().toString(36).slice(2);
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox','allow-scripts');   /* never allow-same-origin */
    frame.setAttribute('referrerpolicy','no-referrer');
    frame.setAttribute('allow','');
    frame.style.cssText = 'position:fixed;inset-inline-start:-9999px;top:0;width:900px;height:600px;border:0';
    const head = '<meta http-equiv="Content-Security-Policy" content="' + RUNNER_CSP + '">' + runnerShim(opts.net);
    const payload = runnerPayload(id, opts);
    let doc;
    if (opts.kind === 'html'){
      let code = String(opts.code || '');
      if (/<head[^>]*>/i.test(code)) doc = code.replace(/<head[^>]*>/i, m => m + head) + payload;
      else if (/<html[^>]*>/i.test(code)) doc = code.replace(/<html[^>]*>/i, m => m + head) + payload;
      else doc = '<!doctype html><html><head>' + head + '</head><body>' + code + payload + '</body></html>';
    } else {
      const safe = String(opts.code || '').replace(/<\/script/gi, '<\\/script');
      doc = '<!doctype html><html><head>' + head + '</head><body>' + S_OPEN + safe + S_CLOSE + payload + '</body></html>';
    }

    let done = false;
    const finish = r => { if (done) return; done = true; window.removeEventListener('message', onMsg); clearTimeout(timer); try{ frame.remove(); }catch(e){} resolve(r); };
    const onMsg = ev => { if (ev && ev.data && ev.data.bench === id) finish({ results:ev.data.results || [], err:ev.data.err || null, netBlocked:ev.data.netBlocked || 0 }); };
    window.addEventListener('message', onMsg);
    const timer = setTimeout(() => finish({ timeout:true, results:[] }), opts.timeoutMs || 30000);
    frame.srcdoc = doc;
    document.body.appendChild(frame);
  });
}

/* ---------- diff metric (axis 2) ---------- */
function diffStat(orig, code){
  const a = String(orig || '').split('\n').map(s => s.trim()).filter(Boolean);
  const b = String(code || '').split('\n').map(s => s.trim()).filter(Boolean);
  const sa = new Set(a), sb = new Set(b);
  const changed = a.filter(l => !sb.has(l)).length + b.filter(l => !sa.has(l)).length;
  return { orig:a.length, out:b.length, changed };
}

/* ---------- judge suggestion (labelled as a suggestion) ---------- */
function suggest(text, task){
  const t = String(text || '');
  const asked = /\?/.test(t) && t.length < 1400;
  const flagged = /(متناقض|تناقض|تعارض|مستحيل|لا يمكن|contradict|conflict|cannot both|mutually exclusive|impossible to)/i.test(t);
  return { asked: asked ? 'yes' : 'no', flagged: flagged ? 'yes' : 'no', invented:'unknown', note:'اقتراح آلي — راجعه انت' };
}

/* ---------- UI: tasks + providers ---------- */
function paintCProvs(){
  const box = $('cprovs');
  box.innerHTML = '';
  CPROVS.forEach(p => {
    const on = CS.provs.indexOf(p.id) >= 0;
    const d = document.createElement('div');
    d.className = 'prov' + (on ? '' : ' off');
    d.innerHTML = '<div class="prow"><input type="checkbox" id="cpv_' + p.id + '" ' + (on ? 'checked' : '') + '><span class="pname">' + esc(p.name) + '</span></div><div class="psub">' + esc(p.note) + '</div>';
    d.querySelector('input').onchange = e => {
      if (e.target.checked){ if (CS.provs.indexOf(p.id) < 0) CS.provs.push(p.id); }
      else CS.provs = CS.provs.filter(x => x !== p.id);
      CS.provs.sort((a, b) => CPROVS.findIndex(x => x.id === a) - CPROVS.findIndex(x => x.id === b));
      csave(); paintCProvs(); paintCProg(); paintCTable();
    };
    box.appendChild(d);
  });
  $('hfmodel').value = CS.hfmodel || '';
}
function paintCTasks(){
  const box = $('ctasks');
  box.innerHTML = '';
  if (!CS.taskFilter) CS.taskFilter = CODE_TASKS.map(t => t.id);
  CODE_TASKS.forEach(t => {
    const on = CS.taskFilter.indexOf(t.id) >= 0;
    const b = document.createElement('div');
    b.className = 'chip' + (on ? ' on' : '');
    b.textContent = t.id + ' · ' + t.title;
    b.title = 'المحور ' + t.axis;
    b.onclick = () => {
      if (on) CS.taskFilter = CS.taskFilter.filter(x => x !== t.id); else CS.taskFilter.push(t.id);
      csave(); paintCTasks(); paintCProg();
    };
    box.appendChild(b);
  });
}

/* ---------- UI: progress ---------- */
function cCounts(){
  const ids = CS.taskFilter || [];
  let ok = 0, err = 0, pend = 0; const fails = [];
  ids.forEach(id => CS.provs.forEach(pid => {
    const r = CS.results[id + '|' + pid];
    if (!r || r.st === 'pending'){ pend++; return; }
    if (r.st === 'ok') ok++; else { err++; fails.push({ id, pid, err:r.err || '' }); }
  }));
  return { ok, err, pend, fails, total: ids.length * CS.provs.length };
}
function paintCProg(){
  const c = cCounts();
  $('cbar').style.width = c.total ? (100 * (c.ok + c.err) / c.total) + '%' : '0';
  $('cprog').textContent = 'خلص ' + (c.ok + c.err) + ' من ' + c.total + ' · نجح ' + c.ok + ' · فشل ' + c.err + (c.pend ? ' · فاضل ' + c.pend : '');
  const f = $('cfails');
  f.innerHTML = '';
  c.fails.slice(0, 10).forEach(x => {
    const t = CODE_TASKS.find(y => y.id === x.id) || { title:x.id };
    const d = document.createElement('div');
    d.className = 'failrow';
    d.textContent = x.id + ' · ' + t.title + ' · ' + CPROVS.find(p => p.id === x.pid).name + ' — ' + x.err;
    f.appendChild(d);
  });
}

/* ---------- UI: results table ---------- */
function scoreOf(r){
  if (!r || r.st !== 'ok') return null;
  const tests = r.tests || [];
  const pass = tests.filter(t => t.pass).length;
  return { pass, total: tests.length };
}
function paintCTable(){
  const tb = $('ctable');
  tb.innerHTML = '';
  const head = document.createElement('tr');
  head.innerHTML = '<th>المهمة</th><th>الموديل</th><th>الاختبارات</th><th>المحور</th><th>ملاحظة</th>';
  tb.appendChild(head);
  const rows = [];
  (CS.taskFilter || []).forEach(id => {
    const t = CODE_TASKS.find(x => x.id === id);
    if (!t) return;
    if (CS.axisFilter !== 'all' && t.axis !== CS.axisFilter) return;
    CS.provs.forEach(pid => {
      const r = CS.results[id + '|' + pid];
      if (!r) return;
      rows.push({ t, pid, r });
    });
  });
  if (!rows.length){ $('cinfo').textContent = 'مفيش نتائج لسه.'; return; }
  $('cinfo').textContent = rows.length + ' صف · اضغط على أي صف تشوف التفاصيل كاملة.';
  rows.forEach(({ t, pid, r }) => {
    const tr = document.createElement('tr');
    tr.onclick = () => showDetail(t.id, pid);
    const prov = CPROVS.find(p => p.id === pid) || { name:pid };
    let cells = '';
    if (r.st === 'err'){
      cells = '<td><span class="bad">فشل</span></td><td>' + esc(String(r.err).slice(0,60)) + '</td>';
    } else if (t.mode === 'judge'){
      const j = r.judge || {};
      cells = '<td><span class="jchip">حكم</span></td><td>سأل: ' + esc(j.asked || '?') + ' · نبّه: ' + esc(j.flagged || '?') + '</td>';
    } else {
      const s = scoreOf(r) || { pass:0, total:0 };
      const chips = (r.tests || []).map(x => '<span class="tchip ' + (x.pass ? 'p' : 'f') + '" title="' + esc(x.name + ' — الناتج: ' + x.got + (x.want ? ' · المطلوب: ' + x.want : '')) + '">' + (x.pass ? '✓' : '✗') + '</span>').join('');
      let note = '';
      if (r.timeout) note = 'انتهى الوقت';
      else if (r.diff) note = 'غيّر ' + r.diff.changed + ' سطر من ' + r.diff.orig;
      if (r.err) note = (note ? note + ' · ' : '') + 'خطأ صفحة: ' + String(r.err).slice(0,40);
      cells = '<td>' + chips + ' <b>' + s.pass + '/' + s.total + '</b></td><td>' + esc(note) + '</td>';
    }
    tr.innerHTML = '<td>' + t.id + ' · ' + esc(t.title) + '</td><td>' + esc(r.model || prov.name) + '</td>' + cells;
    tb.appendChild(tr);
  });
}

/* ---------- detail ---------- */
function showDetail(id, pid){
  CS.pick = { id, pid }; csave();
  const t = CODE_TASKS.find(x => x.id === id);
  const r = CS.results[id + '|' + pid] || {};
  const box = $('cdetail');
  const tests = (r.tests || []).map(x =>
    '<div class="failrow" style="border-color:' + (x.pass ? '#0a7d4b' : '#c0392b') + '"><b>' + (x.pass ? '✓' : '✗') + ' ' + esc(x.name) + '</b><br>الناتج: ' + esc(x.got || '') + (x.want ? '<br>المطلوب: ' + esc(x.want) : '') + '</div>').join('');
  box.innerHTML =
    '<div class="lbl">الطلب اللي اتبعت بالحرف</div><pre class="code">' + esc(t ? t.prompt : '') + '</pre>' +
    '<div class="lbl">رد الموديل كامل (' + esc(r.model || CPROVS.find(p => p.id === pid).name) + ')</div><pre class="code">' + esc(r.answer || r.err || 'مفيش رد') + '</pre>' +
    (t && t.mode === 'judge' ? '<div class="hint" style="font-weight:600">' + esc(t.judge.note) + '</div>' : '') +
    (tests ? '<div class="lbl">نتائج الاختبارات (اللي اشتغل فعلاً)</div>' + tests : '');
}

/* ---------- run ---------- */
async function crank(){
  if (!CS.taskFilter || !CS.taskFilter.length){ $('cprog').textContent = 'اختار مهمة واحدة على الأقل.'; return; }
  if (!CS.provs.length){ $('cprog').textContent = 'اختار موديل واحد على الأقل.'; return; }
  CS.hfmodel = ($('hfmodel').value || '').trim() || 'Qwen/Qwen2.5-72B-Instruct';
  CS.running = true;
  $('cstart').disabled = true;
  $('cstop').style.display = 'inline-block';
  await csave();
  try{
    for (const id of CS.taskFilter){
      const t = CODE_TASKS.find(x => x.id === id);
      if (!t) continue;
      for (const pid of CS.provs){
        if (!CS.running) break;
        const key = id + '|' + pid;
        if (CS.results[key] && CS.results[key].st === 'ok') continue;
        CS.results[key] = { st:'pending', ts:Date.now() };
        await csave(); paintCProg();
        $('cprog').textContent = 'بشتغل على ' + id + ' · ' + (CPROVS.find(p => p.id === pid) || {}).name + '…';
        try{
          const a = await ask(pid, t.prompt);
          if (t.mode === 'judge'){
            CS.results[key] = { st:'ok', model:a.model, answer:a.text, judge:suggest(a.text, t), ts:Date.now() };
          } else {
            const code = extractBlock(a.text, t.kind);
            const run = await runHarness({ kind:t.kind, code, harness:t.harness });
            CS.results[key] = { st:'ok', model:a.model, answer:a.text, code, tests:run.results, err:run.err,
                                timeout:!!run.timeout, netBlocked:run.netBlocked || 0, diff:t.original ? diffStat(t.original, code) : null, ts:Date.now() };
          }
        }catch(e){
          CS.results[key] = { st:'err', err:String(e && e.message || e).replace(/\s+/g,' ').slice(0,220), ts:Date.now() };
        }
        await csave(); paintCProg(); paintCTable();
        await sleep(1500);
      }
    }
  }catch(e){
    $('cprog').textContent = 'الاختبار وقف بسبب خطأ: ' + String(e && e.message || e).slice(0,150);
  }
  CS.running = false;
  $('cstart').disabled = false;
  $('cstop').style.display = 'none';
  await csave(); paintCProg(); paintCTable();
}

/* ---------- export ---------- */
function cRows(){
  const rows = [];
  (CS.taskFilter || []).forEach(id => {
    const t = CODE_TASKS.find(x => x.id === id); if (!t) return;
    CS.provs.forEach(pid => {
      const r = CS.results[id + '|' + pid]; if (!r) return;
      const s = scoreOf(r) || { pass:0, total:0 };
      const axis = CODE_AXES.find(a => a.id === t.axis) || {};
      rows.push({ task:id, axis:t.axis, axis_name:axis.short || '', title:t.title, provider:pid, model:r.model || '',
        status:r.st, pass:s.pass, total:s.total, diff_changed:r.diff ? r.diff.changed : '',
        diff_orig:r.diff ? r.diff.orig : '', timeout:r.timeout ? 'yes' : '',
        judge_asked:(r.judge && r.judge.asked) || '', judge_flagged:(r.judge && r.judge.flagged) || '',
        error:r.err || '',
        tests:(r.tests || []).map(x => x.name + '=' + (x.pass ? 'pass' : 'fail')).join(' | ') });
    });
  });
  return rows;
}
function ccsv(){
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const head = ['task','axis','axis_name','title','provider','model','status','pass','total','diff_changed','diff_orig','timeout','judge_asked','judge_flagged','error','tests'];
  const lines = [head.join(',')].concat(cRows().map(r => head.map(h => q(r[h])).join(',')));
  download(new Blob(['\ufeff' + lines.join('\r\n')], { type:'text/csv' }), 'code-bench.csv');
  $('cexpinfo').textContent = 'نزّل CSV · ' + (lines.length - 1) + ' صف.';
}
function cjson(){
  const rows = cRows();
  const full = (CS.taskFilter || []).map(id => ({ task:id, results:CS.provs.map(pid => ({ provider:pid, ...(CS.results[id + '|' + pid] || {}) })) }));
  download(new Blob([JSON.stringify({ made:new Date().toISOString(), note:'pass/fail is from real execution; judge fields are a suggestion only', rows, full }, null, 1)], { type:'application/json' }), 'code-bench.json');
  $('cexpinfo').textContent = 'نزّل JSON · فيه الردود الكاملة كمان.';
}
function cmd(){
  let s = '# اختبار الكود\n\n';
  CODE_AXES.forEach(a => {
    const rows = cRows().filter(r => r.axis === a.id);
    if (!rows.length) return;
    s += '## ' + a.id + '. ' + a.name + '\n\n| المهمة | الموديل | نجح | ملاحظة |\n|---|---|---|---|\n';
    rows.forEach(r => { s += '| ' + r.task + ' · ' + r.title + ' | ' + (r.model || r.provider) + ' | ' + r.pass + '/' + r.total + ' | ' + (r.timeout ? 'انتهى الوقت' : (r.diff_changed !== '' ? 'غيّر ' + r.diff_changed + ' سطر' : '')) + ' |\n'; });
    s += '\n';
  });
  download(new Blob([s], { type:'text/markdown' }), 'code-bench.md');
  $('cexpinfo').textContent = 'نزّل Markdown.';
}

/* ---------- wiring ---------- */
$('cstart').onclick = crank;
$('cstop').onclick = () => { CS.running = false; };
$('ccsv').onclick = ccsv;
$('cjson').onclick = cjson;
$('cmd').onclick = cmd;
$('hfmodel').onchange = e => { CS.hfmodel = e.target.value.trim(); csave(); };
document.querySelectorAll('.mtab').forEach(b => {
  b.onclick = () => {
    document.querySelectorAll('.mtab').forEach(x => x.classList.toggle('on', x === b));
    const code = b.dataset.m === 'code';
    $('paneImg').style.display = code ? 'none' : '';
    $('paneCode').style.display = code ? '' : 'none';
    window.scrollTo(0, 0);
  };
});

/* ---------- boot ---------- */
(async () => {
  try{
    const saved = await cget('cstate');
    if (saved && saved.results) CS = Object.assign(CS, saved, { running:false });
  }catch(e){}
  if (!CS.taskFilter) CS.taskFilter = CODE_TASKS.map(t => t.id);
  const af = $('caxisfilter');
  const mk = (label, val) => {
    const d = document.createElement('div');
    d.className = 'chip' + (CS.axisFilter === val ? ' on' : '');
    d.textContent = label;
    d.onclick = () => { CS.axisFilter = val; csave(); paintCAxis(); paintCTable(); };
    af.appendChild(d);
  };
  function paintCAxis(){ af.innerHTML = ''; mk('الكل', 'all'); CODE_AXES.forEach(a => mk(a.id + ' · ' + a.short, a.id)); }
  paintCAxis();
  paintCProvs(); paintCTasks(); paintCProg(); paintCTable();
  if (CS.pick) showDetail(CS.pick.id, CS.pick.pid);
})();

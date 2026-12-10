'use strict';
(function(){
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d;}catch(e){return d;}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}};
const AR=n=>Number(n).toLocaleString('ar-EG');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

const PROVIDERS=[
 {id:'hf',name:'Hugging Face',sub:'مفتاح واحد للمحادثة والكود والصور · مجاني',color:'#FFB400',model:'Qwen/Qwen2.5-72B-Instruct',fallbacks:['meta-llama/Llama-3.1-70B-Instruct','Qwen/Qwen2.5-Coder-32B-Instruct','meta-llama/Llama-3.1-8B-Instruct','meta-llama/Llama-3.2-3B-Instruct']},
 {id:'gemini',name:'Gemini',sub:'Google AI Studio',color:'#4285F4',model:'gemini-3.5-flash-lite',fallbacks:['gemini-3.6-flash','gemini-3.8-flash-lite','gemini-3.8-flash']},
 {id:'groq',name:'Groq',sub:'Groq Cloud',color:'#F55036',model:'llama-3.3-70b-versatile',fallbacks:['llama-3.1-8b-instant','qwen/qwen3.8-27b']},
 {id:'openrouter',name:'OpenRouter',sub:'openrouter.ai',color:'#6E56CF',model:'openrouter/auto',fallbacks:['meta-llama/llama-3.3-70b-instruct']},
 {id:'anthropic',name:'Anthropic',sub:'Claude',color:'#D97757',model:'claude-haiku-5-5',fallbacks:['claude-sonnet-5-5']},
 {id:'openai',name:'OpenAI',sub:'ChatGPT',color:'#10A37F',model:'gpt-6',fallbacks:['gpt-5']},
 {id:'xai',name:'xAI',sub:'Grok',color:'#1f2937',model:'grok-4.7',fallbacks:['grok-4']}
];
const RANK=['hf','anthropic','openai','gemini','xai','openrouter','groq'];
const byId=id=>PROVIDERS.find(p=>p.id===id)||{id:id,name:id,color:'#888'};
const pkey=id=>String((id==='hf'?(LS.get('hf_key','')||''):(keys[id]||''))||'').trim();

let keys=LS.get('ai_keys',{});
const PROXY='https://maytark-ai.maytark.workers.dev';
const PROXY_GEMINI=PROXY+'/api/gemini';
const GEMINI_DIRECT='https://generativelanguage.googleapis.com';
let serverProviders={gemini:true};
const usable=id=>!!pkey(id)||!!serverProviders[id];
const gemBase=key=>key?GEMINI_DIRECT:PROXY_GEMINI;
let enabled=LS.get('ai_on',{gemini:true,hf:false,groq:false,openrouter:false,anthropic:false,openai:false,xai:false});
if(!LS.get('ai_on_v3',false)){ enabled={}; PROVIDERS.forEach(p=>{ enabled[p.id]=!!serverProviders[p.id]; }); LS.set('ai_on',enabled); LS.set('ai_on_v3',true); }
let busy=false,lastText='',lastTopic='',lastHtml='',lastImage='',mode='text',demoRepairs=0;

/* ---------- provider UI ---------- */
const rows={};
function monOpen(){ $('#monwrap').style.display='block'; }
function monClose(){ $('#monwrap').style.display='none'; }
function monStep(t){ $('#monstep').textContent=t; }
function monClear(){ $('#monrows').innerHTML=''; $('#montest').innerHTML=''; Object.keys(rows).forEach(k=>delete rows[k]); }
function monRow(id,title){
  const d=document.createElement('div'); d.className='monrow';
  const n=document.createElement('div'); n.className='mname'; n.innerHTML='<span class="sp">●</span>'+esc(title);
  const t=document.createElement('div'); t.className='mtext';
  d.append(n,t); $('#monrows').appendChild(d);
  rows[id]={d,n,t,buf:''};
  return rows[id];
}
function monText(id,chunk){
  const r=rows[id]; if(!r) return;
  r.buf+=chunk;
  r.t.textContent=r.buf.length>600?'…'+r.buf.slice(-600):r.buf;
  r.t.scrollTop=r.t.scrollHeight;
}
function monDone(id,label,bad){
  const r=rows[id]; if(!r) return;
  r.n.innerHTML='<span class="sp" style="color:'+(bad?'#ff9b9b':'#7fd7a5')+'">'+(bad?'✕':'✓')+'</span>'+esc(label);
}
function monTest(t,cls){
  const d=document.createElement('div'); d.className='t '+(cls||''); d.textContent=t;
  $('#montest').appendChild(d); $('#montest').scrollTop=$('#montest').scrollHeight;
}
window.addEventListener('message',e=>{ if(e.data&&e.data.__harnessStep) monTest(e.data.__harnessStep); });

/* ---------- provider calls ---------- */

function buildProvs(){
  const box=$('#provs'); box.innerHTML='';
  PROVIDERS.forEach(p=>{
    const d=document.createElement('div');
    const srv=!!serverProviders[p.id];
    d.className='prov'+(enabled[p.id]?'':' off');
    d.innerHTML='<div class="prow"><span class="pdot" style="background:'+p.color+'"></span>'
      +'<span class="pname">'+esc(p.name)+'</span><span class="psub">'+esc(p.sub)+'</span>'
      +'<label class="sw"><input type="checkbox" class="use"'+(enabled[p.id]?' checked':'')+'> استخدم</label></div>'
      +'<div class="pstat '+(srv?'ok':'need')+'">'+(srv?'شغال من السيرفر · مش محتاج مفتاح':'محتاج مفتاح منك')+'</div>'
      +'<button class="btn ghost keytoggle" style="width:auto;margin:6px 0">'+(srv?'استخدم مفتاحك':'حط مفتاحك')+'</button>'
      +'<div class="keywrap" style="display:'+((srv&&!pkey(p.id))?'none':'block')+'">'
      +'<input class="in key" type="password" autocomplete="off" placeholder="API key" value="'+esc(pkey(p.id))+'">'
      +'<div class="ktest"><button class="btn ghost tbtn">اختبر المفتاح</button><span class="kstat"></span></div>'
      +'</div>'
      +'<div class="mchosen hint" style="font-size:11px;text-align:right;opacity:.8"></div>';
    box.appendChild(d);
    const keyIn=d.querySelector('.key');
    const stat=d.querySelector('.kstat');
    const btn=d.querySelector('.tbtn');
    const keywrap=d.querySelector('.keywrap');
    d.querySelector('.keytoggle').onclick=()=>{ keywrap.style.display=keywrap.style.display==='none'?'block':'none'; };
    d.querySelector('.use').onchange=e=>{ enabled[p.id]=e.target.checked; LS.set('ai_on',enabled); d.classList.toggle('off',!e.target.checked); paintWillUse(); };
    const setKey=()=>{ const v=keyIn.value.trim(); if(p.id==='hf'){ LS.set('hf_key',v); } else { if(v) keys[p.id]=v; else delete keys[p.id]; LS.set('ai_keys',keys); } paintWillUse(); if(v) autoModel(p); };
    keyIn.oninput=setKey;
    keyIn.onblur=setKey;
    d.querySelector('.mchosen').id='mchosen-'+p.id;
    autoModel(p);
    btn.onclick=()=>testProviderKey(p,stat,btn);
  });
  paintWillUse();
}
function paintWillUse(){
  const el=$('#willuse'); if(!el) return;
  if(mode==='image'){
    const hfk=(LS.get('hf_key','')||'').trim();
    el.textContent='الصورة هتتعمل بـ: '+((keys.gemini||serverProviders.gemini)?'Gemini (أحسن جودة)'+(keys.gemini?' · مفتاحك':' · من السيرفر'):(hfk?'Hugging Face · FLUX.1-schnell (من غير علامة)':'Pollinations (مجاني · بعلامة مائية صغيرة)'));
    return;
  }
  const act=PROVIDERS.filter(p=>enabled[p.id]&&usable(p.id));
  const sel=PROVIDERS.filter(p=>enabled[p.id]);
  if(act.length) el.textContent='هيشتغل بـ: '+act.map(p=>p.name).join(' · ');
  else if(sel.length) el.textContent='محتاج مفتاح منك لـ: '+sel.map(p=>p.name).join(' · ')+' — دوس "حط مفتاحك".';
  else el.textContent='مفيش موديل متشغّل. شغّل Gemini — بيشتغل من غير مفتاح.';
}
async function testProviderKey(p,statEl,btn){
  const key=pkey(p.id);
  if(!key){ statEl.className='kstat bad'; statEl.textContent='مفيش مفتاح في الخانة — الزقه الأول'; return; }
  statEl.className='kstat work'; statEl.textContent='بختبر المفتاح…'; btn.disabled=true;
  try{
    const m=LS.get('ai_model_'+p.id,p.model);
    const t=await callOnce(p,key,m,'رد بكلمة واحدة بس.','قل: تمام',12,0);
    statEl.className='kstat ok'; statEl.textContent='شغال ✓ المفتاح مقبول ('+String(t||'').trim().slice(0,20)+')';
    autoModel(p);
  }catch(e){
    const msg=String(e&&e.message||e).slice(0,150);
    const bad=/api key|key not valid|invalid|unauthor|401|403|permission|مفتاح/i.test(msg);
    statEl.className='kstat bad';
    statEl.textContent=(bad?'مفتاح غلط أو مش متفعّل · ':'مرفوض · ')+msg;
  }finally{ btn.disabled=false; paintWillUse(); }
}

const MODEL_MIGRATE={"gemini-2.5-flash": "gemini-3.5-flash-lite", "gemini-2.0-flash": "gemini-3.5-flash-lite", "gemini-1.5-flash": "gemini-3.5-flash-lite", "gemini-2.5-flash-image": "gemini-3.1-flash-image", "gemini-2.5-flash-image-preview": "gemini-3.1-flash-image", "gemini-2.0-flash-preview-image-generation": "gemini-3.1-flash-image", "claude-3-5-haiku-latest": "claude-haiku-5-5", "claude-3-7-sonnet-latest": "claude-sonnet-5-5", "gpt-4o-mini": "gpt-6", "gpt-4.1-mini": "gpt-6", "grok-4": "grok-4.7", "grok-3": "grok-4.7", "grok-3-mini": "grok-4.7", "grok-2-1212": "grok-4.7"};
const migrateModel=v=>(!v?v:(MODEL_MIGRATE[v]||v));
function suggestedModel(msg){
  const m=String(msg||'');
  let x=m.match(/(?:update your code to use|switch to|use|try)\s+[`"']?(?:models\/)?([A-Za-z0-9][A-Za-z0-9._\-]{2,60})/i);
  if(x) return String(x[1]).replace(/[`"'.,)]+$/,'');
  x=m.match(/models\/([A-Za-z0-9._\-]+)/);
  return x?x[1]:'';
}
function isRetiredMsg(msg){ return /no longer available|not available to new users|retired|decommission|deprecat|not found|does not exist|unsupported model|invalid model|unknown model/i.test(String(msg||'')); }
let usedModel='',modelNote='';
function paintModel(p){
  try{ const el=document.getElementById('modelline'); if(el) el.textContent='آخر رد جه من: '+p.name+' · '+usedModel+(modelNote?' · '+modelNote:''); }catch(e){}
}

/* ---------- auto model picking (no typing) ---------- */
const BADMODEL=/embed|aqa|tts|whisper|dall|moderation|rerank|guard|vision-encoder|audio|live|native-audio|deprecated/i;
const MODEL_PREF={
  gemini:[/3\.5-flash-lite/i,/3\.6-flash/i,/3\.8-flash-lite/i,/flash-lite/i,/flash/i,/pro/i],
  groq:[/llama-3\.3-70b/i,/70b/i,/llama/i,/qwen/i,/mixtral/i],
  openrouter:[/auto/i,/llama-3\.3-70b/i],
  openai:[/^gpt-6$/i,/^gpt-6/i,/^gpt-5/i,/gpt/i],
  anthropic:[/haiku-5/i,/haiku/i,/sonnet-5/i,/sonnet/i],
  xai:[/grok-4\.7/i,/grok-4/i,/grok/i],
  hf:[/Qwen2\.5-72B-Instruct/i,/Llama-3\.1-70B-Instruct/i,/Qwen2\.5-Coder-32B/i,/Llama-3\.1-8B/i,/3B-Instruct/i],
  hfl:[/Llama-3\.1-70B-Instruct/i,/Llama-3\.1-8B/i,/3B-Instruct/i]
};
function listUrl(p,key){
  return p.id==='gemini'?gemBase(key)+'/v1beta/models?key='
    :p.id==='anthropic'?'https://api.anthropic.com/v1/models'
    :p.id==='hf'||p.id==='hfl'?'https://router.huggingface.co/v1/models'
    :p.id==='groq'?'https://api.groq.com/openai/v1/models'
    :p.id==='openai'?'https://api.openai.com/v1/models'
    :p.id==='xai'?'https://api.x.ai/v1/models'
    :'https://openrouter.ai/api/v1/models';
}
function listHeaders(p,key){
  if(p.id==='gemini') return {};
  const h={'Authorization':'Bearer '+key};
  if(p.id==='anthropic'){ delete h.Authorization; h['x-api-key']=key; h['anthropic-version']='2023-06-01'; h['anthropic-dangerous-direct-browser-access']='true'; }
  return h;
}
async function fetchModelIds(p,key){
  const r=await fetch(listUrl(p,key)+(p.id==='gemini'?encodeURIComponent(key):''),{headers:listHeaders(p,key)});
  const j=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(errMsg(j,r));
  const arr=(j.data||j.models||[]);
  return arr.map(m=>String(m.id||m.name||'').replace(/^models\//,'')).filter(Boolean);
}
function pickBest(ids,prefs){
  let best='',bs=-1;
  ids.forEach(id=>{
    let s=0;
    for(let i=0;i<prefs.length;i++){ if(prefs[i].test(id)){ s=prefs.length-i; break; } }
    if(s>bs){ bs=s; best=id; }
  });
  return best;
}
async function autoModel(p,statEl){
  const key=pkey(p.id);
  if(!key && !serverProviders[p.id]){ const d=migrateModel(p.model); LS.set('ai_model_'+p.id,d); paintChosen(p,d); return d; }
  try{
    const ids=(await fetchModelIds(p,key)).filter(id=>!BADMODEL.test(id));
    const best=pickBest(ids,MODEL_PREF[p.id]||[])||migrateModel(p.model);
    LS.set('ai_model_'+p.id,best); paintChosen(p,best);
    return best;
  }catch(e){
    const d=migrateModel(p.model);
    LS.set('ai_model_'+p.id,d);
    paintChosen(p,d,' · مش قدرت أجيب قايمة الموديلات، استخدمت الافتراضي');
    return d;
  }
}
async function autoImageModel(){
  const key=keys.gemini||'';
  if(!key && !serverProviders.gemini){ const d=migrateModel(LS.get('ai_model_img','gemini-3.1-flash-image')); LS.set('ai_model_img',d); return d; }
  try{
    const ids=(await fetchModelIds({id:'gemini'},key)).filter(id=>/-image/i.test(id)&&!/deprecated/i.test(id));
    const best=pickBest(ids,[/3\.1-flash-image/i,/3-pro-image/i,/image/i])||migrateModel(LS.get('ai_model_img','gemini-3.1-flash-image'));
    LS.set('ai_model_img',best);
    return best;
  }catch(e){ return migrateModel(LS.get('ai_model_img','gemini-3.1-flash-image')); }
}
function paintChosen(p,model,extra){
  try{
    const el=document.getElementById('mchosen-'+p.id);
    if(el) el.textContent=model?('الموديل اللي هيشتغل: '+model+(extra||'')):'';
  }catch(e){}
}

/* ---------- Arabic -> English image prompt ---------- */
const AR_EN={
 'شخص':'person','راجل':'man','ست':'woman','امرأة':'woman','ولد':'boy','بنت':'girl','طفل':'child','اطفال':'children','عيلة':'family',
 'راجل عجوز':'old man','ست كبيرة':'elderly woman','صياد':'fisherman','رائد فضاء':'astronaut','قطة':'cat','كلب':'dog',
 'رصيف محطة':'train platform','رصيف':'platform','محطة':'station','قطر':'train','مترو':'metro','شارع':'street','حارة':'alley',
 'حارة مصرية':'old Egyptian alley','بيت':'house','سطح':'rooftop','سطح بيت':'house rooftop','مكتبة':'library','كتب':'books',
 'استاد كورة':'football stadium','استاد':'stadium','ملعب':'pitch','مطبخ':'kitchen','حلة':'cooking pot','قهوة بلدي':'traditional Egyptian cafe',
 'قهوة':'cafe','صحرا':'desert','قافلة':'caravan','النيل':'Nile river','نهر':'river','بحر':'sea','جبل':'mountain','غابة':'forest',
 'مدينة':'city','قرية':'village','اوضة':'room','أوضة':'room','باب':'door','شباك':'window','سلم':'stairs','كورنيش':'corniche',
 'شارع مطر':'rainy street','موتوسيكل':'motorcycle','عربية':'car','أتوبيس':'bus','مركب':'boat','طيارة ورق':'paper plane','طيارة':'airplane',
 'شبكة':'fishing net','شمس':'sun','نور':'light','ضوء':'light','ظلال':'shadows','نيون':'neon lights','كشاف':'spotlight','لمبة':'street lamp',
 'لمبة صفرا':'yellow street lamp','ضباب':'fog','بخار':'steam','مطر':'rain','تلج':'snow','رمل':'sand','سحاب':'clouds','سما':'sky',
 'الصبح':'morning','الفجر':'dawn','الشروق':'sunrise','الغروب':'sunset','بالليل':'at night','الليل':'night','الضهر':'noon','العصر':'afternoon',
 'الساعة ٧':'at 7 AM','الساعة 7':'at 7 AM','فاضي':'empty','لوحده':'alone','قديم':'old','كبيرة':'large','كبير':'big','صغيرة':'small','صغير':'small',
 'طويلة':'long','طويل':'long','واسع':'wide','هادي':'quiet','بارد':'cold','دافي':'warm','غامق':'dark','ساطع':'bright','واقعي':'realistic',
 'واقف':'standing','قاعد':'sitting','بيمشي':'walking','بيجري':'running','بيطير':'flying','بينام':'sleeping','بيشرب':'drinking','بياكل':'eating',
 'بيصطاد':'fishing','بيقرا':'reading','شايل':'carrying','بيمسك':'holding','بيستنى':'waiting','شاي':'tea','سينمائي':'cinematic',
 'صورة':'photograph','لقطة':'shot','فيلم':'film','طاير':'flying','طايرة':'flying','من غير نص':'no text',
 'على':'on','في':'in','من':'from','مع':'with','تحت':'under','فوق':'above','جوه':'inside','بره':'outside','و':'and','قبل':'before','بعد':'after'
};
function stripAr(s){ return String(s||'').replace(/[\u064B-\u0652\u0670\u0640]/g,''); }
function glossaryTranslate(ar){
  const txt=stripAr(ar).replace(/[،.,؛:!?()"']/g,' ').replace(/\s+/g,' ').trim();
  const toks=txt.split(' ');
  const out=[]; let i=0, hit=0, total=0;
  while(i<toks.length){
    let matched=false;
    for(let n=3;n>=1;n--){
      const chunk=toks.slice(i,i+n).join(' ');
      if(AR_EN[chunk]){ out.push(AR_EN[chunk]); i+=n; hit+=n; total+=n; matched=true; break; }
    }
    if(!matched){
      const t=toks[i];
      if(/[\u0600-\u06FF]/.test(t)){ total++; }
      else if(t) out.push(t);
      i++;
    }
  }
  let en=out.join(' ').replace(/\s+/g,' ').trim();
  if(!en) en='';
  return {en:'cinematic photograph, '+en, coverage: total? (hit/total) : 1};
}
async function toEnglishImagePrompt(topic){
  if(!/[\u0600-\u06FF]/.test(topic)) return {en:topic,how:'إنجليزي أصلاً'};
  const g=glossaryTranslate(topic);
  const p=PROVIDERS.find(x=>enabled[x.id]&&usable(x.id));
  if(p){
    try{
      const t=await ask(p,'أنت مترجم برومبتات صور. ترجم وصف الصورة لبرومبت إنجليزي موجز بكلمات مفتاحية، من غير شرح ومن غير علامات اقتباس.','الوصف:\n'+topic+'\n\nاكتب البرومبت الإنجليزي بس.',140,0.2);
      const clean=String(t||'').replace(/```/g,'').replace(/\n+/g,' ').trim();
      if(/[a-z]{3}/i.test(clean)) return {en:clean.slice(0,600),how:'ترجمة '+p.name};
    }catch(e){}
  }
  return {en:g.en,how:'قاموس داخلي'};
}
function errMsg(j,r){
  const e=j&&j.error;
  const m=(e&&e.message)||(typeof e==='string'?e:null)||(j&&j.message)||null;
  return m||('HTTP '+r.status);
}
function httpErr(m){ const e=new Error(m); e.http=true; return e; }
async function readSSE(r,onData){
  const rd=r.body.getReader(); const dec=new TextDecoder(); let buf='';
  for(;;){
    const {done,value}=await rd.read(); if(done) break;
    buf+=dec.decode(value,{stream:true});
    let i;
    while((i=buf.indexOf('\n'))>=0){
      const line=buf.slice(0,i).trim(); buf=buf.slice(i+1);
      if(!line||line.charAt(0)===':') continue;
      if(line.indexOf('event:')===0) continue;
      const data=line.indexOf('data:')===0?line.slice(5).trim():line;
      if(!data||data==='[DONE]') continue;
      try{ onData(JSON.parse(data)); }catch(e){}
    }
  }
}
async function gemini(key,model,system,user,maxTokens,temp){
  const url=gemBase(key)+'/v1beta/models/'+encodeURIComponent(model)+':generateContent?key='+encodeURIComponent(key);
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    systemInstruction:{parts:[{text:system}]},
    contents:[{role:'user',parts:[{text:user}]}],
    generationConfig:{temperature:temp==null?0.8:temp,maxOutputTokens:maxTokens||900}})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok) throw httpErr(errMsg(j,r));
  const parts=(j.candidates&&j.candidates[0]&&j.candidates[0].content&&j.candidates[0].content.parts)||[];
  const t=parts.map(x=>x.text||'').join('').trim();
  if(!t) throw new Error('رد فاضي — المفتاح غلط أو الرصيد خلص');
  return t;
}
async function geminiStream(key,model,system,user,maxTokens,temp,onText){
  const url=gemBase(key)+'/v1beta/models/'+encodeURIComponent(model)+':streamGenerateContent?alt=sse&key='+encodeURIComponent(key);
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    systemInstruction:{parts:[{text:system}]},
    contents:[{role:'user',parts:[{text:user}]}],
    generationConfig:{temperature:temp==null?0.8:temp,maxOutputTokens:maxTokens||900}})});
  if(!r.ok){ const j=await r.json().catch(()=>({})); throw httpErr(errMsg(j,r)); }
  let full='';
  await readSSE(r,obj=>{
    const parts=(((obj.candidates||[])[0]||{}).content||{}).parts||[];
    parts.forEach(p=>{ if(p&&p.text){ full+=p.text; onText&&onText(p.text); } });
  });
  if(!full.trim()) throw new Error('رد فاضي — المفتاح غلط أو الرصيد خلص');
  return full;
}
async function anthropic(key,model,system,user,maxTokens,temp){
  const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{
    'Content-Type':'application/json','x-api-key':key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'
  },body:JSON.stringify({model:model,max_tokens:maxTokens||900,temperature:temp==null?0.8:temp,system:system,messages:[{role:'user',content:user}]})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok) throw httpErr(errMsg(j,r));
  const t=((j.content)||[]).filter(c=>c.type==='text').map(c=>c.text).join('').trim();
  if(!t) throw new Error('رد فاضي — المفتاح غلط أو الرصيد خلص');
  return t;
}
async function anthropicStream(key,model,system,user,maxTokens,temp,onText){
  const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{
    'Content-Type':'application/json','x-api-key':key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'
  },body:JSON.stringify({model:model,max_tokens:maxTokens||900,temperature:temp==null?0.8:temp,stream:true,system:system,messages:[{role:'user',content:user}]})});
  if(!r.ok){ const j=await r.json().catch(()=>({})); throw httpErr(errMsg(j,r)); }
  let full='';
  await readSSE(r,obj=>{
    if(obj.type==='content_block_delta'&&obj.delta&&obj.delta.text){ full+=obj.delta.text; onText&&onText(obj.delta.text); }
  });
  if(!full.trim()) throw new Error('رد فاضي — المفتاح غلط أو الرصيد خلص');
  return full;
}
function oaBase(p){
  return p.id==='hf'?'https://router.huggingface.co/v1/chat/completions'
    :p.id==='groq'?'https://api.groq.com/openai/v1/chat/completions'
    :p.id==='openai'?'https://api.openai.com/v1/chat/completions'
    :p.id==='xai'?'https://api.x.ai/v1/chat/completions'
    :'https://openrouter.ai/api/v1/chat/completions';
}
function oaHeaders(p,key){
  const h={'Content-Type':'application/json','Authorization':'Bearer '+key};
  if(p.id==='openrouter'){ h['X-Title']='AI studio'; }
  return h;
}
async function openaiish(p,key,model,system,user,maxTokens,temp){
  const r=await fetch(oaBase(p),{method:'POST',headers:oaHeaders(p,key),body:JSON.stringify({
    model:model,temperature:temp==null?0.8:temp,max_tokens:maxTokens||900,
    messages:[{role:'system',content:system},{role:'user',content:user}]})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok) throw httpErr(errMsg(j,r));
  const t=(((j.choices||[])[0]||{}).message||{}).content||'';
  if(!String(t).trim()) throw new Error('رد فاضي — المفتاح غلط أو الرصيد خلص');
  return String(t).trim();
}
async function openaiStream(p,key,model,system,user,maxTokens,temp,onText){
  const r=await fetch(oaBase(p),{method:'POST',headers:oaHeaders(p,key),body:JSON.stringify({
    model:model,temperature:temp==null?0.8:temp,max_tokens:maxTokens||900,stream:true,
    messages:[{role:'system',content:system},{role:'user',content:user}]})});
  if(!r.ok){ const j=await r.json().catch(()=>({})); throw httpErr(errMsg(j,r)); }
  let full='';
  await readSSE(r,obj=>{
    const d=(((obj.choices||[])[0]||{}).delta||{}).content;
    if(d){ full+=d; onText&&onText(d); }
  });
  if(!full.trim()) throw new Error('رد فاضي — المفتاح غلط أو الرصيد خلص');
  return full;
}
async function callOnce(p,key,model,system,user,maxTokens,temp){
  if(!key) throw new Error('مفيش مفتاح');
  if(p.id==='gemini') return gemini(key,model,system,user,maxTokens,temp);
  if(p.id==='anthropic') return anthropic(key,model,system,user,maxTokens,temp);
  return openaiish(p,key,model,system,user,maxTokens,temp);
}
async function callStream(p,key,model,system,user,maxTokens,temp,onText){
  try{
    if(p.id==='gemini') return await geminiStream(key,model,system,user,maxTokens,temp,onText);
    if(p.id==='anthropic') return await anthropicStream(key,model,system,user,maxTokens,temp,onText);
    return await openaiStream(p,key,model,system,user,maxTokens,temp,onText);
  }catch(e){
    if(e&&e.http) throw e;
    const t=await callOnce(p,key,model,system,user,maxTokens,temp);
    onText&&onText(t);
    return t;
  }
}
async function ask(p,system,user,maxTokens,temp,onText){
  const key=pkey(p.id);
  const models=[migrateModel(LS.get('ai_model_'+p.id,p.model))].concat((p.fallbacks||[]).map(migrateModel)).filter(Boolean);
  let last=null; const tried=new Set();
  for(let i=0;i<models.length;i++){
    const m=models[i];
    if(tried.has(m)) continue;
    tried.add(m);
    try{
      const out=onText?await callStream(p,key,m,system,user,maxTokens,temp,onText):await callOnce(p,key,m,system,user,maxTokens,temp);
      usedModel=m; paintModel(p);
      return out;
    }catch(e){
      last=e;
      const msg=String(e&&e.message||'');
      if(isRetiredMsg(msg)){
        const s=suggestedModel(msg);
        if(s && !tried.has(s)){
          modelNote='الموديل '+m+' اتشال من '+p.name+' · اتنقلت لـ '+s;
          try{ LS.set('ai_model_'+p.id,s); }catch(err){}
          models.splice(i+1,0,s);
          continue;
        }
      }
      if(!/model|404|not found|does not exist|decommission|deprecat/i.test(msg)) break;
    }
  }
  throw new Error(p.name+': '+(last&&last.message||'فشل'));
}

/* ---------- prompts ---------- */
const SYS=t=>'أنت مساعد خبير. المستخدم طلب: '+t+'\nنفّذ الطلب ده بالظبط وأدّي المخرج النهائي جاهز للاستخدام. ما تشرحش إزاي يعمله، وما تدّيش نصائح عامة عن صياغة الطلبات. هات المخرج نفسه بس، من غير مقدمة ولا خاتمة.';
const P1=t=>'الطلب: '+t+'\n\nنفّذ الطلب ده وأدّي المخرج النهائي جاهز للاستخدام زي ما هو. لو الطلب برومبت لصورة أو فيديو: اكتب البرومبت نفسه بس بكل تفاصيله. لو كود: اكتب الكود كامل. لو نص أو رسالة: اكتب النص. لو قائمة: اكتب القائمة. ممنوع تكتب إزاي يعمل كده أو نصايح عن كتابة الطلب.';
const P2=(t,prev)=>'الطلب: '+t+'\n\nدي نسخ من موديلات تانية:\n'+prev+'\n\nطلّع نسخة واحدة أحسن: كمّل الناقص، صحّح الغلط، زوّد تفاصيل مفيدة، وشيل التكرار. سيب المخرج النهائي جاهز للاستخدام بنفس نوع الحاجة اللي الطلب طالبها. من غير مقدمة ولا تعليق.';
const PF=(t,all)=>'الطلب: '+t+'\n\nالمخرج اللي وصل من الموديلات:\n'+all+'\n\nاكتب المخرج النهائي الواحد الأفضل، جاهز للاستخدام زي ما هو، بنفس نوع الحاجة اللي الطلب طالبها (برومبت / كود / نص / قائمة). من غير مقدمة ولا خاتمة ولا تعليق عن الإجابات، وما تشرحش إزاي يستخدمه.';

const SYS_CODE='أنت مبرمج محترف. بتكتب ملف HTML واحد كامل (HTML + CSS + JS كله جوه نفس الملف). ممنوع أي حاجة من بره: ممنوع مكتبات أو روابط CDN أو صور أو خطوط خارجية. ممنوع alert و prompt و confirm. الواجهة بالعربي ومن اليمين للشمال، أزرار كبيرة تتلمس على الموبايل، وكل زر لازم يشتغل فعلاً. لازم يكون فيه زرار إعادة تشغيل واضح. رد بالكود بس، من غير أي شرح ومن غير علامات ```.';
const P_CODE=t=>'اعمل المطلوب ده كملف HTML واحد كامل وشغال:\n'+t;
const P_MERGE_CODE=(t,all)=>'المطلوب: '+t+'\n\nدي نسخ كاملة من موديلات مختلفة:\n'+all+'\n\nطلع نسخة واحدة نهائية كاملة: خد أحسن اختيارات كل نسخة، كود نضيف، كل الأزرار بتشتغل، كل حاجة جوه ملف واحد، رد بالكود بس من غير شرح ومن غير علامات ```.';
const P_FIX=(t,code,problems,sources,guidance)=>'المطلوب: '+t+'\n\nالكود الحالي:\n'+code+'\n\nاختبار في متصفح حقيقي لقى المشاكل دي:\n'+problems.map((p,i)=>(i+1)+'. '+p).join('\n')+(sources&&sources.length?'\n\nمصادر موثوقة لقيتها عن المشكلة دي:\n'+sources.map(x=>'- '+x.t+' ('+x.s+')').join('\n'):'')+(guidance?'\n\nالحل اللي أكتر من موديل اتفقوا عليه:\n'+guidance:'')+'\n\nصلّح المشاكل دي بالظبط، وسيب كل حاجة تانية شغالة. رد بالملف كامل بالكود بس من غير شرح ومن غير علامات ```.';

/* ---------- demo ---------- */
const DEMO_R1=[
 ['صورة سينمائية لرجل في أواخر التلاتينات، الساعة ٧ الصبح، واقف لوحده على رصيف محطة فاضي، شمس الصبح جاية من الجنب بزاوية منخفضة، ضباب خفيف، عدسة 50mm بفتحة f/1.4، عمق ميدان ضحل، ألوان دافية مع ظلال زرقا، ملمس فيلم 35mm، تفاصيل عالية، من غير أي نص في الصورة.'],
 ['Cinematic photograph, a man in his late 30s standing alone on an empty train platform at 7:00 AM, low warm golden sunlight raking from the side, thin morning fog, long shadows, shot on a 50mm lens at f/1.4, shallow depth of field, subtle 35mm film grain, ultra detailed, no text.'],
 ['لقطة سينمائية واسعة 21:9: شخص بيستنى القطر الساعة ٧ الصبح، ضوء ذهبي ناعم، بخار خفيف في الهوا، خطوط الرصيف في الكادر، إضاءة طبيعية، تباين عالي، تفاصيل واقعية، ملمس فيلم، من غير نص.']
];
const DEMO_R2=[
 ['Cinematic photograph, a man in his late 30s standing alone on an empty train platform at 7:00 AM, low warm golden sunlight raking from the side, thin morning fog, long shadows, 50mm lens at f/1.4, shallow depth of field, 35mm film grain, warm highlights with cool blue shadows, muted teal and orange grade, ultra-detailed skin and fabric texture, cinematic 21:9 framing, natural light, no text, no watermark.'],
 ['صورة سينمائية لرجل في أواخر التلاتينات على رصيف محطة فاضي الساعة ٧ الصبح، ضوء الشمس الذهبي منخفض من الجنب، ضباب صباحي خفيف، ظلال طويلة، عدسة 50mm f/1.4، عمق ميدان ضحل، حبيبات فيلم 35mm، تدرج تيل وبرتقالي، تفاصيل عالية في الوش والهدوم، كادر 21:9، إضاءة طبيعية، من غير نص ولا علامة مائية.']
];
const DEMO_FINAL='Cinematic photograph, a man in his late 30s standing alone on an empty train platform at 7:00 AM, low warm golden sunlight raking from the side, thin morning fog and long shadows, shot on a 50mm lens at f/1.4 with shallow depth of field, subtle 35mm film grain, warm highlights with cool blue shadows, muted teal and orange grade, ultra-detailed skin and fabric texture, cinematic 21:9 framing, natural light, no text, no watermark.';

const DEMO_SCOPE='نطاق الشغل:\n١) هيتعمل: لعبة بسيطة في ملف HTML واحد، زرار بيزوّد النقاط، زرار إعادة، وشاشة بتترسم فيها دايرة بتتحرك مع كل نقطة.\n٢) هيشتغل: كل الأزرار، الشاشة، عدّاد النقاط، ويشتغل على الموبايل والكمبيوتر.\n٣) هيتشال: أي حاجة مش لازمة للعبة الأساسية.\n٤) مش هيكون موجود: ٣D، ولا صوت، ولا حفظ نتايج، ولا أكتر من لاعب، ولا ملفات بحجم جيجابايت (دي محتاجة محرك ألعاب مش صفحة ويب).\n٥) حجم الملف اللي هيتسلّم دلوقتي: ٢–٥ كيلوبايت.\n٦) حجم المشروع الحقيقي زي ما الطلب وصفه (كود + أصول + محرك): ٢٠–٥٠ ميجا لو أصول بسيطة من غير محرك، و١٠–٢٠ جيجا لو محرك ألعاب ٣D كامل.\n٧) المسار: جوه الصفحة — اللعبة دي تنفع تتجرّب فوراً في المتصفح، والنسخة الجاهزة اللي هتتسلّم هي ملف HTML واحد.';
const DEMO_CONTRACT=['لعبة بضغط على دايرة','النقاط بتزيد مع الضغط','زرار إعادة من الأول'];
const DEMO_GAME_BAD='<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font-family:system-ui;background:#12203a;color:#fff;text-align:center;padding:16px}button{font-size:20px;padding:14px 22px;margin:6px;border:0;border-radius:12px;background:#3ba55d;color:#fff}#score{font-size:26px;margin:10px}canvas{background:#0b1730;border-radius:10px;margin-top:10px}</style></head><body><h2>لعبة النقاط</h2><div id="score">النقاط: 0</div><button id="hit">اضغط هنا</button><button id="reset">من الأول</button><canvas id="c" width="320" height="180"></canvas><script>var s=0;var sc=document.getElementById("score");document.getElementById("hit").onclick=function(){s++;sc.textContent="النقاط: "+s;};document.getElementById("reset").onclick=function(){s=0;sc.textContent="النقاط: 0";restartGame();};var ctx=document.getElementById("c").getContext("2d");<\/script></body></html>';
const DEMO_GAME_FIXED='<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font-family:system-ui;background:#12203a;color:#fff;text-align:center;padding:16px}button{font-size:20px;padding:14px 22px;margin:6px;border:0;border-radius:12px;background:#3ba55d;color:#fff}#score{font-size:26px;margin:10px}canvas{background:#0b1730;border-radius:10px;margin-top:10px}</style></head><body><h2>لعبة النقاط</h2><div id="score">النقاط: 0</div><button id="hit">اضغط هنا</button><button id="reset">من الأول</button><canvas id="c" width="320" height="180"></canvas><script>var s=0;var sc=document.getElementById("score");var c=document.getElementById("c");var ctx=c.getContext("2d");function draw(){ctx.clearRect(0,0,c.width,c.height);ctx.fillStyle="#3ba55d";ctx.beginPath();ctx.arc(60+((s*17)%200),90,26,0,Math.PI*2);ctx.fill();ctx.fillStyle="#fff";ctx.font="16px system-ui";ctx.fillText("النقاط: "+s,10,24);}document.getElementById("hit").onclick=function(){s++;sc.textContent="النقاط: "+s;draw();};document.getElementById("reset").onclick=function(){s=0;sc.textContent="النقاط: 0";draw();};draw();<\/script></body></html>';

async function demoAnswer(p,topic,round,idx,onText){
  let out='';
  const txt='('+p.name+' · وضع التجربة)\n'+(round===1?DEMO_R1:DEMO_R2)[idx%2].join('\n');
  for(let i=0;i<txt.length;i+=40){ out+=txt.slice(i,i+40); onText&&onText(txt.slice(i,i+40)); await sleep(35); }
  await sleep(200+idx*200);
  return out;
}
async function demoFinal(onText){ await sleep(300); onText&&onText(DEMO_FINAL); await sleep(400); return DEMO_FINAL; }
async function demoCode(onText){ for(let i=0;i<DEMO_GAME_BAD.length;i+=300){ onText&&onText(DEMO_GAME_BAD.slice(i,i+300)); await sleep(30); } await sleep(300); return DEMO_GAME_BAD; }
async function demoFix(onText){ demoRepairs++; onText&&onText(DEMO_GAME_FIXED); await sleep(400); return DEMO_GAME_FIXED; }

/* ---------- sandbox harness ---------- */
const HARNESS=`
(function(){
  var R={errors:[],controls:[],t0:Date.now()};
  function say(t){ try{ parent.postMessage({__harnessStep:t},'*'); }catch(e){} }
  function perr(m){ if(R.errors.length<30) R.errors.push(String(m).slice(0,240)); }
  window.onerror=function(m,s,l){ perr('خطأ في الصفحة: '+m+(l?' (سطر '+l+')':'')); return false; };
  window.addEventListener('unhandledrejection',function(e){ perr('وعد مرفوض: '+((e.reason&&e.reason.message)||e.reason)); });
  var ce=console.error;
  console.error=function(){ perr('console.error: '+Array.prototype.join.call(arguments,' ')); if(ce) ce.apply(console,arguments); };
  function vis(el){ try{ var r=el.getBoundingClientRect(); var s=getComputedStyle(el); return r.width>1&&r.height>1&&s.visibility!=='hidden'&&s.display!=='none'&&s.opacity!=='0'; }catch(e){ return false; } }
  function nm(el){ var t=(el.innerText||el.value||el.getAttribute('aria-label')||el.title||el.id||'').trim().replace(/\\s+/g,' ').slice(0,40); return t||el.tagName.toLowerCase(); }
  function ev(el,type,o){ try{ el.dispatchEvent(new MouseEvent(type,Object.assign({bubbles:true,cancelable:true,view:window,button:0},o||{}))); }catch(e){ perr('dispatch '+type+': '+e.message); } }
  function buttons(){ return Array.prototype.filter.call(document.querySelectorAll('button,[role=button],input[type=button],input[type=submit]'),vis); }
  function inputs(){ return Array.prototype.filter.call(document.querySelectorAll('input,select,textarea'),vis); }
  function step(){
    var ins=inputs();
    say('الشاشة اتفتحت · لقيت '+ins.length+' مدخل و'+buttons().length+' زر');
    ins.forEach(function(el){
      var n=nm(el), kind=(el.type||el.tagName).toLowerCase();
      say('بكتب في "'+n+'"');
      try{
        if(el.tagName==='SELECT'){ if(el.options.length>1){ el.selectedIndex=Math.min(1,el.options.length-1); ev(el,'input'); ev(el,'change'); } }
        else if(kind==='checkbox'||kind==='radio'){ el.click(); el.click(); }
        else if(kind==='range'||kind==='number'){ el.value=String(el.max||el.value||10); ev(el,'input'); ev(el,'change'); }
        else if(kind!=='file'){ el.value=(kind==='color')?'#22aa66':(kind==='email'?'a@b.c':'7'); ev(el,'input'); ev(el,'change'); }
        R.controls.push({name:n,kind:kind,ok:true});
      }catch(e){ R.controls.push({name:n,kind:kind,ok:false,err:String(e.message)}); }
    });
    var bs=buttons();
    bs.forEach(function(b,i){
      setTimeout(function(){
        var before=R.errors.length, n=nm(b);
        say('بضغط على زر "'+n+'"');
        var r=b.getBoundingClientRect(), x=Math.round(r.left+r.width/2), y=Math.round(r.top+r.height/2);
        ev(b,'mousedown',{clientX:x,clientY:y}); ev(b,'mouseup',{clientX:x,clientY:y}); ev(b,'click',{clientX:x,clientY:y});
        var ne=R.errors.slice(before);
        R.controls.push({name:n,kind:'زر',ok:ne.length===0,err:ne.join(' | ')});
        if(ne.length) say('الزر "'+n+'" عمل خطأ: '+ne[0].slice(0,80));
      }, 120*i);
    });
    setTimeout(function(){
      var c=document.querySelector('canvas');
      if(c&&vis(c)){
        say('بجرب الشاشة: بضغط وبحرك وأدوس أسهم');
        var r=c.getBoundingClientRect(), x=Math.round(r.left+r.width/2), y=Math.round(r.top+r.height/2);
        var before=R.errors.length;
        ev(c,'mousedown',{clientX:x,clientY:y}); ev(c,'mousemove',{clientX:x+24,clientY:y+12}); ev(c,'mouseup',{clientX:x,clientY:y});
        ['ArrowRight','ArrowLeft','ArrowUp',' '].forEach(function(k){ try{ c.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true})); window.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true})); }catch(e){} });
        R.controls.push({name:'الشاشة (لمس وأزرار كيبورد)',kind:'canvas',ok:R.errors.length===before,err:R.errors.slice(before).join(' | ')});
      }
      say('بستنى الشاشة ترسم وبتأكد إن فيه حاجة ظاهرة');
      setTimeout(function(){
        var cc=document.querySelector('canvas'), painted=null;
        if(cc&&cc.width&&cc.height){ try{ painted=cc.toDataURL('image/png').length>3000; }catch(e){ painted=null; } }
        R.painted=painted; R.ms=Date.now()-R.t0;
        R.counts={buttons:buttons().length,inputs:inputs().length};
        say('خلصت الاختبار · '+(R.errors.length?('فيه '+R.errors.length+' خطأ'):'مفيش أخطاء')+(painted===false?' · الشاشة فاضية':''));
        parent.postMessage({__harness:R},'*');
      },900);
    }, 120*bs.length+200);
  }
  function go(){ setTimeout(step,500); }
  if(document.readyState==='complete') go(); else window.addEventListener('load',go);
})();
`;

const RUN_CSP = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'unsafe-eval\'; style-src \'unsafe-inline\'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src \'none\'; form-action \'none\'; base-uri \'none\'">';
function withCSP(html){
  const h=String(html==null?'':html);
  if(/<head[^>]*>/i.test(h)) return h.replace(/<head[^>]*>/i, m=>m+RUN_CSP);
  if(/<html[^>]*>/i.test(h)) return h.replace(/<html[^>]*>/i, m=>m+'<head>'+RUN_CSP+'</head>');
  return RUN_CSP+h;
}
function withHarness(html){
  const tag='<script>'+HARNESS+'<\/script>';
  const doc=withCSP(html);
  if(/<\/body>/i.test(doc)) return doc.replace(/<\/body>/i,tag+'</body>');
  return doc+tag;
}
function runSandbox(html,ms){
  return new Promise(res=>{
    const slot=$('#frameslot'); slot.innerHTML='';
    const f=document.createElement('iframe');
    f.className='frame';
    f.setAttribute('sandbox','allow-scripts allow-pointer-lock');
    let done=false;
    const onMsg=e=>{ if(e.data&&e.data.__harness&&!done){ done=true; window.removeEventListener('message',onMsg); res(e.data.__harness); } };
    window.addEventListener('message',onMsg);
    setTimeout(()=>{ if(!done){ done=true; window.removeEventListener('message',onMsg); res({timeout:true,errors:['الصفحة ما بعتتش نتيجة الاختبار'],controls:[]}); } }, ms);
    f.srcdoc=withHarness(html);
    slot.appendChild(f);
  });
}
function problemsOf(r){
  const out=[];
  if(r.timeout) out.push('الصفحة ما اشتغلتش أو ما ردتش على الاختبار');
  (r.errors||[]).forEach(e=>out.push(e));
  (r.controls||[]).forEach(c=>{ if(!c.ok) out.push('التحكم "'+c.name+'" عمل مشكلة: '+(c.err||'خطأ')); });
  if(r.painted===false) out.push('الشاشة (canvas) فاضية، مفيش رسم ظاهر');
  return out;
}
function cleanQuery(q){
  const t=String(q||'');
  const m=t.match(/\b(ReferenceError|TypeError|SyntaxError|RangeError|URIError|EvalError|DOMException|QuotaExceededError|SecurityError)\b[^.!?\n]{0,90}/);
  if(m){
    let s=m[0].replace(/[()"'\.:]/g,' ').replace(/\s+/g,' ').trim();
    s=s.replace(/\b[A-Za-z_$][\w$]{2,}(?=\s+is not (defined|a function))/,'');
    s=s.replace(/[^\x00-\x7F]/g,' ').replace(/\s+/g,' ').trim();
    return (s+' javascript').split(/\s+/).slice(0,10).join(' ');
  }
  const latin=(t.match(/[A-Za-z][A-Za-z0-9_$\- ]{2,}/g)||[]).join(' ').replace(/\s+/g,' ').trim();
  return (latin||t).split(/\s+/).slice(0,12).join(' ');
}
function unent(t){
  return String(t||'').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
}
async function lookupSources(q){
  const out=[];
  const query=cleanQuery(q)||String(q||'').slice(0,80);
  try{
    const u='https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&site=stackoverflow&pagesize=3&q='+encodeURIComponent(query);
    const r=await fetch(u);
    if(r.ok){
      const j=await r.json();
      (j.items||[]).slice(0,3).forEach(it=>{ if(it&&it.title) out.push({t:unent(it.title).slice(0,220),s:'stackoverflow.com'}); });
    }
  }catch(e){}
  try{
    const u='https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=2&format=json&origin=*&srsearch='+encodeURIComponent(query);
    const r=await fetch(u);
    if(r.ok){
      const j=await r.json();
      ((j.query&&j.query.search)||[]).forEach(x=>out.push({t:String(x.snippet||'').replace(/<[^>]+>/g,'').replace(/\s+/g,' ').slice(0,220),s:'en.wikipedia.org/wiki/'+encodeURIComponent(x.title)}));
    }
  }catch(e){}
  if(!out.length){
    try{
      const r=await fetch('https://api.duckduckgo.com/?q='+encodeURIComponent(query)+'&format=json&no_html=1&skip_disambig=1');
      if(r.ok){
        const j=await r.json();
        if(j.AbstractText) out.push({t:String(j.AbstractText).slice(0,220),s:'duckduckgo.com'});
      }
    }catch(e){}
  }
  return out.slice(0,4);
}
let srcKeys=LS.get('src_keys',{});
let consulted=[];
let srcLog=[];
function logSrc(name,status,count){
  const e=srcLog.find(x=>x.name===name);
  if(e){ if(status==='ok'||e.status!=='ok'){ e.status=status; e.count=Math.max(e.count||0,count||0); } }
  else srcLog.push({name:name,status:status,count:count||0});
  renderSrcLog();
}
function renderSrcLog(){
  const el=$('#srclog'); if(!el) return;
  el.innerHTML='';
  if(!srcLog.length){ el.style.display='none'; return; }
  el.style.display='block';
  const t=document.createElement('div'); t.className='consT'; t.textContent='المصادر اللي اتفتحت في الرن ده:';
  el.appendChild(t);
  srcLog.forEach(c=>{
    const ch=document.createElement('span');
    ch.className='chip '+(c.status==='ok'?'ok':(c.status==='nokey'?'nokey':(c.status==='fail'?'fail':'empty')));
    ch.textContent=c.name+(c.status==='ok'?(' · '+c.count):(c.status==='nokey'?' · مفيش مفتاح':(c.status==='fail'?' · فشل':' · مفيش نتايج')));
    el.appendChild(ch);
  });
}
const SRC_DEFS=[
 {id:'tavily',name:'Tavily',ph:'tvly-…',note:'بحث ويب'},
 {id:'serper',name:'Serper',ph:'serper key',note:'بحث جوجل'},
 {id:'wolfram',name:'WolframAlpha',ph:'APPID',note:'حساب ومعلومات'},
 {id:'sketchfab',name:'Sketchfab',ph:'token',note:'موديلات 3D'},
 {id:'meshy',name:'Meshy/Tripo',ph:'key',note:'توليد 3D'},
 {id:'replicate',name:'Replicate/Flux',ph:'r8_…',note:'توليد صور'},
 {id:'runway',name:'Runway/Kling',ph:'key',note:'فيديو'},
 {id:'huggingface',name:'Hugging Face',ph:'hf_… (اختياري)',note:'موديلات مفتوحة'}
];
function srcStatus(name,st,count){
  const ex=consulted.find(x=>x.name===name);
  if(ex){ ex.status=st; ex.count=count||ex.count||0; } else { consulted.push({name:name,status:st,count:count||0}); }
  logSrc(name,st,count);
}
async function trySrc(name,fn){
  try{
    const r=await fn();
    if(r===null){ srcStatus(name,'nokey'); return []; }
    if(!r||!r.length){ srcStatus(name,'empty'); return []; }
    srcStatus(name,'ok',r.length); return r;
  }catch(e){ srcStatus(name,'fail'); return []; }
}
function mk(src,title,url){ const t=String(title||'').replace(/\s+/g,' ').trim(); return t?{s:src,t:t.slice(0,170),u:url||''}:null; }

function arq(t){
  const stop=/(اعمل|اعمللي|اكتب|لي|عايز|محتاج|تطبيق|برنامج|لعبة|صفحة|موقع|من فضلك|لو سمحت|بتاع|بتاعة|النهارده|دلوقتي)/g;
  return String(t||'').replace(stop,' ').replace(/\s+/g,' ').trim().split(' ').slice(0,6).join(' ');
}
async function wikiSearch(q,lang){
  const host=lang+'.wikipedia.org';
  const r=await fetch('https://'+host+'/w/api.php?action=query&list=search&srlimit=2&format=json&origin=*&srsearch='+encodeURIComponent(q));
  if(!r.ok) return [];
  const j=await r.json();
  const out=[];
  for(const x of ((j.query&&j.query.search)||[])){
    const url='https://'+host+'/wiki/'+encodeURIComponent(String(x.title).replace(/ /g,'_'));
    let snip=String(x.snippet||'').replace(/<[^>]+>/g,'');
    try{
      const s=await fetch('https://'+host+'/api/rest_v1/page/summary/'+encodeURIComponent(x.title));
      if(s.ok){ const sj=await s.json(); if(sj&&sj.extract) snip=sj.extract.slice(0,220); }
    }catch(e){}
    const it=mk(lang==='ar'?'ويكيبيديا':'Wikipedia',snip,url);
    if(it) out.push(it);
  }
  return out;
}
async function ghSearch(q){
  const out=[];
  const r=await fetch('https://api.github.com/search/repositories?per_page=3&q='+encodeURIComponent(q),{headers:{'Accept':'application/vnd.github+json'}});
  if(r.ok){ const j=await r.json(); ((j.items)||[]).forEach(it=>{ const x=mk('GitHub',it.full_name+' · '+(it.description||''),it.html_url); if(x) out.push(x); }); }
  const r2=await fetch('https://api.github.com/search/issues?per_page=2&q='+encodeURIComponent(q),{headers:{'Accept':'application/vnd.github+json'}});
  if(r2.ok){ const j=await r2.json(); ((j.items)||[]).forEach(it=>{ const x=mk('GitHub',it.title,it.html_url); if(x) out.push(x); }); }
  return out;
}
async function seSearch(q){
  const r=await fetch('https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&site=stackoverflow&pagesize=3&q='+encodeURIComponent(q));
  if(!r.ok) return [];
  const j=await r.json();
  return ((j.items)||[]).map(it=>mk('Stack Overflow',unent(it.title),it.link)).filter(Boolean);
}
function looksWeather(t){ return /(طقس|جو\b|الجو|حرارة|مطر|رياح|رطوبة|weather|forecast|temperature)/i.test(String(t||'')); }
async function weatherSearch(topic){
  const m=String(topic||'').match(/(?:في|ب|at|in)\s+([\p{L}\s]{3,30})/u);
  const place=(m?m[1]:String(topic||'')).replace(/(الطقس|الجو|النهارده|دلوقتي|بكرة|weather|forecast)/gi,'').trim().slice(0,40)||'Cairo';
  const g=await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=ar&name='+encodeURIComponent(place));
  if(!g.ok) return [];
  const gj=await g.json();
  const hit=(gj.results||[])[0];
  if(!hit) return [];
  const w=await fetch('https://api.open-meteo.com/v1/forecast?latitude='+hit.latitude+'&longitude='+hit.longitude+'&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&timezone=auto');
  if(!w.ok) return [];
  const wj=await w.json();
  const c=wj.current||{};
  const txt='الطقس دلوقتي في '+hit.name+': '+c.temperature_2m+'° · رطوبة '+c.relative_humidity_2m+'% · رياح '+c.wind_speed_10m+' كم/س';
  return [mk('Open-Meteo',txt,'https://open-meteo.com/')].filter(Boolean);
}
async function tavilySearch(q){
  const k=srcKeys.tavily; if(!k) return null;
  const r=await fetch('https://api.tavily.com/search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({api_key:k,query:q,max_results:3,include_answer:true})});
  if(!r.ok) throw new Error('tavily '+r.status);
  const j=await r.json();
  const out=[];
  if(j.answer) out.push(mk('Tavily',j.answer,''));
  (j.results||[]).forEach(x=>{ const it=mk('Tavily',x.title,x.url); if(it) out.push(it); });
  return out;
}
async function serperSearch(q){
  const k=srcKeys.serper; if(!k) return null;
  const r=await fetch('https://google.serper.dev/search',{method:'POST',headers:{'Content-Type':'application/json','X-API-KEY':k},body:JSON.stringify({q:q,num:4})});
  if(!r.ok) throw new Error('serper '+r.status);
  const j=await r.json();
  return ((j.organic)||[]).map(x=>mk('Serper',x.title,x.link)).filter(Boolean);
}
async function wolframAsk(q){
  const k=srcKeys.wolfram; if(!k) return null;
  const r=await fetch('https://api.wolframalpha.com/v1/result?appid='+encodeURIComponent(k)+'&i='+encodeURIComponent(q));
  if(!r.ok) throw new Error('wolfram '+r.status);
  const t=await r.text();
  return [mk('WolframAlpha',t,'https://www.wolframalpha.com/input?i='+encodeURIComponent(q))].filter(Boolean);
}
async function hfSearch(q){
  const k=srcKeys.huggingface;
  const h=k?{'Authorization':'Bearer '+k}:{};
  const r=await fetch('https://huggingface.co/api/models?limit=3&search='+encodeURIComponent(q),{headers:h});
  if(!r.ok) return [];
  const j=await r.json();
  return (j||[]).map(x=>mk('Hugging Face',x.id+' · '+(x.pipeline_tag||''),'https://huggingface.co/'+x.id)).filter(Boolean);
}
function sketchfabSearch(q){ return srcKeys.sketchfab?null:null; }

async function webSearch(q,latinQ){
  const raw=String(q||'').trim().slice(0,120);
  const query=(latinQ!==undefined?String(latinQ||''):cleanQuery(q))||raw;
  consulted=[];
  const [ar,en,gh,se,tv,sp,wf,hf,wt]=await Promise.all([
    trySrc('ويكيبيديا',()=>wikiSearch(arq(raw)||raw||query,'ar')),
    trySrc('Wikipedia',()=>wikiSearch(query,'en')),
    trySrc('GitHub',()=>ghSearch(query)),
    trySrc('Stack Overflow',()=>seSearch(query)),
    trySrc('Tavily',()=>tavilySearch(query)),
    trySrc('Serper',()=>serperSearch(query)),
    trySrc('WolframAlpha',()=>wolframAsk(query)),
    trySrc('Hugging Face',()=>hfSearch(query)),
    looksWeather(q)?trySrc('Open-Meteo',()=>weatherSearch(q)):Promise.resolve([])
  ]);
  const out=[].concat(ar,en,tv,sp,wf,gh,se,hf,wt);
  const seen={};
  return out.filter(x=>{ const k=String(x.t).toLowerCase(); if(seen[k]) return false; seen[k]=1; return true; }).slice(0,10);
}
function browseRender(queries,results){
  $('#browsecard').style.display='block';
  const box=$('#browseres'); box.innerHTML='';
  const q=document.createElement('div'); q.className='q'; q.textContent='دورت على: '+queries.join(' · ');
  box.appendChild(q);
  if(!results||!results.length){
    const n=document.createElement('div'); n.className='none'; n.textContent='مفيش نتايج واضحة، هيسأل أكتر من موديل ويجمع اللي متفقين عليه';
    box.appendChild(n); $('#browsesub').textContent='مفيش نتايج'; return;
  }
  results.forEach(x=>{
    const d=document.createElement('div'); d.className='res';
    const s=document.createElement('span'); s.className='src'; s.textContent=x.s;
    const a=document.createElement('a'); a.textContent=x.t; a.href=x.u||'#'; a.target='_blank'; a.rel='noopener';
    d.append(s,a); box.appendChild(d);
  });
  const srcs=[]; results.forEach(x=>{ if(srcs.indexOf(x.s)<0) srcs.push(x.s); });
  $('#browsesub').textContent=results.length+' نتيجة من '+srcs.join(' · ');
  const cb=document.createElement('div'); cb.className='cons';
  const ttl=document.createElement('div'); ttl.className='consT'; ttl.textContent='المصادر اللي اتفتحت في اللفة دي:';
  cb.appendChild(ttl);
  (consulted||[]).forEach(c=>{
    const ch=document.createElement('span'); ch.className='chip '+(c.status==='ok'?'ok':(c.status==='nokey'?'nokey':(c.status==='fail'?'fail':'empty')));
    ch.textContent=c.name+(c.status==='ok'?(' · '+c.count):(c.status==='nokey'?' · مفيش مفتاح':(c.status==='fail'?' · فشل':' · مفيش نتايج')));
    cb.appendChild(ch);
  });
  box.appendChild(cb);
}
async function consensus(problem,sources,actives){
  const sys='أنت مهندس برمجيات خبير. عندك مشكلة في صفحة HTML/JS ومصادر من الويب. قول الحل التقني الصح بخطوات قصيرة ومحددة.';
  const user='المشكلة:\n'+problem+'\n\nمصادر لقيتها:\n'+(sources.map(x=>'- '+x.t+' ('+x.s+')').join('\n')||'مفيش');
  const answers=[];
  await Promise.all(actives.slice(0,3).map(async p=>{
    try{
      const t=await ask(p,sys,user,700,0.3);
      answers.push([p.id,t]); monTest('حل من '+p.name+': '+t.slice(0,70),'ok');
    }catch(e){ monTest('مقدرتش أسأل '+p.name,'bad'); }
  }));
  if(!answers.length) return '';
  const all=answers.map(a=>'— '+byId(a[0]).name+':\n'+a[1]).join('\n\n');
  const merged=await ask(byId(answers[0][0]),'أنت بتجمع آراء مهندسين على نفس المشكلة. طلّع الحل اللي الكل متفق عليه، ولو فيه خلاف اختار الأصح بجملة سبب واحدة. باختصار.','المشكلة:\n'+problem+'\n\nالآراء:\n'+all,700,0.3);
  return merged;
}
function extractHtml(text){
  let t=String(text||'').trim();
  const fence=t.match(/```(?:html)?\s*([\s\S]*?)```/i);
  if(fence) t=fence[1].trim();
  const i=t.search(/<!doctype html|<html/i);
  if(i>0) t=t.slice(i);
  return t.trim();
}

/* ---------- chat rendering ---------- */
function clearChat(){ $('#msgs').innerHTML=''; }
function roundHeader(txt){ const d=document.createElement('div'); d.className='round'; d.innerHTML='<span>'+esc(txt)+'</span>'; $('#msgs').appendChild(d); rec('round','','',txt); }
function addMsg(p,note){
  const row=document.createElement('div'); row.className='msg';
  const av=document.createElement('div'); av.className='av'; av.style.background=p.color; av.textContent=p.name.slice(0,2);
  const bub=document.createElement('div'); bub.className='bub pend';
  const who=document.createElement('div'); who.className='who'; who.style.color=p.color; who.textContent=p.name+(note?' · '+note:'');
  const body=document.createElement('div'); body.textContent='بيفكر…';
  bub.append(who,body); row.append(av,bub); $('#msgs').appendChild(row);
  return {
    set(t){ bub.classList.remove('pend'); body.textContent=t; },
    err(m){ bub.classList.remove('pend'); bub.classList.add('err'); body.textContent=m; }
  };
}

/* ---------- modes ---------- */
function activesFor(demo){ return demo?PROVIDERS.slice(0,3):PROVIDERS.filter(p=>enabled[p.id]&&usable(p.id)); }
function noKeyMessage(){
  const sel=PROVIDERS.filter(p=>enabled[p.id]);
  const missing=sel.filter(p=>!usable(p.id)).map(p=>p.name);
  if(!sel.length) return 'مفيش موديل متشغّل. شغّل Gemini — بيشتغل من غير مفتاح.';
  if(missing.length===sel.length) return 'الموديلات اللي مختارها محتاجة مفتاح منك: '+missing.join(' · ')+'. Gemini شغال من غير مفتاح.';
  return 'المفاتيح الناقصة: '+missing.join(' · ')+'. كمّل المفتاح أو اقفل الموديل ده.';
}
function showDeadEnd(title,detail,lines){
  $('#codestage').style.display='block';
  $('#codetitle').textContent=title;
  $('#codetag').textContent=detail;
  $('#codebox').textContent=detail;
  const slot=$('#frameslot');
  slot.innerHTML='';
  const d=document.createElement('div'); d.className='ph';
  d.style.cssText='padding:14px;font-size:13px;line-height:1.8;color:#8c2f2a;background:#fdeaea;border-radius:10px';
  d.textContent=detail; slot.appendChild(d);
  (lines||[]).forEach(l=>logLine(l[0],l[1],l[2]));
}
function setMode(m){
  mode=m;
  document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('on',t.dataset.mode===m));
  $('#roundswrap').style.display=m==='text'?'block':'none';
  $('#go').textContent=m==='text'?'ابدأ':(m==='code'?'ابني اللعبة':'اعمل الصورة');
  const tw=$('#turnwrap'); if(tw) tw.style.display=m==='image'?'block':'none';
  $('#topic').placeholder=m==='text'?'مثال: اكتب لي بروميت صورة سينمائية لشخص الساعة 7 الصبح':(m==='code'?'مثال: اعمل لعبة بسيطة بضغط فيها على دايرة وبتزيد النقاط':'مثال: صورة سينمائية لشخص واقف على رصيف محطة الساعة 7 الصبح');
  paintWillUse();
}
function logLine(st,cls,txt){
  if(cur){ cur.log.push({st:st,cls:cls,txt:txt}); touch(); }
  const d=document.createElement('div'); d.className='line';
  const s=document.createElement('span'); s.className='st '+cls; s.textContent=st;
  const t=document.createElement('span'); t.textContent=txt;
  d.append(s,t); $('#testlog').appendChild(d);
}
function showFinal(text,topic){
  lastText=String(text||'').trim(); lastTopic=topic;
  $('#out').textContent=lastText;
  $('#finaltag').textContent='جاهز للنسخ · '+topic+(usedModel?' · '+usedModel:'');
  $('#final').style.display='block';
  $('#final').scrollIntoView({behavior:'smooth',block:'start'});
}

async function runText(){
  const topic=$('#topic').value.trim();
  const demo=$('#demo').checked;
  const R=parseInt($('#rounds').value,10)||2;
  const actives=activesFor(demo);
  if(!actives.length){ toast('حط مفتاح واحد على الأقل، أو شغّل وضع التجربة'); return; }
  $('#chat').style.display='block'; $('#final').style.display='none'; clearChat();
  $('#codestage').style.display='none'; $('#imgout').style.display='none';
  lastText=''; lastTopic=topic; monOpen(); monClear(); monStep('الموديلات بتجاوب…');
  const tr={};
  for(let r=1;r<=R;r++){
    roundHeader('الجولة '+AR(r)+(r>1?' · يشوفوا إجابات بعض':' · كل واحد يجاوب لوحده'));
    const snap=Object.assign({},tr);
    await Promise.all(actives.map(async (p,i)=>{
      const others=Object.keys(snap).filter(id=>id!==p.id);
      const prevBlock=others.length
        ? 'إجابات باقي المساعدين:\n'+others.map(id=>'— '+byId(id).name+':\n'+snap[id]).join('\n\n')
        : 'إجابتك السابقة:\n'+(snap[p.id]||'');
      const box=addMsg(p, r===1?'':(others.length?'يشوف الباقي':'يحسّن إجابته'));
      const rid=p.id+'-'+r;
      monRow(rid,p.name+' · بيكتب…');
      try{
        const txt=demo
          ? await demoAnswer(p,topic,r,i,c=>monText(rid,c))
          : await ask(p,SYS(topic), r===1?P1(topic):P2(topic,prevBlock),900,0.8,c=>monText(rid,c));
        tr[p.id]=txt; box.set(txt); rec('ai',p.id,p.name,txt); monDone(rid,p.name+' خلص',false);
      }catch(e){ box.err(String(e&&e.message||e)); rec('ai',p.id,p.name,String(e&&e.message||e),true); monDone(rid,p.name+': '+String(e&&e.message||e).slice(0,60),true); }
    }));
  }
  const answered=Object.keys(tr);
  if(!answered.length){ roundHeader('مفيش إجابات'); monStep('مفيش إجابات'); return; }
  roundHeader('التجميع النهائي');
  const synth=actives.find(p=>tr[p.id])||byId(answered[0]);
  const box=addMsg(synth,'يلخّص كلام الكل في مخرج واحد');
  monStep('التجميع النهائي · '+synth.name+' بيكتب المخرج');
  monRow('final',synth.name+' · بيجمّع المخرج النهائي…');
  let finalText='';
  try{
    const all=answered.map(id=>'— '+byId(id).name+':\n'+tr[id]).join('\n\n');
    finalText=demo?await demoFinal(c=>monText('final',c)):await ask(synth,SYS(topic),PF(topic,all),900,0.6,c=>monText('final',c));
    box.set(finalText); rec('ai',synth.id,synth.name,finalText); monDone('final','المخرج جاهز',false);
  }catch(e){
    box.err(String(e&&e.message||e));
    finalText=answered.map(id=>tr[id]).join('\n');
    monDone('final','التجميع فشل',true);
  }
  monStep('خلص');
  if(!String(finalText||'').trim()){ toast('المخرج فاضي، جرّب تاني'); return; }
  showFinal(finalText,topic);
  if(cur){ cur.final=finalText; cur.topic=topic||cur.topic; cur.mode='text'; touch(); renderSessions(); }
}

let liveBuf={};
function liveCode(id,chunk){
  if(!liveBuf[id]) liveBuf[id]='';
  liveBuf[id]+=chunk;
  const b=$('#codebox');
  if(b){ b.textContent=liveBuf[id]; b.scrollTop=b.scrollHeight; }
}

/* ---------- contract + scope ---------- */
const SYS_SCOPE='إنت بتكتب نطاق شغل صادق قبل البناء. اكتب بالعربي في نقاط قصيرة ومرقّمة:\n١) إيه اللي هيتعمل بالظبط\n٢) إيه اللي هيشتغل\n٣) إيه اللي هيتشال\n٤) إيه اللي مش هيكون موجود خالص\n٥) حجم الملف اللي هنطلعه دلوقتي (كيلوبايت عادةً)\n٦) تقدير حجم المشروع الحقيقي زي ما المستخدم وصفه (كود + أصول + محرك): رقم واضح بالميجا أو الجيجا\n٧) آخر سطر بالظبط كده: "المسار: جوه الصفحة" لو ينفع يتعمل ويشتغل جوه المتصفح، أو "المسار: بره الصفحة" لو محتاج محرك ألعاب أو أدوات مش بتشتغل في صفحة ويب.\nممنوع أي وعد مستحيل. لو الطلب ضخم قول الحقيقة في السطر ٦ والمسار.';
const P_SCOPE=(t,notes)=>'الطلب: '+t+(notes?'\n\nمعلومات من المصادر:\n'+notes:'')+'\n\nاكتب النطاق.';
const SYS_CONTRACT='إنت بتحوّل طلب المستخدم لعقد تنفيذ. رد بـ JSON بس: مصفوفة نصوص، كل عنصر شرط واحد محدد وقابل للفحص (الموضوع، التحكم، الميزات، الشكل). من ٣ لـ ٨ عناصر. مثال: ["لعبة سباق سيارات","زرار بدء","عداد سرعة"]. ممنوع أي كلام تاني.';
const SYS_VERIFY='إنت مراجع صارم. بتقارن اللي اتبنى بالطلب الأصلي بند بند. مش بتجامل. رد بـ JSON بس: {"missing":["..."],"substituted":["..."]}';
const P_VERIFY=(t,contract,html)=>'الطلب الأصلي: '+t+'\n\nالعقد:\n'+contract.map((c,i)=>(i+1)+'. '+c).join('\n')+'\n\nالكود اللي اتبنى (نص):\n'+String(html).slice(0,7000)+'\n\nقارن بند بند: هل المبني هو نفس اللي اتطلب؟ اذكر اللي ناقص في missing، واللي اتعمل بداله حاجة تانية في substituted. لو تمام رد {"missing":[],"substituted":[]}.';
function tokensOf(s){ return String(s||'').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,' ').split(/\s+/).filter(w=>w.length>3); }
function contractCheck(html,contract){
  const h=String(html||'').toLowerCase(); const miss=[];
  (contract||[]).forEach(item=>{
    const toks=tokensOf(item);
    if(!toks.length) return;
    const hit=toks.some(t=>h.indexOf(t)>=0);
    if(!hit) miss.push(item);
  });
  return miss;
}
function parseArr(t){
  const m=/\[[\s\S]*\]/.exec(String(t||''));
  if(!m) return null;
  try{ const j=JSON.parse(m[0]); return Array.isArray(j)?j.map(x=>String(x)).filter(Boolean):null; }catch(e){ return null; }
}
function parseGaps(t){
  const m=/\{[\s\S]*\}/.exec(String(t||''));
  if(!m) return {missing:[],substituted:[]};
  try{ const j=JSON.parse(m[0]); return {missing:(j.missing||[]).map(String),substituted:(j.substituted||[]).map(String)}; }catch(e){ return {missing:[],substituted:[]}; }
}
function fallbackContract(t){
  return String(t||'').split(/[،,.\n]| و /).map(x=>x.trim()).filter(x=>x.length>4).slice(0,6);
}
function renderContract(list,gaps){
  const el=$('#contract'); if(!el) return;
  el.innerHTML='';
  const t=document.createElement('div'); t.style.cssText='font-size:12.5px;color:#667781;margin-bottom:6px'; t.textContent='العقد اللي هنقيس عليه قبل التسليم:';
  el.appendChild(t);
  list.forEach((c,i)=>{
    const d=document.createElement('div');
    const bad=(gaps||[]).some(g=>String(g).trim()===String(c).trim());
    d.style.cssText='font-size:13px;line-height:1.8;color:'+(bad?'#a4282a':'#0b6b3a');
    d.textContent=(bad?'✕ ':'✓ ')+(i+1)+'. '+c;
    el.appendChild(d);
  });
}

async function runCode(){
  const topic=$('#topic').value.trim();
  const demo=$('#demo').checked;
  const actives=activesFor(demo);
  if(!topic){ toast('اكتب الطلب الأول'); $('#topic').focus(); return; }
  if(!actives.length){
    $('#codestage').style.display='block';
    const msg=noKeyMessage();
    showDeadEnd('محتاج مفتاح موديل','المشكلة: مفيش مفتاح متسجل للموديل المختار. '+msg,[['✕','bad',msg]]);
    $('#codestage').scrollIntoView({behavior:'smooth',block:'start'});
    return;
  }
  $('#final').style.display='none'; $('#imgout').style.display='none'; $('#chat').style.display='none';
  $('#codestage').style.display='block'; $('#testlog').innerHTML=''; $('#codebox').textContent='الكود هيظهر هنا لحظة بلحظة…';
  $('#frameslot').innerHTML='<div class="ph">النتيجة هتشتغل هنا بعد ما الكود يخلص</div>';
  $('#codetitle').textContent='بيبني…'; $('#codetag').textContent='';
  $('#scopecard').style.display='none'; $('#scope').textContent=''; $('#contract').innerHTML=''; $('#gaps').style.display='none'; $('#gaps').textContent='';
  lastTopic=topic; lastHtml=''; demoRepairs=0; liveBuf={}; srcLog=[]; renderSrcLog();
  monOpen(); monClear(); monStep('الموديلات بتكتب الكود…');
  try{
    monStep('بيدور بره على الطلب ده معناه إيه…');
    logLine('⌕','work','بيدور بره على الطلب ده معناه إيه…');
    const lq=(cleanQuery(topic)||'').replace(/[^\x00-\x7F]/g,' ').replace(/\s+/g,' ').trim();
    const qs=[topic].concat(lq?[lq+' gameplay mechanics']:[]);
    const seen={}, srcs=[];
    for(const q of qs.slice(0,2)){
      try{ const r=await webSearch(q,lq||q); (r||[]).forEach(x=>{ const k=x.u||x.t; if(!seen[k]){ seen[k]=1; srcs.push(x); } }); }catch(e){}
    }
    browseRender(qs.slice(0,3),srcs);
    logLine('↗','work','المتصفح جاب '+AR(srcs.length)+' نتيجة');
    const notes=srcs.length?srcs.slice(0,8).map(x=>'- '+x.t+' ('+x.s+')').join('\n'):'';
    monStep('بيكتب نطاق الشغل قبل ما يبني…');
    logLine('⌂','work','بيكتب نطاق الشغل: إيه اللي هيتعمل وإيه اللي مش هيتعمل…');
    let scopeText='';
    try{ scopeText = demo? DEMO_SCOPE : await ask(actives[0],SYS_SCOPE,P_SCOPE(topic,notes),700,0.4,null); }catch(e){ scopeText=''; }
    if(scopeText){
      $('#scope').textContent=scopeText;
      const mp=/المسار\s*[:：]\s*([^\n]+)/.exec(scopeText);
      const path=mp?mp[1]:'جوه الصفحة';
      const out=/بره|خارج|محرك|Unity|Unreal/i.test(path);
      const pl=$('#pathline');
      pl.style.display='block';
      pl.textContent=out?('المسار: الكود والملفات تتسلّم وتتجرّب بره الصفحة · '+path.slice(0,90)):('المسار: بيشتغل جوه الصفحة على أي جهاز · '+path.slice(0,90));
      pl.style.background=out?'#fdf3e6':'#e6f4ec';
      pl.style.color=out?'#8a5a12':'#0b6b3a';
      pl.style.border='1px solid '+(out?'#f0d6ad':'#c9e9d7');
      logLine(out?'⌂':'✓',out?'work':'ok',out?'المسار: بره الصفحة — هنطلّع الكود والملفات عشان تتجرّب بره':'المسار: جوه الصفحة');
      $('#scopetag').textContent='اتكتب قبل البناء · '+topic;
      $('#scopecard').style.display='block';
      logLine('✓','ok','النطاق اتكتب');
    }
    let contract=[];
    try{ const ct = demo? DEMO_CONTRACT : await ask(actives[0],SYS_CONTRACT,'الطلب: '+topic,220,0.2,null); contract=parseArr(ct)||fallbackContract(topic); }catch(e){ contract=fallbackContract(topic); }
    if(!contract.length) contract=fallbackContract(topic);
    renderContract(contract,[]);
    logLine('✓','ok','العقد: '+AR(contract.length)+' بند هنقيس عليهم قبل التسليم');
    logLine('١','work','الموديلات بتكتب الكود، كل واحد لوحده…');
    const drafts=[];
    await Promise.all(actives.map(async (p)=>{
      monRow(p.id,p.name+' · بيكتب كود…');
      try{
        const code=demo?await demoCode(c=>{monText(p.id,c);liveCode(p.id,c);}):await ask(p,SYS_CODE,P_CODE(topic)+notes,4500,0.5,c=>{monText(p.id,c);liveCode(p.id,c);});
        drafts.push([p.id,code]);
        monDone(p.id,p.name+' كتب '+AR(Math.round(code.length/1024))+' كيلو حرف',false);
        logLine('✓','ok',p.name+' كتب نسخة ('+AR(Math.round(code.length/1024))+' كيلو حرف)');
      }catch(e){
        monDone(p.id,p.name+': '+String(e&&e.message||e).slice(0,60),true);
        logLine('✕','bad',p.name+': '+String(e&&e.message||e).slice(0,120));
      }
    }));
    if(!drafts.length){
      const sel=actives.map(p=>p.name).join(' · ');
      const msg='الموديلات اللي جرّبتها ('+sel+') مردتش. لو المفتاح غلط أو الرصيد خلص، ده اللي بيحصل. راجع المفتاح في "مفاتيح الموديلات" أو جرّب موديل تاني.';
      showDeadEnd('محدش رجّع كود',msg,[['✕','bad',msg]]);
      monStep('محدش رجّع كود');
      return;
    }
    let html;
    if(drafts.length===1){
      html=extractHtml(drafts[0][1]);
      logLine('·','work','نسخة واحدة، مفيش دمج');
      monStep('نسخة واحدة، مفيش دمج');
    }else{
      monStep('بيدمج النسخ في نسخة واحدة…');
      logLine('٢','work','بيدمج النسخ في نسخة واحدة…');
      const synth=actives.find(p=>drafts.some(d=>d[0]===p.id))||byId(drafts[0][0]);
      const all=drafts.map(d=>'### '+byId(d[0]).name+'\n'+extractHtml(d[1])).join('\n\n');
      monRow('merge',synth.name+' · بيدمج…');
      html=extractHtml(demo?await demoCode(c=>{monText('merge',c);liveCode('merge',c);}):await ask(synth,SYS_CODE,P_MERGE_CODE(topic,all),6000,0.4,c=>{monText('merge',c);liveCode('merge',c);}));
      monDone('merge','النسخة النهائية جاهزة ('+AR(Math.round(html.length/1024))+' كيلو حرف)',false);
      logLine('✓','ok','الدمج خلص ('+AR(Math.round(html.length/1024))+' كيلو حرف)');
    }
    let ok=false;
    for(let attempt=1;attempt<=4;attempt++){
      monStep('اختبار في المتصفح · محاولة '+AR(attempt));
      logLine('▶','work','اختبار في متصفح جوه الصفحة (محاولة '+AR(attempt)+')…');
      const r=await runSandbox(html,9000);
      const clicked=(r.controls||[]).filter(x=>x.kind==='زر').length;
      const filled=(r.controls||[]).filter(x=>x.kind!=='زر'&&x.kind!=='canvas').length;
      const probs=problemsOf(r);
      if(!probs.length){
        monTest('✓ كل حاجة عدت: '+clicked+' زر، '+filled+' مدخل، والشاشة شغالة','ok');
        logLine('✓','ok','اختبرت '+AR(clicked)+' زر و'+AR(filled)+' مدخل وشاشة اللعب، كل حاجة عدت من غير أخطاء');
        ok=true; break;
      }
      monTest('✕ محاولة '+attempt+' فيها '+probs.length+' مشكلة','bad');
      logLine('✕','bad','اختبرت '+AR(clicked)+' زر و'+AR(filled)+' مدخل، لقيت '+AR(probs.length)+' مشكلة:');
      probs.slice(0,6).forEach(p=>logLine('·','bad','   '+p.slice(0,160)));
      if(attempt===4) break;
      monStep('بيدور على حل للمشكلة في المتصفح…');
      logLine('⌕','work','بيدور على حل للمشكلة دي في المتصفح…');
      const srcs=await webSearch(probs[0]);
      browseRender([cleanQuery(probs[0])||probs[0].slice(0,60)],srcs);
      if(srcs.length){
        monTest('لقيت '+srcs.length+' مصدر عن المشكلة','ok');
        srcs.slice(0,2).forEach(x=>logLine('↗','ok','مصدر ('+x.s+'): '+x.t.slice(0,110)));
      }else{
        monTest('مفيش مصادر واضحة','work');
        logLine('·','work','مفيش مصادر واضحة');
      }
      let guidance='';
      if(!demo&&(srcs.length<2||attempt>=2)){
        monStep('بيسأل أكتر من موديل ويجمع اللي متفقين عليه…');
        logLine('٣','work','بيسأل أكتر من موديل عن الحل ويجمع اللي متفقين عليه…');
        try{
          guidance=await consensus(probs[0],srcs,actives);
          if(guidance){ logLine('★','ok','اللي اتفقوا عليه: '+guidance.slice(0,140)); monStep('الموديلات اتفقت على حل، بيصلّح…'); }
        }catch(e){ logLine('·','work','مقدرتش أجمع آراء الموديلات'); }
      }else if(demo){
        logLine('·','work','وضع التجربة: مش بنسأل موديلات حقيقية');
      }
      monStep('بيصلّح ويعيد الاختبار…');
      logLine('✎','work','بيصلّح ويعيد الاختبار…');
      monRow('fix'+attempt,(drafts[0]?byId(drafts[0][0]).name:'الموديل')+' · بيصلّح…');
      html=extractHtml(demo?await demoFix(c=>{monText('fix'+attempt,c);liveCode('fix'+attempt,c);}):await ask(byId(drafts[0][0]),SYS_CODE,P_FIX(topic,html,probs,srcs,guidance),6000,0.3,c=>{monText('fix'+attempt,c);liveCode('fix'+attempt,c);}));
      monDone('fix'+attempt,'نسخة مصلّحة جاهزة للاختبار',false);
    }
    let gaps=contractCheck(html,contract), subs=[];
    if(!demo && ok && contract.length){
      monStep('بيقارن المبني بطلبك بند بند…');
      logLine('⌂','work','بيقارن المبني بطلبك بند بند…');
      try{
        const v=await ask(byId(drafts[0][0]),SYS_VERIFY,P_VERIFY(topic,contract,html),300,0.1,null);
        const g=parseGaps(v);
        subs=g.substituted.slice(0,4);
        g.missing.forEach(m=>{ if(gaps.indexOf(m)<0) gaps.push(m); });
      }catch(e){}
    }
    if(ok && gaps.length){
      logLine('✎','bad','المبني مش مطابق للطلب في '+AR(gaps.length)+' بند: '+gaps.join(' · ').slice(0,150));
      monStep('بيصلّح اللي ناقص عن الطلب…');
      try{
        const fixed=extractHtml(await ask(byId(drafts[0][0]),SYS_CODE,'المطلوب الأصلي: '+topic+'\n\nالكود الحالي:\n'+html+'\n\nالمراجع لقى إن دي ناقصة أو اتعمل بدالها حاجة تانية:\n'+gaps.concat(subs).map((x,i)=>(i+1)+'. '+x).join('\n')+'\n\nعدّل الكود عشان ينفّذ المطلوب الأصلي بالظبط، وسيب كل حاجة تانية شغالة. رد بالملف كامل بالكود بس.',6000,0.3,null));
        if(fixed && fixed.length>200){ html=fixed; const r2=await runSandbox(html,9000); ok=problemsOf(r2).length===0; gaps=contractCheck(html,contract); logLine(ok?'✓':'✕',ok?'ok':'bad','بعد التعديل: '+(ok?'التست عدّى':'لسه فيه مشاكل')+' · فاضل '+AR(gaps.length)+' بند مش مطابق'); }
      }catch(e){ logLine('·','work','مقدرتش أصلّح الفرق: '+String(e&&e.message||e).slice(0,80)); }
    }
    renderContract(contract,gaps);
    if(gaps.length||subs.length){
      $('#gaps').style.display='block';
      $('#gaps').textContent='اللي مقدرتش أعمله زي ما طلبت: '+gaps.join(' · ')+(subs.length?' · واتعمل بداله: '+subs.join(' · '):'');
    }
    lastHtml=html;
    if(cur){ cur.code=html; cur.topic=topic||cur.topic; cur.mode='code'; touch(); renderSessions(); }
    $('#codebox').textContent=html;
    const full=ok&&!gaps.length;
    monStep(full?'خلص · اللعبة جاهزة':'خلص · فيه حاجة ناقصة');
    $('#codetitle').textContent=full?'اللعبة جاهزة ومتجرّبة':(ok?'مقدرتش أعمل كل حاجة زي ما طلبت':'اللعبة فيها مشاكل لسه');
    $('#codetag').textContent=(full?'اختبرت كل زر ومدخل والشاشة، والمبني مطابق لطلبك · ':(ok?'التست عدّى بس فيه بنود من طلبك مش متعملة · ':'فيه مشاكل مش متصلحة · '))+topic;
    $('#codebox').textContent=html;
    if(full) logLine('★','ok','خلصت: اللعبة اتجرّبت زي ما المستخدم هيستخدمها وكل الأزرار اشتغلت، والمبني مطابق للطلب');
    else if(ok) logLine('★','work','خلصت بس فيه '+AR(gaps.length)+' بند من طلبك مش متعمل، ومكتوبين فوق');
  }catch(e){
    logLine('✕','bad','فشل: '+String(e&&e.message||e).slice(0,200));
    monStep('فشل: '+String(e&&e.message||e).slice(0,80));
    $('#codetitle').textContent='مقدرتش أكمّل';
  }
}

function pollinationsUrl(prompt,seedIn){
  const seed=seedIn||Math.floor(Math.random()*1000000);
  return 'https://image.pollinations.ai/prompt/'+encodeURIComponent(String(prompt).slice(0,900))+'?width=1024&height=640&nologo=true&referrer=maytark9-web.github.io&seed='+seed;
}
async function hfImage(prompt){
  const t=(LS.get('hf_key','')||'').trim();
  if(!t) throw new Error('مفيش مفتاح Hugging Face');
  const r=await fetch('https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell',{
    method:'POST',headers:{'Authorization':'Bearer '+t,'Content-Type':'application/json'},
    body:JSON.stringify({inputs:String(prompt).slice(0,900),parameters:{width:1024,height:640}})});
  const ct=(r.headers.get('content-type')||'');
  if(!r.ok || ct.indexOf('image/')!==0){
    const txt=await r.text().catch(()=> '');
    let m=txt; try{ const j=JSON.parse(txt); m=(j.error&&(j.error.message||j.error))||j.message||txt; }catch(e){}
    const sm=String(m);
    if(r.status===403 || /insufficient permission|authentication method/i.test(sm)){
      throw new Error('التوكن بتاع Hugging Face مالوش إذن ينادي موديلات الصور · افتح huggingface.co/settings/tokens واعمل توكن Fine-grained وفعّل عليه "Make calls to Inference Providers"');
    }
    throw new Error('Hugging Face '+r.status+' · '+sm.slice(0,120));
  }
  const b=await r.blob();
  const url=await new Promise((res,rej)=>{ const fr=new FileReader(); fr.onload=()=>res(fr.result); fr.onerror=rej; fr.readAsDataURL(b); });
  return {url:url,model:'Hugging Face · FLUX.1-schnell'};
}
function pollLast(){ const t=Number(LS.get('poll_ts',0)||0); return t; }
async function pollinationsImage(prompt,note,seedIn){
  const pre=note?note+' · ':'';
  const left=45-Math.floor((Date.now()-pollLast())/1000);
  if(left>0 && left<=45){ monStep('مستني '+AR(left)+' ثانية لحد ما الخدمة المجانية تسمح…'); await sleep((left+2)*1000); }
  for(let attempt=0; attempt<3; attempt++){
    const u=pollinationsUrl(prompt,seedIn);
    LS.set('poll_ts',Date.now());
    let r;
    try{ r=await fetch(u,{cache:'no-store'}); }
    catch(e){ return {url:u,model:'Pollinations (مجاني · بعلامة)'}; }
    const ct=r.headers.get('content-type')||'';
    if(ct.indexOf('image/')===0){
      const b=await r.blob();
      const d=await new Promise((res,rej)=>{ const fr=new FileReader(); fr.onload=()=>res(fr.result); fr.onerror=rej; fr.readAsDataURL(b); });
      return {url:d,model:'Pollinations (مجاني · بعلامة)'};
    }
    const txt=await r.text().catch(()=> '');
    let m=txt; try{ const j=JSON.parse(txt); m=(j.error&&(j.error.message||j.error))||txt; }catch(e){}
    const s=String(m);
    const busy=/FREE_LIMIT|45 second|at its limit|SERVICE_UNAVAILABLE|limit/i.test(s);
    if(busy && attempt<2){
      monStep('الخدمة المجانية مشغولة · بحاول تاني بعد ٥٠ ثانية ('+AR(attempt+2)+' من ٣)…');
      await sleep(50000);
      continue;
    }
    if(busy) throw new Error(pre+'الخدمة المجانية رفضت (صورة كل ٤٥ ثانية) بعد ٣ محاولات — استنى دقيقة وجرّب تاني');
    throw new Error(pre+s.slice(0,110));
  }
  throw new Error(pre+'الخدمة المجانية مردّتش');
}

function hfToken(){ return (LS.get('hf_key','')||'').trim(); }
async function waitFreeSlot(){
  const left=45-Math.floor((Date.now()-pollLast())/1000);
  if(left>0 && left<=45){ monStep('مستني '+AR(left)+' ثانية لحد ما الخدمة المجانية تسمح بصورة تانية…'); await sleep((left+2)*1000); }
}
async function imageOnce(prompt,seed,label){
  const errs=[];
  const hfk=hfToken();
  if(hfk){
    try{ const r=await hfImage(prompt); return {url:r.url,model:r.model,fallback:false,errs}; }
    catch(e){ errs.push('HF: '+String(e&&e.message||e).slice(0,120)); }
  } else errs.push('HF: مفيش توكن');
  if(keys.gemini||serverProviders.gemini){
    try{ const r=await genImage(prompt); return {url:r.url,model:'Gemini · '+r.model,fallback:false,errs}; }
    catch(e){ errs.push('Gemini: '+String(e&&e.message||e).slice(0,120)); }
  } else errs.push('Gemini: مفيش مفتاح');
  await waitFreeSlot();
  try{ const p=await pollinationsImage(prompt,'',seed); return {url:p.url,model:p.model,fallback:true,errs}; }
  catch(e){ errs.push(String(e&&e.message||e).slice(0,160)); }
  throw new Error(errs.join(' · '));
}
function loadImg(src){
  return new Promise((res,rej)=>{
    const im=new Image(); im.crossOrigin='anonymous';
    im.onload=()=>res(im);
    im.onerror=()=>{ const im2=new Image(); im2.onload=()=>res(im2); im2.onerror=rej; im2.src=src; };
    im.src=src;
  });
}
async function composeTurnaround(parts){
  const W=460,H=580,pad=18,lab=54;
  const c=document.createElement('canvas');
  c.width=parts.length*(W+pad)+pad; c.height=H+lab+pad*2;
  const x=c.getContext('2d');
  x.fillStyle='#f4f4f5'; x.fillRect(0,0,c.width,c.height);
  for(let i=0;i<parts.length;i++){
    let im=null;
    try{ im=await loadImg(parts[i].url); }catch(e){ im=null; }
    if(!im) return null;
    const px=pad+i*(W+pad), py=pad;
    x.drawImage(im,px,py,W,H);
    x.fillStyle='#111'; x.textAlign='center'; x.font='bold 26px system-ui';
    x.fillText(parts[i].ar, px+W/2, py+H+34);
    x.font='16px system-ui'; x.fillStyle='#555';
    x.fillText(parts[i].model, px+W/2, py+H+54-2);
  }
  try{ return c.toDataURL('image/png'); }catch(e){ return null; }
}
const TURN_VIEWS=[
  {ar:'ضهر',en:'full back view, subject seen from behind, tail visible'},
  {ar:'وش',en:'front view, subject facing the camera, symmetrical, face fully visible'},
  {ar:'جنب',en:'side profile view, subject facing right, 90 degrees'}
];
async function runTurnaround(topic,prompt){
  const seed=Math.floor(Math.random()*1000000);
  const base='character turnaround reference sheet, single subject centered, full body, neutral seamless solid light gray background, identical soft studio lighting and style across views, ';
  const parts=[];
  for(let i=0;i<TURN_VIEWS.length;i++){
    const v=TURN_VIEWS[i];
    monStep('بيرسم '+v.ar+' ('+AR(i+1)+' من '+AR(TURN_VIEWS.length)+')…');
    const rid='tv'+i;
    monRow(rid,v.ar+' · بيرسم…');
    const r=await imageOnce(base+prompt+', '+v.en, seed+i, v.ar);
    monDone(rid,v.ar+' · '+r.model+(r.fallback?' (بديل بعلامة)':''),r.fallback);
    parts.push({ar:v.ar,url:r.url,model:r.model+(r.fallback?' · بديل بعلامة مائية':''),fallback:r.fallback,errs:r.errs});
  }
  monStep('بجمّع اللوحة…');
  const composed=await composeTurnaround(parts);
  const anyFallback=parts.some(p=>p.fallback);
  const models=[...new Set(parts.map(p=>p.model))].join(' · ');
  $('#imgslot').innerHTML='';
  if(composed){
    const im=document.createElement('img'); im.alt=topic; im.src=composed; $('#imgslot').appendChild(im);
    lastImage=composed;
  } else {
    const row=document.createElement('div');
    row.style.display='flex'; row.style.gap='8px'; row.style.flexWrap='wrap'; row.style.justifyContent='center';
    parts.forEach(p=>{
      const box=document.createElement('div'); box.style.textAlign='center'; box.style.flex='1 1 30%';
      const im=document.createElement('img'); im.src=p.url; im.alt=p.ar; im.style.width='100%'; im.style.borderRadius='10px';
      const lb=document.createElement('div'); lb.textContent=p.ar; lb.style.fontWeight='700'; lb.style.marginTop='4px';
      const sb=document.createElement('div'); sb.textContent=p.model; sb.style.fontSize='11px'; sb.style.color='#555';
      box.append(im,lb,sb); row.appendChild(box);
    });
    $('#imgslot').appendChild(row);
    lastImage=parts[0].url;
  }
  if(cur){ cur.image=lastImage; cur.topic=topic||cur.topic; cur.mode='image'; touch(); renderSessions(); }
  const why=parts[0].errs&&parts[0].errs.length?' · '+parts[0].errs.join(' · '):'';
  $('#imgtag').textContent='لوحة ٣٦٠ (ضهر · وش · جنب من الشمال لليمين) · '+models+(anyFallback?' · الصور دي من البديل المجاني وفيها علامة مائية — مش من المسار الأساسي':'')+why;
  monStep(anyFallback?'خلص · اللوحة جاهزة (بديل مجاني)':'خلص · اللوحة جاهزة');
  logLine(anyFallback?'!':'✓',anyFallback?'work':'ok','لوحة ٣٦٠ اتعملت بـ '+models);
  $('#imgout').scrollIntoView({behavior:'smooth',block:'start'});
}
async function runImage(){
  const topic=$('#topic').value.trim();
  const demo=$('#demo').checked;
  const turn=$('#turn')&&$('#turn').checked;
  if(!topic){ toast('اكتب وصف الصورة الأول'); $('#topic').focus(); return; }
  $('#final').style.display='none'; $('#codestage').style.display='none'; $('#chat').style.display='none';
  $('#imgout').style.display='block'; $('#imgslot').innerHTML=''; $('#imgtag').textContent='بيجهز الوصف…';
  monOpen(); monClear(); monStep('بيجهز الوصف…');
  try{
    const tr=await toEnglishImagePrompt(topic);
    const prompt=tr.en;
    monRow('tr','الوصف بالإنجليزي ('+tr.how+')');
    monText('tr',prompt.slice(0,240));
    if(demo){
      monStep('وضع التجربة');
      const url=demoImage(topic);
      lastImage=url;
      const im=document.createElement('img'); im.alt=topic; im.src=url; $('#imgslot').appendChild(im);
      $('#imgtag').textContent='صورة تجريبية · '+topic;
      monDone('img','جاهز (وضع التجربة)',false); monStep('خلص');
      return;
    }
    if(turn){ await runTurnaround(topic,prompt); return; }
    monStep('بيولّد الصورة…');
    const r=await imageOnce(prompt,Math.floor(Math.random()*1000000),'');
    const model=r.model, fallback=r.fallback, note=(r.errs||[]).join(' · ');
    lastImage=r.url;
    if(cur){ cur.image=r.url; cur.topic=topic||cur.topic; cur.mode='image'; touch(); renderSessions(); }
    const img=document.createElement('img'); img.alt=topic;
    let done=false;
    img.onload=function(){
      if(done) return; done=true;
      $('#imgtag').textContent=(fallback?'الصورة دي من البديل المجاني ('+model+') وفيها علامة مائية — مش من المسار الأساسي · ':'اتعملت بـ ')+model+(note?' · '+note:'')+' · الوصف اللي اتبعت: '+prompt.slice(0,120);
      monDone('img','الصورة جاهزة ('+model+')',fallback); monStep(fallback?'خلص · بس دي صورة البديل المجاني':'خلص · الصورة جاهزة');
      logLine(fallback?'!':'✓',fallback?'work':'ok','الصورة اتعملت بـ '+model);
    };
    img.onerror=function(){ if(done) return; done=true; $('#imgtag').textContent='مقدرتش أجيب الصورة من '+model+(note?' · '+note:''); monDone('img','فشل',true); monStep('فشل'); };
    img.src=r.url;
    $('#imgslot').appendChild(img);
    $('#imgtag').textContent='بتتعمل بـ '+model+(note?' · '+note:'')+'…';
    setTimeout(function(){ if(!done){ $('#imgtag').textContent='الصورة بتتعمل لسه ('+model+')… استنى شوية أو جرّب تاني'; } },15000);
    $('#imgout').scrollIntoView({behavior:'smooth',block:'start'});
  }catch(e){
    $('#imgtag').textContent='فشل: '+String(e&&e.message||e).slice(0,300);
    monDone('img','فشل',true); monStep('فشل');
  }
}
async function genImage(prompt){
  const key=keys.gemini||'';
  try{ await autoImageModel(); }catch(e){}
  const models=[migrateModel(LS.get('ai_model_img','gemini-3.1-flash-image')),'gemini-3.1-flash-image','gemini-3-pro-image'];
  let last=null; const tried=new Set();
  for(let mi=0;mi<models.length;mi++){
    const m=models[mi];
    if(tried.has(m)) continue;
    tried.add(m);
    try{
      const r=await fetch(gemBase(key)+'/v1beta/models/'+encodeURIComponent(m)+':generateContent?key='+encodeURIComponent(key),{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{responseModalities:['TEXT','IMAGE']}})});
      const j=await r.json().catch(()=>({}));
      if(!r.ok){
        const em=errMsg(j,r);
        if(isRetiredMsg(em)){
          const s=suggestedModel(em);
          if(s && !tried.has(s)){ LS.set('ai_model_img',s); models.splice(mi+1,0,s); last=new Error(em); continue; }
        }
        last=new Error(em); continue;
      }
      const parts=(((j.candidates||[])[0]||{}).content||{}).parts||[];
      const p=parts.find(x=>x.inlineData&&x.inlineData.data);
      if(p) return {url:'data:'+((p.inlineData.mimeType)||'image/png')+';base64,'+p.inlineData.data, model:m};
      const txt=parts.map(x=>x.text||'').join(' ').trim();
      last=new Error(txt?('الموديل رد بنص مش صورة: '+txt.slice(0,120)):'رد من غير صورة');
    }catch(e){ last=e; }
  }
  throw last||new Error('مفيش صورة');
}
function demoImage(topic){
  const c=document.createElement('canvas'); c.width=1024; c.height=640;
  const x=c.getContext('2d');
  const g=x.createLinearGradient(0,0,1024,640);
  g.addColorStop(0,'#f6c453'); g.addColorStop(.5,'#e07a3f'); g.addColorStop(1,'#2b3a67');
  x.fillStyle=g; x.fillRect(0,0,1024,640);
  x.fillStyle='rgba(0,0,0,.35)'; x.fillRect(0,470,1024,170);
  x.fillStyle='#fff'; x.font='bold 44px system-ui'; x.textAlign='center';
  x.fillText('صورة تجريبية (وضع التجربة)',512,540);
  x.font='24px system-ui';
  x.fillText(String(topic||'').slice(0,60),512,590);
  return c.toDataURL('image/png');
}


/* ---------- sessions: real store (IndexedDB) ---------- */
const DB='studio_db', ST='sessions';
let dbp=null, cur=null, saveT=null;
function dbOpen(){
  if(dbp) return dbp;
  dbp=new Promise((res,rej)=>{
    let r; try{ r=indexedDB.open(DB,1); }catch(e){ rej(e); return; }
    r.onupgradeneeded=()=>{ const d=r.result; if(!d.objectStoreNames.contains(ST)){ const s=d.createObjectStore(ST,{keyPath:'id'}); s.createIndex('updated','updated'); } };
    r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error);
  });
  return dbp;
}
async function dbAll(){
  const d=await dbOpen();
  return new Promise((res,rej)=>{ const tx=d.transaction(ST,'readonly'); const q=tx.objectStore(ST).getAll(); q.onsuccess=()=>res(q.result||[]); q.onerror=()=>rej(q.error); });
}
async function dbPut(s){
  const d=await dbOpen();
  return new Promise((res,rej)=>{ const tx=d.transaction(ST,'readwrite'); tx.objectStore(ST).put(s); tx.oncomplete=()=>res(1); tx.onerror=()=>rej(tx.error); });
}
async function dbDel(id){
  const d=await dbOpen();
  return new Promise((res,rej)=>{ const tx=d.transaction(ST,'readwrite'); tx.objectStore(ST).delete(id); tx.oncomplete=()=>res(1); tx.onerror=()=>rej(tx.error); });
}
function newId(){ return 's'+Date.now().toString(36)+Math.random().toString(36).slice(2,6); }
function startSession(topic,m){
  cur={id:newId(),topic:(topic||'').trim()||'(من غير عنوان)',mode:m||mode,created:Date.now(),updated:Date.now(),msgs:[],final:'',code:'',image:'',log:[],secs:0};
  touch(); return cur;
}
function touch(){
  if(!cur) return;
  cur.updated=Date.now();
  clearTimeout(saveT);
  saveT=setTimeout(()=>{ const s=JSON.parse(JSON.stringify(cur)); dbPut(s).then(renderSessions).catch(()=>{}); },350);
}
function rec(role,pid,name,text,isErr){
  if(!cur) return;
  cur.msgs.push({role:role,pid:pid||'',name:name||'',text:String(text==null?'':text),err:!!isErr,t:Date.now()});
  touch();
}
function fmtT(n){ n=Math.max(0,Math.round(n||0)); const m=Math.floor(n/60),s=n%60; return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0'); }
function when(t){
  const d=new Date(t), now=new Date(), diff=(now-d)/1000;
  if(diff<60) return 'دلوقتي';
  if(diff<3600) return 'من '+Math.round(diff/60)+' دقيقة';
  if(d.toDateString()===now.toDateString()) return d.toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'});
  return d.toLocaleDateString('ar-EG',{day:'numeric',month:'short'})+' '+d.toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'});
}
function modeAr(m){ return m==='code'?'لعبة أو برنامج':(m==='image'?'صورة':'نص أو برومبت'); }
async function renderSessions(){
  let list=[];
  try{ list=await dbAll(); }catch(e){ $('#sessnote').textContent='المتصفح مش سامح بالتخزين في الوضع ده'; return; }
  list.sort((a,b)=>b.updated-a.updated);
  const el=$('#sesslist'); if(!el) return;
  $('#sesscount').textContent=AR(list.length);
  if(!list.length){ el.innerHTML='<div class="hint">لسه مفيش محادثات محفوظة</div>'; return; }
  el.innerHTML='';
  list.forEach(s=>{
    const row=document.createElement('div'); row.className='sessrow'+(cur&&cur.id===s.id?' on':'');
    const t=document.createElement('div'); t.className='st1'; t.textContent=s.topic;
    const m=document.createElement('div'); m.className='st2'; m.textContent=when(s.updated)+' · '+AR((s.msgs||[]).length)+' رسالة';
    const x=document.createElement('button'); x.className='sdel'; x.textContent='×'; x.title='امسح المحادثة';
    x.onclick=async ev=>{ ev.stopPropagation(); if(!confirm('تمسح المحادثة دي؟')) return; await dbDel(s.id).catch(()=>{}); if(cur&&cur.id===s.id) cur=null; renderSessions(); };
    row.append(t,m,x);
    row.onclick=()=>loadSession(s.id);
    el.appendChild(row);
  });
}
async function loadSession(id){
  const all=await dbAll().catch(()=>[]);
  const s=all.find(x=>x.id===id); if(!s) return;
  cur=JSON.parse(JSON.stringify(s));
  setMode(s.mode||'text');
  $('#topic').value=(s.topic==='(من غير عنوان)'?'':s.topic);
  clearChat();
  $('#chat').style.display=(s.msgs&&s.msgs.length)?'block':'none';
  (s.msgs||[]).forEach(m=>{
    if(m.role==='round'){ roundHeader(m.text); return; }
    const p=byId(m.pid)||{name:m.name||'مساعد',color:'#128C7E'};
    const box=addMsg(p,''); if(m.err) box.err(m.text); else box.set(m.text);
  });
  if(s.final){ lastText=s.final; lastTopic=s.topic; $('#out').textContent=s.final; $('#finaltag').textContent='محفوظ · '+s.topic; $('#final').style.display='block'; }
  else $('#final').style.display='none';
  if(s.code){
    lastHtml=s.code; $('#codebox').textContent=s.code; $('#codestage').style.display='block';
    $('#codetitle').textContent='محفوظ · '+s.topic; $('#codetag').textContent='الكود المحفوظ من المحادثة دي';
    const slot=$('#frameslot'); slot.innerHTML='';
    const f=document.createElement('iframe'); f.className='frame'; f.setAttribute('sandbox','allow-scripts'); f.srcdoc=withCSP(s.code); slot.appendChild(f);
  } else $('#codestage').style.display='none';
  if(s.image){
    lastImage=s.image; $('#imgout').style.display='block'; $('#imgtag').textContent='محفوظ · '+s.topic;
    $('#imgslot').innerHTML=''; const im=document.createElement('img'); im.src=s.image; im.alt=s.topic; $('#imgslot').appendChild(im);
  } else $('#imgout').style.display='none';
  $('#testlog').innerHTML=''; (s.log||[]).forEach(l=>{ const d=document.createElement('div'); d.className='line'; const st=document.createElement('span'); st.className='st '+l.cls; st.textContent=l.st; const tt=document.createElement('span'); tt.textContent=l.txt; d.append(st,tt); $('#testlog').appendChild(d); });
  $('#wtime').textContent=fmtT(s.secs||0);
  renderSessions();
  $('#sesslist').scrollIntoView({behavior:'smooth',block:'nearest'});
}
let t0=0,tId=null;
function timerStart(){
  t0=Date.now(); clearInterval(tId);
  $('#wtimer').classList.add('on');
  $('#wtime').textContent='00:00';
  tId=setInterval(()=>{ $('#wtime').textContent=fmtT((Date.now()-t0)/1000); },250);
}
function timerStop(){
  clearInterval(tId); tId=null;
  const s=Math.round((Date.now()-t0)/1000);
  $('#wtime').textContent=fmtT(s);
  $('#wtimer').classList.remove('on');
  if(cur){ cur.secs=(cur.secs||0)+s; touch(); }
  return s;
}
async function sessBoot(){
  renderSessions();
  const all=await dbAll().catch(()=>[]);
  if(!all.length) return;
  all.sort((a,b)=>b.updated-a.updated);
  loadSession(all[0].id);
}
/* ---- optional: push/pull sessions to the user's own repo ---- */
function b64u(s){ const b=new TextEncoder().encode(s); let x=''; for(let i=0;i<b.length;i++) x+=String.fromCharCode(b[i]); return btoa(x); }
function ghCreds(){
  const tok=($('#ghtok').value||localStorage.getItem('studio_gh_tok')||'').trim();
  const repo=($('#ghrepo').value||localStorage.getItem('studio_gh_repo')||'').trim();
  return {tok:tok,repo:repo};
}
async function ghPush(){
  const {tok,repo}=ghCreds();
  if(!tok||!repo){ $('#ghstat').textContent='حط التوكن واسم الريبو الأول'; return; }
  localStorage.setItem('studio_gh_tok',tok); localStorage.setItem('studio_gh_repo',repo);
  const all=await dbAll().catch(()=>[]);
  $('#ghstat').textContent='بيرفع '+AR(all.length)+' محادثة…';
  const h={'Authorization':'Bearer '+tok,'Accept':'application/vnd.github+json'};
  let ok=0,bad=0;
  for(const s of all){
    const path='sessions/'+s.id+'.json';
    const body=JSON.stringify({id:s.id,topic:s.topic,mode:s.mode,created:s.created,updated:s.updated,msgs:s.msgs,final:s.final,code:s.code,secs:s.secs},null,1);
    try{
      let sha=null;
      const g=await fetch('https://api.github.com/repos/'+repo+'/contents/'+path,{headers:h});
      if(g.ok){ const j=await g.json(); sha=j.sha; }
      const put=await fetch('https://api.github.com/repos/'+repo+'/contents/'+path,{method:'PUT',headers:Object.assign({'Content-Type':'application/json'},h),body:JSON.stringify(Object.assign({message:'session '+s.id+' · '+s.topic.slice(0,50),content:b64u(body),branch:'main'},sha?{sha:sha}:{}))});
      if(put.ok) ok++; else bad++;
    }catch(e){ bad++; }
  }
  $('#ghstat').textContent='اترفع '+AR(ok)+' محادثة'+(bad?' · فشل '+AR(bad):'')+' · موجودين في مجلد sessions في الريبو';
}
async function ghPull(){
  const {tok,repo}=ghCreds();
  if(!tok||!repo){ $('#ghstat').textContent='حط التوكن واسم الريبو الأول'; return; }
  localStorage.setItem('studio_gh_tok',tok); localStorage.setItem('studio_gh_repo',repo);
  const h={'Authorization':'Bearer '+tok,'Accept':'application/vnd.github+json'};
  $('#ghstat').textContent='بينزّل من السيرفر…';
  try{
    const r=await fetch('https://api.github.com/repos/'+repo+'/contents/sessions?ref=main',{headers:h});
    if(!r.ok){ $('#ghstat').textContent='مفيش مجلد sessions في الريبو لسه (ارفع الأول)'; return; }
    const files=(await r.json()).filter(f=>/\.json$/.test(f.name));
    const local=await dbAll().catch(()=>[]);
    const byIdL={}; local.forEach(s=>byIdL[s.id]=s);
    let got=0;
    for(const f of files){
      const g=await fetch('https://api.github.com/repos/'+repo+'/contents/'+f.path,{headers:h});
      if(!g.ok) continue;
      const j=await g.json();
      const txt=new TextDecoder().decode(Uint8Array.from(atob((j.content||'').replace(/\s/g,'')),c=>c.charCodeAt(0)));
      let s; try{ s=JSON.parse(txt); }catch(e){ continue; }
      if(!s||!s.id) continue;
      const old=byIdL[s.id];
      if(!old||(s.updated||0)>(old.updated||0)){ await dbPut(s).catch(()=>{}); got++; }
    }
    $('#ghstat').textContent='نزّلت '+AR(got)+' محادثة · الإجمالي عندك '+AR((await dbAll()).length);
    renderSessions();
  }catch(e){ $('#ghstat').textContent='فشل: '+String(e&&e.message||e).slice(0,120); }
}

/* ---------- misc ---------- */
function toast(msg){ const d=document.createElement('div'); d.className='toast'; d.textContent=msg; document.body.appendChild(d); setTimeout(()=>d.remove(),2800); }
function download(name,text,mime){ const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([text],{type:mime||'text/plain;charset=utf-8'})); a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),30000); }
function stamp(){ const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }

/* ---------- wire ---------- */
buildProvs();
fetch(PROXY+'/api/chat').then(r=>r.json()).then(j=>{
  if(!j||!j.providers) return;
  const next={}; Object.keys(j.providers).forEach(k=>{ next[k]=!!j.providers[k]; });
  serverProviders=next; buildProvs(); paintWillUse();
}).catch(()=>{});
(function wireHF(){
  const inp=$('#hfkey'), btn=$('#hftest'), stat=$('#hfstat');
  if(!inp||!btn) return;
  inp.value=LS.get('hf_key','')||'';
  const save=()=>{ const v=inp.value.trim(); LS.set('hf_key',v); paintWillUse(); };
  inp.oninput=save; inp.onblur=save;
  btn.onclick=async()=>{
    const t=(LS.get('hf_key','')||'').trim();
    if(!t){ stat.className='kstat bad'; stat.textContent='مفيش مفتاح في الخانة — الزقه الأول'; return; }
    stat.className='kstat work'; stat.textContent='بختبر المفتاح…'; btn.disabled=true;
    try{
      const r=await fetch('https://huggingface.co/api/whoami-v2',{headers:{'Authorization':'Bearer '+t}});
      const j=await r.json().catch(()=>({}));
      if(r.ok && (j.name||j.id)){ stat.className='kstat ok'; stat.textContent='شغال ✓ ('+(j.name||j.id)+')'; }
      else { stat.className='kstat bad'; stat.textContent='مفتاح غلط أو مش متفعّل · '+(j.error||('HTTP '+r.status)); }
    }catch(e){ stat.className='kstat bad'; stat.textContent='مش عارف أتأكد · '+String(e&&e.message||e).slice(0,60); }
    btn.disabled=false; paintWillUse();
  };
})();
setMode('text');
document.querySelectorAll('.tab').forEach(t=>{ t.onclick=()=>setMode(t.dataset.mode); });
$('#monshow').onclick=()=>{ monOpen(); $('#monwrap').scrollIntoView({behavior:'smooth',block:'start'}); };
$('#monhide').onclick=monClose;
$('#go').onclick=async()=>{
  if(busy) return;
  const topic=$('#topic').value.trim();
  if(!topic){ toast('اكتب الطلب الأول'); $('#topic').focus(); return; }
  busy=true; $('#go').disabled=true; const label=$('#go').textContent; $('#go').textContent='شغال…';
  if(!cur || cur.final || (cur.topic && cur.topic!==topic)) startSession(topic,mode);
  else { cur.topic=topic; cur.mode=mode; touch(); }
  timerStart();
  try{
    if(mode==='text') await runText();
    else if(mode==='code') await runCode();
    else await runImage();
  }catch(e){ toast(String(e&&e.message||e).slice(0,120)); }
  finally{ busy=false; $('#go').disabled=false; $('#go').textContent=label; timerStop(); renderSessions(); }
};
$('#cp').onclick=async()=>{
  const t=lastText||$('#out').textContent;
  try{ await navigator.clipboard.writeText(t); toast('اتنسخ'); }
  catch(e){ const ta=document.createElement('textarea'); ta.value=t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('اتنسخ'); }
};
$('#dlmd').onclick=()=>download('output-'+stamp()+'.md','# '+lastTopic+'\n\n'+lastText+'\n','text/markdown;charset=utf-8');
$('#dltxt').onclick=()=>download('output-'+stamp()+'.txt',lastTopic+'\n\n'+lastText+'\n','text/plain;charset=utf-8');
$('#dlhtml').onclick=()=>{ if(lastHtml) download('game-'+stamp()+'.html',lastHtml,'text/html;charset=utf-8'); };
if($('#showcode')) $('#showcode').onclick=()=>{ const b=$('#codebox'); b.style.display=b.style.display==='none'?'block':'none'; };
$('#dlimg').onclick=()=>{ if(!lastImage) return; const a=document.createElement('a'); a.href=lastImage; a.download='image-'+stamp()+'.png'; a.click(); };
const again=document.createElement('button'); again.className='btn ghost'; again.textContent='جرب تاني';
again.onclick=()=>{ $('#final').style.display='none'; $('#chat').style.display='none'; $('#codestage').style.display='none'; $('#imgout').style.display='none'; $('#topic').scrollIntoView({block:'center'}); };
$('#final').querySelector('.btns').appendChild(again);
$('#newsess').onclick=()=>{
  cur=null; clearChat(); $('#topic').value=''; $('#chat').style.display='none';
  $('#final').style.display='none'; $('#codestage').style.display='none'; $('#imgout').style.display='none';
  $('#testlog').innerHTML=''; $('#wtime').textContent='00:00'; $('#frameslot').innerHTML='';
  renderSessions(); $('#topic').focus(); toast('محادثة جديدة · اكتب الطلب');
};
$('#ghpush').onclick=()=>{ ghPush(); };
$('#ghpull').onclick=()=>{ ghPull(); };
$('#ghtok').value=localStorage.getItem('studio_gh_tok')||'';
$('#ghrepo').value=localStorage.getItem('studio_gh_repo')||'maytark9-web/file-transfer';
function buildSrcUI(){
  const box=$('#srcprovs'); if(!box) return;
  box.innerHTML='';
  SRC_DEFS.forEach(s=>{
    const d=document.createElement('div'); d.className='srcrow';
    const n=document.createElement('div'); n.className='srcname'; n.textContent=s.name;
    const note=document.createElement('div'); note.className='srcnote'; note.textContent=s.note+(srcKeys[s.id]?' · متوصل':' · مش متوصل');
    const inp=document.createElement('input'); inp.className='in'; inp.type='password'; inp.placeholder=s.ph; inp.value=srcKeys[s.id]||'';
    inp.oninput=()=>{ const v=inp.value.trim(); if(v) srcKeys[s.id]=v; else delete srcKeys[s.id]; LS.set('src_keys',srcKeys); note.textContent=s.note+(v?' · متوصل':' · مش متوصل'); };
    const head=document.createElement('div'); head.className='srchead'; head.append(n,note);
    d.append(head,inp); box.appendChild(d);
  });
}
buildSrcUI();
if(location.search.indexOf('demo')>=0){ $('#demo').checked=true; }
if(location.search.indexOf('code')>=0){ setMode('code'); }
sessBoot();
window.__studio={start:()=>$('#go').click(),setMode:setMode,get text(){return lastText;},get html(){return lastHtml;},get image(){return lastImage;},get log(){return $('#testlog').innerText;},get monitor(){return $('#monrows').innerText;},keys:()=>keys,sandbox:runSandbox,testKey:testProviderKey,suggest:msg=>suggestedModel(msg),retired:msg=>isRetiredMsg(msg),migrate:v=>migrateModel(v),willUse:()=>($('#willuse')||{}).textContent,
 sessions:()=>dbAll(),session:()=>cur,newSession:t=>startSession(t,mode),loadSession:id=>loadSession(id),
 timer:()=>$('#wtime').textContent,ghPush:()=>ghPush(),ghPull:()=>ghPull()};
})();

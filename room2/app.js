'use strict';
(function(){
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d;}catch(e){return d;}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}};
const AR=n=>Number(n).toLocaleString('ar-EG');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

const PROVIDERS=[
 {id:'hf',name:'Qwen (HF)',sub:'Hugging Face · نفس المفتاح',color:'#FFB400',model:'Qwen/Qwen2.5-72B-Instruct',fallbacks:['Qwen/Qwen2.5-Coder-32B-Instruct','meta-llama/Llama-3.1-8B-Instruct','meta-llama/Llama-3.2-3B-Instruct']},
 {id:'hfl',name:'Llama (HF)',sub:'Hugging Face · نفس المفتاح',color:'#B45309',model:'meta-llama/Llama-3.1-70B-Instruct',fallbacks:['meta-llama/Llama-3.1-8B-Instruct','meta-llama/Llama-3.2-3B-Instruct']},
 {id:'gemini',name:'Gemini',sub:'Google AI Studio',color:'#4285F4',model:'gemini-3.5-flash-lite',fallbacks:['gemini-3.6-flash','gemini-3.8-flash-lite','gemini-3.8-flash']},
 {id:'groq',name:'Groq',sub:'Groq Cloud',color:'#F55036',model:'llama-3.3-70b-versatile',fallbacks:['llama-3.1-8b-instant','openai/gpt-oss-20b']},
 {id:'openrouter',name:'OpenRouter',sub:'openrouter.ai',color:'#6E56CF',model:'openrouter/auto',fallbacks:['meta-llama/llama-3.3-70b-instruct']},
 {id:'anthropic',name:'Claude',sub:'Anthropic',color:'#D97757',model:'claude-3-5-haiku-latest',fallbacks:['claude-3-7-sonnet-latest']},
 {id:'openai',name:'ChatGPT',sub:'OpenAI',color:'#10A37F',model:'gpt-4o-mini',fallbacks:['gpt-4.1-mini']},
 {id:'xai',name:'Grok',sub:'xAI',color:'#1f2937',model:'grok-4',fallbacks:['grok-3','grok-3-mini','grok-2-1212']}
];
const RANK=['hf','hfl','anthropic','openai','gemini','xai','openrouter','groq'];
const byId=id=>PROVIDERS.find(p=>p.id===id)||{id:id,name:id,color:'#888'};
const isHF=id=>id==='hf'||id==='hfl';
const pkey=id=>String((isHF(id)?(LS.get('hf_key','')||''):(keys[id]||''))||'').trim();

let keys=LS.get('r2_keys',{});
let enabled=LS.get('r2_on',{hf:true,hfl:true,gemini:false,groq:false,openrouter:false,anthropic:false,openai:false,xai:false});
if(!LS.get('r2_on_v2',false)){ enabled={hf:true,hfl:true,gemini:false,groq:false,openrouter:false,anthropic:false,openai:false,xai:false}; LS.set('r2_on',enabled); LS.set('r2_on_v2',true); }
let busy=false,lastText='',lastTopic='',lastImage='';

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
function listUrl(p){
  return p.id==='gemini'?'https://generativelanguage.googleapis.com/v1beta/models?key='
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
  const r=await fetch(listUrl(p)+(p.id==='gemini'?encodeURIComponent(key):''),{headers:listHeaders(p,key)});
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
  if(!key){ const d=migrateModel(p.model); LS.set('ai_model_'+p.id,d); paintChosen(p,d); return d; }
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
  if(!key){ const d=migrateModel(LS.get('ai_model_img','gemini-3.1-flash-image')); LS.set('ai_model_img',d); return d; }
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
  const url='https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent?key='+encodeURIComponent(key);
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    systemInstruction:{parts:[{text:system}]},
    contents:[{role:'user',parts:[{text:user}]}],
    generationConfig:{temperature:temp==null?0.8:temp,maxOutputTokens:maxTokens||900}})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok) throw httpErr(errMsg(j,r));
  const parts=(j.candidates&&j.candidates[0]&&j.candidates[0].content&&j.candidates[0].content.parts)||[];
  const t=parts.map(x=>x.text||'').join('').trim();
  if(!t) throw new Error('رد فاضي');
  return t;
}
async function geminiStream(key,model,system,user,maxTokens,temp,onText){
  const url='https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':streamGenerateContent?alt=sse&key='+encodeURIComponent(key);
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
  if(!full.trim()) throw new Error('رد فاضي');
  return full;
}
async function anthropic(key,model,system,user,maxTokens,temp){
  const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{
    'Content-Type':'application/json','x-api-key':key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'
  },body:JSON.stringify({model:model,max_tokens:maxTokens||900,temperature:temp==null?0.8:temp,system:system,messages:[{role:'user',content:user}]})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok) throw httpErr(errMsg(j,r));
  const t=((j.content)||[]).filter(c=>c.type==='text').map(c=>c.text).join('').trim();
  if(!t) throw new Error('رد فاضي');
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
  if(!full.trim()) throw new Error('رد فاضي');
  return full;
}
function oaBase(p){
  return isHF(p.id)?'https://router.huggingface.co/v1/chat/completions'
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
  if(!String(t).trim()) throw new Error('رد فاضي');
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
  if(!full.trim()) throw new Error('رد فاضي');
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
function extractHtml(text){
  let t=String(text||'').trim();
  const fence=t.match(/```(?:html)?\s*([\s\S]*?)```/i);
  if(fence) t=fence[1].trim();
  const i=t.search(/<!doctype html|<html/i);
  if(i>0) t=t.slice(i);
  return t.trim();
}

/* ---------- room: exchange loop ---------- */
let stopFlag=false;
const LET=i=>String.fromCharCode(65+i);

function persona(p){
  return 'إنت '+p.name+' ('+p.sub+'). إنت في غرفة واتساب مع موديلات تانية، كلكم بتحلوا نفس طلب المستخدم ومحدش فيكم رئيس للتاني.';
}
function posSys(topic,p){
  return persona(p)+'\nالطلب: "'+topic+'"\nدلوقتي إنت لوحدك: محدش شاف حد. اكتب موقفك الأول بإيجاز (٦ سطور كتير): إيه أحسن طريقة تعمل بيها الطلب، وإيه اللي لازم يتحدد. لو الطلب برمجة اكتب هيكل الكود بس من غير الملف كامل.';
}
function talkSys(topic,p,devil,leader){
  let s=persona(p)+'\nالطلب: "'+topic+'"\nإنت في محادثة جارية معاهم. اتكلم زي الواتساب: قصير جداً (٣ سطور كتير)، بالعربي، ووجّه كلامك لصاحب الرسالة بالاسم.';
  s+='\nقواعد الغرفة: ممنوع المجاملة. لو حد غلطان قول غلطه بالدليل. ممنوع توافق عشان بس تخلص. لو عندك اعتراض قوله. لو شايف حاجة أحسن قولها في سطر.';
  s+='\nقواعد صارمة: رسالة قصيرة ومحددة. مقترح واحد بس في الرسالة. لازم ترد على النقطة اللي في آخر رسالة الأول، وبعد كده لو عندك حاجة جديدة اطرحها.';
  if(devil) s+='\nدورك دلوقتي: محامي الشيطان. اهجم على أقوى مقترح ("'+leader+'") وبيّن أكبر عيب فيه بصراحة، واقترح البديل الأحسن.';
  else s+='\nدورك: رد على آخر كلام. لو شايف المقترح اللي بنى عليه غلط، صحّحه. لو عندك إضافة بتفرق، قولها.';
  return s;
}
function talkUser(topic,msgs,props,leader){
  const last=msgs.slice(-8).map(m=>'— '+m.name+': '+m.text).join('\n');
  const pr=props.map((p,i)=>LET(i)+') '+String(p.text).replace(/\s+/g,' ').slice(0,180)).join('\n');
  return 'المقترحات اللي على الطاولة:\n'+pr+'\n\nآخر الكلام في الغرفة:\n'+(last||'(لسه محدش اتكلم)')+'\n\nالمقترح اللي في المقدمة دلوقتي: '+(leader||'لسه مفيش')+'\n\nاكتب رسالتك الجديدة بس، قصيرة. لو عندك مقترح جديد مختلف اكتبه في سطر يبدأ بـ "مقترح: ".';
}
function scoreUser(topic,props){
  return 'المطلوب من الغرفة: '+topic+'\n\nدي مقترحات من غير أسماء أصحابها:\n'+
  props.map((p,i)=>LET(i)+':\n'+String(p.text).slice(0,800)).join('\n\n')+
  '\n\nقيّمهم بموضوعية من غير مجاملة ولا تحيّز. رد بـ JSON بس: {"best":"A","worst":"B","why":"سطر واحد"}';
}
function finalSys(topic){
  return 'إنت اللي بيكتب المخرج النهائي لغرفة فيها أكتر من موديل. الطلب: "'+topic+'".\n'+
  'خد اللي اتفقوا عليه فعلاً وانتجه. المخرج لازم يبقى الحاجة نفسها جاهزة للاستخدام على طول:\n'+
  '— برمجة أو لعبة: ملف HTML واحد كامل وشغال (HTML+CSS+JS جوه نفس الملف)، من غير مكتبات ولا روابط ولا صور بره، أزرار شغالة، بالعربي ومن اليمين للشمال.\n'+
  '— مونتاج فيديو: خطة مونتاج مفصلة خطوة بخطوة.\n'+
  '— صورة: برومبت صورة واحد كامل بالإنجليزي جاهز للنسخ.\n'+
  '— غير كده: النص المطلوب نفسه.\n'+
  'ممنوع أي مقدمة أو كلام عن الغرفة أو نصايح. المخرج نفسه بس.';
}
function isImageAsk(t){ return /(صورة|صوره|image)/i.test(t||''); }
function isCodeOut(t){ return /<!doctype html|<html|<\/script>/i.test(t||''); }
function activesFor(demo){ return demo?PROVIDERS.slice(0,4):PROVIDERS.filter(p=>enabled[p.id]&&pkey(p.id)); }
function pick(t,re,d){ const m=re.exec(t||''); return m?(m[d||1]||'').trim():''; }

function roundHeader(txt){
  const d=document.createElement('div'); d.className='round';
  const s=document.createElement('span'); s.textContent=txt; d.appendChild(s);
  $('#room').appendChild(d); d.scrollIntoView({block:'nearest'});
}
function bubbleFor(p,placeholder,tag){
  const row=document.createElement('div'); row.className='msg';
  const av=document.createElement('div'); av.className='av'; av.style.background=p.color; av.textContent=p.name.slice(0,2);
  const bub=document.createElement('div'); bub.className='bub pend';
  const who=document.createElement('div'); who.className='who2'; who.style.color=p.color; who.textContent=p.name+(tag?' · '+tag:'');
  const body=document.createElement('div'); body.className='body'; body.textContent=placeholder;
  bub.append(who,body); row.append(av,bub); $('#room').appendChild(row); row.scrollIntoView({block:'nearest'});
  let buf='';
  return {
    push(c){ buf+=String(c==null?'':c); body.textContent=buf; bub.classList.remove('pend'); row.scrollIntoView({block:'nearest'}); },
    done(t){ if(t!=null) buf=String(t); body.textContent=buf; bub.classList.remove('pend'); },
    err(m){ bub.classList.remove('pend'); bub.classList.add('err'); body.textContent=m; }
  };
}
function sysLine(t){ const d=document.createElement('div'); d.className='sysline'; d.textContent=t; $('#room').appendChild(d); d.scrollIntoView({block:'nearest'}); }

function renderBoard(props,scores,reveal){
  const b=$('#board'); if(!b) return;
  if(!props.length){ b.innerHTML='<div class="hint">لسه مفيش مقترحات</div>'; return; }
  const rows=props.map((p,i)=>({i:i,p:p,s:scores[p.id]||0})).sort((a,c)=>c.s-a.s);
  b.innerHTML='';
  rows.forEach((r,k)=>{
    const d=document.createElement('div'); d.className='brow'+(k===0?' lead':'');
    const l=document.createElement('div'); l.className='blet'; l.textContent=LET(r.i);
    const t=document.createElement('div'); t.className='btxt';
    t.textContent=(reveal?r.p.name+' · ':'')+String(r.p.text).replace(/\s+/g,' ').slice(0,90);
    const sc=document.createElement('div'); sc.className='bsc'; sc.textContent=(Math.round(r.s*10)/10)+(r.p.tested==='ok'?' ✓':(r.p.tested==='bad'?' ✕':''));
    d.append(l,t,sc); b.appendChild(d);
  });
}
function showFinal(text,topic,winner){
  lastText=String(text||'').trim(); lastTopic=topic;
  const o=$('#out'); o.textContent=lastText;
  o.className='answer'+(isCodeOut(lastText)?' code':'');
  $('#ftag').textContent='المخرج النهائي · '+(winner?('المقترح '+winner+' هو اللي كسب'):'جاهز للنسخ')+' · '+topic;
  $('#dlhtml').style.display=isCodeOut(lastText)?'inline-block':'none';
  $('#final').style.display='block'; $('#final').scrollIntoView({behavior:'smooth',block:'start'});
}

/* ---------- pacing: random speakers, background work ---------- */
let lastPid=null,sameRun=0;
function pickSpeaker(actives){
  const w=actives.map(a=>((a.id===lastPid&&sameRun>=2)?0.15:1));
  const tot=w.reduce((x,y)=>x+y,0); let r=Math.random()*tot, pick=actives[actives.length-1];
  for(let k=0;k<actives.length;k++){ r-=w[k]; if(r<=0){ pick=actives[k]; break; } }
  if(pick.id===lastPid) sameRun++; else { lastPid=pick.id; sameRun=1; }
  return pick;
}
function leaderOf(props,scores){ return props.slice().sort((a,b)=>(scores[b.id]||0)-(scores[a.id]||0))[0]; }

const FIX_SYS='إنت بتصلّح ملف HTML واحد. بتاخد النسخة اللي عدّت التست قبل كده (لو موجودة) وبتصلّح فيها المشكلة بالظبط، من غير ما تغيّر أي حاجة تانية. رد بالملف كامل بالكود بس، من غير شرح ومن غير ```.';
const FIX_USER=(v,prob,base)=>'المشكلة اللي ظهرت في التست: '+prob+'\n\nالنسخة الأساسية اللي بنشتغل عليها'+(base?' (آخر نسخة عدّت التست)':' (المقترح اللي في الغرفة)')+':\n'+v+'\n\nصلّح المشكلة دي بس وسيب الباقي زي ما هو.';
let canon='', canonTested=false;

/* ---------- phases ---------- */
async function phasePositions(topic,actives,demo,props,msgs){
  roundHeader('قبل ما يتكلموا · كل واحد لوحده من غير ما يشوف حد');
  $('#status').textContent='كل موديل بيكتب موقفه لوحده…';
  await Promise.all(actives.map(async (p,i)=>{
    const b=bubbleFor(p,'بيكتب موقفه…','موقف أولي');
    let txt='';
    try{ txt = demo? await demoPos(p,i,c=>b.push(c)) : await ask(p,posSys(topic,p),'اكتب موقفك الأول.',420,0.8,c=>b.push(c)); }
    catch(e){ b.err(String(e&&e.message||e).slice(0,180)); return; }
    txt=String(txt||'').trim(); b.done(txt);
    if(!txt) return;
    props.push({id:'p'+i,name:p.name,pid:p.id,text:txt,tested:''});
    msgs.push({pid:p.id,name:p.name,text:'(موقفي الأول) '+txt.slice(0,220)});
  }));
}
async function scoreRound(topic,actives,props,scores,demo){
  if(props.length<2) return null;
  const votes=[];
  if(!demo){
    await Promise.all(actives.map(async p=>{
      try{
        const t=await ask(p,'إنت مقيّم محايد. قيّم بموضوعية من غير مجاملة، ومتأثرش برأي حد.',scoreUser(topic,props),120,0.2,null);
        const best=pick(t,/best"?\s*:\s*"?([A-H])/i); const worst=pick(t,/worst"?\s*:\s*"?([A-H])/i);
        const bi=best?best.toUpperCase().charCodeAt(0)-65:-1, wi=worst?worst.toUpperCase().charCodeAt(0)-65:-1;
        if(bi>=0&&bi<props.length){ scores[props[bi].id]=(scores[props[bi].id]||0)+2; votes.push(props[bi].id); }
        if(wi>=0&&wi<props.length&&wi!==bi){ scores[props[wi].id]=(scores[props[wi].id]||0)-1; }
      }catch(e){}
    }));
  } else {
    // demo: deterministic scoring that shifts once mid-conversation
    props.forEach((p,i)=>{ scores[p.id]=(scores[p.id]||0)+Math.max(0,3-i)+ (p.tested==='ok'?2:0); });
    votes.push(props[0].id);
  }
  renderBoard(props,scores,false);
  return votes;
}
async function testProposal(lead,props,scores,demo){
  if(!lead) return;
  const L=LET(props.indexOf(lead));
  const t0=Date.now(), MAXA=3, MAXMS=90000;
  let version=canon||lead.text, fails=0, lastProb='', repairedFromCanon=!!canon;
  for(let a=1;a<=MAXA;a++){
    if(Date.now()-t0>MAXMS){
      sysLine('وقفت عند المقترح '+L+': عدّيت الوقت المسموح للبناء ('+AR(Math.round((Date.now()-t0)/1000))+' ثانية). المشكلة اللي وقفت عندها: '+(lastProb||'—'));
      break;
    }
    if(demo){
      await sleep(240);
      if(a===1){
        lastProb='زر إعادة التشغيل مش شغال';
        sysLine('تست ١ على المقترح '+L+' (الأساس: '+(repairedFromCanon?'آخر نسخة عدّت التست':'المقترح اللي في الغرفة')+'): فشل · '+lastProb);
        fails=1;
        version=lead.text; continue;
      }
      canon=version; canonTested=true; lead.tested='ok'; scores[lead.id]=(scores[lead.id]||0)+2;
      sysLine('تست '+AR(a)+' على المقترح '+L+': نجح · كل الأزرار شغالة · ٠ أخطاء · دي النسخة الرسمية الوحيدة دلوقتي');
      renderBoard(props,scores,false); return;
    }
    try{
      const r=await runSandbox(version,9000);
      const probs=problemsOf(r);
      if(!probs.length){
        canon=version; canonTested=true; lead.tested='ok'; scores[lead.id]=(scores[lead.id]||0)+2;
        sysLine('تست '+AR(a)+' على المقترح '+L+': نجح · دي النسخة الرسمية الوحيدة دلوقتي');
        renderBoard(props,scores,false); return;
      }
      const prob=probs[0]||'مشكلة غير معروفة';
      sysLine('تست '+AR(a)+' على المقترح '+L+' (الأساس: '+(repairedFromCanon?'آخر نسخة عدّت':'المقترح نفسه')+'): '+AR(probs.length)+' مشكلة · '+prob.slice(0,70));
      if(prob===lastProb) fails++; else { fails=1; lastProb=prob; }
      lead.tested='bad';
      if(fails>=2){
        sysLine('فشل مرتين ورا بعض على نفس المشكلة · رجعت لآخر نسخة شغالة'+(canon?'':' — ومفيش نسخة شغالة قبل كده، فوقفت هنا بدل ما نلف في نفس الغلط'));
        renderBoard(props,scores,false); return;
      }
      version=await ask(byId(lead.pid),FIX_SYS,FIX_USER(version,prob,!!canon),6000,0.3,null);
      version=extractHtml(version);
      repairedFromCanon=!!canon;
    }catch(e){ sysLine('البناء وقف: '+String(e&&e.message||e).slice(0,90)); return; }
  }
}

async function runRoom(){
  const topic=$('#q').value.trim();
  if(!topic){ toast('اكتب الطلب الأول'); $('#q').focus(); return; }
  const demo=$('#demo').checked;
  const cap=parseInt($('#cap').value,10)||60;
  const actives=activesFor(demo);
  if(actives.length<2){ toast('شغّل موديلين على الأقل بمفاتيحهم، أو شغّل وضع التجربة'); return; }
  stopFlag=false; $('#stop').style.display='inline-block';
  $('#roomcard').style.display='block'; $('#boardcard').style.display='block';
  $('#room').innerHTML=''; $('#final').style.display='none'; $('#imgwrap').style.display='none'; $('#imgwrap').innerHTML='';
  lastText=''; lastTopic=topic; lastImage='';
  const props=[],msgs=[],scores={};
  let prevLeader=null, stable=0, reason='', converged=false, scoringBusy=false, testing={};
  $('#roomcard').scrollIntoView({behavior:'smooth',block:'start'});

  await phasePositions(topic,actives,demo,props,msgs);
  if(!props.length){ $('#status').textContent='محدش رد، جرّب تاني'; $('#stop').style.display='none'; return; }
  renderBoard(props,scores,false);
  const maybeTest=()=>{
    const lead=leaderOf(props,scores);
    if(!lead||!isCodeOut(lead.text)||lead.tested||testing[lead.id]) return;
    testing[lead.id]=true;
    testProposal(lead,props,scores,demo).then(()=>{ delete testing[lead.id]; }).catch(()=>{ delete testing[lead.id]; });
  };
  const kickScore=()=>{
    if(scoringBusy) return;
    scoringBusy=true;
    scoreRound(topic,actives,props,scores,demo).then(()=>{
      scoringBusy=false;
      const sorted=props.slice().sort((a,b2)=>(scores[b2.id]||0)-(scores[a.id]||0));
      const top=sorted[0], second=sorted[1];
      const margin=top?((scores[top.id]||0)-((second&&scores[second.id])||0)):0;
      if(top&&top.id===prevLeader&&margin>=1) stable++; else stable=0;
      prevLeader=top?top.id:null;
      if(!converged&&stable>=2){ reason='المقترح '+LET(props.indexOf(top))+' فضل في المقدمة بفرق واضح، فاتفقوا عليه'; converged=true; }
      if(!converged&&top&&top.tested==='ok'&&margin>=2){ reason='المقترح '+LET(props.indexOf(top))+' عدّى التست وسبق بفرق كبير'; converged=true; }
      maybeTest();
    }).catch(()=>{ scoringBusy=false; });
  };
  kickScore();
  maybeTest();

  roundHeader('الغرفة · بيكلموا بعض');
  let i=0;
  while(i<cap && !stopFlag && !converged){
    const p=pickSpeaker(actives);
    const lead=leaderOf(props,scores);
    const leadL=lead?LET(props.indexOf(lead)):'';
    const devil=(i%5===4);
    $('#status').textContent='رسالة '+AR(i+1)+' من '+AR(cap)+' · بيكلم: '+p.name+(devil?' · محامي الشيطان':'')+(Object.keys(testing).length?' · وفيه تست شغال':'');
    const b=bubbleFor(p,'بيكتب…',devil?'محامي الشيطان':'');
    let txt='';
    try{ txt = demo? await demoTalk(p,i,devil,c=>b.push(c)) : await ask(p,talkSys(topic,p,devil,leadL),talkUser(topic,msgs,props,leadL),260,0.9,c=>b.push(c)); }
    catch(e){ b.err(String(e&&e.message||e).slice(0,160)); i++; continue; }
    txt=String(txt||'').trim(); b.done(txt);
    if(txt){
      msgs.push({pid:p.id,name:p.name,text:txt});
      const np=pick(txt,/مقترح\s*[:：]\s*([\s\S]{20,400})/);
      if(np && props.length<8){ props.push({id:'p'+props.length,name:p.name,pid:p.id,text:np,tested:''}); sysLine('مقترح جديد اتضاف: '+LET(props.length-1)); renderBoard(props,scores,false); }
    }
    i++;
    maybeTest();
    if(i%3===0) kickScore();
  }
  if(scoringBusy) await sleep(500);
  $('#stop').style.display='none';
  const sorted=props.slice().sort((a,b2)=>(scores[b2.id]||0)-(scores[a.id]||0));
  const win=sorted[0];
  renderBoard(props,scores,true);
  sysLine((stopFlag?'وقفتوا الكلام بأمر المستخدم':'خلص الكلام')+' · '+AR(msgs.length)+' رسالة'+(reason?' · '+reason:''));
  $('#status').textContent='بيحوّلوا اللي اتفقوا عليه لمخرج واحد…';
  roundHeader('المخرج النهائي');
  const writer=actives.slice().sort((a,b2)=>RANK.indexOf(a.id)-RANK.indexOf(b2.id))[0];
  const b=bubbleFor(writer,'بيكتب المخرج…');
  let out='';
  try{
    out = demo? await demoFinal(topic,c=>b.push(c))
      : await ask(writer, finalSys(topic), 'المقترح اللي كسب:\n'+win.text+'\n\nخلاصة اللي اتفقوا عليه في الغرفة:\n'+msgs.slice(-10).map(m=>'— '+m.name+': '+m.text).join('\n')+'\n\nاكتب المخرج النهائي بس.', 1800, 0.5, c=>b.push(c));
  }catch(e){ b.err(String(e&&e.message||e).slice(0,180)); }
  out=String(out||'').trim(); b.done(out);
  if(!out){ $('#status').textContent='المخرج فاضي، جرّب تاني'; return; }
  if(isCodeOut(out)){
    sysLine('قبل التسليم: بختبر المخرج في متصفح جوه الصفحة…');
    const fake={id:'final',pid:writer.id,name:writer.name,text:out,tested:''};
    await testProposal(fake,[fake],{},demo);
    if(canonTested) out=canon;
  }
  showFinal(out,topic,LET(props.indexOf(win)));
  if(isCodeOut(out)&&!canonTested) $('#ftag').textContent='مش متجرب · التست ماعدّاش، دي نسخة تحت التجربة · '+topic;
  if(isImageAsk(topic)){
    $('#status').textContent='بيولّد الصورة من المخرج…';
    try{
      let url=null;
      if(demo) url=demoImage(topic); else if(keys.gemini) url=(await genImage(out)).url;
      if(url){ const im=document.createElement('img'); im.src=url; im.alt=topic; $('#imgwrap').innerHTML=''; $('#imgwrap').appendChild(im); $('#imgwrap').style.display='block'; lastImage=url; }
    }catch(e){}
  }
  $('#status').textContent='خلص · المخرج جاهز ('+AR(msgs.length)+' رسالة)';
}

async function genImage(prompt){
  const key=keys.gemini;
  const models=[migrateModel(LS.get('ai_model_img','gemini-3.1-flash-image')),'gemini-3.1-flash-image','gemini-3-pro-image'];
  let last=null;
  for(const m of models){
    try{
      const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(m)+':generateContent?key='+encodeURIComponent(key),{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{responseModalities:['TEXT','IMAGE']}})});
      const j=await r.json().catch(()=>({}));
      if(!r.ok){ last=new Error(errMsg(j,r)); continue; }
      const parts=(((j.candidates||[])[0]||{}).content||{}).parts||[];
      const p=parts.find(x=>x.inlineData&&x.inlineData.data);
      if(p) return {url:'data:'+((p.inlineData.mimeType)||'image/png')+';base64,'+p.inlineData.data, model:m};
      last=new Error('رد من غير صورة');
    }catch(e){ last=e; }
  }
  throw last||new Error('مفيش صورة');
}
function demoImage(topic){
  const c=document.createElement('canvas'); c.width=1024; c.height=640; const x=c.getContext('2d');
  const g=x.createLinearGradient(0,0,1024,640); g.addColorStop(0,'#f6c453'); g.addColorStop(.5,'#e07a3f'); g.addColorStop(1,'#2b3a67');
  x.fillStyle=g; x.fillRect(0,0,1024,640); x.fillStyle='rgba(0,0,0,.35)'; x.fillRect(0,470,1024,170);
  x.fillStyle='#fff'; x.font='bold 44px system-ui'; x.textAlign='center';
  x.fillText('صورة تجريبية (وضع التجربة)',512,540); x.font='24px system-ui'; x.fillText(String(topic||'').slice(0,60),512,590);
  return c.toDataURL('image/png');
}

/* ---------- demo script ---------- */
const D_POS=[
 'أنا شايف المخرج لازم يبقى حاجة واحدة جاهزة على طول. لو الطلب لعبة: صفحة واحدة فيها زرار ونقاط وشاشة بتترسم. مفيش أي حاجة من بره.',
 'موافق على صفحة واحدة، بس أهم حاجة عندي إن كل زر يشتغل فعلاً ونتأكد بالتجربة قبل التسليم، مش بالكلام.',
 'أنا خايف من الزيادة. خلينا نقلل العناصر: زرار واحد + إعادة تشغيل + شاشة. أي حاجة زيادة تتشال.',
 'أنا مع البساطة، وضد إننا نسلّم من غير تجربة. التجربة هي اللي بتحسم، مش الكلام.'
];
const D_TALK=[
 'المقترح بتاع البساطة كويس، بس الزرار الواحد مش هيوضح إن اللعبة شغالة. محتاجين حاجة تتحرك على الشاشة.',
 'كلام Gemini صح في الحركة. بس حركة بسيطة: دايرة بتتغير مكانها مع كل نقطة، مش أكتر.',
 'مقترح: صفحة واحدة فيها عنوان، عدّاد نقاط، زرار "اضغط"، زرار "من الأول"، وكانفس بيتحرك فيه دايرة مع كل نقطة.',
 'مقترح Groq ده أحسن من اللي قبله، بس فيه نقطة: من غير ما نقول إزاي بيتحسب النقاط، كل واحد هيفهمها غير التاني.',
 'هجوم على المقترح ب: لو الكانفس مش بيترسم أول ما الصفحة تفتح، المستخدم هيشوف مربع فاضي ويفتكرها بايظة. لازم الرسم يبدأ فوراً.',
 'أيوه، دي نقطة حقيقية. نضيف: الرسم يشتغل من أول تحميل، ومع كل ضغطة.',
 'أنا لسه شايف إن أي حاجة زيادة على ٣ عناصر هتشتت. نثبت على: عدّاد، زرارين، كانفس.',
 'خلاص، الشكل اتفقنا عليه. الفرق الوحيد إننا محتاجين نتأكد إن الرسم بيبدأ لوحده.',
 'متفق مع الكل. مفيش اعتراض جديد من ناحيتي، والتجربة هتقول الباقي.',
 'أنا كمان متفق. جربوا ولو عدّى، سلّموا.'
];
async function demoPos(p,i,onText){
  const t=D_POS[i%4];
  for(let k=0;k<t.length;k+=6){ onText&&onText(t.slice(k,k+6)); await sleep(1); }
  await sleep(20); return t;
}
async function demoTalk(p,i,devil,onText){
  const t=D_TALK[i%D_TALK.length];
  for(let k=0;k<t.length;k+=6){ onText&&onText(t.slice(k,k+6)); await sleep(1); }
  await sleep(20); return t;
}
function demoScore(){ return '{"best":"A","worst":"B","why":"demo"}'; }
const DEMO_GAME='<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font-family:system-ui;background:#12203a;color:#fff;text-align:center;padding:16px}button{font-size:20px;padding:14px 22px;margin:6px;border:0;border-radius:12px;background:#3ba55d;color:#fff}#score{font-size:26px;margin:10px}canvas{background:#0b1730;border-radius:10px;margin-top:10px}</style></head><body><h2>لعبة النقاط</h2><div id="score">النقاط: 0</div><button id="hit">اضغط هنا</button><button id="reset">من الأول</button><canvas id="c" width="320" height="180"></canvas><script>var s=0;var sc=document.getElementById("score");var c=document.getElementById("c");var ctx=c.getContext("2d");function draw(){ctx.clearRect(0,0,c.width,c.height);ctx.fillStyle="#3ba55d";ctx.beginPath();ctx.arc(60+((s*17)%200),90,26,0,Math.PI*2);ctx.fill();ctx.fillStyle="#fff";ctx.font="16px system-ui";ctx.fillText("النقاط: "+s,10,24);}document.getElementById("hit").onclick=function(){s++;sc.textContent="النقاط: "+s;draw();};document.getElementById("reset").onclick=function(){s=0;sc.textContent="النقاط: 0";draw();};draw();<\/script></body></html>';
const DEMO_VIDEO='خطة مونتاج: فيديو سفر ٣ دقايق\n\n١. الافتتاحية (٠:٠٠–٠:١٥): ٣ لقطات سريعة، كل لقطة ٢ ثانية، على إيقاع الموسيقى.\n٢. التعريف (٠:١٥–٠:٤٠): لقطة واسعة للمكان، نص على الشاشة باسم المكان.\n٣. التصعيد (٠:٤٠–١:٤٠): مقاطع متتابعة، قص كل ٣–٤ ثواني، قطع جاف من غير مؤثرات.\n٤. الذروة (١:٤٠–٢:٢٠): أفضل ٥ لقطات، حركة كاميرا بطيئة، صوت المكان أعلى شوية.\n٥. الخاتمة (٢:٢٠–٢:٥٠): لقطة ثابتة لغروب، تلاشي للأسود، الموسيقى تنزل تدريجي.\n\nالموسيقى: تراك واحد إيقاعه ٩٠–١٠٠ BPM، بنزّل الصوت ٦ dB تحت الكلام.\nالنصوص: خط واحد بس، كبير، يظهر ٢ ثانية ويختفي.\nالتصدير: 1080p · 30fps · H.264 · صوت AAC 192k.';
const DEMO_IMAGE='Cinematic photograph, a lone traveler standing on an empty train platform at 7:00 AM, low warm golden sunlight raking from the side, thin morning fog, long shadows, shot on a 50mm lens at f/1.4 with shallow depth of field, subtle 35mm film grain, teal and orange grade, ultra-detailed texture, 21:9 framing, natural light, no text, no watermark.';
async function demoFinal(topic,onText){
  const t=String(topic||'');
  const out = isImageAsk(t)?DEMO_IMAGE : (/(مونتاج|فيديو|video|edit)/i.test(t)?DEMO_VIDEO:DEMO_GAME);
  for(let k=0;k<out.length;k+=200){ onText&&onText(out.slice(k,k+200)); await sleep(4); }
  await sleep(60); return out;
}

/* ---------- ui ---------- */
function buildProvs(){
  const box=$('#provs'); box.innerHTML='';
  PROVIDERS.forEach(p=>{
    const d=document.createElement('div'); d.className='prov'+(enabled[p.id]?'':' off');
    const row=document.createElement('div'); row.className='prow';
    const dot=document.createElement('span'); dot.className='pdot'; dot.style.background=p.color;
    const nm=document.createElement('span'); nm.className='pname'; nm.textContent=p.name;
    const sb=document.createElement('span'); sb.className='psub'; sb.textContent=p.sub;
    const sw=document.createElement('label'); sw.className='sw';
    const cb=document.createElement('input'); cb.type='checkbox'; cb.checked=!!enabled[p.id];
    cb.onchange=()=>{ enabled[p.id]=cb.checked; LS.set('r2_on',enabled); d.classList.toggle('off',!cb.checked); paintWho(); };
    sw.append(cb,document.createTextNode('استخدم'));
    row.append(dot,nm,sb,sw);
    const inp=document.createElement('input'); inp.className='in'; inp.type='password'; inp.placeholder='API key';
    inp.value=pkey(p.id);
    inp.oninput=()=>{ const v=inp.value.trim(); if(isHF(p.id)){ LS.set('hf_key',v); } else { keys[p.id]=v; LS.set('r2_keys',keys); } paintWho(); if(v) autoModel(p); };
    const ch=document.createElement('div'); ch.className='hint'; ch.id='mchosen-'+p.id; ch.style.fontSize='11px'; ch.style.textAlign='right'; ch.style.opacity='.8';
    d.append(row,inp,ch); box.appendChild(d);
    autoModel(p);
  });
}
function paintWho(){
  const row=$('#whorow'); row.innerHTML='';
  PROVIDERS.filter(p=>enabled[p.id]).slice(0,4).forEach(p=>{
    const s=document.createElement('span'); s.style.background=p.color; s.textContent=p.name.slice(0,2); row.appendChild(s);
  });
}
function toast(msg){ const d=document.createElement('div'); d.className='toast'; d.textContent=msg; document.body.appendChild(d); setTimeout(()=>d.remove(),2800); }
function download(name,text,mime){ const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([text],{type:mime||'text/plain;charset=utf-8'})); a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),30000); }
function stamp(){ const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }

/* ---------- wire ---------- */
buildProvs(); paintWho();
$('#go').onclick=async()=>{
  if(busy) return;
  busy=true; $('#go').disabled=true; const label=$('#go').textContent; $('#go').textContent='الغرفة شغالة…';
  try{ await runRoom(); }
  catch(e){ toast(String(e&&e.message||e).slice(0,120)); }
  finally{ busy=false; $('#go').disabled=false; $('#go').textContent=label; }
};
$('#stop').onclick=()=>{ stopFlag=true; $('#status').textContent='هتوقف بعد الرسالة اللي بيكتبها دلوقتي…'; };
$('#cp').onclick=async()=>{
  const t=lastText||$('#out').textContent;
  try{ await navigator.clipboard.writeText(t); toast('اتنسخ'); }
  catch(e){ const ta=document.createElement('textarea'); ta.value=t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('اتنسخ'); }
};
$('#dlmd').onclick=()=>download('room2-'+stamp()+'.md','# '+lastTopic+'\n\n'+lastText+'\n','text/markdown;charset=utf-8');
$('#dltxt').onclick=()=>download('room2-'+stamp()+'.txt',lastTopic+'\n\n'+lastText+'\n','text/plain;charset=utf-8');
$('#dlhtml').onclick=()=>download('room2-'+stamp()+'.html',lastText,'text/html;charset=utf-8');
if(location.search.indexOf('demo')>=0){ $('#demo').checked=true; }
window.__room={
  start:()=>$('#go').click(),
  stop:()=>{ stopFlag=true; },
  get text(){return lastText;},
  get status(){return $('#status').textContent;},
  get bubbles(){return [].slice.call(document.querySelectorAll('#room .bub')).map(b=>b.innerText.slice(0,200));},
  get board(){return $('#board').innerText;},
  get sys(){return [].slice.call(document.querySelectorAll('#room .sysline')).map(d=>d.innerText);},
  keys:()=>keys, enabled:()=>enabled,
  rounds:()=>document.querySelectorAll('#room .round').length
};
})();

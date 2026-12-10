'use strict';
(function(){
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d;}catch(e){return d;}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}};
const AR=n=>Number(n).toLocaleString('ar-EG');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

const PROVIDERS=[
 {id:'gemini',name:'Gemini',sub:'Google AI Studio',color:'#4285F4',model:'gemini-2.5-flash',fallbacks:['gemini-2.0-flash','gemini-1.5-flash']},
 {id:'groq',name:'Groq',sub:'Groq Cloud',color:'#F55036',model:'llama-3.3-70b-versatile',fallbacks:['llama-3.1-8b-instant','openai/gpt-oss-20b']},
 {id:'openrouter',name:'OpenRouter',sub:'openrouter.ai',color:'#6E56CF',model:'openrouter/auto',fallbacks:['meta-llama/llama-3.3-70b-instruct']},
 {id:'anthropic',name:'Anthropic',sub:'Claude',color:'#D97757',model:'claude-3-5-haiku-latest',fallbacks:['claude-3-7-sonnet-latest']},
 {id:'openai',name:'OpenAI',sub:'GPT',color:'#10A37F',model:'gpt-4o-mini',fallbacks:['gpt-4.1-mini']}
];
const byId=id=>PROVIDERS.find(p=>p.id===id)||{id:id,name:id,color:'#888'};
let keys=LS.get('ai_keys',{});
let enabled=LS.get('ai_on',{gemini:true,groq:true,openrouter:true,anthropic:false,openai:false});
let busy=false,lastText='',lastTopic='';

/* ---------- provider UI ---------- */
function buildProvs(){
  const box=$('#provs'); box.innerHTML='';
  PROVIDERS.forEach(p=>{
    const d=document.createElement('div');
    d.className='prov'+(enabled[p.id]?'':' off');
    d.innerHTML='<div class="prow"><span class="pdot" style="background:'+p.color+'"></span>'
      +'<span class="pname">'+esc(p.name)+'</span><span class="psub">'+esc(p.sub)+'</span>'
      +'<label class="sw"><input type="checkbox" class="use"'+(enabled[p.id]?' checked':'')+'> استخدم</label></div>'
      +'<input class="in key" type="password" autocomplete="off" placeholder="API key" value="'+esc(keys[p.id]||'')+'">'
      +'<input class="in mdl ltr" placeholder="الموديل" value="'+esc(LS.get('ai_model_'+p.id,p.model))+'">';
    box.appendChild(d);
    d.querySelector('.use').onchange=e=>{ enabled[p.id]=e.target.checked; LS.set('ai_on',enabled); d.classList.toggle('off',!e.target.checked); };
    d.querySelector('.key').onchange=e=>{ const v=e.target.value.trim(); if(v) keys[p.id]=v; else delete keys[p.id]; LS.set('ai_keys',keys); };
    d.querySelector('.mdl').onchange=e=>{ const v=e.target.value.trim(); if(v) LS.set('ai_model_'+p.id,v); };
  });
}

/* ---------- provider calls ---------- */
async function callOnce(p,key,model,system,user){
  if(!key) throw new Error('مفيش مفتاح');
  if(p.id==='gemini') return gemini(key,model,system,user);
  if(p.id==='anthropic') return anthropic(key,model,system,user);
  return openaiish(p,key,model,system,user);
}
async function gemini(key,model,system,user){
  const url='https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent?key='+encodeURIComponent(key);
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    systemInstruction:{parts:[{text:system}]},
    contents:[{role:'user',parts:[{text:user}]}],
    generationConfig:{temperature:0.8,maxOutputTokens:900}})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error((j.error&&j.error.message)||('HTTP '+r.status));
  const parts=(j.candidates&&j.candidates[0]&&j.candidates[0].content&&j.candidates[0].content.parts)||[];
  const t=parts.map(x=>x.text||'').join('').trim();
  if(!t) throw new Error('رد فاضي');
  return t;
}
async function anthropic(key,model,system,user){
  const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{
    'Content-Type':'application/json','x-api-key':key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'
  },body:JSON.stringify({model:model,max_tokens:900,system:system,messages:[{role:'user',content:user}]})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error((j.error&&j.error.message)||('HTTP '+r.status));
  const t=((j.content)||[]).filter(c=>c.type==='text').map(c=>c.text).join('').trim();
  if(!t) throw new Error('رد فاضي');
  return t;
}
async function openaiish(p,key,model,system,user){
  const base=p.id==='groq'?'https://api.groq.com/openai/v1/chat/completions'
    :p.id==='openai'?'https://api.openai.com/v1/chat/completions'
    :'https://openrouter.ai/api/v1/chat/completions';
  const h={'Content-Type':'application/json','Authorization':'Bearer '+key};
  if(p.id==='openrouter'){ h['X-Title']='AI training page'; }
  const r=await fetch(base,{method:'POST',headers:h,body:JSON.stringify({
    model:model,temperature:0.8,max_tokens:900,
    messages:[{role:'system',content:system},{role:'user',content:user}]})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error((j.error&&j.error.message)||('HTTP '+r.status));
  const t=(((j.choices||[])[0]||{}).message||{}).content||'';
  if(!String(t).trim()) throw new Error('رد فاضي');
  return String(t).trim();
}
async function ask(p,system,user){
  const key=keys[p.id];
  const models=[LS.get('ai_model_'+p.id,p.model)].concat(p.fallbacks||[]).filter(Boolean);
  let last=null;
  for(const m of models){
    try{ return await callOnce(p,key,m,system,user); }
    catch(e){
      last=e;
      const msg=String(e&&e.message||'');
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

/* ---------- demo ---------- */
const DEMO_R1=[
 ['صورة سينمائية لرجل في أواخر التلاتينات، الساعة ٧ الصبح، واقف لوحده على رصيف محطة فاضي، شمس الصبح جاية من الجنب بزاوية منخفضة، ضباب خفيف، عدسة 50mm بفتحة f/1.4، عمق ميدان ضحل، ألوان دافية مع ظلال زرقا، ملمس فيلم 35mm، تفاصيل عالية، من غير أي نص في الصورة.'],
 ['Cinematic photograph, a man in his late 30s standing alone on an empty train platform at 7:00 AM, low warm golden sunlight raking from the side, thin morning fog, long shadows, shot on a 50mm lens at f/1.4, shallow depth of field, subtle 35mm film grain, warm highlights with cool blue shadows, ultra detailed, no text.'],
 ['لقطة سينمائية واسعة 21:9: شخص بيستنى القطر الساعة ٧ الصبح، ضوء ذهبي ناعم، بخار خفيف في الهوا، خطوط الرصاص في الكادر، إضاءة طبيعية، تباين عالي، تفاصيل واقعية، ملمس فيلم، من غير نص.']
];
const DEMO_R2=[
 ['Cinematic photograph, a man in his late 30s standing alone on an empty train platform at 7:00 AM, low warm golden sunlight raking from the side, thin morning fog, long shadows, 50mm lens at f/1.4, shallow depth of field, 35mm film grain, warm highlights with cool blue shadows, muted teal and orange grade, ultra detailed skin and fabric texture, cinematic 21:9 framing, natural light, no text, no watermark.'],
 ['صورة سينمائية سينمائية الطابع لرجل في أواخر التلاتينات على رصيف محطة فاضي الساعة ٧ الصبح، ضوء الشمس الذهبي منخفض من الجنب، ضباب صباحي خفيف، ظلال طويلة، عدسة 50mm f/1.4، عمق ميدان ضحل، حبيبات فيلم 35mm، تدرج تيل وبرتقالي، تفاصيل عالية في الوش والهدوم، كادر 21:9، إضاءة طبيعية، من غير نص ولا علامة مائية.']
];
const DEMO_FINAL='Cinematic photograph, a man in his late 30s standing alone on an empty train platform at 7:00 AM, low warm golden sunlight raking from the side, thin morning fog and long shadows, shot on a 50mm lens at f/1.4 with shallow depth of field, subtle 35mm film grain, warm highlights with cool blue shadows, muted teal and orange grade, ultra-detailed skin and fabric texture, cinematic 21:9 framing, natural light, no text, no watermark.';
async function demoAnswer(p,topic,round,idx){
  await sleep(500+idx*260+Math.random()*400);
  const pool=round===1?DEMO_R1[idx%DEMO_R1.length]:DEMO_R2[idx%DEMO_R2.length];
  const head='('+p.name+' · وضع التجربة)\n';
  return head+pool.join('\n');
}
async function demoFinal(topic){
  await sleep(900);
  return DEMO_FINAL;
}
/* ---------- chat rendering ---------- */
function clearChat(){ $('#msgs').innerHTML=''; }
function roundHeader(txt){ const d=document.createElement('div'); d.className='round'; d.innerHTML='<span>'+esc(txt)+'</span>'; $('#msgs').appendChild(d); }
function addMsg(p,note){
  const row=document.createElement('div'); row.className='msg';
  const av=document.createElement('div'); av.className='av'; av.style.background=p.color; av.textContent=p.name.slice(0,2);
  const bub=document.createElement('div'); bub.className='bub pend';
  const who=document.createElement('div'); who.className='who'; who.style.color=p.color; who.textContent=p.name+(note?' · '+note:'');
  const body=document.createElement('div'); body.textContent='بيفكر…';
  bub.append(who,body); row.append(av,bub); $('#msgs').appendChild(row);
  bub.scrollIntoView({block:'end'});
  return {
    set(t){ bub.classList.remove('pend'); body.textContent=t; },
    err(m){ bub.classList.remove('pend'); bub.classList.add('err'); body.textContent=m; }
  };
}

/* ---------- run ---------- */
async function start(){
  if(busy) return;
  const topic=$('#topic').value.trim();
  if(!topic){ toast('اكتب الموضوع الأول'); $('#topic').focus(); return; }
  const demo=$('#demo').checked;
  const R=parseInt($('#rounds').value,10)||2;
  const actives=demo?PROVIDERS.slice(0,3):PROVIDERS.filter(p=>enabled[p.id]&&keys[p.id]);
  if(!actives.length){ toast('حط مفتاح واحد على الأقل، أو شغّل وضع التجربة'); return; }
  busy=true; $('#go').disabled=true; $('#go').textContent='شغال…';
  $('#chat').style.display='block'; $('#final').style.display='none'; clearChat();
  lastText=''; lastTopic=topic;
  const tr={};
  try{
    for(let r=1;r<=R;r++){
      roundHeader('الجولة '+AR(r)+(r>1?' · يشوفوا إجابات بعض':' · كل واحد يجاوب لوحده'));
      const snap=Object.assign({},tr);
      await Promise.all(actives.map(async (p,i)=>{
        const others=Object.keys(snap).filter(id=>id!==p.id);
        const prevBlock=others.length
          ? 'إجابات باقي المساعدين:\n'+others.map(id=>'— '+byId(id).name+':\n'+snap[id]).join('\n\n')
          : 'إجابتك السابقة:\n'+(snap[p.id]||'');
        const box=addMsg(p, r===1?'':(others.length?'يشوف الباقي':'يحسّن إجابته'));
        try{
          const txt=demo?await demoAnswer(p,topic,r,i):await ask(p,SYS(topic), r===1?P1(topic):P2(topic,prevBlock));
          tr[p.id]=txt; box.set(txt);
        }catch(e){ box.err(String(e&&e.message||e)); }
      }));
    }
    const answered=Object.keys(tr);
    if(!answered.length){ roundHeader('مفيش إجابات'); return; }
    roundHeader('التجميع النهائي');
    const synth=actives.find(p=>tr[p.id])||byId(answered[0]);
    const box=addMsg(synth,'يلخّص كلام الكل في قائمة واحدة');
    let finalText='';
    try{
      const all=answered.map(id=>'— '+byId(id).name+':\n'+tr[id]).join('\n\n');
      finalText=demo?await demoFinal(topic):await ask(synth,SYS(topic),PF(topic,all));
      box.set(finalText);
    }catch(e){
      box.err(String(e&&e.message||e));
      finalText=answered.map(id=>tr[id]).join('\n');
    }
    if(!String(finalText||'').trim()){ toast('المخرج فاضي، جرّب تاني'); return; }
    showFinal(finalText,topic);
  } finally {
    busy=false; $('#go').disabled=false; $('#go').textContent='ابدأ التدريب';
  }
}

/* ---------- list parsing ---------- */
function toAsciiDigits(s){ return String(s).replace(/[\u0660-\u0669]/g,d=>String(d.charCodeAt(0)-0x0660)).replace(/[\u06F0-\u06F9]/g,d=>String(d.charCodeAt(0)-0x06F0)); }
function parseList(text){
  const src=toAsciiDigits(text).replace(/\*\*/g,'').replace(/^#+\s*/gm,'');
  const lines=src.split('\n').map(l=>l.trim()).filter(Boolean);
  const out=[];
  for(const l of lines){
    const m=l.match(/^(?:[-•*–]|\d{1,2}\s*[\.\)\-:])\s*(.+)$/);
    if(m && m[1].trim().length>3) out.push(m[1].trim());
  }
  if(!out.length){ for(const l of lines){ if(l.length>12) out.push(l); } }
  const seen=new Set();
  return out.filter(t=>{ const k=t.replace(/\s+/g,''); if(seen.has(k)) return false; seen.add(k); return true; }).slice(0,14);
}
function showFinal(text,topic){
  lastText=String(text||'').trim(); lastTopic=topic;
  $('#out').textContent=lastText;
  $('#finaltag').textContent='جاهز للنسخ · '+topic;
  $('#final').style.display='block';
  $('#final').scrollIntoView({behavior:'smooth',block:'start'});
}
function plain(){ return lastText; }
function download(name,text,mime){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([text],{type:mime||'text/plain;charset=utf-8'}));
  a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
function stamp(){ const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }

/* ---------- misc ---------- */
function toast(msg){
  const d=document.createElement('div'); d.className='toast'; d.textContent=msg;
  document.body.appendChild(d); setTimeout(()=>d.remove(),2800);
}

/* ---------- wire ---------- */
buildProvs();
$('#go').onclick=start;
$('#cp').onclick=async()=>{
  const t=plain();
  try{ await navigator.clipboard.writeText(t); toast('اتنسخ'); }
  catch(e){ const ta=document.createElement('textarea'); ta.value=t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('اتنسخ'); }
};
$('#dlmd').onclick=()=>download('output-'+stamp()+'.md','# '+lastTopic+'\n\n'+lastText+'\n','text/markdown;charset=utf-8');
$('#dltxt').onclick=()=>download('output-'+stamp()+'.txt',lastTopic+'\n\n'+lastText+'\n','text/plain;charset=utf-8');
const again=document.createElement('button'); again.className='btn ghost'; again.textContent='جرب تاني';
again.onclick=()=>{ $('#final').style.display='none'; $('#chat').style.display='none'; $('#go').scrollIntoView({block:'center'}); };
$('#final').querySelector('.btns').appendChild(again);
if(location.search.indexOf('demo')>=0){ $('#demo').checked=true; }
window.__ai={get text(){return lastText;},start:start,providers:PROVIDERS,keys:()=>keys};
})();

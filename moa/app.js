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
 {id:'openai',name:'OpenAI',sub:'ChatGPT',color:'#10A37F',model:'gpt-4o-mini',fallbacks:['gpt-4.1-mini']},
 {id:'xai',name:'xAI',sub:'Grok',color:'#1f2937',model:'grok-4',fallbacks:['grok-3','grok-3-mini','grok-2-1212']}
];
const RANK=['anthropic','openai','gemini','xai','openrouter','groq'];
const byId=id=>PROVIDERS.find(p=>p.id===id)||{id:id,name:id,color:'#888'};

let keys=LS.get('moa_keys',{});
let enabled=LS.get('moa_on',{gemini:true,groq:true,openrouter:true,anthropic:false,openai:false,xai:false});
let busy=false,lastQ='',lastMerged='',lastSingles=[];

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
      +'<input class="in mdl" placeholder="الموديل" dir="ltr" value="'+esc(LS.get('moa_model_'+p.id,p.model))+'">';
    box.appendChild(d);
    d.querySelector('.use').onchange=e=>{ enabled[p.id]=e.target.checked; LS.set('moa_on',enabled); d.classList.toggle('off',!e.target.checked); buildAgg(); };
    d.querySelector('.key').onchange=e=>{ const v=e.target.value.trim(); if(v) keys[p.id]=v; else delete keys[p.id]; LS.set('moa_keys',keys); buildAgg(); };
    d.querySelector('.mdl').onchange=e=>{ const v=e.target.value.trim(); if(v) LS.set('moa_model_'+p.id,v); };
  });
}
function defaultAgg(){
  const saved=LS.get('moa_agg','');
  if(saved&&PROVIDERS.some(p=>p.id===saved)) return saved;
  return RANK.find(id=>keys[id])||'anthropic';
}
function buildAgg(){
  const sel=$('#agg'); const cur=sel.value||defaultAgg();
  sel.innerHTML='';
  PROVIDERS.forEach(p=>{
    const o=document.createElement('option');
    o.value=p.id;
    o.textContent=p.name+(p.sub&&p.sub!==p.name?' ('+p.sub+')':'')+(keys[p.id]?'':' · مفيش مفتاح');
    sel.appendChild(o);
  });
  sel.value=PROVIDERS.some(p=>p.id===cur)?cur:defaultAgg();
  sel.onchange=()=>LS.set('moa_agg',sel.value);
}

/* ---------- provider calls ---------- */
function errMsg(j,r){
  const e=j&&j.error;
  const m=(e&&e.message)||(typeof e==='string'?e:null)||(j&&j.message)||null;
  return m||('HTTP '+r.status);
}
async function gemini(key,model,system,user,maxTokens){
  const url='https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent?key='+encodeURIComponent(key);
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    systemInstruction:{parts:[{text:system}]},
    contents:[{role:'user',parts:[{text:user}]}],
    generationConfig:{temperature:0.8,maxOutputTokens:maxTokens||900}})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(errMsg(j,r));
  const parts=(j.candidates&&j.candidates[0]&&j.candidates[0].content&&j.candidates[0].content.parts)||[];
  const t=parts.map(x=>x.text||'').join('').trim();
  if(!t) throw new Error('رد فاضي');
  return t;
}
async function anthropic(key,model,system,user,maxTokens){
  const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{
    'Content-Type':'application/json','x-api-key':key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'
  },body:JSON.stringify({model:model,max_tokens:maxTokens||900,system:system,messages:[{role:'user',content:user}]})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(errMsg(j,r));
  const t=((j.content)||[]).filter(c=>c.type==='text').map(c=>c.text).join('').trim();
  if(!t) throw new Error('رد فاضي');
  return t;
}
async function openaiish(p,key,model,system,user,maxTokens){
  const base=p.id==='groq'?'https://api.groq.com/openai/v1/chat/completions'
    :p.id==='openai'?'https://api.openai.com/v1/chat/completions'
    :p.id==='xai'?'https://api.x.ai/v1/chat/completions'
    :'https://openrouter.ai/api/v1/chat/completions';
  const h={'Content-Type':'application/json','Authorization':'Bearer '+key};
  if(p.id==='openrouter'){ h['X-Title']='Mixture of agents'; }
  const r=await fetch(base,{method:'POST',headers:h,body:JSON.stringify({
    model:model,temperature:0.8,max_tokens:maxTokens||900,
    messages:[{role:'system',content:system},{role:'user',content:user}]})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(errMsg(j,r));
  const t=(((j.choices||[])[0]||{}).message||{}).content||'';
  if(!String(t).trim()) throw new Error('رد فاضي');
  return String(t).trim();
}
async function callOnce(p,key,model,system,user,maxTokens){
  if(!key) throw new Error('مفيش مفتاح');
  if(p.id==='gemini') return gemini(key,model,system,user,maxTokens);
  if(p.id==='anthropic') return anthropic(key,model,system,user,maxTokens);
  return openaiish(p,key,model,system,user,maxTokens);
}
async function ask(p,system,user,maxTokens){
  const key=keys[p.id];
  const models=[LS.get('moa_model_'+p.id,p.model)].concat(p.fallbacks||[]).filter(Boolean);
  let last=null;
  for(const m of models){
    try{ return await callOnce(p,key,m,system,user,maxTokens); }
    catch(e){
      last=e;
      const msg=String(e&&e.message||'');
      if(!/model|404|not found|does not exist|decommission|deprecat/i.test(msg)) break;
    }
  }
  throw new Error(p.name+': '+(last&&last.message||'فشل'));
}

/* ---------- prompts ---------- */
const SYS_Q='أنت مساعد خبير. جاوب على السؤال بالعربي، بدقة وبساطة، من غير أي مقدمة ولا خاتمة ولا كلام عن نفسك. لو السؤال بيطلب حاجة معينة (برومبت، كود، نص، رسالة، قائمة)، ادّي الحاجة نفسها جاهزة للاستخدام زي ما هي، وما تشرحش إزاي يعملها.';
const AGG_SYS='أنت محرر خبير. هيوصلك إجابات من موديلات مختلفة على نفس السؤال. اكتب إجابة واحدة نهائية أحسن منهم كلهم: لمّ كل النقط الصح، حل أي تناقض، كمّل الناقص، شيل التكرار، ورتّبها بشكل واضح. ما تذكرش أسماء الموديلات ولا إن فيه إجابات متعددة، وما تكتبش أي مقدمة عن نفسك. المخرج النهائي لازم يبقى هو الحاجة اللي الطلب طالبها جاهزة للاستخدام (برومبت أو كود أو نص)، من غير شرح ولا تعليق ولا نصايح. اكتب بالعربي إلا لو الحاجة المطلوبة نفسها بالإنجليزي (زي برومبت صورة).';
const AGG_USER=(q,pairs)=>'السؤال:\n'+q+'\n\nالإجابات:\n'+pairs.map(x=>'### '+x[0]+'\n'+x[1]).join('\n\n')+'\n\nاكتب الإجابة النهائية الموحّدة اللي أحسن من كل اللي فوق.';

/* ---------- demo ---------- */
const DEMO=[
 ['خلّي البداية صغيرة: اختار لغة واحدة (بايثون مثلًا) وثبّت عليها ٣ شهور. ذاكر ساعة كل يوم في نفس الوقت، وابدأ من أساسيات المتغيرات والشروط والحلقات والدوال. اتفرج على كورس واحد بس وطبّق كل درس بتمرين صغير بإيدك. أول أسبوعين هتحس إنك بطيء، ده طبيعي.',
  'أهم حاجة المشروع. من أول أسبوع اعمل حاجة صغيرة: آلة حاسبة، تو-دو ليست، أو سكربت يرتّب ملفاتك. كل أسبوع ضيف ميزة. المشاريع بتخليك تفتكر اللي اتعلمته، والكورسات لوحدها بتتنسي. خلّي عندك ٣ مشاريع صغيرة في آخر ٣ شهور وارفعهم على جيت هب.',
  'خطة ١٢ أسبوع: شهر ١ أساسيات اللغة، شهر ٢ حاجات عملية (ملفات، مكتبات، API)، شهر ٣ مشروع كامل من أول لآخره. كل أسبوع راجع اللي فات يوم واحد بس. لو وقفت على حاجة أكتر من ساعة، اسأل أو دوّر على حل جاهز وكمّل، ما تقعدش تحاول لوحدك يوم كامل.',
  'اتعلم من خلال الحل: خد تمارين صغيرة كل يوم (LeetCode سهل أو Codewars)، واقرا كود ناس تانية على جيت هب. سجّل كل غلطة بتعملها في ملف واحد وارجع له كل أسبوع. الفيدباك السريع هو اللي بيخليك تتقدّم، مش عدد الساعات.']
];
const DEMO_MERGED=q=>['الخلاصة العملية للتعلم في ٣ شهور',
 '',
 '١. اختار لغة واحدة (بايثون مثلًا) وثبّت عليها. متغيّرش اللغة قبل ما تخلص الخطة.',
 '٢. خطة ١٢ أسبوع: شهر للأساسيات (متغيرات، شروط، حلقات، دوال)، شهر للحاجات العملية (ملفات، مكتبات، API)، وشهر لمشروع كامل.',
 '٣. ساعة كل يوم في نفس الوقت، وكورس واحد بس. طبّق كل درس بتمرين صغير بإيدك، والكورس من غير تطبيق مش هيفضل في دماغك.',
 '٤. من أول أسبوع ابدأ مشروع صغير (آلة حاسبة، تو-دو ليست، سكربت يرتّب ملفات) وضيف له ميزة كل أسبوع. خلّي عندك ٣ مشاريع مرفوعة على جيت هب في آخر ٣ شهور.',
 '٥. تمرين يومي قصير (LeetCode سهل أو Codewars) واقرا كود ناس تانية على جيت هب عشان تشوف الطريقة الصح.',
 '٦. سجّل كل غلطة بتعملها في ملف واحد وارجع له كل أسبوع، وراجع اللي فات يوم واحد في الأسبوع بس.',
 '٧. لو وقفت على حاجة أكتر من ساعة: اسأل أو خد حل جاهز وكمّل. الفيدباك السريع أهم من عدد الساعات.',
 '',
 'أسرع طريق: مشروع حقيقي + تمرين يومي + مراجعة أسبوعية، مش كورسات أكتر.'].join('\n');
async function demoAnswer(p,idx){ await sleep(600+idx*300+Math.random()*500); return DEMO[idx%DEMO.length]; }

/* ---------- singles ---------- */
function addSingle(p,text,bad){
  const d=document.createElement('div');
  d.className='single'+(bad?' bad':'');
  const who=document.createElement('div'); who.className='who'; who.style.color=p.color; who.textContent=p.name+(p.sub&&p.sub!==p.name?' · '+p.sub:'')+(bad?' · فشل':'');
  const body=document.createElement('div'); body.className='body'; body.textContent=text;
  d.append(who,body);
  $('#singles').appendChild(d);
}

/* ---------- run ---------- */
async function run(){
  if(busy) return;
  const q=$('#q').value.trim();
  if(!q){ toast('اكتب السؤال الأول'); $('#q').focus(); return; }
  const demo=$('#demo').checked;
  const actives=demo?PROVIDERS.filter(p=>['gemini','groq','anthropic','openai'].indexOf(p.id)>=0):PROVIDERS.filter(p=>enabled[p.id]&&keys[p.id]);
  if(!actives.length){ toast('حط مفتاح واحد على الأقل، أو شغّل وضع التجربة'); return; }
  let aggId=$('#agg').value;
  if(!demo&&!(enabled[aggId]&&keys[aggId])) aggId=RANK.find(id=>enabled[id]&&keys[id])||actives[0].id;
  busy=true; $('#go').disabled=true; $('#go').textContent='بيسأل…';
  $('#chips').innerHTML=''; $('#singles').innerHTML='';
  $('#hero').style.display='block'; $('#singlecard').style.display='block'; $('#details').open=false;
  const ansEl=$('#answer'); ansEl.className='answer pend'; ansEl.textContent='الموديلات بتجاوب…';
  $('#herometa').textContent=''; lastMerged=''; lastQ=q; lastSingles=[];
  const chip={};
  actives.forEach(p=>{ const c=document.createElement('span'); c.className='chip'; c.textContent=p.name+' · بيستنى'; $('#chips').appendChild(c); chip[p.id]=c; });
  const answers=[], errs=[];
  try{
    await Promise.all(actives.map(async (p,i)=>{
      chip[p.id].className='chip work'; chip[p.id].textContent=p.name+' · بيفكر…';
      try{
        const t=demo?await demoAnswer(p,i):await ask(p,SYS_Q,q,900);
        answers.push([p.id,t]); lastSingles.push([p.id,t,false]);
        chip[p.id].className='chip ok'; chip[p.id].textContent=p.name+' · رد ✓';
        addSingle(p,t,false);
      }catch(e){
        const m=String(e&&e.message||e);
        errs.push([p.id,m]); lastSingles.push([p.id,m,true]);
        chip[p.id].className='chip bad'; chip[p.id].textContent=p.name+' · فشل';
        addSingle(p,m,true);
      }
    }));
    if(!answers.length){
      ansEl.textContent='مفيش موديل رد. الأسباب مكتوبة تحت لكل موديل.';
      $('#herometa').textContent='٠ إجابة · '+AR(errs.length)+' فشل';
      return;
    }
    const aggP=byId(aggId);
    ansEl.textContent='بيكتب الإجابة النهائية من '+AR(answers.length)+' إجابة…';
    let merged='';
    try{
      merged=demo?await demoMerge(q,answers.length):await ask(aggP,AGG_SYS,AGG_USER(q,answers.map(a=>[byId(a[0]).name,a[1]])),1400);
    }catch(e){
      const m=String(e&&e.message||e);
      ansEl.className='answer';
      ansEl.textContent='التجميع فشل ('+aggP.name+'): '+m+'\n\nده أحسن رد وصل من غير دمج:\n\n'+answers[0][1];
      $('#herometa').textContent=AR(answers.length)+' إجابة · التجميع فشل';
      return;
    }
    lastMerged=merged;
    ansEl.className='answer'; ansEl.textContent=merged;
    $('#herometa').textContent='مدمجة من '+AR(answers.length)+' إجابة ('+answers.map(a=>byId(a[0]).name).join(' · ')+') · كتبها '+aggP.name+(errs.length?' · '+AR(errs.length)+' موديل فشل':'');
    $('#hero').scrollIntoView({behavior:'smooth',block:'start'});
  } finally {
    busy=false; $('#go').disabled=false; $('#go').textContent='اسأل الكل';
  }
}
async function demoMerge(q,n){ await sleep(1100); return DEMO_MERGED(q); }

/* ---------- misc ---------- */
function toast(msg){ const d=document.createElement('div'); d.className='toast'; d.textContent=msg; document.body.appendChild(d); setTimeout(()=>d.remove(),2800); }
function download(name,text,mime){ const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([text],{type:mime||'text/plain;charset=utf-8'})); a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),30000); }
function stamp(){ const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function singlesText(){
  return lastSingles.map(x=>'### '+byId(x[0]).name+(x[2]?' (فشل)':'')+'\n'+x[1]).join('\n\n');
}

/* ---------- wire ---------- */
buildProvs(); buildAgg();
$('#go').onclick=run;
$('#cp').onclick=async()=>{
  const t=lastMerged||$('#answer').textContent;
  try{ await navigator.clipboard.writeText(t); toast('اتنسخ'); }
  catch(e){ const ta=document.createElement('textarea'); ta.value=t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('اتنسخ'); }
};
$('#dlmd').onclick=()=>download('merged-'+stamp()+'.md','# السؤال\n'+lastQ+'\n\n# الإجابة النهائية\n'+(lastMerged||'')+'\n\n# إجابات الموديلات\n'+singlesText()+'\n','text/markdown;charset=utf-8');
$('#dltxt').onclick=()=>download('merged-'+stamp()+'.txt','السؤال: '+lastQ+'\n\nالإجابة النهائية:\n'+(lastMerged||'')+'\n\n---- إجابات الموديلات ----\n'+singlesText()+'\n','text/plain;charset=utf-8');
$('#again').onclick=()=>{ $('#hero').style.display='none'; $('#singlecard').style.display='none'; $('#q').scrollIntoView({block:'center'}); $('#q').focus(); };
if(location.search.indexOf('demo')>=0){ $('#demo').checked=true; }
window.__moa={start:run,providers:PROVIDERS,get merged(){return lastMerged;},get singles(){return lastSingles;}};
})();

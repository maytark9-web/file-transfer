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
 {id:'anthropic',name:'Claude',sub:'Anthropic',color:'#D97757',model:'claude-3-5-haiku-latest',fallbacks:['claude-3-7-sonnet-latest']},
 {id:'openai',name:'ChatGPT',sub:'OpenAI',color:'#10A37F',model:'gpt-4o-mini',fallbacks:['gpt-4.1-mini']},
 {id:'xai',name:'Grok',sub:'xAI',color:'#1f2937',model:'grok-4',fallbacks:['grok-3','grok-3-mini','grok-2-1212']}
];
const RANK=['anthropic','openai','gemini','xai','openrouter','groq'];
const byId=id=>PROVIDERS.find(p=>p.id===id)||{id:id,name:id,color:'#888'};

let keys=LS.get('r2_keys',{});
let enabled=LS.get('r2_on',{gemini:true,groq:true,openrouter:true,anthropic:false,openai:false,xai:false});
let busy=false,lastText='',lastTopic='',lastImage='';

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
  return p.id==='groq'?'https://api.groq.com/openai/v1/chat/completions'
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
  const key=keys[p.id];
  const models=[LS.get('ai_model_'+p.id,p.model)].concat(p.fallbacks||[]).filter(Boolean);
  let last=null;
  for(const m of models){
    try{
      return onText?await callStream(p,key,m,system,user,maxTokens,temp,onText):await callOnce(p,key,m,system,user,maxTokens,temp);
    }catch(e){
      last=e;
      const msg=String(e&&e.message||'');
      if(!/model|404|not found|does not exist|decommission|deprecat/i.test(msg)) break;
    }
  }
  throw new Error(p.name+': '+(last&&last.message||'فشل'));
}

/* ---------- room ---------- */
function persona(p){
  return 'إنت '+p.name+' ('+p.sub+'). إنت في غرفة واحدة مع موديلات تانية، كلكم بتحلوا نفس طلب المستخدم ومحدش فيكم رئيس للتاني.';
}
function roomSys(topic,p){
  return persona(p)+'\nالطلب: "'+topic+'"\n'+
  'اتكلم بالعربي، قصير ومباشر (٥ سطور كتير). علّق على كلام اللي قبلك بالاسم، صحّح الغلط، ضيف اللي ناقص، وقرّبوا الحل. متكررش الكلام. متكتبش المخرج النهائي الكامل في الجولات، سيبها للآخر.';
}
function roomUser(topic,r,R,msgs){
  if(!msgs.length) return 'الجولة ١ من '+R+': إنت أول واحد بيتكلم. قول رأيك في الطلب، وإيه أهم حاجة لازم المخرج يكون فيها عشان يبقى مفيد فعلاً.';
  return 'اللي اتقال في الغرفة لحد دلوقتي:\n'+msgs.map(m=>'— '+m.name+' (جولة '+m.round+'):\n'+m.text).join('\n\n')+
  '\n\nالجولة '+r+' من '+R+': رد عليهم بالاسم، صحّح الغلط، ضيف اللي ناقص، وقول إيه اللي لسه محتاج يتحدد قبل المخرج النهائي.';
}
function finalSys(topic){
  return 'إنت اللي بيكتب المخرج النهائي لغرفة فيها أكتر من موديل. الطلب: "'+topic+'".\n'+
  'المخرج لازم يبقى الحاجة نفسها جاهزة للاستخدام على طول:\n'+
  '— لو الطلب برمجة أو لعبة: ملف HTML واحد كامل وشغال (HTML+CSS+JS جوه نفس الملف)، من غير مكتبات ولا روابط ولا صور بره، أزرار شغالة فعلاً، بالعربي ومن اليمين للشمال.\n'+
  '— لو الطلب مونتاج فيديو: خطة مونتاج مفصلة خطوة بخطوة (ترتيب المشاهد، القص، الموسيقى، النصوص على الشاشة، التصدير).\n'+
  '— لو الطلب صورة: برومبت صورة واحد كامل بالإنجليزي جاهز للنسخ.\n'+
  '— غير كده: النص المطلوب نفسه جاهز للنسخ.\n'+
  'ممنوع أي مقدمة أو كلام عن نفسك أو نصايح عن إزاي يعمل الطلب. المخرج نفسه بس.';
}
function isImageAsk(t){ return /(صورة|صوره|image)/i.test(t||''); }
function isCodeOut(t){ return /<!doctype html|<html|<\/script>/i.test(t||''); }
function activesFor(demo){ return demo?PROVIDERS.slice(0,4):PROVIDERS.filter(p=>enabled[p.id]&&keys[p.id]); }

function roundHeader(txt){
  const d=document.createElement('div'); d.className='round';
  const s=document.createElement('span'); s.textContent=txt; d.appendChild(s);
  $('#room').appendChild(d);
  d.scrollIntoView({block:'nearest'});
}
function bubbleFor(p,placeholder){
  const row=document.createElement('div'); row.className='msg';
  const av=document.createElement('div'); av.className='av'; av.style.background=p.color; av.textContent=p.name.slice(0,2);
  const bub=document.createElement('div'); bub.className='bub pend';
  const who=document.createElement('div'); who.className='who2'; who.style.color=p.color; who.textContent=p.name;
  const body=document.createElement('div'); body.className='body'; body.textContent=placeholder;
  bub.append(who,body); row.append(av,bub); $('#room').appendChild(row);
  row.scrollIntoView({block:'nearest'});
  let buf='';
  return {
    push(c){ buf+=String(c==null?'':c); body.textContent=buf; bub.classList.remove('pend'); row.scrollIntoView({block:'nearest'}); },
    done(t){ if(t!=null) buf=String(t); body.textContent=buf; bub.classList.remove('pend'); },
    err(m){ bub.classList.remove('pend'); bub.classList.add('err'); body.textContent=m; }
  };
}
function showFinal(text,topic){
  lastText=String(text||'').trim(); lastTopic=topic;
  const o=$('#out'); o.textContent=lastText;
  o.className='answer'+(isCodeOut(lastText)?' code':'');
  $('#ftag').textContent='جاهز للنسخ · '+topic;
  $('#dlhtml').style.display=isCodeOut(lastText)?'inline-block':'none';
  $('#final').style.display='block';
  $('#final').scrollIntoView({behavior:'smooth',block:'start'});
}

async function runRoom(){
  const topic=$('#q').value.trim();
  if(!topic){ toast('اكتب الطلب الأول'); $('#q').focus(); return; }
  const demo=$('#demo').checked;
  const R=parseInt($('#rounds').value,10)||3;
  const actives=activesFor(demo);
  if(actives.length<2){ toast('شغّل موديلين على الأقل بمفاتيحهم، أو شغّل وضع التجربة'); return; }
  $('#roomcard').style.display='block'; $('#room').innerHTML=''; $('#final').style.display='none';
  $('#imgwrap').style.display='none'; $('#imgwrap').innerHTML=''; lastImage='';
  lastText=''; lastTopic=topic;
  $('#roomcard').scrollIntoView({behavior:'smooth',block:'start'});
  const msgs=[];
  for(let r=1;r<=R;r++){
    roundHeader('الجولة '+AR(r)+' من '+AR(R)+(r===1?' · كل واحد يقول رأيه':' · بيردوا على بعض'));
    $('#status').textContent='الجولة '+AR(r)+' · '+AR(actives.length)+' موديلات بتتكلم…';
    const snap=msgs.slice();
    await Promise.all(actives.map(async (p,i)=>{
      const b=bubbleFor(p,'بيفكر…');
      let txt='';
      try{
        txt = demo ? await demoLine(p,r,i,c=>b.push(c))
                   : await ask(p, roomSys(topic,p), roomUser(topic,r,R,snap), 420, 0.85, c=>b.push(c));
      }catch(e){ b.err(String(e&&e.message||e).slice(0,200)); return; }
      txt=String(txt||'').trim();
      b.done(txt);
      if(txt) msgs.push({pid:p.id,name:p.name,round:r,text:txt});
    }));
  }
  if(!msgs.length){ $('#status').textContent='محدش رد، جرّب تاني'; return; }
  roundHeader('المخرج النهائي');
  $('#status').textContent='بيجمعوا الكلام في مخرج واحد…';
  const writer=actives.slice().sort((a,b)=>RANK.indexOf(a.id)-RANK.indexOf(b.id))[0];
  const b=bubbleFor(writer,'بيكتب المخرج…');
  let out='';
  try{
    out = demo ? await demoFinal(topic,c=>b.push(c))
               : await ask(writer, finalSys(topic), 'كلام الغرفة:\n'+msgs.map(m=>'— '+m.name+':\n'+m.text).join('\n\n')+'\n\nاكتب المخرج النهائي بس.', 1600, 0.5, c=>b.push(c));
  }catch(e){ b.err(String(e&&e.message||e).slice(0,200)); }
  out=String(out||'').trim();
  b.done(out);
  if(!out){ $('#status').textContent='المخرج فاضي، جرّب تاني'; return; }
  showFinal(out,topic);
  if(isImageAsk(topic)){
    $('#status').textContent='بيولّد الصورة من المخرج…';
    try{
      let url=null;
      if(demo) url=demoImage(topic);
      else if(keys.gemini) url=(await genImage(out)).url;
      if(url){
        const im=document.createElement('img'); im.src=url; im.alt=topic;
        $('#imgwrap').innerHTML=''; $('#imgwrap').appendChild(im); $('#imgwrap').style.display='block';
        lastImage=url;
      }
    }catch(e){}
  }
  $('#status').textContent='خلص · المخرج جاهز';
}

async function genImage(prompt){
  const key=keys.gemini;
  const models=[LS.get('ai_model_img','gemini-2.5-flash-image'),'gemini-2.5-flash-image-preview','gemini-2.0-flash-preview-image-generation'];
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

/* ---------- demo ---------- */
const DEMO_LINES=[
 ['الطلب ده محتاج مخرج واحد بس، مش قايمة اقتراحات. لو سبتناه مفتوح المستخدم هيتوه.','اتفق مع Gemini، بس الأهم إن المخرج يبقى جاهز للاستخدام من غير أي خطوة زيادة على المستخدم.','خلينا نحدد شكل المخرج الأول: إيه اللي المستخدم هيعمله بيه بعد ما ياخده؟','كلنا بنقول نفس الكلام، خلونا نتفق على المخرج ونقفل الكلام.'],
 ['مع Groq في إن المخرج واحد، وأنا هضيف: أي حاجة فيها تفاعل لازم تتجرّب قبل ما تتسلّم.','كلام Claude عن التجربة صح، بس التجربة مش بديل عن إن الحاجة تكون بسيطة من الأول.','أنا مع التبسيط. خلينا نشيل أي حاجة مش ضرورية للمستخدم.','تمام، كده الاتفاق قرب: بسيط، شغال، وجاهز على طول.'],
 ['خلاص، المخرج بقى واضح عندي: نسخة واحدة كاملة جاهزة، من غير شرح ولا خطوات.','أيوه، ومفيش حاجة ناقصة من ناحيتي. سلّموا.','موافق. اكتبوا المخرج وخلصونا.','أنا كمان موافق، المخرج جاهز.']
];
async function demoLine(p,r,i,onText){
  const txt=(DEMO_LINES[Math.min(r-1,DEMO_LINES.length-1)]||DEMO_LINES[0])[i%4];
  for(let k=0;k<txt.length;k+=3){ onText&&onText(txt.slice(k,k+3)); await sleep(6); }
  await sleep(120);
  return txt;
}
const DEMO_GAME='<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font-family:system-ui;background:#12203a;color:#fff;text-align:center;padding:16px}button{font-size:20px;padding:14px 22px;margin:6px;border:0;border-radius:12px;background:#3ba55d;color:#fff}#score{font-size:26px;margin:10px}canvas{background:#0b1730;border-radius:10px;margin-top:10px}</style></head><body><h2>لعبة النقاط</h2><div id="score">النقاط: 0</div><button id="hit">اضغط هنا</button><button id="reset">من الأول</button><canvas id="c" width="320" height="180"></canvas><script>var s=0;var sc=document.getElementById("score");var c=document.getElementById("c");var ctx=c.getContext("2d");function draw(){ctx.clearRect(0,0,c.width,c.height);ctx.fillStyle="#3ba55d";ctx.beginPath();ctx.arc(60+((s*17)%200),90,26,0,Math.PI*2);ctx.fill();ctx.fillStyle="#fff";ctx.font="16px system-ui";ctx.fillText("النقاط: "+s,10,24);}document.getElementById("hit").onclick=function(){s++;sc.textContent="النقاط: "+s;draw();};document.getElementById("reset").onclick=function(){s=0;sc.textContent="النقاط: 0";draw();};draw();<\/script></body></html>';
const DEMO_VIDEO='خطة مونتاج: فيديو سفر ٣ دقايق\n\n١. الافتتاحية (٠:٠٠–٠:١٥): ٣ لقطات سريعة، كل لقطة ٢ ثانية، على إيقاع الموسيقى.\n٢. التعريف (٠:١٥–٠:٤٠): لقطة واسعة للمكان، نص على الشاشة باسم المكان.\n٣. التصعيد (٠:٤٠–١:٤٠): مقاطع متتابعة، قص كل ٣–٤ ثواني، انتقالات قطع جاف من غير مؤثرات.\n٤. الذروة (١:٤٠–٢:٢٠): أفضل ٥ لقطات، حركة كاميرا بطيئة، صوت المكان أعلى شوية.\n٥. الخاتمة (٢:٢٠–٢:٥٠): لقطة ثابتة لغروب، تلاشي للأسود، الموسيقى تنزل تدريجي.\n\nالموسيقى: تراك واحد إيقاعه ٩٠–١٠٠ BPM، بنزّل الصوت ٦ dB تحت الكلام.\nالنصوص: خط واحد بس، حجم كبير، تظهر ٢ ثانية وتختفي.\nالتصدير: 1080p · 30fps · H.264 · صوت AAC 192k.';
const DEMO_IMAGE='Cinematic photograph, a lone traveler standing on an empty train platform at 7:00 AM, low warm golden sunlight raking from the side, thin morning fog, long shadows, shot on a 50mm lens at f/1.4 with shallow depth of field, subtle 35mm film grain, teal and orange grade, ultra-detailed texture, 21:9 framing, natural light, no text, no watermark.';
async function demoFinal(topic,onText){
  const t=String(topic||'');
  const out = isImageAsk(t)?DEMO_IMAGE : (/(مونتاج|فيديو|video|edit)/i.test(t)?DEMO_VIDEO:DEMO_GAME);
  for(let k=0;k<out.length;k+=140){ onText&&onText(out.slice(k,k+140)); await sleep(12); }
  await sleep(200);
  return out;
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
    inp.value=keys[p.id]||'';
    inp.oninput=()=>{ keys[p.id]=inp.value.trim(); LS.set('r2_keys',keys); paintWho(); };
    d.append(row,inp); box.appendChild(d);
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
$('#cp').onclick=async()=>{
  const t=lastText||$('#out').textContent;
  try{ await navigator.clipboard.writeText(t); toast('اتنسخ'); }
  catch(e){ const ta=document.createElement('textarea'); ta.value=t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('اتنسخ'); }
};
$('#dlmd').onclick=()=>download('room2-'+stamp()+'.md','# '+lastTopic+'\n\n'+lastText+'\n','text/markdown;charset=utf-8');
$('#dltxt').onclick=()=>download('room2-'+stamp()+'.txt',lastTopic+'\n\n'+lastText+'\n','text/plain;charset=utf-8');
$('#dlhtml').onclick=()=>download('room2-'+stamp()+'.html',lastText,'text/html;charset=utf-8');
if(location.search.indexOf('demo')>=0){ $('#demo').checked=true; }
window.__room={start:()=>$('#go').click(),get text(){return lastText;},get status(){return $('#status').textContent;},get bubbles(){return [].slice.call(document.querySelectorAll('#room .bub')).map(b=>b.innerText.slice(0,200));},keys:()=>keys,enabled:()=>enabled,rounds:()=>document.querySelectorAll('#room .round').length};
})();

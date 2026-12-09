'use strict';
(function(){
/* ================= utils ================= */
const $ = s => document.querySelector(s);
const qs = new URLSearchParams(location.search);
const TE = new TextEncoder(), TD = new TextDecoder();
const app = document.getElementById('app');
const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const fmtSize = n => n<1024 ? n+' B' : n<1048576 ? (n/1024).toFixed(0)+' KB' : n<1073741824 ? (n/1048576).toFixed(1)+' MB' : (n/1073741824).toFixed(2)+' GB';
const fmtTime = ts => { try { return new Date(ts).toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'}); } catch(e){ return ''; } };
const IDCH='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randId = n => { const b=crypto.getRandomValues(new Uint8Array(n)); let s=''; for(const x of b) s+=IDCH[x%IDCH.length]; return s; };

/* ================= storage ================= */
const TEMP = !!qs.get('id');
const S = { get(k){ try{ return (TEMP?sessionStorage:localStorage).getItem(k); }catch(e){ return null; } },
            set(k,v){ try{ (TEMP?sessionStorage:localStorage).setItem(k,v); }catch(e){} } };
const jget = (k,d) => { try{ const v=S.get(k); return v?JSON.parse(v):d; }catch(e){ return d; } };
const jset = (k,v) => { try{ S.set(k,JSON.stringify(v)); }catch(e){} };

let ME = jget('c_me',null);
if (TEMP) { ME = { id:String(qs.get('id')).toUpperCase(), name: qs.get('name')||String(qs.get('id')) }; jset('c_me',ME); }
else if (!ME || !ME.id) { ME = { id: randId(3)+'-'+randId(3), name:'' }; jset('c_me',ME); }
let DEV = localStorage.getItem('c_dev'); if(!DEV){ DEV=randId(6); try{localStorage.setItem('c_dev',DEV);}catch(e){} }
let TABID = null; try{ TABID = sessionStorage.getItem('c_tab'); if(!TABID){ TABID=randId(4); sessionStorage.setItem('c_tab',TABID); } }catch(e){ TABID=randId(4); }
let CHATS = jget('c_chats',[]);
const saveChats = () => jset('c_chats',CHATS);

/* ================= sha256 (incremental) ================= */
function Sha256() {
  const K = new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
  const h = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  const w = new Uint32Array(64), buf = new Uint8Array(64); let bl = 0, total = 0;
  function block(b,o){
    for(let i=0;i<16;i++) w[i]=(b[o+i*4]<<24)|(b[o+i*4+1]<<16)|(b[o+i*4+2]<<8)|b[o+i*4+3];
    for(let i=16;i<64;i++){ const a=w[i-15],c=w[i-2];
      const s0=((a>>>7)|(a<<25))^((a>>>18)|(a<<14))^(a>>>3), s1=((c>>>17)|(c<<15))^((c>>>19)|(c<<13))^(c>>>10);
      w[i]=(w[i-16]+s0+w[i-7]+s1)|0; }
    let a=h[0],b2=h[1],c=h[2],d=h[3],e=h[4],f=h[5],g=h[6],hh=h[7];
    for(let i=0;i<64;i++){
      const S1=((e>>>6)|(e<<26))^((e>>>11)|(e<<21))^((e>>>25)|(e<<7)), ch=(e&f)^(~e&g);
      const t1=(hh+S1+ch+K[i]+w[i])|0;
      const S0=((a>>>2)|(a<<30))^((a>>>13)|(a<<19))^((a>>>22)|(a<<10)), mj=(a&b2)^(a&c)^(b2&c);
      const t2=(S0+mj)|0;
      hh=g;g=f;f=e;e=(d+t1)|0;d=c;c=b2;b2=a;a=(t1+t2)|0;
    }
    h[0]+=a;h[1]+=b2;h[2]+=c;h[3]+=d;h[4]+=e;h[5]+=f;h[6]+=g;h[7]+=hh;
  }
  return {
    update(u8){ total+=u8.length; let i=0;
      if(bl){ while(i<u8.length&&bl<64) buf[bl++]=u8[i++]; if(bl===64){ block(buf,0); bl=0; } }
      for(;i+64<=u8.length;i+=64) block(u8,i);
      while(i<u8.length) buf[bl++]=u8[i++]; },
    hex(){ const bits=total*8, pad=new Uint8Array(((bl<56)?56-bl:120-bl)+8); pad[0]=0x80;
      const dv=new DataView(pad.buffer); dv.setUint32(pad.length-8,Math.floor(bits/4294967296)); dv.setUint32(pad.length-4,bits>>>0);
      const t=total; this.update(pad); total=t;
      return [...h].map(x=>(x>>>0).toString(16).padStart(8,'0')).join(''); }
  };
}
async function hashBlob(blob,onProgress){
  const s=Sha256(), r=blob.stream().getReader(); let n=0;
  for(;;){ const {done,value}=await r.read(); if(done) break; s.update(value); n+=value.length; if(onProgress) onProgress(n); }
  return s.hex();
}
async function hexDigest(str){ const b=await crypto.subtle.digest('SHA-256',TE.encode(str)); return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join(''); }

/* ================= crypto for chat ================= */
async function roomFor(peerId){
  const pair=[ME.id,String(peerId).toUpperCase()].sort().join('|');
  const room=(await hexDigest('ict-room-v1|'+pair)).slice(0,32);
  const raw=await crypto.subtle.digest('SHA-256',TE.encode('ict-key-v1|'+pair));
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
  return {room,key};
}
function b64(u8){ let s=''; for(let i=0;i<u8.length;i+=4096) s+=String.fromCharCode.apply(null,u8.subarray(i,i+4096)); return btoa(s); }
function u8b64(s){ const bin=atob(s); const u=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i); return u; }
async function seal(key,obj){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,TE.encode(JSON.stringify(obj)));
  const out=new Uint8Array(iv.length+ct.byteLength); out.set(iv); out.set(new Uint8Array(ct),iv.length);
  return b64(out);
}
async function open_(key,str){
  const raw=u8b64(str);
  const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.subarray(0,12)},key,raw.subarray(12));
  return JSON.parse(TD.decode(pt));
}

/* ================= MQTT 3.1.1 over WebSocket ================= */
function vint(n){ const o=[]; do{ let d=n%128; n=Math.floor(n/128); if(n>0) d|=128; o.push(d); }while(n>0); return o; }
function mstr(s){ const b=TE.encode(s); return [b.length>>8,b.length&255].concat(Array.from(b)); }
function pktConnect(cid,ka){ const body=mstr('MQTT').concat([4,0x00,ka>>8,ka&255],mstr(cid)); return new Uint8Array([0x10].concat(vint(body.length),body)); }
function pktSub(topic,qos,pid){ const body=[pid>>8,pid&255].concat(mstr(topic),[qos]); return new Uint8Array([0x82].concat(vint(body.length),body)); }
function pktPub(topic,payload,pid){ const body=mstr(topic).concat([pid>>8,pid&255],Array.from(payload)); return new Uint8Array([0x32].concat(vint(body.length),body)); }
const PKT_PING=new Uint8Array([0xC0,0x00]);

function Mqtt(o){
  this.o=o; this.buf=new Uint8Array(0); this.pid=0; this.on=false; this.fails=0; this.idx=0; this.q=[]; this.dead=false;
}
Mqtt.prototype.nextPid=function(){ this.pid=(this.pid%65535)+1; return this.pid; };
Mqtt.prototype.start=function(){ this.open(); };
Mqtt.prototype.open=function(){
  if(this.dead) return;
  if(this.ws){ try{ this.ws.onopen=null; this.ws.onmessage=null; this.ws.onclose=null; this.ws.onerror=null; this.ws.close(); }catch(e){} this.ws=null; }
  const url=this.o.urls[this.idx%this.o.urls.length];
  this.o.onStatus('connecting',url);
  let ws;
  try{ ws=new WebSocket(url,'mqtt'); }catch(e){ this.schedule(); return; }
  ws.binaryType='arraybuffer'; this.ws=ws;
  const guard=setTimeout(()=>{ try{ ws.close(); }catch(e){} },8000);
  ws.onopen=()=>{ clearTimeout(guard); this.send(pktConnect(this.o.clientId,60)); };
  ws.onmessage=ev=>{ try{ this.feed(new Uint8Array(ev.data)); }catch(e){} };
  ws.onerror=()=>{};
  ws.onclose=()=>{ clearTimeout(guard); const was=this.on; this.on=false; this.stopPing(); if(was) this.o.onStatus('offline'); this.schedule(); };
};
Mqtt.prototype.schedule=function(){
  if(this.dead) return;
  this.fails++;
  if(this.fails%3===0) this.idx++;
  const d=Math.min(25000,Math.round(1500*Math.pow(1.5,Math.min(this.fails,6))));
  clearTimeout(this.rt); this.rt=setTimeout(()=>this.open(),d);
};
Mqtt.prototype.send=function(u8){ try{ if(this.ws&&this.ws.readyState===1){ this.ws.send(u8); return true; } }catch(e){} return false; };
Mqtt.prototype.stopPing=function(){ if(this.timer){ clearInterval(this.timer); this.timer=null; } };
Mqtt.prototype.startPing=function(){ this.stopPing(); this.timer=setInterval(()=>this.send(PKT_PING),45000); };
Mqtt.prototype.feed=function(chunk){
  const b=new Uint8Array(this.buf.length+chunk.length); b.set(this.buf); b.set(chunk,this.buf.length); this.buf=b;
  for(;;){
    if(this.buf.length<2) return;
    let mul=1,len=0,i=1,d;
    for(;;){ if(i>=this.buf.length) return; d=this.buf[i++]; len+=(d&127)*mul; mul*=128; if(!(d&128)) break; if(mul>4194304) return; }
    const total=i+len; if(this.buf.length<total) return;
    const p=this.buf.subarray(0,total); this.buf=this.buf.slice(total);
    this.dispatch(p[0]>>4,p[0]&15,p.subarray(i));
  }
};
Mqtt.prototype.dispatch=function(t,flags,body){
  if(t===2){
    const rc=body[1];
    if(rc===0){ this.on=true; this.fails=0; this.startPing(); this.send(pktSub(this.o.topic,1,this.nextPid())); this.o.onStatus('online',this.o.urls[this.idx%this.o.urls.length]); this.flush(); }
    else { this.o.onStatus('error','رفض الاتصال ('+rc+')'); try{ this.ws.close(); }catch(e){} }
    return;
  }
  if(t===3){
    const qos=(flags>>1)&3, tl=(body[0]<<8)|body[1];
    let p=2+tl, pid=0;
    if(qos>0){ pid=(body[p]<<8)|body[p+1]; p+=2; }
    if(qos===1) this.send(new Uint8Array([0x40,0x02,pid>>8,pid&255]));
    const payload=body.subarray(p);
    try{ this.o.onPayload(payload); }catch(e){}
  }
};
Mqtt.prototype.pub=function(u8){
  if(this.on && this.send(pktPub(this.o.topic,u8,this.nextPid()))) return true;
  this.q.push(u8); if(this.q.length>50) this.q.shift(); return false;
};
Mqtt.prototype.flush=function(){ const q=this.q; this.q=[]; for(const u of q) this.send(pktPub(this.o.topic,u,this.nextPid())); };
Mqtt.prototype.stop=function(){ this.dead=true; clearTimeout(this.rt); this.stopPing(); try{ if(this.ws) this.ws.close(); }catch(e){} this.on=false; };

const BROKERS=['wss://broker.emqx.io:8084/mqtt','wss://broker.hivemq.com:8884/mqtt'];

/* ================= github chunk transport (same as file-transfer page) ================= */
const PART=8*1024*1024;  /* 8 MB parts: small enough for a phone tab to hold in memory */
const DEFAULT_REPO='maytark9-web/file-transfer';
const TOK=()=>{ try{ return localStorage.getItem('ft_token')||''; }catch(e){ return ''; } };
const REPO=()=>{ try{ return localStorage.getItem('ft_repo')||DEFAULT_REPO; }catch(e){ return DEFAULT_REPO; } };
const GH_H=()=>{ const o={Accept:'application/vnd.github+json'}; if(TOK()) o.Authorization='Bearer '+TOK(); return o; };
const safe=n=>n.replace(/[^\w.\-]+/g,'_').replace(/^\.+/,'')||'file';
const b64blob=blob=>new Promise((res,rej)=>{ const fr=new FileReader(); fr.onload=()=>res(fr.result.slice(fr.result.indexOf(',')+1)); fr.onerror=rej; fr.readAsDataURL(blob); });
async function gh(method,path,body){
  for(let t=1;;t++){
    try{
      const r=await fetch('https://api.github.com'+path,{method,headers:GH_H(),body:body?JSON.stringify(body):undefined});
      if(r.ok) return r.status===204?null:r.json();
      const txt=(await r.text()).slice(0,160);
      if(t>=4||(r.status<500&&r.status!==403&&r.status!==429)) throw new Error(method+' '+path.split('?')[0]+' '+r.status+' '+txt);
    }catch(e){ if(t>=4||/^(GET|POST|PUT|PATCH|DELETE) /.test(e.message)) throw e; }
    await sleep(3000*t);
  }
}
function postBlob(repo,blob,onFrac){
  /* XHR with a Blob body: the old code did JSON.stringify on a 53 MB base64 string,
     which froze the tab (three copies in memory, three workers). This sends the body
     as a Blob, reports real upload progress, and aborts a request that stops moving. */
  return b64blob(blob).then(b64=>new Promise((res,rej)=>{
    const body=new Blob(['{"encoding":"base64","content":"',b64,'"}'],{type:'application/json'});
    const x=new XMLHttpRequest(); x.open('POST','https://api.github.com/repos/'+repo+'/git/blobs');
    x.setRequestHeader('Authorization','Bearer '+TOK()); x.setRequestHeader('Accept','application/vnd.github+json');
    let last=Date.now(), finished=false;
    const timer=setInterval(()=>{ if(Date.now()-last>45000){ clearInterval(timer); finished=true; try{ x.abort(); }catch(e){} rej(new Error('الرفع واقف من غير تقدم')); } },2000);
    x.upload.onprogress=e=>{ last=Date.now(); if(onFrac) onFrac(e.loaded/Math.max(1,e.total)); };
    x.onload=()=>{ clearInterval(timer); if(finished) return;
      if(x.status<300){ try{ res(JSON.parse(x.responseText)); }catch(e){ rej(new Error('رد مش مفهوم من GitHub')); } }
      else rej(new Error('GitHub '+x.status+' '+String(x.responseText).slice(0,120))); };
    x.onerror=()=>{ clearInterval(timer); if(!finished) rej(new Error('انقطع الاتصال')); };
    x.onabort=()=>{ clearInterval(timer); if(!finished) rej(new Error('اتلغى')); };
    x.send(body);
  }));
}
async function uploadFile(f,onProg){
  const repo=REPO(), id=Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  const sha=await hashBlob(f,n=>onProg&&onProg(n*0.15,f.size,'حساب الهاش'));
  const parts=Math.max(1,Math.ceil(f.size/PART)), CONC=3, done=new Array(parts).fill(0), entries=new Array(parts);
  const rkey='ft_resume_'+[repo,f.name,f.size,f.lastModified,PART].join('|');
  let cache={}; try{ cache=JSON.parse(localStorage.getItem(rkey)||'{}'); }catch(e){}
  const saveCache=()=>{ try{ localStorage.setItem(rkey,JSON.stringify(cache)); }catch(e){} };
  const mb=n=>(n/1048576).toFixed(1)+' MB';
  const bump=()=>{ if(!onProg) return; const up=done.reduce((s,x)=>s+x,0); onProg(f.size*0.15+up*0.85,f.size,'رفع '+mb(up)+' من '+mb(f.size)); };
  let next=0, dead=null;
  const worker=async()=>{
    for(;;){
      if(dead) return;
      const i=next++; if(i>=parts) return;
      const blob=f.slice(i*PART,Math.min(f.size,(i+1)*PART));
      const path='parts/part'+String(i+1).padStart(5,'0');
      for(let t=1;;t++){
        try{
          if(cache[i]){
            const hr=await fetch('https://api.github.com/repos/'+repo+'/git/blobs/'+cache[i],{method:'HEAD',headers:GH_H()}).catch(()=>null);
            if(hr&&hr.ok){ done[i]=blob.size; entries[i]={path,mode:'100644',type:'blob',sha:cache[i]}; bump(); break; }
          }
          const r=await postBlob(repo,blob,fr=>{ done[i]=blob.size*fr; bump(); });
          cache[i]=r.sha; saveCache(); done[i]=blob.size; entries[i]={path,mode:'100644',type:'blob',sha:r.sha}; bump(); break;
        }catch(e){
          done[i]=0; bump();
          if(t>=4){ dead=new Error('الجزء '+(i+1)+' من '+parts+': '+e.message); throw dead; }
          await sleep(2500*t);
        }
      }
    }
  };
  await Promise.all(Array.from({length:Math.min(CONC,parts)},worker));
  const manifest={version:2,id,name:safe(f.name),original_name:f.name,size:f.size,sha256:sha,mime:f.type||'',parts,part_size_hint:PART};
  const mb_=await gh('POST','/repos/'+repo+'/git/blobs',{content:JSON.stringify(manifest),encoding:'utf-8'});
  entries.push({path:'manifest.json',mode:'100644',type:'blob',sha:mb_.sha});
  const tree=await gh('POST','/repos/'+repo+'/git/trees',{tree:entries});
  const commit=await gh('POST','/repos/'+repo+'/git/commits',{message:'chat '+id,tree:tree.sha,parents:[]});
  await gh('POST','/repos/'+repo+'/git/refs',{ref:'refs/heads/f-'+id,sha:commit.sha});
  try{ localStorage.removeItem(rkey); }catch(e){}
  return {repo,id,name:f.name,size:f.size,mime:f.type||'',sha256:sha};
}
const rawUrl=(repo,id,path)=>'https://raw.githubusercontent.com/'+repo+'/f-'+id+'/'+path;
async function fetchFile(repo,id,onProg){
  const r0=await fetch(rawUrl(repo,id,'manifest.json')+'?t='+Date.now());
  if(!r0.ok) throw new Error('مش لاقي الملف ('+r0.status+')');
  const m=await r0.json();
  const sha=Sha256(), chunks=[]; let total=0;
  for(let i=1;i<=m.parts;i++){
    const r=await fetch(rawUrl(repo,id,'parts/part'+String(i).padStart(5,'0')));
    if(!r.ok) throw new Error('الجزء '+i+' فشل ('+r.status+')');
    const rd=r.body.getReader();
    for(;;){ const {done,value}=await rd.read(); if(done) break; sha.update(value); total+=value.length; chunks.push(value); onProg&&onProg(total,m.size); }
  }
  if(total!==m.size||sha.hex()!==m.sha256) throw new Error('الملف تلف: الهاش مش مطابق');
  return {manifest:m,blob:new Blob(chunks,{type:m.mime||''})};
}
async function saveBlob(blob,name){
  if(window.showSaveFilePicker){
    try{
      const h=await window.showSaveFilePicker({suggestedName:name});
      const w=await h.createWritable(); await w.write(blob); await w.close(); return;
    }catch(e){ if(e&&e.name==='AbortError') return; }
  }
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}

/* ================= state ================= */
let live=null;

function myName(){ return ME.name||ME.id; }
function upsertChat(peerId,name,patch){
  let c=CHATS.find(x=>x.id===peerId);
  if(!c){ c={id:peerId,name:name||peerId,last:'',ts:0,unread:0}; CHATS.push(c); }
  if(name) c.name=name;
  Object.assign(c,patch||{});
  CHATS.sort((a,b)=>(b.ts||0)-(a.ts||0));
  saveChats();
}

/* ================= screens ================= */
function screenSetup(){
  app.innerHTML=''
   +'<div class="hdr"><div class="title">شات</div><div class="spacer"></div></div>'
   +'<div class="pane"><div class="card">'
   +'<div class="lbl">اسمك</div><input id="nm" class="in" placeholder="اكتب اسمك" value="'+esc(ME.name)+'">'
   +'<div class="lbl" style="margin-top:16px">الـ ID بتاعك</div>'
   +'<div class="idbox"><span class="ltr" id="myid">'+esc(ME.id)+'</span><button class="btn ghost" id="cpy">نسخ</button></div>'
   +'<div class="hint">ده اللي تديه لأي حد عشان يتكلم معاك. مفيش رقم تليفون ولا تسجيل.</div>'
   +'<button class="btn" id="go">ابدأ</button></div></div>';
  $('#cpy').onclick=()=>{ copy(ME.id); };
  $('#go').onclick=()=>{
    const v=$('#nm').value.trim();
    if(!v){ $('#nm').focus(); return; }
    ME.name=v; jset('c_me',ME);
    if(qs.get('to')){ openChat(qs.get('to')); } else { screenHome(); }
  };
}
function copy(t){ try{ navigator.clipboard.writeText(t); toast('اتنسخ'); }catch(e){ toast(t); } }

function screenHome(){
  const rows=CHATS.map(c=>
    '<div class="ci" data-id="'+esc(c.id)+'">'
    +'<div class="av">'+esc((c.name||'?').slice(0,1).toUpperCase())+'</div>'
    +'<div class="grow"><div class="nm">'+esc(c.name)+'</div><div class="pv">'+esc(c.last||'')+'</div></div>'
    +(c.unread?'<span class="idmini" style="background:#25d366;color:#fff">'+c.unread+'</span>':'')
    +'</div>').join('');
  app.innerHTML=''
   +'<div class="hdr"><div><div class="title">شات</div><div class="sub ltr">'+esc(ME.id)+'</div></div><div class="spacer"></div>'
   +'<button class="icon" id="cp">⧉</button><button class="icon" id="inv">🔗</button><button class="icon" id="set">⚙</button></div>'
   +'<div class="pane">'
   +'<div class="list" id="list">'+(rows||'<div class="empty">مفيش محادثات لسه.<br>اضغط «محادثة جديدة» وحط ID الطرف التاني.</div>')+'</div>'
   +'<button class="btn" id="new">محادثة جديدة</button>'
   +'<div class="hint">الرسايل بتوصل بسرعة بين الطرفين وهم فاتحين الصفحة. الملفات بتتخزن في مستودعك على جيت هب.</div>'
   +'</div>';
  $('#cp').onclick=()=>copy(ME.id);
  $('#inv').onclick=()=>copy(location.origin+location.pathname+'?to='+ME.id);
  $('#set').onclick=screenSettings;
  $('#new').onclick=screenNew;
  document.querySelectorAll('.ci').forEach(n=>n.onclick=()=>openChat(n.getAttribute('data-id')));
}

function screenNew(){
  app.innerHTML=''
   +'<div class="hdr"><button class="icon" id="back">›</button><div class="title">محادثة جديدة</div></div>'
   +'<div class="pane"><div class="card">'
   +'<div class="lbl">ID الطرف التاني</div>'
   +'<input id="pid" class="in ltr" placeholder="ABC-123" autocomplete="off">'
   +'<div class="hint">ابعتله الـ ID بتاعك وهو يحطه هنا، أو ابعتله لينك الدعوة من الشاشة الرئيسية.</div>'
   +'<button class="btn" id="go">ابدأ</button></div></div>';
  $('#back').onclick=screenHome;
  $('#go').onclick=()=>{ const v=$('#pid').value.trim(); if(v) openChat(v); };
}

function screenSettings(){
  app.innerHTML=''
   +'<div class="hdr"><button class="icon" id="back">‹</button><div class="title">الإعدادات</div></div>'
   +'<div class="pane"><div class="card">'
   +'<div class="lbl">اسمك</div><input id="nm" class="in" value="'+esc(ME.name)+'">'
   +'<div class="lbl" style="margin-top:14px">الـ ID بتاعك</div>'
   +'<div class="idbox"><span class="ltr">'+esc(ME.id)+'</span><button class="btn ghost" id="cpy">نسخ</button></div>'
   +'<div class="lbl" style="margin-top:18px">توكن جيت هب (لإرسال الملفات بس)</div>'
   +'<input id="tk" class="in ltr" type="password" placeholder="ghp_..." value="'+esc(TOK())+'">'
   +'<div class="lbl" style="margin-top:14px">المستودع</div>'
   +'<input id="rp" class="in ltr" value="'+esc(REPO())+'">'
   +'<div class="hint">التوكن بيتحفظ في المتصفح بس. التحميل مش محتاج توكن.</div>'
   +'<button class="btn" id="save">حفظ</button></div></div>';
  $('#back').onclick=screenHome;
  $('#cpy').onclick=()=>copy(ME.id);
  $('#save').onclick=()=>{
    const v=$('#nm').value.trim(); if(v){ ME.name=v; jset('c_me',ME); }
    try{ localStorage.setItem('ft_token',$('#tk').value.trim()); localStorage.setItem('ft_repo',$('#rp').value.trim()||DEFAULT_REPO); }catch(e){}
    toast('اتحفظ'); screenHome();
  };
}

/* ================= chat ================= */
async function openChat(peerId,peerName){
  peerId=String(peerId||'').trim().toUpperCase();
  if(!peerId||peerId===ME.id){ toast('ID مش صالح'); return; }
  if(live&&live.peerId===peerId){ screenChat(); return; }
  if(live&&live.mqtts) live.mqtts.forEach(m=>m.stop());
  const {room,key}=await roomFor(peerId);
  const rec=CHATS.find(c=>c.id===peerId);
  live={peerId,name:peerName||(rec&&rec.name)||peerId,room,key,msgs:jget('c_msgs_'+room,[]),status:'connecting',broker:''};
  upsertChat(peerId,live.name,{unread:0});
  if(rec) rec.unread=0;
  saveChats();
  live.mqtts=BROKERS.map(u=>{
    const m=new Mqtt({
      urls:[u],
      clientId:('ic'+room.slice(0,8)+DEV).slice(0,22),
      topic:'ict/'+room,
      onStatus:(st,extra)=>{ m.__st=st; m.__err=extra; updateStatus(); },
      onPayload:p=>{ onWire(p); }
    });
    m.__st='connecting'; m.__broker=u.replace(/^wss:\/\//,'').split('/')[0];
    return m;
  });
  screenChat();
  live.mqtts.forEach(m=>m.start());
}

function updateStatus(){
  if(!live||!live.mqtts) return;
  const up=live.mqtts.find(m=>m.__st==='online');
  if(up){ live.status='online'; live.broker=up.__broker; }
  else if(live.mqtts.some(m=>m.__st==='connecting')){ live.status='connecting'; }
  else if(live.mqtts.some(m=>m.__st==='error')){ live.status='error'; }
  else { live.status='offline'; }
  paintConn();
}
function paintConn(){
  const n=$('#conn'); if(!n||!live) return;
  const map={online:['on','متصل'],connecting:['mid','بيتصل…'],offline:['off','انقطع، بيحاول تاني'],error:['off','مشكلة اتصال']};
  const [cls,txt]=map[live.status]||['mid','…'];
  n.innerHTML='<span class="conn"><span class="dot '+cls+'"></span>'+esc(txt)+(live.status==='online'&&live.broker?' · '+esc(live.broker):'')+'</span>';
  n.onclick=()=>{ if(live&&live.mqtts&&live.status!=='online'){ live.mqtts.forEach(m=>{ m.fails=0; m.idx=0; clearTimeout(m.rt); m.open(); }); } };
}

function screenChat(){
  app.innerHTML=''
   +'<div class="hdr"><button class="icon" id="back">›</button>'
   +'<div><div class="title">'+esc(live.name)+'</div><div class="sub" id="conn"></div></div>'
   +'<div class="spacer"></div><span class="idmini ltr">'+esc(live.peerId)+'</span></div>'
   +'<div class="msgs" id="msgs"></div>'
   +'<div class="up" id="up"><div class="inb"><span id="upt">…</span><div class="pbar"><i id="upb"></i></div></div></div>'
   +'<div class="bar"><button class="icon" id="att">📎</button>'
   +'<input id="txt" class="in" placeholder="اكتب رسالة" autocomplete="off">'
   +'<button class="send" id="send">➤</button></div>'
   +'<input type="file" id="file" style="display:none">';
  $('#back').onclick=()=>{ if(live&&live.mqtts) live.mqtts.forEach(m=>m.stop()); live=null; screenHome(); };
  paintConn();
  const box=$('#msgs');
  live.msgs.forEach(m=>box.appendChild(bubble(m)));
  box.scrollTop=box.scrollHeight;
  $('#send').onclick=sendText;
  $('#txt').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); sendText(); } });
  $('#att').onclick=()=>$('#file').click();
  $('#file').onchange=async e=>{
    const f=e.target.files[0]; e.target.value='';
    if(!f) return;
    if(!TOK()){ toast('محتاج توكن جيت هب من الإعدادات عشان ترفع ملف'); return; }
    showUp(0,f.size,'بحسب الهاش…');
    try{
      const info=await uploadFile(f,(done,total,label)=>showUp(done,total,label));
      hideUp();
      const msg={id:uid(),from:ME.id,name:myName(),ts:Date.now(),type:'file',file:info};
      addMsg(msg); await publish(msg);
    }catch(err){ upErr('الرفع فشل: '+err.message); toast('الرفع فشل: '+err.message); }
  };
}
function showUp(done,total,label){ const u=$('#up'); if(!u) return; u.style.display='block'; const t=$('#upt'); t.style.color=''; t.textContent=label+' — '+Math.round(done/total*100)+'%'; $('#upb').style.width=Math.round(done/total*100)+'%'; }
function upErr(m){ const u=$('#up'); if(!u) return; u.style.display='block'; const t=$('#upt'); t.style.color='#ff9b9b'; t.textContent=m; const b=$('#upb'); if(b) b.style.width='0%'; }
function hideUp(){ const u=$('#up'); if(u) u.style.display='none'; }

async function publish(msg){
  if(!live) return;
  try{ const s=await seal(live.key,msg); const b=TE.encode(s); live.mqtts.forEach(m=>m.pub(b)); }
  catch(e){ toast('مش قادر يبعت: '+e.message); }
}
function sendText(){
  const i=$('#txt'); const t=i.value.trim(); if(!t||!live) return;
  i.value='';
  const msg={id:uid(),from:ME.id,name:myName(),ts:Date.now(),type:'text',text:t};
  addMsg(msg); publish(msg);
}
async function onWire(payload){
  if(!live) return;
  let msg;
  try{ msg=await open_(live.key,TD.decode(payload)); }catch(e){ return; }
  if(!msg||!msg.id) return;
  if(live.msgs.some(m=>m.id===msg.id)) return;
  if(msg.name&&msg.from!==ME.id&&msg.name!==live.name){ live.name=msg.name; upsertChat(live.peerId,msg.name,{}); const t=document.querySelector('.hdr .title'); if(t) t.textContent=msg.name; }
  addMsg(msg);
}
function addMsg(m){
  if(!live) return;
  if(live.msgs.some(x=>x.id===m.id)) return;
  live.msgs.push(m); jset('c_msgs_'+live.room,live.msgs.slice(-400));
  const box=$('#msgs');
  if(box){ box.appendChild(bubble(m)); box.scrollTop=box.scrollHeight; }
  const preview = m.type==='file' ? '📎 '+(m.file&&m.file.name||'ملف') : (m.text||'');
  upsertChat(live.peerId,live.name,{last:preview,ts:m.ts,unread:m.from===ME.id?0:(CHATS.find(c=>c.id===live.peerId)||{}).unread||0});
}

function bubble(m){
  const out=m.from===ME.id;
  const d=document.createElement('div'); d.className='row '+(out?'rout':'rin');
  const b=document.createElement('div'); b.className='bubble';
  if(m.type==='file'&&m.file){ b.appendChild(fileCard(m.file)); }
  else { const t=document.createElement('div'); t.className='txt'; t.textContent=m.text||''; b.appendChild(t); }
  const meta=document.createElement('div'); meta.className='meta'; meta.textContent=fmtTime(m.ts)+(out?' ✓':''); b.appendChild(meta);
  d.appendChild(b); return d;
}
function fileCard(f){
  const wrap=document.createElement('div');
  const row=document.createElement('div'); row.className='fc';
  const ico=document.createElement('div'); ico.className='fi';
  const isImg=(f.mime||'').startsWith('image/'), isVid=(f.mime||'').startsWith('video/');
  ico.textContent=isImg?'🖼':isVid?'🎬':'📄';
  const info=document.createElement('div');
  const nm=document.createElement('div'); nm.className='fn'; nm.textContent=f.name||'ملف';
  const sz=document.createElement('div'); sz.className='fs'; sz.textContent=fmtSize(f.size||0);
  info.append(nm,sz); row.append(ico,info);
  const btn=document.createElement('button'); btn.className='fbtn'; btn.textContent='تحميل';
  const prev=document.createElement('div'); prev.className='prev';
  btn.onclick=async()=>{
    btn.disabled=true; const old=btn.textContent;
    try{
      const {blob}=await fetchFile(f.repo,f.id,(d,t)=>{ btn.textContent=Math.round(d/t*100)+'%'; });
      if(isImg){ const img=document.createElement('img'); img.src=URL.createObjectURL(blob); prev.textContent=''; prev.appendChild(img); btn.textContent='اتحمّل واتأكد ✓'; }
      else if(isVid){ const v=document.createElement('video'); v.controls=true; v.src=URL.createObjectURL(blob); prev.textContent=''; prev.appendChild(v); btn.textContent='اتحمّل واتأكد ✓'; }
      else { await saveBlob(blob,f.name||'file'); btn.textContent='اتحمّل واتأكد ✓'; }
    }catch(e){ btn.textContent=old; toast('التحميل فشل: '+e.message); }
    btn.disabled=false;
  };
  wrap.append(row,btn,prev);
  if(isImg&&f.size&&f.size<=8*1024*1024){ setTimeout(()=>btn.click(),80); }
  return wrap;
}

/* ================= toast ================= */
function toast(msg){
  const d=document.createElement('div');
  d.textContent=msg;
  d.style.cssText='position:fixed;bottom:78px;left:50%;transform:translateX(-50%);background:#333;color:#fff;padding:10px 16px;border-radius:20px;font-size:14px;z-index:99;max-width:86%;text-align:center';
  document.body.appendChild(d);
  setTimeout(()=>d.remove(),2600);
}

/* ================= boot ================= */
if(!ME.name){ screenSetup(); }
else if(qs.get('to')){ openChat(qs.get('to')); }
else { screenHome(); }
window.__chat={get live(){return live;},ME:()=>ME,CHATS:()=>CHATS,send:m=>publish(m),open:openChat,upload:uploadFile};
})();

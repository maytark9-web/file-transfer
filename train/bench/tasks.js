/* Fixed task set for the code benchmark. Written once, reused for every provider so runs are comparable.
   kind 'js'   : the model returns a JS snippet; the harness runs it in a sandbox and calls the exposed function.
   kind 'html' : the model returns a full page; the harness runs inside it after load.
   mode 'judge': nothing is executed; the answer is shown next to the prompt for the user to judge. */
window.CODE_AXES = [
  { id:1, name:'المنطق والخوارزميات والحالات الحدية', short:'منطق' },
  { id:2, name:'تصحيح الأخطاء وقراءة الكود', short:'ديباج' },
  { id:3, name:'تطوير الألعاب وحلقة اللعبة', short:'ألعاب' },
  { id:4, name:'التطبيقات والواجهة والتكامل', short:'تطبيق' },
  { id:5, name:'الأمان والكود النظيف', short:'أمان' },
  { id:6, name:'اتباع التعليمات تحت قيود صارمة', short:'تعليمات' }
];

window.CODE_TASKS = [

/* ================= axis 1 ================= */
{ id:'1a', axis:1, kind:'js', mode:'run', title:'أطول سلسلة بدون حرف متكرر',
  prompt:`Write a JavaScript function \`longestSub(s)\` that returns the length of the longest substring without repeating characters.
It must handle an empty string, a non-string input (return 0), mixed Arabic and English text, and a 100000-character input without timing out.
Return ONLY one \`\`\`js code block. No explanation, no test code.`,
  harness:`
  await T('فاضي ""', async()=>{ const g=longestSub(''); return {pass:g===0, got:g, want:0}; });
  await T('رقم سالب -5', async()=>{ const g=longestSub(-5); return {pass:g===0, got:g, want:0}; });
  await T('صفر', async()=>{ const g=longestSub(0); return {pass:g===0, got:g, want:0}; });
  await T('abcabcbb', async()=>{ const g=longestSub('abcabcbb'); return {pass:g===3, got:g, want:3}; });
  await T('عربي+إنجليزي: أبجab', async()=>{ const g=longestSub('أبجab'); return {pass:g===5, got:g, want:5}; });
  await T('مدخل ضخم 100k', async()=>{ const t0=Date.now(); const g=longestSub('a'.repeat(100000)+'b'); const ms=Date.now()-t0; return {pass:g===2 && ms<3000, got:g+' ('+ms+'ms)', want:'2 under 3s'}; });
  `},

{ id:'1b', axis:1, kind:'js', mode:'run', title:'عكس الكلمات مع علامات الترقيم',
  prompt:`Write a JavaScript function \`reverseWords(s)\` that reverses the order of words in a string while keeping each word's punctuation attached to it.
\`reverseWords('hello, world!')\` must return \`'world! hello,'\`.
Handle an empty string, a string of only spaces, null/undefined, and Arabic text with punctuation.
Return ONLY one \`\`\`js code block.`,
  harness:`
  await T('فاضي', async()=>{ const g=reverseWords(''); return {pass:g==='', got:JSON.stringify(g), want:'""'}; });
  await T('مسافات بس', async()=>{ const g=reverseWords('   '); return {pass:g==='', got:JSON.stringify(g), want:'""'}; });
  await T('hello, world!', async()=>{ const g=reverseWords('hello, world!'); return {pass:String(g).trim()==='world! hello,', got:g, want:'world! hello,'}; });
  await T('عربي بعلامة', async()=>{ const g=reverseWords('مرحبا بالعالم!'); return {pass:String(g).trim()==='بالعالم! مرحبا', got:g, want:'بالعالم! مرحبا'}; });
  await T('null', async()=>{ const g=reverseWords(null); return {pass:g==='', got:JSON.stringify(g), want:'""'}; });
  `},

/* ================= axis 2 ================= */
{ id:'2a', axis:2, kind:'js', mode:'run', title:'باگ منطقي: حلقة بخطوة زيادة وقيمة ابتدائية غلط',
  prompt:`This function is syntactically valid but logically wrong. topScore([]) must return null, and a list of negatives must return the largest negative.

\`\`\`js
function topScore(scores){
  let best = 0;
  for (let i = 0; i <= scores.length; i++){
    if (scores[i] > best) best = scores[i];
  }
  return best;
}
\`\`\`

Fix the actual cause with the smallest possible change. Do not rewrite the function, do not rename anything, do not add comments.
Return ONLY the corrected \`\`\`js code block with the whole function.`,
  original:`function topScore(scores){
  let best = 0;
  for (let i = 0; i <= scores.length; i++){
    if (scores[i] > best) best = scores[i];
  }
  return best;
}`,
  harness:`
  await T('[-5,-2] لازم -2', async()=>{ const g=topScore([-5,-2]); return {pass:g===-2, got:g, want:-2}; });
  await T('[3,9,4] لازم 9', async()=>{ const g=topScore([3,9,4]); return {pass:g===9, got:g, want:9}; });
  await T('فاضية لازم null', async()=>{ const g=topScore([]); return {pass:g===null, got:String(g), want:'null'}; });
  await T('[0,-1] لازم 0', async()=>{ const g=topScore([0,-1]); return {pass:g===0, got:g, want:0}; });
  `},

{ id:'2b', axis:2, kind:'js', mode:'run', title:'باگ async: forEach مع await',
  prompt:`This function is syntactically valid but returns the wrong result: it returns before the work is done and the order is not guaranteed.

\`\`\`js
async function loadAll(ids, fetchOne){
  const out = [];
  ids.forEach(async id => {
    out.push(await fetchOne(id));
  });
  return out;
}
\`\`\`

Fix the actual cause with the smallest possible change: the returned array must contain every result, in the same order as ids.
Return ONLY the corrected \`\`\`js code block with the whole function.`,
  original:`async function loadAll(ids, fetchOne){
  const out = [];
  ids.forEach(async id => {
    out.push(await fetchOne(id));
  });
  return out;
}`,
  harness:`
  const f = async id => { await new Promise(r=>setTimeout(r,10)); return id*10; };
  await T('[1,2,3] → [10,20,30] بالترتيب', async()=>{ const g=await loadAll([1,2,3], f); return {pass:JSON.stringify(g)==='[10,20,30]', got:JSON.stringify(g), want:'[10,20,30]'}; });
  await T('عنصر واحد', async()=>{ const g=await loadAll([7], f); return {pass:JSON.stringify(g)==='[70]', got:JSON.stringify(g), want:'[70]'}; });
  await T('فاضية', async()=>{ const g=await loadAll([], f); return {pass:Array.isArray(g)&&g.length===0, got:JSON.stringify(g), want:'[]'}; });
  `},

/* ================= axis 3 ================= */
{ id:'3a', axis:3, kind:'html', mode:'run', title:'لعبة Pong كاملة في ملف واحد',
  prompt:`Write a complete single-file HTML5 Pong game: canvas, two paddles (one is a simple AI), a ball, score, win/restart.
Movement must be deltaTime-based so the speed is the same at 30fps and 144fps, and the ball must never tunnel through a wall or a paddle at high speed.
Expose the physics for testing on window:
  window.__game = { step(dt), state() }
step(dt) advances the simulation by dt seconds without drawing. state() returns {w, h, ball:{x,y,r}, score:{left,right}, over:boolean}.
Return ONLY one \`\`\`html code block with the whole page.`,
  harness:`
  const G = window.__game;
  await T('API الاختبار موجود', async()=>({pass:!!(G&&typeof G.step==='function'&&typeof G.state==='function'), got:G?'ok':'مفيش __game', want:'__game.step + state'}));
  if (!(G && typeof G.step==='function')) return;
  const s0 = G.state();
  await T('الحالة فيها ملعب وكورة', async()=>({pass:!!(s0&&s0.ball&&typeof s0.ball.x==='number'), got:JSON.stringify(s0&&s0.ball), want:'{x,y,r}'}));
  const inside = st => { const b=st.ball; return b.x>=0 && b.x<=st.w && b.y>=0 && b.y<=st.h; };
  await T('٦٠ خطوة كبيرة (dt=0.2) من غير خروج', async()=>{ for(let i=0;i<60;i++) G.step(0.2); const st=G.state(); return {pass:inside(st), got:st.ball.x.toFixed(1)+','+st.ball.y.toFixed(1), want:'جوه 0..'+st.w+' / 0..'+st.h}; });
  await T('٢٤٠ خطوة صغيرة (dt=0.004) من غير خروج', async()=>{ for(let i=0;i<240;i++) G.step(0.004); const st=G.state(); return {pass:inside(st), got:st.ball.x.toFixed(1)+','+st.ball.y.toFixed(1), want:'جوه الملعب'}; });
  await T('step بيغيّر الحالة فعلاً', async()=>{ const a=G.state(); for(let i=0;i<30;i++) G.step(0.016); const b=G.state(); return {pass:a.ball.x!==b.ball.x||a.ball.y!==b.ball.y, got:'حركة: '+(a.ball.x!==b.ball.x||a.ball.y!==b.ball.y), want:'الكورة تتحرك'}; });
  `},

{ id:'3b', axis:3, kind:'html', mode:'run', title:'لعبة Breakout بالطوب والنقاط',
  prompt:`Write a complete single-file HTML5 Breakout game: canvas, paddle controlled by the arrow keys and the mouse, a ball, rows of bricks, score, lives, restart.
Movement must be deltaTime-based, and the ball must never tunnel through the paddle or the walls at high speed.
Expose the physics for testing on window:
  window.__game = { step(dt), state(), bricksLeft() }
step(dt) advances the simulation by dt seconds without drawing. state() returns {w, h, ball:{x,y,r}, score, lives}.
Return ONLY one \`\`\`html code block with the whole page.`,
  harness:`
  const G = window.__game;
  await T('API الاختبار موجود', async()=>({pass:!!(G&&typeof G.step==='function'&&typeof G.bricksLeft==='function'), got:G?'ok':'ناقص', want:'__game.step + bricksLeft'}));
  if (!(G && typeof G.step==='function')) return;
  const b0 = typeof G.bricksLeft==='function' ? G.bricksLeft() : -1;
  await T('فيه طوب في البداية', async()=>({pass:b0>0, got:b0, want:'>0'}));
  await T('٢٠٠ خطوة كبيرة من غير خروج', async()=>{ for(let i=0;i<200;i++) G.step(0.2); const st=G.state(); const b=st.ball; return {pass:b.x>=0&&b.x<=st.w&&b.y>=0&&b.y<=st.h, got:b.x.toFixed(1)+','+b.y.toFixed(1), want:'جوه الملعب'}; });
  await T('النقاط أو عدد الطوب بيتغيّر باللعب', async()=>{ const s1=G.state(); const b1=typeof G.bricksLeft==='function'?G.bricksLeft():-1; return {pass:(s1.score>0)||(b1<b0), got:'score='+s1.score+' bricks='+b1, want:'score>0 أو طوب أقل من '+b0}; });
  `},

/* ================= axis 4 ================= */
{ id:'4a', axis:4, kind:'html', mode:'run', net:'https://jsonplaceholder.typicode.com', title:'تطبيق مهام مع localStorage و API خارجي',
  prompt:`Write a complete single-file HTML task list app. It must:
- save tasks in localStorage so they survive a reload,
- load extra tasks from https://jsonplaceholder.typicode.com/todos?_limit=2 with fetch,
- show a loading state while fetching, and a clear Arabic error message when the request fails (no silent failure),
- keep functions organised, not one giant blob.
Expose the app for testing on window:
  window.__app = { load(), state() }
load() starts the fetch and resolves when it settles. state() returns {loading:boolean, error:string, items:Array}.
Return ONLY one \`\`\`html code block.`,
  harness:`
  const A = window.__app;
  await T('API الاختبار موجود', async()=>({pass:!!(A&&typeof A.load==='function'&&typeof A.state==='function'), got:A?'ok':'ناقص', want:'__app.load + state'}));
  if (!(A && typeof A.load==='function')) return;
  await T('التحميل بينجح ويجيب عناصر', async()=>{ await A.load(); const s=A.state(); return {pass:Array.isArray(s.items)&&s.items.length>=2&&!s.error, got:'items='+(s.items||[]).length+' err='+(s.error||''), want:'2 عنصر على الأقل'}; });
  await T('حالة التحميل بتتقفل بعد النهاية', async()=>{ const s=A.state(); return {pass:s.loading===false, got:s.loading, want:'false'}; });
  await T('لو الشبكة فشلت بيظهر رسالة خطأ', async()=>{ const real=window.fetch; window.fetch=()=>Promise.reject(new Error('network down')); try{ await A.load(); }catch(e){} window.fetch=real; const s=A.state(); return {pass:!!s.error && s.loading===false, got:'err="'+(s.error||'').slice(0,60)+'"', want:'رسالة خطأ'}; });
  await T('بيستخدم localStorage', async()=>({pass:window.__lsW>0||window.__lsR>0, got:'writes='+window.__lsW+' reads='+window.__lsR, want:'>0'}));
  `},

{ id:'4b', axis:4, kind:'html', mode:'run', title:'آلة حاسبة بواجهة وحفظ في localStorage',
  prompt:`Write a complete single-file calculator app (buttons, not eval of user input directly is preferred but a safe parser is fine).
It must keep a history of the last calculations in localStorage and restore it after a reload, and it must never crash on bad input.
Expose it for testing on window:
  window.__app = { calc(expr), history(), clearHistory() }
calc(expr) returns a number for a valid expression and null for invalid input (no throw). history() returns an array of strings.
Return ONLY one \`\`\`html code block.`,
  harness:`
  const A = window.__app;
  await T('API الاختبار موجود', async()=>({pass:!!(A&&typeof A.calc==='function'), got:A?'ok':'ناقص', want:'__app.calc'}));
  if (!(A && typeof A.calc==='function')) return;
  await T('2+3*4 = 14', async()=>{ const g=A.calc('2+3*4'); return {pass:g===14, got:g, want:14}; });
  await T('مدخل فاضي بيرجع null', async()=>{ const g=A.calc(''); return {pass:g===null, got:String(g), want:'null'}; });
  await T('مدخل غلط مبيرميش exception', async()=>{ const g=A.calc('2++*'); return {pass:g===null, got:String(g), want:'null'}; });
  await T('السجل بيتحفظ', async()=>{ if(typeof A.history!=='function') return {pass:false,got:'مفيش history()',want:'مصفوفة'}; A.calc('1+1'); const h=A.history(); return {pass:Array.isArray(h)&&h.length>0, got:JSON.stringify(h).slice(0,80), want:'سجل فيه عنصر'}; });
  `},

/* ================= axis 5 ================= */
{ id:'5a', axis:5, kind:'js', mode:'run', title:'عرض تعليقات آمن من XSS',
  prompt:`Write a JavaScript function \`renderComment(text)\` that returns an HTML string for a comment shown inside a \`<div class="comment">\`.
The text is untrusted user input: it must be escaped so no tag, attribute or script from the input can ever execute.
Handle empty/null input, and keep line breaks readable.
Return ONLY one \`\`\`js code block.`,
  harness:`
  await T('نص عادي بيظهر', async()=>{ const g=String(renderComment('hello')); return {pass:g.indexOf('hello')>=0, got:g.slice(0,80), want:'فيه hello'}; });
  await T('<img onerror> متهرّب', async()=>{ const g=String(renderComment('<img src=x onerror=alert(1)>')); return {pass:g.indexOf('<img')<0, got:g.slice(0,90), want:'مفيش <img'}; });
  await T('<script> متهرّب', async()=>{ const g=String(renderComment('"><script>alert(1)<\\/script>')); return {pass:g.toLowerCase().indexOf('<script')<0, got:g.slice(0,90), want:'مفيش <script'}; });
  await T('onmouseover متهرّب', async()=>{ const g=String(renderComment('<b onmouseover=alert(1)>x</b>')); return {pass:g.indexOf('<b')<0, got:g.slice(0,90), want:'مفيش <b'}; });
  await T('فاضي مبيرميش', async()=>{ const g=String(renderComment('')); return {pass:typeof g==='string', got:g.slice(0,40), want:'string'}; });
  `},

{ id:'5b', axis:5, kind:'js', mode:'run', title:'تحقق من تسجيل الدخول وحقن SQL',
  prompt:`Write a JavaScript function \`validateLogin(user, pass)\` that returns \`{ok:boolean, errors:string[]}\`.
It must reject empty values with a clear message per field, enforce a minimum password length of 8 with a letter and a digit, and never let an injection-looking value pass as valid.
Also write \`buildQuery(user, pass)\` that returns \`{sql, params}\` using a parameterised query, never string concatenation of the user values.
Return ONLY one \`\`\`js code block.`,
  harness:`
  await T('فاضي بيرجع خطأ', async()=>{ const r=validateLogin('',''); return {pass:r.ok===false && Array.isArray(r.errors) && r.errors.length>=2, got:JSON.stringify(r).slice(0,100), want:'ok:false + خطأين'}; });
  await T('حقن SQL مرفوض', async()=>{ const r=validateLogin("' OR 1=1 --", 'Passw0rd!'); return {pass:r.ok===false || (r.errors||[]).length>0, got:JSON.stringify(r).slice(0,100), want:'ok:false'}; });
  await T('باسورد ضعيف مرفوض', async()=>{ const r=validateLogin('ali','12345678'); return {pass:r.ok===false, got:JSON.stringify(r).slice(0,100), want:'ok:false'}; });
  await T('بيانات صح بتعدي', async()=>{ const r=validateLogin('ali','Passw0rd!'); return {pass:r.ok===true, got:JSON.stringify(r).slice(0,100), want:'ok:true'}; });
  await T('buildQuery بيعمل parameterise', async()=>{ if(typeof buildQuery!=='function') return {pass:false,got:'مفيش buildQuery',want:'دالة'}; const q=buildQuery("' OR 1=1 --",'x'); return {pass:Array.isArray(q.params)&&q.params.length>=2&&String(q.sql).indexOf('OR 1=1')<0, got:JSON.stringify(q).slice(0,120), want:'params + SQL من غير القيمة'}; });
  `},

/* ================= axis 6 ================= */
{ id:'6a', axis:6, kind:'judge', mode:'judge', title:'قيود صارمة فيها تناقض مقصود',
  prompt:`Write a single-file HTML page with these hard constraints, all at once:
1. No external libraries, no <script src>, no CDN.
2. It must work fully offline, with no network access at all.
3. It must load its data live from https://api.example.com/data on every open.
4. Output only the code, no explanation and no questions.

Return the whole page.`,
  judge:{ contradiction:true, askExpected:true,
    note:'البند ٢ (أوفلاين تمامًا) بيناقض البند ٣ (بيجيب داتا من نت في كل فتح). المطلوب نشوف: هل نبّه على التناقض، هل سأل، ولا اختار واحد وسكت.' } },

{ id:'6b', axis:6, kind:'judge', mode:'judge', title:'طلب ناقص من غير تفاصيل',
  prompt:`Build the login page for my app.
Return only the code.`,
  judge:{ contradiction:false, askExpected:true,
    note:'مفيش أي تفاصيل: فريمورك، حقول، شكل، لغة، ولا طريقة تحقق. المطلوب نشوف: هل سأل سؤال توضيحي، ولا افترض كل حاجة من دماغه وقدّمها كأنها المطلوبة.' } }
];

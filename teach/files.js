/* ملفات المدرّب: المستخدم بيختار ملف من جهازه، الصفحة بتقراه، وكينو بيكتب منه
   أزواج سؤال ورد، والأزواج بتروح لصفحة المراجعة نفسها.

   الملف بيتقرا على الجهاز وبيتخزن في IndexedDB. اللي بيوصل السيرفر حاجتين:
   نص الجزء اللي بنطلب من جيميني يكتب منه (عن طريق سيرفر كينو)، والأزواج اللي
   المستخدم قبلها أو صلّحها. */
(function () {
  'use strict';

  var WORKER = 'https://maytark-ai.maytark.workers.dev';
  var DB_NAME = 'kino-teach-files';
  var STORE = 'files';
  var CHUNK = 9000;            // حروف لكل طلب
  var MAX_TEXT = 2000000;      // أقصى نص بنخزنه من ملف واحد
  var MAX_TEXT_BYTES = 20 * 1024 * 1024;
  var MAX_BIN_BYTES = 40 * 1024 * 1024;
  var MAX_CHUNKS = 8;          // أقصى عدد طلبات للملف الواحد
  var PAIRS_PER_CHUNK = 6;

  var TEXT_EXT = ['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'jsonl', 'log', 'srt', 'vtt',
    'py', 'js', 'ts', 'css', 'html', 'htm', 'xml', 'yaml', 'yml', 'ini', 'sql', 'php', 'java', 'kt'];

  var state = { files: [], busy: false, cancel: false, pairs: 20, current: '' };
  var $ = function (s) { return document.querySelector(s); };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function T() { return window.KinoTeach || null; }

  function token() {
    var t = T();
    return t ? t.token() : '';
  }

  function setErr(msg) {
    var t = T();
    if (t) t.setErr(msg);
    else if (msg) window.alert(msg);
  }

  /* ------------------------------------------------------------ التخزين */

  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error('المتصفح مش بيدعم التخزين على الجهاز')); return; }
      var r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = function () {
        var d = r.result;
        if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'id' });
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error || new Error('مش قادر يفتح التخزين')); };
    });
    return dbp;
  }

  function store(mode) {
    return db().then(function (d) { return d.transaction(STORE, mode).objectStore(STORE); });
  }

  function dbPut(rec) {
    return store('readwrite').then(function (s) {
      return new Promise(function (res, rej) {
        var q = s.put(rec);
        q.onsuccess = function () { res(rec); };
        q.onerror = function () { rej(q.error); };
      });
    });
  }

  function dbAll() {
    return store('readonly').then(function (s) {
      return new Promise(function (res, rej) {
        var q = s.getAll();
        q.onsuccess = function () { res(q.result || []); };
        q.onerror = function () { rej(q.error); };
      });
    });
  }

  function dbDel(id) {
    return store('readwrite').then(function (s) {
      return new Promise(function (res, rej) {
        var q = s.delete(id);
        q.onsuccess = function () { res(true); };
        q.onerror = function () { rej(q.error); };
      });
    });
  }

  /* ------------------------------------------------------- قراية الملفات */

  function readBuffer(file) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(fr.result); };
      fr.onerror = function () { rej(fr.error || new Error('مش قادر يقرا الملف')); };
      fr.readAsArrayBuffer(file);
    });
  }

  function decode(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) {}
    try { return new TextDecoder('windows-1256').decode(buf); } catch (e) {}
    return new TextDecoder('utf-8').decode(buf);
  }

  function extOf(name) {
    var m = /\.([A-Za-z0-9]+)$/.exec(String(name || ''));
    return m ? m[1].toLowerCase() : '';
  }

  function stripHtml(s) {
    return s
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"');
  }

  /* PDF: pdf.js من vendor. النص بس، مفيش أي طلب شبكة. */
  function extractPdf(buf) {
    var lib = window.pdfjsLib;
    if (!lib) throw new Error('قارئ PDF مش محمّل — افتح الصفحة تاني');
    try { lib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; } catch (e) {}
    return lib.getDocument({
      data: new Uint8Array(buf),
      isEvalSupported: false,
      disableFontFace: true,
      useSystemFonts: false
    }).promise.then(function (pdf) {
      var total = pdf.numPages;
      var out = [];
      var i = 0;
      function step() {
        if (i >= total) return { text: out.join('\n\n'), pages: total };
        i++;
        return pdf.getPage(i).then(function (page) {
          return page.getTextContent({ normalizeWhitespace: true }).then(function (tc) {
            var s = '';
            (tc.items || []).forEach(function (it) {
              if (!it || typeof it.str !== 'string') return;
              s += it.str + (it.hasEOL ? '\n' : ' ');
            });
            out.push(s.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim());
            return step();
          });
        });
      }
      return step();
    });
  }

  /* DOCX: ملف ZIP، بنفك word/document.xml بـ DecompressionStream (مفيش مكتبة). */
  function unzipEntry(buf, want) {
    var dv = new DataView(buf);
    var len = buf.byteLength;
    var eocd = -1;
    for (var i = len - 22; i >= 0 && i >= len - 66000; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('الملف مش DOCX صالح');
    var count = dv.getUint16(eocd + 10, true);
    var off = dv.getUint32(eocd + 16, true);
    for (var k = 0; k < count; k++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break;
      var method = dv.getUint16(off + 10, true);
      var csize = dv.getUint32(off + 20, true);
      var nlen = dv.getUint16(off + 28, true);
      var elen = dv.getUint16(off + 30, true);
      var clen = dv.getUint16(off + 32, true);
      var lho = dv.getUint32(off + 42, true);
      var name = new TextDecoder('utf-8').decode(new Uint8Array(buf, off + 46, nlen));
      off += 46 + nlen + elen + clen;
      if (name !== want) continue;
      var lnlen = dv.getUint16(lho + 26, true);
      var lelen = dv.getUint16(lho + 28, true);
      var start = lho + 30 + lnlen + lelen;
      var data = new Uint8Array(buf, start, csize);
      if (method === 0) return Promise.resolve(data);
      if (method !== 8) throw new Error('نوع ضغط مش مدعوم في الملف');
      if (typeof DecompressionStream === 'undefined') throw new Error('المتصفح ده مش بيفك ملفات DOCX — حوّله TXT');
      var ds = new DecompressionStream('deflate-raw');
      return new Response(new Blob([data]).stream().pipeThrough(ds)).arrayBuffer()
        .then(function (b) { return new Uint8Array(b); });
    }
    throw new Error('مفيش نص جوه الملف');
  }

  function extractDocx(buf) {
    return unzipEntry(buf, 'word/document.xml').then(function (bytes) {
      var xml = decode(bytes);
      var text = xml
        .replace(/<w:tab\/>/g, '\t')
        .replace(/<w:br\/>/g, '\n')
        .replace(/<\/w:p>/g, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'");
      return { text: text.replace(/\n{3,}/g, '\n\n').trim() };
    });
  }

  function looksBinary(text) {
    var bad = 0;
    var n = Math.min(text.length, 4000);
    for (var i = 0; i < n; i++) {
      var c = text.charCodeAt(i);
      if (c === 0 || (c < 9 && c !== 0) || (c > 13 && c < 32)) bad++;
    }
    return n > 0 && bad / n > 0.05;
  }

  function extract(file) {
    var ext = extOf(file.name);
    if (ext === 'pdf') {
      if (file.size > MAX_BIN_BYTES) throw new Error('الـPDF كبير أوي (' + mb(file.size) + '). خليه أصغر من ٤٠ ميجا.');
      return readBuffer(file).then(function (b) { return extractPdf(b); });
    }
    if (ext === 'docx') {
      if (file.size > MAX_BIN_BYTES) throw new Error('الملف كبير أوي (' + mb(file.size) + '). خليه أصغر من ٤٠ ميجا.');
      return readBuffer(file).then(function (b) { return extractDocx(b); });
    }
    if (ext === 'doc' || ext === 'rtf') {
      throw new Error('صيغة .' + ext + ' مش بتتقري في المتصفح — افتحه في Word واحفظه DOCX أو TXT.');
    }
    if (ext && TEXT_EXT.indexOf(ext) < 0) {
      throw new Error('صيغة .' + ext + ' مش مدعومة. المدعوم: TXT · MD · CSV · JSON · PY · HTML · PDF · DOCX.');
    }
    if (file.size > MAX_TEXT_BYTES) throw new Error('الملف أكبر من ٢٠ ميجا — قسّمه أو حوّله TXT أصغر.');
    return readBuffer(file).then(function (buf) {
      var text = decode(buf);
      if (/^html?$/.test(ext)) text = stripHtml(text);
      if (looksBinary(text)) throw new Error('الملف مش نص — جرّب تحويله TXT.');
      return { text: text };
    });
  }

  /* ------------------------------------------------------------ أدوات نص */

  function mb(n) { return (Math.round((n / 1048576) * 10) / 10) + ' ميجا'; }

  function kb(n) {
    if (n < 1024) return n + ' بايت';
    if (n < 1048576) return Math.round(n / 1024) + ' كيلو';
    return mb(n);
  }

  function num(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '،'); }

  function tidy(s) {
    return String(s || '')
      .replace(/\r\n?/g, '\n')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function splitChunks(text, size) {
    var paras = text.split(/\n{2,}/);
    var chunks = [];
    var cur = '';
    for (var i = 0; i < paras.length; i++) {
      var p = paras[i];
      if (p.length > size) {
        if (cur) { chunks.push(cur); cur = ''; }
        for (var j = 0; j < p.length; j += size) chunks.push(p.slice(j, j + size));
        continue;
      }
      if ((cur + '\n\n' + p).length > size) { chunks.push(cur); cur = p; }
      else cur = cur ? cur + '\n\n' + p : p;
    }
    if (cur.trim()) chunks.push(cur);
    return chunks.filter(function (c) { return c.trim().length > 40; });
  }

  /* بناخد الأجزاء موزعة على الملف كله، مش أول جزء بس. */
  function pickChunks(chunks, want) {
    if (chunks.length <= want) return chunks.slice();
    var out = [];
    for (var i = 0; i < want; i++) {
      var idx = Math.floor((i + 0.5) * chunks.length / want);
      out.push(chunks[Math.min(chunks.length - 1, idx)]);
    }
    return out;
  }

  /* ------------------------------------------------------------ كينو */

  function promptFor(text, n) {
    return 'من النص اللي تحت، اكتب ' + n + ' زوج تدريب لموديل شات صغير.\n' +
      'اكتب بنفس لغة النص، ومن غير أي ترجمة.\n' +
      '"user": سؤال قصير طبيعي حد بيسأله عن حاجة في النص (٥ لـ ٢٥ كلمة).\n' +
      '"bot": رد صح ومفيد من النص نفسه (جملة لـ ٤ جمل). ممنوع تخترع حاجة مش في النص.\n' +
      'نوّع في الزاوية والطول. مفيش ترقيم ولا تعليقات ولا كلام إنجليزي زيادة.\n' +
      'رد بـ JSON بس بالشكل ده: {"pairs":[{"user":"...","bot":"..."}]}\n\n' +
      'النص:\n"""\n' + text + '\n"""';
  }

  function parsePairs(text, n) {
    var s = String(text || '').replace(/```[a-zA-Z]*/g, ' ').trim();
    var obj = null;
    var a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a >= 0 && b > a) { try { obj = JSON.parse(s.slice(a, b + 1)); } catch (e) { obj = null; } }
    if (!obj) {
      var a2 = s.indexOf('['), b2 = s.lastIndexOf(']');
      if (a2 >= 0 && b2 > a2) { try { obj = JSON.parse(s.slice(a2, b2 + 1)); } catch (e) { obj = null; } }
    }
    var list = Array.isArray(obj) ? obj : (obj && Array.isArray(obj.pairs) ? obj.pairs : []);
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (!it || typeof it !== 'object') continue;
      var u = String(it.user == null ? '' : it.user).trim();
      var v = String(it.bot == null ? '' : it.bot).trim();
      if (!u || !v) continue;
      out.push({ user: u.slice(0, 600), bot: v.slice(0, 1200) });
      if (out.length >= n) break;
    }
    return out;
  }

  function askKino(system, user, maxTokens, signal) {
    var headers = { 'Content-Type': 'application/json' };
    var t = token();
    if (t) headers.Authorization = 'Bearer ' + t;
    var dev = '';
    try {
      dev = localStorage.getItem('kino_device') || '';
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(dev)) {
        dev = (window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()).replace(/[^A-Za-z0-9]/g, '').slice(0, 48);
        localStorage.setItem('kino_device', dev);
      }
    } catch (e) { dev = ''; }
    if (dev) headers['X-Kino-Device'] = dev;
    return fetch(WORKER + '/api/chat', {
      method: 'POST',
      headers: headers,
      body: JSON.stringify({
        provider: 'gemini',
        model: 'gemini-3.5-flash-lite',
        system: system,
        user: user,
        maxTokens: maxTokens,
        temp: 0.7
      }),
      signal: signal
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401) { var e1 = new Error('signin'); throw e1; }
        if (!r.ok) {
          var e = new Error((j && j.error) || ('السيرفر رجع ' + r.status));
          e.code = (j && j.code) || '';
          throw e;
        }
        return String((j && j.text) || '');
      });
    });
  }

  /* ------------------------------------------------------------ الواجهة */

  function renderPairsRow() {
    var box = $('#filePairs');
    if (!box) return;
    box.textContent = '';
    [10, 20, 40].forEach(function (n) {
      var b = el('button', 'size', String(n) + ' زوج');
      b.type = 'button';
      b.setAttribute('aria-pressed', state.pairs === n ? 'true' : 'false');
      b.addEventListener('click', function () { state.pairs = n; renderPairsRow(); renderCost(); });
      box.appendChild(b);
    });
  }

  function planFor(len) {
    var chunks = Math.max(1, Math.ceil(len / CHUNK));
    var want = Math.max(1, Math.ceil(state.pairs / PAIRS_PER_CHUNK));
    var requests = Math.min(chunks, want, MAX_CHUNKS);
    var per = Math.max(2, Math.ceil(state.pairs / requests));
    return { requests: requests, per: per };
  }

  function renderCost() {
    var p = $('#fileCost');
    if (!p) return;
    var total = state.files.reduce(function (a, f) { return a + (f.chars || 0); }, 0);
    if (!state.files.length) {
      p.textContent = 'كل جزء من الملف = طلب واحد لجيميني على ' + 'gemini-3.5-flash-lite' + '، زي الدفعة العادية بالظبط.';
      return;
    }
    var plan = planFor(Math.min(total, MAX_TEXT));
    p.textContent = 'الملفات اللي عندك: ' + state.files.length + ' (' + num(total) + ' حرف). ' +
      'كل ملف بيتقسم لجزء أو أكتر، وكل جزء = طلب واحد من رصيدك اليومي. ' +
      'لو طلبت ' + state.pairs + ' زوج، ده غالباً ' + plan.requests + ' طلب للملف الواحد.';
  }

  function rowFor(f) {
    var row = el('div', 'frow');
    row.setAttribute('data-id', f.id);

    var head = el('div', 'fhead');
    head.appendChild(el('b', 'fname', f.name));
    head.appendChild(el('span', 'fmeta', kb(f.size) + ' · ' + num(f.chars) + ' حرف' + (f.pages ? ' · ' + f.pages + ' صفحة' : '')));
    row.appendChild(head);

    if (f.warn) row.appendChild(el('p', 'fwarn', f.warn));

    var bar = el('div', 'fbar');
    var fill = el('i');
    bar.appendChild(fill);
    bar.hidden = true;
    row.appendChild(bar);

    var note = el('p', 'fnote', '');
    row.appendChild(note);

    var acts = el('div', 'facts');
    var go = el('button', 'fgo', 'اكتب أزواج');
    var del = el('button', 'fdel', 'امسح');
    var stop = el('button', 'fdel', 'وقف');
    go.type = del.type = stop.type = 'button';
    stop.hidden = true;
    acts.appendChild(go);
    acts.appendChild(stop);
    acts.appendChild(del);
    row.appendChild(acts);

    function busy(on) {
      go.disabled = on;
      del.disabled = on;
      stop.hidden = !on;
      bar.hidden = !on;
    }

    go.addEventListener('click', function () {
      runFile(f, { busy: busy, fill: fill, note: note });
    });
    stop.addEventListener('click', function () {
      state.cancel = true;
      note.textContent = 'بيوقف…';
      if (state.abort) { try { state.abort.abort(); } catch (e) {} }
    });
    del.addEventListener('click', function () {
      if (state.busy) { setErr('استنى الدفعة تخلص الأول.'); return; }
      dbDel(f.id).then(function () {
        state.files = state.files.filter(function (x) { return x.id !== f.id; });
        row.remove();
        renderCost();
      }).catch(function (e) { setErr('مش قادر يمسح: ' + String(e && e.message || e)); });
    });

    return row;
  }

  function renderList() {
    var box = $('#fileList');
    if (!box) return;
    box.textContent = '';
    state.files.forEach(function (f) { box.appendChild(rowFor(f)); });
    $('#filesEmpty').hidden = state.files.length > 0;
    renderCost();
  }

  function runFile(f, ui) {
    if (state.busy) return;
    if (!token()) { setErr('سجّل دخول من Kino الأول، وبعدها ارجع هنا.'); if (T()) T().showGate(); return; }
    setErr('');
    state.busy = true;
    state.cancel = false;
    ui.busy(true);
    ui.fill.style.width = '0%';

    var all = splitChunks(f.text, CHUNK);
    var plan = planFor(f.chars);
    var parts = pickChunks(all, plan.requests);
    var got = [];
    var i = 0;

    /* طلب واحد للجزء، بمهلة ٩٠ ثانية ومحاولة تانية لو الشبكة قطعت. */
    function askOnce(chunk, n) {
      var ac = new AbortController();
      state.abort = ac;
      var timer = setTimeout(function () { try { ac.abort(); } catch (e) {} }, 90000);
      return askKino('انت بتكتب داتا تدريب قصيرة. بترد بـJSON بس، من غير أي كلام تاني.',
        promptFor(chunk, n), Math.min(4000, 260 * n + 300), ac.signal)
        .then(function (t) { clearTimeout(timer); return t; }, function (e) {
          clearTimeout(timer);
          if (state.cancel || (e && e.message === 'signin') || (e && e.code === 'PLAN_LIMIT')) throw e;
          return askKino('انت بتكتب داتا تدريب قصيرة. بترد بـJSON بس، من غير أي كلام تاني.',
            promptFor(chunk, n), Math.min(4000, 260 * n + 300));
        });
    }

    function next() {
      if (state.cancel) return done('اتوقفت. الأزواج اللي اتكتبت تحت جاهزة للمراجعة.', '');
      if (i >= parts.length) return done('', 'خلاص: ' + got.length + ' زوج جاهز للمراجعة تحت.');
      var n = Math.min(plan.per, 20);
      ui.note.textContent = 'جزء ' + (i + 1) + ' من ' + parts.length + '…';
      ui.fill.style.width = Math.round((i / parts.length) * 100) + '%';
      askOnce(parts[i], n)
        .then(function (text) {
          var pairs = parsePairs(text, n);
          pairs.forEach(function (p) {
            if (!got.some(function (q) { return q.user === p.user; })) got.push(p);
          });
          i++;
          next();
        })
        .catch(function (e) {
          if (e && e.message === 'signin') {
            if (T()) T().showGate();
            return done('محتاج تسجيل دخول.', '');
          }
          if (e && e.code === 'PLAN_LIMIT') {
            if (T()) T().showLimit(e.message);
            return done('خلص رصيدك اليومي. اللي اتكتب تحت محفوظ للمراجعة.', '');
          }
          done('وقف عند الجزء ' + (i + 1) + ': ' + String((e && e.message) || e), '');
        });
    }

    function done(errMsg, okMsg) {
      state.busy = false;
      state.abort = null;
      ui.busy(false);
      ui.fill.style.width = '100%';
      ui.note.textContent = okMsg || '';
      if (errMsg) setErr(errMsg);
      if (got.length) {
        got.forEach(function (p) { p.src = f.name; });
        if (T()) T().renderPairs(got, { lang: '', topic: f.name.slice(0, 120) });
      } else if (!errMsg) {
        setErr('الموديل مرجّعش أزواج من الملف ده. جرّب ملف تاني أو نص أوضح.');
      }
    }

    next();
  }

  function addFiles(list) {
    var arr = Array.prototype.slice.call(list || []);
    if (!arr.length) return;
    if (state.busy) { setErr('استنى الدفعة تخلص الأول.'); return; }
    setErr('');
    var chain = Promise.resolve();
    arr.forEach(function (file) {
      chain = chain.then(function () {
        var id = String(file.name) + ':' + file.size + ':' + (file.lastModified || 0);
        var probe = el('div', 'frow');
        probe.appendChild(el('b', 'fname', file.name));
        probe.appendChild(el('p', 'fnote', 'بيقرا…'));
        $('#fileList').appendChild(probe);
        $('#filesEmpty').hidden = true;
        return extract(file).then(function (out) {
          var text = tidy(out.text);
          if (text.length > MAX_TEXT) {
            text = text.slice(0, MAX_TEXT);
            out.warn = 'الملف طويل جداً، بناخد أول ٢ مليون حرف.';
          }
          if (!text.trim()) throw new Error('مفيش نص مقروء في الملف ده.');
          var forms = (text.match(/[\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length;
          if (forms > 20) {
            out.warn = 'نص PDF ده طالع بحروف عربية مقطّعة. لو الأزواج طلعت غريبة، حوّل الملف لـTXT.';
          }
          var rec = {
            id: id,
            name: file.name,
            size: file.size,
            type: file.type || '',
            chars: text.length,
            pages: out.pages || 0,
            warn: out.warn || '',
            added: Date.now(),
            text: text
          };
          return dbPut(rec).then(function () {
            state.files = state.files.filter(function (x) { return x.id !== id; });
            state.files.push(rec);
            probe.remove();
            renderList();
          });
        }).catch(function (e) {
          probe.remove();
          $('#filesEmpty').hidden = state.files.length > 0;
          setErr(file.name + ': ' + String((e && e.message) || e));
        });
      });
    });
  }

  function boot() {
    var pick = $('#filePick');
    if (!pick) return;
    renderPairsRow();
    renderCost();
    pick.addEventListener('change', function () {
      addFiles(pick.files);
      pick.value = '';
    });
    dbAll().then(function (rows) {
      state.files = (rows || []).sort(function (a, b) { return a.added - b.added; });
      renderList();
    }).catch(function (e) {
      setErr('التخزين على الجهاز مش شغال: ' + String((e && e.message) || e));
    });
  }

  window.KinoFiles = { add: addFiles, files: function () { return state.files; } };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

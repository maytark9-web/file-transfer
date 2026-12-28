/* Kino · 21st.dev components page */
(function () {
  var data = window.KINO21 || [];
  var cards = document.getElementById("cards");
  var chips = document.getElementById("chips");
  var q = document.getElementById("q");
  var stat = document.getElementById("stat");
  var toast = document.getElementById("toast");
  var themeBtn = document.getElementById("themeBtn");
  var activeCat = "الكل";

  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }

  function creditComment(c) {
    return "/*\n  " + c.en + " — Kino\n  inspired by: " + c.inspiredBy + "\n  author: " + c.authorName + " (" + c.author + ")\n  source: " + c.source + "\n  license: " + c.license + "\n  rebuilt as plain HTML/CSS for Kino\n*/\n";
  }

  function fullCode(c) {
    return creditComment(c) + "\n<!-- markup -->\n" + c.html + "\n\n/* styles */\n" + cssFor(c) + "\n";
  }

  function cssFor(c) {
    var sheet = document.getElementById("c-" + c.id);
    return sheet ? sheet.textContent : "";
  }

  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add("on");
    clearTimeout(showToast.t);
    showToast.t = setTimeout(function () { toast.classList.remove("on"); }, 1600);
  }

  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { showToast("اتنسخ مع الحقوق"); },
        function () { showToast("النسخ اتقفل — حدّد الكود يدوي"); });
    } else {
      showToast("النسخ مش متاح هنا");
    }
  }

  // split components.css into per-component style blocks so copy carries only that component
  function loadStyles() {
    fetch("components.css?v=1").then(function (r) { return r.text(); }).then(function (txt) {
      var marks = ["1. Hero", "2. Nav", "3. Pricing", "4. Bento", "5. Testimonial", "6. Footer wordmark",
        "7. Footer landscape", "8. Sign-in", "9. Kanban", "10. Timeline", "11. Inputs", "12. Avatars"];
      var parts = txt.split(/\/\* ={6,}\s*/);
      parts.forEach(function (p) {
        var m = p.match(/^(\d+\.\s[^*]+?)\s*={6,}\s*\*\/([\s\S]*)$/);
        if (!m) return;
        var idx = marks.findIndex(function (x) { return x === m[1].trim(); });
        if (idx < 0) return;
        var c = data[idx];
        if (!c) return;
        var s = document.createElement("style");
        s.id = "c-" + c.id;
        s.textContent = m[2].trim();
        document.head.appendChild(s);
      });
    }).catch(function () {});
  }

  function render() {
    var term = (q.value || "").trim().toLowerCase();
    cards.innerHTML = "";
    var shown = data.filter(function (c) {
      var catOk = activeCat === "الكل" || c.cat === activeCat;
      if (!catOk) return false;
      if (!term) return true;
      var hay = [c.ar, c.en, c.cat, c.note, c.author, c.inspiredBy, c.id].join(" ").toLowerCase();
      return hay.indexOf(term) >= 0;
    });

    if (!shown.length) { cards.appendChild(el("div", "empty", "مفيش مكوّن بالاسم ده.")); return; }

    shown.forEach(function (c) {
      var card = el("article", "card");
      var head = el("div", "card-head");
      head.appendChild(el("div", "", "<h3>" + c.ar + "</h3><span class=\"cat\">" + c.cat + "</span><div class=\"en\">" + c.en + "</div>"));
      card.appendChild(head);

      var stage = el("div", "stage");
      var frame = el("div", "frame" + (c.dark ? " dark" : ""));
      var pv = el("div", "pv");
      pv.innerHTML = c.html;
      frame.appendChild(pv);
      stage.appendChild(frame);
      card.appendChild(stage);

      var credit = el("div", "credit");
      credit.innerHTML = "<span class=\"who\">" + c.authorName + "</span> · " + c.inspiredBy +
        "<span class=\"lic\">" + c.license + "</span>" +
        "<span class=\"src\">" + c.source + "</span>";
      card.appendChild(credit);

      var code = el("details", "code");
      code.innerHTML = "<summary>الكود</summary><pre></pre>";
      code.querySelector("pre").textContent = fullCode(c);
      card.appendChild(code);

      var foot = el("div", "card-foot");
      var b1 = el("button", "mini primary", "انسخ المكوّن");
      b1.type = "button";
      b1.addEventListener("click", function () { copy(fullCode(c)); });
      var b2 = el("button", "mini", "انسخ الـ HTML بس");
      b2.type = "button";
      b2.addEventListener("click", function () { copy(c.html); });
      foot.appendChild(b1); foot.appendChild(b2);
      card.appendChild(foot);

      cards.appendChild(card);
    });
  }

  function buildChips() {
    var cats = ["الكل"];
    data.forEach(function (c) { if (cats.indexOf(c.cat) < 0) cats.push(c.cat); });
    chips.innerHTML = "";
    cats.forEach(function (cat) {
      var n = cat === "الكل" ? data.length : data.filter(function (c) { return c.cat === cat; }).length;
      var b = el("button", "chip", cat + "<span class=\"n\">" + n + "</span>");
      b.type = "button";
      b.setAttribute("aria-pressed", String(cat === activeCat));
      b.addEventListener("click", function () {
        activeCat = cat;
        [].forEach.call(chips.children, function (x) { x.setAttribute("aria-pressed", "false"); });
        b.setAttribute("aria-pressed", "true");
        render();
      });
      chips.appendChild(b);
    });
  }

  function buildSources() {
    var box = document.getElementById("sourcesBody");
    var seen = {};
    var lines = [];
    data.forEach(function (c) {
      var k = c.authorName + "|" + c.inspiredBy;
      if (seen[k]) return;
      seen[k] = 1;
      lines.push(c.inspiredBy + " — " + c.authorName + " · 21st.dev");
    });
    box.innerHTML = lines.map(function (l) { return "<div>" + l + "</div>"; }).join("");
  }

  // theme
  var saved = null;
  try { saved = localStorage.getItem("kino21_theme"); } catch (e) {}
  if (saved) document.documentElement.setAttribute("data-theme", saved);
  function syncThemeBtn() {
    themeBtn.textContent = document.documentElement.getAttribute("data-theme") === "dark" ? "فاتح" : "داكن";
  }
  themeBtn.addEventListener("click", function () {
    var next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("kino21_theme", next); } catch (e) {}
    syncThemeBtn();
  });

  q.addEventListener("input", render);
  stat.textContent = " (" + data.length + " مكوّن)";
  document.getElementById("count").textContent = data.length + " مكوّن · MIT مع ذكر المصدر";
  syncThemeBtn();
  buildChips();
  buildSources();
  loadStyles();
  render();
})();

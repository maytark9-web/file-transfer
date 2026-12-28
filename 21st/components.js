/* Kino · مكتبة المكوّنات المستوحاة من 21st.dev
   كل مكوّن: تصميم أعيد بناؤه من الصفر بـ HTML/CSS عادي على هوية Kino.
   الحقوق: الاسم + الرخصة + المصدر محفوظة في كل سجل وفي تعليق الكود المنسوخ. */
window.KINO21 = [
  {
    id: "hero-editorial",
    ar: "هيرو تحريري",
    en: "Editorial Hero",
    cat: "أقسام",
    author: "@shadcnspace",
    authorName: "ShadcnSpace",
    license: "MIT",
    source: "https://21st.dev/@shadcnspace/components/hero-01",
    inspiredBy: "Agency Hero Section",
    pub: "2026-09-21",
    note: "عنوان كبير بكلمة واحدة بتدرّج لوني، زرارين، صف ثقة، وشريط قدرات متحرك.",
    html: `<div class="c-hero">
  <span class="eyebrow"><i></i>Kino · مساعدك الشخصي</span>
  <h2>مساحة واحدة <em>لشغلك</em> كله</h2>
  <p>بيرتّب مهامك، بيفتكر تفاصيلك، وبيشتغل على طول من غير ما تسأله تاني.</p>
  <div class="cta"><button class="b1">ابدأ الآن</button><button class="b2">شوف إزاي بيشتغل</button></div>
  <div class="trust"><div class="avs"><span>إ</span><span>م</span><span>ن</span></div><span>شغّال على Cloudflare ومن غير أي إعداد</span></div>
  <div class="marq"><div class="marq-in">
    <span>مهام</span><span>تقويم</span><span>ملفات</span><span>مهارات</span><span>مكوّنات</span><span>ألوان</span>
    <span>مهام</span><span>تقويم</span><span>ملفات</span><span>مهارات</span><span>مكوّنات</span><span>ألوان</span>
  </div></div>
</div>`
  },
  {
    id: "nav-floating",
    ar: "شريط تنقل عائم",
    en: "Floating Nav",
    cat: "تنقل",
    author: "@preetsuthar17",
    authorName: "Preet Suthar",
    license: "MIT",
    source: "https://21st.dev/@preetsuthar17/components/navbar-1",
    inspiredBy: "Navbar 1",
    pub: "2025-05-13",
    note: "كبسولة زجاجية بـ backdrop-blur، عنصر نشط مميّز، وزر واحد بلون الهوية.",
    html: `<div class="c-nav">
  <div class="brand">K</div>
  <a class="on" href="#">الرئيسية</a>
  <a href="#">المهارات</a>
  <a href="#">الأسعار</a>
  <span class="sp"></span>
  <a class="cta" href="#">جرّبه</a>
</div>`
  },
  {
    id: "pricing-glass",
    ar: "أسعار زجاجية",
    en: "Glass Pricing",
    cat: "أسعار",
    author: "@codeandchill",
    authorName: "Code And Chill",
    license: "MIT",
    source: "https://21st.dev/@codeandchill/components/vitra-glass-pricing",
    inspiredBy: "Vitra — Glass Pricing Section",
    pub: "2026-11-28",
    note: "ثلاث خطط على خلفية متدرّجة من لون الهوية، الوسطى مرتفعة بظل وبادج.",
    html: `<div class="c-price">
  <div class="plan">
    <h4>شخصي</h4>
    <div class="amt"><b>0</b><span>جنيه / شهر</span></div>
    <ul><li>30 رسالة في اليوم</li><li>مهارات أساسية</li><li>تصدير الملفات</li></ul>
    <button class="pick">اختار</button>
  </div>
  <div class="plan hot">
    <h4>برو</h4>
    <div class="amt"><b>149</b><span>جنيه / شهر</span></div>
    <ul><li>رسايل بلا حد</li><li>كل المهارات والمكوّنات</li><li>ذاكرة أطول للمشاريع</li></ul>
    <button class="pick">اختار برو</button>
  </div>
  <div class="plan">
    <h4>فريق</h4>
    <div class="amt"><b>399</b><span>جنيه / شهر</span></div>
    <ul><li>5 مقاعد</li><li>صلاحيات ومراجعة</li><li>دعم أولوية</li></ul>
    <button class="pick">كلّمنا</button>
  </div>
</div>`
  },
  {
    id: "bento-features",
    ar: "شبكة مزايا بينتو",
    en: "Bento Features",
    cat: "مزايا",
    author: "@emiralbayrak038",
    authorName: "Emirhan Albayrak",
    license: "MIT",
    source: "https://21st.dev/@emiralbayrak038/components/animated-bento-features",
    inspiredBy: "Animated Bento Features",
    pub: "2026-11-26",
    note: "خمس بلاطات بأحجام مختلفة، رفع خفيف عند الهوفر، ومؤشر دائري حيّ.",
    html: `<div class="c-bento">
  <div class="b w2">
    <div class="ic">◔</div>
    <h5>ذاكرة بتكبر معاك</h5>
    <p>بيفتكر قراراتك وتفاصيل مشاريعك، ويرجّعلك السياق بدل ما تعيده كل مرة.</p>
  </div>
  <div class="b">
    <div class="gauge"><i>72%</i></div>
    <h5>وقت أقل</h5>
    <p>مهام متكرّرة بتخلص لوحدها.</p>
  </div>
  <div class="b">
    <div class="ic">✦</div>
    <h5>مهارات جاهزة</h5>
    <p>بتتركّب في ثانية.</p>
  </div>
  <div class="b w2">
    <div class="ic">⌘</div>
    <h5>شغّال على موقعك</h5>
    <p>كل حاجة على Cloudflare: سريع، رخيص، ومن غير سيرفرات تديرها.</p>
  </div>
</div>`
  },
  {
    id: "testimonial-card",
    ar: "كارت رأي",
    en: "Testimonial Card",
    cat: "شهادات",
    author: "@shadcnui-blocks",
    authorName: "shadcnui-blocks",
    license: "MIT",
    source: "https://21st.dev/@shadcnui-blocks/components/card-08",
    inspiredBy: "Testimonial Card",
    pub: "2026-09-19",
    note: "علامة اقتباس مائية كبيرة، نص بارتفاع سطر مريح، وصف صاحب الرأي أسفل فاصل رفيع.",
    html: `<div class="c-quote">
  <div class="mark">”</div>
  <p>أول مرة أحس إن حد فاهم شغلي. بقيت بسلّمله المهمة وأنا مطمّن إنها هتخلص صح.</p>
  <div class="who">
    <div class="av">م</div>
    <div><b>مصطفى عبد الرحمن</b><small>مصمم واجهات · القاهرة</small></div>
    <div class="stars">★★★★★</div>
  </div>
</div>`
  },
  {
    id: "footer-wordmark",
    ar: "تذييل بعلامة كبيرة",
    en: "Wordmark Footer",
    cat: "تذييل",
    author: "@vilqor",
    authorName: "Vilqor",
    license: "MIT",
    source: "https://21st.dev/@vilqor/components/wordmark-footer",
    inspiredBy: "Footer with Big Wordmark",
    pub: "2026-11-14",
    note: "أعمدة روابط بتتطوى على الموبايل، سطر حالة أخضر، واسم المنتج كبير بيذوب في الخلفية.",
    html: `<div class="c-fw">
  <div class="cols">
    <div>
      <div style="font-weight:800;font-size:15px">Kino</div>
      <p class="desc">مساحة شغل واحدة: مهام، ملفات، مهارات، ومكوّنات جاهزة.</p>
      <span class="status"><i></i>كل الأنظمة شغّالة</span>
    </div>
    <div><h6>المنتج</h6><ul><li><a href="#">المهارات</a></li><li><a href="#">المكوّنات</a></li><li><a href="#">الأسعار</a></li></ul></div>
    <div><h6>قانوني</h6><ul><li><a href="#">الخصوصية</a></li><li><a href="#">الشروط</a></li></ul></div>
  </div>
  <div class="word">KINO</div>
</div>`
  },
  {
    id: "footer-landscape",
    ar: "تذييل مشهدي",
    en: "Landscape CTA Footer",
    cat: "تذييل",
    author: "@kedhareswer",
    authorName: "Kedhareswer Naidu",
    license: "MIT",
    source: "https://21st.dev/@kedhareswer/components/meadow-rise-footer",
    inspiredBy: "Meadow Rise Footer",
    pub: "2026-11-03",
    note: "دعوة لآخر الصفحة: عنوان بسطر مائل، حقل بريد، وتلال متدرّجة تحتهم.",
    html: `<div class="c-fl">
  <div class="h">جاهز تبدأ <em>بهدوء؟</em></div>
  <div class="sub">سيب بريدك وهنبعتلك أول خطوة، من غير ضجيج.</div>
  <div class="row"><input placeholder="بريدك الإلكتروني" /><button class="go">ابعته</button></div>
  <div class="sun"></div><div class="hills"></div><div class="hills2"></div><div class="hills3"></div>
</div>`
  },
  {
    id: "signin-dark",
    ar: "دخول داكن",
    en: "Dark Sign-in",
    cat: "حسابات",
    author: "@preetsuthar17",
    authorName: "Preet Suthar",
    license: "MIT",
    source: "https://21st.dev/@preetsuthar17/components/modern-stunning-sign-in",
    inspiredBy: "Modern Stunning Sign-in",
    pub: "2025-05-13",
    note: "كارت داكن بشبكة خفيفة وتوهّج من لون الهوية، حقول واضحة وحالة focus ظاهرة.",
    html: `<div class="c-si">
  <div class="glow"></div><div class="grid-bg"></div>
  <div class="in">
    <h4>أهلًا بيك تاني</h4>
    <div class="sub">ادخل تكمّل من حيث ما وقفت.</div>
    <label>البريد</label><input placeholder="name@mail.com" />
    <label>الباسورد</label><input type="password" placeholder="••••••••" />
    <button class="go">دخول</button>
    <div class="or">أو</div>
    <div class="alt"><button>Google</button><button>GitHub</button></div>
  </div>
</div>`
  },
  {
    id: "kanban-board",
    ar: "لوحة كانبان",
    en: "Kanban Board",
    cat: "لوحات",
    author: "@uvain",
    authorName: "Mohamed Uvaish",
    license: "MIT",
    source: "https://21st.dev/@uvain/components/kanban-board",
    inspiredBy: "Kanban Board",
    pub: "2026-09-10",
    note: "تلات أعمدة بعدّادات، كروت بعناوين طويلة، وسم حالة، وأفاتار مسؤول.",
    html: `<div class="c-kb">
  <div class="col">
    <div class="ch">مطلوب <b>2</b></div>
    <div class="t"><p>مراجعة نص صفحة الأسعار قبل النشر</p><div class="meta"><span class="pill">تصميم</span><span class="av">م</span></div></div>
    <div class="t"><p>ربط المهارات بالذاكرة الطويلة</p><div class="meta"><span class="pill warn">تقني</span><span class="av">إ</span></div></div>
  </div>
  <div class="col">
    <div class="ch">شغّال <b>1</b></div>
    <div class="t"><p>تحسين سرعة صفحة المكوّنات على الموبايل</p><div class="meta"><span class="pill">أداء</span><span class="av">ن</span></div></div>
  </div>
  <div class="col">
    <div class="ch">خلص <b>1</b></div>
    <div class="t"><p>إطلاق مكتبة المكوّنات</p><div class="meta"><span class="pill">إطلاق</span><span class="av">إ</span></div></div>
  </div>
</div>`
  },
  {
    id: "timeline-milestones",
    ar: "خط زمني",
    en: "Milestone Timeline",
    cat: "خط زمني",
    author: "@f0rextasy",
    authorName: "f0rextasy",
    license: "MIT",
    source: "https://21st.dev/@f0rextasy/components/milestone-chart",
    inspiredBy: "Milestone Chart",
    pub: "2026-10-22",
    note: "خط أفقي بنسبة إنجاز، نقاط منتهية ونقطة حالية بهالة، وتسميات تحت كل نقطة.",
    html: `<div class="c-tl">
  <div class="line"><div class="fill"></div></div>
  <div class="pts">
    <div class="pt done"><div class="dot"></div><div class="lb">الطلب</div></div>
    <div class="pt done"><div class="dot"></div><div class="lb">المراجعة</div></div>
    <div class="pt now"><div class="dot"></div><div class="lb">التنفيذ</div></div>
    <div class="pt"><div class="dot"></div><div class="lb">التسليم</div></div>
  </div>
</div>`
  },
  {
    id: "form-fields",
    ar: "حقول نموذج",
    en: "Form Fields",
    cat: "نماذج",
    author: "@shadcn",
    authorName: "shadcn",
    license: "MIT",
    source: "https://21st.dev/@shadcn/components/input",
    inspiredBy: "Input",
    pub: "2024-10-09",
    note: "ليبل ونص مساعد وحالة خطأ وحالة صح، مع حلقة تركيز بلون الهوية.",
    html: `<div class="c-fm">
  <div><label>اسم المشروع</label><input value="مكتبة المكوّنات" /><div class="help">الاسم بيظهر في لوحة الشغل بس.</div></div>
  <div class="err"><label>البريد</label><input value="name@" /><div class="help">الشكل مش مظبوط — جرّب name@mail.com</div></div>
  <div class="ok"><label>كلمة مرور</label><input type="password" value="12345678" /><div class="help">قوية كفاية.</div></div>
  <div><label>ملاحظة</label><textarea rows="2">محتاج نسخة من غير شبكة.</textarea></div>
</div>`
  },
  {
    id: "avatar-set",
    ar: "أفاتارات",
    en: "Avatars",
    cat: "حسابات",
    author: "@shadcn",
    authorName: "shadcn",
    license: "MIT",
    source: "https://21st.dev/@shadcn/components/avatar",
    inspiredBy: "Avatar",
    pub: "2024-10-09",
    note: "ثلاث أحجام، بديل بالحرف الأول لما مفيش صورة، ومجموعة متراكبة بعدّاد.",
    html: `<div class="c-av">
  <div class="one"><div class="a sm">إ</div><small>28</small></div>
  <div class="one"><div class="a md">م</div><small>38</small></div>
  <div class="one"><div class="a lg">ن</div><small>52</small></div>
  <div class="stack"><div class="a sm">إ</div><div class="a sm">م</div><div class="a sm">ن</div><div class="a sm more">+4</div></div>
</div>`
  }
];

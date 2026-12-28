    (function () {
      // =====================================================================
      // 1. STATE & CONFIGURATION
      // =====================================================================
      const state = {
        lang: "ar",
        theme: "light", // "light" -> pure white base, "dark" -> pure black base; burgundy/red stays fixed
        tier: "free",   // بتتحدث من /api/plan الحقيقي · الاختيار اليدوي معاينة بس
        user: {
          nameAr: "زائر",
          nameEn: "Test Visitor",
          handle: "@visitor",
          avatarSvg: `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><rect width="120" height="120" fill="#6d011a"/><circle cx="60" cy="46" r="22" fill="#fdecef"/><path d="M22 108c4-22 20-34 38-34s34 12 38 34" fill="#fdecef"/></svg>')}`
        },
        activeSection: "chat", // "welcome" | "updates" | "pricing" | "chat"
        messages: [],
        attachments: [],
        isSending: false,
        paletteOpen: false,
        activeCommandIndex: 0,
        filteredCommands: []
      };

      // =====================================================================
      // 2. VERIFIED SVG BADGES (Free = none, Plus = Black, Pro = Blue, Max = Gold)
      // =====================================================================
      function getTierBadgeHtml(tier) {
        if (tier === "free") return "";
        const palette = {
          plus: { fill: "#111111", stroke: "#ffffff", check: "#ffffff" },
          pro:  { fill: "#1d9bf0", stroke: "#ffffff", check: "#ffffff" },
          max:  { fill: "#eab308", stroke: "#ffffff", check: "#ffffff" }
        };
        const cfg = palette[tier] || palette.pro;
        return `
          <span
            title="Verified ${tier.toUpperCase()}"
            class="absolute -top-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center shadow-md pointer-events-none"
            style="background:${cfg.fill}; border: 2px solid ${cfg.stroke};"
          >
            <svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="${cfg.check}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
          </span>
        `;
      }

      function renderUserAvatars() {
        const displayName = state.lang === "ar" ? state.user.nameAr : state.user.nameEn;
        const avatarMarkup = `
          <img src="${state.user.avatarSvg}" alt="${displayName}" class="w-full h-full rounded-full object-cover border border-white/40" />
          ${getTierBadgeHtml(state.tier)}
        `;
        document.getElementById("welcomeAvatarBox").innerHTML = avatarMarkup;
        document.getElementById("updatesAvatarBox").innerHTML = avatarMarkup;
        document.getElementById("welcomeUserName").textContent = displayName;
        document.getElementById("updatesUserName").textContent = displayName;
        document.getElementById("welcomeUserHandle").textContent = state.user.handle;
        document.getElementById("updatesUserHandle").textContent = state.user.handle;
      }

      // =====================================================================
      // 3. LIVE DEVICE DATE & TIME (Country / Mobile System Locale)
      // =====================================================================
      function updateDateTimeDisplays() {
        const now = new Date();
        const locale = state.lang === "ar" ? "ar-EG-u-nu-latn" : "en-US";
        const yearStr = String(now.getFullYear());
        const datePretty = now.toLocaleDateString(locale, { day: "numeric", month: "long" });
        const dateNumeric = now.toLocaleDateString(locale, { day: "2-digit", month: "2-digit", year: "numeric" });
        const timeStr = now.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });

        document.getElementById("posterYear").textContent = yearStr;
        document.getElementById("updatesYear").textContent = yearStr;
        document.getElementById("liveDateDisplay").textContent = datePretty;
        document.getElementById("liveTimeDisplay").textContent = timeStr;
        document.getElementById("updateTodayDate").textContent = dateNumeric;
      }

      setInterval(updateDateTimeDisplays, 15000);

      // =====================================================================
      // 4. BILINGUAL UI COPY & SLASH COMMANDS
      // =====================================================================
      const UI_COPY = {
        ar: {
          dir: "rtl",
          langBtn: "English",
          newThread: "محادثة جديدة",
          heroPill: "مساحة عمل ذكية بتصميم أبيض وعنابي",
          heroTitle: "كيف يمكنني مساعدتك اليوم؟",
          heroSubtitle: 'اكتب سؤالك أو استخدم أمر <span class="font-mono font-bold text-[#8b1538]">/</span> لتوليد واجهات، استيراد تصميمات، أو تحسين الكود بسرعة ودقة.',
          placeholder: "اسأل سؤالاً أو اكتب / للأوامر السريعة...",
          paletteTitle: "الأوامر السريعة (Slash Commands)",
          paletteHint: "↑↓ للتنقل · Enter للاختيار · Esc للإغلاق",
          noCommands: "لا توجد أوامر مطابقة",
          enterHint: 'اضغط <kbd class="px-1.5 py-0.5 rounded bg-[#6d011a]/10 border border-[#6d011a]/20 text-[#6d011a] font-mono text-[10px]">Enter</kbd> للإرسال',
          thinkingLabel: "جاري التفكير وتجهيز الرد",
          welcomeText: (name) =>
`أهلاً بيك يا ${name} في Kino! 👋
أنا مساعدك الذكي، وموجود عشان أساعدك تخلّص شغلك أسرع وأسهل.

تقدر تسألني، أو تطلب مني أكتب وألخّص وأترجم.
ممكن أغلط أحياناً، فراجع المعلومات المهمة.

تحب نبدأ بإيه النهارده يا ${name}؟ ✨`
        },
        en: {
          dir: "ltr",
          langBtn: "العربية",
          newThread: "New Thread",
          heroPill: "AI workspace in crisp white & fixed burgundy",
          heroTitle: "How can I help today?",
          heroSubtitle: 'Ask a question or type <span class="font-mono font-bold text-[#8b1538]">/</span> to generate UI layouts, import designs, or refine code cleanly.',
          placeholder: "Ask a question or type / for slash commands...",
          paletteTitle: "Slash Commands",
          paletteHint: "↑↓ Navigate · Enter Select · Esc Close",
          noCommands: "No matching commands",
          enterHint: 'Press <kbd class="px-1.5 py-0.5 rounded bg-[#6d011a]/10 border border-[#6d011a]/20 text-[#6d011a] font-mono text-[10px]">Enter</kbd> to send',
          thinkingLabel: "Thinking & crafting response",
          welcomeText: (name) =>
`Welcome ${name} to Kino! 👋
I am your smart assistant, here to help you finish your work faster and easier.

You can ask me anything, or ask me to write, summarize, and translate.
I can make mistakes sometimes, so double-check important details.

What would you like to start with today, ${name}? ✨`
        }
      };

      const COMMANDS = [
        {
          prefix: "/clone",
          titleAr: "نسخ واجهة مستخدم",
          titleEn: "Clone a UI",
          descAr: "توليد مكون واجهة أنيق مستوحى من لقطة أو رابط",
          descEn: "Generate a clean component layout from a reference or prompt",
          templateAr: "/clone صمم بطاقة لوحة تحكم بيضاء وعنابية مع مؤشرات أداء واضحة",
          templateEn: "/clone Create a crisp white and burgundy dashboard card with live metrics"
        },
        {
          prefix: "/figma",
          titleAr: "استيراد من Figma",
          titleEn: "Import Figma",
          descAr: "تحويل ألوان وأبعاد إطار Figma إلى عناصر Tailwind جاهزة",
          descEn: "Translate Figma frame tokens and spacing into Tailwind components",
          templateAr: "/figma حوّل إطار الهيرو من Figma إلى كود HTML و Tailwind متجاوب",
          templateEn: "/figma Convert my hero frame tokens into clean Tailwind CSS markup"
        },
        {
          prefix: "/page",
          titleAr: "إنشاء صفحة كاملة",
          titleEn: "Create a Page",
          descAr: "بناء صفحة هبوط أو صفحة تسعير متكاملة ومتجاوبة",
          descEn: "Scaffold a complete responsive landing or pricing page",
          templateAr: "/page أنشئ صفحة هبوط عصرية بألوان أبيض وعنابي وأحمر قرمزي",
          templateEn: "/page Build a modern landing page with white, burgundy, and crimson accents"
        },
        {
          prefix: "/improve",
          titleAr: "تحسين الكود",
          titleEn: "Improve Code",
          descAr: "مراجعة الأداء وتنظيف البنية وإضافة معالجة للأخطاء",
          descEn: "Refactor structure, boost performance, and harden edge cases",
          templateAr: "/improve حسّن كود واجهة الدردشة وزِد سرعة الاستجابة والوضوح",
          templateEn: "/improve Optimize this chat interface code for clarity and speed"
        }
      ];

      // =====================================================================
      // 5. STATUE CUTOUTS (Background-Free SVG Statues Rotating Every 4-7s)
      // =====================================================================
      const STATUE_CHARACTERS = [
        {
          id: "thinker-laptop",
          label: "تمثال مفكر مع لابتوب",
          svg: `<svg viewBox="0 0 240 280" class="w-full h-full" fill="none">
            <path d="M75 68c0-26 22-44 48-44s46 18 46 44c0 18-8 34-20 44l14 48-68 12-10-44c-10-12-16-28-16-60z" fill="#d8d1c7" stroke="#574e45" stroke-width="2.5"/>
            <path d="M52 152c16-14 48-18 82-12 28 5 46 24 54 65l8 65H36l6-65c2-28 4-42 10-53z" fill="#e5dfd5" stroke="#574e45" stroke-width="2.5"/>
            <rect x="44" y="168" width="84" height="54" rx="6" transform="rotate(-12 44 168)" fill="#64748b" stroke="#1e293b" stroke-width="2.5"/>
            <path d="M36 222l88-18 14 10-96 20z" fill="#94a3b8" stroke="#1e293b" stroke-width="2"/>
          </svg>`
        },
        {
          id: "stone-contemplation",
          label: "تمثال حجري متأمل",
          svg: `<svg viewBox="0 0 240 280" class="w-full h-full" fill="none">
            <path d="M72 72c0-28 22-48 48-48s48 20 48 48c0 22-10 40-24 50l8 36-64 4 4-36c-12-10-20-28-20-56z" fill="#6b7280" stroke="#1f2937" stroke-width="2.5"/>
            <path d="M46 164c24-12 58-12 96-2 26 7 42 28 46 66l4 52H42l-2-52c0-32 2-52 6-64z" fill="#7c8594" stroke="#1f2937" stroke-width="2.5"/>
            <path d="M118 122c-6 14-4 28 6 38" stroke="#1f2937" stroke-width="3" stroke-linecap="round"/>
          </svg>`
        },
        {
          id: "glow-book-reader",
          label: "تمثال يقرأ في كتاب مضيء",
          svg: `<svg viewBox="0 0 240 280" class="w-full h-full" fill="none">
            <circle cx="120" cy="145" r="72" fill="#f59e0b" fill-opacity="0.18"/>
            <path d="M74 68c0-26 20-46 46-46s46 20 46 46c0 24-12 42-26 52l6 34-58 2 4-34c-10-10-18-26-18-54z" fill="#c7bfb3" stroke="#4a4036" stroke-width="2.5"/>
            <path d="M48 158c28-10 64-10 98 0 24 8 38 28 42 64l4 58H44l-2-58c0-32 2-50 6-64z" fill="#d6cec2" stroke="#4a4036" stroke-width="2.5"/>
            <path d="M48 214l72-18 72 18v26l-72-14-72 14z" fill="#fde68a" stroke="#b45309" stroke-width="2.2"/>
          </svg>`
        },
        {
          id: "standing-scroll",
          label: "تمثال واقف يحمل كتاباً",
          svg: `<svg viewBox="0 0 240 280" class="w-full h-full" fill="none">
            <circle cx="120" cy="56" r="30" fill="#dcd6cc" stroke="#57534e" stroke-width="2.5"/>
            <path d="M76 96h88l16 176H60L76 96z" fill="#e7e2d8" stroke="#57534e" stroke-width="2.5"/>
            <rect x="114" y="108" width="44" height="58" rx="4" fill="#faf8f5" stroke="#57534e" stroke-width="2.2"/>
            <path d="M76 146c36 16 64 14 88-2" stroke="#57534e" stroke-width="2.5"/>
          </svg>`
        },
        {
          id: "red-phone-thinker",
          label: "تمثال جالس بهاتف أحمر",
          svg: `<svg viewBox="0 0 240 280" class="w-full h-full" fill="none">
            <circle cx="104" cy="64" r="32" fill="#e2ddd5" stroke="#57534e" stroke-width="2.5"/>
            <path d="M62 104h86l24 166H48l14-166z" fill="#ece7de" stroke="#57534e" stroke-width="2.5"/>
            <rect x="148" y="102" width="28" height="50" rx="5" transform="rotate(14 148 102)" fill="#b91c1c" stroke="#450a0a" stroke-width="2"/>
          </svg>`
        },
        {
          id: "pointing-upward",
          label: "تمثال يشير لأعلى",
          svg: `<svg viewBox="0 0 240 280" class="w-full h-full" fill="none">
            <circle cx="122" cy="78" r="31" fill="#e2ddd5" stroke="#57534e" stroke-width="2.5"/>
            <path d="M76 116h92l18 156H62l14-156z" fill="#ebe6dd" stroke="#57534e" stroke-width="2.5"/>
            <path d="M108 134l-6-86" stroke="#e2ddd5" stroke-width="11" stroke-linecap="round"/>
            <path d="M108 134l-6-86" stroke="#57534e" stroke-width="2.5" stroke-linecap="round"/>
          </svg>`
        }
      ];

      // =====================================================================
      // 6. ARTISTIC BACKGROUNDS FOR CASUAL CHAT (Mode 4)
      // =====================================================================
      const CASUAL_BACKGROUNDS = [
        {
          id: "wave-cream-burgundy",
          textColor: "#1b050b",
          badgeBg: "rgba(255,255,255,0.82)",
          badgeText: "#6d011a",
          overlay: "rgba(255,255,255,0.42)",
          render: () => `
            <svg viewBox="0 0 600 420" preserveAspectRatio="none" class="w-full h-full">
              <rect width="600" height="420" fill="#fbf9f7"/>
              <path d="M0 245 C140 160, 270 310, 430 220 C510 175, 560 95, 600 20 L600 420 L0 420 Z" fill="#6d011a"/>
            </svg>`
        },
        {
          id: "red-sun-misty-peaks",
          textColor: "#ffffff",
          badgeBg: "rgba(0,0,0,0.52)",
          badgeText: "#fca5a5",
          overlay: "rgba(10,6,8,0.46)",
          render: () => `
            <svg viewBox="0 0 600 420" preserveAspectRatio="none" class="w-full h-full">
              <rect width="600" height="420" fill="#eceae6"/>
              <circle cx="300" cy="145" r="78" fill="#dc2626"/>
              <path d="M0 320 L150 185 L270 275 L410 155 L600 310 L600 420 L0 420 Z" fill="#374151"/>
              <path d="M0 365 L190 250 L330 330 L480 230 L600 340 L600 420 L0 420 Z" fill="#111827"/>
            </svg>`
        },
        {
          id: "split-duo-crimson-halo",
          textColor: "#14070a",
          badgeBg: "rgba(255,255,255,0.85)",
          badgeText: "#6d011a",
          overlay: "rgba(255,250,248,0.58)",
          render: () => `
            <svg viewBox="0 0 600 420" preserveAspectRatio="none" class="w-full h-full">
              <rect width="600" height="420" fill="#f5efe6"/>
              <circle cx="300" cy="205" r="135" fill="#dc2626" fill-opacity="0.88"/>
              <path d="M300 75 C245 75 210 120 210 185 C210 250 255 310 300 360 Z" fill="#111111"/>
              <path d="M300 75 C355 75 390 120 390 185 C390 250 345 310 300 360 Z" fill="#ffffff" stroke="#111111" stroke-width="2"/>
            </svg>`
        },
        {
          id: "crimson-stone-profile",
          textColor: "#ffffff",
          badgeBg: "rgba(0,0,0,0.55)",
          badgeText: "#fecaca",
          overlay: "rgba(24,4,8,0.48)",
          render: () => `
            <svg viewBox="0 0 600 420" preserveAspectRatio="none" class="w-full h-full">
              <rect width="260" height="420" fill="#dc2626"/>
              <rect x="260" width="340" height="420" fill="#18181b"/>
              <ellipse cx="365" cy="210" rx="135" ry="175" fill="#27272a"/>
              <path d="M235 285 L370 255 L375 295 L235 320 Z" fill="#991b1b" fill-opacity="0.72"/>
            </svg>`
        }
      ];

      // =====================================================================
      // 7. DOM REFERENCES
      // =====================================================================
      const appRoot = document.getElementById("appRoot");
      const welcomeScreen = document.getElementById("welcomeScreen");
      const updatesScreen = document.getElementById("updatesScreen");
      const pricingScreen = document.getElementById("pricingScreen");
      const messagesContainer = document.getElementById("messagesContainer");
      const promptDock = document.getElementById("promptDock");
      const heroHeader = document.getElementById("heroHeader");
      const textarea = document.getElementById("promptTextarea");
      const sendBtn = document.getElementById("sendBtn");
      const sendIcon = document.getElementById("sendIcon");
      const loadingSpinner = document.getElementById("loadingSpinner");
      const attachBtn = document.getElementById("attachBtn");
      const realFileInput = document.getElementById("realFileInput");
      const attachmentsRow = document.getElementById("attachmentsRow");
      const commandToggleBtn = document.getElementById("commandToggleBtn");
      const commandPalette = document.getElementById("commandPalette");
      const commandList = document.getElementById("commandList");
      const langToggleBtn = document.getElementById("langToggleBtn");
      const themeToggleBtn = document.getElementById("themeToggleBtn");
      const newChatBtn = document.getElementById("newChatBtn");
      const tierSelect = document.getElementById("tierSelect");

      // =====================================================================
      // 8. SECTION NAVIGATION (Welcome / Updates / Pricing / Chat)
      // =====================================================================
      function setActiveSection(section) {
        state.activeSection = section;
        document.getElementById("betaBackToChat").hidden = section === "chat";
        welcomeScreen.classList.toggle("hidden", section !== "welcome");
        updatesScreen.classList.toggle("hidden", section !== "updates");
        pricingScreen.classList.toggle("hidden", section !== "pricing");
        const showChat = section === "chat" && state.messages.length > 0;
        messagesContainer.classList.toggle("hidden", !showChat);
        heroHeader.classList.toggle("hidden", showChat);

        if (showChat) {
          promptDock.classList.remove("flex-1", "justify-center");
          promptDock.classList.add("justify-end", "pt-2", "pb-4");
        } else {
          promptDock.classList.add("flex-1", "justify-center");
          promptDock.classList.remove("justify-end", "pt-2", "pb-4");
        }
      }

      const settingsDialog = document.getElementById("betaSettings");
      const settingsButton = document.getElementById("betaOpenSettings");
      settingsButton.addEventListener("click", () => settingsDialog.showModal());
      document.getElementById("betaCloseSettings").addEventListener("click", () => settingsDialog.close());
      document.getElementById("betaBackToChat").addEventListener("click", () => setActiveSection("chat"));
      settingsDialog.addEventListener("click", (e) => { if (e.target === settingsDialog) {
        const r = settingsDialog.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) settingsDialog.close();
      } });
      document.getElementById("betaGoogleSignIn").addEventListener("click", () => {
        settingsDialog.close();
        if (window.kinoOpenSignIn) window.kinoOpenSignIn(false, false);
      });
      settingsDialog.querySelectorAll("#brandHomeBtn,#welcomeViewBtn,#updatesViewBtn,#pricingViewBtn,#kbHistoryBtn,#newChatBtn,.test-mode-btn").forEach((b) => b.addEventListener("click", () => settingsDialog.close(), {capture:true}));
      document.getElementById("brandHomeBtn").addEventListener("click", () => setActiveSection("welcome"));
      document.getElementById("welcomeViewBtn").addEventListener("click", () => setActiveSection("welcome"));
      document.getElementById("updatesViewBtn").addEventListener("click", () => setActiveSection("updates"));
      document.getElementById("backFromUpdatesBtn").addEventListener("click", () => setActiveSection("chat"));
      document.getElementById("pricingViewBtn").addEventListener("click", () => setActiveSection("pricing"));

      // =====================================================================
      // 9. THEME & LANGUAGE CONTROLS (Fixed Burgundy/Red Identity)
      // =====================================================================
      function applyTheme() {
        document.documentElement.setAttribute("data-theme", state.theme);
        const isDark = state.theme === "dark";
        const ICON_MOON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>', ICON_SUN = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
        document.getElementById("themeIcon").innerHTML = isDark ? ICON_SUN : ICON_MOON;
        document.getElementById("themeBtnLabel").textContent = isDark
          ? (state.lang === "ar" ? "أبيض" : "Light")
          : (state.lang === "ar" ? "داكن" : "Dark");
        document.getElementById("themeBadge").textContent = isDark
          ? (state.lang === "ar" ? "أسود وعنابي ثابت" : "Black & Fixed Burgundy")
          : (state.lang === "ar" ? "أبيض وعنابي ثابت" : "White & Fixed Burgundy");
        renderVitraPricing();
      }

      themeToggleBtn.addEventListener("click", () => {
        state.theme = state.theme === "light" ? "dark" : "light";
        applyTheme();
      });

      function applyLanguage() {
        const copy = UI_COPY[state.lang];
        document.documentElement.lang = state.lang;
        document.documentElement.dir = copy.dir;

        langToggleBtn.textContent = copy.langBtn;
        document.getElementById("newThreadLabel").textContent = copy.newThread;
        document.getElementById("heroPillText").textContent = copy.heroPill;
        document.getElementById("heroTitle").textContent = copy.heroTitle;
        document.getElementById("heroSubtitle").innerHTML = copy.heroSubtitle;
        textarea.placeholder = copy.placeholder;
        document.getElementById("paletteTitle").textContent = copy.paletteTitle;
        document.getElementById("paletteHint").textContent = copy.paletteHint;
        document.getElementById("enterHint").innerHTML = copy.enterHint;

        const userName = state.lang === "ar" ? state.user.nameAr : state.user.nameEn;
        document.getElementById("welcomeGreetingMessage").textContent = copy.welcomeText(userName);

        renderUserAvatars();
        updateDateTimeDisplays();
        renderVitraPricing();
        if (state.paletteOpen) renderCommandPalette();
      }

      langToggleBtn.addEventListener("click", () => {
        state.lang = state.lang === "ar" ? "en" : "ar";
        applyLanguage();
      });

      tierSelect.addEventListener("change", (e) => {
        state.tier = e.target.value;
        renderUserAvatars();
      });

      // =====================================================================
      // 10. VITRA PRICING COMPONENT (Integrated Settings + Tier Selection)
      // =====================================================================
      const vitraSettings = {
        defaultYearly: false,
        tilt: 11,
        water: true,
        currency: "$",
        ctaLabel: "اختيار تجريبي (مش شراء)"
      };
      let isYearlyBilling = vitraSettings.defaultYearly;

      function renderVitraPricing() {
        if (window.kinoRenderPlans) { window.kinoRenderPlans(document.getElementById("vitraPricingMount"), isYearlyBilling); return; }
        document.getElementById("vitraPricingMount").innerHTML = '<p class="p-4 text-xs">جاري تحميل الباقات…</p>';
        return;
      }
      /* الطريقة القديمة اتشالت: البطاقات بقت بتترسم من الـ API الحقيقي في engine.js */
      function renderVitraPricingLegacy() {

        const mount = document.getElementById("vitraPricingMount");
        if (!mount) return;
        const plans = [
          { id: "free", name: "Free", monthly: 0, yearly: 0, descAr: "بدء سريع بدون شارة توثيق", descEn: "Starter tier with no badge", perks: ["Kino AI access", "Standard modes"] },
          { id: "plus", name: "Plus", monthly: 9, yearly: 7, descAr: "علامة توثيق سوداء على الصورة", descEn: "Black verification badge", perks: ["Black badge", "Priority speed"] },
          { id: "pro", name: "Pro", monthly: 19, yearly: 15, descAr: "علامة توثيق زرقاء على الصورة", descEn: "Blue verification badge", perks: ["Blue badge", "Code & statue studio"] },
          { id: "max", name: "Max", monthly: 39, yearly: 31, descAr: "علامة توثيق ذهبية على الصورة", descEn: "Gold verification badge", perks: ["Gold badge", "Full workspace power"] }
        ];

        mount.innerHTML = `
          <div class="rounded-3xl border p-6 sm:p-8 shadow-xl" style="background: ${vitraSettings.water ? "var(--glass-bg)" : "var(--bg-card)"}; border-color: var(--border-subtle); backdrop-filter: blur(18px);">
            <div class="flex flex-wrap items-center justify-between gap-4 mb-6">
              <div>
                <span class="text-xs font-bold px-3 py-1 rounded-full bg-[#6d011a]/15 text-[#6d011a]">نموذج تجريبي · VitraPricing</span>
                <h2 class="text-2xl sm:text-3xl font-black mt-2 text-[#6d011a]">باقات اشتراك Kino</h2>
              </div>
              <div class="inline-flex items-center gap-2 p-1 rounded-xl border" style="border-color: var(--border-subtle);">
                <button id="billingMonthlyBtn" type="button" class="px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${!isYearlyBilling ? "bg-[#6d011a] text-white" : ""}">Monthly</button>
                <button id="billingYearlyBtn" type="button" class="px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${isYearlyBilling ? "bg-[#6d011a] text-white" : ""}">Yearly (-20%)</button>
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              ${plans.map((p) => {
                const price = isYearlyBilling ? p.yearly : p.monthly;
                const active = state.tier === p.id;
                return `
                  <div class="rounded-2xl border p-5 flex flex-col justify-between transition-transform duration-300 hover:-translate-y-1" style="border-color: ${active ? "#6d011a" : "var(--border-subtle)"}; background-color: var(--bg-base); transform: perspective(900px) rotateY(${state.lang === "ar" ? -vitraSettings.tilt * 0.25 : vitraSettings.tilt * 0.25}deg);">
                    <div>
                      <div class="flex items-center justify-between">
                        <span class="text-lg font-extrabold text-[#6d011a]">${p.name}</span>
                        <span class="text-[11px] font-bold px-2 py-0.5 rounded bg-[#6d011a]/10 text-[#6d011a]">${active ? "Active" : p.id.toUpperCase()}</span>
                      </div>
                      <div class="mt-3 flex items-baseline gap-2 flex-wrap"><span class="text-3xl font-black">${vitraSettings.currency}${price}</span><span class="text-xs font-normal opacity-70">/mo</span><span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#6d011a]/10 text-[#6d011a]">سعر تجريبي</span></div>
                      <p class="text-xs mt-2 opacity-80">${state.lang === "ar" ? p.descAr : p.descEn}</p>
                      <ul class="mt-4 space-y-1.5 text-xs">
                        ${p.perks.map((item) => `<li>• ${item}</li>`).join("")}
                      </ul>
                    </div>
                    <button type="button" data-select-tier="${p.id}" class="select-tier-btn mt-5 w-full py-2.5 rounded-xl text-xs font-extrabold text-white transition cursor-pointer ${active ? "bg-[#6d011a]" : "bg-[#8b1538] hover:bg-[#6d011a]"}">
                      ${active ? "مختار تجريبيًا ✓" : vitraSettings.ctaLabel}
                    </button>
                  </div>
                `;
              }).join("")}
            </div>
            <p class="mt-5 text-[11px] leading-relaxed font-semibold text-[#8b1538]">
              الأسعار والأسماء دي محاكاة للتصميم مش باقات كينو الحقيقية، ومفيش أي دفع هنا.
              باقات كينو الفعلية: كينو بلس 75 ج.م، برو 225 ج.م، ماكس 750 ج.م في الشهر (سنوي بخصم 15%)، والتفعيل يدوي بعد التحويل.
            </p>
          </div>
        `;

        document.getElementById("billingMonthlyBtn")?.addEventListener("click", () => { isYearlyBilling = false; renderVitraPricing(); });
        document.getElementById("billingYearlyBtn")?.addEventListener("click", () => { isYearlyBilling = true; renderVitraPricing(); });
        document.querySelectorAll(".select-tier-btn").forEach((btn) => {
          btn.addEventListener("click", () => {
            state.tier = btn.getAttribute("data-select-tier");
            tierSelect.value = state.tier;
            renderUserAvatars();
            renderVitraPricing();
          });
        });
      }

      // =====================================================================
      // 11. SLASH COMMAND PALETTE & ATTACHMENTS & INPUT BAR
      // =====================================================================
      function autoResizeTextarea() {
        textarea.style.height = "auto";
        textarea.style.height = Math.min(textarea.scrollHeight, 210) + "px";
      }

      function updateSendButtonState() {
        const hasText = textarea.value.trim().length > 0;
        const hasFiles = state.attachments.length > 0;
        const canSend = (hasText || hasFiles) && !state.isSending;

        sendBtn.disabled = !canSend;
        if (canSend) {
          sendBtn.className = "p-2.5 rounded-xl burgundy-send-active transition-all duration-200 flex items-center justify-center cursor-pointer";
        } else {
          sendBtn.className = "p-2.5 rounded-xl bg-[#6d011a]/15 text-[#6d011a]/40 border border-[#6d011a]/15 transition-all duration-200 flex items-center justify-center cursor-not-allowed";
        }

        sendIcon.classList.toggle("hidden", state.isSending);
        loadingSpinner.classList.toggle("hidden", !state.isSending);
      }

      function detectSlashQuery(val) {
        const trimmedStart = val.trimStart();
        if (!trimmedStart.startsWith("/")) return null;
        const firstToken = trimmedStart.split(/\s+/)[0];
        if (trimmedStart.includes(" ") && firstToken.length > 1) return null;
        return firstToken.toLowerCase();
      }

      function renderCommandPalette() {
        const query = detectSlashQuery(textarea.value);
        const filterStr = query && query !== "/" ? query : "";
        state.filteredCommands = COMMANDS.filter(
          (cmd) => cmd.prefix.toLowerCase().startsWith(filterStr) || cmd.titleEn.toLowerCase().includes(filterStr.replace("/", ""))
        );

        if (state.activeCommandIndex >= state.filteredCommands.length) {
          state.activeCommandIndex = 0;
        }

        if (state.filteredCommands.length === 0) {
          commandList.innerHTML = `<div class="px-3.5 py-4 text-center text-xs opacity-70">${UI_COPY[state.lang].noCommands}</div>`;
          return;
        }

        commandList.innerHTML = state.filteredCommands
          .map((cmd, idx) => {
            const isSelected = idx === state.activeCommandIndex;
            const title = state.lang === "ar" ? cmd.titleAr : cmd.titleEn;
            const desc = state.lang === "ar" ? cmd.descAr : cmd.descEn;
            return `
              <button type="button" role="option" aria-selected="${isSelected}" data-cmd-index="${idx}"
                class="w-full text-start px-3.5 py-2.5 rounded-xl flex items-start justify-between gap-3 transition cursor-pointer ${isSelected ? "bg-[#6d011a] text-white" : "hover:bg-[#6d011a]/10"}">
                <div>
                  <div class="flex items-center gap-2">
                    <span class="font-mono text-xs font-bold px-2 py-0.5 rounded ${isSelected ? "bg-white/20 text-white" : "bg-[#6d011a]/15 text-[#6d011a]"}">${cmd.prefix}</span>
                    <span class="text-xs sm:text-sm font-bold">${title}</span>
                  </div>
                  <p class="text-[11px] mt-1 ${isSelected ? "text-white/85" : "opacity-75"}">${desc}</p>
                </div>
                <span class="text-[10px] font-mono mt-1 ${isSelected ? "text-white/80" : "opacity-50"}">↵</span>
              </button>
            `;
          })
          .join("");

        commandList.querySelectorAll("[data-cmd-index]").forEach((el) => {
          el.addEventListener("click", () => selectCommand(Number(el.getAttribute("data-cmd-index"))));
        });
      }

      function openCommandPalette() {
        state.paletteOpen = true;
        state.activeCommandIndex = 0;
        renderCommandPalette();
        commandPalette.classList.remove("hidden");
      }

      function closeCommandPalette() {
        state.paletteOpen = false;
        commandPalette.classList.add("hidden");
      }

      function selectCommand(index) {
        const cmd = state.filteredCommands[index];
        if (!cmd) return;
        textarea.value = (state.lang === "ar" ? cmd.templateAr : cmd.templateEn) + " ";
        autoResizeTextarea();
        updateSendButtonState();
        closeCommandPalette();
        textarea.focus();
      }

      textarea.addEventListener("input", () => {
        autoResizeTextarea();
        updateSendButtonState();
        const slashQuery = detectSlashQuery(textarea.value);
        if (slashQuery !== null) openCommandPalette();
        else closeCommandPalette();
      });

      commandToggleBtn.addEventListener("click", () => {
        if (state.paletteOpen) {
          closeCommandPalette();
        } else {
          if (!textarea.value.trim().startsWith("/")) {
            textarea.value = textarea.value ? "/ " + textarea.value : "/";
            autoResizeTextarea();
            updateSendButtonState();
          }
          openCommandPalette();
          textarea.focus();
        }
      });

      function formatFileSize(bytes) {
        if (!bytes || bytes < 1024) return (bytes || 0) + " B";
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
        return (bytes / (1024 * 1024)).toFixed(1) + " MB";
      }

      function renderAttachments() {
        if (state.attachments.length === 0) {
          attachmentsRow.classList.add("hidden");
          attachmentsRow.innerHTML = "";
          return;
        }
        attachmentsRow.classList.remove("hidden");
        attachmentsRow.classList.add("flex");
        attachmentsRow.innerHTML = state.attachments
          .map((file, idx) => `
            <div class="inline-flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-full bg-[#6d011a]/10 border border-[#6d011a]/25 text-xs font-medium text-[#6d011a]">
              <span class="truncate max-w-[170px]" title="${file.name}">${file.name}</span>
              <span class="text-[10px] opacity-75 font-mono">(${formatFileSize(file.size)})</span>
              <button type="button" data-remove-file="${idx}" class="w-4 h-4 rounded-full bg-[#6d011a]/15 hover:bg-[#6d011a] hover:text-white flex items-center justify-center text-[11px] font-bold transition cursor-pointer">×</button>
            </div>
          `)
          .join("");

        attachmentsRow.querySelectorAll("[data-remove-file]").forEach((btn) => {
          btn.addEventListener("click", () => {
            state.attachments.splice(Number(btn.getAttribute("data-remove-file")), 1);
            renderAttachments();
            updateSendButtonState();
          });
        });
      }

      attachBtn.addEventListener("click", () => realFileInput.click());
      realFileInput.addEventListener("change", (e) => {
        if (!e.target.files) return;
        Array.from(e.target.files).forEach((f) => state.attachments.push({ name: f.name, size: f.size }));
        /* clear after this event finishes: the engine's own change listener still needs the File objects */
        setTimeout(() => { realFileInput.value = ""; }, 0);
        renderAttachments();
        updateSendButtonState();
      });

      // =====================================================================
      // 12. FOUR RESPONSE MODES GENERATOR & RENDERER
      // =====================================================================
      function classifyPromptMode(promptText, forcedMode) {
        if (forcedMode) return forcedMode;
        const lower = promptText.toLowerCase();
        if (lower.startsWith("/clone") || lower.startsWith("/figma") || lower.startsWith("/page") || lower.startsWith("/improve") || /كود|برمجة|code|html|js|css|python|function|دالة/.test(lower)) {
          return "code";
        }
        if (/صورة حمراء|برج|معلم|عمارة|tower|monument|architecture|red filter/.test(lower)) {
          return "red-full";
        }
        if (/من هو|معلومات عن|سقراط|تاريخ|شخصية|بحث|who is|history|info|about/.test(lower)) {
          return "info";
        }
        return "casual";
      }

      function buildResponsePayload(promptText, forcedMode) {
        const mode = classifyPromptMode(promptText, forcedMode);

        if (mode === "info") {
          return {
            mode: "info",
            category: "شخصيات قبل الميلاد",
            era: "القرن الخامس ق.م",
            nameAr: "سقراط",
            nameEn: "Socrates",
            meta: "يُقدّر تاريخ وفاته بـ 399 ق.م",
            summary: `بحث عن: "${promptText}" — يُعدّ سقراط من أبرز مؤسسي الفلسفة الغربية، واشتهر بمنهجه التساؤلي القائم على الحوار والبحث عن الحقيقة والفضيلة.`,
            paragraphs: [
              "أكد سقراط أن الفضيلة هي أقيم ما يملكه الإنسان، وأن الحياة المثالية هي تلك التي تنقضي في البحث الواعي عن الخير والحق.",
              "دعا إلى الاهتمام بنقاء النفس وتطوير الذات أولاً قبل السعي وراء الثروة المادية أو المناصب، وتعزيز الصداقة والمجتمع الحقيقي."
            ],
            sources: [
              { label: "موسوعة الفلسفة الكلاسيكية — سقراط والمنهج الجدلي", url: "https://example.org/socrates-philosophy" },
              { label: "أرشيف التاريخ اليوناني — القرن الخامس قبل الميلاد", url: "https://example.org/greek-history-5bc" },
              { label: "دراسات الحوار الفلسفي والفضيلة", url: "https://example.org/virtue-dialogue" }
            ]
          };
        }

        if (mode === "red-full") {
          return {
            mode: "red-full",
            title: "برج بيزا المائل — Pisa Tower",
            subtitle: "معلم معماري تاريخي بالفلتر الأحمر الدرامي",
            details: [
              "الموقع: مدينة بيزا في إقليم توسكانا بإيطاليا.",
              "السبب الهندسي للميل: هبوط التربة الطينية الرخوة أسفل الأساسات منذ مراحل البناء الأولى.",
              "المعالجة المعمارية: أعمال تثبيت وتوازن هندسية دقيقة حافظت على استقراره مع بقاء ميله المميز."
            ],
            sources: [
              { label: "تقرير الهندسة المعمارية لبرج بيزا", url: "https://example.org/pisa-tower-engineering" },
              { label: "السجل التاريخي لتوسكانا", url: "https://example.org/tuscany-heritage" }
            ]
          };
        }

        if (mode === "code") {
          return {
            mode: "code",
            posterTitle: "Kino Code Engine.",
            posterSub: "STATUE ROTATION: 4–7s",
            codeSnippet: `// Kino Dynamic Interface Controller
export function scheduleStatueRotation(onRotate) {
  let index = 0;
  function nextDelayMs() {
    return Math.floor(Math.random() * 3000) + 4000; // 4s - 7s
  }
  function step() {
    index = (index + 1) % 6;
    onRotate(index);
    setTimeout(step, nextDelayMs());
  }
  setTimeout(step, nextDelayMs());
}`
          };
        }

        // Mode 4: Casual / General Question with Artistic Background & Dynamic Contrast
        const bgIndex = state.messages.length % CASUAL_BACKGROUNDS.length;
        return {
          mode: "casual",
          bgIndex,
          reply: `إجابة سريعة ومباشرة على سؤالك (${promptText}):\nتم اختيار خلفية فنية متناغمة تلقائياً مع ضبط لون النص وتباينه ليبقى واضحاً ومقروءاً بسهولة في كل الأحوال.`
        };
      }

      // Active timers for rotating statues in Mode 3
      const statueIntervals = [];

      function startStatueRotation(imgContainerEl, labelEl) {
        let currentIdx = 0;
        function updateStatue() {
          const item = STATUE_CHARACTERS[currentIdx];
          imgContainerEl.style.opacity = "0";
          setTimeout(() => {
            imgContainerEl.innerHTML = item.svg;
            if (labelEl) labelEl.textContent = item.label;
            imgContainerEl.style.opacity = "1";
          }, 180);
          currentIdx = (currentIdx + 1) % STATUE_CHARACTERS.length;
        }

        function scheduleNext() {
          // Random interval strictly between 4000ms (4s) and 7000ms (7s)
          const delay = Math.floor(Math.random() * 3001) + 4000;
          const timerId = setTimeout(() => {
            updateStatue();
            scheduleNext();
          }, delay);
          statueIntervals.push(timerId);
        }

        scheduleNext();
      }

      // Sources Modal Handler
      const sourcesModal = document.getElementById("sourcesModal");
      document.getElementById("closeSourcesModalBtn").addEventListener("click", () => sourcesModal.classList.add("hidden"));
      sourcesModal.addEventListener("click", (e) => {
        if (e.target === sourcesModal) sourcesModal.classList.add("hidden");
      });

      function openSourcesModal(title, sources) {
        document.getElementById("sourcesModalTitle").textContent = `مصادر تجريبية (وهمية): ${title}`;
        document.getElementById("sourcesModalList").innerHTML = sources
          .map((s, i) => `
            <div class="block p-3 rounded-xl border" style="border-color: var(--border-subtle); background-color: var(--bg-base);">
              <div class="flex items-center justify-between gap-2">
                <div class="text-xs font-bold text-[#6d011a]">[${i + 1}] ${s.label}</div>
                <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#6d011a]/10 text-[#6d011a] shrink-0">مصدر وهمي · للعرض</span>
              </div>
              <div class="text-[11px] opacity-70 font-mono truncate mt-0.5" dir="ltr">${s.url} — رابط مش حقيقي</div>
            </div>
          `)
          .join("");
        sourcesModal.classList.remove("hidden");
      }

      const chatEscape = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
      function renderMessages() {
        const hasMsgs = state.messages.length > 0;
        setActiveSection(state.activeSection);
        newChatBtn.classList.toggle("hidden", !hasMsgs);
        newChatBtn.classList.toggle("flex", hasMsgs);
        newChatBtn.disabled = state.isSending;

        if (!hasMsgs) {
          messagesContainer.innerHTML = "";
          return;
        }

        messagesContainer.innerHTML = state.messages
          .map((msg) => {
            if (msg.role === "user") {
              if (!String(msg.text || "").trim() && !(msg.files && msg.files.length)) return "";
              const filesHtml = msg.files && msg.files.length > 0
                ? `<div class="mt-2 flex flex-wrap gap-1.5">${msg.files.map((f) => `<span class="px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-mono">${chatEscape(f.name)}</span>`).join("")}</div>`
                : "";
              return `
                <div class="kb-user-row animate-fade-up">
                  <div class="kb-user-bubble" style="background: linear-gradient(135deg, #6d011a 0%, #8b1538 100%);">
                    <div class="text-sm sm:text-[15px] leading-relaxed whitespace-pre-wrap">${chatEscape(msg.text)}</div>
                    ${filesHtml}
                  </div>
                </div>
              `;
            }

            if (msg.real) {
              const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
              if (window.KinoDesign) {
                let html = window.KinoDesign.answerHtml(msg) || "";
                if (msg.real.skill) html = `<div class="kino-skill-chip">⚡ مهارة: ${esc(msg.real.skill.name)}</div>` + html;
                if (msg.real.artifacts && msg.real.artifacts.length) html += `<div class="kino-files" data-kino-artifacts="${msg.id}"></div>`;
                return html;
              }
              const paras = String(msg.real.text || "")
                .split(/\n{2,}/)
                .filter((x) => x.trim())
                .map((par) => `<p>${esc(par).replace(/\n/g, "<br>")}</p>`)
                .join("");
              const srcBtn = (msg.real.sources && msg.real.sources.length)
                ? `<button type="button" data-real-sources="${msg.id}" class="text-[11px] font-bold text-[#8b1538] underline decoration-[#8b1538]/40 underline-offset-2">المصادر (${msg.real.sources.length})</button>`
                : "";
              return `
                <div class="animate-fade-up info-card-surface rounded-3xl p-5 sm:p-7 shadow-xl" data-msg-id="${msg.id}">
                  <div class="info-card-corner-tr"></div>
                  <div class="info-card-corner-bl"></div>
                  <div class="relative z-10 flex items-center justify-between gap-2 mb-3">
                    <div class="text-xs font-extrabold text-[#8b1538]">Kino${msg.real.model ? " · " + esc(msg.real.model) : ""}${msg.real.partial ? " · بيكتب..." : ""}</div>
                    ${srcBtn}
                  </div>
                  ${msg.real.skill ? `<div class="kino-skill-chip">⚡ مهارة: ${esc(msg.real.skill.name)}</div>` : ""}
                  <div class="relative z-10 space-y-3 text-sm sm:text-[15px] leading-relaxed font-semibold text-[#18070c]">${paras || '<p class="opacity-60">…</p>'}</div>
                  ${(msg.real.artifacts && msg.real.artifacts.length) ? `<div class="kino-files" data-kino-artifacts="${msg.id}"></div>` : ""}
                </div>
              `;
            }

            if (msg.isThinking) {
              return `
                <div class="flex justify-start animate-fade-up">
                  <div class="rounded-2xl border px-4 py-3 flex items-center gap-3 shadow-sm" style="background-color: var(--glass-bg); border-color: var(--border-subtle);">
                    <span class="text-xs font-semibold text-[#6d011a]">${UI_COPY[state.lang].thinkingLabel}</span>
                    <div class="flex items-center gap-1">
                      <span class="thinking-dot w-2 h-2 rounded-full bg-[#6d011a]"></span>
                      <span class="thinking-dot w-2 h-2 rounded-full bg-[#8b1538]"></span>
                      <span class="thinking-dot w-2 h-2 rounded-full bg-[#b91c1c]"></span>
                    </div>
                  </div>
                </div>
              `;
            }

            const d = msg.payload;
            if (!d) return "";

            // MODE 1: Informative White Card with Burgundy Angles + Clickable Name for Sources
            if (d.mode === "info") {
              return `
                <div class="animate-fade-up info-card-surface rounded-3xl p-5 sm:p-7 shadow-xl" data-msg-id="${msg.id}">
                  <div class="info-card-corner-tr"></div>
                  <div class="info-card-corner-bl"></div>

                  <div class="relative z-10 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div class="space-y-1">
                      <div class="text-xs font-extrabold text-[#8b1538]">${d.category}</div>
                      <div class="text-xs font-bold text-[#3f111d]">${d.era}</div>
                      <div class="pt-1 flex flex-wrap items-baseline gap-3">
                        <button type="button" data-open-sources="${msg.id}" class="open-sources-btn text-2xl sm:text-4xl font-black text-[#120408] hover:text-[#8b1538] underline decoration-[#8b1538]/40 underline-offset-4 transition cursor-pointer" title="اضغط لعرض المصادر">
                          ${d.nameAr}
                        </button>
                        <button type="button" data-open-sources="${msg.id}" class="open-sources-btn font-editorial italic text-xl sm:text-3xl font-bold text-[#120408] hover:text-[#8b1538] transition cursor-pointer">
                          ${d.nameEn}
                        </button>
                      </div>
                      <div class="text-xs sm:text-sm font-bold text-[#2b0c14]">${d.meta}</div>
                      <div class="text-[11px] font-semibold text-[#8b1538]">↑ اضغط على الاسم لعرض المصادر</div>
                    </div>

                    <!-- Portrait / Entity Box -->
                    <div class="w-24 h-28 sm:w-28 sm:h-32 rounded-xl overflow-hidden border-2 border-[#6d011a]/25 shadow-md bg-[#1c1917] shrink-0 flex items-center justify-center">
                      <svg viewBox="0 0 120 140" class="w-full h-full" fill="none">
                        <rect width="120" height="140" fill="#292524"/>
                        <circle cx="60" cy="54" r="24" fill="#d6d3d1"/>
                        <path d="M24 128c5-24 18-38 36-38s31 14 36 38" fill="#a8a29e"/>
                        <path d="M48 48c8-4 16-4 24 0" stroke="#44403c" stroke-width="2"/>
                      </svg>
                    </div>
                  </div>

                  <div class="relative z-10 mt-5 space-y-3 text-sm sm:text-[15px] leading-relaxed font-semibold text-[#18070c]">
                    <p>${d.summary}</p>
                    ${d.paragraphs.map((p) => `<p>${p}</p>`).join("")}
                  </div>
                </div>
              `;
            }

            // MODE 2: Full-Screen Red Duotone Image + Name First + Ordered Details + Clickable Name
            if (d.mode === "red-full") {
              return `
                <div class="animate-fade-up relative rounded-3xl overflow-hidden min-h-[380px] shadow-2xl border border-[#6d011a]/40 flex flex-col justify-between p-5 sm:p-7 text-white" data-msg-id="${msg.id}">
                  <!-- Red Duotone Architectural Tower Backdrop -->
                  <div class="pointer-events-none absolute inset-0 red-duotone-filter" aria-hidden="true">
                    <svg viewBox="0 0 600 500" preserveAspectRatio="xMidYMid slice" class="w-full h-full">
                      <rect width="600" height="500" fill="#52525b"/>
                      <g transform="translate(300, 290) rotate(-6)">
                        <rect x="-82" y="-175" width="164" height="310" rx="8" fill="#a1a1aa" stroke="#27272a" stroke-width="4"/>
                        <line x1="-82" y1="-120" x2="82" y2="-120" stroke="#27272a" stroke-width="5"/>
                        <line x1="-82" y1="-65" x2="82" y2="-65" stroke="#27272a" stroke-width="5"/>
                        <line x1="-82" y1="-10" x2="82" y2="-10" stroke="#27272a" stroke-width="5"/>
                        <line x1="-82" y1="45" x2="82" y2="45" stroke="#27272a" stroke-width="5"/>
                      </g>
                    </svg>
                  </div>
                  <div class="pointer-events-none absolute inset-0 red-duotone-tint" aria-hidden="true"></div>

                  <div class="relative z-10 space-y-3">
                    <button type="button" data-open-sources="${msg.id}" class="open-sources-btn text-2xl sm:text-4xl font-black text-white hover:text-[#fecaca] underline decoration-white/50 underline-offset-4 transition cursor-pointer">
                      ${d.title}
                    </button>
                    <p class="text-xs sm:text-sm font-bold text-[#fecaca]">${d.subtitle} (اضغط على الاسم للمصادر)</p>

                    <ol class="mt-3 space-y-2 text-sm sm:text-[15px] font-medium bg-black/45 backdrop-blur-sm p-4 rounded-2xl border border-white/15 list-decimal list-inside">
                      ${d.details.map((item) => `<li>${item}</li>`).join("")}
                    </ol>
                  </div>
                </div>
              `;
            }

            // MODE 3: Code Generation Poster with Rotating Statues (Every 4-7s)
            if (d.mode === "code") {
              return `
                <div class="animate-fade-up code-poster-canvas rounded-3xl p-5 sm:p-7 shadow-xl" data-msg-id="${msg.id}">
                  <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] font-extrabold tracking-wider uppercase text-[#1c1917] pb-3 border-b border-black/10">
                    <span>KINO<span class="text-[#b91c1c]">.</span> STUDIO</span>
                    <span>CODE / ROTATION (4–7s)</span>
                  </div>

                  <div class="mt-4 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                    <!-- Left/Start: Red Halo + Scarf + Background-Free Rotating Statue -->
                    <div class="md:col-span-5 relative flex flex-col items-center justify-center min-h-[250px]">
                      <div class="w-44 h-44 rounded-full bg-[#991b1b] shadow-inner flex items-center justify-center relative">
                        <div data-statue-slot="${msg.id}" class="statue-cutout-clean w-48 h-56 flex items-center justify-center">
                          ${STATUE_CHARACTERS[0].svg}
                        </div>
                      </div>
                      <!-- Flowing Red Scarf Accent -->
                      <div class="w-44 h-4 rounded-full bg-gradient-to-r from-[#7f1d1d] via-[#b91c1c] to-[#ef4444] -mt-3 shadow-md"></div>
                      <span data-statue-label="${msg.id}" class="mt-2 text-[11px] font-bold text-[#6d011a]">${STATUE_CHARACTERS[0].label}</span>
                    </div>

                    <!-- Right/End: Code Placed Where Poster Headline/Text Sits -->
                    <div class="md:col-span-7 space-y-2.5">
                      <h3 class="font-editorial text-2xl sm:text-3xl font-bold text-[#18181b]">
                        ${d.posterTitle}
                      </h3>
                      <p class="text-[11px] font-extrabold tracking-widest text-[#991b1b]">${d.posterSub}</p>
                      <pre class="font-mono-code text-xs sm:text-[13px] leading-relaxed p-4 rounded-2xl bg-[#18181b] text-[#f8fafc] overflow-x-auto shadow-inner border border-[#991b1b]/40"><code>${d.codeSnippet}</code></pre>
                    </div>
                  </div>
                </div>
              `;
            }

            // MODE 4: Casual Question with Artistic Background & Dynamic Contrast Text
            const bg = CASUAL_BACKGROUNDS[d.bgIndex % CASUAL_BACKGROUNDS.length];
            return `
              <div class="animate-fade-up relative rounded-3xl overflow-hidden min-h-[240px] shadow-xl border flex flex-col justify-between p-5 sm:p-7" style="border-color: var(--border-subtle);" data-msg-id="${msg.id}">
                <div class="pointer-events-none absolute inset-0" aria-hidden="true">${bg.render()}</div>
                <div class="pointer-events-none absolute inset-0" style="background: ${bg.overlay};" aria-hidden="true"></div>

                <div class="relative z-10 flex items-center justify-between gap-2">
                  <span class="px-3 py-1 rounded-full text-[11px] font-extrabold shadow-sm" style="background:${bg.badgeBg}; color:${bg.badgeText};">
                    وضع الأسئلة العامة · تباين تلقائي
                  </span>
                </div>

                <div class="relative z-10 mt-4 whitespace-pre-line text-sm sm:text-base font-bold leading-relaxed dynamic-contrast-text" style="color: ${bg.textColor};">
                  ${d.reply}
                </div>
              </div>
            `;
          })
          .join("");

        if (window.KinoDesign) window.KinoDesign.hydrate(messagesContainer);

        // Bind source modal triggers
        messagesContainer.querySelectorAll(".open-sources-btn").forEach((btn) => {
          btn.addEventListener("click", () => {
            const msgId = btn.getAttribute("data-open-sources");
            const target = state.messages.find((m) => m.id === msgId);
            if (target && target.payload && target.payload.sources) {
              openSourcesModal(target.payload.nameAr || target.payload.title, target.payload.sources);
            }
          });
        });

        // Start 4-7s rotation for Mode 3 code cards
        state.messages.forEach((msg) => {
          if (msg.payload && msg.payload.mode === "code") {
            const slot = messagesContainer.querySelector(`[data-statue-slot="${msg.id}"]`);
            const lbl = messagesContainer.querySelector(`[data-statue-label="${msg.id}"]`);
            if (slot) startStatueRotation(slot, lbl);
          }
        });

        if (window.KinoSkills) window.KinoSkills.mountArtifacts(messagesContainer);
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
      }

      function sendMessage(forcedMode) {
        const text = textarea.value.trim();
        const filesSnapshot = [...state.attachments];
        if ((!text && filesSnapshot.length === 0 && !forcedMode) || state.isSending) return;

        const effectivePrompt = text || (forcedMode === "code" ? "/page مولّد واجهة برمجية" : forcedMode === "red-full" ? "برج بيزا بالفلتر الأحمر" : forcedMode === "info" ? "من هو سقراط" : "سؤال عام سريع");

        closeCommandPalette();
        state.isSending = true;
        updateSendButtonState();

        state.activeSection = "chat";
        state.messages.push({
          simulated: !!forcedMode,
          id: "u_" + Date.now(),
          role: "user",
          text: effectivePrompt,
          files: filesSnapshot
        });

        textarea.value = "";
        state.attachments = [];
        autoResizeTextarea();
        renderAttachments();

        const thinkingId = "t_" + Date.now();
        state.messages.push({ id: thinkingId, role: "assistant", isThinking: true });
        renderMessages();

        if (forcedMode) {
          /* أزرار الاختبار: محاكاة مصممة للعرض بس، مالهاش علاقة بالسيرفر */
          setTimeout(() => {
            state.messages = state.messages.filter((m) => m.id !== thinkingId);
            state.messages.push({
              id: "a_" + Date.now(),
              role: "assistant",
              payload: buildResponsePayload(effectivePrompt, forcedMode)
            });
            state.isSending = false;
            updateSendButtonState();
            renderMessages();
          }, 650);
          return;
        }

        window.kinoAskReal(effectivePrompt, filesSnapshot, thinkingId)
          .then(() => { state.isSending = false; updateSendButtonState(); renderMessages(); })
          .catch(() => { state.isSending = false; updateSendButtonState(); renderMessages(); });
      }

      sendBtn.addEventListener("click", () => sendMessage());

      textarea.addEventListener("keydown", (e) => {
        if (state.paletteOpen) {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            state.activeCommandIndex = (state.activeCommandIndex + 1) % Math.max(state.filteredCommands.length, 1);
            renderCommandPalette();
            return;
          }
          if (e.key === "ArrowUp") {
            e.preventDefault();
            state.activeCommandIndex = (state.activeCommandIndex - 1 + Math.max(state.filteredCommands.length, 1)) % Math.max(state.filteredCommands.length, 1);
            renderCommandPalette();
            return;
          }
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (state.filteredCommands.length > 0) selectCommand(state.activeCommandIndex);
            return;
          }
          if (e.key === "Escape") {
            e.preventDefault();
            closeCommandPalette();
            return;
          }
        }

        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          sendMessage();
        }
      });

      document.addEventListener("click", (e) => {
        if (state.paletteOpen && !commandPalette.contains(e.target) && !commandToggleBtn.contains(e.target) && !textarea.contains(e.target)) {
          closeCommandPalette();
        }
      });

      newChatBtn.addEventListener("click", () => {
        statueIntervals.forEach((id) => clearTimeout(id));
        statueIntervals.length = 0;
        state.messages = [];
        renderMessages();
        setActiveSection("chat");
      });

      // Quick test buttons
      document.querySelectorAll(".test-mode-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const mode = btn.getAttribute("data-test-mode");
          sendMessage(mode);
        });
      });

      // =====================================================================
      // 13. INITIALIZATION
      // =====================================================================
      applyTheme();
      applyLanguage();
      renderAttachments();
      updateSendButtonState();
      setActiveSection("chat");
          /* المحرّك الخارجي بيشتغل على نفس الحالة والرسم */
      window.__kb = { state, renderMessages, updateSendButtonState, renderAttachments, autoResizeTextarea, textarea, sendBtn, messagesContainer, openSourcesModal, UI_COPY };

      /* خطافات لطبقة التصميم: نفس الحالة الحقيقية، مش نسخة تانية */
      window.kinoRerender = renderMessages;
      window.kinoSetSection = setActiveSection;
      window.kinoSetTier = function (t) { state.tier = t; renderUserAvatars(); };
      window.kinoRefreshAvatars = renderUserAvatars;
      window.kinoRefreshClock = updateDateTimeDisplays;
})();

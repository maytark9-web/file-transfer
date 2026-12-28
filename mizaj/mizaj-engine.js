/* مِزاج — محرّك ألوان Kino
   بيولّد باليتة متناسقة (زي Huemint)، بيطبّقها على أدوار الواجهة الخمسة
   (زي Realtime Colors)، وبيتحقق من التباين WCAG، وبيصدّر CSS + Tailwind. */
(function (root) {
  'use strict';
  function hex2rgb(h) {
    h = String(h).replace('#', '');
    if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function rgb2hex(r, g, b) {
    return '#' + [r, g, b].map(function (v) { return Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'); }).join('');
  }
  function rgb2hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), h = 0, s = 0, l = (mx + mn) / 2;
    if (mx !== mn) {
      var d = mx - mn;
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0));
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return [h, s * 100, l * 100];
  }
  function hsl2rgb(h, s, l) {
    h = ((h % 360) + 360) % 360; s /= 100; l /= 100;
    var c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2, r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
    return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
  }
  function hsl(h, s, l) { var c = hsl2rgb(h, s, l); return rgb2hex(c[0], c[1], c[2]); }
  function lum(hex) {
    var c = hex2rgb(hex).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) {
    var l1 = lum(a), l2 = lum(b);
    var hi = Math.max(l1, l2), lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
  }
  function shiftL(hex, dl) {
    var c = rgb2hsl.apply(null, hex2rgb(hex));
    return hsl(c[0], c[1], Math.max(0, Math.min(100, c[2] + dl)));
  }
  function withContrast(fg, bg, target) {
    var out = fg, dir = lum(bg) > 0.4 ? -1 : 1, guard = 0;
    while (contrast(out, bg) < target && guard++ < 40) {
      out = shiftL(out, dir * 3);
      var c = rgb2hsl.apply(null, hex2rgb(out));
      if (c[2] <= 2 || c[2] >= 98) break;
    }
    return out;
  }

  var CONTEXTS = {
    brand: { s: [45, 80], l: [40, 60], name: 'هوية' },
    website: { s: [30, 70], l: [42, 62], name: 'موقع' },
    illustration: { s: [55, 90], l: [48, 66], name: 'رسم' }
  };
  var SCHEMES = {
    analogous: [0, 28, -28, 14, -14],
    complementary: [0, 180, 160, 200, 20],
    triadic: [0, 120, 240, 60, 300],
    split: [0, 150, 210, 30, 330],
    mono: [0, 8, -8, 16, -16]
  };

  function rnd(seed) {  /* mulberry32 */
    var a = seed >>> 0;
    return function () {
      a += 0x6D2B79F5;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* opts: {context, scheme, seed, baseHue, locked:[hex|null x5] (index 2 = primary), dark} */
  function generate(opts) {
    opts = opts || {};
    var ctx = CONTEXTS[opts.context] || CONTEXTS.website;
    var r = rnd(opts.seed == null ? Math.floor(Math.random() * 1e9) : opts.seed);
    var schemeName = opts.scheme && SCHEMES[opts.scheme] ? opts.scheme
      : ['analogous', 'complementary', 'triadic', 'split'][Math.floor(r() * 4)];
    var offsets = SCHEMES[schemeName];
    var baseHue = opts.baseHue != null ? opts.baseHue : Math.floor(r() * 360);
    var locked = opts.locked || [];
    var primary = locked[2] || hsl(baseHue, ctx.s[0] + r() * (ctx.s[1] - ctx.s[0]), ctx.l[0] + r() * (ctx.l[1] - ctx.l[0]));
    var pc = rgb2hsl.apply(null, hex2rgb(primary));
    var accent = locked[4] || hsl(pc[0] + offsets[4], Math.min(95, pc[1] + 12), Math.max(38, Math.min(64, pc[2] + 4)));
    var secondary = locked[3] || hsl(pc[0] + offsets[1], Math.max(18, pc[1] - 25), Math.min(88, pc[2] + 28));
    var dark = !!opts.dark;
    var bg = locked[1] || (dark ? hsl(pc[0], Math.min(30, pc[1] * 0.35), 8 + r() * 5) : hsl(pc[0], Math.min(24, pc[1] * 0.22), 97 + r() * 2));
    var text = locked[0] || (dark ? hsl(pc[0], 12, 94) : hsl(pc[0], 18, 11));
    text = withContrast(text, bg, 7);
    return {
      palette: [text, bg, primary, secondary, accent],
      scheme: schemeName, context: opts.context || 'website', dark: dark,
      names: ['text', 'bg', 'primary', 'secondary', 'accent']
    };
  }

  /* يطبّق الباليتة على الثيمين ويصلّح التباين */
  function apply(gen) {
    var p = gen.palette;
    var light = { text: p[0], bg: p[1], primary: p[2], secondary: p[3], accent: p[4] };
    var dark = {
      bg: shiftL(p[1], p[1] && lum(p[1]) > 0.4 ? -89 : 4),
      text: '',
      primary: withContrast(shiftL(p[2], 12), '#0b0b0f', 3),
      secondary: shiftL(p[3], -18),
      accent: withContrast(p[4], '#0b0b0f', 3)
    };
    dark.text = withContrast(shiftL(p[0], 0), dark.bg, 7);
    dark.text = lum(dark.text) > lum(dark.bg) ? dark.text : shiftL(dark.text, 80);
    /* تصليح تلقائي: الأساسي لازم يبان على الخلفية (3:1) في الثيمين */
    ['light', 'dark'].forEach(function (k) {
      var t = k === 'light' ? light : dark;
      var dir = lum(t.bg) > 0.4 ? -1 : 1, guard = 0;
      while (contrast(t.primary, t.bg) < 3 && guard++ < 40) t.primary = shiftL(t.primary, dir * 3);
      guard = 0;
      while (contrast(t.accent, t.bg) < 3 && guard++ < 40) t.accent = shiftL(t.accent, dir * 3);
    });
    light.onPrimary = contrast('#ffffff', light.primary) >= contrast('#111111', light.primary) ? '#ffffff' : '#111111';
    dark.onPrimary = contrast('#ffffff', dark.primary) >= contrast('#111111', dark.primary) ? '#ffffff' : '#111111';
    var checks = [];
    ['light', 'dark'].forEach(function (k) {
      var t = k === 'light' ? light : dark;
      [['text', 'bg', 4.5, 'نص'], ['primary', 'bg', 3, 'أساسي على الخلفية'], ['onPrimary', 'primary', 4.5, 'نص على الأساسي']].forEach(function (c) {
        var ratio = contrast(t[c[0]], t[c[1]]);
        checks.push({ theme: k, pair: c[3], ratio: Math.round(ratio * 100) / 100, pass: ratio >= c[2], need: c[2] });
      });
    });
    return { light: light, dark: dark, checks: checks, gen: gen };
  }

  function css(res) {
    function block(name, t) {
      return '  /* ' + name + ' */\n' +
        '  --text: ' + t.text + ';\n  --background: ' + t.bg + ';\n  --primary: ' + t.primary + ';\n' +
        '  --secondary: ' + t.secondary + ';\n  --accent: ' + t.accent + ';\n';
    }
    return ':root {\n' + block('light', res.light) + '}\n\n@media (prefers-color-scheme: dark) {\n  :root {\n' +
      block('dark', res.dark).split('\n').map(function (l) { return l ? '  ' + l : l; }).join('\n') + '  }\n}\n';
  }

  function tailwind(res) {
    return "module.exports = {\n  theme: {\n    extend: {\n      colors: {\n" +
      "        text: { light: '" + res.light.text + "', dark: '" + res.dark.text + "' },\n" +
      "        background: { light: '" + res.light.bg + "', dark: '" + res.dark.bg + "' },\n" +
      "        primary: { light: '" + res.light.primary + "', dark: '" + res.dark.primary + "' },\n" +
      "        secondary: { light: '" + res.light.secondary + "', dark: '" + res.dark.secondary + "' },\n" +
      "        accent: { light: '" + res.light.accent + "', dark: '" + res.dark.accent + "' },\n" +
      "      },\n    },\n  },\n};\n";
  }

  function realtimeLink(res) {
    var h = function (x) { return String(x).replace('#', ''); };
    return 'https://www.realtimecolors.com/?colors=' + [res.light.text, res.light.bg, res.light.primary, res.light.secondary, res.light.accent].map(h).join('-') + '&fonts=Inter-Inter';
  }

  function fromMood(text) {
    var t = String(text || '').toLowerCase();
    var mood = /(غامق|داكن|فخم|فخمة|أسود|اسود|دارك|dark|luxury|premium)/.test(t) ? 'dark'
      : /(مبهج|مرح|ملون|طفل|حيوي|bright|playful)/.test(t) ? 'playful'
      : /(هادئ|بسيط|مينيمال|minimal|calm)/.test(t) ? 'calm'
      : /(طبي|صحي|أخضر|اخضر|طبيعة|natural|eco)/.test(t) ? 'natural'
      : /(تقني|تكنولوجيا|مستقبل|tech|futuristic)/.test(t) ? 'tech' : 'website';
    var hue = { dark: 268, playful: 320, calm: 210, natural: 148, tech: 195, website: 262 }[mood];
    var ctx = mood === 'dark' ? 'brand' : mood === 'playful' ? 'illustration' : 'website';
    var res = apply(generate({ context: ctx, baseHue: hue, scheme: mood === 'playful' ? 'triadic' : mood === 'tech' ? 'split' : 'analogous', dark: mood === 'dark' }));
    return { mood: mood, res: res };
  }

  root.Mizaj = {
    generate: generate, apply: apply, css: css, tailwind: tailwind, contrast: contrast,
    realtimeLink: realtimeLink, fromMood: fromMood, contexts: CONTEXTS, schemes: SCHEMES
  };
})(typeof window !== 'undefined' ? window : this);

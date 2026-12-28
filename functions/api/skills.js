/* Kino Skills API — Pages Function على نفس أصل الموقع.
   GET  /api/skills  -> { enabled, custom, owner }
   POST /api/skills  -> { action: 'toggle'|'install'|'uninstall'|'add'|'remove'|'update', ... }
   القراءة مفتوحة (المهارات بتتحمّل في أي محادثة)، والكتابة للمالك بس:
   لازم جلسة Kino سارية وحساب جوجل بتاعه. */

const WORKER = 'https://maytark-ai.maytark.workers.dev';
const OWNER = 'h2775750@gmail.com';
const KEY = 'state';
const MAX_BODY = 200000;

const ALLOWED = ['https://kino-maytark.pages.dev'];
function cors(origin) {
  const ok = ALLOWED.includes(origin) ? origin : ALLOWED[0];
  return {
    'access-control-allow-origin': ok,
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'Content-Type, Authorization, X-Kino-Device',
    'access-control-max-age': '86400',
    vary: 'Origin'
  };
}
const json = (obj, status = 200, origin = '') => new Response(JSON.stringify(obj), {
  status,
  headers: Object.assign({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  }, cors(origin))
});

export async function onRequestOptions({ request }) {
  return new Response(null, { status: 204, headers: cors(request.headers.get('Origin') || '') });
}

function slugify(s) {
  return String(s || '').toLowerCase().trim()
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function parseFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  const meta = {};
  if (m) {
    m[1].split(/\r?\n/).forEach((line) => {
      const mm = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
      if (mm) {
        let v = mm[2].trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
        meta[mm[1].toLowerCase()] = v;
      }
    });
  }
  return { meta, body: m ? text.slice(m[0].length) : text };
}

async function readState(env) {
  const raw = await env.SKILLS.get(KEY);
  if (!raw) return { enabled: {}, custom: [] };
  try {
    const s = JSON.parse(raw);
    return { enabled: s.enabled || {}, custom: Array.isArray(s.custom) ? s.custom : [] };
  } catch (e) {
    return { enabled: {}, custom: [] };
  }
}

async function writeState(env, state) {
  await env.SKILLS.put(KEY, JSON.stringify(state));
}

async function ownerEmail(request) {
  const auth = request.headers.get('Authorization') || '';
  if (!/^Bearer\s+\S+/.test(auth)) return '';
  try {
    const r = await fetch(WORKER + '/api/auth/me', { headers: { Authorization: auth }, cf: { cacheTtl: 0 } });
    if (!r.ok) return '';
    const j = await r.json();
    return String((j && (j.email || j.user)) || '').toLowerCase();
  } catch (e) {
    return '';
  }
}

export async function onRequestGet({ env, request }) {
  const origin = request.headers.get('Origin') || '';
  const state = await readState(env);
  let owner = false;
  const email = await ownerEmail(request);
  if (email) owner = email === OWNER;
  return json({
    ok: true,
    owner,
    enabled: state.enabled,
    custom: state.custom.map((c) => ({
      slug: c.slug, name: c.name, description: c.description, body: c.body,
      files: c.files || [], source: 'custom'
    }))
  });
}

export async function onRequestPost({ env, request }) {
  const origin = request.headers.get('Origin') || '';
  const email = await ownerEmail(request);
  if (!email) return json({ ok: false, code: 'NEED_SIGN_IN', error: 'سجّل دخول بجوجل الأول عشان تعدّل المهارات' }, 401, origin);
  if (email !== OWNER) return json({ ok: false, code: 'FORBIDDEN', error: 'الحساب ده مش صاحب Kino' }, 403, origin);

  let body;
  try { body = await request.json(); } catch (e) { return json({ ok: false, error: 'طلب غير مفهوم' }, 400, origin); }
  const action = String(body.action || '');
  const state = await readState(env);
  const slug = String(body.slug || '').trim();

  if (action === 'toggle') {
    if (!slug) return json({ ok: false, error: 'مهارة غير محددة' }, 400, origin);
    state.enabled[slug] = body.enabled !== false;
    await writeState(env, state);
    return json({ ok: true, slug, enabled: state.enabled[slug] });
  }

  if (action === 'install' || action === 'uninstall') {
    if (!slug) return json({ ok: false, error: 'مهارة غير محددة' }, 400, origin);
    state.enabled[slug] = action === 'install';
    if (action === 'uninstall') {
      const i = state.custom.findIndex((c) => c.slug === slug);
      if (i >= 0) state.custom.splice(i, 1);
      delete state.enabled[slug];
    }
    await writeState(env, state);
    return json({ ok: true, slug, installed: action === 'install' });
  }

  if (action === 'add' || action === 'update') {
    const md = String(body.markdown || '');
    if (md.length > MAX_BODY) return json({ ok: false, error: 'الملف كبير أوي (الحد 200 كيلو)' }, 413, origin);
    if (!/^---/.test(md.trim())) return json({ ok: false, error: 'SKILL.md لازم يبدأ بـ --- وفي هيدر فيه name و description' }, 400, origin);
    const { meta, body: instructions } = parseFrontmatter(md.trim());
    const name = String(meta.name || body.name || '').trim();
    const description = String(meta.description || '').trim();
    if (!name || !description) return json({ ok: false, error: 'ناقص name أو description في الهيدر' }, 400, origin);
    const newSlug = slugify(name) || ('skill-' + Date.now());
    const existing = state.custom.findIndex((c) => c.slug === newSlug);
    if (action === 'add' && existing >= 0) return json({ ok: false, error: 'فيه مهارة بنفس الاسم — احذفها الأول أو عدّلها' }, 409, origin);
    const entry = {
      slug: newSlug, name, description,
      body: instructions.trim(),
      files: action === 'update' && existing >= 0 ? (state.custom[existing].files || []) : [],
      source: 'custom', addedAt: new Date().toISOString()
    };
    if (existing >= 0) state.custom[existing] = entry; else state.custom.push(entry);
    state.enabled[newSlug] = true;
    await writeState(env, state);
    return json({ ok: true, skill: { slug: entry.slug, name: entry.name, description: entry.description } });
  }

  if (action === 'remove') {
    const i = state.custom.findIndex((c) => c.slug === slug);
    if (i < 0) return json({ ok: false, error: 'مفيش مهارة بالاسم ده' }, 404, origin);
    state.custom.splice(i, 1);
    delete state.enabled[slug];
    await writeState(env, state);
    return json({ ok: true, removed: slug });
  }

  return json({ ok: false, error: 'action غير معروف' }, 400, origin);
}

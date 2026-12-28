# Kino skills

- `runtime.js` — the skills layer used by `/studio/` and `/beta/`: catalog (name + description) in the request, a small router call, then SKILL.md is loaded and followed; `[[read: path]]` pulls a referenced file. Also builds real .docx / .xlsx (`zip.js` + `docgen.js`).
- `lib/<slug>.json` — the 14 bundled skills from github.com/anthropics/skills (SKILL.md body + its references as text), with a `kino` addendum for docx/xlsx/pptx/pdf saying what Kino can actually do.
- `catalog.json` — index of the bundled skills.
- `index.html` + `app.js` + `style.css` — the manager page at `/kino-skills/`.
- `kino-skills.css` — the chip and file-card styles used inside chat.

The big shared library (2,296 skills) is published as static files at `/skills/` on the kino-maytark Pages project, manifest at `/skills/kino-skills.json`. It is not stored in this repo (size); it is deployed from its own archive.

Skills state (installed / toggled / custom) lives in Cloudflare KV (`kino-skills` namespace, binding `SKILLS`) behind the API at `https://kino-skills-api.pages.dev/api/skills` (`functions/api/skills.js` in this repo). Writes need the owner's Kino Google session.

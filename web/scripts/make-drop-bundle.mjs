/**
 * Turn `dist/` into a folder that works as a Netlify **Drop**.
 *
 * Lokips.com is deployed by dragging `dist/` onto Netlify, not from Git. A
 * Drop uploads exactly the files in that folder and nothing else, which means
 * two things the normal build relies on are simply absent:
 *
 *   1. **No functions.** `public/_redirects` sends every route to
 *      `/.netlify/functions/render`, the SEO renderer. In a Drop that function
 *      does not exist, so every URL on the site would fail. This script
 *      replaces those rules with the plain SPA fallback.
 *
 *   2. **No `netlify.toml`.** Netlify only reads it during a Git build, so the
 *      Content-Security-Policy and the other security headers defined there
 *      would silently vanish. A `_headers` file IS read in a Drop, so this
 *      writes one from the same source.
 *
 * The headers are parsed out of `netlify.toml` rather than copied here, so the
 * two cannot drift: change the policy in one place and the Drop gets it too.
 *
 * The cost of a Drop is the SEO renderer: deep routes fall back to the built
 * `index.html` and a crawler sees the homepage head on every URL. That is
 * exactly what production has done since the 20 Oct drop, so this preserves
 * today's behaviour rather than regressing it — but it is the reason
 * `docs/seo.md` wants a Git build eventually.
 *
 *   npm run build:drop      then drag web/dist onto Netlify
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(WEB, 'dist');
const TOML = join(WEB, 'netlify.toml');

if (!existsSync(join(DIST, 'index.html'))) {
  console.error('make-drop-bundle: dist/index.html is missing — run the build first.');
  process.exit(1);
}

// ─── _redirects: the SPA fallback, because a Drop has no functions ──────────
const redirects = `# Written by scripts/make-drop-bundle.mjs — do not edit by hand.
#
# This is the DROP build. A Netlify Drop uploads only the files in dist/, so
# the SEO renderer function does not exist and the rewrite in
# public/_redirects would break every route. The plain SPA fallback is used
# instead, which is what lokips.com has served since the 20 Oct drop.
#
# Real files in dist/ still win over this 200-rewrite, so /assets/... and
# /favicon.ico are served statically without a rule here.

/sitemap.xml   /sitemap.xml   200
/*             /index.html    200
`;
writeFileSync(join(DIST, '_redirects'), redirects, 'utf8');

// ─── _headers: parsed from netlify.toml so the two cannot drift ────────────
const toml = readFileSync(TOML, 'utf8');
const block = toml.slice(toml.indexOf('[[headers]]'));
const values = block.slice(block.indexOf('[headers.values]'));

const pairs = [];
for (const line of values.split(/\r?\n/).slice(1)) {
  if (/^\s*\[/.test(line)) break; // next section
  const m = line.match(/^\s*([A-Za-z-]+)\s*=\s*"((?:[^"\\]|\\.)*)"\s*$/);
  if (m) pairs.push([m[1], m[2].replace(/\\"/g, '"')]);
}

if (pairs.length < 5) {
  console.error(
    `make-drop-bundle: parsed only ${pairs.length} headers from netlify.toml. ` +
      'Refusing to write a _headers file that would drop the CSP — check the ' +
      '[[headers]] block.',
  );
  process.exit(1);
}

const headers = `# Written by scripts/make-drop-bundle.mjs from netlify.toml — do not edit.
#
# netlify.toml is only read during a Git build. This file is read in a Drop,
# so it carries the same security headers. Change netlify.toml, re-run
# \`npm run build:drop\`, and this is regenerated.

/*
${pairs.map(([k, v]) => `  ${k}: ${v}`).join('\n')}
`;
writeFileSync(join(DIST, '_headers'), headers, 'utf8');

console.log('make-drop-bundle: dist/ is ready to drag onto Netlify');
console.log(`  _redirects  SPA fallback (no function in a Drop)`);
console.log(`  _headers    ${pairs.length} headers: ${pairs.map(([k]) => k).join(', ')}`);

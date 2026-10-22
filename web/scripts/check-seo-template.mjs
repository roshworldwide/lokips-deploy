#!/usr/bin/env node
/**
 * Build gate for the SEO renderer's template contract.
 *
 * Spec: `Lokips_SEO_Implementation.md` sections 5.5 and 5.6 step 1.
 *
 * The renderer fills a page in by slicing `dist/index.html` at five markers.
 * If a marker is missing it cannot build a response at all — so this fails the
 * BUILD rather than letting a deploy go out that 500s on every request.
 *
 * It also checks the three things that silently rot:
 *
 *  - A hard-coded `canonical` or `og:url` creeping back in. That is the
 *    original bug: it told Google every URL was the homepage.
 *  - The home title/description drifting away from `src/seo/home.ts`, which
 *    `homeMeta()` builds from. The static template and the rendered home page
 *    have to agree (section 5.5).
 *  - Asset URLs going relative. Vite `base: './'` would make `/profile/bapu`
 *    ask for `/profile/assets/...` and the app would never boot on any nested
 *    path.
 *
 * Usage: node scripts/check-seo-template.mjs [path-to-index.html]
 * Defaults to dist/index.html, falling back to index.html so it can run before
 * a build too.
 */

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');

const arg = process.argv[2];
const candidates = arg
  ? [resolve(arg)]
  : [join(webRoot, 'dist', 'index.html'), join(webRoot, 'index.html')];
const file = candidates.find(existsSync);

if (!file) {
  console.error(`check-seo-template: no index.html found (looked in ${candidates.join(', ')})`);
  process.exit(1);
}

const html = readFileSync(file, 'utf8');
const errors = [];

// 1. The five markers the renderer slices on.
const MARKERS = [
  '<!--seo-head:start-->',
  '<!--seo-head:end-->',
  '<!--seo-body:start-->',
  '<!--seo-body:end-->',
  '<!--seo-preload-->',
];
for (const m of MARKERS) {
  const n = html.split(m).length - 1;
  if (n === 0) errors.push(`missing marker ${m} — the renderer cannot build a response without it`);
  else if (n > 1) errors.push(`marker ${m} appears ${n} times; it must appear exactly once`);
}

// Order matters: slicing assumes start comes before end.
const idx = (m) => html.indexOf(m);
if (idx(MARKERS[0]) > -1 && idx(MARKERS[1]) > -1 && idx(MARKERS[0]) > idx(MARKERS[1])) {
  errors.push('seo-head:start appears after seo-head:end');
}
if (idx(MARKERS[2]) > -1 && idx(MARKERS[3]) > -1 && idx(MARKERS[2]) > idx(MARKERS[3])) {
  errors.push('seo-body:start appears after seo-body:end');
}

// 2. No hard-coded per-page tags. The renderer owns these.
if (/<link[^>]+rel=["']canonical["']/i.test(html)) {
  errors.push(
    'index.html has a hard-coded <link rel="canonical">. That is the bug this project ' +
      'started from: it tells Google every URL is the homepage. The renderer adds it per page.',
  );
}
if (/<meta[^>]+property=["']og:url["']/i.test(html)) {
  errors.push('index.html has a hard-coded og:url. The renderer adds it per page.');
}
if (/<meta[^>]+name=["']robots["']/i.test(html)) {
  errors.push(
    'index.html has a hard-coded robots meta. `index, follow` is already the default; ' +
      'the renderer adds a robots tag only where one is needed.',
  );
}

// 3. The home head must match src/seo/home.ts.
const homeTs = readFileSync(join(webRoot, 'src', 'seo', 'home.ts'), 'utf8');
const constOf = (name) => {
  // Matches  export const NAME = '...' | "..." (single-line, possibly wrapped).
  const m = homeTs.match(new RegExp(`export const ${name}\\s*=\\s*(?:\\r?\\n\\s*)?(['"\`])([\\s\\S]*?)\\1`));
  return m ? m[2] : null;
};
/** Undo the HTML entities the template needs but the constant does not have. */
const unescape = (s) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

const title = html.match(/<title>([\s\S]*?)<\/title>/)?.[1];
const expectTitle = constOf('HOME_TITLE');
if (expectTitle && title && unescape(title).trim() !== expectTitle.trim()) {
  errors.push(
    `index.html <title> does not match HOME_TITLE in src/seo/home.ts.\n` +
      `      template: ${unescape(title).trim()}\n` +
      `      home.ts:  ${expectTitle.trim()}`,
  );
}

const desc = html.match(/<meta\s+name=["']description["']\s+content=["']([\s\S]*?)["']\s*\/?>/i)?.[1];
const expectDesc = constOf('HOME_DESCRIPTION');
if (expectDesc && desc && unescape(desc).trim() !== expectDesc.trim()) {
  errors.push(
    'index.html meta description does not match HOME_DESCRIPTION in src/seo/home.ts.',
  );
}

// 4. Assets must be absolute, or nested paths break.
for (const m of html.matchAll(/(?:src|href)=["'](\.\/[^"']+)["']/g)) {
  errors.push(
    `relative asset path ${m[1]} — set Vite base to '/' or /profile/bapu will request ` +
      `/profile/assets/... and the app will never boot there`,
  );
}

// 5. The React root has to survive, or there is nothing to replace.
if (!/id=["']root["']/.test(html)) errors.push('missing <div id="root">');

if (errors.length) {
  console.error(`\ncheck-seo-template FAILED for ${file}:\n`);
  for (const e of errors) console.error(`  - ${e}`);
  console.error('');
  process.exit(1);
}

console.log(`check-seo-template: ok (${file})`);

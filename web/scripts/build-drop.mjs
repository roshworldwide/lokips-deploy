/**
 * Build `dist/` for a Netlify **Drop**, with the same environment a Netlify
 * Git build would have had.
 *
 * This exists because of a real outage. `npm run build` was run locally and
 * the result dragged onto Netlify, and the site came up with
 *
 *   "Configuration error: the API endpoint (VITE_API_URL) is not set for this
 *    build — the app cannot reach the server."
 *
 * `VITE_API_URL` lives in `netlify.toml` under `[build.environment]`. Netlify
 * injects it when IT runs the build; a local shell has no idea it exists, and
 * Vite bakes `import.meta.env.VITE_*` in at compile time. So the bundle
 * shipped pointing at nothing, every request failed, and the whole site was
 * dead until the next deploy.
 *
 * So: parse `[build.environment]` out of netlify.toml and build with it. The
 * drop build and the Git build now read their configuration from the same
 * line of the same file.
 *
 *   npm run build:drop      then drag web/dist onto Netlify
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(WEB, 'dist');
const TOML = join(WEB, 'netlify.toml');
const toml = readFileSync(TOML, 'utf8');

/** Read one `[section]` of the toml as key/value pairs. */
function section(name) {
  const start = toml.indexOf(`[${name}]`);
  if (start === -1) return [];
  const body = toml.slice(start + name.length + 2);
  const out = [];
  for (const line of body.split(/\r?\n/)) {
    if (/^\s*\[/.test(line)) break;
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_-]*)\s*=\s*"((?:[^"\\]|\\.)*)"\s*$/);
    if (m) out.push([m[1], m[2].replace(/\\"/g, '"')]);
  }
  return out;
}

// ─── 1. Build with netlify.toml's environment ──────────────────────────────
const buildEnv = Object.fromEntries(section('build.environment'));

// The one that took the site down. Fail here rather than shipping a bundle
// that cannot reach the API — the failure is invisible until it is deployed.
if (!buildEnv.VITE_API_URL) {
  console.error(
    'build-drop: VITE_API_URL is missing from [build.environment] in netlify.toml.\n' +
      'Vite bakes VITE_* in at compile time, so a bundle built without it points at\n' +
      'localhost and every request fails once deployed. Refusing to build.',
  );
  process.exit(1);
}

console.log('build-drop: building with', Object.keys(buildEnv).join(', '));
execFileSync('npm', ['run', 'build'], {
  cwd: WEB,
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, ...buildEnv },
});

if (!existsSync(join(DIST, 'index.html'))) {
  console.error('build-drop: dist/index.html is missing after the build.');
  process.exit(1);
}

// ─── 2. Prove the API URL actually landed in the bundle ────────────────────
// Asserted against the built output, not the environment, because this is the
// thing that was wrong and nothing else would have caught it.
const assets = join(DIST, 'assets');
const { readdirSync } = await import('node:fs');
const entry = readdirSync(assets).find((f) => /^index-.*\.js$/.test(f));
const bundle = readFileSync(join(assets, entry), 'utf8');
if (!bundle.includes(buildEnv.VITE_API_URL)) {
  console.error(
    `build-drop: ${buildEnv.VITE_API_URL} is not in ${entry}. The build did not pick\n` +
      'up the environment, and this bundle would fail exactly as the 30 Oct one did.',
  );
  process.exit(1);
}

// ─── 3. _redirects: SPA fallback, because a Drop has no functions ──────────
writeFileSync(
  join(DIST, '_redirects'),
  `# Written by scripts/build-drop.mjs — do not edit by hand.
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
`,
  'utf8',
);

// ─── 4. _headers: netlify.toml is not read in a Drop, this file is ─────────
const headerBlock = toml.slice(toml.indexOf('[[headers]]'));
const pairs = [];
for (const line of headerBlock.slice(headerBlock.indexOf('[headers.values]')).split(/\r?\n/).slice(1)) {
  if (/^\s*\[/.test(line)) break;
  const m = line.match(/^\s*([A-Za-z-]+)\s*=\s*"((?:[^"\\]|\\.)*)"\s*$/);
  if (m) pairs.push([m[1], m[2].replace(/\\"/g, '"')]);
}
if (pairs.length < 5) {
  console.error(
    `build-drop: parsed only ${pairs.length} headers from netlify.toml. Refusing to\n` +
      'write a _headers file that would drop the CSP.',
  );
  process.exit(1);
}
writeFileSync(
  join(DIST, '_headers'),
  `# Written by scripts/build-drop.mjs from netlify.toml — do not edit.
#
# netlify.toml is only read during a Git build. This file IS read in a Drop,
# so it carries the same security headers.

/*
${pairs.map(([k, v]) => `  ${k}: ${v}`).join('\n')}
`,
  'utf8',
);

console.log('\nbuild-drop: dist/ is ready to drag onto Netlify');
console.log(`  VITE_API_URL  ${buildEnv.VITE_API_URL}  (verified present in ${entry})`);
console.log(`  _redirects    SPA fallback`);
console.log(`  _headers      ${pairs.length}: ${pairs.map(([k]) => k).join(', ')}`);

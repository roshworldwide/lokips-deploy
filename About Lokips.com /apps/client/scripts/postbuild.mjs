import { spawnSync } from "node:child_process";

// prerender.mjs SSR-renders ONLY the "/" route and bakes it into index.html.
// That was safe under HashRouter, where every route lived behind "#" and index
// .html was only ever served for "/". The site now uses BrowserRouter so that
// same index.html is served for /terms, /guidelines and /privacy too, and the
// baked-in home markup no longer matches what React renders there — every page
// threw hydration error #418. Ship a clean shell instead (client 2026-08-10).
const steps = [
  ["sitemap-routes", ["node", "scripts/generate-sitemap-routes.mjs"]],
];

for (const [name, command] of steps) {
  const [bin, ...args] = command;
  const result = spawnSync(bin, args, {
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_ENV: "production",
    },
  });

  if (result.status !== 0) {
    const exitCode = result.status ?? "unknown";
    console.warn(`[postbuild] ${name} skipped or failed with exit code ${exitCode}`);
    break;
  }
}

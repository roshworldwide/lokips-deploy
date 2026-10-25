import { defineConfig, loadEnv } from "vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/**
 * Refuse to build the sample client into a production bundle.
 *
 * `vite build` reads `.env`, and a developer who has been running the portal
 * on sample data locally has `VITE_USE_MOCK=true` sitting in it. A plain
 * `npm run build` then produces a bundle that serves fabricated analytics —
 * and anyone who opens it can "sign in" with any email and the code 123456.
 * On a real domain that is worse than a broken build, because it looks like it
 * works.
 *
 * This is a live risk rather than a theoretical one: these Netlify projects
 * deploy by drag-and-drop ("Netlify Drop"), so what ships is whichever bundle
 * somebody built on their laptop, not one CI produced from a known
 * environment. Verified: a plain `npm run build` with `VITE_USE_MOCK=true` in
 * `.env` emits a `mock-*.js` chunk and `member1@example.com`; with it false or
 * unset, both are gone.
 *
 * Set ALLOW_MOCK_BUILD=1 to build a sample bundle deliberately — the demo
 * preview the spec allows (section 1).
 */
function assertNoMockInProduction(mode: string): void {
  if (mode !== "production") return;
  // `loadEnv`, not `process.env`: a value in `.env` is loaded by Vite into
  // `import.meta.env` and never reaches `process.env`, so a guard reading
  // `process.env` would miss the one case that actually happens. The third
  // argument is "" so VITE_USE_MOCK is returned unprefixed-filtered.
  const env = { ...loadEnv(mode, process.cwd(), ""), ...process.env };
  if (env.VITE_USE_MOCK !== "true") return;
  if (env.ALLOW_MOCK_BUILD === "1") {
    console.warn("\n[build] VITE_USE_MOCK=true - building a SAMPLE-DATA bundle on purpose.\n");
    return;
  }
  throw new Error(
    [
      "Refusing to build: VITE_USE_MOCK=true would ship sample data.",
      "  - for production:  VITE_USE_MOCK=false npm run build",
      "  - for a demo:      ALLOW_MOCK_BUILD=1 npm run build",
      "It is probably set in lokips-admin/.env from local development.",
    ].join("\n"),
  );
}

export default defineConfig(({ mode }) => {
  assertNoMockInProduction(mode);

  return {
    server: {
      host: "0.0.0.0",
      port: 8080,
      strictPort: true,
    },
    preview: {
      host: "127.0.0.1",
      port: 8081,
      strictPort: true,
    },
    resolve: { tsconfigPaths: true },
    plugins: [
      tanstackRouter({ target: "react", autoCodeSplitting: true }),
      tailwindcss(),
      viteReact(),
    ],
  };
});

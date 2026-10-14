# Public marketing site — `about.lokips.com/`

**Last verified:** 2026-09-27 · pnpm monorepo: React client + Hono server, 238 files

The largest satellite by far, and the odd one out architecturally: it's a
**full-stack pnpm workspace with its own backend**, generated from a scaffolding
template and then customised with real Lokips content.

```
apps/client/      React + Vite (pages, components, hooks, lib, api, config, __tests__)
apps/server/      Hono backend
packages/shared/  shared response helpers
supabase/         its own Supabase config — separate from the main app's
Dockerfile  pnpm-workspace.yaml  netlify.toml  vitest.config.ts  AGENTS.md
```

## It is a customised template — read the README with that in mind

`about.lokips.com/README.md` is still the **template's** README, titled *"Coding
Agent Web Template"*, and `package.json` is still named
`coding-agent-web-template`. It documents the template's stack — **Better Auth**,
**Drizzle ORM over libsql / skybase-db**, Hono — not necessarily what this site
actually uses now.

Real Lokips pages do exist: `apps/client/src/pages/{About,Community,Privacy,Terms}.tsx`,
plus `components/Layout.tsx` and `lib/site.ts`. So it's genuinely deployed
content, not dead scaffold.

> **Verify before trusting anything in that README.** The template's auth and DB
> layers may be wired up, partially wired, or entirely unused here. Nobody has
> confirmed which as of this date. Check `apps/server/` and
> `apps/client/src/api/` directly.

`AGENTS.md` in this directory carries the template's own agent instructions and
`scaffold-contract.anchors.json` / `template.json` are scaffolding metadata —
treat all three as template machinery, not Lokips policy.

## Build it

Uses **pnpm** (this directory has `pnpm-lock.yaml` and `pnpm-workspace.yaml`),
unlike the root project where CI uses npm.

```bash
cd about.lokips.com
pnpm install
cd apps/client && pnpm dev
```

Root `build` runs `node scripts/build-root-fast-fail.mjs`. There's also a
`Dockerfile`, though Netlify deployment (`netlify.toml`) is what's configured.

## Gotchas

- **Its `supabase/` directory is its own, unrelated to the main backend's
  database.** Don't cross-wire them, and don't assume `DATABASE_URL` semantics
  carry over.
- **Duplicate legal pages.** `Privacy.tsx` / `Terms.tsx` here duplicate
  `about-site/privacy.html` / `terms.html`. Which domain is canonical isn't
  established in code — see [about-site.md](about-site.md). Update both or
  resolve it.
- **Completely independent of the main API.** It does not consume `/api/v1` and
  is not affected by backend contract changes.
- Different package manager, different framework, its own tests
  (`vitest.config.ts`, `apps/client/src/__tests__/`). Root-level conventions from
  [monorepo.md](monorepo.md) do **not** apply inside this directory.
- 238 files for a marketing site is a lot of surface area. If it's only serving
  four static-ish pages, extracting it to its own repo — or replacing it with
  something the size of `about-site/` — is worth considering.

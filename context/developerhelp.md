# Developer help portal — `developerhelp.lokips.com/`

**Last verified:** 2026-09-27 · Vite + React + TypeScript + shadcn/ui, 45 files

A standalone help / enterprise-enquiry site. Built from the **same scaffold as
the main web app** — its `package.json` is also named `vite_react_shadcn_ts` —
but it is a separate project with its own dependencies and lockfile.

```
src/pages/{home,book,enterprise,manage,not-found}/
src/components/  src/lib/apiClient.ts  src/api/
supabase/        components.json  eslint.config.js  postcss.config.js  netlify.toml
```

Four real pages — `home`, `book` (booking/scheduling), `enterprise`, `manage` —
so this is customised and deployed, not bare scaffold.

## Build it

Uses **npm** (`package-lock.json`):

```bash
cd developerhelp.lokips.com
npm install
npm run dev
npm run build     # NOTE: `vite build --mode development`
```

> **`build` runs in development mode.** `"build": "vite build --mode
> development"` — unminified, dev env vars, sourcemaps. That's almost certainly a
> scaffold leftover rather than a decision. Verify what production expects before
> "fixing" it, since a `--mode production` build could pick up different env vars
> and break the deploy.

## Gotchas

- **`README.md` here is in Chinese** and is the scaffold template's generic
  authoring guide, not documentation of this site. It describes a workflow
  (theme in `index.css` + `tailwind.config.ts`, one folder per page under
  `pages/`) rather than what the site does. Don't cite it as project docs; also
  note it mentions `tailwind.config.ts`, which this project doesn't have.
- **It has its own `src/lib/apiClient.ts`**, separate from the main app's. If it
  calls `/api/v1`, it's exposed to backend contract changes — confirm which
  endpoints before changing serializers. Not verified as of this date.
- **Its `supabase/` directory is its own** and unrelated to the main backend's
  database.
- Same scaffold lineage as `src/`, so files look familiar and are **not** shared.
  Editing here does not affect the main app, and vice versa. Don't copy a fix
  between them assuming they're in sync.
- Low churn; conventions may have drifted from the main app's.

## Related

[web.md](web.md) — the main app from the same scaffold ·
[about-lokips-com.md](about-lokips-com.md) — the other customised-template satellite.

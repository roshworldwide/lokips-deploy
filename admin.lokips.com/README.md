# Lokips Admin

Internal panel for publishing the featured cards on the Lokips **Trending** and
**News** tabs. Every card comes from the Lokips Search API; nothing is seeded.
Hosted on **Vercel**.

It lives in the Lokips monorepo at `admin.lokips.com/`. The API it talks to is
the main backend (`backend/src/routes/heroCards.routes.ts`, under `/api/v1`);
the repo-level notes are in `context/admin.md`.

## Run locally

```bash
npm ci
cp .env.example .env          # VITE_LOKIPS_API_URL=http://localhost:4000/api/v1 for a local backend
npm run dev                   # http://localhost:5173
```

The backend must allow this origin: add `http://localhost:5173` to the API's
`ADMIN_ALLOWED_ORIGINS`, and give yourself a token in its `ADMIN_TOKENS`.

## Deploy to Vercel

1. In Vercel, add a project from the Lokips repo with **Root Directory
   `admin.lokips.com`**. Build command `npm run build`, install command
   `npm ci` (Vercel's defaults). The build writes Vercel's own output format
   (`.vercel/output`, via Nitro's `vercel` preset), which Vercel deploys directly.
   If Vercel guesses the framework as "Vite" and asks for an output directory,
   set Framework Preset to **Other** and leave Output Directory empty.
2. **Settings → Environment Variables**, for Production (and Preview if you use it):
   `VITE_LOKIPS_API_URL=https://api.lokips.com` (`/api/v1` is added if you leave it off)
3. **Settings → Domains** → add `admin.lokips.com`.
4. On the **API**, add `https://admin.lokips.com` to `ADMIN_ALLOWED_ORIGINS`.
5. Optional but recommended: **Settings → Deployment Protection** → keep
   Vercel Authentication on for preview deployments.

`VITE_` variables are baked in at build time. After changing one, redeploy.

**Never add `DATABASE_URL` or any secret to this Vercel project.** The panel runs
in the admin's browser and only talks to the API.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Local dev server |
| `npm run build` | Production build (`.vercel/output`) |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |

## How it works

| Action | Request |
|---|---|
| Test token | `GET /admin/me` |
| Publish (replaces what's live in the slot) | `POST /admin/hero-cards` |
| What's live | `GET /admin/hero-cards/active` |
| Take down | `DELETE /admin/hero-cards/:id` |

- All network calls are in `src/api.ts`. Validation rules (mirroring the server) are in `src/validate.ts`.
- Requests send `Authorization: Bearer <token>`. "Remember on this device" keeps the token in
  localStorage; otherwise sessionStorage (cleared when the tab closes).
- If the API rejects the token mid-session (revoked or rotated), the panel disconnects and asks
  for a new one.

## Security

`vercel.json` sets: a Content-Security-Policy that only runs scripts served by this site (no
third-party scripts, so nothing else can read the admin token), `frame-ancestors 'none'` +
`X-Frame-Options: DENY` (can't be embedded), `noindex` + `robots.txt` (kept out of search),
`no-referrer`, and `nosniff`.

## Removed from Grok's template (and why)

This project started from Grok's app-builder template. These parts were removed because the panel
doesn't use them, and some were a risk:

| Removed | Why |
|---|---|
| `grok.com/grok-app-builder/extensions.js` script + PWA plugin + `/__grok` assets | Third-party script on every page, able to read the admin token |
| `src/lib/auth`, `migrations/auth`, Better Auth, PGLite, Kysely | Grok's own sign-in and local database. The panel uses Lokips admin tokens |
| `db:migrate` step in `npm run build` | Would run migrations against any `DATABASE_URL` in the build env |
| `src/lib/app-data`, `src/lib/multiplayer`, preview bridge | Grok sandbox features |
| `.grok/` (game, 3D, sprite skills), `AGENTS.md`, `startup.sh`, `screenshots/` | Grok workspace files |
| ~45 unused packages (Radix, Recharts, Zod, Zustand, React Query…) | Not imported anywhere; smaller attack surface and faster installs |
| Duplicate slot picker | The layout banner is the single picker |

If the panel is edited in Grok again, the template will come back. Re-apply this list before
deploying.

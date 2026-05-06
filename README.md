# Lokips

Production frontend for the Lokips social platform. React + TypeScript + Vite, backed by Supabase (Postgres, Auth, Storage, Realtime).

## Stack

- **React 18** + **TypeScript** + **Vite**
- **Tailwind CSS** + shadcn/ui
- **Supabase** — Postgres database, Auth, Storage, and Realtime subscriptions
- **TanStack Query** for client cache (used selectively)

## Local development

### 1. Prerequisites
- Node 20+
- A Supabase project (free tier works)

### 2. Clone & install
```bash
git clone https://github.com/roshworldwide/lokips-official.git
cd lokips-official
npm install
```

### 3. Environment
Copy the template and fill in the values from your Supabase Dashboard → Settings → API:
```bash
cp .env.example .env
```

| Var | Where | Visibility |
|---|---|---|
| `VITE_SUPABASE_URL` | Settings → API → Project URL | bundled to browser, safe |
| `VITE_SUPABASE_ANON_KEY` | Settings → API → `anon` `public` key | bundled to browser, safe |
| `SUPABASE_SERVICE_ROLE_KEY` | Settings → API → `service_role` `secret` key | **NEVER bundle, NEVER commit** — only used by Node scripts |

### 4. Apply the database schema
Open Supabase Dashboard → SQL Editor → paste the entire contents of `supabase-schema.sql` → run. The script is idempotent, so it's safe to re-run.

In Supabase Dashboard → Authentication → Settings, set **Confirm email = OFF** (matches the app's auto-verify behavior).

### 5. Seed test data (optional)
```bash
npm run seed
```
Creates 50 users (password `Lokips@2026`), 200 posts, 5 clubs, follows, likes, replies. Wipes existing data first.

### 6. Run the app
```bash
npm run dev
```
Opens at http://localhost:8080.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server with HMR |
| `npm run build` | Production build to `dist/` |
| `npm run preview` | Serve the built `dist/` locally |
| `npm run lint` | ESLint |
| `npm run seed` | Wipe + seed Supabase with realistic test data (needs `SUPABASE_SERVICE_ROLE_KEY`) |
| `npm run stress-test` | Concurrent-load smoke test against the live Supabase project |

## Deploying to Vercel

Vercel auto-detects this repo as a Vite project. To deploy:

1. **Push to GitHub** (already done if you cloned this repo).
2. In [vercel.com/new](https://vercel.com/new), import `roshworldwide/lokips-official`.
3. **Framework preset:** Vite (auto-detected).
4. **Build command:** `npm run build` (auto-filled).
5. **Output directory:** `dist` (auto-filled).
6. **Environment variables** — add only the two `VITE_*` vars in Vercel's UI:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   ⚠️ Do NOT add `SUPABASE_SERVICE_ROLE_KEY` to Vercel. It's only needed locally for the seeder/stress-test, never in the browser bundle.
7. Click **Deploy**.

Subsequent pushes to `main` auto-deploy to production. Pushes to other branches create preview deployments.

### Routing notes
The app uses `HashRouter` (`#/social`, `#/profile/...`). All routing happens client-side; Vercel doesn't need any rewrite rules.

### Custom domain
Vercel → Project → Settings → Domains → add your domain. Update `redirectTo` in `requestPasswordReset` (`src/lib/api/auth.ts`) and any other absolute callback URLs to use the custom domain.

## Project structure

```
src/
  components/         shadcn + custom UI
  contexts/           React contexts (auth, posts, replies, etc.)
  hooks/              custom hooks (useAuth, useFeed, useInbox…)
  lib/
    api/              Supabase-backed API layer (replaces the old Fastify REST client)
    supabaseClient.ts SDK initialization
    seedSupabase.ts   Node-only DB seeder
    stressTest.ts     Node-only concurrent-load test
  pages/              route components
supabase-schema.sql   Full Postgres schema + RLS + triggers (paste into SQL Editor)
```

## Architecture notes

- **Auth flow:** `supabase.auth.signUp/signInWithPassword/signOut` in [src/lib/api/auth.ts](src/lib/api/auth.ts). On signup, a Postgres trigger (`handle_new_auth_user`) creates the `public.users` row from `auth.users`.
- **RLS:** Every public table has Row Level Security enabled. Policies dereference the calling user via `public.current_user_id()` (a SECURITY DEFINER helper that maps `auth.uid()` → `public.users.id`).
- **Notifications:** Postgres triggers create rows in `public.notifications` whenever someone likes/follows/replies. The frontend listens via Supabase Realtime in `useNotificationBell`.
- **Realtime:** `messages`, `notifications`, and `conversation_participants` are added to the `supabase_realtime` publication so `useInbox` and `useNotificationBell` get live updates.

## License

Proprietary. © 2026 Lokips.

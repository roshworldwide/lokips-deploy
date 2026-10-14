# Vercel edge layer — `web/middleware.ts`, `web/api/`, `web/lib/`

**Last verified:** 2026-09-27 · Vercel Edge Runtime + `@vercel/og`

> **⚠️ Dormant after the Netlify move (2026-10-14).** The web app now deploys via
> `web/netlify.toml`. Netlify does not run `middleware.ts` or `api/*.ts`, so
> crawler link previews and the phone→store redirect stop working at cutover
> (the client fallback `src/lib/mobileGate.ts` still redirects phones). Porting
> means Netlify Edge Functions (`netlify/edge-functions/`, Web-standard
> `Request`/`Response` + `context.next()`) with an explicit `path` config, and
> an OG-image renderer that runs there. Not started. The sections below
> describe the Vercel behaviour the code was written for.

Eleven files, ~570 lines, that sit **in front of** the web SPA. Small but easy to
misfile: these are not part of `src/`, they don't run in the browser, and they
are the only server-side code that deploys to Vercel. They live in `web/` next
to the SPA because Vercel requires `middleware.ts` and `api/` at the project's
Root Directory, which is `web/`. **Paths in this file are relative to `web/`.**

```
middleware.ts        edge middleware — runs on every request
api/og/{post,profile,tool}.ts        serverless: render a 1200×630 PNG card
lib/og/{api,bots,card,logo,meta-html,respond}.ts   shared helpers
lib/mobile/device.ts                 phone detection
```

## What it does

### 1. Real link previews for crawlers

The app is a client-rendered SPA, so a pasted profile or post link would show
the generic static card from `index.html` in WhatsApp, iMessage, X, LinkedIn,
Slack, and Discord. `middleware.ts` fixes that: it detects crawler User-Agents
via `lib/og/bots.ts`, fetches the real entity from the backend
(`lib/og/api.ts`), and returns a server-rendered meta document
(`lib/og/meta-html.ts`) pointing at an `api/og/*` image. Cached 300s browser /
3600s CDN, with a generic fallback when the entity doesn't resolve.

Real browsers are never touched — `isBot()` is a synchronous, no-I/O check that
returns immediately for ~99.9% of traffic.

**SEO (2026-10-10).** Search engines and AI search crawlers (DuckDuckBot,
Baiduspider, Yandex*, PetalBot, OAI-SearchBot, PerplexityBot, ClaudeBot, …) are
in `bots.ts` too — a match is also what keeps a crawler's *phone* UA (Googlebot
Smartphone) from being 302'd to an app store, which would hide the site from
mobile-first indexing. The meta document now carries `robots`, schema.org
JSON-LD (`ProfilePage` / `SocialMediaPosting` / `SoftwareApplication`) marked
**registration-walled** (`isAccessibleForFree: false` on `.lk-gated` —
humans must sign in to see the same content, so this is what keeps it from
reading as cloaking), an h1 without the "| Lokips" suffix, and a link home. An
entity that doesn't resolve still gets a preview card but `noindex` (no soft
404s). JSON-LD escapes `<` — the description is user text.

> **There is deliberately no `matcher` config.** Vercel compiles `matcher`
> through path-to-regexp, which doesn't reliably handle the `/@:rest*` shape
> (a literal `@` glued straight onto a param with no `/`) — the same matcher
> limitation that `src/components/HandleRedirects.tsx` works around in React
> Router v6. Running on every request was measured as cheaper than shipping an
> unverified matcher against production traffic. **Don't add one** without
> testing the `/@handle` route specifically.

### 2. Phone redirect

`lib/mobile/device.ts` detects phone User-Agents and 302s them **straight to the
store**: iPhone → App Store, Android (and any other phone) → Google Play
(`phoneDestination`, also used by the client fallback `src/lib/mobileGate.ts`).
Tablets aren't gated. Escape hatch: `?desktop=1` once, remembered in a cookie.
API paths and subresources are exempt. Until 2026-10-10 Android went to the
downloads page — that site is retired (see [downloads.md](downloads.md)); don't
point anything at it again.

## Gotchas

- **A stale comment in `middleware.ts:23` says the app is a HashRouter.** It
  isn't — `src/App.tsx:249` uses `BrowserRouter`. The surrounding reasoning
  (an SPA can't render per-URL server-side, so preview detection must be
  UA-based) still holds; only the router name is wrong.
- **These files are outside `src/` and outside `tsconfig.app.json`'s `include`.**
  `npm run typecheck` does **not** check them. They're covered by
  `tsconfig.node.json`. A type error here won't fail the web typecheck.
- **They import with `.js` extensions** (`./lib/og/bots.js`) because the edge
  runtime resolves ESM at runtime. That's correct, not a mistake to "fix".
- **The Vercel project's Root Directory is `web/`** (a dashboard setting, not in
  the repo), so nothing outside `web/` is uploaded. (`.vercelignore` is gone;
  Netlify's equivalent is Base directory `web/`.)
- `web/netlify.toml` (was `vercel.json`) holds the SPA fallback and the security headers, including a CSP
  whose allowlist covers Razorpay, Unsplash, Supabase, and S3. Adding a
  third-party script or image host means editing that CSP.
- **No overlap with `backend/`.** This tier only *reads* from the API to build
  cards. Don't add business logic here; it belongs in Fastify.

## Related

[web.md](web.md) for the SPA this wraps · [deploy.md](deploy.md) for the backend's
separate (non-Vercel) deployment.

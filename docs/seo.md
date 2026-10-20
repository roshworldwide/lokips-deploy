# SEO — how lokips.com is served, and what is implemented

**Last verified: 2026-10-19.** Spec: `Lokips_SEO_Implementation.md` (section numbers below refer to it).

This file answers task 8 ("find out how lokips.com is served") and is the running
record for task 17 (every route, its template, its visibility rule, the file that
implements it).

## 1. How lokips.com is served today

**Decided 2026-10-20: Netlify.** The renderer is being built for a Netlify
Function.

**But today lokips.com is still served by Vercel, and it is switched off.**
Not Netlify, whatever `web/netlify.toml` and `context/web.md` imply.

```
$ curl -sI https://lokips.com/
HTTP/1.1 402 Payment Required
Server: Vercel
X-Vercel-Error: DEPLOYMENT_DISABLED
```

Same for `www.lokips.com` and `about.lokips.com`. The backend is unaffected:
`https://api.lokips.com/health` → 200, `/api/v1/feed` → 200.

So there are two separate problems stacked on top of each other:

1. **The site is down.** Every request — including Googlebot's — gets `402
   Payment Required`. This is a Vercel account/billing state
   (`DEPLOYMENT_DISABLED`), not a code or config problem, and nothing in this
   repo can fix it.
2. **Hosting is half-migrated.** The repo has moved to Netlify
   (`web/netlify.toml`, committed `VITE_API_URL`, CSP and cache headers; the
   Vercel edge files are described as "dormant" in `context/web.md`), but DNS
   still points at Vercel. Either the Netlify site was never made live or the
   DNS cutover never happened.

### Why this blocks the SEO work, not just delays it

A 402 is not neutral. Google retries a few times and then starts dropping the
URL from the index; link-preview bots simply show nothing. Building the
renderer against a domain that answers 402 cannot be tested end to end, and
every day it stays up costs indexed pages we are about to spend weeks trying to
win. **Fix hosting first.** Submitting a sitemap (section 8) while the site
returns 402 would be actively harmful.

### Where the renderer runs

Section 5.1's table has no Netlify row. It does not need one: Netlify runs the
renderer with no hosting move.

- **Function:** `web/netlify/functions/render.mts`, Node 20.
- **Routing:** the SPA fallback in `netlify.toml` changes from
  `/* -> /index.html  200` to `/* -> /.netlify/functions/render  200`, with the
  asset rules kept above it so real files in `dist/` still win. **That fallback
  is the bug in section 1** — it is why `/profile/{handle}` returns homepage
  HTML — so the renderer must replace it, not sit behind it.
- **Caching:** Netlify honours `Cache-Control` with `s-maxage` and
  `stale-while-revalidate` on its CDN, which is what section 5.4 needs. Use
  `Netlify-CDN-Cache-Control` where the browser and the CDN should differ.
- **Template:** section 5.6 step 2 still applies — copy `dist/index.html` into
  the function bundle as `template.html` via `included_files`, so a warm
  function never serves a template naming deleted asset hashes.
- **CSP:** `script-src 'self' 'unsafe-inline'` already permits the section 5.8
  preload script. `connect-src` needs no change, because the renderer calls the
  SEO API server-side, not from the browser.

Sitemaps (section 8) get their own redirect rules to the same function, above
the catch-all.

## 2. What is implemented

| Step | Status | Where |
|---|---|---|
| 0 — drop the hard-coded canonical / `og:url` | **done** | `web/index.html` |
| 8 — how the site is served | **done** | this file |
| 9 — path URLs, `#/` redirect, Vite `base` | **done** | `web/src/main.tsx`; Vite `base` already defaults to `/` |
| 10 — `src/routes.ts`, the one route list | **done** | `web/src/routes.ts` + `routes.test.ts` |
| 11 — shared SEO module (escaping, truncation, linkify) | **done** | `web/src/seo/escape.ts` + `escape.test.ts` |
| 11 — meta builders (`headHtml`, per-page `*Meta`) | not started | needs the section 10.3 API shape first |
| 12–17 | not started | — |

### Step 0 (done)

`web/index.html` had, on every URL the SPA served:

```html
<meta name="robots" content="index, follow" />
<link rel="canonical" href="https://lokips.com/" />
<meta property="og:url" content="https://lokips.com/" />
```

All three are removed. The canonical was the damaging one: it told Google that
`/profile/bapu`, `/post/123` and every other path were the homepage, so only the
homepage could rank. `og:url` did the same for link previews. The `robots` tag
went because `index, follow` is already the default and the renderer will add a
robots tag only where one is needed (section 9.2).

Nothing replaces them in the file. Per-page canonical and `og:url` are the
renderer's job — until it exists, having no canonical is strictly better than
having a wrong one pointing every page at `/`.

**Not yet added:** the `<!--seo-head:start/end-->`, `<!--seo-body:start/end-->`
and `<!--seo-preload-->` markers (section 9.2). They are inert without the
renderer, so they land with it.

## 3. Routes, templates and visibility

`web/src/routes.ts` is the single list. `routes.test.ts` fails if `App.tsx`
routes a path the list doesn't know, because the renderer answers 404 for
anything unlisted.

### The spec's URLs vs this app's

Section 3.1 says keep a path the app already has; add new ones only where none
exists. Four of the spec's illustrative URLs don't match this app, and the app
wins:

| Spec | This app | Why |
|---|---|---|
| `/web-network` | `/ai-network` | `ROUTE_PATHS.AI_NETWORK`; `/marketplace` already redirects to it |
| `/tools/{toolSlug}` | `/tool/{id}` | `ROUTE_PATHS.TOOL_DETAIL`. Tools are addressed by id — there is no slug column, so `/tools/category/{slug}` has nothing to build on either |
| `/clip/{clipId}` | `/post/{postId}` | Clips **are** posts. Section 3.1 explicitly allows this: use the clip template when the post is a clip |
| `/opinions/{topicId}/{slug}` | `/opinions/{slug}` | `pages/Opinions.tsx` resolves a topic by slug alone, and slugs are letters/digits only so they can't collide with `my-opinions` or `new-topic` |

### Public, but with no app page yet

`/hashtag/{tag}` and `/trending` are in the spec's P1 list and have **no route
in this app** — hashtag search lives on `/search` (which is noindex) and
trending is a sidebar widget. They sit in `PLANNED_ROUTES`, not
`PUBLIC_ROUTES`, deliberately: listing a route the app can't render would have
the renderer serve good HTML that React then replaces with a 404, which is
worse than not being indexed. Each needs an app page before it moves up.

### `/social` duplicates `/`

Both render `Social`. `/social` stays indexable because it is shared in the
wild, but its template must set `canonical` to `/`, not to itself.

### The real handle rule

`usernameRegex` in `backend/src/routes/auth.routes.ts` is
`/^[a-z][a-z0-9_]{2,19}$/` — lowercase, must start with a letter, 3–20
characters, underscores, **no dots**. The spec sketch's `[A-Za-z0-9_.]{1,30}`
would accept `/profile/a`, `/profile/John.Doe` and 30-character handles that
cannot exist, so the renderer would spend an SEO API call before 404ing.
`routes.ts` uses the real rule.

Two consequences:
- Canonical handle casing is **lowercase** (the signup schema calls
  `.toLowerCase()` before validating), so `canonicalHandleCase` lowercases.
- Section 5.1.1's worry about a handle like `john.doe` being mistaken for a
  file does not apply here.

## 4. The phone gate blocks Googlebot

**This is the biggest single SEO blocker in the codebase, and the spec does not
mention it.**

`web/src/main.tsx` calls `enforceMobileGate()` before React mounts. It
classifies the user agent with `detectPhone` (`web/lib/mobile/device.ts`) and,
for a phone, does `window.location.replace()` to the App Store or Google Play.
The web app is desktop/tablet only by design.

The Android pattern is `/Android.*Mobile/i`. Googlebot's smartphone user agent
is:

```
Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36
(KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36
(compatible; Googlebot/2.1; +http://www.google.com/bot.html)
```

It contains `Android` and `Mobile`, so **it matches**. Verified against the
live regexes; bingbot's mobile UA matches too. Link-preview bots (WhatsApp,
Twitterbot, facebookexternalhit) do not.

Google is **mobile-first**: the smartphone crawler is the primary crawler for
effectively all sites. Googlebot runs JavaScript, so it executes the gate and
follows the redirect. The result is that every Lokips URL answers Googlebot
with an off-site redirect to the Play Store, and Google cannot index any of
it — no renderer, template or sitemap changes that.

Google's own guidance is explicit that redirecting smartphone users to an app
store instead of the requested content is a mobile-usability fault.

### Options

1. **Exempt crawlers from the gate** — smallest change: return early from
   `detectPhone` (or `enforceMobileGate`) for known crawler UAs. Note this
   *is* user-agent detection, which section 5 forbids for *rendering*; it is
   different in kind here, because it makes the bot's experience match the
   desktop visitor's rather than giving the bot special content. No cloaking:
   the HTML served is identical.
2. **Serve the web app to phones** and drop the gate. Best for SEO — the
   crawler sees what a human on a phone sees — but a product decision, and the
   app is explicitly desktop/tablet-only today.
3. **Keep the gate, accept that Lokips cannot rank.** Then most of this spec is
   not worth building.

Option 1 unblocks the work without changing the product. It needs Bapu's
decision either way, and it should land **before** step 12: there is no point
rendering perfect HTML for a crawler that is redirected away before reading it.

The same check lives twice (`web/lib/mobile/device.ts` is shared by
`middleware.ts` and `src/lib/mobileGate.ts`), so the fix belongs in
`detectPhone` to cover both. The Vercel middleware is dormant on Netlify, but
it would reintroduce the bug server-side if Vercel ever came back.

## 5. Open questions for Bapu

In rough order of how much they block:

1. **Clear the 402.** lokips.com answers `402 Payment Required` to every
   request, Googlebot included. Nothing else here matters until it serves.
   (Hosting target is settled: Netlify.)
2. **The phone gate** (section 4). Decide option 1, 2 or 3. Until then no page
   can be indexed, whatever the renderer does.
3. **Profiles and Opinions behind the login wall** (below).

- **Profiles and Opinions are currently behind the login wall again.**
  `web/src/lib/publicRoutes.ts` lists neither as public, so a logged-out visitor
  cannot read them. Profiles are the spec's #1 SEO opportunity (section 1) and
  Opinions topic pages are meant to be indexed (decision 2.4). The renderer
  serves its own HTML and so would still work, but section 9.6 requires the app
  itself to show public content to logged-out visitors — Google reads what the
  app renders, not only the first response. These two have to agree.

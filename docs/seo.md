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
| 9 — path URLs, `#/` redirect, Vite `base` | **done** | `web/src/main.tsx` |
| 9.2 — template markers | **done** | `web/index.html`, gated by `web/scripts/check-seo-template.mjs` |
| 10 — `src/routes.ts`, the one route list | **done** | `web/src/routes.ts` |
| 11 — shared SEO module | **done** | `web/src/seo/{escape,meta,home}.ts` |
| 12 — the renderer | **done** | `web/netlify/functions/render.mts` + `render-body.mjs` |
| 13 — `robots.txt` | **done** | `web/public/robots.txt` |
| 13 — sitemap routes | **done** | `render.mts` proxies; `seo.routes.ts` serves |
| 15 — `/hashtag/:tag` | **done** | `web/src/pages/HashtagPage.tsx` + `/seo/hashtag/:tag` + `sitemaps/hashtags.xml` |
| 15 — `/trending` | **done** | `web/src/pages/TrendingPage.tsx` + `/seo/trending` + the `pages` sitemap |
| 10.7 — IndexNow (P2) | **done** | `backend/src/lib/indexNow.ts`; needs `INDEXNOW_KEY` + the key file |
| 11 — iOS / Android | **handed off** | section 7 below |
| 12 — `web_landing` event | **done** | `web/src/seo/landing.ts`, fired from `AuthGuard` |
| 13.2 — manual pre-submission checks | **documented** | section 6 below |
| 17 — the route table | **done** | section 3 below |
| — phone gate unblocked for crawlers | **done** | `web/lib/mobile/device.ts` |
| — profiles and Opinions reopened | **done** | `web/src/lib/publicRoutes.ts` |
| A1 — read the schema | **done** | recorded in `context/backend.md` |
| A2 — migration | **done** | `backend/src/migrations/055_seo_search_visibility.ts` |
| A3 — visibility functions + unit tests | **done** | `backend/src/lib/seoVisibility.ts`, `test/seo-visibility.test.ts` (54 tests) |
| A4 — SEO read API | **done** | `backend/src/routes/seo.routes.ts` |
| A5 — sitemap API | **done** | same file, `/seo/sitemaps/*` |
| A6 — `search_visible` in the settings API | **done** | `users.routes.ts` (`searchVisible`), `serializers.ts` |
| A7 — media | **already satisfied** | the `onSend` hook in `server.ts` rewrites S3 URLs to `/api/v1/media/<key>`, which is the stable non-expiring URL section 10.6 asks for. No thumbnail or share-size variants exist |
| 9.3 — real `<a href>` links in the feed | **done** | `web/src/components/Cards.tsx` + `Cards.crawlable.test.ts` |
| 9.4 — `usePageMeta` on in-app navigation | **done** | `web/src/seo/usePageMeta.ts` |
| 9.7 — image alt / width / height / loading | **partly** | `FeedImage.tsx` takes them; nothing passes real dimensions yet (needs the feed read path to expose `mediaMeta`) |
| 5.8 — the app reads the preload JSON | **done** (reader) | `web/src/seo/preload.ts`; no page consumes it yet |
| 9.10 — "Show my profile in search engines" setting | **done** | `Settings.tsx`, `users.routes.ts` |
| 15 — Search Console / Bing | Bapu | needs his Google and Microsoft accounts |

**Both halves exist now.** The renderer calls `/api/v1/seo/*`, which is built.
What is still missing is runtime, not code: lokips.com answers 402, DNS has not
moved to Netlify, and `SEO_API_KEY` is unset — and with it unset the SEO API
answers 401 by design, so the renderer falls back to a generic head.

Note the path prefix: the spec writes `/v1/seo/...`, but this backend mounts
everything under `/api/v1`, so the real base is `/api/v1/seo/...`. `routes.ts`
and the renderer were corrected to match; the spec's version would have 404ed
every call.

### What to set in Netlify

Site configuration → Environment variables:

| Variable | Value |
|---|---|
| `SEO_API_URL` | `https://api.lokips.com` |
| `SEO_API_KEY` | the backend's `X-SEO-Key` value |

Generate the key with `openssl rand -hex 32` and set the SAME value in two
places: `SEO_API_KEY` on Netlify (for the renderer) and `SEO_API_KEY` in the
backend's environment. The backend validates a minimum of 32 characters.
Until both are set the SEO API answers 401 and no page can be indexed.

Neither may ever take a `VITE_` prefix — that bakes the key into the browser
bundle. With them unset the renderer still serves the app, with a generic head.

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

### Task 17: every route, its template, its rule and its implementation

| URL | Template | Visibility rule | Implemented in |
|---|---|---|---|
| `/` | `homeMeta` + `HOME_BODY` + hub links | always `index` | `seo/meta.ts`, `render-body.mjs` `homeBody` |
| `/social` | — | **301 → `/`** (the API answers `canonicalPath: '/'`) | `render.mts` canonical check |
| `/profile/{handle}` | `profileMeta` + `ProfilePage` JSON-LD | `userState` (§4.1) | `seoVisibility.ts`, `/seo/profile/:handle` |
| `/post/{id}` | `postMeta` + `SocialMediaPosting` / `VideoObject` | `postState` (§4.2) | `seoVisibility.ts`, `/seo/post/:id` |
| `/hashtag/{tag}` | `hashtagMeta`, no JSON-LD | `hashtagState` — 3+ indexable posts in 30 days | `/seo/hashtag/:tag`, `HashtagPage.tsx` |
| `/trending` | `trendingMeta`, no JSON-LD | `trendingState` — always `index` | `/seo/trending`, `TrendingPage.tsx` |
| `/opinions` | static meta | `index` (fixed page) | `STATIC_PAGE_META` in `render.mts` |
| `/opinions/{slug}` | `opinionsMeta`, **no JSON-LD ever** | `opinionsTopicState` + `SEO_INDEX_OPINIONS` | `/seo/opinions/:slug` |
| `/tool/{id}` | `toolMeta` + `SoftwareApplication` | `toolState` — `is_published` | `/seo/tool/:id` |
| `/ai-network` | static meta | `index` (fixed page) | `STATIC_PAGE_META` |
| `/videos` | static meta | `index` (fixed page) | `STATIC_PAGE_META` |
| Profile tabs, reply-as-thread, `/u/`, `/followers/` | generic head | `noindex, follow` | `APP_ONLY_ROUTES` |
| `/messages`, `/settings`, `/notifications`, `/saved`, dashboards, `/publish`, `/ads-office`, editors | generic head | `noindex, nofollow` + `robots.txt` | `APP_ONLY_ROUTES` + `public/robots.txt` |
| `/search`, `/search/results` | generic head | `noindex, follow` + `robots.txt` | same |
| `/auth`, `/login`, `/signup`, `/onboarding` | generic head | `noindex` | `APP_ONLY_ROUTES` |

Sitemaps: `/sitemap.xml` (index) → `pages`, `profiles-YYYY-MM`,
`posts-YYYY-MM-DD`, `hashtags`, `tools`, and `opinions` when
`SEO_INDEX_OPINIONS`. The profile and post buckets run `userState` /
`postState` over their rows, so **a sitemap entry and its page cannot
disagree** — that is enforced by construction, not by keeping two filters in
step.

Still not built: `/tools/category/{slug}`. Categories are page state in Web
Network, not a URL, and `tools.category` is free text with no slug — so there
is nothing to key a canonical URL on yet. It stays in `PLANNED_ROUTES`.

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

### `/hashtag/:tag` had to be built, not deferred

It is now a real page (`pages/HashtagPage.tsx`, reading
`GET /posts/by-hashtag/:tag`), with an SEO endpoint and a sitemap bucket.

Deferring it was not actually an option. `linkify` turns every `#tag` in every
post, bio and tool description into `/hashtag/<tag>`, and the server-rendered
homepage links the top ten tags the same way — so while the route was only in
`PLANNED_ROUTES` the renderer answered **404 for all of them** and the site
emitted dead internal links at scale. That is worse than having no tag links.

Not to be confused with `pages/HashtagSearch.tsx`, which is mounted at
`/search`, built entirely on `demoPosts` fixtures, and noindex.

`/trending` is still unbuilt and stays in `PLANNED_ROUTES`: nothing links to it
yet, so it costs nothing to leave out.

### How requests reach the renderer

`public/_redirects` (which Netlify reads **before** `netlify.toml`, first match
wins):

```
/sitemap.xml   /.netlify/functions/render  200
/sitemaps/*    /.netlify/functions/render  200
/*             /.netlify/functions/render  200
```

The SPA fallback that used to be in **both** `public/_redirects` and
`netlify.toml` is gone from both. Having it in two places was easy to miss:
removing it from `netlify.toml` alone would have changed nothing, because
`_redirects` wins.

Real files in `dist/` still beat a 200-rewrite, so `/assets/...` and
`/favicon.ico` are served statically with no rule. The renderer also declares
`excludedPath` for them, which is the belt to that braces.

Sitemap paths come first so they can never be answered with HTML — HTML in a
sitemap slot makes Search Console reject the whole submission.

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

## 4. The phone gate blocked Googlebot (fixed)

**Fixed 2026-10-20.** It was the biggest single SEO blocker in the codebase,
and the spec does not mention it.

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

### The fix

`detectPhone` now returns null for a known crawler (`isCrawler` in
`web/lib/mobile/device.ts`), so the gate never fires for one. Both halves of
the gate share that module — `middleware.ts` and `src/lib/mobileGate.ts` — so
one change covers both, and the dormant Vercel middleware cannot reintroduce
the bug server-side if Vercel ever comes back.

This is **not** cloaking, and not the user-agent bot detection section 5
forbids. That rule is about serving bots *different content*; here the HTML is
byte-identical to a desktop visitor's and all the change does is decline to
redirect the crawler away from it.

The crawler list is explicit rather than a `/bot/i` match: some real phone UAs
contain "bot" inside a build token, and a false positive would hand a phone
user the desktop app. Covered: Googlebot and its variants, bingbot, Applebot,
DuckDuckBot, Yandex, Baidu, the AI search crawlers, and the link-preview
fetchers (which never matched the phone patterns anyway, but are listed so a
future pattern change cannot start gating them).

`src/lib/mobileGate.test.ts` asserts Googlebot-smartphone is not gated and
that a real iPhone and Android phone still are.

Two product options remain open, and neither is needed for indexing now:
serving the web app to phones instead of redirecting (best for SEO, since the
crawler would see exactly what a human sees), or leaving the gate as is for
humans, which is what we have done.

## 5. The app was overwriting the server's head

Found while wiring section 9.4, all fixed on 2026-10-21. Worth recording
because each one would have quietly undone the renderer, and a reviewer reading
only the renderer would not see them.

`components/SEO.tsx` ran on mount — **including the first page load** — and:

- overwrote the server's per-page title and description with a generic one,
  which any crawler rendering the DOM then reads instead;
- wrote `<link rel="canonical">` defaulting to
  `window.location.origin + pathname`. That puts a self-canonical on app-only
  routes and 404 views where the renderer deliberately emits none, and on
  non-canonical casings like `/profile/Bapu`. Same class of bug as the
  hard-coded homepage canonical this project began by deleting;
- rewrote `document.title` three times through `setTimeout`, and called
  `history.replaceState` for no reason.

It is now a thin wrapper over `usePageMeta`, which **does nothing on the first
page load** and never invents a canonical. Its props are unchanged, so none of
the 16 call sites needed editing.

Four more, each its own hazard:

| Where | Was | Now |
|---|---|---|
| `Marketplace.tsx` | An effect that **removed** `meta[name=description]`, `og:title` and `og:description` on mount, then dispatched a fake `resize` to "force a re-render of the SEO component" | Deleted. It left `/ai-network` with no description at all for a crawler reading the DOM |
| `Videos.tsx` | `document.title = 'Clips \| Lokips'` on mount | `usePageMeta`, so a direct load of `/videos` keeps the server's title |
| `Messages.tsx`, `Settings.tsx` | A canonical on two `noindex, nofollow` routes | Removed. A canonical asks Google to consolidate signals onto a page we have told it to ignore |
| `ToolDetail.tsx`, `Profile.tsx` share | `window.location.origin` | `https://lokips.com`. On a Netlify **preview deploy** the old code canonicalised the preview to itself, which is how preview domains get indexed, and shared links pointed at a host nobody else can open |

`keywords` is accepted and ignored by `SEO`. `<meta name="keywords">` has done
nothing for Google since 2009; dropping the prop from every caller would be
churn, so it is swallowed in one place instead.

## 6. Before submitting the sitemap (section 13.2)

Run these against the live site once hosting is sorted. **Do not submit
`/sitemap.xml` to Search Console until they pass** — a sitemap full of URLs
that answer 402, 404 or `noindex` teaches Google to distrust the file.

```bash
# 1. Each page type returns its OWN title and canonical, not the homepage's.
for u in / /profile/<handle> /post/<id> /hashtag/cricket /trending /ai-network; do
  echo "== $u"; curl -s "https://lokips.com$u" | grep -E '<title>|rel="canonical"' | head -2
done

# 2. robots.txt and the sitemap index are XML, not HTML.
curl -s https://lokips.com/robots.txt | head -5
curl -s https://lokips.com/sitemap.xml | head -5

# 3. A dead post must be 410 or 404 — never 200 with an empty page.
curl -s -o /dev/null -w '%{http_code}
' https://lokips.com/post/definitely-not-a-real-id

# 4. A mixed-case handle 301s to lowercase.
curl -s -o /dev/null -w '%{http_code} %{redirect_url}
' https://lokips.com/profile/<Handle>

# 5. Googlebot is NOT redirected to the Play Store (section 4).
curl -s -o /dev/null -w '%{http_code} %{redirect_url}
'   -A 'Mozilla/5.0 (Linux; Android 6.0.1) AppleWebKit/537.36 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'   https://lokips.com/profile/<handle>
```

Then, by hand:
- **Google Rich Results Test** on a profile, a post and a clip: `ProfilePage`,
  `SocialMediaPosting` and `VideoObject` detected with no errors.
- **Link previews**: paste a profile and a post link into WhatsApp; check the
  Facebook Sharing Debugger and the LinkedIn Post Inspector.
- **Lighthouse mobile** on a profile and a post: SEO 100, and the Core Web
  Vitals targets in section 9.8.
- **Turn a test account's "Show my profile in search engines" off**: its
  profile should be `noindex` within ~20 minutes (5 min page cache + 10 min
  stale-while-revalidate + 1 min API cache) and gone from the next sitemap.
- **Deploy twice while a page is open**: no blank page, no missing assets.

Monitoring once live (section 14): alarm when `seo_render_fallback` exceeds 2%
of requests over 15 minutes, watch `seo_bad_redirect`, renderer p95 on cache
misses (target ≤300 ms) and the 5xx rate on `/api/v1/seo/*`. **If a WAF or rate
limit is ever added, never block Googlebot or Bingbot** — verify them by
reverse DNS before limiting.

## 7. Handed to the iOS and Android developers (section 11)

Three items, none of which the web work can do:

1. **Add the same "Show my profile in search engines" switch** to each app's
   privacy settings, bound to `search_visible`. The API is ready:
   `PATCH /api/v1/users/me` accepts `{ "searchVisible": boolean }` and
   `GET /api/v1/auth/me` returns `searchVisible`. Use the exact copy in
   `web/src/pages/Settings.tsx` — including the sentence about replies, which
   is there because the setting genuinely cannot hide them.
2. **Share sheets must share the canonical web URL** —
   `https://lokips.com/post/{id}`, `https://lokips.com/profile/{handle}` (the
   handle lowercased) — never a `#` link and never an app-scheme link. Shared
   links are how Google and WhatsApp see Lokips at all.
3. **After the hosting move, confirm `/.well-known/apple-app-site-association`
   and `/.well-known/assetlinks.json` still load.** The renderer declares both
   in its `excludedPath`, so they stay on the static origin — but verify after
   the DNS cutover, because if they 404 those links stop opening the apps.

## 8. Open questions for Bapu

In rough order of how much they block:

1. **Clear the 402 and finish the Netlify cutover.** lokips.com answers `402
   Payment Required` to every request, Googlebot included. Nothing in this file
   matters until it serves. The repo is ready for Netlify; DNS still points at
   Vercel.
2. **Set `SEO_API_URL` and `SEO_API_KEY`** in the Netlify UI (see section 2).
   Without them the renderer serves a generic head and no page can be indexed.
3. **Run migration 055, then `npm run verify:seo`.** The backend API is built
   (`/api/v1/seo/*`) but **its SQL has never executed** — no Postgres was
   reachable while it was written, and hand-checking against the schema found
   six real bugs, so it should not be trusted until it runs. `verify:seo`
   `PREPARE`s all 29 statements in a read-only transaction that is rolled back:
   it resolves every table, column and type and executes nothing, so it is safe
   against production. Paste me the output and I'll fix what fails.

   **Never point `npm test` at production** — the backend test harness calls
   `resetSchema` in `beforeAll` and would drop the tables.

   Why I could not just run it here: there is no Postgres on this machine and
   `embedded-postgres` **cannot start on Windows at any version**. Its
   `postgres -V` prints `16.14
` and `initdb` compares that byte-for-byte
   against `...16.14
`, so the stray `` fails initdb's version check. Verified
   on 18.4, 16.14 and the copy in `backend/node_modules`, with the package's
   own `hydrate-symlinks.js` postinstall run by hand. It is a packaging bug, not
   a configuration one.

   In its place, `backend/test/seo-sql-columns.test.ts` reconstructs the schema
   from `schema.pg.sql` + every migration + `bots/schema.ts` and asserts that
   every `alias.column` in the SEO SQL resolves. That catches the ONE class of
   error that has actually happened here (six times), with no database. It
   cannot catch a type error, a bad plan or a wrong parameter count — which is
   why `verify:seo` is still the thing that closes this.

   It was mutation-tested: reintroducing the real `follows.following_id` bug
   must make it fail. The first version passed, because it only scanned
   backtick templates and so silently ignored every `.prepare('SELECT ...')`.
   If you extend that file, mutate it and watch it fail before trusting it.
4. **Does Lokips have an official X handle?** `TWITTER_SITE` in
   `src/seo/home.ts` is null, so `twitter:site` is omitted. A wrong handle
   would credit every shared Lokips link to someone else's account, so it is
   better left out than guessed. Same for the Instagram, LinkedIn and YouTube
   URLs in `ORG_SAME_AS` — a wrong `sameAs` merges the Lokips entity with
   another in Google's knowledge graph.
5. **Confirm the legal name.** `ORG_LEGAL_NAME` is "Lenn Chartered Private
   Limited", taken from the spec's section 6.1 example. It goes into the
   Organization structured data on the homepage, so it should be right.
6. **IndexNow key (optional, P2).** Generate one, set `INDEXNOW_KEY` in the
   backend env, and serve the same value at `https://lokips.com/<key>.txt`.
   Without both halves every ping is discarded. Google ignores IndexNow
   entirely — this is Bing, DuckDuckGo and Yahoo only.

Settled on 2026-10-20:
- Hosting: **Netlify**.
- Profiles and Opinions: **reopened** to signed-out visitors.
- SEO API auth: **`SEO_API_KEY` env var**, set in the Netlify UI, never committed.

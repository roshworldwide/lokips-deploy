# SEO — how lokips.com is served, and what is implemented

**Last verified: 2026-10-19.** Spec: `Lokips_SEO_Implementation.md` (section numbers below refer to it).

This file answers task 8 ("find out how lokips.com is served") and is the running
record for task 17 (every route, its template, its visibility rule, the file that
implements it).

## 1. How lokips.com is served today

**Answer: Vercel — and it is currently switched off.** Not Netlify, whatever
`web/netlify.toml` and `context/web.md` imply.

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

### Where the renderer should run, once hosting is settled

Section 5.1's table has no Netlify row. It does not need a hosting move:

| If lokips.com ends up on | Renderer | How requests reach it |
|---|---|---|
| **Netlify** (where the repo already points) | **Netlify Function**, Node 20, `web/netlify/functions/render.ts` | Replace the SPA fallback in `netlify.toml` — `/* → /index.html 200` becomes `/* → /.netlify/functions/render 200`, with the asset rules kept above it so real files in `dist/` still win |
| Vercel (status quo, once re-enabled) | Vercel Function `api/render.ts` (Node runtime) | Section 5.7 |
| S3 + CloudFront | Node 20 Lambda + Function URL | Section 5.1.1 |

Netlify is the cheaper path: the build config, headers and env are already
written and committed. Two things to carry over from section 5.1.1 whichever we
pick:

- **The SPA fallback is the bug in section 1.** `netlify.toml` currently has
  `/* → /index.html` with `status = 200`, which is exactly why
  `/profile/{handle}` returns homepage HTML. The renderer replaces that rule; it
  must not sit behind it.
- **The CSP will need a line.** `script-src 'self' 'unsafe-inline'` already
  permits the section 5.8 preload script, but `connect-src` lists only
  `api.lokips.com` — fine, since the renderer calls the SEO API server-side, not
  from the browser.

## 2. What is implemented

| Step | Status | Where |
|---|---|---|
| 0 — drop the hard-coded canonical / `og:url` | **done** | `web/index.html` |
| 8 — how the site is served | **done** | this file |
| 9–17 | not started | — |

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

To be filled in as the templates land (task 17). One row per route: canonical
URL, template (section 6.x), visibility rule (section 4 / `src/routes.ts`), and
the file that implements it.

## 4. Open questions for Bapu

- **Hosting:** finish the Netlify move, or re-enable Vercel and stay? This
  decides where the renderer goes and should be answered before step 12.
- **Profiles and Opinions are currently behind the login wall again.**
  `web/src/lib/publicRoutes.ts` lists neither as public, so a logged-out visitor
  cannot read them. Profiles are the spec's #1 SEO opportunity (section 1) and
  Opinions topic pages are meant to be indexed (decision 2.4). The renderer
  serves its own HTML and so would still work, but section 9.6 requires the app
  itself to show public content to logged-out visitors — Google reads what the
  app renders, not only the first response. These two have to agree.

# Lokips Downloads

A standalone static site for distributing the Lokips app: the Android APK is
served directly, and the store routes are reserved now so links printed
anywhere (emails, QR codes, the app's own "Get the app" prompts) keep working
the day the store listings go live.

Deploys independently of the main Vite app — plain HTML, CSS and one script, no
build step and no external requests. The folder is named for the host it serves:
`downloads.lokips.com`.

## Design

Monochrome. Every colour is a pure neutral (chroma 0), so contrast, weight and
hairline rules carry the hierarchy instead of a brand tint. Structure is drawn
with 1px borders rather than shadows and rounded cards — the page reads as a
release sheet, not a landing page. Inter 400/500/600 and JetBrains Mono 400,
self-hosted from the same `@fontsource` subsets the app uses.

## Files

| File | What it is |
| --- | --- |
| `config.js` | **The only file you edit for a release.** Version, APK metadata, store URLs, changelog. |
| `index.html` | Page markup. |
| `styles.css` | Tokens, hairline grid, layout. Light and dark. |
| `app.js` | Binds `config.js` to the DOM, resolves the store short-links, highlights the visitor's platform. |
| `vercel.json` | Redirects, security headers, APK content type. |
| `.vercelignore` | Keeps `*.md` out of the upload — everything else here is served publicly. |
| `robots.txt`, `sitemap.xml` | Crawl directives. |
| `fonts/` | Self-hosted Inter 400/500/600/800 + JetBrains Mono 400. |
| `lokips-logo.jpg` | Brand mark, used in the header and as the favicon. |
| `lokips-latest.apk` | The build being served. **Not in git** — `*.apk` is gitignored repo-wide. |
| `DESIGN-BRIEF.md` | Design spec and token reference. Not deployed. |

## Reserved routes

| Route | Goes to |
| --- | --- |
| `/apk` | The APK file directly — the stable link to hand out. |
| `/android`, `/play` | Google Play once `stores.play` is set; otherwise the platform section with the Android cell highlighted. |
| `/ios`, `/appstore` | The App Store once `stores.appStore` is set; same fallback. |
| `/web` | `lokips.com`. |
| `/download` | The page itself. |

The short links resolve through `config.js`, so switching a store on is a
one-line change in one file — `vercel.json` never needs touching.

## Shipping a new APK

1. Drop the signed APK into this folder as `lokips-latest.apk`.
2. Get its size:

```bash
stat -c%s downloads.lokips.com/lokips-latest.apk
```

3. Update `version`, `releasedOn`, `apk.filename`, `apk.bytes` and prepend a
   `changelog` entry in `config.js`.
4. Redeploy.

Keep `apk.url` pointed at `/lokips-latest.apk` so `/apk` and every printed link
stay stable across releases. If you would rather host the binary elsewhere
(GitHub Releases, R2, S3), set `apk.url` to that absolute URL — the page does
not care where the file lives.

## Turning on a store

In `config.js`:

```js
stores: {
  play: 'https://play.google.com/store/apps/details?id=com.lokips.app',
  appStore: 'https://apps.apple.com/app/lokips/id0000000000',
  web: 'https://lokips.com',
},
```

Each URL you fill in flips its cell from "Not yet available" to a live button
and activates the matching short link. Leave a value as `null` to keep it
locked.

## Local preview

```bash
npx serve downloads.lokips.com -p 4321
```

Serve from the folder root — the page uses absolute paths (`/styles.css`,
`/fonts/…`), which is also how it is served in production.

## Deploying

From this folder, as its own Vercel project:

```bash
vercel --cwd downloads.lokips.com --prod
```

The APK is gitignored, so a Git-connected deploy will not carry the binary.
Either deploy this folder from the CLI (which uploads local files), or point
`apk.url` at an external host.

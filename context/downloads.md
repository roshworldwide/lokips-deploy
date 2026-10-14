# Downloads site — `downloads.lokips.com/`

**Last verified:** 2026-09-27 · Static HTML/CSS/JS, no build step, 17 files

> **Retired 2026-10-10 — kept, not live.** The `downloads.lokips.com` DNS
> record was removed and nothing links here any more: phones on lokips.com go
> straight to the App Store / Google Play ([edge.md](edge.md)). The code stays
> in the repo on purpose (product decision: decouple, don't delete) — the old Vercel
> project `downloads-lokips-com` still exists but has no domain. Everything
> below describes how it worked; re-linking it means restoring the DNS record
> and pointing `phoneDestination` back here.

Hosts the Android APK and links out to the app stores. Deployed to Netlify from
this directory (`netlify.toml`). No `package.json`, no bundler — `index.html` +
`styles.css` + `app.js` + `config.js`, served as-is.

## The one file you edit

**`config.js` is the single source of truth.** For a routine release you change
nothing else — the page reads every version string, the APK link, and the store
URLs from `window.LOKIPS_RELEASE`.

```js
window.LOKIPS_RELEASE = {
  version: '1.0.19',
  channel: 'Stable',
  releasedOn: '2026-08-28',
  apk: { url: '/lokips-latest.apk', filename: 'lokips-v1.0.19.apk',
         bytes: 5727581, minAndroid: 'Android 8.0+',
         abis: 'arm64-v8a, armeabi-v7a, x86_64' },
  // …store URLs
}
```

Store buttons are state-driven: `null` renders a locked **"In review"** tile;
a URL renders a live link **and** activates the short routes `/android` and
`/ios` (wired in `netlify.toml`) to forward there. So flipping a store from
"in review" to live is a one-value change.

## Releasing an APK

1. `cd android && ./gradlew bundleRelease` (or `assembleRelease` for the APK)
2. Drop the APK in this directory as `lokips-latest.apk`
3. Update `version`, `filename`, **`bytes`**, and `releasedOn` in `config.js`
4. Deploy

`bytes` is displayed to users — a stale value is visible and wrong. Get it from
the actual file, not from the previous release.

## Gotchas

- **Three independent version lines.** This page says `1.0.19`, but
  `android/app/build.gradle.kts` says `versionName 2.0.29` and iOS says `1.0.16`.
  They are not synchronised and nothing checks them. Confirm what you actually
  built before editing `config.js`.
- **`minAndroid` here says "Android 8.0+" while the app's `minSdk` is 24
  (Android 7.0).** One of the two is wrong — verify against the built artifact
  before trusting either. Not resolved as of this date.
- The APK is committed to the repo, so releases add binary weight to git history.
- `DESIGN-BRIEF.md` in this directory documents the intended look; read it before
  restyling.
- Also carries `robots.txt` and `sitemap.xml` — update the sitemap if you add a page.

## Related

[android.md](android.md) for what's being shipped · [ios.md](ios.md) for the iOS
version line.

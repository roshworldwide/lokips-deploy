# Android App Links — hosting `assetlinks.json`

The app now claims three lokips.com URL shapes (see the `autoVerify` intent-filter
in `app/src/main/AndroidManifest.xml`):

| URL                             | Opens                |
| ------------------------------- | -------------------- |
| `https://lokips.com/post/{id}`  | Post detail          |
| `https://lokips.com/tool/{id}`  | Tool detail          |
| `https://lokips.com/@{username}`| Profile              |

`www.lokips.com` is claimed too. Everything else on the domain is deliberately
left to the browser.

## Why this file is required

`android:autoVerify="true"` makes Android fetch

```
https://lokips.com/.well-known/assetlinks.json
```

when the app is installed. Only if that file lists this app's package and signing
fingerprint does Android mark the links **verified** — and only verified links
open the app silently, with no "Open with…" chooser.

**Until the file is live, shared links keep opening the browser.** The
intent-filter alone changes nothing a user would notice; they'd have to go to
Settings › Apps › Lokips › Open by default and enable the links by hand. So this
is the step that actually ships the feature.

## Deploying it

Serve `deploy/assetlinks.json` (in this repo) at **both** hosts:

- `https://lokips.com/.well-known/assetlinks.json`
- `https://www.lokips.com/.well-known/assetlinks.json`

Requirements Android enforces:

- `Content-Type: application/json`
- HTTP **200**, served over HTTPS with a valid certificate
- **No redirects** — not even http→https or apex→www. A redirect fails verification.

Because web is a Vercel SPA that rewrites `/(.*)` to `/index.html`, the file must
be excluded from that rewrite or it will return the HTML shell instead of JSON.
Dropping it at `web/public/.well-known/assetlinks.json` works — Vercel serves
static files before applying rewrites. Verify after deploy:

```bash
curl -sI https://lokips.com/.well-known/assetlinks.json
```

## ⚠️ Check the fingerprint before shipping

The fingerprint currently in `assetlinks.json` is from the local release keystore
(`keystore/lokips-release.jks`):

```
0C:63:85:9F:1D:C7:2F:5F:9D:1A:64:36:2E:CE:28:1A:F1:BC:9D:3A:16:27:0D:B4:9B:85:72:6F:1D:4A:D6:6F
```

**If Play App Signing is enabled** (it is by default for new apps), Google re-signs
the app with a different key, and *that* is the fingerprint devices see. The local
one is then only the upload key and verification will fail. Get the real one from

> Play Console › your app › Test and release › Setup › App signing › **App signing key certificate → SHA-256**

Listing both fingerprints is safe and is the usual setup — it keeps locally-built
release APKs working alongside Play builds:

```json
"sha256_cert_fingerprints": [
  "<Play app signing SHA-256>",
  "0C:63:85:9F:1D:C7:2F:5F:9D:1A:64:36:2E:CE:28:1A:F1:BC:9D:3A:16:27:0D:B4:9B:85:72:6F:1D:4A:D6:6F"
]
```

To re-derive the local one:

```bash
keytool -list -v -keystore keystore/lokips-release.jks -alias lokips
```

## Verifying on a device

```bash
adb shell pm get-app-links com.lokips.android
```

Look for `verified` next to each host. To re-run verification without reinstalling:

```bash
adb shell pm verify-app-links --re-verify com.lokips.android
```

Test routing directly (works regardless of verification state):

```bash
adb shell am start -a android.intent.action.VIEW -d "https://lokips.com/@christy"
```

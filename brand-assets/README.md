# Lokips brand assets — for the subdomain sites

Hand this folder to whoever builds `corporateview.lokips.com` and
`developerhelp.lokips.com`. It contains the favicon set generated from the
official Lokips mark (the same artwork as the iOS app icon), plus the exact
meta tags each site should ship.

## 1. Favicons

Copy everything in `favicons/` into the site's web root (so they resolve at
`/favicon.ico`, `/favicon-32x32.png`, and so on), then put this in `<head>`:

```html
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<meta name="theme-color" content="#000000">
```

## 2. corporateview.lokips.com

```html
<title>Corporate View by Lokips – Modern Professional Profile</title>
<meta name="description" content="Share your professional profile in a beautiful, modern way with Corporate View. Showcase experience, skills, and education visually — and let recruiters understand your strengths in seconds.">
<meta property="og:title" content="Corporate View – Modern Professional Profile by Lokips">
<meta property="og:description" content="Stop sending boring PDF resumes. Corporate View lets you share a clean, visual professional profile that recruiters and companies can understand instantly.">
<meta property="og:type" content="website">
<meta property="og:url" content="https://corporateview.lokips.com">
```

## 3. developerhelp.lokips.com

```html
<title>Developer Help by Lokips – Instant Developer Consultation</title>
<meta name="description" content="Stuck on a bug or technical issue? Get instant help from verified developers within minutes. Book a call starting at just ₹199 with Developer Help by Lokips.">
<meta property="og:title" content="Developer Help – Instant Developer Consultation">
<meta property="og:description" content="No more waiting days for freelancers. Get real developer help within minutes for bugs, errors, and technical problems — starting at ₹199.">
<meta property="og:type" content="website">
<meta property="og:url" content="https://developerhelp.lokips.com">
```

## Notes worth passing on

- These tags must sit in the **static HTML** that the server returns. If the
  site is a single-page app that sets the title from JavaScript, WhatsApp,
  LinkedIn, Slack and Google will never see them — those crawlers do not run
  JS. This is the single most common reason link previews stay blank.
- Add an `og:image` too (1200x630) or shared links render without a picture.
  `favicons/` has the mark; `lokips.com/og-image.jpg` shows the house style.

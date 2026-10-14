# Legal/brand static pages — `about-site/`

**Last verified:** 2026-09-27 · Plain static HTML, no build step, 10 files

The smallest sub-project. Four hand-written HTML pages plus one stylesheet and
favicons, deployed to Netlify from this directory (`netlify.toml`).

```
index.html  guidelines.html  privacy.html  terms.html
style.css   favicon.ico  favicon-16x16.png  favicon-32x32.png
apple-touch-icon.png  netlify.toml
```

No `package.json`, no framework, no dependencies. Edit the HTML directly.

## ⚠️ Overlaps with `about.lokips.com/`

**`about.lokips.com/` also has `Privacy.tsx` and `Terms.tsx` pages.** Two
independent copies of the same legal text exist in this repo. Which domain serves
the canonical policy is **not established in code** — check the live DNS before
assuming.

This matters more than it looks: app-store listings and the apps themselves link
to a privacy policy URL, and a policy that contradicts itself across two domains
is a compliance problem, not a cosmetic one.

**If you update legal copy, update both** — or better, resolve the duplication
and record the decision here.

## Gotchas

- Legal text is not something to edit on your own initiative. Changes to
  `privacy.html` / `terms.html` / `guidelines.html` need product/legal sign-off,
  not just a plausible-sounding improvement.
- Low churn — likely untouched for long stretches. Don't assume the surrounding
  conventions match the main web app's.

## Related

[about-lokips-com.md](about-lokips-com.md) — the other site with legal pages.

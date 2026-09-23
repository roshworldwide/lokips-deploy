# Lokips Downloads — Design Brief

A spec for generating a UI mockup of the Lokips downloads page. Everything here
is pulled from the live codebase (`src/index.css`, `package.json`, the app's own
components), not invented.

Feed this to an image model, get a design back, then hand the image over for
implementation.

---

## 1. What Lokips is

A social + marketplace platform — the "Web Network." Users publish AI tools,
websites and projects, join clubs, post to a feed, and buy/sell through a
marketplace. Think a cross between X.com's feed velocity, LinkedIn's
professional networking, and Amazon's transactional clarity.

It ships as a React web app (`lokips.com`), an Android app, and an iOS app.

## 2. What this page is

**A standalone single-page site at `downloads.lokips.com`.**

Its whole job: get the Android APK onto someone's phone, and hold the URLs for
the app stores until those listings go live.

- The signed Android APK is downloadable **right now**, directly from this page.
- Google Play and App Store listings are **in review** — not yet available.
- The web app is live.

It is a utility page, not a marketing landing page. The visitor arrived
intending to download something. No persuasion needed — no feature lists, no
testimonials, no pricing, no social proof.

### Hard constraint: ONE SCREEN, NO SCROLL

The entire design must fit within a single viewport. Nothing scrolls, on any
device. Design for 1440×900 as the primary canvas.

---

## 3. Design system — the real values

### 3.1 Colour

The app defines everything in `oklch` on **hue 260**. Hex equivalents computed
below for tools that need them.

> ⚠️ **Read this before prompting.** `src/index.css` describes the brand as
> "Deep Indigo (Hue 260)". At oklch hue 260 the actual rendered colour is a
> **vivid blue** (`#3287ff`), not indigo. The written note and the real token
> disagree. Decide which you want:
> - **Keep the code as-is** → the brand colour is blue `#3287ff`.
> - **Match the written intent** → shift to hue ~288 for true indigo
>   (`oklch(0.65 0.22 288)` ≈ `#8b6bff`). This means changing the app too.
>
> The tables below are the code's real values (blue).

**Dark theme** — use this one; the page is dark.

| Token | oklch | Hex | Used for |
| --- | --- | --- | --- |
| `background` | `0.14 0.015 260` | `#06090f` | Page base |
| `card` / `popover` | `0.17 0.02 260` | `#0a1018` | Card surfaces |
| `foreground` | `0.97 0.005 260` | `#f3f5f9` | Primary text |
| `muted-foreground` | `0.7 0.02 260` | `#979fab` | Secondary text |
| `muted` / `secondary` | `0.22 0.03 260` | `#121b29` | Muted fills |
| `accent` | `0.25 0.04 260` | `#162235` | Hover fills |
| `border` / `input` | `0.26 0.02 260` | `#1e242e` | All 1px borders |
| **`primary`** | `0.65 0.22 260` | **`#3287ff`** | **Brand / CTA** |
| `primary-foreground` | `0.1 0.05 260` | `#000214` | Text on primary |
| `sidebar` | `0.12 0.02 260` | `#03060d` | Deepest surface |
| `destructive` | `0.5 0.18 25` | `#b32228` | Errors only |

**Light theme** (for reference — the app supports both)

| Token | oklch | Hex |
| --- | --- | --- |
| `background` | `0.99 0.005 260` | `#fafcff` |
| `card` | `1 0 0` | `#ffffff` |
| `foreground` | `0.15 0.02 260` | `#070b14` |
| `muted-foreground` | `0.45 0.03 260` | `#4c5666` |
| `muted` / `secondary` | `0.96 0.01 260` | `#eef2f9` |
| `accent` | `0.94 0.02 260` | `#e4ecf9` |
| `border` | `0.91 0.01 260` | `#dde1e8` |
| **`primary`** | `0.55 0.18 260` | **`#296cd8`** |

**Semantic colours** — the app's documented rules:

| Meaning | Hue | Hex (dark) | Rule |
| --- | --- | --- | --- |
| Success / verified | 150 emerald | `#53be70` | Verified sellers, completed transactions |
| Warning / beta | 70 amber | `#b77610` | Beta-status items |
| Destructive | 25 red-orange | `#b32228` | High-risk actions only |

**Critical colour rule:** every neutral carries a *little* chroma on hue 260
(0.005–0.04). The greys are never pure greyscale — they are very slightly
cool/blue-tinted. This is what makes the palette feel like one system.

### 3.2 Typography

| Role | Family | Notes |
| --- | --- | --- |
| Sans | **Inter** | Self-hosted. Weights 400/500/600/800 available. |
| Mono | **JetBrains Mono** | For ALL technical metadata: version numbers, file sizes, checksums, dates, ABIs, status labels. |

> ⚠️ `src/index.css` claims Plus Jakarta Sans was chosen, but `--font-sans` is
> actually Inter. Inter is what ships.

Rules from the app:
- Headings: `font-weight: 600`, `letter-spacing: tight` (−0.02 to −0.035em)
- Body: 400
- `font-feature-settings: "cv02","cv03","cv04","cv11"` (Inter's alternate glyphs)
- Technical values are ALWAYS mono, never sans.

### 3.3 Shape, depth, effects

| Property | Value |
| --- | --- |
| Base radius | `0.75rem` (12px) |
| Radius scale | sm 8px · md 10px · lg 12px · xl 16px |
| Card radius in practice | 16–24px (`rounded-2xl` is common in the app) |
| **Rim-light** | `inset 0 1px 0 rgba(255,255,255,0.07)` on the top edge of every card |
| Card border | 1px solid `#1e242e`, always present |
| Nav bar | `backdrop-filter: blur(16px)` over a translucent background |
| Shadows | Subtle and low — `0 1px 2px` to `0 18px 40px -24px`. Never heavy drop shadows. |

### 3.4 The documented aesthetic (verbatim from the codebase)

> **Atmosphere:** 'Hyper-Professional Marketplace'. Balances the high-velocity
> engagement of X.com with the trust-based networking of LinkedIn and the
> transactional clarity of Amazon.
>
> **Visual Style:** Neo-minimalism with **'Bento Grid' surfaces**. Subtle depth
> through **'Physicality'** (rim-lights on cards) to make items feel like
> tangible assets rather than abstract code.
>
> **Rationale:** A high-trust environment. Clean, geometric layout reduces
> cognitive load when evaluating technical specifications.
>
> **Effects:** Use `backdrop-blur` for navigation bars and `rim-light` (1px top
> border, high-alpha white) on cards to create a premium, elevated feel.
>
> **Card rule:** Cards use a muted background with a distinct border.

---

## 4. What must be on the page

### Required — the page fails without these

1. **Primary CTA: Download APK.** The single most prominent element.
   Must show the file size next to or under it.
2. **Current build metadata**, all in mono:
   - Version — `1.0.19`
   - Filename — `lokips-v1.0.19.apk`
   - Released — `31 Jul 2025`
   - Size — `5.5 MB`
   - Requires — `Android 8.0+`
   - ABIs — `arm64-v8a, armeabi-v7a, x86_64`
   - Channel — `Stable`
3. **Three other platforms with status:**
   - Google Play — `IN REVIEW` (locked, not clickable)
   - App Store — `IN REVIEW` (locked, not clickable)
   - Web app — `AVAILABLE` (links to lokips.com)
   The locked-vs-available distinction must be visually obvious.
4. **Lokips brand mark + wordmark** (square app icon, top-left).
5. **Link out to `lokips.com`.**

### Optional — include if the composition wants them

- Sideload hint: "if Android blocks it, allow your browser under *Install
  unknown apps*"
- A small `v1.0.19` badge in the nav
- Section eyebrow labels in mono uppercase

### Explicitly DO NOT include

- Feature lists, benefit copy, testimonials, star ratings, partner logo walls
- Pricing, sign-up forms, newsletter capture
- Phone mockups showing app screenshots (we have no screenshots)
- A checksum/SHA-256 block — removed by request
- A changelog — no room on one screen
- Any scrolling section, sticky reveal, or "scroll for more" affordance

### Real copy to use

- Headline: **Download Lokips for Android**
- Sub: *The signed release build, served straight from us. Play Store and App
  Store listings are in review.*
- Primary button: **Download APK**
- Meta line: `v1.0.19 · 5.5 MB · Android 8.0+`

---

## 5. What has gone wrong so far

Three attempts, so you know what to steer away from:

1. **Indigo + gradients + glow + marketing copy** → rejected as "cringe."
2. **Pure monochrome, no colour at all** → correct direction but too plain.
3. **Bento grid with the blue primary** → the current state; the two-column
   split leaves a large dead void in the middle of the hero cell, and the blue
   reads as generic SaaS.

The gap in every attempt has been **composition**, not tokens: filling a
1440×900 canvas with only this much content, without dead space and without
padding it out with invented marketing sections.

That is the actual design problem to solve.

---

## 6. Prompt to paste into an image model

> Design a single-screen website UI, 1440×900, no scrolling. It is the download
> page for "Lokips" — a professional social + marketplace platform for AI tools
> and projects.
>
> **Style:** Neo-minimalism with bento-grid surfaces. Hyper-professional,
> high-trust, technical — closer to Linear, Vercel or Stripe's developer pages
> than to a consumer marketing site. Dark theme.
>
> **Colours:** Page background `#06090f`. Card surfaces `#0a1018` with 1px
> `#1e242e` borders and a subtle 1px white rim-light along each card's top edge.
> Primary text `#f3f5f9`, secondary text `#979fab`. One accent colour, used
> sparingly: `#3287ff`. Status green `#53be70`. All greys are very slightly
> blue-tinted, never neutral grey.
>
> **Type:** Inter for everything except technical values; JetBrains Mono for all
> version numbers, file sizes, dates and status labels. Headings semibold with
> tight letter-spacing. Corner radius 12–20px.
>
> **Layout:** A top navigation bar with a small square app icon and "Lokips" on
> the left, and a "lokips.com" pill link on the right. Below it, a bento grid of
> cards filling the remaining height with no empty space and no scrolling.
>
> **Content:**
> - Large headline "Download Lokips for Android" and a two-line subheading.
> - A prominent blue "Download APK" button with a download arrow icon, plus a
>   secondary outlined button.
> - A small mono line: `v1.0.19 · 5.5 MB · Android 8.0+`.
> - A build-details card listing, in mono: Version 1.0.19, Released 31 Jul 2025,
>   Size 5.5 MB, Requires Android 8.0+, ABIs arm64-v8a armeabi-v7a x86_64.
> - A platforms card listing three rows: "Google Play — IN REVIEW" (dimmed,
>   unavailable), "App Store — IN REVIEW" (dimmed, unavailable), "Web app —
>   AVAILABLE" (green, active with an arrow).
>
> **Avoid:** gradients, glows, phone mockups, screenshots, testimonials, star
> ratings, feature lists, pricing, illustrations, stock photography, and any
> large empty regions. Every area of the canvas should be doing work.

---

## 7. Current state of the code

`downloads.lokips.com/` holds a working standalone site — plain HTML/CSS/JS, no build step,
no external requests:

| File | Role |
| --- | --- |
| `index.html` | Markup |
| `styles.css` | Tokens + layout |
| `app.js` | Binds `config.js` to the DOM, resolves store short-links |
| `config.js` | **Single source of truth** — version, APK metadata, store URLs |
| `vercel.json` | Redirects (`/apk`, `/android`, `/ios`, `/play`, `/appstore`, `/web`), security headers, APK MIME type |
| `fonts/` | Self-hosted Inter 400/500/600/800 + JetBrains Mono 400 |
| `lokips-latest.apk` | v1.0.19, gitignored |

Only `index.html` and `styles.css` need to change to adopt a new design. The
config, redirects, deployment and data-binding all stay as they are.

### Unverified data — replace before this goes public

I could not confirm these from the repo; they are currently placeholders:

- `Android 8.0+` (minimum supported version)
- `arm64-v8a, armeabi-v7a, x86_64` (the ABI list)
- `31 Jul 2025` (taken from the APK file's mtime, not a release record)

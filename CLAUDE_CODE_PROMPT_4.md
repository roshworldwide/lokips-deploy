# MISSION 4: iOS ↔ Web Design Parity (Owner-Directed Restyle)

You are continuing in the Lokips monorepo on branch **`production-hardening`**. The owner reviewed the native iOS app (Mission 3) and ruled: **the iOS app's theme, UI/UX, and design must be entirely based on the WEB version.** The native app currently uses an invented design (e.g., the welcome screen shows a blue "L" rounded-square icon, "It Starts Here / Join Now.", a black pill button — none of which exist on web).

**This supersedes the previous design-freeze reference point.** The new canon:

> **The web app (`src/`) is the single source of design truth. The iOS app is a native SwiftUI rendering of the web's MOBILE design.** "Frozen" now means frozen-to-web: you may not invent any styling that doesn't exist on web; where web and iOS differ, web wins.

All logic stays untouched — this is a restyle of SwiftUI views only. Services, stores, networking, navigation logic, haptics, payments: do not modify (except where a view's restructure forces a mechanical change).

---

## The web design language (extracted — verify against source before starting)

Read these as the authoritative spec, in this order:
1. `src/index.css` — design tokens: `:root` AND `.dark` blocks (oklch core tokens, radius `0.75rem`, fonts), plus any component classes.
2. The literal palette used across pages (dominant in practice — e.g. `src/pages/Auth.tsx`):
   - Ink / primary text: `#0F1419` · Muted text: `#536471`
   - Brand blue (buttons, links, accents): `#1D9BF0`
   - Borders/dividers: `#CFD9DE` · Hover/pressed fill: `#EFF3F4` · Surfaces: `#FFFFFF`
3. Typography: **Inter** (sans, weights 300–700), **JetBrains Mono** (code snippets only).
4. Shape: pill buttons (`rounded-full`), cards/modals `rounded-2xl` (16pt), inputs rounded with `#CFD9DE` border.
5. Brand: the real **`public/lokips-logo.jpg`** image (web shows it in a circular crop, `scale(1.2)` center) — NOT a generated "L" glyph.
6. Iconography: web uses lucide (thin-stroke outline icons) — use SF Symbols with matching weight/metaphor per icon; map 1:1 (heart, repeat, message-circle, share, bookmark, search, bell, mail…).
7. Layout reference: the web's **mobile breakpoint** (what `lokips.com` looks like on a phone — XLayout's mobile header, bottom-sheet patterns, `mobile-*.css` adjustments), not the desktop three-column layout. iOS keeps its native tab bar / navigation structure, restyled to web colors/typography.

## Method (repeat per screen)

1. **Capture the web reference**: run `npm run dev` + seeded backend; screenshot the web page at iPhone viewport (390×844) — use Playwright (`npx playwright screenshot --viewport-size=390,844 ...`) or manual browser screenshots. Save to `qa/parity/web/<screen>.png`.
2. **Restyle the SwiftUI view** to match: colors, type scale/weights, spacing, radii, button shapes, icon choice, empty states, exact copy/text (web's wording replaces invented wording — e.g., whatever web's auth welcome says replaces "It Starts Here").
3. **Screenshot the simulator** (`xcrun simctl io booted screenshot qa/parity/ios/<screen>.png`), compare side-by-side, iterate until a reasonable native rendering of the web design (not pixel-identical — platform-correct: native fonts metrics, safe areas, SF Symbols — but unmistakably the same design).
4. Log in `DESIGN_PARITY.md` (create at root): web source file → iOS view file(s) → status → screenshot pair.

## Foundation work first (Batch 0)

1. **`DesignSystem.swift`** (new, in App or a Theme folder):
   - `LokipsColor`: all tokens above as `Color` (light + dark variants from `:root`/`.dark` — implement via adaptive colors or asset catalog colors so iOS dark mode mirrors web dark mode).
   - `LokipsType`: Inter font helpers (sizes/weights mirroring web's text scale). **Bundle Inter + JetBrains Mono TTFs** (download from Google Fonts), add to `project.yml` resources + `UIAppFonts` in Info.plist properties, verify they load.
   - Reusable styles: `PillButtonStyle` (filled `#1D9BF0` white text / outline variant with `#CFD9DE` border), card modifier (`rounded-2xl`, border, white surface), input style.
2. **Brand assets**: add `lokips-logo.jpg` to the asset catalog; replace every use of the invented "L" mark in-app (the app ICON file stays as-is unless the owner says otherwise — icons are reviewed separately).
3. Commit Batch 0 before restyling screens.

## Screen batches — STOP for owner review after each batch

Rebuild + relaunch in the Simulator at every batch boundary and tell the owner what to look at. Do not start the next batch until the owner approves the current one.

- **Batch 1 — Auth surface** (what the owner flagged): Welcome screen, Sign in, Create account, email-verify step, onboarding (interests + follow suggestions). Web refs: `src/pages/Auth.tsx` (+ its modal components). This includes replacing the "It Starts Here / Join Now." screen with the web auth design.
- **Batch 2 — Core social**: Feed + post card (web ref: `src/components/Cards.tsx` PostCard — the single most important parity item: author row, content rendering with @mentions/#hashtags in `#1D9BF0`, media grid, action bar icon order/spacing/counts), post detail + threaded replies, compose.
- **Batch 3 — People & comms**: Profile (header, banner, stats, tabs), Edit profile, Messages (inbox + conversation bubbles), Notifications, Search.
- **Batch 4 — Everything else**: Clubs, Jobs/Work, Tools/Marketplace + detail, Premium (web ref `Premium.tsx` tier cards), Settings, More menu, Videos, misc.

## Rules

- Copy/text comes from web. Spacing/colors/type come from web. Animations: keep iOS-native transitions; don't replicate CSS animations.
- Don't break anything: after each batch run the Mission 3 self-QA flows touching the restyled screens; unit tests stay green.
- `IOS_REVIEW_LOG.md` continues for functional issues; `DESIGN_PARITY.md` tracks the restyle.
- Commit per batch: `iOS design parity batch N: <screens>`.
- If a web screen's design is itself ambiguous/inconsistent (e.g., desktop-only pattern with no mobile equivalent), present 2 options with screenshots and ask the owner — never invent silently.

Begin with Batch 0, then Batch 1, then stop for the owner's review.

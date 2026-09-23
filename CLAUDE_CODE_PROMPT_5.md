# MISSION 4 — Owner Directive: Main-Page Parity + Adopt the Web Sidebar

Continuation of the design-parity mission (`CLAUDE_CODE_PROMPT_4.md`) on branch `production-hardening`. The owner reviewed the iOS feed screen and ruled:

1. **The main page does not yet match the web version. EVERY piece of content on every iOS screen must match the web mobile version** — structure, icons, copy, ordering, spacing.
2. **The iOS app must adopt the web app's sidebar (navigation drawer) function.**

The web mobile spec below is extracted from the actual code (`src/components/XLayout.tsx`, `src/components/LogoDropdownMenu.tsx`, `src/lib/navigationConfig.ts`, `src/pages/Social.tsx`, `src/components/Cards.tsx`) — verify against source as you implement; the code is the truth.

---

## A. Top bar — replace the current iOS header

Web mobile header (XLayout.tsx:287–312; sticky, 52px, bottom border `#CFD9DE`-ish `border-border`):
- **Left:** hamburger (`Menu` icon) → opens the navigation drawer.
- **Center:** the Lokips logo — the real `lokips-logo.jpg` brand image, NOT a monogram/placeholder mark (the current iOS circular icon is wrong).
- **Right:** notification bell with unread-count badge (wired to the existing NotificationStore; navigates to Notifications).

## B. Navigation drawer ("the sidebar") — NEW, the core of this directive

Implement a left slide-in drawer matching web's `LogoDropdownMenu`, opened by the hamburger AND by **swipe-right anywhere on the feed** (web behavior, XLayout.tsx:171–179; swipe-left or tap-scrim closes). Contents in web order (navigationConfig.ts):

1. Profile header section at top (avatar, name, @username — taps to own profile) and the **account section**: Switch Account (multi-account list), "Log into an existing account", "Create a new account", Logout. (Match web's exact arrangement in LogoDropdownMenu — read the component.)
2. Nav items, each icon + label (map lucide → SF Symbols 1:1):
   - Social → feed · Videos · Web Network (tools/marketplace) · Messages · Profile · Saved · Notifications · Work · **Executive Room** (→ Premium) · **Finance Office** · Services · Settings & Privacy
   - **More** → expands a submenu: Clubs, Ads Office, Innovation, Dashboard, Help Centre, Services (LogoDropdownMenu.tsx:234–239)
3. Typography/spacing per web (`text-xl` labels, generous row height), white surface, ink `#0F1419`, drawer width ~85% screen like web.

Every destination already exists as an iOS view — the drawer is a new navigation entry point, not new screens.

## C. Bottom tab bar — remove it to match web

**The web mobile app has NO bottom tab bar** (the current iOS Social/Search/Messages/Activity/Profile bar is an iOS invention). Per "each and every content must match web": **remove the tab bar; the drawer + in-page navigation becomes the nav model, exactly like web.** 

Implementation note: keep the removal cleanly revertible (e.g., the TabView shell isolated in one place / a single flag), screenshot the app with and without, and present both at the checkpoint — if the owner prefers keeping the tab bar as an iOS affordance, restoring it must be a one-line change. Default state for the checkpoint build: **removed (web parity)**.

## D. Feed page (Social) — exact content parity

Compare against the web at 390×844 with the SAME seeded data (run web + iOS against the same local backend so posts are identical — that makes diffs unambiguous). Match, in order:

1. **Tabs row** (Social.tsx): centered pill tabs `Social` / `Web Network` (active = filled `#1D9BF0`, white text; inactive = plain), search icon pinned right → Search. Verify pill size/spacing/font against web.
2. **Post card** (Cards.tsx PostCard — read it fully) — every element:
   - Header row: avatar (web's fallback = colored circle with initial — match colors), **name (bold, truncated) · verified badge if any · @handle · "· 6h" relative time**, meatball (`MoreHorizontal`) right → same menu items as web's MeatballMenu.
   - Content: web's truncation behavior with **"Show more"** in `#1D9BF0`; @mentions and #hashtags rendered in `#1D9BF0` and tappable (mention → profile, hashtag → hashtag search); inline code in JetBrains Mono if present.
   - Media: image grid / video exactly per web layout.
   - **Action bar — exact icon set, order, alignment, and counts as web**: Reply (message-circle) · Repost (repeat) · Like (heart, filled red when liked) · Share · Views (bar-chart + impression count) · Bookmark (right-aligned). Use web's gray `#536471` default state, count typography, and spacing. Verify against the web card pixel-by-pixel at 390px.
   - Card separators: web's thin `border-border` line, web's padding values.
3. **Compose FAB**: web mobile has the floating `+` button (56px, bottom-right, brand blue) → keep, but verify size/position/icon against web.
4. Pull-to-refresh and infinite scroll behaviors stay.

## E. Method & checkpoint (unchanged rules)

- Same parity method: web screenshot (390×844, seeded data) vs simulator screenshot per change, logged in `DESIGN_PARITY.md`.
- Logic untouched; views only. Unit tests stay green; re-run the feed/auth self-QA flows after.
- **This directive applies app-wide going forward**: as you proceed through Batches 3–4, "match web" now explicitly includes structure and navigation chrome, not just colors/type.
- Commit: `iOS parity: web mobile header + nav drawer + feed card exactness; remove tab bar`.
- **Checkpoint:** rebuild, relaunch, then hand back to the owner with: side-by-side feed screenshots (web vs iOS), drawer open screenshot vs web drawer, and the with/without-tab-bar comparison for their call.

Proceed now.

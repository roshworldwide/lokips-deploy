# Backend todos — Refer & User Fest

> **Built on 6 Nov 2026.** Everything below is implemented:
> `backend/src/routes/refer.routes.ts`, `backend/src/lib/refer.ts`,
> `backend/src/lib/playIntegrity.ts`, migration `070_refer.ts`, behind
> `REFER_ENABLED` (default on), with `test/refer.test.ts`. All three decisions
> were resolved the way this document argued for — see "How each was settled"
> at the end. What is left is **product input, not code**: the Diwali window,
> the real gift catalogue, and the Play Integrity service-account secret.
> Kept as written below because it is the spec the implementation followed.

4 Nov 2026. Written while building the Android side of the
`Lokips_Refer_Android_Pack` (Part B). **Nothing in Part C exists yet** — this
is not a list of gaps around a working API, it is the whole API.

The Android screens are built and wired behind the `refer_v1` flag, and the
owner has asked for that flag **on** (4 Nov) so the section is in the build
now. The consequence is worth stating plainly: until the routes below answer,
the drawer shows a **Refer & User Fest** row whose pages all read "Coming
soon", and that row ships with any release cut before this API does.

A 404 from any GET here is therefore a **state, not an error**
(`ReferViewModel.Remote.Unavailable`, 6 Nov) — before that the hub and both
campaign pages showed "Couldn't load this." with a Try again button, which is
what a live phone looked like. Nothing needs un-doing when the routes land:
once they answer 200 the "Coming soon" stops appearing by itself.

Nothing on the client decides anything. Who counts, whether a gift can be
claimed, which gift is given, and the words shown for every refusal are all
the server's.

## What the app calls

Paths are relative to `/api/v1/`. All of them are signed-in except
`GET /invites/{code}`.

| Method | Path | Used by |
|---|---|---|
| `GET` | `/refer` | The hub's three cards |
| `GET` | `/refer/joining` | The Joining gift page |
| `GET` | `/refer/diwali` | The Diwali Gift page |
| `POST` | `/refer/joining/claim` | "Claim reward" |
| `POST` | `/refer/diwali/claim` | "Claim gift" |
| `POST` | `/refer/device` | Once after each sign-in |
| `GET` | `/invites/{code}` | An invite link opened in the app (public) |

The response shapes are Part C7 of the pack, unchanged. The Kotlin models are
in `data/model/Refer.kt`; **every field there has a default**, so a response
that is a field short still decodes — but the app can only show what arrives.

## The three that need deciding before anything is written

### 1. The claim must be idempotent, or gifts get given twice

`POST /refer/{campaign}/claim` carries an `Idempotency-Key` header — a UUID
the app makes **once**, when the "Your gift" pop-up opens, and reuses on every
retry of that pop-up. A key this user has already used must return the saved
claim, not draw again (C6.1).

Without this, a claim that times out after the server drew a gift is retried
by the app and the user gets a second one. The app cannot protect against
that: it cannot tell "the request never arrived" from "the reply never came
back".

Related, and in the same spirit: **a claim must never answer 5xx after it has
saved a draw.** The app treats 5xx and network failure as "retry with the same
key"; a 4xx refusal as final.

### 2. The device check is only worth having if the token is verified

`POST /refer/device` receives:

```json
{ "platform": "android", "integrityToken": "<token>", "androidIdHash": "<hex>" }
```

The token is a Play Integrity verdict. **The app only forwards it.** It proves
nothing until the server verifies it with Google: `MEETS_DEVICE_INTEGRITY`,
`PLAY_RECOGNIZED`, Lokips's package, and the request hash matching the nonce
the app sent (which is `androidIdHash`). A forwarded token that nobody checks
is decoration, and this is the only thing standing between the campaign and a
phone farm.

`androidIdHash` is `SHA-256(ANDROID_ID + "lokips.refer.v1")`. The salt is fixed
in `core/refer/ReferDeviceCheck.kt` and cannot be rotated later without
orphaning every hash already stored against a claim.

Answer `204` whether the check passed or not, and don't say which (C4) — the
app deliberately shows nothing either way.

### 3. Sign-up has to accept `inviteCode`, and the schema is `.strict()`

C3 adds an optional `inviteCode` to `POST /auth/signup`. **Android does not
send it yet**, on purpose: `backend/src/routes/auth.routes.ts` parses bodies
with Zod `.strict()`, so an unknown field is a 400 and sign-up would break for
everyone the moment the app started sending one.

Order of work:

1. backend accepts and stores `inviteCode` (`invited_by_user_id`,
   `invite_code`, `invited_at`), and answers `inviteCodeInvalid: true` when it
   is unknown — sign-up still succeeds;
2. then Android adds the field to `SignUpPayload` and the sign-up screen, and
   sends the code `ReferInviteStore` is holding.

Until step 1, the app still **collects** the code — from an `/invite/{code}`
App Link, and from Play's install referrer (`referrer=invite%3D{code}`) on
first launch — and keeps it in `core/refer/ReferInviteStore`. So a code is not
lost while the backend catches up; it just isn't submitted.

## Smaller notes

- **`GET /invites/{code}` is public and must be rate-limited.** It maps a code
  to a name, handle and photo, so it is an enumeration surface: 8-character
  codes over a 31-character alphabet are not guessable in bulk, but a loose
  rate limit makes them worth trying.
- **URLs are `null` or absent, never `""`.** `imageUrl`, `avatarUrl`, `url`,
  `inviteUrl`. An empty string is not a link and the clients cannot tell it
  from one.
- **`chanceLabel` is worded by the server**, from the weights of the gifts
  still in stock ("0.7%", "24.4%", "1 in 3,000"). The app's `chance` number is
  used only to order the cycling box. Out of stock: `available: false`,
  `chance: 0`, `chanceLabel: null`.
- **`reason` is worded by the server** too, and is shown verbatim under a
  disabled claim button. The app has no fallback wording for it.
- **The Diwali end is `ended`, not a date comparison.** The app never decides
  the campaign is over from the phone's clock — it is user-settable and this
  one gates a prize. `endsAt` is only used to print "Ends 12 Nov".
- **Gift images** (`gift-images/` in the pack) need to go on the media CDN,
  and Lokips needs permission to use each brand's logo before launch.

## Also in this change, and unrelated to Part C

## How each was settled (6 Nov 2026)

1. **Idempotency.** `refer_claims` carries `UNIQUE (user_id, campaign)` plus
   the `idempotency_key`. The same key returns the saved claim; a different
   key is a **409**. `drawAndClaim` is one transaction, so a claim can never
   5xx after saving a draw — either it committed and answers 200, or nothing
   was written. A missing header is a 400 rather than an unsafe draw.
2. **The device check verifies the token** (`lib/playIntegrity.ts`): device
   verdict, `PLAY_RECOGNIZED`, our package name, and the request hash against
   the nonce. With `PLAY_INTEGRITY_SA_JSON` unset — how it deploys today —
   every device records `unverified`, and a referral counts on
   `verdict <> 'failed'`, not `= 'passed'`. Demanding `passed` with no way to
   obtain it would mean nobody on earth could ever claim. Every failure path
   degrades to `unverified`, so a bug there can only under-enforce. **To start
   enforcing, set `PLAY_INTEGRITY_SA_JSON` (service-account JSON) and
   `PLAY_INTEGRITY_PACKAGE`; nothing else changes.**
3. **Sign-up takes `inviteCode`**, in the order this document set out: the
   backend first (optional, and an unknown code only adds
   `inviteCodeInvalid: true` — sign-up still succeeds), then Android, which
   now sends it from `SessionManager.signUp`.

Still open, and both are decisions rather than work:

- **The Diwali window.** `refer_campaigns` seeds the `diwali` row
  **inactive with no dates**, which the hub reads as `visible: false`, so the
  card does not appear. Dating it is an UPDATE, not a deploy.
- **The gift catalogue.** `refer_gifts` seeds Lokips's own rewards only
  (Executive Room months, `mark: 'letter'`), because the pack's list is
  third-party vouchers whose logos need permission first — the note above.
  Weights, stock and wording are all rows.

## Also in this change, and unrelated to Part C

`GET /me/verification` already exists and returns `{ state, since? }`. The
iOS screen and now the Android one both show an **Apply** button when — and
only when — that response carries an `applyUrl`. Neither app invents a
destination for it. If verification is meant to open for applications, adding
that one field turns both apps on with no release.

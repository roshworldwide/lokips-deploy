# Analytics & notifications portal — `lokips-admin/`

**Last verified:** 2026-10-22 · React 19 + Vite 8 + TS (strict) + Tailwind v4 +
TanStack Router/Query + Recharts

**Not the same thing as [`admin.lokips.com/`](admin.md).** That one curates
Search's Trending and News cards. This one shows Lokips product analytics and
manages push notifications — templates, rules, campaigns, A/B results and
event-triggered automations. The spec is explicit that they stay separate
(`docs/specs/Lokips_Admin_Implementation.md` section 1: "Don't merge them now").
Two directories, two deployables, confusingly both named `lokips-admin` in their
`package.json`.

## Status

**The frontend arrived as a handoff package** (`Lokips_Admin_Handoff.zip`,
2026-10-22) and is vendored here unmodified.

> **Corrected 2026-11-05.** This section used to say "the API it calls does not
> exist" and "everything server-side is still to build". Both were true when
> written and are **wrong now** — the code says otherwise, so the code wins:
>
> - **The admin API is built.** `backend/src/admin/` is its own deployable
>   (`app.ts`, `server.ts`, `routes/{auth,automations,invites,metrics,
>   notifications,team}.routes.ts`), with passkeys, TOTP, lockout and a
>   separate DB role. It is in the production compose file as the `admin-api`
>   service (`deploy/ec2/docker-compose.prod.yml:38`, `node dist/admin/server.js`),
>   so it ships with the backend deploy.
> - **Tracking v3 and Notifications v3 are merged into `main`** —
>   `backend/src/lib/analytics/{catalogue,track}.ts` and
>   `backend/src/lib/notifications/` are there, and
>   `git merge-base --is-ancestor origin/feat/event-tracking-v3 main` passes.
>   Notifications v3 is behind `NOTIF_V3` (default off) with a dry-run step, so
>   "merged" is not "switched on".
>
> What remains is **deploying** it and turning the flags on, not writing it.
> [`docs/admin-api.md`](../docs/admin-api.md) predates this and should be
> re-read with that in mind.

Still open:

- **`admin.lokips.com` is already the other panel's domain**, and the spec puts
  this portal there. Unresolved; it has to be settled before passkeys are built,
  because `WEBAUTHN_RP_ID` is baked into every registered credential.

## How it fits

```
adminras.lokips.com ──cookie __Host-lokips_admin──▶ adminras-api.lokips.com/admin/*
  (Netlify)              SameSite=Strict               (its own deployable — NOT /api/v1)
```

**Decided 2026-10-22 (Bapu):** `adminras.lokips.com` on **Netlify**, API on
`adminras-api.lokips.com`. The spec asked for `admin.lokips.com`, which the
curation panel already owns. `WEBAUTHN_RP_ID = adminras.lokips.com` and it
cannot change later without invalidating every registered passkey.

- **`src/api/types.ts` and `src/api/http.ts` are the contract.** The server must
  match them exactly — every path, query string and response shape. No screen
  calls `fetch`; they all go through `getApi()` (`src/api/client.ts`), which
  returns the mock or the real client.
- **Session is a cookie, not a bearer token.** `credentials: "include"`, nothing
  in `localStorage`/`sessionStorage`. This is the opposite of
  `admin.lokips.com/`, which pastes a personal token from `ADMIN_TOKENS`.
- **Money crosses the wire as integer paise** and is rendered as rupees with
  Indian grouping (`src/lib/format.ts`). The backend's `service_bookings.amount_inr`
  is **whole rupees** — convert at the boundary.
- `src/lib/copy-rules.ts` mirrors the server's notification copy checks (no
  emoji, no `!`, banned words as whole words, known variables only, length
  caps). The server is the authority; this just fails earlier.

## Run

```bash
cd lokips-admin
npm ci
cp .env.example .env    # VITE_USE_MOCK=true — no backend needed
npm run dev             # :8080  ⚠ same port as web/
npm run typecheck && npm run lint && npm run build
```

Mock sign-in: any email and password, then code `123456`, or "Use a passkey".

| Variable | Meaning |
|---|---|
| `VITE_USE_MOCK` | `true` → in-memory sample client. Anything else (including unset) → the real client |
| `VITE_ADMIN_API_URL` | Admin API origin, no trailing path |

## Gotchas

- **`npm run dev` binds :8080, which is also `web/`'s dev port.** Run one at a
  time, or pass `--port`.
- **The mock is tree-shaken out of a production build** — `src/api/client.ts`
  only imports it when `VITE_USE_MOCK === 'true'`. Don't import anything from
  `src/api/mock/` outside that file, or sample data ships to production.
- **Two host configs, and they must agree.** `netlify.toml` is live;
  `vercel.json` is kept because the handoff shipped it. Both pin `connect-src`
  to `adminras-api.lokips.com` — if the API moves and one is missed, the
  browser blocks every call *before sending it*, which looks exactly like an
  API outage. Both keep `X-Robots-Tag: noindex`, as does `public/robots.txt`.
- **`VITE_USE_MOCK=false` in `netlify.toml` is deliberate, and it means
  sign-in does not work until the admin API is deployed.** That is the correct
  failure: with mock on, a real domain would serve fabricated analytics that
  anyone with the URL could sign into using any email and the code `123456`.
- `src/routeTree.gen.ts` is generated by the TanStack router plugin — don't
  hand-edit.
- Not wired into CI (`.github/workflows/ci.yml` builds `backend/` and `web/`
  only). `tsconfig.json` is `strict`, unlike `web/`.
- Spec section 10 lists the only frontend changes wanted: the two-step passkey
  flow, the Account passkeys card, `/invite`, `/forgot` and `/reset`. Everything
  else is deliberately done — don't redesign screens.

# Lokips Admin

Internal portal for Lokips analytics and push notifications. Frontend only: the backend it calls is described in `Lokips_Admin_Implementation.md`. `npm run build` writes static files to `dist/`. Screens call `getApi()` and never call `fetch` themselves.

## Setup

```bash
cp .env.example .env    # sample data, no backend needed
npm ci
npm run dev             # http://localhost:8080
```

Sample sign-in: any email and password, then the code `123456`, or "Use a passkey".

| Script | What it does |
| --- | --- |
| `dev` | Local app |
| `build` | Static production build |
| `preview` | Serve the built files |
| `typecheck` | TypeScript strict check |
| `lint` | ESLint |

**Live host: Netlify. Domain: `adminras.lokips.com`.** Set "Base directory"
to `lokips-admin/` on the Netlify site; `netlify.toml` supplies the build
command, publish directory, environment variables, the SPA rewrite and the
security headers. `vercel.json` is kept because the handoff shipped it and the
spec names Vercel, but it is not what serves the site.

The spec puts this portal on `admin.lokips.com`. That domain is already the
Trending/News curation panel (`admin.lokips.com/` in the monorepo), which the
spec also says to keep separate — so this one is `adminras.lokips.com` and the
admin API is `adminras-api.lokips.com`. **`WEBAUTHN_RP_ID` must be
`adminras.lokips.com`**: a passkey is bound to the rpID it was registered
against, so changing the domain later invalidates every passkey already added.

Both host configs set the SPA rewrite, security headers and `noindex`
(`public/robots.txt` does the latter too). The Content-Security-Policy allows
API calls only to `https://adminras-api.lokips.com` and
`https://adminras-api-staging.lokips.com`. If the admin API moves, change
`connect-src` in **both** `netlify.toml` and `vercel.json` — otherwise the
browser blocks every call before it is sent, which reads as an API outage and
is not one.

## Environment

| Variable | Purpose |
| --- | --- |
| `VITE_USE_MOCK` | `true` uses the in-memory sample client. Any other value uses the real client. |
| `VITE_ADMIN_API_URL` | Origin of the admin API. No trailing path. Example: `https://api.lokips.com`. |

Locally they come from `.env` (copy `.env.example`). On Vercel, set them in the project's environment variables: production uses `VITE_USE_MOCK=false` and the real `VITE_ADMIN_API_URL`. If `VITE_USE_MOCK` is not set, the real client is used. `npm run dev` and `npm run build` read `VITE_USE_MOCK` and `VITE_ADMIN_API_URL` only. Do not put secrets in the repo. The real client sends cookies with `credentials: 'include'` and does not store a session token in `localStorage` or `sessionStorage`.

The sample client (`src/api/mock/`) is loaded only when `VITE_USE_MOCK=true`, so a production build contains no sample data. Mock mode keeps a signed-in flag in `sessionStorage` so a refresh stays on the same page. That flag is not a token, and it is not used when mock mode is off.

Turn mock mode off:

1. Set `VITE_USE_MOCK` to `false`.
2. Set `VITE_ADMIN_API_URL` to the admin API origin.
3. Restart the dev server.

A 401 from the real client redirects to `/login`. Other failures throw `ApiError`; screens show the message and a Retry button.

Money in the API is integer paise. The UI shows rupees with Indian grouping.

## Endpoints

All paths are relative to `VITE_ADMIN_API_URL`.

### Auth and meta

- `POST /admin/auth/login` `{ email, password }` → `{ challengeId }`
- `POST /admin/auth/2fa` `{ challengeId, code }` → `{ user }`
- `POST /admin/auth/passkey` → `{ user }`
- `POST /admin/auth/logout` → `{}`
- `GET /admin/me` → `{ id, name, email }`
- `GET /admin/meta/last-updated` → `{ at }`

### Analytics

Query on every analytics call: `from`, `to`, `platform` (`all|ios|android|web`), `compare` (`true|false`).

- `GET /admin/metrics/overview` → `{ kpis }`
- `GET /admin/metrics/timeseries?metric=&interval=day|week` → `{ points, previous? }`
- `GET /admin/metrics/retention` → `{ cohorts }`
- `GET /admin/metrics/funnel` → `{ steps }`
- `GET /admin/metrics/platform-split` → `{ ios, android, web }`
- `GET /admin/metrics/top-categories` → `{ items }`

Timeseries metrics: `dau`, `wau`, `mau`, `signups`, `posts`, `replies`, `likes`, `reposts`, `drops_posted`, `drops_posted_account`, `drops_posted_event`, `drops_viewed`, `drop_views`, `drop_likes`, `drop_replies`, `drop_events_created`, `wn_searches`, `wn_tool_clicks`, `bookings`, `revenue_dev_help`, `revenue_instant_help`.

Overview KPI keys: `dau`, `wau`, `mau`, `signups`, `weekly_engaged`, `d7_retention`, `posts_per_day`, `drops_posted`, `wn_searches`, `wn_click_rate`, `bookings`, `service_revenue`.

### Revenue

- `GET /admin/revenue/summary?from=&to=&platform=&compare=` → `{ bookings, grossPaise, lokipsSharePaise, payoutsPendingPaise }`
- `GET /admin/revenue/bookings?from=&to=&platform=&cursor=` → `{ items, nextCursor }`

### Drops

- `GET /admin/drops/summary?from=&to=&platform=&compare=` → `{ postedAccount, postedEvent, views, completedRate, dropperShareOfDau, likes, replies, eventsCreated, eventDrops, avgPeoplePerEvent, previous? }`
- `GET /admin/drops/events/top?from=&to=&platform=&limit=5` → `{ items: [{ id, name, status, drops, people, views, endsAt }] }`

`status` is `live` or `ended`. `drops_posted` is the total of account drops and event drops.

### Notifications

- `GET /admin/notifications/rules`
- `PUT /admin/notifications/rules`
- `GET /admin/notifications/templates`
- `GET /admin/notifications/templates/{key}`
- `PUT /admin/notifications/templates/{key}` `{ title, body }`
- `POST /admin/notifications/templates/{key}/toggle` `{ enabled }`
- `GET /admin/notifications/templates/{key}/versions`
- `GET /admin/notifications/abtests`
- `GET /admin/segments`
- `GET /admin/notifications/campaigns`
- `POST /admin/notifications/campaigns` `{ name }`
- `PATCH /admin/notifications/campaigns/{id}` `{ segmentId?, title?, body?, deepLink?, sendAt? }`
- `POST /admin/notifications/campaigns/{id}/estimate`
- `POST /admin/notifications/campaigns/{id}/test`
- `POST /admin/notifications/campaigns/{id}/schedule` `{ confirm: "SEND" }`
- `POST /admin/notifications/campaigns/{id}/cancel`
- `GET /admin/notifications/campaigns/{id}`

`deepLink`: `home`, `drops`, `drop_composer`, `web_network`, `profile`, `edit_profile`, `developer_help`.

### Automations

- `GET /admin/automations/events`
- `GET /admin/automations/attributes`
- `GET /admin/automations`
- `POST /admin/automations` `{ name }`
- `GET /admin/automations/{id}`
- `PUT /admin/automations/{id}`
- `POST /admin/automations/{id}/toggle` `{ enabled }`
- `POST /admin/automations/{id}/test`
- `GET /admin/automations/{id}/stats?from=&to=`

### Team, activity, account

- `GET /admin/activity?cursor=&actor=&type=`
- `GET /admin/team`
- `POST /admin/team/invite` `{ email }`
- `DELETE /admin/team/{id}`
- `GET /admin/account/sessions`
- `DELETE /admin/account/sessions/{id}`
- `POST /admin/account/sessions/revoke-all`

## Shapes

The request and response types for every endpoint are in `src/api/types.ts`, and `src/api/http.ts` shows the exact paths and query strings. Those two files are the contract; the backend should match them exactly.

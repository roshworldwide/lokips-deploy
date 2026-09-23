# Deploying the Lokips API to Fly.io

Read §2 before you deploy. **Three settings decide whether the app works at
all**, and two of them default to "silently broken in production":

| If you skip… | What happens |
|---|---|
| `EMAIL_ENABLED` + Resend keys | **Nobody can sign up.** Signup parks a pending registration and only creates the account when the emailed code is confirmed. Without a real mail provider the code is written to the server log and never sent, and `devCode` is deliberately withheld in production. Password reset and email verification break the same way. |
| `PAYMENTS_ENABLED` + Razorpay keys | **Everything is free.** The dev provider settles every order instantly, so premium tiers, job credits, ads and service bookings are granted without payment. The boot log shouts about this in capitals. |
| `SUPABASE_*` storage keys | **Uploads vanish on every deploy.** Without them media is written to the container filesystem, which Fly discards on each restart. |

---

## 1. Prerequisites

- A Fly account + `flyctl` (`fly auth login`)
- A Postgres database. Supabase is what the config assumes — Project Settings →
  Database → Connection string → **Session pooler** (port `5432`).
- A Resend account + a verified sending domain
- Razorpay live keys (see [PAYMENTS.md](PAYMENTS.md))

## 2. Create the app and set secrets

```bash
fly launch --no-deploy --copy-config --name lokips-api
```

Then set the secrets. Generate the two crypto keys rather than inventing them:

```bash
fly secrets set \
  DATABASE_URL="postgresql://postgres.<ref>:<pw>@aws-0-<region>.pooler.supabase.com:5432/postgres" \
  JWT_SECRET="$(openssl rand -hex 32)" \
  BANKING_ENC_KEY="$(openssl rand -hex 32)" \
  CORS_ORIGIN="https://lokips.com,https://www.lokips.com,https://corporateview.lokips.com" \
  APP_BASE_URL="https://lokips.com" \
  \
  EMAIL_ENABLED=true \
  RESEND_API_KEY="re_xxxxxxxx" \
  EMAIL_FROM="Lokips <no-reply@lokips.com>" \
  \
  PAYMENTS_ENABLED=true \
  RAZORPAY_KEY_ID="rzp_live_xxxxxxxx" \
  RAZORPAY_KEY_SECRET="xxxxxxxx" \
  RAZORPAY_WEBHOOK_SECRET="xxxxxxxx" \
  \
  SUPABASE_URL="https://<ref>.supabase.co" \
  SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
  SUPABASE_STORAGE_BUCKET="media"
```

**`BANKING_ENC_KEY` cannot be rotated casually** — it decrypts stored bank
details, and changing it makes every existing payout row unreadable.

### Optional, but you probably want them

```bash
# Resume parsing (POST /professional/me/resume/parse) and Web Network AI search.
# Both degrade to a typed "unavailable" result when unset — no crash.
fly secrets set OPENAI_API_KEY="sk-..."

# Phone OTP. Needs DLT registration in India; without it phone verification
# is a no-op.
fly secrets set SMS_ENABLED=true MSG91_AUTH_KEY="..." MSG91_SENDER_ID="LOKIPS" MSG91_DLT_TEMPLATE_ID="..."

# iOS push. A Fly secret holds a value, not a file, so pass the .p8 contents
# inline as APNS_KEY (APNS_KEY_PATH still works for a file inside the image).
fly secrets set APNS_KEY="$(cat secrets/AuthKey_XXXXXXXXXX.p8)"
fly secrets set APNS_KEY_ID="..." APNS_TEAM_ID="..." APNS_BUNDLE_ID="com.lokips.ios" APNS_PRODUCTION=true
```

The server **refuses to start** if `JWT_SECRET` or `BANKING_ENC_KEY` are missing
in production, or if a `*_ENABLED` flag is on without its credentials. A failed
boot is a failed deploy — Fly keeps the old machine serving.

## 3. Deploy

```bash
fly deploy
```

Confirm what actually came up before pointing DNS at it:

```bash
fly logs | grep -E "payment provider selected|listening|env"
curl -s https://lokips-api.fly.dev/health
curl -s https://lokips-api.fly.dev/api/v1/payments/config
```

`/payments/config` must report `{"provider":"razorpay","live":true}`. If it says
`"dev"`, payments are not live no matter what the dashboard shows.

## 4. Custom domain

```bash
fly certs add api.lokips.com     # then add the CNAME/A records it prints
fly certs show api.lokips.com    # wait for "Certificate Authority: Let's Encrypt"
```

Then set `VITE_API_URL=https://api.lokips.com/api/v1` in the web app's build
environment and redeploy it. The web app prints a red banner if that variable is
missing from a production build.

## 5. Razorpay webhook

Dashboard → Account & Settings → Webhooks:

```
URL     https://api.lokips.com/api/v1/payments/webhook
Secret  = RAZORPAY_WEBHOOK_SECRET
Events  payment.captured, payment.failed, order.paid, refund.processed
```

Payments still settle without this (the browser's Checkout callback is
signature-verified server-side), but the webhook is what catches the payer who
closes the tab mid-redirect.

## 6. CORS

`CORS_ORIGIN` must list every browser origin, including **Corporate View** —
`corporateview.lokips.com` reads `/users/:username` and `/professional/:username`
directly from the browser and is blocked without it. Native apps send no
`Origin` header and are unaffected.

---

## Things worth knowing before you scale

**Migrations run on boot, under a lock.** `schema.pg.sql` + pending migrations
apply idempotently at startup, serialised across machines by a Postgres advisory
lock. That lock matters: `CREATE TABLE IF NOT EXISTS` is *not* atomic against a
concurrent creator, and without it a rolling deploy crash-loops the second
machine on `duplicate key value violates unique constraint pg_extension_name_index`.
Verified locally — 6 simultaneous boots, 5 failed without the lock, 6/6 pass with it.

**Rate limiting is per-machine, in-process.** Two machines = double the effective
limit. Fine at current scale; needs a shared store (Redis) before scaling out.

**Uploads are memory-heavy.** The multipart config allows 4 files × 50MB and the
route buffers each with `file.toBuffer()`. That is why `[[vm]] memory` is 1GB.
Lower it only if you also lower the upload limits in `server.ts` and
`uploads.routes.ts`, which are kept in sync deliberately.

**`/health` does not check the database.** It reports that the process is alive.
A DB outage after boot leaves the health check green — deliberately, since
taking the only machine out of rotation during a blip makes an outage worse.
Watch Supabase directly for DB health.

**Don't seed production.** `npm run seed` is a local fixture generator.

## Rollback

```bash
fly releases                 # find the last good version
fly deploy --image <digest>  # redeploy that image
```

Migrations are forward-only — there are no `down` steps. Rolling the *image*
back does not roll the *schema* back, so a release that adds a column is safe to
revert, but one that drops or rewrites data is not. Check what changed in
`src/migrations/` before rolling back across one.

## Pre-launch checklist

- [ ] `/health` returns `ok` over HTTPS on the custom domain
- [ ] `/api/v1/payments/config` reports `provider: razorpay, live: true`
- [ ] A real signup completes end-to-end (the code arrives by email)
- [ ] A ₹1 test purchase settles and the entitlement appears
- [ ] Razorpay webhook shows a 200 delivery in the dashboard
- [ ] An uploaded image survives `fly deploy` (i.e. Supabase Storage is wired)
- [ ] `fly logs` has no "PRODUCTION IS RUNNING WITHOUT A PAYMENT GATEWAY"
- [ ] Web app built with `VITE_API_URL` pointing at the custom domain
- [ ] `JWT_SECRET` / `BANKING_ENC_KEY` recorded in a password manager

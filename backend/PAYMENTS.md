# Razorpay — how payments work, and what to put in the env

Two codebases: this backend and `../Lokips/Lokips` (web). The **key secret never
leaves the server** — the browser only ever receives the public `key_id`, and it
receives it per-order from the API rather than from the bundle. Nothing in the
web build contains a Razorpay credential.

## Credentials

Backend `.env` only (see `.env.example`):

```
PAYMENTS_ENABLED=true
RAZORPAY_KEY_ID=rzp_live_xxxxxxxx      # public; handed to the browser
RAZORPAY_KEY_SECRET=xxxxxxxx           # signs + verifies. Server only.
RAZORPAY_WEBHOOK_SECRET=xxxxxxxx       # a SEPARATE secret you choose in the dashboard
```

The server refuses to start if `PAYMENTS_ENABLED=true` and any of the three are
missing. With `PAYMENTS_ENABLED=false` a dev provider settles every order
instantly so purchase flows stay clickable without credentials — and if that
happens under `NODE_ENV=production` the boot log says so in capitals, because
it means entitlements are being granted free.

**The two secrets are not interchangeable.** `KEY_SECRET` signs the Checkout
handshake; `WEBHOOK_SECRET` signs webhook bodies. Swapping them makes every
webhook fail signature verification while payments appear to work.

The web app needs **no** new env var.

## Webhook

Dashboard → Account & Settings → Webhooks:

```
URL     https://api.lokips.com/api/v1/payments/webhook
Events  payment.captured, payment.failed, order.paid, refund.processed
Secret  = RAZORPAY_WEBHOOK_SECRET
```

## The flow

```
client                          backend                        razorpay
  │  POST /payments/orders  ──────►│
  │                                │  create order (amount from
  │                                │  the server price table) ──────►│
  │ ◄── { order, razorpay:{keyId,orderId,amount} } ─┤
  │
  │  opens Checkout with that handle ──────────────────────────────►│
  │ ◄── { payment_id, order_id, signature } ────────────────────────┤
  │  POST /payments/verify   ─────►│
  │                                │  HMAC(order|payment, KEY_SECRET)?
  │                                │  read payment back: captured? right amount?
  │                                │  → mark paid + grant entitlement
  │ ◄── { paid: true, order } ─────┤
                                   ▲
   razorpay webhook ───────────────┘  (backstop: settles the payer who
                                       closed the tab mid-redirect)
```

Amounts are **always** computed server-side from a fixed price table. A client
that sends an amount has it ignored (there is a test for exactly that).

### Why `/payments/verify` exists

The integration previously had only the webhook. The web client opened
Checkout and then polled `GET /payments/orders/:id` for 90 seconds hoping one
would arrive. If the webhook wasn't configured, couldn't reach the server, or
was merely slow, **the payer was charged and got nothing** — and the UI could
not tell that apart from a failure. `/payments/verify` settles from the signed
Checkout callback, so the webhook is now a backstop rather than the only path.

Both paths call the same `markPaidAndFulfill`, which is idempotent and safe to
race: whichever arrives first grants the entitlement, the other backfills the
payment id. There is a test asserting no double grant.

## Endpoints

| Endpoint | Notes |
|---|---|
| `GET /payments/config` | `{ provider, live, currency }` — lets a client know whether to open Checkout at all, instead of inferring it from a null `keyId` after creating an order. |
| `POST /payments/orders` | Creates a server-priced order. |
| `GET /payments/orders` | The payer's own order history. |
| `GET /payments/orders/:id` | Owner-only. |
| `POST /payments/verify` | The Checkout callback. Signature → provider read-back (status + amount) → fulfil. Rate-limited to 20/min. |
| `POST /payments/failed` | Browser-reported failure, so a declined card doesn't leave the order at `created` forever. Can only move `created → failed`. |
| `POST /payments/webhook` | Signature-verified, idempotent per event id. Handles captured / paid / **failed** / **refunded**. |

Service bookings (`POST /services/bookings`) return the same `razorpay` handle
and settle through the same `/payments/verify`.

## What changed on the web side

`src/lib/payments.ts` verifies first and falls back to polling; a dismissed
Checkout is a cancellation (nothing reported, no error shown), a declined card
is reported to `/payments/failed` and explained to the payer, and an
unconfirmed payment **never** reports success.

The bigger fix was in `src/pages/Services.tsx`. Every paid service booking
showed a mock "Complete Payment" sheet whose UPI / Card / Net-Banking rows all
just set `submitted = true`: the booking was created, the server returned a
razorpay handle, the client dropped it, and the user saw "Booking Confirmed!"
**without being charged** while the booking sat at `pending`. That covered
Developer Consultation (₹199), Startup Consultation (₹3,999), Mock Startup
Pitch (₹1,499), Pitch Your Project (₹4,999); Full-Stack Web Dev (₹4,999) and
Android/iOS Dev (₹7,999) had no payment step at all. All of them now open real
Checkout.

Two flows deliberately still take no payment: **Incorporation Certificate**
(srv-2) is free, and **AI for Everyone** (srv-4) is an application — the copy
says the team reviews it and reaches out, so payment happens after acceptance.

`web/netlify.toml` already allows Razorpay in the CSP; `frame-src` and
`form-action` were widened to `https://*.razorpay.com` so bank and UPI
redirects inside Checkout aren't blocked.

## Testing

```bash
npm test                     # backend, incl. test/payments-razorpay.test.ts
```

The backend tests run the **real** Razorpay provider against fake credentials
and a stubbed REST API, so the HMAC arithmetic is genuinely exercised: forged
signatures, amount mismatches, cross-user settlement, webhook-then-verify
races, failures and refunds. Web-side, `src/lib/payments.test.ts` drives a fake
Checkout through success, dismissal, decline and unconfirmed-timeout.

Note for anyone adding to `test/payments-razorpay.test.ts`: it switches the
gateway on via a module-level singleton and vitest runs every file in one
fork, so its `afterAll` must restore the previous env **before** closing the
app — otherwise every later test file inherits a live gateway.

## Not included

Refunds are **recorded** (via the webhook) but not **issued** — there is no
endpoint that calls Razorpay's refund API, and a refund does not automatically
revoke the entitlement, since reversing a spent job credit or a part-used
subscription is a product decision rather than a mechanical one. Issue refunds
from the Razorpay dashboard; the webhook will mark the order `refunded`.

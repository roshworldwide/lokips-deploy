# Lokips Backend — Security Checklist Status

Tracks the Lokips Security Checklist (24 August 2026) against what the backend
actually enforces. Each row names the code that enforces it, so a claim here can
be checked rather than trusted.

Automated coverage lives in [`test/security-hardening.test.ts`](test/security-hardening.test.ts).

---

## 1. Authentication & Brute Force Protection

| Check | Status | Where |
| --- | --- | --- |
| Login rate limiting | Done | `lib/authThrottle.ts` (per-identifier), `server.ts` (per-IP) |
| OTP rate limiting | Done | `auth.routes.ts` — `emailotp`, `phoneotp`, `pwreset` throttles |
| Account lockout | Done | 5 failures → 15-minute lock, `LOGIN_RULE` |
| Password policy | Done | `assertPasswordPolicy` — length, character class, common-password list |
| Session management | Done | `lib/sessions.ts` — every JWT carries a revocable `sid` |
| Password reset | Done | Single-use, 30-minute tokens; guesses throttled per identifier |

The per-IP limiter alone was not enough: with `trustProxy: true` an attacker
rotating `X-Forwarded-For` got unlimited attempts against one account. The
durable control is keyed on the **target** identifier, lives in Postgres (the
API runs on more than one machine), and **fails open** if its table is missing —
a security control that can take down sign-in is worse than the bug it prevents.

`POST /auth/change-password` requires the current password even though the
caller holds a valid session, and revokes every *other* session on success.

## 2. API & Backend Security

| Check | Status | Where |
| --- | --- | --- |
| Object-level authorization | Done | Ownership checked per route — audited across every mutating handler |
| Missing authentication | Done | `requireUser` on all private routes |
| Excessive data exposure | Done | `publicUser` vs `selfUser` in `lib/serializers.ts` |
| API rate limiting | Done | Global 200/min + tighter per-route caps on auth, search and uploads |
| CORS configuration | Done | `corsOrigins` allowlist; no-Origin callers (native apps) permitted |

`GET /users/:username` used to return every account's login email to
unauthenticated callers. `publicUser` no longer carries email, phone, postal
address or verification state; `selfUser` adds them back only on endpoints
already gated to the account holder. A **company** profile still publishes its
own `contact_email`, which is a different, deliberately public field.

## 3. Input Validation & Injection

| Check | Status | Where |
| --- | --- | --- |
| SQL injection | Done | Every query is parameterised; `db.ts` rewrites `?` to `$n` |
| XSS protection | Client-side | The API stores and returns text verbatim — escaping is the renderer's job |
| HTML/JS injection | Done (storage) | Uploaded HTML/SVG is never served with a renderable content type |
| Command injection | N/A | The process never shells out |

Table and column names are never interpolated from request data. The one place
identifiers are built dynamically — the account purge — resolves them against
`information_schema` first, from a fixed in-code list.

## 4. File Upload Security

| Check | Status | Where |
| --- | --- | --- |
| File type validation | Done | Extension allowlist **and** magic-byte check — `uploads.routes.ts` |
| File size limits | Done | Per-type ceilings (`MAX_BYTES_BY_EXT`), not one blanket 50 MB cap |
| Path traversal | Done | `sanitizeFilename` + `assertSafeObjectId`; stored names are server-generated |
| Private file access | Done | Private bucket + `GET /tools/:id/versions/:versionId/file` gate |
| Malware risk | Partial | `lib/archiveScan.ts` — structural checks; no AV engine |

An uploaded `.html` was previously served back as `text/html` from the API
origin — stored XSS on `api.lokips.com`. Two fixes, because production and dev
serve files from different places: the static mount sets
`Content-Disposition: attachment` plus a locked-down CSP for anything not in the
inline-safe set, and the upload route persists a safe content type so Supabase's
own origin can't render it either.

**Private project files.** Uploading with the multipart field `visibility=private`
stores the object in a bucket with public reads off (locally, in
`UPLOAD_DIR/.private`, which the static mount does not serve) and returns the
opaque reference `private:<id>` rather than a URL. `decorateVersion` never
serialises that reference: clients get
`/api/v1/tools/:id/versions/:versionId/file`, which re-checks permission — owner,
accepted collaborator on an approved version, or the uploader of that
submission — and then redirects to a 5-minute signed URL. Create the bucket
named by `SUPABASE_STORAGE_PRIVATE_BUCKET` with **Public bucket off**.

**Resumes are never stored server-side.** `POST /professional/me/resume` accepts
the file, extracts and parses it **in memory**, and discards it — nothing is
written to disk, object storage, or the database except a filename label and a
parsed-at timestamp. A file that was never stored cannot leak, so this item is
satisfied structurally rather than by access control. An earlier build did
persist the PDF to public object storage, which made every uploaded resume
fetchable by URL.

Resume bytes do leave the process in one direction: to the configured AI
provider, for the single parse request (see "Resume import" below). That is the
feature working as intended, not an incidental exposure — but it is worth
stating plainly in a privacy policy.

**Resume import.** `POST /professional/me/resume` takes the file and returns the
filled-in form, in the `ResumeParseResult` shape both clients already model.
Resumes arrive in three shapes and only one is solvable by pulling text out of
the file: a written document exported to PDF and a LaTeX build both carry a text
layer, while an AI- or design-tool export, a scan, or a photo carries none. The
endpoint extracts text when there is text (faithful and cheap — it is the
author's exact bytes) and otherwise hands the file to the model to read
visually. `POST /professional/me/resume/parse`, which takes text the caller
extracted itself, is unchanged and is what the shipped builds call.

`scanArchive` reads the ZIP central directory — no decompression, so a
compression bomb can't defeat it — and rejects zip-slip entry names, bundled
executables and archives whose declared expansion is implausible. It is
explicitly **not** a virus scanner; if real scanning is wanted, `scanArchive` is
the hook to hand the buffer to ClamAV/VirusTotal behind these structural checks.

## 5. Authorization & Access Control

| Check | Status | Where |
| --- | --- | --- |
| Horizontal privilege escalation | Done | Every mutating route re-reads the row and compares the owner column |
| Vertical privilege escalation | Done | No admin surface exists; club admin actions go through `ensureAdmin` |
| Collaboration permissions | Done | Accept/reject role-checked; version upload now owner-or-collaborator |
| Corporate view privacy | Done | `professional.routes.ts` honours `is_private` and account status |

Two real gaps were closed here:

- **`POST /tools/:id/versions`** accepted a submission from *any* signed-in
  account. The version list had always been collaborator-gated, but the write
  path was open — anyone could push a file into anyone else's project library
  and raise a review notification on the owner.
- **`GET /professional/:username`** honoured blocks but ignored `is_private`, so
  a locked account's employer, role, salary expectations and education were
  readable by any outsider, anonymously.

Destructive account actions (deactivate, schedule deletion) require the password
in addition to a valid session, so a stolen token cannot take an account away
from its owner.

## 6. Additional Important Checks

| Check | Status | Where |
| --- | --- | --- |
| Sensitive data in logs | Done | Pino `redact` list in `server.ts` |
| JWT / token storage | **Client-side** | See below |
| HTTPS enforcement | Done | HSTS (2y, subdomains, preload) + plaintext requests refused in production |
| Third-party API keys | Done | No secret reaches a response; audited |
| Insecure direct object references | Done | Same ownership checks as 5.1 |

Redaction covers `authorization`, `cookie`, `set-cookie`, `x-api-key` and the
body fields `password`, `newPassword`, `currentPassword`, `token`, `code`, `otp`.

`trustProxy` is `1` in production, not `true`: exactly one hop (Fly's edge) is
believed. The rate limiter buckets on `Fly-Client-IP`, which the edge stamps and
a caller cannot forge, falling back to `req.ip` elsewhere.

HTTPS is enforced with a `403 HttpsRequired` rather than a redirect. This is a
JSON API and every caller is a client we ship: redirecting a POST silently drops
its body, and credentials in that first plaintext request have already crossed
the wire in the clear — succeeding quietly on the retry teaches nobody. `/health`
is exempt so platform probes keep working.

The only secret-adjacent value in any response is the Razorpay **key id**, which
is the publishable key the checkout widget needs. Banking PII is AES-256-GCM
encrypted at rest and only ever returned masked (`lib/crypto.ts`).

### Still owned by the clients

**6.2 JWT / token storage.** The backend cannot enforce where a token is kept.
The iOS and web apps must store it in the Keychain / Android Keystore — never in
`UserDefaults`, `localStorage`, or a log line. The backend's contribution is
that tokens are revocable server-side (`sid` + `sessions`), expire in 7 days,
and are invalidated in bulk on password reset, deactivation and scheduled
deletion — so a leaked token has a bounded blast radius and can be killed.

**3.2 XSS.** The API returns user text exactly as it was submitted, which is the
right call for a JSON API — escaping depends on the rendering context. Clients
must not feed post, comment, tool-description or profile content to
`innerHTML` / `dangerouslySetInnerHTML` without sanitising. The web app should
also ship a CSP from its static host; the API deliberately does not set one,
since a CSP on a JSON response protects nothing.

**4.5 Malware.** Structural archive checks only. A real AV pass on uploaded
project bundles is still an open item.

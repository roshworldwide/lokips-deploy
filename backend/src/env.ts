import { z } from 'zod';

/** Parse "1"/"true"/"yes"/"on" → true; anything else (incl. undefined) → default. */
const boolEnv = (def = false) =>
  z.preprocess((v) => {
    if (v === undefined || v === null || v === '') return def;
    if (typeof v === 'string') return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
    return Boolean(v);
  }, z.boolean());

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
    // Global kill switch: every route except /health returns 503. Flip with
    // `fly secrets set MAINTENANCE_MODE=true` (restarts the app, no redeploy)
    // — see `app.addHook('onRequest', ...)` in server.ts.
    MAINTENANCE_MODE: boolEnv(false),
    // Every iOS update is mandatory: an app older than the App Store's live
    // version gets 426 UpdateRequired (lib/appUpdate.ts). On unless set to
    // off/false/0 — the kill switch if Apple's lookup ever misleads.
    APP_UPDATE_ENFORCE: boolEnv(true),
    // Android has no public "latest version" lookup, so the floor is ours: a
    // build (versionCode) below this gets 426 too. 0 = nobody is refused.
    ANDROID_MIN_VERSION_CODE: z.coerce.number().int().min(0).default(0),
    // true in the admin portal's deployable only (src/admin/server.ts sets it
    // before importing anything that reads env). It makes the ADMIN_* secrets
    // mandatory there and nowhere else.
    ADMIN_API: boolEnv(false),
    PORT: z.coerce.number().int().positive().default(4000),
    HOST: z.string().default('0.0.0.0'),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    CORS_ORIGIN: z.string().default('http://localhost:8080,http://127.0.0.1:8080'),

    // ─── Database: Postgres / Supabase. REQUIRED. ───────────────────────────────
    // e.g. postgresql://postgres:<pw>@db.<ref>.supabase.co:5432/postgres  (direct)
    // or the Supabase transaction pooler on :6543 for serverless/managed hosts.
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required (Postgres connection string)'),
    // SSL is auto-enabled for non-localhost hosts; set PGSSL=false to force it off.
    PGSSL: z.preprocess((v) => {
      if (v === undefined || v === null || v === '') return undefined;
      if (typeof v === 'string') return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
      return Boolean(v);
    }, z.boolean().optional()),
    PG_POOL_MAX: z.coerce.number().int().positive().default(10),

    UPLOAD_DIR: z.string().default('./uploads'),

    // ─── Object storage: AWS S3 (preferred), else Supabase Storage, else local
    // disk (UPLOAD_DIR + /uploads static) — checked in that order, so dev needs
    // no cloud account. Public objects (putObject) go to S3. Private objects from
    // putPrivateObject stay on Supabase/local disk (UPLOAD_DIR/.private, which
    // neither /uploads server serves); message attachments and data downloads
    // (putFile) use S3 `private/` when S3 is set and Supabase isn't. ──────────────
    S3_BUCKET: z.string().optional(),
    S3_REGION: z.string().default('ap-south-1'),
    // Credentials are optional: the AWS SDK also reads the standard
    // AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY/AWS_SESSION_TOKEN env vars, an
    // EC2/ECS/Lambda instance role, etc. Set these only when a role isn't
    // available (e.g. Fly, where nothing assumes an AWS role for you).
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    // Serve objects from a CDN/custom domain instead of the raw S3 URL. Must
    // already point at S3_BUCKET (e.g. a CloudFront distribution or an S3
    // website endpoint behind it).
    S3_PUBLIC_BASE_URL: z.string().optional(),

    SUPABASE_URL: z.string().optional(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
    SUPABASE_STORAGE_BUCKET: z.string().default('media'),
    // Bucket for files that must NOT be world-readable — project libraries
    // (checklist 4.4). Create it in Supabase with "Public bucket" OFF; objects
    // are only ever handed out as short-lived signed URLs. Locally these land
    // in UPLOAD_DIR/private, which the /uploads static mount does not serve.
    SUPABASE_STORAGE_PRIVATE_BUCKET: z.string().default('private'),

    // ─── Banking PII encryption (AES-256-GCM). REQUIRED in production. ───────────
    BANKING_ENC_KEY: z
      .string()
      .min(32, 'BANKING_ENC_KEY must be at least 32 characters')
      .optional(),

    // ─── Work / jobs (removed from Lokips social, 2026-09-12). Off hides every
    // /jobs route, the search bucket and job-credit orders; rows stay in the DB
    // so a hard delete can wait for product sign-off. ────────────────────────────
    WORK_ENABLED: boolEnv(false),
    /**
     * Notifications v3 rollout (section 14). Off = the v2 push path, which
     * now renders v3 copy. On = the v3 engine: categories, the 5/day cap,
     * grouping, cooldowns and preferences.
     */
    NOTIF_V3: boolEnv(false),
    /**
     * Dry run (section 14 step 2): the engine decides and records everything,
     * but only `is_internal` accounts actually receive a push. Lets a real
     * 48-hour rehearsal run against production traffic without sending a
     * single notification to a real user.
     */
    NOTIF_V3_DRY_RUN: boolEnv(true),

    // ─── Opinions / L.Topics (removed from Android and web, 2026-10-22). Off
    // leaves every /opinions route unregistered (404); the opinions, topics,
    // votes and saves stay in the DB, and users.opinion_id still reaches
    // selfUser for the shipped iOS app. ─────────────────────────────────────────
    OPINIONS_ENABLED: boolEnv(false),

    // ─── Drops (experimental, 2026-10-17). On by default; DROPS_ENABLED=false
    // leaves every /drops route unregistered (404). ─────────────────────────────
    DROPS_ENABLED: boolEnv(true),

    // ─── Refer & User Fest (Part C, 6 Nov 2026). On by default, like Drops:
    // the Android section shipped on 4 Nov against an API that did not exist,
    // so every page in it read "Coming soon". REFER_ENABLED=false leaves
    // /refer* and /invites/:code unregistered (404) and the app goes back to
    // reading "Coming soon" — it degrades, it does not break. ────────────────
    REFER_ENABLED: boolEnv(true),
    // Who hears that a Refer gift needs a person: a code to send, a claim to check.
    REFER_TEAM_EMAIL: z.string().default('support@lokips.com'),
    // Play Integrity, for POST /refer/device. BOTH unset (the default) means
    // every device records 'unverified', which COUNTS toward a referral — see
    // lib/playIntegrity.ts for why under-enforcing is the only safe default.
    // Set both to start enforcing; nothing else changes.
    // PLAY_INTEGRITY_SA_JSON is a Google service-account key, verbatim JSON.
    PLAY_INTEGRITY_SA_JSON: z.string().optional(),
    PLAY_INTEGRITY_PACKAGE: z.string().optional(),

    // ─── Payments: Razorpay (Phase 3). Required only when PAYMENTS_ENABLED. ──────
    PAYMENTS_ENABLED: boolEnv(false),
    RAZORPAY_KEY_ID: z.string().optional(),
    RAZORPAY_KEY_SECRET: z.string().optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().optional(),

    // ─── SMS: MSG91 (Phase 3). Required only when SMS_ENABLED. ───────────────────
    SMS_ENABLED: boolEnv(false),
    MSG91_AUTH_KEY: z.string().optional(),
    MSG91_SENDER_ID: z.string().optional(),
    MSG91_DLT_TEMPLATE_ID: z.string().optional(),

    // ─── Email: Resend (Phase 3). Required only when EMAIL_ENABLED. ──────────────
    EMAIL_ENABLED: boolEnv(false),
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().optional(),

    // Public web base URL — used to build links inside emails (password reset etc.)
    APP_BASE_URL: z.string().default('https://lokips.com'),

    // ─── Settings v2 / account security (iOS builds 51+) ─────────────────────────
    // Passkeys stay off (not offered in Settings, auth/config says false) until
    // the iOS app carries the `webcredentials:lokips.com` entitlement AND
    // https://lokips.com/.well-known/apple-app-site-association lists the app.
    PASSKEYS_ENABLED: boolEnv(false),
    APP_WEBAUTHN_RP_ID: z.string().default('lokips.com'),
    APP_WEBAUTHN_ORIGIN: z.string().default('https://lokips.com'),
    // Android passkeys: Credential Manager puts `android:apk-key-hash:<base64url SHA-256 of the
    // signing certificate>` in clientDataJSON. Comma-separated (upload key, Play app-signing key).
    // Each hash is also the sha256 fingerprint to publish in /.well-known/assetlinks.json.
    // Linked sign-ins (Settings): OAuth client ids whose ID tokens are accepted, comma-separated.
    // Google: the WEB client id (Android Credential Manager mints tokens for it). Off while empty.
    GOOGLE_CLIENT_IDS: z.string().default(''),
    APPLE_CLIENT_IDS: z.string().default(''),
    APP_ANDROID_APK_KEY_HASHES: z.string().default(''),
    // The Grievance Officer page (IT Rules 2021) is offered only once these are
    // set — the details must be the real, published ones.
    GRIEVANCE_OFFICER_NAME: z.string().optional(),
    GRIEVANCE_OFFICER_DESIGNATION: z.string().optional(),
    GRIEVANCE_OFFICER_EMAIL: z.string().optional(),
    GRIEVANCE_OFFICER_ADDRESS: z.string().optional(),

    // ─── AI search answers: OpenAI API. Optional — when OPENAI_API_KEY is
    // unset, Web Network search falls back to the deterministic client-side
    // message and no network call is made. ───────────────────────────────────────
    OPENAI_API_KEY: z.string().optional(),
    SEARCH_ANSWER_MODEL: z.string().default('gpt-5-mini'),
    // Reasoning effort for gpt-5/o-series models. Stress-tested 2026-07-26:
    // 'minimal' answers in ~3-4s vs ~6-8s at 'low' with no visible quality
    // loss on catalogue-grounded search blurbs — so it's the default.
    SEARCH_ANSWER_EFFORT: z.enum(['minimal', 'low', 'medium', 'high']).default('minimal'),

    // ─── GIPHY: the Drops sticker tray's GIF search (lib/giphy.ts). Optional —
    // unset, GET /drops/gifs answers `{ enabled: false }` and the apps show the
    // GIFs they bundle. The key never leaves the server. ─────────────────────────
    GIPHY_API_KEY: z.string().optional(),
    // GIPHY's content rating ceiling for everything the search returns.
    GIPHY_RATING: z.enum(['g', 'pg', 'pg-13', 'r']).default('pg-13'),

    // ─── Web Network media analysis: xAI Grok (video/image) + OpenAI insight.
    // Optional — when GROK_API_KEY is unset the /web-network/analyze-media route
    // returns 400 ("can't analyze") and no upstream call is made. The insight
    // step reuses OPENAI_API_KEY; if that's unset the route still answers with
    // Grok's analysis alone (dev guide §8 fallback). The Trending category
    // labels (lib/topicCategories.ts) use the same key + model; unset, they
    // fall back to keyword rules. ───────────────────────────────────────────────
    // ── SEO (Lokips_SEO_Implementation.md sections 8.3, 10.3) ────────────────
    // Shared key for /api/v1/seo/*, the read-only API the page renderer calls
    // server-side. UNSET MEANS THE SEO API IS OFF: every route answers 401
    // rather than serving public content without a key, because a bulk read of
    // every profile and post is exactly what a scraper wants. Never expose
    // this to a browser.
    SEO_API_KEY: z.string().min(32).optional(),
    // IndexNow (section 10.7, P2) — Bing and the engines sharing its index.
    // Google does not use it; sitemaps cover Google. The same value must ALSO
    // be served at https://lokips.com/<key>.txt. Unset = disabled.
    INDEXNOW_KEY: z.string().min(8).optional(),
    // Whether Opinions TOPIC pages may be indexed (decision 2.4). Individual
    // opinion pages are never indexed. Turning this off pulls the whole
    // surface out of search in one move, if the anonymity trade-off is ever
    // reconsidered.
    //
    // NOT z.coerce.boolean(): that is `Boolean(value)`, and `Boolean('false')`
    // is TRUE — so `SEO_INDEX_OPINIONS=false` would have switched Opinions
    // indexing ON. The one env var whose whole purpose is to withdraw an
    // anonymous surface from search must not fail in the permissive direction.
    // Same shape as PGSSL above.
    SEO_INDEX_OPINIONS: z.preprocess((v) => {
      if (v === undefined || v === null || v === '') return true; // default on
      if (typeof v === 'string') return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
      return Boolean(v);
    }, z.boolean()),
    GROK_API_KEY: z.string().optional(),
    GROK_API_BASE_URL: z.string().default('https://api.x.ai/v1'),
    // Dev guide §5 writes this "grok-4-3" (dash) — that id 400s on xAI
    // ("Model not found"). The real id is dotted: verified live against
    // POST /v1/responses.
    GROK_MEDIA_MODEL: z.string().default('grok-4.3'),
    MEDIA_INSIGHT_MODEL: z.string().default('gpt-4o-mini'),

    // ─── Search admin panel (admin.lokips.com) — curated Trending/News cards,
    // routes/heroCards.routes.ts. ADMIN_TOKENS is "token:email" pairs, comma
    // separated, each token `openssl rand -hex 32` (shorter than 32 chars is
    // ignored). Empty = every /admin call is refused. Keep it in Secrets Manager,
    // never in git. ADMIN_ALLOWED_ORIGINS lists the browser origins allowed to
    // call /admin/* — the panel's domain (+ http://localhost:5173 for local dev);
    // deliberately no *.vercel.app wildcard. ────────────────────────────────────
    ADMIN_TOKENS: z.string().default(''),
    ADMIN_ALLOWED_ORIGINS: z.string().default(''),

    // ─── Analytics + push portal (adminras.lokips.com) — a SEPARATE deployable,
    // src/admin/server.ts, never mounted on /api/v1. A bug in one must not
    // expose the other, which is the whole reason it has its own entry point and
    // its own port. See docs/admin-api.md. ──────────────────────────────────────
    ADMIN_API_PORT: z.coerce.number().int().positive().default(4100),
    // The single browser origin allowed to call it. Used for CORS, the CSRF
    // Origin check AND the WebAuthn expected origin, so these three can never
    // drift apart. Never '*': the portal sends credentials.
    ADMIN_WEB_ORIGIN: z.string().default('https://adminras.lokips.com'),
    // The WebAuthn relying-party id: the portal's registrable domain, with no
    // scheme and no port. **A passkey is bound to the rpID it was registered
    // against**, so changing this invalidates every passkey already added — it
    // is the one setting here that cannot be revisited after the first admin
    // enrols. Must be ADMIN_WEB_ORIGIN's host or a parent of it.
    WEBAUTHN_RP_ID: z.string().default('adminras.lokips.com'),
    // Encrypts admin_users.totp_secret_enc (src/admin/secrets.ts). Its own key,
    // not BANKING_ENC_KEY: rotating one must not lock anyone out of the other.
    ADMIN_ENC_KEY: z.string().optional(),
    // Where the invite and reset emails point. Defaults to ADMIN_WEB_ORIGIN;
    // set it only if the portal is served somewhere else than it links to.
    ADMIN_INVITE_BASE_URL: z.string().optional(),

    // ─── Push: APNs (Phase 6). Optional; push is a no-op when unset. ─────────────
    APNS_KEY_ID: z.string().optional(),
    APNS_TEAM_ID: z.string().optional(),
    APNS_BUNDLE_ID: z.string().optional(),
    // APNS_KEY is the .p8 contents inline; APNS_KEY_PATH points at the file.
    // Hosts like Fly hold a secret's value, not a file, so deployments set
    // APNS_KEY. Either satisfies node-apn (see lib/pushNotify.ts).
    APNS_KEY: z.string().optional(),
    APNS_KEY_PATH: z.string().optional(),
    APNS_PRODUCTION: boolEnv(false),

    // ─── Push: FCM HTTP v1 (Android). Optional; push is a no-op when unset.
    // FCM_PRIVATE_KEY_B64 is the service-account JSON's `private_key` field,
    // base64-encoded (a Fly/hosting secret holds a value, not a file — see
    // DEPLOY_FLY.md, which documents the same constraint for APNS_KEY_PATH). ────
    FCM_PROJECT_ID: z.string().optional(),
    FCM_CLIENT_EMAIL: z.string().optional(),
    FCM_PRIVATE_KEY_B64: z.string().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.NODE_ENV !== 'production') return;
    const require = (missing: boolean, path: string, message: string) => {
      if (missing) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
    };
    require(!val.BANKING_ENC_KEY, 'BANKING_ENC_KEY', 'BANKING_ENC_KEY is required in production');
    // Only required where it is used: the admin deployable sets
    // ADMIN_API=true. The main API boots without it, so adding the portal does
    // not become a reason the product API refuses to start.
    if (val.ADMIN_API) {
      require(!val.ADMIN_ENC_KEY, 'ADMIN_ENC_KEY', 'required when ADMIN_API=true');
      require(
        !val.ADMIN_WEB_ORIGIN.startsWith('https://'),
        'ADMIN_WEB_ORIGIN',
        'must be an https:// origin when ADMIN_API=true',
      );
      // A passkey registered against the wrong rpID cannot be repaired later,
      // so refuse to boot rather than enrol credentials that will stop working.
      try {
        const host = new URL(val.ADMIN_WEB_ORIGIN).hostname;
        require(
          !(host === val.WEBAUTHN_RP_ID || host.endsWith(`.${val.WEBAUTHN_RP_ID}`)),
          'WEBAUTHN_RP_ID',
          `must be "${host}" or a parent domain of it, or every passkey will fail to verify`,
        );
      } catch {
        require(true, 'ADMIN_WEB_ORIGIN', 'is not a valid URL');
      }
    }
    if (val.PAYMENTS_ENABLED) {
      require(!val.RAZORPAY_KEY_ID, 'RAZORPAY_KEY_ID', 'required when PAYMENTS_ENABLED=true');
      require(!val.RAZORPAY_KEY_SECRET, 'RAZORPAY_KEY_SECRET', 'required when PAYMENTS_ENABLED=true');
      require(!val.RAZORPAY_WEBHOOK_SECRET, 'RAZORPAY_WEBHOOK_SECRET', 'required when PAYMENTS_ENABLED=true');
    }
    if (val.SMS_ENABLED) {
      require(!val.MSG91_AUTH_KEY, 'MSG91_AUTH_KEY', 'required when SMS_ENABLED=true');
    }
    if (val.EMAIL_ENABLED) {
      require(!val.RESEND_API_KEY, 'RESEND_API_KEY', 'required when EMAIL_ENABLED=true');
      require(!val.EMAIL_FROM, 'EMAIL_FROM', 'required when EMAIL_ENABLED=true');
    }
  });

export type Env = z.infer<typeof EnvSchema>;

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('[env] Invalid environment configuration:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env: Env = parsed.data;

export const corsOrigins: string[] = env.CORS_ORIGIN.split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/** Origins the admin panel may call /admin/* from. Also CORS-allowed (server.ts). */
export const adminOrigins: string[] = env.ADMIN_ALLOWED_ORIGINS.split(',')
  .map((s) => s.trim())
  .filter(Boolean);

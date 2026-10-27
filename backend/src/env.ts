import { z } from 'zod';

const boolEnv = (def = false) =>
  z.preprocess((v) => {
    if (v === undefined || v === null || v === '') return def;
    if (typeof v === 'string') return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
    return Boolean(v);
  }, z.boolean());

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
    PORT: z.coerce.number().int().positive().default(4000),
    HOST: z.string().default('0.0.0.0'),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    CORS_ORIGIN: z.string().default('http://localhost:8080,http://127.0.0.1:8080'),

    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required (Postgres connection string)'),
    PGSSL: z.preprocess((v) => {
      if (v === undefined || v === null || v === '') return undefined;
      if (typeof v === 'string') return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
      return Boolean(v);
    }, z.boolean().optional()),
    PG_POOL_MAX: z.coerce.number().int().positive().default(10),

    UPLOAD_DIR: z.string().default('./uploads'),

    // Media storage backend. 'auto' = s3 if S3_BUCKET is set, else supabase if
    // SUPABASE_URL is set, else local disk. Set explicitly in production so a
    // missing variable can never silently change where uploads go.
    STORAGE_BACKEND: z.enum(['auto', 'supabase', 's3', 'local']).default('auto'),

    SUPABASE_URL: z.string().optional(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
    SUPABASE_STORAGE_BUCKET: z.string().default('media'),

    AWS_REGION: z.string().optional(),
    S3_BUCKET: z.string().optional(),
    // Public base the stored object URLs are built from (CloudFront), no trailing slash.
    MEDIA_PUBLIC_BASE_URL: z.string().optional(),

    BANKING_ENC_KEY: z
      .string()
      .min(32, 'BANKING_ENC_KEY must be at least 32 characters')
      .optional(),

    PAYMENTS_ENABLED: boolEnv(false),
    RAZORPAY_KEY_ID: z.string().optional(),
    RAZORPAY_KEY_SECRET: z.string().optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().optional(),

    SMS_ENABLED: boolEnv(false),
    MSG91_AUTH_KEY: z.string().optional(),
    MSG91_SENDER_ID: z.string().optional(),
    MSG91_DLT_TEMPLATE_ID: z.string().optional(),

    EMAIL_ENABLED: boolEnv(false),
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().optional(),

    APP_BASE_URL: z.string().default('https://lokips.com'),

    OPENAI_API_KEY: z.string().optional(),
    SEARCH_ANSWER_MODEL: z.string().default('gpt-5-mini'),
    SEARCH_ANSWER_EFFORT: z.enum(['minimal', 'low', 'medium', 'high']).default('minimal'),

    APNS_KEY_ID: z.string().optional(),
    APNS_TEAM_ID: z.string().optional(),
    APNS_BUNDLE_ID: z.string().optional(),
    APNS_KEY_PATH: z.string().optional(),
    APNS_KEY: z.string().optional(),
    APNS_PRODUCTION: boolEnv(false),
  })
  .superRefine((val, ctx) => {
    if (val.NODE_ENV !== 'production') return;
    const require = (missing: boolean, path: string, message: string) => {
      if (missing) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
    };
    require(!val.BANKING_ENC_KEY, 'BANKING_ENC_KEY', 'BANKING_ENC_KEY is required in production');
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

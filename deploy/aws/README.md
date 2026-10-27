# Lokips → AWS migration runbook

Moves the production API from **Fly.io + Supabase** to **AWS ap-south-1**
(ECS Fargate + RDS Postgres + S3/CloudFront). Sized for 10,000 users.

Every phase below is **independently reversible** and lists its rollback.
The old stack is never modified or deleted until the final step, so the
rollback for most of the migration is simply "point DNS back".

```
deploy/aws/
├── README.md                ← this runbook
├── terraform/               ← all infrastructure (Phases 1, 2, 3, 4, 6)
├── scripts/                 ← numbered in the order you run them
├── .env.migration.example   → copy to .env.migration  (Supabase creds; gitignored)
└── secrets.prod.json.example→ copy to secrets.prod.json (app secrets; gitignored)
```

## Read this first

1. **Production runs a fork of this repo** (Fly release v80, migrations up to 042,
   share-link Corporate View, `WORK_ENABLED` gate). This runbook does **not**
   require that code: Phase 4 copies the *exact running image* from Fly's
   registry to ECR, so behaviour on AWS is byte-identical. Only Phase 3b
   (writing new uploads to S3) needs a code change, and that change is in this
   repo's `backend/src/lib/storage.ts`. Until the fork is reconciled with this
   repo, **stop after Phase 3a** — the app keeps writing uploads to Supabase
   Storage while everything else runs on AWS. That is a stable, supported
   end state; it just keeps a small Supabase bill for storage.
2. **Secrets never go into chat or shell arguments.** Every script reads them
   from gitignored files. Values exposed in earlier transcripts (DB password,
   Resend, OpenAI, service-role key) are rotated as part of Phase 4.
3. **Backups**: `01_backup_supabase.sh` is run before Phase 2 and again during
   the cutover freeze. RDS keeps 14 days of PITR. S3 has versioning. Every
   destructive script asks for `YES` and takes its own dump first.

## Prerequisites

* AWS account with an IAM user/role that has `AdministratorAccess` for the
  migration (`aws configure`; the credentials on this machine currently fail
  with `SignatureDoesNotMatch` and must be re-entered).
* Tools (installed): `aws`, `terraform`, `rclone`, `docker`, `flyctl`,
  `psql`/`pg_dump`/`pg_restore` 16, `jq`, `dig`.
* Supabase: a **Storage S3 access key** (Dashboard → Storage → Settings → S3
  Access Keys) and the **session-mode** DB URL (port 5432). Both go into
  `deploy/aws/.env.migration`.
* Access to the DNS provider for `lokips.com` (to add ACM validation CNAMEs and,
  at cutover, to repoint `api.lokips.com`).
* An email address for alarms (`alert_email` in `terraform.tfvars`).

## Phase 1 — Foundation

Creates: VPC (2 AZs), security groups, ECR, Secrets Manager containers,
state bucket. Nothing public-facing yet.

```bash
bash deploy/aws/scripts/00_preflight.sh          # validates creds, creates state bucket, writes tfvars
$EDITOR deploy/aws/terraform/terraform.tfvars    # alert_email; leave container_image placeholder for now
cd deploy/aws/terraform && terraform plan         # read the plan; expect ~90 resources
```

Certificates need DNS validation and the ECS service needs a real image, so
the first apply is targeted:

```bash
terraform apply -target=aws_acm_certificate.api -target=aws_ecr_repository.api
terraform output api_cert_validation_records     # add these CNAMEs at the DNS provider (validation only; api.lokips.com itself is untouched)
bash ../scripts/07_push_image.sh --from-fly      # copies the live Fly image to ECR and prints IMAGE=…
$EDITOR terraform.tfvars                          # container_image = "<IMAGE>"
terraform apply                                   # full stack; ACM waits (≤75 min) for the CNAME to appear
```

**Rollback:** `terraform destroy` removes everything except the RDS instance,
the two S3 buckets and the ALB, which carry `prevent_destroy`/deletion
protection and must be released deliberately. Nothing in Phase 1 touches
Fly or Supabase.

## Phase 2 — Database → RDS

```bash
bash deploy/aws/scripts/01_backup_supabase.sh    # dump + row counts + media copy → deploy/aws/backups/<ts>/
bash deploy/aws/scripts/02_migrate_db.sh         # restores backups/latest into RDS, diffs row counts
bash deploy/aws/scripts/03_verify_db.sh          # extensions, schema_version, trigram search, sizes
```

`02_migrate_db.sh` runs `pg_restore` inside the VPC (one-off Fargate task) and
prints a per-table diff. A clean diff is the gate to continue. It is safe to
re-run; it only ever rebuilds the RDS copy.

**Rollback:** none needed — Supabase is untouched. Drop the RDS copy with
another `02_migrate_db.sh` run later, or leave it.

## Phase 3 — Media → S3 + CloudFront

### 3a — copy (safe at any time, no app change)

```bash
bash deploy/aws/scripts/05_sync_media.sh         # rclone copy; verifies every object by size
```

Re-run as often as you like; only new objects transfer.

### 3b — switch writers and rewrite stored URLs (needs the storage code change)

Do this **after** cutover (Phase 5) and only when the deployed image contains
this repo's `storage.ts` (`STORAGE_BACKEND` support):

```bash
bash deploy/aws/scripts/05_sync_media.sh                       # catch the tail
bash deploy/aws/scripts/06_rewrite_media_urls.sh --dry-run     # counts per table.column
bash deploy/aws/scripts/06_rewrite_media_urls.sh               # takes a dump to the backups bucket first, then rewrites in one transaction
# set STORAGE_BACKEND = "s3" in terraform/ecs.tf (local.container_env), then
bash deploy/aws/scripts/08_deploy.sh "$(cat deploy/aws/.last_pushed_image)"
```

Old Supabase URLs keep working for as long as the Supabase project exists, so
even a missed column degrades gracefully.

**Rollback:** `bash deploy/aws/scripts/11_rollback.sh storage` — flips
`STORAGE_BACKEND` back, copies any S3-only uploads back to Supabase, and runs
`06_rewrite_media_urls.sh --reverse` (audit trail in table
`media_url_rewrites`).

## Phase 4 — API → ECS Fargate

### 4a — image

```bash
bash deploy/aws/scripts/07_push_image.sh --from-fly    # copies the running production image to ECR
```

(`--build` builds this repo instead — only once the fork is reconciled.)

### 4b — secrets

Copy `secrets.prod.json.example` → `secrets.prod.json`, fill in **new** values
for everything marked rotate (keep `BANKING_ENC_KEY` identical to Fly or
stored banking details become unreadable; a new `JWT_SECRET` logs every
user out once — acceptable at cutover, or keep the old one for a seamless
switch and rotate later).

```bash
chmod 600 deploy/aws/secrets.prod.json
bash deploy/aws/scripts/04_put_secrets.sh
```

### 4c — run it

```bash
bash deploy/aws/scripts/08_deploy.sh <IMAGE printed by 07>
```

Rolling deploy behind the ALB; ECS's circuit breaker rolls back on its own
if the new tasks never pass `/health`. The service starts with
`desired_count = 1`. Raise `min_count`/`desired_count` to 2 **only after** an
image containing this repo's `job_leases` change is deployed (otherwise the
hourly account-lifecycle job runs on every task).

**Rollback:** `bash deploy/aws/scripts/08_deploy.sh --rollback` (previous
image, recorded in `.image_history`). Fly is still serving all real traffic
during this phase.

## Phase 5 — Cutover

**T-24h**: lower the TTL of `api.lokips.com` to 60 s at the DNS provider.

**T-0** (pick a low-traffic hour; ~15 minutes total):

1. Freeze writes on Fly (simplest: `flyctl scale count 0 --app lokips-api`;
   the apps show their offline state; **this is the moment of no return for
   the freeze, not for the migration** — `flyctl scale count 1` brings Fly back).
2. Final data copy:
   ```bash
   bash deploy/aws/scripts/01_backup_supabase.sh
   bash deploy/aws/scripts/02_migrate_db.sh          # row-count diff must be clean
   bash deploy/aws/scripts/05_sync_media.sh
   ```
3. Gate: `bash deploy/aws/scripts/09_precutover_check.sh` — hits the AWS
   stack through the real hostname (`--resolve`) and compares with Fly. All
   checks green or **stop and roll back** (step 1's undo).
4. DNS: `api.lokips.com` → CNAME `<alb_dns_name>` (from `terraform output`).
   Route 53 users: ALIAS A record to the ALB.
5. Watch: `dig +short api.lokips.com`, CloudWatch dashboard `lokips-prod`,
   `aws logs tail /ecs/lokips-prod-api --follow`. Sign in on a phone, post,
   upload an image, send a DM, check a push notification arrives.
6. Leave Fly scaled to 0 (not deleted) and Supabase untouched for **14 days**.

No app-store release is needed: iOS and Android call `https://api.lokips.com`
and follow DNS. Web on Vercel is unchanged.

**Rollback within the freeze window (nothing written to AWS yet):** DNS back
to `lokips-api.fly.dev`, `flyctl scale count 1`. Done.

**Rollback after users have written to AWS:**
`bash deploy/aws/scripts/11_rollback.sh all` — prints the DNS record, dumps RDS
and restores it into Supabase (so no post-cutover data is lost), reverses the
storage switch if Phase 3b happened, then `flyctl scale count 1`.

## Phase 6 — After

* Confirm the SNS subscription email (alarms are silent until you do).
* Dashboard: CloudWatch → Dashboards → `lokips-prod`. Alarms: ALB 5xx,
  unhealthy targets, p95 latency, RDS CPU/storage/memory/connections, ECS
  CPU/memory. Budget alert at 80 % / 100 % of `monthly_budget_usd`.
* Rotate the migration-only IAM credentials down to least privilege.
* After 14 quiet days: `flyctl apps destroy lokips-api`, pause/delete the
  Supabase project (export its final backup first from its dashboard — it is
  your last independent copy), delete `backend/.env.prod`.
* Schedule: quarterly restore drill — `02_migrate_db.sh` against a throwaway
  RDS instance proves the backups are real.

## Cost (ap-south-1, on-demand)

| Item | Spec | ≈ USD/mo |
|---|---|---|
| RDS Multi-AZ | db.t4g.medium, 50 GB gp3, PITR | 110 |
| RDS Proxy | | 20 |
| Fargate | 1–2 × 0.5 vCPU / 1 GiB | 15–30 |
| ALB + WAF | | 30 |
| S3 + CloudFront | ≈50 GB, low egress | 10–20 |
| CloudWatch / Secrets / ECR | | 5–10 |
| **Total** | | **≈ 200–230** |

Set `db_multi_az = false` for a staging copy (≈ −55).

## What changed in the backend (this repo)

* `src/lib/storage.ts` — `STORAGE_BACKEND=auto|supabase|s3|local`; S3 via
  `@aws-sdk/client-s3` (task-role credentials); `deleteObject` understands
  URLs from both backends so pre-migration objects stay deletable.
* `src/env.ts` — `STORAGE_BACKEND`, `S3_BUCKET`, `MEDIA_PUBLIC_BASE_URL`, `AWS_REGION`.
* `src/lib/accountPurge.ts` + `schema.pg.sql` — `job_leases` table;
  `runAccountLifecycleJobs` runs on one instance per hour when scaled out.
* `test/scale-out.test.ts` — covers both (8 tests; full suite 166 green).
* `@fastify/rate-limit` stays in-memory: with 2 tasks the effective limit is
  ≤ 2× the configured one, and the WAF rate rule (2000 req / 5 min / IP) sits
  in front. Set `enable_redis = true` + a Redis store later if that matters.

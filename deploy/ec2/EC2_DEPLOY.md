# Deploying the Lokips backend to EC2

The backend is stateless (Fastify + Postgres/Supabase + S3) — this instance
just runs the Docker image behind Caddy for TLS. No database or media runs on
the box itself.

## 1. Pick the machine

| | |
|---|---|
| **Instance type** | `t4g.small` (Graviton/ARM, 2 vCPU, 2 GB RAM) |
| **Fallback if you hit an ARM issue** | `t3.small` (x86, 2 vCPU, 2 GB RAM) |
| **AMI** | Ubuntu 24.04 LTS |
| **Storage** | 20 GB gp3 (root) |
| **Region** | ap-south-1 (Mumbai) — matches `fly.toml`'s `primary_region = "bom"` |

Why 2 GB and not 1 GB (`t4g.micro`): `fly.toml` already documents that this
app needs 1 GB just to run — `@fastify/multipart` buffers each upload file in
memory (`file.toBuffer()`), so a single video post can hold ~200 MB live.
Building the Docker image on the box (`npm ci` + `tsc`) needs headroom on top
of that, and OS + Docker daemon overhead adds more. 1 GB is a guaranteed OOM
during the first build. 2 GB is the smallest instance that reliably clears
both.

Graviton (`t4g.small`) over `t3.small`: same RAM/vCPU, ~20% cheaper, and
every dependency here (`pg`, `bcryptjs`, `pdfjs-dist`, `ffmpeg` via apk) is
pure JS or has an arm64 build — `node:20-alpine` is multi-arch. Pick `t3.small`
only if something turns out not to have an arm64 build.

Don't provision RDS/ElastiCache/EFS — the app already talks to Supabase
Postgres and S3/Supabase Storage over the network; adding AWS-side storage
here would just duplicate what you're already paying Supabase for.

## 2. Launch it (AWS Console → EC2 → Launch instance)

1. Name: `lokips-api`. AMI: Ubuntu 24.04 LTS. Type: `t4g.small`.
2. Key pair: create/select one, save the `.pem` — this is your SSH login.
3. Security group — create new, name `lokips-api-sg`:
   - SSH (22) — source: **your IP only**, not `0.0.0.0/0`.
   - HTTP (80) — source: `0.0.0.0/0` (needed for Let's Encrypt + redirect to HTTPS).
   - HTTPS (443) — source: `0.0.0.0/0`.
4. Storage: 20 GB gp3.
5. (Recommended) IAM instance role: create a role with a policy scoped to
   `s3:PutObject`, `s3:DeleteObject`, `s3:GetObject` on your media bucket's
   ARN, attach it to the instance. This lets the backend use S3 without
   `S3_ACCESS_KEY_ID`/`S3_SECRET_ACCESS_KEY` ever touching disk on the box.
6. Launch, then **Elastic IPs → Allocate**, associate it to this instance —
   without this the public IP changes on stop/start and breaks DNS.
7. Point your DNS: A record `api.lokips.com` → the Elastic IP.

## 3. Provision the box (phases 1–3)

SSH in (`ssh -i lokips-api.pem ubuntu@<elastic-ip>`), then either pull the
script from the repo or copy it up with `scp`:

```bash
scp -i lokips-api.pem deploy/ec2/00-provision.sh ubuntu@<elastic-ip>:~
ssh -i lokips-api.pem ubuntu@<elastic-ip> 'bash 00-provision.sh'
```

This installs Docker + Compose, updates the OS, and locks the firewall down
to 22/80/443 (phases 1–3, printed as they run).

Log out and back in once (or `newgrp docker`) so your shell picks up the new
`docker` group membership.

## 4. Deploy (phases 4–8)

```bash
git clone git@github.com:<org>/<repo>.git ~/lokips   # or: export REPO_URL=... first
cd ~/lokips/deploy/ec2
cp .env.production.example .env.production
nano .env.production   # fill in DATABASE_URL, JWT_SECRET, BANKING_ENC_KEY, S3_BUCKET, CORS_ORIGIN, APP_BASE_URL
bash 01-deploy.sh
```

`01-deploy.sh` does the clone/pull, validates the compose file, builds the
image, brings up `backend` + `caddy`, and polls `/health` until it's up
(phases 4–8, printed as they run). Caddy fetches the Let's Encrypt cert for
`api.lokips.com` automatically the first time it starts, as long as DNS and
the security group are already pointed at this box.

Verify from your own machine (not the server — proves the public route
actually works):

```bash
bash deploy/ec2/smoke.sh https://api.lokips.com/api/v1
```

## 5. Redeploying later

```bash
ssh -i lokips-api.pem ubuntu@<elastic-ip>
cd ~/lokips && bash deploy/ec2/01-deploy.sh --pull
```

`git pull` + rebuild + restart, same health check. `restart: unless-stopped`
in the compose file means both containers also come back on their own after
an instance reboot, once Docker's own `systemctl enable docker` (done in
phase 2) has fired.

## Budget

| Item | ~Monthly (ap-south-1, on-demand) |
|---|---|
| `t4g.small` | ~$12 |
| 20 GB gp3 | ~$2 |
| Elastic IP (attached) | $0 |
| **Total** | **~$14/mo** |

A 1-year no-upfront Savings Plan or Reserved Instance drops this to roughly
$8–9/mo once you're confident in the sizing. Scale up to `t4g.medium` only if
CloudWatch shows sustained CPU credit exhaustion or memory pressure — not
before.

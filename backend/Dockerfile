# syntax=docker/dockerfile:1.6

# ─── Stage 1: build ──────────────────────────────────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app

# Pure-JS deps (pg, @supabase/supabase-js) — no native toolchain needed.
# The LOCKFILE is copied and `npm ci` used, not `npm install`: without it every
# image build re-resolves semver ranges, so the artifact you tested and the one
# you deploy can contain different dependency versions.
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# Strip dev deps from the built node_modules (keeps the runtime image small).
RUN npm prune --omit=dev

# ─── Stage 2: runtime ────────────────────────────────────────────────────────
FROM node:20-alpine AS runtime
WORKDIR /app

# tini gives us proper PID-1 signal handling. ffmpeg (+ ffprobe) is used by
# lib/videoFrames.ts to sample frames out of Web Network video uploads for Grok.
RUN apk add --no-cache tini wget ffmpeg && \
    addgroup -S app && adduser -S app -G app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/src/schema.pg.sql ./dist/schema.pg.sql
# The notification copy deck: read at runtime by lib/notifications/render.ts
# and by migration 063, which seeds it into the database. Without it the
# server fails to boot (2026-10-26).
COPY config ./config
COPY package.json ./

# /app/uploads is only used when Supabase Storage is NOT configured (local-disk
# fallback). On a stateless host it is ephemeral — configure SUPABASE_* for
# durable media. DATABASE_URL (Postgres/Supabase) is provided at runtime.
RUN mkdir -p /app/uploads && chown -R app:app /app
USER app

ENV NODE_ENV=production \
    PORT=4000 \
    HOST=0.0.0.0 \
    UPLOAD_DIR=/app/uploads

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/health || exit 1

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/server.js"]

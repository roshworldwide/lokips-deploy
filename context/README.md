# `context/` — the map of this repo

One file per sub-project. Read the relevant ones **before** implementing;
update them **in the same commit** as any change that makes them wrong. The rule
and its rationale live in [`../CLAUDE.md`](../CLAUDE.md).

## Index

Start with `monorepo.md`, then read the file for whatever you're touching.

| File | Sub-project | Path | Status |
|---|---|---|---|
| [monorepo.md](monorepo.md) | Cross-cutting: shared contract, conventions, gotchas | — | **read first** |
| [web.md](web.md) | Web app — React 18 + Vite SPA | `web/` | active, primary |
| [backend.md](backend.md) | REST API — Fastify 4 + Postgres | `backend/` | active, primary |
| [ios.md](ios.md) | iOS app — native SwiftUI | `ios/` | active, shipped |
| [android.md](android.md) | Android app — Kotlin + Compose | `android/` | active, shipped |
| [edge.md](edge.md) | Vercel edge (dormant on Netlify): link-preview cards + phone redirect | `web/middleware.ts`, `web/api/`, `web/lib/` | active |
| [deploy.md](deploy.md) | Docker/Caddy/EC2 infra + GitHub Actions | `deploy/`, `.github/` | active |
| [admin.md](admin.md) | Search admin panel — curated Trending/News cards | `admin.lokips.com/` | active, internal |
| [downloads.md](downloads.md) | APK hosting + store links | `downloads.lokips.com/` | **retired 2026-10-10** — code kept, not linked |
| [about-site.md](about-site.md) | Static legal/brand pages | `about-site/` | active, low-churn |
| [about-lokips-com.md](about-lokips-com.md) | Public marketing site | `about.lokips.com/` | active, low-churn |
| [corporateview.md](corporateview.md) | Corporate View / résumé-ATS surface | `corporateview.lokips.com/` | active, low-churn |
| [developerhelp.md](developerhelp.md) | Developer help / enterprise portal | `developerhelp.lokips.com/` | active, low-churn |
| [stanhartley.md](stanhartley.md) | Founder's personal site — **not the product** | `stanhartley.com/` | unrelated |

## How to maintain these

**Keep them short.** A context file that grows past ~150 lines stops being read.
It is an orientation map, not a reference manual — long-form detail belongs in
`docs/`, and the code is always the authority.

**That target is currently missed, and says so honestly** (counts at
2026-10-07): `backend.md` 437, `web.md` 331, `ios.md` 331, `monorepo.md` 227,
`android.md` 218. Those five carry traps that cost real debugging time when
missed — the async-DB facade, the legacy-CSS `!important` rules, the provider
matrix, the security model. An earlier version of this file called `backend.md`
the one exception at ~220 lines; that stopped being true as the apps grew.

Treat the number as pressure, not permission: when a file drifts further past
it, the fix is to move long-form detail into `docs/` and leave a pointer, not to
add another paragraph. Before adding a section, ask what it lets a reader *skip
reading* — if the answer is nothing, it belongs in `docs/`.

**Write down the "why" and the traps, not the obvious.** Anyone can run `ls`.
What they can't see is that `WORK_ENABLED` defaults off, that the DB facade is
async despite looking synchronous, or that a directory is customised scaffold.
Prefer one sentence about a silent failure mode over a paragraph restating the
directory tree.

**Cite `file:line` for anything load-bearing.** A claim with a citation can be
re-verified in seconds when it eventually goes stale. A claim without one has to
be re-derived from scratch, which is how docs rot.

**Say when you don't know.** "Not verified" is useful; a confident wrong
statement is worse than silence. Each file carries a `Last verified` date — bump
it when you check the contents against the code, not when you merely edit the prose.

**Never delete a "gotcha" without fixing the underlying cause.** If a trap is
listed here and you removed the trap in code, remove the note and say so. If you
merely worked around it, leave the note.

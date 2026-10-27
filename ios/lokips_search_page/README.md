# Lokips — Search Page Build (Trending + News)

Backend, database and cron for the redesigned Search page, plus the API the
Admin Panel saves to.

**Full step-by-step instructions are in `Lokips_Admin_Dev_Handoff.md`**, sent
alongside this bundle. This README is the quick reference.

## What's in this folder

| Path | Purpose |
|---|---|
| `migrations.sql` | `topic_categories`, `curated_hero_cards`, view `v_active_hero_cards`. Re-runnable. |
| `admin_api/router.js` | All routes: admin (`/admin/*`) + public (`/api/trending`, `/api/news`). Mount in your Express app. |
| `admin_api/auth.js` | Bearer-token admin auth (`ADMIN_TOKENS` env var) |
| `admin_api/validate.js` | Input rules for hero cards. This is the spec; mirror it if you port to another framework. |
| `admin_api/server.js` | Standalone server (if you don't mount the router into an existing app) |
| `admin_api/package.json`, `.env.example` | Node deps and config template |
| `categorize_hashtag.py` | Hashtag → category. Phase 1 keyword rules (free) → Phase 2 Gemini Flash fallback |
| `category_seeds.json` | Indian-context keyword seeds for 8 categories |
| `cron_categorize.py` | Runs every 10 min, writes `topic_categories` |
| `requirements.txt` | Python deps for the cron |

## How the Search page is composed

```
TRENDING TAB
  • Trending Hero           manual (Admin Panel)  → tap opens hashtag feed
  • Rising-in-India list    automatic from posts + topic_categories

NEWS TAB
  • News Hero #1            manual — topic broadcast
  • News Hero #2            manual — topic broadcast OR external article
  • News Feature #1–3       manual — external articles → tap opens article URL
  • User posts tagged #news automatic — EXISTING feed, unchanged
```

## Quick start

```bash
# 1. Database
psql "$DATABASE_URL" -f migrations.sql

# 2. API
cd admin_api && cp .env.example .env    # set DATABASE_URL, ADMIN_TOKENS, ADMIN_ALLOWED_ORIGINS
npm install && npm start                 # GET /healthz → {"ok":true}

# 3. Cron (from the bundle root)
pip install -r requirements.txt
python3 cron_categorize.py
```

⚠ **Adapt first:** `/api/trending` and the cron assume `posts(hashtag, content, created_at)`
with one hashtag per post. If Lokips stores hashtags differently, change those
queries; see the handoff, Step 2.

## API at a glance

| Route | Auth | Purpose |
|---|---|---|
| `GET /admin/me` | token | Test connection |
| `POST /admin/hero-cards` | token | Publish a card, replacing the one live in that slot |
| `GET /admin/hero-cards` | token | Last 50 cards (history) |
| `GET /admin/hero-cards/active` | token | What's live, per slot |
| `DELETE /admin/hero-cards/:id` | token | Take a card down (kept as history) |
| `GET /api/trending` | public | `{ hero, list }` for the app |
| `GET /api/news` | public | `{ heroes, features }` for the app |

## Categorizer — actual output (no Gemini key)

```
Hashtag                Category         Conf   Source
----------------------------------------------------------------------
#PaperLeak2026         Politics         0.40   phase1_rules
#INDvsAUS              Sports           0.40   phase1_rules
#ZeptoIPO              Startups         0.40   phase1_rules
#Diwali2026            Culture          0.20   phase1_rules
#GPT6                  Tech             0.40   phase1_rules
#RandomVibes           General          0.00   phase2_unavailable
```

With `GEMINI_API_KEY` set, hashtags Phase 1 can't place (like `#RandomVibes`)
go to Gemini instead of falling back to General.

## Verified before handoff

- `migrations.sql` on Postgres 16: applies cleanly, re-runs safely, CHECK constraints reject bad rows
- API: 14 tests against a mock DB + 10 against real Postgres (auth, validation, `javascript:` URL blocking,
  one-live-card-per-slot, expiry, take down, public routes, SQL-injection text stored safely)
- Admin Panel HTML driven end-to-end in a browser against the API, desktop and 390px mobile
- `cron_categorize.py` against real Postgres: categorizes, then skips recently-done hashtags on the next run

## Costs (monthly)

| Item | Cost |
|---|---|
| Gemini 2.0 Flash (Phase 2 only) | ~₹500 |
| Cron + API compute | ~₹300 |
| **Total** | **~₹800** |

No NewsAPI. Admins add the 3 feature articles by hand.

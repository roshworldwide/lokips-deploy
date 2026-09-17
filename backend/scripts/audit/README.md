# Web Network tool-database overhaul — runbook

Bundle from Bapu's dev handoff (2026-09), transcribed from the PDFs, rehearsed
end to end against a copy of production built from the audit CSV, and fixed
where the rehearsal showed it would have failed. Read this before running
anything.

## Why

The AI Insight recommended Darktrace to someone asking about photo
backgrounds: the 811-tool catalogue had no audience tier, so "top tools by
likes" in a category was the only ranking. "ChatGPT alternative" returned
helpdesk software because ChatGPT/Claude/Gemini sat in **Customer Support
(Chatbots)** beside Zendesk and Intercom. On top of that: junk rows, ten
dead products still surfacing, 18 likely-hallucinated entries, and seed
tools rendering as "Unknown Publisher @unknown".

## Files

| File | What it is |
|---|---|
| `01_lokips_migration.sql` | Backup, schema additions, junk delete, publisher fix, category splits/renames, deprecations, verification queries, rollback. Sections 0–12. |
| `02_apply_audit.py` | Reads the CSV and JSON: tier tags + 76 re-categorisations + verify flags on the 811, then imports the 194 new tools. |
| `03_verify_urls.py` | Standalone URL health check for the 194, writes `url_verification_report.csv`. |
| `lokips_tool_audit_tiers.csv` | The audit of the 811 existing tools (tier, suggested category, verify note). |
| `lokips_new_tools_v2.json` | The 194 new tools. **See "Descriptions" below.** |
| `url_verification_report.csv` | Output of step 2, as run on 2026-09-15: 194 live, 0 dead. |

## What was wrong with the bundle as delivered (all fixed here)

Rehearsed on a local Postgres carrying this repo's schema, the `@lokips`
curator, the 811 tools reconstructed from the CSV, and five stand-ins for
the junk ids:

1. **Every one of the 194 imports failed.** The row `02_apply_audit.py`
   built had no `owner_id`, `slug`, `created_at`, `updated_at` or
   `is_published` — all required by the `tools` table (`NOT NULL`, and a
   row is invisible unless published). The script now writes the same row
   shape `scripts/import-tools.ts` does, under the curator account.
2. **The 8 deprecations were undone.** SQL Section 9 marks 10 products
   `deprecated`; 8 of them also carry a `verify_note` in the CSV, and the
   script then wrote `status = 'unverified'` over them. Deprecated is never
   overwritten now.
3. **16 automation tools landed in "Personalization & CDP".** The SQL's
   `name IN (...)` lists use short names ('Make', 'Pabbly', 'LangGraph',
   'AutoGen'…) but the rows are called 'Make (formerly Integromat)', 'Pabbly
   Connect', 'LangGraph (LangChain)', 'Microsoft AutoGen (AG2)'… so UiPath,
   Power Automate, Workato, Zapier Agents and friends fell through to the
   martech catch-all. Same for 'Poe by Quora' / 'Mistral AI (Le Chat)' /
   'Inflection AI (Pi)' in Section 5. The lists now carry the real names;
   Clay → Sales Outreach, Sierra AI → Customer Support Automation.
4. **37 real tools would have been skipped as "dead URLs"** — 25 of them
   `HTTP 403` bot-blocks on plainly live sites (Fiverr, Upwork, Toptal,
   OpenAI, Sora…), plus timeouts on Indian government portals the brief
   itself says will fail HEAD. Only a confirmed 404/410 after a GET retry,
   or a host that does not resolve, counts as dead now; the rest are
   imported and listed as "unconfirmed" for a human look.
5. `dict | None` annotations crash on macOS's `python3` (3.9).
6. Section 8 wrote 'Speech to Text' / 'Voice Generation' / 'Meeting & Audio
   Tools', which the CSV overwrote a step later with 'Speech-to-Text' /
   'Text-To-Speech (TTS)' / 'Meeting Summaries'. The SQL now uses the CSV's
   spelling so the two agree.
7. Section 7 retires **History & Geography** but the CSV re-suggested it for
   one tool (Histography); that one cell is blanked so the outcome no
   longer depends on run order. (Only line of the CSV that differs from the
   original.)
8. Two URLs in the JSON were wrong: PlayAI moved to `playai.com`;
   `cybercrime.gov.in` answers only with a trailing slash.

### Descriptions

`lokips_new_tools_v2.json` arrived as a PDF print of the JSON that clips
every `description` at the page edge. This copy carries the **tagline** as
the description (complete sentences, the bundle's own words) and keeps the
clipped fragment in `description_pdf_fragment`. When the real JSON is to
hand, apply it without re-importing:

```
python3 02_apply_audit.py --skip-existing --skip-url-check --refresh-existing --json /path/to/real/lokips_new_tools_v2.json
```

## Run order (production)

**One command does all of the below**, stopping at the first error and
printing the Section 11 numbers with what to expect next to each:

```
bash backend/scripts/audit/run_production.sh          # asks before applying
bash backend/scripts/audit/run_production.sh --yes    # no prompt
```

It reads `DATABASE_URL` from `backend/.env.prod` (never echoed) and needs
the venv from the prerequisites. Validated end to end on 2026-09-18 against
a copy of production rebuilt from the backup table. The manual steps follow
for reference.

Prerequisites, from `backend/`:

```
python3 -m venv .venv && . .venv/bin/activate
pip install "psycopg[binary]" requests      # or `supabase requests` for the REST transport
export DATABASE_URL='<Supabase session-mode pooler URL, port 5432>'   # never paste it into a chat
```

The script accepts either `DATABASE_URL` (direct Postgres — the same URL
`backend/.env.prod` holds) or `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`.

1. **Backup** — run Section 0 of `01_lokips_migration.sql` (Supabase SQL
   editor, or `psql "$DATABASE_URL" -v ON_ERROR_STOP=1`). It creates
   `tools_backup_before_audit` and refuses to continue if the row counts
   differ. Section 0 is one-shot: a second run fails on purpose because the
   backup is stale; re-run sections 1–10 on their own if you ever need to.
2. **URL check** — `python3 03_verify_urls.py` → `url_verification_report.csv`.
   Expect ~194 live, ~34 "unconfirmed" (bot-blocked / throttled / slow —
   all imported).
3. **Migration** — the rest of `01_lokips_migration.sql` (Sections 1–10).
   Idempotent; on a database that already ran this repo's migration 037 the
   `ADD COLUMN` lines print "already exists" notices, which is fine.
4. **Dry run** — `python3 02_apply_audit.py --dry-run`. Expect: 811 tier
   tags, 76 category reassignments, 38 verify flags (30 written — 8 are
   deprecated and stay so), 194 loaded, 1 known duplicate skipped.
5. **Apply** — `python3 02_apply_audit.py`. ~15 minutes: the URL check,
   811 updates, 193 inserts.
6. **Verify** — Section 11 queries. Rehearsal numbers (from 816 rows incl.
   the 5 junk):

   | check | expected |
   |---|---|
   | `SELECT COUNT(*) FROM tools` | 1004 |
   | `SELECT tier, COUNT(*) … GROUP BY tier` | consumer 412 · professional 257 · enterprise 335 · NULL = user-published tools only |
   | `… WHERE category = 'Customer Support (Chatbots)'` | 0 |
   | `… WHERE category = 'Automation Workflows'` | 0 |
   | `… WHERE publisher_name IS NULL` | 0 |
   | `SELECT status, COUNT(*) … GROUP BY status` | live 950 · unverified 46 · deprecated 8 |
   | junk ids | 0 |
   | `COUNT(DISTINCT category)` | 99 |

   Production has user-published tools the CSV does not cover; those add to
   the totals and carry `tier IS NULL`, which every filter treats as visible.
7. **Embeddings** — if the API that serves production keeps pgvector
   embeddings for tools (this repository's backend does not), regenerate
   them for rows with `updated_at` after the run.
8. **Retrieval filter** — implemented in this repository's backend
   (`src/routes/tools.routes.ts`, `src/lib/searchInsight.ts`): the planner
   now classifies the query's audience and the AI-Insight sections only
   show `status = 'live'` tools whose tier the audience may see
   (consumer → consumer; professional → consumer+professional; enterprise →
   all; untagged user tools always). Deprecated tools are excluded from
   browse, search and the planner's category list. **If production is
   served by a different backend, the same filter has to land there.**

## Rollback

```
BEGIN;
DELETE FROM tools;
INSERT INTO tools SELECT * FROM tools_backup_before_audit;
COMMIT;
```

Schema additions are additive and can stay.

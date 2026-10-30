-- The admin portal's database role — admin spec section 11.
--
-- Run this ONCE, as a superuser or the database owner, before the admin API is
-- reachable from the internet. Until it exists the API connects with
-- `DATABASE_URL`, i.e. the SAME role as the product API, and the separation
-- section 11 asks for is not real: a bug in one endpoint could read anything.
--
--   psql "$DATABASE_URL" -v role_password="'<a long random password>'" \
--        -f backend/scripts/admin-db-role.sql
--
-- Then set the admin API's own DATABASE_URL to this role:
--   postgresql://lokips_admin_api:<password>@<host>:5432/<db>
--
-- The password is passed in rather than written here, so this file can live in
-- git. Generate it with `openssl rand -base64 32`.
--
-- =============================================================================
-- WHAT THIS ROLE CAN SEE, AND WHY IT MATTERS
-- =============================================================================
-- Every grant below was derived from what `src/admin/**` actually queries, not
-- from the spec's prose, so the two cannot drift. The notable restrictions:
--
--   * `users` — FIVE COLUMNS ONLY: id, is_bot, is_internal, status,
--     deleted_at. Not email, not phone, not name, not password_hash. Those are
--     all the admin needs (bot/staff exclusion, account liveness, segment
--     eligibility), and section 11 is explicit that the portal must never get a
--     Lokips user's name, handle or messages.
--   * `notifications` — TWO COLUMNS: id and opened_at, for campaign open
--     rates. Never `payload_json`, which holds notification text.
--   * NO access to `analytics_events` at all. The portal reads the `rpt_*`
--     views and the pre-computed `admin_daily_metrics`; raw per-user events
--     are exactly what it must not be able to reach.
--   * NO access to `messages`, `conversations`, `posts`, `replies`, `drops`,
--     `banking_details`, `sessions` or `users.password_hash`.
--
-- `posts` and `drops` ARE read by `src/admin/automations.ts` ATTRIBUTES — but
-- only inside `read()`, which is called by the automation worker in the MAIN
-- backend (section 8.3), never by an admin route. They are deliberately NOT
-- granted: if someone later calls `conditionsPass()` from an admin endpoint it
-- should fail loudly here rather than quietly widening what the portal can see.

\set ON_ERROR_STOP on

-- ─── The role ────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lokips_admin_api') THEN
    CREATE ROLE lokips_admin_api LOGIN;
  END IF;
END $$;

ALTER ROLE lokips_admin_api WITH PASSWORD :role_password;

-- No table creation: the product API owns the schema, and `src/admin/server.ts`
-- deliberately does not call `initDb()` for this reason.
-- CURRENT_DATABASE is not a valid identifier in GRANT, so the database name
-- has to be interpolated.
DO $$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO lokips_admin_api', current_database());
END $$;
GRANT USAGE ON SCHEMA public TO lokips_admin_api;
REVOKE CREATE ON SCHEMA public FROM lokips_admin_api;

-- ─── Read + write: the portal's own tables ───────────────────────────────────
GRANT SELECT, INSERT, UPDATE, DELETE ON
  admin_users, admin_passkeys, admin_sessions, admin_login_challenges,
  admin_tokens, admin_webauthn_challenges, admin_auth_failures,
  admin_activity, admin_security_log, admin_meta
TO lokips_admin_api;

-- Notification and automation configuration, which the portal exists to edit.
GRANT SELECT, INSERT, UPDATE, DELETE ON
  notification_templates, notification_template_versions, notification_rules,
  campaigns, campaign_recipients,
  automations, automation_runs
TO lokips_admin_api;

-- ─── Read only: the aggregates the dashboards are built from ─────────────────
GRANT SELECT ON
  admin_daily_metrics, admin_drop_event_stats, admin_drop_event_totals,
  user_activity_summary,
  rpt_events, rpt_daily_active, rpt_retention, rpt_drops_daily,
  rpt_notifications_daily, rpt_notification_suppressions,
  rpt_web_network, rpt_devhelp
TO lokips_admin_api;

-- Drop events: public by nature (the admin shows their names), and the only
-- non-aggregate text any analytics response may carry.
GRANT SELECT ON drop_events TO lokips_admin_api;

-- Revenue reads the bookings table directly, never tracking (section 6).
GRANT SELECT ON service_bookings TO lokips_admin_api;

-- Push preferences, for segment eligibility.
GRANT SELECT ON notification_prefs TO lokips_admin_api;

-- Device tokens: EXISTENCE ONLY. `user_id` is all the segment counts need
-- ("has a push token"); the token itself is a credential.
GRANT SELECT (user_id) ON devices TO lokips_admin_api;

-- Campaign open rates. Nothing else on this table — `payload_json` holds the
-- notification's words.
GRANT SELECT (id, opened_at) ON notifications TO lokips_admin_api;

-- The five columns described at the top of this file.
GRANT SELECT (id, is_bot, is_internal, status, deleted_at) ON users TO lokips_admin_api;

-- ─── Row-level security ──────────────────────────────────────────────────────
-- WITHOUT THIS, EVERY GRANT ABOVE SILENTLY RETURNS ZERO ROWS.
--
-- All 144 tables in this database have `relrowsecurity = true` and there are
-- ZERO policies anywhere in it. In Postgres, RLS enabled with no policy means
-- deny every row — not an error, just an empty result. The table owner
-- (`postgres`) bypasses RLS, which is why the product API has never noticed,
-- and why this only appears the moment a second role is introduced.
--
-- It is vestigial Supabase configuration: Supabase turns RLS on for every
-- table by default, and the flag survived the dump into RDS. It is doing no
-- security work at all today, because a policy-less RLS table is simply
-- invisible rather than filtered.
--
-- Found the hard way: the role connected fine, `SELECT` on
-- `notification_templates` returned 0 while `postgres` saw 56, and nothing
-- errored. An admin would have signed in to a portal where every page was
-- empty and no log said why.
--
-- BYPASSRLS rather than a policy per table: there are no policies to respect,
-- and the actual access control here is the column-level GRANTs above, which
-- demonstrably work (`users.email` is refused). **If real RLS policies are
-- ever added to this database, revisit this** — this role would ignore them.
DO $$
BEGIN
  EXECUTE 'ALTER ROLE lokips_admin_api BYPASSRLS';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'Could not grant BYPASSRLS - run as a superuser (or rds_superuser):';
  RAISE WARNING '  ALTER ROLE lokips_admin_api BYPASSRLS;';
  RAISE WARNING 'Without it every query from the admin API returns zero rows.';
END $$;

-- ─── Sequences ───────────────────────────────────────────────────────────────
-- Identity columns on admin_* tables need their sequences.
DO $$
DECLARE s record;
BEGIN
  FOR s IN
    SELECT quote_ident(sequence_schema) || '.' || quote_ident(sequence_name) AS q
      FROM information_schema.sequences
     WHERE sequence_schema = 'public'
       AND (sequence_name LIKE 'admin_%' OR sequence_name LIKE 'campaign%'
            OR sequence_name LIKE 'automation%' OR sequence_name LIKE 'notification_%')
  LOOP
    EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO lokips_admin_api', s.q);
  END LOOP;
END $$;

-- ─── Prove the restrictions hold ─────────────────────────────────────────────
-- A grant script that is never checked is a grant script that is wrong. These
-- raise if the role can reach something it must not.
DO $$
BEGIN
  IF has_table_privilege('lokips_admin_api', 'analytics_events', 'SELECT') THEN
    RAISE EXCEPTION 'lokips_admin_api can read analytics_events - it must not';
  END IF;
  IF has_column_privilege('lokips_admin_api', 'users', 'email', 'SELECT') THEN
    RAISE EXCEPTION 'lokips_admin_api can read users.email - it must not';
  END IF;
  IF has_column_privilege('lokips_admin_api', 'users', 'password_hash', 'SELECT') THEN
    RAISE EXCEPTION 'lokips_admin_api can read users.password_hash - it must not';
  END IF;
  IF has_table_privilege('lokips_admin_api', 'messages', 'SELECT') THEN
    RAISE EXCEPTION 'lokips_admin_api can read messages - it must not';
  END IF;
  IF has_table_privilege('lokips_admin_api', 'banking_details', 'SELECT') THEN
    RAISE EXCEPTION 'lokips_admin_api can read banking_details - it must not';
  END IF;
  -- And that it CAN reach what it needs, so a typo above fails here rather
  -- than at the first dashboard load.
  IF NOT has_table_privilege('lokips_admin_api', 'admin_daily_metrics', 'SELECT') THEN
    RAISE EXCEPTION 'lokips_admin_api cannot read admin_daily_metrics';
  END IF;
  IF NOT has_table_privilege('lokips_admin_api', 'admin_users', 'INSERT') THEN
    RAISE EXCEPTION 'lokips_admin_api cannot write admin_users';
  END IF;
  -- The grants above are worthless without this while RLS is on everywhere.
  IF NOT (SELECT rolbypassrls FROM pg_roles WHERE rolname = 'lokips_admin_api') THEN
    RAISE EXCEPTION
      'lokips_admin_api lacks BYPASSRLS, so every query returns zero rows. '
      'Run as a superuser: ALTER ROLE lokips_admin_api BYPASSRLS;';
  END IF;
  RAISE NOTICE 'lokips_admin_api: grants applied and verified';
END $$;

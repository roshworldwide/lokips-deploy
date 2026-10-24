import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 063 — everything sections 4 to 8 of the admin spec need.
 *
 * Three groups:
 *
 *  - **Aggregates** (`admin_daily_metrics`, `admin_drop_event_stats`,
 *    `user_activity_summary`). Section 4.2 is explicit: "Don't query
 *    `analytics_events` per request." A job in the main backend fills these and
 *    the admin API only reads them, which is also what lets the admin connect
 *    as a role that cannot read raw events at all (section 11).
 *  - **Notification configuration** (`notification_templates`,
 *    `notification_template_versions`, `notification_rules`, `campaigns`,
 *    `campaign_recipients`). Section 7.1 moves the copy out of
 *    `config/notification_templates.json` and into the database so it can be
 *    edited without a deploy.
 *  - **Automations** (`automations`, `automation_runs`).
 *
 * Seeding lives in `src/lib/notifications/seed.ts` and runs from here, so the
 * seeded rows are derived from the engine's own `RULES` and the shipped deck
 * rather than from a second hand-maintained list that would drift.
 *
 * Same conventions as 062: `text` ids, `bigint` epoch ms, and the reasons are
 * written out there.
 *
 * One naming note. The v2 re-engagement engine (`lib/campaigns.ts`, migrations
 * 036/037) owns `campaign_sends`, and this adds `campaigns` beside it. They are
 * different things: `campaign_sends` is that engine's own send log, while
 * `campaigns` here is a thing a person composes in the portal. Keeping the
 * spec's name because the alternative is a table whose name matches nothing in
 * the spec or the frontend.
 */
export const m063: Migration = {
  version: 63,
  name: 'admin_metrics_and_config',
  async up(db: Db): Promise<void> {
    await db.exec(`
      -- ── Section 4.2: the pre-computed daily table ──────────────────────────
      -- One row per (IST day, platform, metric). Every analytics endpoint is a
      -- sum, an average or a ratio over this table, which is why they can all
      -- answer in milliseconds over a 90-day range.
      --
      -- 'all' is stored as its own row rather than derived by adding the three
      -- platforms: distinct counts (dau, droppers) do not add up, and a person
      -- who used the app on a phone and the web would be counted twice.
      CREATE TABLE IF NOT EXISTS admin_daily_metrics (
        ist_date date    NOT NULL,
        platform text    NOT NULL CHECK (platform IN ('all','ios','android','web')),
        metric   text    NOT NULL,
        value    numeric NOT NULL,
        PRIMARY KEY (ist_date, platform, metric)
      );
      -- The read pattern is "this metric, this platform, over a date range".
      CREATE INDEX IF NOT EXISTS idx_admin_daily_metric
        ON admin_daily_metrics(metric, platform, ist_date);

      -- ── Section 5: per-Drop-event counters ─────────────────────────────────
      -- Needed because per-event people and views require per-user history,
      -- which the admin role must not be able to read.
      CREATE TABLE IF NOT EXISTS admin_drop_event_stats (
        drop_event_id text NOT NULL,
        ist_date      date NOT NULL,
        platform      text NOT NULL,
        drops         integer NOT NULL DEFAULT 0,
        people        integer NOT NULL DEFAULT 0,
        views         integer NOT NULL DEFAULT 0,
        PRIMARY KEY (drop_event_id, ist_date, platform)
      );
      CREATE INDEX IF NOT EXISTS idx_admin_drop_event_date
        ON admin_drop_event_stats(ist_date, drops DESC);

      -- Distinct people for the WHOLE event, not per day.
      --
      -- Section 5 calls this out and it is the subtle part: daily distinct
      -- counts cannot be added up. Someone who dropped into an event on three
      -- days is three rows above and one person here, so a multi-day range has
      -- to read this table instead of summing the other one.
      CREATE TABLE IF NOT EXISTS admin_drop_event_totals (
        drop_event_id text PRIMARY KEY,
        people        integer NOT NULL DEFAULT 0,
        updated_at    bigint  NOT NULL
      );

      -- ── Section 7.5: the per-user summary segments read ────────────────────
      -- Kept up to date by the main backend from its own write paths, NOT from
      -- analytics_events, whose rows are kept only 13 months — a segment like
      -- "never dropped" must still be right for an account that signed up two
      -- years ago.
      CREATE TABLE IF NOT EXISTS user_activity_summary (
        user_id             text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        signed_up_at        bigint NOT NULL,
        last_session_at     bigint,
        last_platform       text,
        first_drop_at       bigint,
        last_drop_at        bigint,
        last_event_drop_at  bigint,
        drop_events_created integer NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_uas_last_session ON user_activity_summary(last_session_at);
      CREATE INDEX IF NOT EXISTS idx_uas_platform     ON user_activity_summary(last_platform);
      CREATE INDEX IF NOT EXISTS idx_uas_signed_up    ON user_activity_summary(signed_up_at);

      -- ── Section 7.1: templates in the database ─────────────────────────────
      CREATE TABLE IF NOT EXISTS notification_templates (
        key           text PRIMARY KEY,
        name          text NOT NULL,
        category      text NOT NULL,
        area          text NOT NULL CHECK (area IN ('social','drops','web_network','nudges','account')),
        enabled       integer NOT NULL DEFAULT 1,
        -- false for the types a person must never be able to switch off:
        -- derived from the engine, where "no preference toggle" already means
        -- "cannot be turned off" (rules.ts, section 2.8).
        can_disable   integer NOT NULL DEFAULT 1,
        a_title       text NOT NULL,
        a_body        text NOT NULL,
        b_title       text,
        b_body        text,
        grouped_title text,
        grouped_body  text,
        variables     text[] NOT NULL DEFAULT '{}',
        sample_values jsonb  NOT NULL DEFAULT '{}',
        version       integer NOT NULL DEFAULT 1,
        updated_by    text REFERENCES admin_users(id) ON DELETE SET NULL,
        updated_at    bigint NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notification_template_versions (
        key     text NOT NULL REFERENCES notification_templates(key) ON DELETE CASCADE,
        version integer NOT NULL,
        title   text NOT NULL,
        body    text NOT NULL,
        -- NULL for the seeded version, which the API reports as "Lokips".
        by      text REFERENCES admin_users(id) ON DELETE SET NULL,
        at      bigint NOT NULL,
        PRIMARY KEY (key, version)
      );

      -- ── Section 7.3: one row of rules the engine reads ─────────────────────
      -- Quiet hours are minutes-from-midnight IST rather than time: every
      -- other time in this schema is a number, and the engine compares against
      -- an IST hour it computes itself.
      CREATE TABLE IF NOT EXISTS notification_rules (
        id             integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
        daily_cap      integer NOT NULL DEFAULT 5  CHECK (daily_cap BETWEEN 1 AND 10),
        quiet_start    integer NOT NULL DEFAULT 0   CHECK (quiet_start BETWEEN 0 AND 1439),
        quiet_end      integer NOT NULL DEFAULT 480 CHECK (quiet_end BETWEEN 0 AND 1439),
        title_max      integer NOT NULL DEFAULT 40 CHECK (title_max BETWEEN 20 AND 65),
        body_max       integer NOT NULL DEFAULT 90 CHECK (body_max BETWEEN 40 AND 178),
        banned_words   text[]  NOT NULL DEFAULT '{}',
        no_emoji       integer NOT NULL DEFAULT 1,
        no_exclamation integer NOT NULL DEFAULT 1,
        updated_by     text REFERENCES admin_users(id) ON DELETE SET NULL,
        updated_at     bigint NOT NULL
      );

      -- ── Section 7.6: campaigns ─────────────────────────────────────────────
      CREATE TABLE IF NOT EXISTS campaigns (
        id           text PRIMARY KEY,
        name         text NOT NULL,
        status       text NOT NULL DEFAULT 'draft'
                       CHECK (status IN ('draft','scheduled','sending','sent','cancelled')),
        segment_id   text,
        title        text NOT NULL DEFAULT '',
        body         text NOT NULL DEFAULT '',
        deep_link    text,
        send_at      bigint,
        -- the estimate when scheduled, then the real recipient count
        audience     integer,
        created_by   text NOT NULL REFERENCES admin_users(id) ON DELETE RESTRICT,
        scheduled_by text REFERENCES admin_users(id) ON DELETE SET NULL,
        cancelled_by text REFERENCES admin_users(id) ON DELETE SET NULL,
        created_at   bigint NOT NULL,
        sent_at      bigint
      );
      CREATE INDEX IF NOT EXISTS idx_campaigns_created ON campaigns(created_at DESC);
      -- The sender job's query: everything due.
      CREATE INDEX IF NOT EXISTS idx_campaigns_due
        ON campaigns(status, send_at) WHERE status IN ('scheduled','sending');

      CREATE TABLE IF NOT EXISTS campaign_recipients (
        campaign_id     text NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
        user_id         text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        notification_id text,
        status          text NOT NULL CHECK (status IN ('queued','sent','suppressed')),
        -- the engine's reason when suppressed, kept so a campaign that reached
        -- nobody can say why rather than just showing 0
        reason          text,
        PRIMARY KEY (campaign_id, user_id)
      );
      CREATE INDEX IF NOT EXISTS idx_campaign_recipients_pending
        ON campaign_recipients(campaign_id) WHERE status = 'queued';

      -- ── Section 8.1: automations ───────────────────────────────────────────
      CREATE TABLE IF NOT EXISTS automations (
        id                text PRIMARY KEY,
        name              text NOT NULL,
        enabled           integer NOT NULL DEFAULT 0,
        -- '' while a new automation is unfinished; the API sends "", never null
        trigger_event     text NOT NULL DEFAULT '',
        conditions        jsonb NOT NULL DEFAULT '[]',
        -- stored as typed, so the editor shows "1 day" and not "1440 minutes"
        delay_value       integer NOT NULL DEFAULT 10,
        delay_unit        text NOT NULL DEFAULT 'minutes'
                            CHECK (delay_unit IN ('minutes','hours','days')),
        cancel_if_event   text,
        title             text NOT NULL DEFAULT '',
        body              text NOT NULL DEFAULT '',
        deep_link         text NOT NULL DEFAULT 'home',
        frequency         text NOT NULL DEFAULT 'once'
                            CHECK (frequency IN ('once','every_7_days','every_30_days')),
        goal_event        text,
        goal_within_hours integer,
        updated_by        text REFERENCES admin_users(id) ON DELETE SET NULL,
        updated_at        bigint NOT NULL,
        created_at        bigint NOT NULL
      );

      CREATE TABLE IF NOT EXISTS automation_runs (
        id               text PRIMARY KEY,
        automation_id    text NOT NULL REFERENCES automations(id) ON DELETE CASCADE,
        user_id          text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        trigger_event_id text NOT NULL,
        triggered_at     bigint NOT NULL,
        due_at           bigint NOT NULL,
        status           text NOT NULL
                           CHECK (status IN ('waiting','cancelled','held_back','sent','skipped')),
        hold_reason      text,
        notification_id  text,
        opened_at        bigint,
        goal_reached_at  bigint,
        -- One run per triggering event, so a replayed or retried event cannot
        -- schedule the same push twice.
        UNIQUE (automation_id, trigger_event_id)
      );
      CREATE INDEX IF NOT EXISTS idx_automation_runs_due
        ON automation_runs(status, due_at);
      CREATE INDEX IF NOT EXISTS idx_automation_runs_freq
        ON automation_runs(automation_id, user_id, triggered_at DESC);
    `);

    // Seeded from the engine's own RULES and the shipped template deck, so
    // there is no second copy of the categories to drift. Idempotent.
    const { seedNotificationConfig } = await import('../lib/notifications/seed.js');
    await seedNotificationConfig(db);
  },
};

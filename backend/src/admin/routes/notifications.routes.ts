/**
 * Notification configuration — section 7.
 *
 * These endpoints **configure** the Notifications v3 engine. They never send
 * anything: the engine stays the only thing that pushes, which is what keeps
 * the caps, quiet hours and preferences in one place rather than two.
 */
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../../db.js';
import { AdminError, requireAdmin, SESSION_RATE_LIMIT } from '../app.js';
import { body, iso, params, query } from '../validate.js';
import { logActivity } from '../activity.js';
import { firstCopyProblem, type CopyRules } from '../copyRules.js';
import { SEGMENTS, countSegment } from '../segments.js';
import { makeId } from '../../lib/paginate.js';
import { sendTestPush } from '../testPush.js';

const KeyParams = z.object({ key: z.string().min(1).max(64) }).strict();
const IdParams = z.object({ id: z.string().min(1).max(128) }).strict();

/** `HH:MM`, which is how the contract carries quiet hours. */
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

const minutesToTime = (m: number): string =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

function timeToMinutes(text: string): number | null {
  const m = TIME.exec(text.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export interface RulesRow {
  daily_cap: number;
  quiet_start: number;
  quiet_end: number;
  title_max: number;
  body_max: number;
  banned_words: string[] | null;
  no_emoji: number;
  no_exclamation: number;
}

/**
 * The live rules.
 *
 * Section 7.3 says the engine reads this row cached for 60 seconds. The cache
 * lives in the engine, not here: the portal must always read through, or an
 * admin who shortens the title limit would still be allowed to save a long
 * title for the next minute.
 */
export async function readRules(): Promise<RulesRow> {
  const row = await getDb()
    .prepare(
      `SELECT daily_cap, quiet_start, quiet_end, title_max, body_max,
              banned_words, no_emoji, no_exclamation
         FROM notification_rules WHERE id = 1`,
    )
    .get<RulesRow>();
  if (!row) {
    // The seed creates this row. Its absence means migration 063 has not run,
    // and guessing defaults here would let copy be saved against limits that
    // are not the ones the engine will apply.
    throw new AdminError(503, 'Notification rules are not set up yet.');
  }
  return row;
}

export function asCopyRules(r: RulesRow): CopyRules {
  return {
    titleMax: r.title_max,
    bodyMax: r.body_max,
    bannedWords: r.banned_words ?? [],
    noEmoji: r.no_emoji === 1,
    noExclamation: r.no_exclamation === 1,
  };
}

function serialiseRules(r: RulesRow) {
  return {
    dailyCap: r.daily_cap,
    quietStart: minutesToTime(r.quiet_start),
    quietEnd: minutesToTime(r.quiet_end),
    titleMax: r.title_max,
    bodyMax: r.body_max,
    bannedWords: r.banned_words ?? [],
    noEmoji: r.no_emoji === 1,
    noExclamation: r.no_exclamation === 1,
  };
}

const RulesBody = z
  .object({
    dailyCap: z.number(),
    quietStart: z.string(),
    quietEnd: z.string(),
    titleMax: z.number(),
    bodyMax: z.number(),
    bannedWords: z.array(z.string()),
    noEmoji: z.boolean(),
    noExclamation: z.boolean(),
  })
  .strict();

const TemplateBody = z
  .object({ title: z.string().max(400), body: z.string().max(1000) })
  .strict();

const ToggleBody = z.object({ enabled: z.boolean() }).strict();

const DEEP_LINKS = [
  'home', 'drops', 'drop_composer', 'web_network', 'profile', 'edit_profile', 'developer_help',
] as const;

const CampaignPatchBody = z
  .object({
    segmentId: z.string().max(40).optional(),
    title: z.string().max(400).optional(),
    body: z.string().max(1000).optional(),
    deepLink: z.enum(DEEP_LINKS).optional(),
    sendAt: z.string().max(40).nullable().optional(),
  })
  .strict();

/** Seven-day send and open counts per template, from the reporting view. */
async function sends7d(): Promise<Map<string, { sends: number; opens: number }>> {
  const rows = await getDb()
    .prepare(
      `SELECT type, COALESCE(SUM(sent), 0) AS sends, COALESCE(SUM(opened), 0) AS opens
         FROM rpt_notifications_daily
        WHERE ist_date > (now() AT TIME ZONE 'Asia/Kolkata')::date - 7
        GROUP BY type`,
    )
    .all<{ type: string; sends: string | number; opens: string | number }>();
  return new Map(rows.map((r) => [r.type, { sends: Number(r.sends), opens: Number(r.opens) }]));
}

export const adminNotificationRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', requireAdmin);

  // ─── Rules (7.3) ───────────────────────────────────────────────────────────

  app.get('/admin/notifications/rules', { config: SESSION_RATE_LIMIT }, async () =>
    serialiseRules(await readRules()),
  );

  /**
   * The rules form has no input limits, so everything is checked here and
   * answered as a 422 with a plain sentence (section 7.3) rather than letting
   * a database CHECK fail and surface as "Something went wrong."
   */
  app.put('/admin/notifications/rules', { config: SESSION_RATE_LIMIT }, async (req) => {
    const b = body(req, RulesBody);
    const actor = req.admin!.user;

    if (!Number.isInteger(b.dailyCap) || b.dailyCap < 1 || b.dailyCap > 10) {
      throw new AdminError(422, 'The daily limit must be between 1 and 10.');
    }
    const quietStart = timeToMinutes(b.quietStart);
    const quietEnd = timeToMinutes(b.quietEnd);
    if (quietStart === null || quietEnd === null) {
      throw new AdminError(422, 'Quiet hours must be times like 00:00.');
    }
    if (!Number.isInteger(b.titleMax) || b.titleMax < 20 || b.titleMax > 65) {
      throw new AdminError(422, 'Titles can be 20 to 65 characters.');
    }
    if (!Number.isInteger(b.bodyMax) || b.bodyMax < 40 || b.bodyMax > 178) {
      throw new AdminError(422, 'Bodies can be 40 to 178 characters.');
    }
    const words = b.bannedWords.map((w) => w.trim()).filter(Boolean);
    if (words.length > 200 || words.some((w) => w.length >= 40)) {
      throw new AdminError(
        422,
        'Keep the banned list to 200 words or phrases, each under 40 characters.',
      );
    }

    await getDb()
      .prepare(
        `UPDATE notification_rules
            SET daily_cap = ?, quiet_start = ?, quiet_end = ?, title_max = ?, body_max = ?,
                banned_words = ?, no_emoji = ?, no_exclamation = ?,
                updated_by = ?, updated_at = ?
          WHERE id = 1`,
      )
      .run(
        b.dailyCap, quietStart, quietEnd, b.titleMax, b.bodyMax,
        words as unknown as string[], b.noEmoji ? 1 : 0, b.noExclamation ? 1 : 0,
        actor.id, Date.now(),
      );

    await logActivity(actor, 'rules', 'updated rules', '', {
      dailyCap: b.dailyCap,
      quiet: `${b.quietStart}-${b.quietEnd}`,
    });
    return serialiseRules(await readRules());
  });

  // ─── Templates (7.1) ───────────────────────────────────────────────────────

  app.get('/admin/notifications/templates', { config: SESSION_RATE_LIMIT }, async () => {
    const [rows, stats] = await Promise.all([
      getDb()
        .prepare(
          `SELECT key, name, category, area, enabled
             FROM notification_templates ORDER BY area, key`,
        )
        .all<{ key: string; name: string; category: string; area: string; enabled: number }>(),
      sends7d(),
    ]);
    return {
      items: rows.map((r) => {
        const s = stats.get(r.key) ?? { sends: 0, opens: 0 };
        return {
          key: r.key,
          name: r.name,
          category: r.category,
          area: r.area,
          enabled: r.enabled === 1,
          sends7d: s.sends,
          openRate7d: s.sends === 0 ? 0 : s.opens / s.sends,
        };
      }),
    };
  });

  app.get('/admin/notifications/templates/:key', { config: SESSION_RATE_LIMIT }, async (req) => {
    const { key } = params(req, KeyParams);
    return detailOf(key);
  });

  /**
   * Save variant A. Section 7.1: the admin edits A; B and `grouped` keep their
   * seeded copy, so an A/B test is not silently ended by an edit.
   */
  app.put('/admin/notifications/templates/:key', { config: SESSION_RATE_LIMIT }, async (req) => {
    const { key } = params(req, KeyParams);
    const b = body(req, TemplateBody);
    const actor = req.admin!.user;
    const db = getDb();

    const row = await db
      .prepare('SELECT key, variables, version FROM notification_templates WHERE key = ?')
      .get<{ key: string; variables: string[] | null; version: number }>(key);
    if (!row) throw new AdminError(404, 'No such notification.');

    const problem = firstCopyProblem(
      b.title,
      b.body,
      asCopyRules(await readRules()),
      row.variables ?? [],
    );
    if (problem) throw new AdminError(422, problem);

    const next = row.version + 1;
    const now = Date.now();
    await db.transaction(async () => {
      await db
        .prepare(
          `UPDATE notification_templates
              SET a_title = ?, a_body = ?, version = ?, updated_by = ?, updated_at = ?
            WHERE key = ?`,
        )
        .run(b.title, b.body, next, actor.id, now, key);
      // A version row per save, so Restore has something to restore to. The
      // UI's Restore sends the old copy back through PUT, which creates a
      // further version rather than rewinding — history stays append-only.
      await db
        .prepare(
          `INSERT INTO notification_template_versions (key, version, title, body, by, at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(key, next, b.title, b.body, actor.id, now);
    })();

    await logActivity(actor, 'template', 'edited template', key);
    return detailOf(key);
  });

  app.post(
    '/admin/notifications/templates/:key/toggle',
    { config: SESSION_RATE_LIMIT },
    async (req) => {
      const { key } = params(req, KeyParams);
      const { enabled } = body(req, ToggleBody);
      const actor = req.admin!.user;
      const db = getDb();

      const row = await db
        .prepare('SELECT key, can_disable FROM notification_templates WHERE key = ?')
        .get<{ key: string; can_disable: number }>(key);
      if (!row) throw new AdminError(404, 'No such notification.');
      // Security and payment types. Section 7.1's exact wording.
      if (!enabled && row.can_disable === 0) {
        throw new AdminError(409, "This notification can't be switched off.");
      }

      await db
        .prepare(
          `UPDATE notification_templates SET enabled = ?, updated_by = ?, updated_at = ? WHERE key = ?`,
        )
        .run(enabled ? 1 : 0, actor.id, Date.now(), key);

      await logActivity(
        actor,
        'template',
        enabled ? 'turned on notification' : 'turned off notification',
        key,
      );

      const stats = await sends7d();
      const s = stats.get(key) ?? { sends: 0, opens: 0 };
      const updated = await db
        .prepare('SELECT key, name, category, area, enabled FROM notification_templates WHERE key = ?')
        .get<{ key: string; name: string; category: string; area: string; enabled: number }>(key);
      return {
        key: updated!.key,
        name: updated!.name,
        category: updated!.category,
        area: updated!.area,
        enabled: updated!.enabled === 1,
        sends7d: s.sends,
        openRate7d: s.sends === 0 ? 0 : s.opens / s.sends,
      };
    },
  );

  app.get(
    '/admin/notifications/templates/:key/versions',
    { config: SESSION_RATE_LIMIT },
    async (req) => {
      const { key } = params(req, KeyParams);
      const rows = await getDb()
        .prepare(
          `SELECT v.version, v.title, v.body, v.at, u.name AS by_name
             FROM notification_template_versions v
             LEFT JOIN admin_users u ON u.id = v.by
            WHERE v.key = ?
            ORDER BY v.version DESC`,
        )
        .all<{
          version: number;
          title: string;
          body: string;
          at: string | number;
          by_name: string | null;
        }>(key);
      return {
        items: rows.map((r) => ({
          version: r.version,
          at: iso(r.at),
          // Section 7.1: "Lokips" for the seeded version, which has no author.
          by: r.by_name ?? 'Lokips',
          title: r.title,
          body: r.body,
        })),
      };
    },
  );

  // ─── A/B tests (7.4) ───────────────────────────────────────────────────────

  /**
   * Only templates that have a variant B.
   *
   * `split` and `winner` follow Notifications v3 section 11: 50/50 until each
   * variant has 500 sends, then 80/20, and a winner only once the split has
   * moved. Declaring a winner earlier is how a 30-send lead becomes policy.
   */
  app.get('/admin/notifications/abtests', { config: SESSION_RATE_LIMIT }, async () => {
    const rows = await getDb()
      .prepare(
        `SELECT t.key, t.a_title, t.a_body, t.b_title, t.b_body, t.updated_at,
                COALESCE(SUM(d.sent)   FILTER (WHERE d.variant = 'A'), 0) AS a_sends,
                COALESCE(SUM(d.opened) FILTER (WHERE d.variant = 'A'), 0) AS a_opens,
                COALESCE(SUM(d.sent)   FILTER (WHERE d.variant = 'B'), 0) AS b_sends,
                COALESCE(SUM(d.opened) FILTER (WHERE d.variant = 'B'), 0) AS b_opens
           FROM notification_templates t
           LEFT JOIN rpt_notifications_daily d
             ON d.type = t.key
            -- Counted since the template's last edit: numbers from copy that
            -- no longer exists would compare two things that never ran
            -- against each other.
            AND d.ist_date >= (to_timestamp(t.updated_at / 1000.0) AT TIME ZONE 'Asia/Kolkata')::date
          WHERE t.b_title IS NOT NULL AND t.b_body IS NOT NULL
          GROUP BY t.key, t.a_title, t.a_body, t.b_title, t.b_body, t.updated_at
          ORDER BY t.key`,
      )
      .all<Record<string, string | number | null>>();

    return {
      items: rows.map((r) => {
        const a = { sends: Number(r.a_sends), opens: Number(r.a_opens) };
        const b = { sends: Number(r.b_sends), opens: Number(r.b_opens) };
        const split = a.sends >= 500 && b.sends >= 500 ? '80/20' : '50/50';
        const rate = (v: { sends: number; opens: number }) =>
          v.sends === 0 ? 0 : v.opens / v.sends;
        return {
          templateKey: String(r.key),
          a: { title: String(r.a_title), body: String(r.a_body), ...a },
          b: { title: String(r.b_title), body: String(r.b_body), ...b },
          split,
          winner: split === '80/20' ? (rate(a) >= rate(b) ? 'a' : 'b') : null,
        };
      }),
    };
  });

  // ─── Segments (7.5) ────────────────────────────────────────────────────────

  app.get('/admin/segments', { config: SESSION_RATE_LIMIT }, async () => ({
    items: SEGMENTS.map((s) => ({ id: s.id, name: s.name, description: s.description })),
  }));

  // ─── Campaigns (7.6) ───────────────────────────────────────────────────────

  app.get('/admin/notifications/campaigns', { config: SESSION_RATE_LIMIT }, async () => {
    const rows = await getDb()
      .prepare(
        `SELECT id, name, status, audience, send_at FROM campaigns ORDER BY created_at DESC`,
      )
      .all<{
        id: string;
        name: string;
        status: string;
        audience: number | null;
        send_at: string | number | null;
      }>();
    const items = [];
    for (const r of rows) {
      items.push({
        id: r.id,
        name: r.name,
        status: r.status,
        audience: r.audience,
        sendAt: iso(r.send_at),
        openRate: await openRateOf(r.id),
      });
    }
    return { items };
  });

  app.post('/admin/notifications/campaigns', { config: SESSION_RATE_LIMIT }, async (req) => {
    const { name } = body(req, z.object({ name: z.string().trim().min(1).max(80) }).strict());
    const actor = req.admin!.user;
    const id = makeId('cmp');
    const now = Date.now();
    await getDb()
      .prepare(
        `INSERT INTO campaigns (id, name, status, created_by, created_at)
         VALUES (?, ?, 'draft', ?, ?)`,
      )
      .run(id, name, actor.id, now);
    await logActivity(actor, 'campaign', 'created campaign', name);
    return campaignOf(id);
  });

  app.get('/admin/notifications/campaigns/:id', { config: SESSION_RATE_LIMIT }, async (req) => {
    const { id } = params(req, IdParams);
    return campaignOf(id);
  });

  app.patch('/admin/notifications/campaigns/:id', { config: SESSION_RATE_LIMIT }, async (req) => {
    const { id } = params(req, IdParams);
    const patch = body(req, CampaignPatchBody);
    const db = getDb();

    const row = await db
      .prepare('SELECT id, status, title, body FROM campaigns WHERE id = ?')
      .get<{ id: string; status: string; title: string; body: string }>(id);
    if (!row) throw new AdminError(404, 'No such campaign.');
    // Section 7.6: only a draft can be edited. Editing a scheduled campaign
    // would change what goes out without re-confirming it.
    if (row.status !== 'draft') throw new AdminError(409, 'Only drafts can be edited.');

    // Campaign copy allows NO variables (section 7.2) — there is no template
    // context to fill them from, so a stray {name} would ship literally.
    const title = patch.title ?? row.title;
    const text = patch.body ?? row.body;
    if (patch.title !== undefined || patch.body !== undefined) {
      const problem = firstCopyProblem(title, text, asCopyRules(await readRules()), []);
      if (problem) throw new AdminError(422, problem);
    }

    const sendAt =
      patch.sendAt === undefined
        ? undefined
        : patch.sendAt === null
          ? null
          : Date.parse(patch.sendAt);
    if (typeof sendAt === 'number' && !Number.isFinite(sendAt)) {
      throw new AdminError(422, 'That send time is not a valid date.');
    }

    await db
      .prepare(
        `UPDATE campaigns
            SET segment_id = COALESCE(?, segment_id),
                title = ?, body = ?,
                deep_link = COALESCE(?, deep_link),
                send_at = CASE WHEN ?::boolean THEN ? ELSE send_at END
          WHERE id = ?`,
      )
      .run(
        patch.segmentId ?? null,
        title,
        text,
        patch.deepLink ?? null,
        patch.sendAt !== undefined,
        sendAt ?? null,
        id,
      );

    return campaignOf(id);
  });

  app.post(
    '/admin/notifications/campaigns/:id/estimate',
    { config: SESSION_RATE_LIMIT },
    async (req) => {
      const { id } = params(req, IdParams);
      const row = await getDb()
        .prepare('SELECT segment_id FROM campaigns WHERE id = ?')
        .get<{ segment_id: string | null }>(id);
      if (!row) throw new AdminError(404, 'No such campaign.');
      if (!row.segment_id) throw new AdminError(422, 'Choose who this goes to first.');
      return { audience: await countSegment(row.segment_id) };
    },
  );

  app.post(
    '/admin/notifications/campaigns/:id/test',
    { config: SESSION_RATE_LIMIT },
    async (req) => {
      const { id } = params(req, IdParams);
      const row = await getDb()
        .prepare('SELECT id, title, body, deep_link FROM campaigns WHERE id = ?')
        .get<{ id: string; title: string; body: string; deep_link: string | null }>(id);
      if (!row) throw new AdminError(404, 'No such campaign.');
      if (!row.title.trim() || !row.body.trim()) {
        throw new AdminError(422, 'Write the message first.');
      }
      await sendTestPush(req.admin!.user, {
        title: row.title,
        body: row.body,
        deepLink: row.deep_link ?? 'home',
        kind: 'campaign',
        sourceId: id,
      });
      return { sent: true as const };
    },
  );

  app.post(
    '/admin/notifications/campaigns/:id/schedule',
    { config: SESSION_RATE_LIMIT },
    async (req) => {
      const { id } = params(req, IdParams);
      // Section 7.6: the literal string SEND, so a mis-click cannot ship.
      const { confirm } = body(req, z.object({ confirm: z.string() }).strict());
      if (confirm !== 'SEND') throw new AdminError(400, 'Type SEND to confirm.');
      const actor = req.admin!.user;
      const db = getDb();

      const row = await db
        .prepare('SELECT id, name, status, segment_id, title, body, deep_link, send_at FROM campaigns WHERE id = ?')
        .get<{
          id: string; name: string; status: string; segment_id: string | null;
          title: string; body: string; deep_link: string | null; send_at: string | number | null;
        }>(id);
      if (!row) throw new AdminError(404, 'No such campaign.');
      if (row.status !== 'draft') throw new AdminError(409, 'Only drafts can be scheduled.');
      if (!row.segment_id) throw new AdminError(422, 'Choose who this goes to first.');
      if (!row.deep_link) throw new AdminError(422, 'Choose where this opens first.');

      const problem = firstCopyProblem(row.title, row.body, asCopyRules(await readRules()), []);
      if (problem) throw new AdminError(422, problem);

      const rules = await readRules();
      const now = Date.now();
      let sendAt = row.send_at === null ? now : Number(row.send_at);
      sendAt = moveOutOfQuietHours(sendAt, rules.quiet_start, rules.quiet_end);

      await db
        .prepare(
          `UPDATE campaigns
              SET status = 'scheduled', send_at = ?, audience = ?, scheduled_by = ?
            WHERE id = ? AND status = 'draft'`,
        )
        .run(sendAt, await countSegment(row.segment_id, now), actor.id, id);

      await logActivity(actor, 'campaign', 'scheduled campaign', row.name);
      return campaignOf(id);
    },
  );

  app.post(
    '/admin/notifications/campaigns/:id/cancel',
    { config: SESSION_RATE_LIMIT },
    async (req) => {
      const { id } = params(req, IdParams);
      const actor = req.admin!.user;
      const db = getDb();
      const row = await db
        .prepare('SELECT id, name, status FROM campaigns WHERE id = ?')
        .get<{ id: string; name: string; status: string }>(id);
      if (!row) throw new AdminError(404, 'No such campaign.');
      // Section 7.6: cancellable while scheduled OR sending — cancelling
      // mid-send stops the batches that have not gone yet.
      if (row.status !== 'scheduled' && row.status !== 'sending') {
        throw new AdminError(409, 'This campaign can no longer be cancelled.');
      }
      await db
        .prepare(`UPDATE campaigns SET status = 'cancelled', cancelled_by = ? WHERE id = ?`)
        .run(actor.id, id);
      // Queued recipients that have not been handed to the engine are dropped.
      await db
        .prepare(
          `UPDATE campaign_recipients SET status = 'suppressed', reason = 'cancelled'
            WHERE campaign_id = ? AND status = 'queued'`,
        )
        .run(id);
      await logActivity(actor, 'campaign', 'cancelled campaign', row.name);
      return campaignOf(id);
    },
  );
};

/**
 * Move a send out of quiet hours, to `quiet_end` on the same quiet night.
 *
 * Quiet hours wrap midnight (00:00-08:00 by default), so "is it quiet now" is
 * not a simple `start <= t < end` — that comparison is false for the entire
 * default window unless it is handled as a wrap.
 */
export function moveOutOfQuietHours(atMs: number, startMin: number, endMin: number): number {
  const IST = 5.5 * 60 * 60 * 1000;
  const ist = new Date(atMs + IST);
  const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const wraps = startMin > endMin;
  const quiet = wraps ? minutes >= startMin || minutes < endMin : minutes >= startMin && minutes < endMin;
  if (!quiet) return atMs;
  // Advance to quiet_end on the day the quiet window ends.
  const sameDayEnd = atMs + (endMin - minutes) * 60_000;
  return sameDayEnd > atMs ? sameDayEnd : sameDayEnd + 24 * 60 * 60 * 1000;
}

async function detailOf(key: string) {
  const row = await getDb()
    .prepare(
      `SELECT key, name, category, enabled, a_title, a_body, variables, version, sample_values
         FROM notification_templates WHERE key = ?`,
    )
    .get<{
      key: string; name: string; category: string; enabled: number;
      a_title: string; a_body: string; variables: string[] | null;
      version: number; sample_values: Record<string, string> | string;
    }>(key);
  if (!row) throw new AdminError(404, 'No such notification.');
  return {
    key: row.key,
    name: row.name,
    category: row.category,
    enabled: row.enabled === 1,
    title: row.a_title,
    body: row.a_body,
    variables: row.variables ?? [],
    version: row.version,
    sampleValues:
      typeof row.sample_values === 'string'
        ? (JSON.parse(row.sample_values) as Record<string, string>)
        : row.sample_values,
  };
}

async function openRateOf(id: string): Promise<number | null> {
  const row = await getDb()
    .prepare(
      `SELECT COUNT(*) FILTER (WHERE status = 'sent') AS delivered,
              COUNT(*) FILTER (WHERE status = 'sent' AND notification_id IS NOT NULL
                               AND EXISTS (SELECT 1 FROM notifications n
                                            WHERE n.id = campaign_recipients.notification_id
                                              AND n.opened_at IS NOT NULL)) AS opened
         FROM campaign_recipients WHERE campaign_id = ?`,
    )
    .get<{ delivered: string | number; opened: string | number }>(id);
  const delivered = Number(row?.delivered ?? 0);
  // null, not 0: a campaign that has not sent has no open rate, and 0% would
  // read as "nobody opened it".
  return delivered === 0 ? null : Number(row?.opened ?? 0) / delivered;
}

async function campaignOf(id: string) {
  const db = getDb();
  const row = await db
    .prepare(
      `SELECT id, name, status, audience, send_at, segment_id, title, body, deep_link
         FROM campaigns WHERE id = ?`,
    )
    .get<{
      id: string; name: string; status: string; audience: number | null;
      send_at: string | number | null; segment_id: string | null;
      title: string; body: string; deep_link: string | null;
    }>(id);
  if (!row) throw new AdminError(404, 'No such campaign.');

  const counts = await db
    .prepare(
      `SELECT COUNT(*) FILTER (WHERE status = 'sent') AS delivered,
              COUNT(*) AS total
         FROM campaign_recipients WHERE campaign_id = ?`,
    )
    .get<{ delivered: string | number; total: string | number }>(id);

  const delivered = Number(counts?.total ?? 0) === 0 ? null : Number(counts?.delivered ?? 0);
  const openRate = await openRateOf(id);

  return {
    id: row.id,
    name: row.name,
    status: row.status,
    audience: row.audience,
    sendAt: iso(row.send_at),
    openRate,
    segmentId: row.segment_id,
    title: row.title,
    body: row.body,
    deepLink: row.deep_link,
    delivered,
    opened: delivered === null || openRate === null ? null : Math.round(delivered * openRate),
    // Needs the 24-hour opt-out window from notification_prefs history, which
    // is not recorded yet. null rather than 0, which would claim nobody left.
    optedOut: null,
  };
}

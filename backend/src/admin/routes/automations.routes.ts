/**
 * Automations — section 8.4.
 *
 * These endpoints only **configure** automations. The matcher and the worker
 * run in the main backend next to the event stream and the push sender
 * (section 8.3); this side writes rows, and the backend picks the changes up
 * within 60 seconds.
 */
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../../db.js';
import { makeId } from '../../lib/paginate.js';
import { AdminError, requireAdmin, SESSION_RATE_LIMIT } from '../app.js';
import { body, params, query } from '../validate.js';
import { logActivity } from '../activity.js';
import { sendTestPush } from '../testPush.js';
import { firstCopyProblem } from '../copyRules.js';
import { asCopyRules, readRules } from './notifications.routes.js';
import {
  ATTRIBUTES,
  MAX_DELAY_MS,
  MIN_DELAY_MS,
  TRIGGERS,
  attributeByKey,
  delayMs,
  opValidFor,
  triggerByKey,
} from '../automations.js';

const IdParams = z.object({ id: z.string().min(1).max(128) }).strict();

const DEEP_LINKS = [
  'home', 'drops', 'drop_composer', 'web_network', 'profile', 'edit_profile', 'developer_help',
] as const;

const ConditionBody = z.object({
  attribute: z.string().max(40),
  op: z.enum(['is', 'is_not', 'gte', 'lte']),
  value: z.union([z.string().max(60), z.number(), z.boolean()]),
});

const AutomationBody = z
  .object({
    id: z.string().max(128).optional(),
    name: z.string().trim().min(1).max(60),
    enabled: z.boolean(),
    // "" is a real value here, not a missing one: a new automation has no
    // trigger yet and the API sends "" rather than null (section 8.1).
    triggerEvent: z.string().max(40),
    conditions: z.array(ConditionBody).max(10),
    delay: z.object({
      value: z.number().int().min(1).max(10_000),
      unit: z.enum(['minutes', 'hours', 'days']),
    }),
    cancelIfEvent: z.string().max(40).nullable(),
    title: z.string().max(400),
    body: z.string().max(1000),
    deepLink: z.enum(DEEP_LINKS),
    frequency: z.enum(['once', 'every_7_days', 'every_30_days']),
    goal: z
      .object({ event: z.string().max(40), withinHours: z.number().int().min(1).max(720) })
      .nullable(),
  })
  .strict();

const StatsQuery = z.object({ from: z.string().max(40), to: z.string().max(40) }).strict();

interface AutomationRow {
  id: string;
  name: string;
  enabled: number;
  trigger_event: string;
  conditions: unknown;
  delay_value: number;
  delay_unit: 'minutes' | 'hours' | 'days';
  cancel_if_event: string | null;
  title: string;
  body: string;
  deep_link: string;
  frequency: string;
  goal_event: string | null;
  goal_within_hours: number | null;
}

function serialise(r: AutomationRow) {
  return {
    id: r.id,
    name: r.name,
    enabled: r.enabled === 1,
    triggerEvent: r.trigger_event,
    conditions: typeof r.conditions === 'string' ? JSON.parse(r.conditions) : (r.conditions ?? []),
    delay: { value: r.delay_value, unit: r.delay_unit },
    cancelIfEvent: r.cancel_if_event,
    title: r.title,
    body: r.body,
    deepLink: r.deep_link,
    frequency: r.frequency,
    goal:
      r.goal_event && r.goal_within_hours
        ? { event: r.goal_event, withinHours: r.goal_within_hours }
        : null,
  };
}

async function rowOf(id: string): Promise<AutomationRow> {
  const row = await getDb()
    .prepare(
      `SELECT id, name, enabled, trigger_event, conditions, delay_value, delay_unit,
              cancel_if_event, title, body, deep_link, frequency, goal_event, goal_within_hours
         FROM automations WHERE id = ?`,
    )
    .get<AutomationRow>(id);
  if (!row) throw new AdminError(404, 'No such automation.');
  return row;
}

/**
 * Section 8.4: turning one on needs a trigger, a title and a body.
 *
 * Applied by BOTH `PUT` (whose "Turn on" button sends `enabled: true`) and the
 * list's toggle, because an automation enabled without a trigger would simply
 * never fire and look broken rather than unfinished.
 */
function assertCanEnable(trigger: string, title: string, text: string): void {
  if (!trigger || !title.trim() || !text.trim()) {
    throw new AdminError(422, 'Finish the trigger and message first.');
  }
}

/** Seven-day numbers for the list (section 8.4). */
async function stats7d(): Promise<
  Map<string, { triggered: number; sent: number; opened: number; goal: number }>
> {
  const rows = await getDb()
    .prepare(
      `SELECT automation_id,
              COUNT(*) AS triggered,
              COUNT(*) FILTER (WHERE status = 'sent') AS sent,
              COUNT(*) FILTER (WHERE opened_at IS NOT NULL) AS opened,
              COUNT(*) FILTER (WHERE goal_reached_at IS NOT NULL) AS goal
         FROM automation_runs
        WHERE triggered_at >= ?
        GROUP BY automation_id`,
    )
    .all<{
      automation_id: string;
      triggered: string | number;
      sent: string | number;
      opened: string | number;
      goal: string | number;
    }>(Date.now() - 7 * 24 * 60 * 60 * 1000);
  return new Map(
    rows.map((r) => [
      r.automation_id,
      {
        triggered: Number(r.triggered),
        sent: Number(r.sent),
        opened: Number(r.opened),
        goal: Number(r.goal),
      },
    ]),
  );
}

export const adminAutomationRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', requireAdmin);

  app.get('/admin/automations/events', { config: SESSION_RATE_LIMIT }, async () => ({
    items: TRIGGERS.map((t) => ({ key: t.key, label: t.label, description: t.description })),
  }));

  app.get('/admin/automations/attributes', { config: SESSION_RATE_LIMIT }, async () => ({
    items: ATTRIBUTES.map((a) => ({
      key: a.key,
      label: a.label,
      type: a.type,
      ...(a.options ? { options: a.options } : {}),
    })),
  }));

  app.get('/admin/automations', { config: SESSION_RATE_LIMIT }, async () => {
    const [rows, counts] = await Promise.all([
      getDb()
        .prepare(
          `SELECT id, name, enabled, trigger_event FROM automations ORDER BY created_at DESC`,
        )
        .all<{ id: string; name: string; enabled: number; trigger_event: string }>(),
      stats7d(),
    ]);
    return {
      items: rows.map((r) => {
        const c = counts.get(r.id) ?? { triggered: 0, sent: 0, opened: 0, goal: 0 };
        const t = triggerByKey(r.trigger_event);
        return {
          id: r.id,
          name: r.name,
          // Section 8.4's exact wording, including the no-trigger case.
          triggerLabel: t ? `When: ${t.label}` : 'When: not set',
          enabled: r.enabled === 1,
          triggered7d: c.triggered,
          sent7d: c.sent,
          openRate7d: c.sent === 0 ? 0 : c.opened / c.sent,
          goalRate7d: c.sent === 0 ? 0 : c.goal / c.sent,
        };
      }),
    };
  });

  app.post('/admin/automations', { config: SESSION_RATE_LIMIT }, async (req) => {
    const { name } = body(req, z.object({ name: z.string().trim().min(1).max(60) }).strict());
    const actor = req.admin!.user;
    const id = makeId('aut');
    const now = Date.now();
    // Section 8.4: created switched off, with no trigger, cancel or goal.
    await getDb()
      .prepare(
        `INSERT INTO automations (id, name, enabled, trigger_event, updated_at, created_at)
         VALUES (?, ?, 0, '', ?, ?)`,
      )
      .run(id, name, now, now);
    await logActivity(actor, 'automation', 'created automation', name);
    return serialise(await rowOf(id));
  });

  app.get('/admin/automations/:id', { config: SESSION_RATE_LIMIT }, async (req) => {
    const { id } = params(req, IdParams);
    return serialise(await rowOf(id));
  });

  app.put('/admin/automations/:id', { config: SESSION_RATE_LIMIT }, async (req) => {
    const { id } = params(req, IdParams);
    const b = body(req, AutomationBody);
    const actor = req.admin!.user;
    const before = await rowOf(id);

    // Trigger, cancel and goal keys must exist. An empty trigger is allowed
    // (an unfinished draft); a wrong one is not.
    if (b.triggerEvent && !triggerByKey(b.triggerEvent)) {
      throw new AdminError(422, 'That trigger does not exist.');
    }
    if (b.cancelIfEvent && !triggerByKey(b.cancelIfEvent)) {
      throw new AdminError(422, 'That cancel event does not exist.');
    }
    if (b.goal && !triggerByKey(b.goal.event)) {
      throw new AdminError(422, 'That goal event does not exist.');
    }

    for (const c of b.conditions) {
      const def = attributeByKey(c.attribute);
      if (!def) throw new AdminError(422, `There is no condition called "${c.attribute}".`);
      if (!opValidFor(def.type, c.op)) {
        throw new AdminError(422, `"${def.label}" cannot be compared that way.`);
      }
    }

    const wait = delayMs(b.delay.value, b.delay.unit);
    if (wait < MIN_DELAY_MS) throw new AdminError(422, 'Wait must be at least 5 minutes.');
    if (wait > MAX_DELAY_MS) throw new AdminError(422, 'Wait must be at most 7 days.');

    // Automation copy allows no variables, same as campaigns (section 7.2).
    if (b.title.trim() || b.body.trim()) {
      const problem = firstCopyProblem(b.title, b.body, asCopyRules(await readRules()), []);
      if (problem) throw new AdminError(422, problem);
    }

    if (b.enabled) assertCanEnable(b.triggerEvent, b.title, b.body);

    await getDb()
      .prepare(
        `UPDATE automations
            SET name = ?, enabled = ?, trigger_event = ?, conditions = ?::jsonb,
                delay_value = ?, delay_unit = ?, cancel_if_event = ?,
                title = ?, body = ?, deep_link = ?, frequency = ?,
                goal_event = ?, goal_within_hours = ?,
                updated_by = ?, updated_at = ?
          WHERE id = ?`,
      )
      .run(
        b.name, b.enabled ? 1 : 0, b.triggerEvent, JSON.stringify(b.conditions),
        b.delay.value, b.delay.unit, b.cancelIfEvent,
        b.title, b.body, b.deepLink, b.frequency,
        b.goal?.event ?? null, b.goal?.withinHours ?? null,
        actor.id, Date.now(), id,
      );

    // Section 8.4: the action logged depends on whether `enabled` changed.
    const wasEnabled = before.enabled === 1;
    const action =
      wasEnabled !== b.enabled
        ? b.enabled
          ? 'turned on automation'
          : 'turned off automation'
        : 'edited automation';
    await logActivity(actor, 'automation', action, b.name);

    return serialise(await rowOf(id));
  });

  app.post('/admin/automations/:id/toggle', { config: SESSION_RATE_LIMIT }, async (req) => {
    const { id } = params(req, IdParams);
    const { enabled } = body(req, z.object({ enabled: z.boolean() }).strict());
    const actor = req.admin!.user;
    const row = await rowOf(id);

    if (enabled) assertCanEnable(row.trigger_event, row.title, row.body);

    await getDb()
      .prepare('UPDATE automations SET enabled = ?, updated_by = ?, updated_at = ? WHERE id = ?')
      .run(enabled ? 1 : 0, actor.id, Date.now(), id);
    await logActivity(
      actor,
      'automation',
      enabled ? 'turned on automation' : 'turned off automation',
      row.name,
    );

    const counts = await stats7d();
    const c = counts.get(id) ?? { triggered: 0, sent: 0, opened: 0, goal: 0 };
    const t = triggerByKey(row.trigger_event);
    return {
      id: row.id,
      name: row.name,
      triggerLabel: t ? `When: ${t.label}` : 'When: not set',
      enabled,
      triggered7d: c.triggered,
      sent7d: c.sent,
      openRate7d: c.sent === 0 ? 0 : c.opened / c.sent,
      goalRate7d: c.sent === 0 ? 0 : c.goal / c.sent,
    };
  });

  app.post('/admin/automations/:id/test', { config: SESSION_RATE_LIMIT }, async (req) => {
    const { id } = params(req, IdParams);
    const row = await rowOf(id);
    if (!row.title.trim() || !row.body.trim()) {
      throw new AdminError(422, 'Write the message first.');
    }
    await sendTestPush(req.admin!.user, {
      title: row.title,
      body: row.body,
      deepLink: row.deep_link,
      kind: 'automation',
      sourceId: id,
    });
    return { sent: true as const };
  });

  app.get('/admin/automations/:id/stats', { config: SESSION_RATE_LIMIT }, async (req) => {
    const { id } = params(req, IdParams);
    const q = query(req, StatsQuery);
    const from = Date.parse(q.from);
    const to = Date.parse(q.to);
    if (!Number.isFinite(from) || !Number.isFinite(to)) {
      throw new AdminError(400, 'Give a valid date range.');
    }
    await rowOf(id); // 404 for an unknown automation rather than empty stats.

    const totals = await getDb()
      .prepare(
        `SELECT COUNT(*) AS triggered,
                -- Section 8.4: cancelled counts BOTH cancelled and skipped —
                -- from the reader's point of view each is "we decided not to".
                COUNT(*) FILTER (WHERE status IN ('cancelled','skipped')) AS cancelled,
                COUNT(*) FILTER (WHERE status = 'held_back') AS held_back,
                COUNT(*) FILTER (WHERE status = 'sent') AS sent,
                COUNT(*) FILTER (WHERE opened_at IS NOT NULL) AS opened,
                COUNT(*) FILTER (WHERE goal_reached_at IS NOT NULL) AS goal_reached
           FROM automation_runs
          WHERE automation_id = ? AND triggered_at >= ? AND triggered_at <= ?`,
      )
      .get<Record<string, string | number>>(id, from, to);

    const daily = await getDb()
      .prepare(
        `SELECT to_char((to_timestamp(triggered_at / 1000.0) AT TIME ZONE 'Asia/Kolkata')::date,
                        'YYYY-MM-DD') AS t,
                COUNT(*) FILTER (WHERE status = 'sent') AS sent,
                COUNT(*) FILTER (WHERE opened_at IS NOT NULL) AS opened
           FROM automation_runs
          WHERE automation_id = ? AND triggered_at >= ? AND triggered_at <= ?
          GROUP BY 1 ORDER BY 1`,
      )
      .all<{ t: string; sent: string | number; opened: string | number }>(id, from, to);

    return {
      triggered: Number(totals?.triggered ?? 0),
      cancelled: Number(totals?.cancelled ?? 0),
      heldBack: Number(totals?.held_back ?? 0),
      sent: Number(totals?.sent ?? 0),
      opened: Number(totals?.opened ?? 0),
      goalReached: Number(totals?.goal_reached ?? 0),
      daily: daily.map((d) => ({ t: d.t, sent: Number(d.sent), opened: Number(d.opened) })),
    };
  });
};

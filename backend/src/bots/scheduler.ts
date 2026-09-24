/**
 * In-process schedulers — this codebase's equivalent of the spec's three
 * EventBridge rules (§3). The backend runs as long-lived containers on EC2
 * with its other jobs on setInterval (server.ts), so the bot jobs follow that
 * convention instead of adding Lambda + EventBridge:
 *
 *   ingester  every 5 min; each source is fetched every 15 (5 for cricket
 *             feeds on an India match day)
 *   planner   every 5 min; plans tonight once, at or after 17:45 IST
 *   runner    every 1 min; executes due rows
 *
 * Asia/Kolkata timing is computed in code (IST has no DST). Overlap across
 * instances is prevented by advisory locks inside each job, not by timers.
 * Every tick checks bot_settings.enabled first; while the bots are off (the
 * default) each tick is a single indexed read.
 *
 * BOTS_SCHEDULER=off disables all three in a process (e.g. a one-off
 * container), independent of the database kill switch.
 */
import type { FastifyInstance } from 'fastify';
import { ingestSources } from './ingester.js';
import { OpenAiBotLlm, type BotLlm } from './llm.js';
import { planNight } from './planner.js';
import { injectPublisher } from './publisher.js';
import { runTick } from './runner.js';
import { indiaMatchDay } from './sources.js';
import { loadSettings } from './store.js';
import { MINUTE } from './time.js';

export function startBotSchedulers(app: FastifyInstance): void {
  if (process.env.BOTS_SCHEDULER === 'off') {
    app.log.info('bot schedulers disabled (BOTS_SCHEDULER=off)');
    return;
  }
  const log = app.log.child({ component: 'bots' });
  const publisher = injectPublisher(app);
  let llm: BotLlm | null = null;
  let warnedNoKey = false;
  const getLlm = (): BotLlm | null => {
    if (llm) return llm;
    if (!process.env.OPENAI_API_KEY) {
      if (!warnedNoKey) log.warn('bots enabled but OPENAI_API_KEY is not set — runner idle');
      warnedNoKey = true;
      return null;
    }
    llm = new OpenAiBotLlm();
    return llm;
  };

  let ingesting = false;
  let planning = false;
  let running = false;

  const ingest = async () => {
    if (ingesting) return;
    ingesting = true;
    try {
      const settings = await loadSettings();
      if (!settings.enabled) return;
      const now = Date.now();
      const india = await indiaMatchDay({ now, settings, llm: getLlm() });
      const r = await ingestSources({ now, indiaMatchDay: india });
      if (r.fetched || r.errors.length) log.info({ ...r, errors: r.errors.slice(0, 5) }, 'bot sources ingested');
    } catch (err) {
      log.error({ err }, 'bot ingester failed');
    } finally {
      ingesting = false;
    }
  };

  const plan = async () => {
    if (planning) return;
    planning = true;
    try {
      const settings = await loadSettings();
      if (!settings.enabled) return;
      const r = await planNight();
      if (r.planned.length) log.info({ runDate: r.runDate, planned: r.planned }, 'bot night planned');
    } catch (err) {
      log.error({ err }, 'bot planner failed');
    } finally {
      planning = false;
    }
  };

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const settings = await loadSettings();
      if (!settings.enabled) return;
      const model = getLlm();
      if (!model) return;
      const r = await runTick({ llm: model, publisher, log });
      if (r.executed.length || r.overdueSkipped || r.staleFailed || r.stopped === 'hourly_cap') {
        log.info(
          {
            executed: r.executed.map((e) => `${e.persona}:${e.action}:${e.status}${e.rejectReason ? `(${e.rejectReason})` : ''}`),
            overdueSkipped: r.overdueSkipped,
            staleFailed: r.staleFailed,
            stopped: r.stopped,
          },
          'bot runner tick',
        );
      }
    } catch (err) {
      log.error({ err }, 'bot runner failed');
    } finally {
      running = false;
    }
  };

  setInterval(() => void ingest(), 5 * MINUTE).unref();
  setInterval(() => void plan(), 5 * MINUTE).unref();
  setInterval(() => void tick(), MINUTE).unref();
  void ingest();
  void plan();
}

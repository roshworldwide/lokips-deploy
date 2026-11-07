/**
 * Bot admin CLI. Compiled into dist/, so it runs inside the production
 * container, which ships neither tsx nor docs/:
 *
 *   docker compose -f deploy/docker-compose.prod.yml exec -T backend \
 *     node dist/bots/cli.js seed < backend/docs/bots/personas.json
 *
 * Locally: npx tsx --env-file=.env src/bots/cli.ts <command>
 *
 *   seed [--file <path>] [--update] [--deactivate-missing]
 *                                       load personas.json (stdin when no --file).
 *                                       --deactivate-missing switches off any persona the
 *                                       file no longer lists. It never deletes anything.
 *   add-source --persona "<name>" --url <url> --label <label> [--kind rss|api] [--leaning <l>]
 *   ingest [--force]                    fetch due sources now
 *   plan [--date YYYY-MM-DD] [--force]  plan a day (default: today, even before 00:05)
 *   tick                                one runner cycle (respects bot_settings)
 *   status                              settings, personas, sources, tonight's schedule, last 24h of the log
 *   sample [--personas "a,b"] [--out <file>]
 *                                       Phase 0 review: one post, one reply and one like per
 *                                       persona through the real runner path, FORCED dry-run
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { closeDb, getDb, initDb } from '../db.js';
import { makeId } from '../lib/paginate.js';
import { ingestSources } from './ingester.js';
import { OpenAiBotLlm } from './llm.js';
import { planNight } from './planner.js';
import { injectPublisher } from './publisher.js';
import { executeAction, runTick, type ActionResult } from './runner.js';
import { seedPersonas } from './seed.js';
import { indiaMatchDay } from './sources.js';
import { loadPersonas, loadSettings } from './store.js';
import { formatIst, istDate } from './time.js';

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}
const has = (args: string[], name: string) => args.includes(`--${name}`);

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

async function withApp<T>(fn: (app: import('fastify').FastifyInstance) => Promise<T>): Promise<T> {
  const { buildServer } = await import('../server.js');
  const app = await buildServer();
  try {
    return await fn(app);
  } finally {
    await app.close();
  }
}

function describe(r: ActionResult): string {
  const bits = [`status=${r.status}`];
  if (r.rejectReason) bits.push(`reason=${r.rejectReason}`);
  if (r.inputTokens != null) bits.push(`tokens=${r.inputTokens}+${r.outputTokens}`);
  return bits.join('  ');
}

export async function runCli(argv: string[]): Promise<number> {
  const [cmd, ...args] = argv;
  await initDb();
  const db = getDb();
  try {
    switch (cmd) {
      case 'seed': {
        const file = flag(args, 'file');
        const text = file ? readFileSync(file, 'utf8') : await readStdin();
        const report = await seedPersonas(JSON.parse(text), {
          update: has(args, 'update'),
          deactivateMissing: has(args, 'deactivate-missing'),
        });
        console.log(JSON.stringify(report, null, 2));
        return report.conflicts.length ? 2 : 0;
      }
      case 'add-source': {
        const name = flag(args, 'persona');
        const url = flag(args, 'url');
        const label = flag(args, 'label');
        const kind = flag(args, 'kind') ?? 'rss';
        if (!name || !url || !label) throw new Error('add-source needs --persona, --url and --label');
        if (!/^https?:\/\//i.test(url)) throw new Error('--url must be http(s)');
        const p = await db.prepare('SELECT id FROM bot_personas WHERE persona_name = ?').get<{ id: string }>(name);
        if (!p) throw new Error(`no persona named "${name}"`);
        await db
          .prepare(
            `INSERT INTO bot_sources (id, persona_id, kind, url, label, leaning, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (persona_id, url) DO UPDATE SET label = EXCLUDED.label, leaning = EXCLUDED.leaning, is_active = 1`,
          )
          .run(makeId('bso'), p.id, kind, url, label, flag(args, 'leaning') ?? null, Date.now());
        console.log(`source added to ${name}: ${label} <${url}>`);
        return 0;
      }
      case 'ingest': {
        const settings = await loadSettings();
        const llm = process.env.OPENAI_API_KEY ? new OpenAiBotLlm() : null;
        const india = await indiaMatchDay({ now: Date.now(), settings, llm });
        console.log(JSON.stringify(await ingestSources({ force: has(args, 'force'), indiaMatchDay: india }), null, 2));
        return 0;
      }
      case 'plan': {
        const date = flag(args, 'date');
        console.log(JSON.stringify(await planNight({ runDate: date, force: true }), null, 2));
        return 0;
      }
      case 'tick':
        return await withApp(async (app) => {
          const r = await runTick({ llm: new OpenAiBotLlm(), publisher: injectPublisher(app) });
          console.log(JSON.stringify(r, null, 2));
          return 0;
        });
      case 'status': {
        const settings = await loadSettings();
        const personas = await loadPersonas();
        const today = istDate(Date.now());
        const sources = await db
          .prepare('SELECT persona_id, COUNT(*) AS n, SUM(CASE WHEN last_error IS NULL THEN 0 ELSE 1 END) AS failing FROM bot_sources WHERE is_active = 1 GROUP BY persona_id')
          .all<{ persona_id: string; n: number; failing: number }>();
        const sched = await db
          .prepare(`SELECT persona_id, COUNT(*) AS n, SUM(CASE WHEN executed_at IS NULL THEN 1 ELSE 0 END) AS pending FROM bot_schedule WHERE run_date = ? GROUP BY persona_id`)
          .all<{ persona_id: string; n: number; pending: number }>(today);
        const log = await db
          .prepare(`SELECT status, COUNT(*) AS n FROM bot_activity_log WHERE created_at > ? GROUP BY status ORDER BY status`)
          .all<{ status: string; n: number }>(Date.now() - 24 * 3600_000);
        console.log(`Now: ${formatIst(Date.now())} IST   run_date ${today}`);
        console.log('Settings:', JSON.stringify(settings));
        for (const p of personas) {
          const s = sources.find((x) => x.persona_id === p.id);
          const sc = sched.find((x) => x.persona_id === p.id);
          console.log(
            `  ${p.isActive ? '●' : '○'} ${p.personaName.padEnd(14)} @${p.username.padEnd(16)} ${p.postsPerDay}/${p.repliesPerDay}/${p.likesPerDay}  ` +
              `numbers=${p.numbersMode.padEnd(11)} sources=${s?.n ?? 0}${s?.failing ? ` (${s.failing} failing)` : ''}  tonight=${sc?.n ?? 0} (${sc?.pending ?? 0} pending)`,
          );
        }
        console.log('Last 24h:', log.map((l) => `${l.status}=${l.n}`).join('  ') || '(no activity)');
        return 0;
      }
      case 'sample':
        return await withApp(async (app) => {
          const want = flag(args, 'personas')?.split(',').map((s) => s.trim().toLowerCase());
          const settings = await loadSettings();
          const deps = { llm: new OpenAiBotLlm(), publisher: injectPublisher(app), forceDryRun: true };
          const personas = (await loadPersonas()).filter((p) => !want || want.includes(p.personaName.toLowerCase()));
          const out: string[] = [`# Bot dry-run sample — ${formatIst(Date.now())} IST`, ''];
          for (const p of personas) {
            out.push(`## ${p.personaName} — ${p.displayName} (@${p.username})`, '');
            for (const action of ['post', 'reply', 'like'] as const) {
              const r = await executeAction(p, action, { ...settings, enabled: true }, deps, null);
              out.push(`**${action}** — ${describe(r)}`);
              if (r.targetPostId) {
                const t = await db.prepare('SELECT content FROM posts WHERE id = ?').get<{ content: string }>(r.targetPostId);
                if (t) out.push(`> replying to: ${t.content.replace(/\n/g, ' ').slice(0, 280)}`);
              }
              if (r.outputText) out.push('', '```', r.outputText, '```');
              out.push('');
              console.error(`${p.personaName} ${action}: ${describe(r)}`);
            }
          }
          const text = out.join('\n');
          const file = flag(args, 'out');
          if (file) (await import('node:fs')).writeFileSync(file, text);
          else console.log(text);
          return 0;
        });
      default:
        console.error('usage: cli.js <seed|add-source|ingest|plan|tick|status|sample> [options] — see src/bots/cli.ts');
        return 1;
    }
  } finally {
    await closeDb();
  }
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  runCli(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    });
}

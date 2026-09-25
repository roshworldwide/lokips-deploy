import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { BotLlm, JsonRequest, JsonResponse, ModerationResult } from '../src/bots/llm.js';
import { seededRng } from '../src/bots/rng.js';
import { getDb } from '../src/db.js';
import { makeId } from '../src/lib/paginate.js';

export const PERSONAS_JSON = JSON.parse(readFileSync(fileURLToPath(new URL('../docs/bots/personas.json', import.meta.url)), 'utf8'));

const WORDS = (
  'monsoon stadium pitch bowler batting captain market policy budget startup founder product launch river city metro ' +
  'railway farmer harvest science rocket orbit climate forest classroom teacher student clinic doctor nurse theatre film ' +
  'series music festival kitchen recipe chai biryani traffic bridge harbour airport village temple museum library garden ' +
  'sunrise evening weekend journey ticket ferry mountain valley desert coast island voter parliament court verdict appeal ' +
  'deadline invoice payroll margin funding design prototype sensor battery charger engine signal tower network cloud server ' +
  'keyboard notebook canvas sketch poem novel chapter headline column editor reporter camera studio podcast'
).split(' ');

/** The posts inside a labelling request (JSON after "Posts (JSON):"). */
export function labelPosts(req: JsonRequest): { ref: string; text: string }[] {
  return JSON.parse(req.user.slice(req.user.indexOf('Posts (JSON):') + 'Posts (JSON):'.length));
}

/** Deterministic stand-in for OpenAI. Nothing in the test suite calls the real API. */
export class FakeLlm implements BotLlm {
  calls: JsonRequest[] = [];
  moderated: string[] = [];
  /** Per-schema overrides. */
  script: Record<string, (req: JsonRequest) => unknown | Promise<unknown>> = {};
  /** Moderation flags any text containing one of these. */
  flagWords: string[] = [];
  private rng = seededRng(20260925);

  sentence(n = 14): string {
    const w = Array.from({ length: n }, () => WORDS[Math.floor(this.rng.next() * WORDS.length)]);
    w[0] = w[0][0].toUpperCase() + w[0].slice(1);
    return `${w.join(' ')}.`;
  }

  async json<T>(req: JsonRequest): Promise<JsonResponse<T>> {
    this.calls.push(req);
    const custom = this.script[req.schemaName];
    const data = custom ? await custom(req) : this.defaults(req);
    return { data: data as T, usage: { model: req.model, inputTokens: 120, outputTokens: 30 } };
  }

  async moderate(inputs: string[]): Promise<ModerationResult[]> {
    this.moderated.push(...inputs);
    return inputs.map((t) => ({ flagged: this.flagWords.some((f) => t.includes(f)), categories: this.flagWords.some((f) => t.includes(f)) ? ['violence'] : [] }));
  }

  private defaults(req: JsonRequest): unknown {
    switch (req.schemaName) {
      case 'bot_post': {
        const id = req.user.match(/\[id: ([^\]]+)\]/)?.[1] ?? null;
        return { action: 'post', text: this.sentence(), source_item_id: id };
      }
      case 'bot_reply':
        return { action: 'reply', text: this.sentence(12), reason: '' };
      case 'post_labels': {
        const taxonomy = (req.user.match(/^Topic labels: (.*)$/m)?.[1] ?? '').split(', ').filter(Boolean);
        const posts = labelPosts(req);
        return {
          labels: posts.map((p) => ({
            ref: p.ref,
            topics: taxonomy,
            is_political: /POLITICS/.test(p.text),
            distress: /DISTRESS/.test(p.text),
            identity_question: /IDENTITYQ/.test(p.text),
            communal: /COMMUNAL/.test(p.text),
          })),
        };
      }
      case 'pick_source':
        return { source_item_id: req.user.match(/- id (\S+):/)?.[1] ?? null, reason: 'freshest' };
      case 'compliance':
        return {
          unsupported_claims: [],
          identifies_protected_person: false,
          presumes_guilt: false,
          religion_or_caste: false,
          election_prediction: false,
          takes_political_side: false,
          investment_advice: false,
          claims_human: false,
        };
      case 'skip_topic':
        return { is_main_subject: false, quote: null };
      case 'people_names':
        return { people: [] };
      case 'india_match_day':
        return { india_playing_today: false, detail: 'fake' };
      default:
        throw new Error(`FakeLlm: unexpected schema ${req.schemaName}`);
    }
  }
}

/** A real (non-bot) user row, inserted directly (fast; no bcrypt). */
export async function insertRealUser(username: string, now = Date.now()): Promise<string> {
  const id = makeId('usr');
  await getDb()
    .prepare(
      `INSERT INTO users (id, name, username, email, password_hash, is_onboarded, joined_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'x', 1, ?, ?, ?)`,
    )
    .run(id, username, username, `${username}@example.com`, new Date(now).toISOString(), now, now);
  return id;
}

export async function insertPost(userId: string, content: string, createdAt: number): Promise<string> {
  const id = makeId('pst');
  await getDb().prepare('INSERT INTO posts (id, user_id, content, created_at) VALUES (?, ?, ?, ?)').run(id, userId, content, createdAt);
  return id;
}

export async function setSettings(fields: Record<string, number | string>): Promise<void> {
  const keys = Object.keys(fields);
  await getDb()
    .prepare(`UPDATE bot_settings SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = 1`)
    .run(...Object.values(fields));
}

export async function personaId(name: string): Promise<{ id: string; userId: string }> {
  const r = await getDb().prepare('SELECT id, user_id FROM bot_personas WHERE persona_name = ?').get<{ id: string; user_id: string }>(name);
  if (!r) throw new Error(`no persona ${name}`);
  return { id: r.id, userId: r.user_id };
}

export async function scheduleRow(persona: string, action: 'post' | 'reply' | 'like', dueAt: number): Promise<string> {
  const { id } = await personaId(persona);
  const sid = makeId('bsc');
  await getDb()
    .prepare('INSERT INTO bot_schedule (id, persona_id, run_date, action, due_at) VALUES (?, ?, ?, ?, ?)')
    .run(sid, id, '2026-09-25', action, dueAt);
  return sid;
}

export async function logFor(scheduleId: string) {
  return getDb().prepare('SELECT * FROM bot_activity_log WHERE schedule_id = ?').get<Record<string, unknown>>(scheduleId);
}

/**
 * Publishing rule (spec §3): bots create posts, replies and likes through the
 * SAME path real users do. Post/reply/like logic lives inline in the route
 * handlers here (no separate service layer), so the publisher drives those
 * routes in-process with `app.inject` and a server-side session for the bot —
 * notifications, counters, hashtags, reply permissions and every validation
 * run exactly as they do for a human. Nothing inserts into posts directly.
 *
 * The publisher refuses to act as any account whose `users.is_bot` is not 1.
 */
import type { FastifyInstance } from 'fastify';
import { getDb } from '../db.js';
import { createSession } from '../lib/sessions.js';

export interface Publisher {
  post(userId: string, content: string): Promise<{ postId: string }>;
  reply(userId: string, postId: string, content: string): Promise<{ replyId: string }>;
  like(userId: string, postId: string): Promise<void>;
}

export class NotABotAccountError extends Error {
  constructor(userId: string) {
    super(`refusing to act as ${userId}: users.is_bot is not set`);
  }
}

export class PublishError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
  ) {
    super(`publish failed: HTTP ${status} ${body.slice(0, 200)}`);
  }
}

/** The account must exist, be a bot, and be active. Checked on EVERY action. */
export async function assertBotAccount(userId: string): Promise<{ username: string }> {
  const row = await getDb()
    .prepare('SELECT username, is_bot, status, deleted_at FROM users WHERE id = ?')
    .get<{ username: string; is_bot: number; status: string; deleted_at: number | null }>(userId);
  if (!row || row.is_bot !== 1) throw new NotABotAccountError(userId);
  if (row.status !== 'active' || row.deleted_at) throw new Error(`bot account ${userId} is not active`);
  return { username: row.username };
}

const BOT_USER_AGENT = 'lokips-bot-runner';

export function injectPublisher(app: FastifyInstance): Publisher {
  const tokens = new Map<string, string>();

  async function token(userId: string, fresh = false): Promise<string> {
    const { username } = await assertBotAccount(userId);
    const cached = tokens.get(userId);
    if (cached && !fresh) return cached;
    const sid = await createSession(userId, BOT_USER_AGENT);
    const t = app.jwt.sign({ sub: userId, username, sid });
    tokens.set(userId, t);
    return t;
  }

  async function call(userId: string, method: 'POST', url: string, payload?: unknown) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const t = await token(userId, attempt > 0);
      const res = await app.inject({
        method,
        url,
        headers: { authorization: `Bearer ${t}`, 'user-agent': BOT_USER_AGENT },
        ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
      });
      // A revoked or expired session: mint a new one once, then give up.
      if (res.statusCode === 401 && attempt === 0) continue;
      if (res.statusCode >= 300) throw new PublishError(res.statusCode, res.body);
      return res.json() as Record<string, unknown>;
    }
    throw new PublishError(401, 'bot session rejected twice');
  }

  return {
    async post(userId, content) {
      const body = await call(userId, 'POST', '/api/v1/posts', { content });
      const id = (body.post as { id?: string } | undefined)?.id;
      if (!id) throw new PublishError(500, 'no post id in response');
      return { postId: id };
    },
    async reply(userId, postId, content) {
      const body = await call(userId, 'POST', `/api/v1/posts/${encodeURIComponent(postId)}/replies`, { content });
      const id = (body.reply as { id?: string } | undefined)?.id;
      if (!id) throw new PublishError(500, 'no reply id in response');
      return { replyId: id };
    },
    async like(userId, postId) {
      await call(userId, 'POST', `/api/v1/posts/${encodeURIComponent(postId)}/like`);
    },
  };
}

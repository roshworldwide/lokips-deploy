import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { resetSchema } from '../src/db.js';
import { resetTrendingTopicsMemo } from '../src/lib/trendingTopics.js';

/** Build a server backed by a freshly-reset Postgres schema (full schema + migrations). */
export async function makeApp(): Promise<FastifyInstance> {
  await resetSchema();
  // The trending ranking is memoised for a minute; a new schema is new posts.
  resetTrendingTopicsMemo();
  return buildServer();
}

let counter = 0;
export function uniqueSuffix(): string {
  counter += 1;
  return `${counter}_${Date.now().toString(36)}`;
}

export interface TestUser {
  token: string;
  user: { id: string; username: string; email: string; [k: string]: unknown };
  auth: { authorization: string };
}

/**
 * Full signup: POST /auth/signup parks a pending registration and returns only
 * `{ pending, email, expiresAt, devCode }` — the account (and the token) is
 * created by /auth/email-verify/confirm. Tests want a usable account, so this
 * helper walks both steps.
 */
export async function signup(app: FastifyInstance, over: Record<string, unknown> = {}): Promise<TestUser> {
  const s = uniqueSuffix();
  const payload = {
    name: 'Test User',
    username: `u${s}`.replace(/[^a-z0-9_]/g, '').slice(0, 18),
    email: `e${s}@example.com`,
    password: 'Lokips#Test7',
    interests: [] as string[],
    ...over,
  };
  const res = await app.inject({ method: 'POST', url: '/api/v1/auth/signup', payload });
  const pending = res.json();
  const verified = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/email-verify/confirm',
    payload: { email: payload.email, code: pending.devCode ?? '000000' },
  });
  const body = verified.json();
  return { token: body.token, user: body.user, auth: { authorization: `Bearer ${body.token}` } };
}

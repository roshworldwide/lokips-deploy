import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { openMemoryDb, __setDbForTests } from '../src/db.js';

/** Build a server backed by a fresh in-memory DB (full schema + migrations). */
export async function makeApp(): Promise<FastifyInstance> {
  __setDbForTests(openMemoryDb());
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

export async function signup(app: FastifyInstance, over: Record<string, unknown> = {}): Promise<TestUser> {
  const s = uniqueSuffix();
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup',
    payload: {
      name: 'Test User',
      username: `u${s}`.replace(/[^a-z0-9_]/g, '').slice(0, 18),
      email: `e${s}@example.com`,
      password: 'password123',
      interests: [],
      ...over,
    },
  });
  const body = res.json();
  return { token: body.token, user: body.user, auth: { authorization: `Bearer ${body.token}` } };
}

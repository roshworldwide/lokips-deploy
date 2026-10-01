import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { getDb } from '../src/db.js';
import { hasColumn } from '../src/migrations/helpers.js';
import { m047 } from '../src/migrations/047_opinions_repair.js';
import { makeApp, signup } from './helpers.js';

const BASE = '/api/v1';

describe('migration 047 — drifted opinions tables', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
    // resetSchema only drops `public`; clear leftovers from an earlier run.
    await getDb().exec('DROP SCHEMA IF EXISTS legacy CASCADE');
  });
  afterAll(async () => {
    await getDb().exec('DROP SCHEMA IF EXISTS legacy CASCADE');
    await app.close();
  });

  it('moves a pre-044 opinion_votes aside and recreates it, so voting works', async () => {
    const db = getDb();
    const a = await signup(app);
    const call = (url: string, payload: object) =>
      app.inject({ method: 'POST', url: `${BASE}${url}`, headers: a.auth, payload });
    const topic = (await call('/opinions/topics', { slug: `repair${Date.now().toString(36)}`, description: 'x' })).json()
      .topic;
    const opinionCount = async () =>
      Number(
        (await db.prepare('SELECT count(*) AS n FROM opinions WHERE topic_id = ?').get<{ n: number }>(topic.id))?.n,
      );

    // Production's shape: `value`/`voted_at`, FK into the legacy schema.
    await db.exec(`
      DROP TABLE opinion_votes;
      CREATE SCHEMA legacy;
      CREATE TABLE legacy.opinions (id text PRIMARY KEY);
      CREATE TABLE opinion_votes (
        opinion_id text NOT NULL REFERENCES legacy.opinions(id) ON DELETE CASCADE,
        user_id    text NOT NULL,
        value      smallint NOT NULL,
        voted_at   bigint NOT NULL,
        PRIMARY KEY (opinion_id, user_id)
      );
    `);

    // Broken: a generic 500 (no SQL in the body) and nothing half-posted.
    const broken = await call(`/opinions/topics/${topic.id}/opinions`, { text: 'fails' });
    expect(broken.statusCode).toBe(500);
    expect(broken.json().message).toBe('Something went wrong on our side. Please try again.');
    expect(broken.body).not.toContain('does not exist');
    expect(await opinionCount()).toBe(0);

    await m047.up(db);
    await m047.up(db); // and it's idempotent

    expect(await hasColumn(db, 'opinion_votes', 'dir')).toBe(true);
    expect(await hasColumn(db, 'opinion_votes', 'value')).toBe(false);
    const kept = await db
      .prepare(`SELECT 1 AS ok FROM information_schema.tables WHERE table_schema = 'legacy' AND table_name = 'opinion_votes_pre047'`)
      .get();
    expect(kept).toBeTruthy();

    const posted = await call(`/opinions/topics/${topic.id}/opinions`, { text: 'works again' });
    expect(posted.statusCode).toBe(201);
    expect(await opinionCount()).toBe(1);
    const voted = await call(`/opinions/${posted.json().opinion.id}/vote`, { dir: 'up' });
    expect(voted.statusCode).toBe(200);
  });
});

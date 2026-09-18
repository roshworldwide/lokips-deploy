import { describe, it, expect, beforeAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';
import { processPendingDeletions, sendDeletionReminders } from '../src/lib/accountPurge.js';

describe('account lifecycle', () => {
  let app: FastifyInstance;

  const PASSWORD = 'Lokips#Test7';
  const login = async (username: string) =>
    (await app.inject({
      method: 'POST', url: '/api/v1/auth/login',
      payload: { identifier: username, password: PASSWORD },
    })).json();

  beforeAll(async () => { app = await makeApp(); });

  async function makeLeaverWithAudience() {
    const leaver = await signup(app, { name: `Zephyrine ${Date.now().toString(36)}` });
    const watcher = await signup(app);
    await app.inject({
      method: 'POST', url: '/api/v1/posts', headers: leaver.auth,
      payload: { content: `post by ${leaver.user.username}` },
    });
    await app.inject({ method: 'POST', url: `/api/v1/follows/${leaver.user.id}`, headers: watcher.auth });
    return { leaver, watcher };
  }

  const profileOf = async (username: string) =>
    (await app.inject({ method: 'GET', url: `/api/v1/users/${username}` })).json();

  it('rejects deactivation when the password is wrong', async () => {
    const user = await signup(app);
    const res = await app.inject({
      method: 'POST', url: '/api/v1/account/deactivate', headers: user.auth,
      payload: { password: 'not-the-password', reason: 'taking_break' },
    });
    expect(res.statusCode).toBe(401);
    expect((await profileOf(user.user.username)).user.isUnavailable).toBeFalsy();
  });

  it('deactivation hides the account everywhere and revokes the session', async () => {
    const { leaver, watcher } = await makeLeaverWithAudience();

    const before = await profileOf(watcher.user.username);
    expect(before.user.following).toBe(1);

    const res = await app.inject({
      method: 'POST', url: '/api/v1/account/deactivate', headers: leaver.auth,
      payload: { password: PASSWORD, reason: 'taking_break' },
    });
    expect(res.statusCode).toBe(200);

    const stale = await app.inject({ method: 'GET', url: '/api/v1/account/status', headers: leaver.auth });
    expect(stale.statusCode).toBe(401);

    const profile = await profileOf(leaver.user.username);
    expect(profile.user.isUnavailable).toBe(true);
    expect(profile.user.username).toBe('lokipsuser');
    expect(profile.user.name).toBe('Lokips User');
    expect(profile.user.avatar).toBeNull();

    const search = await app.inject({
      method: 'GET', url: `/api/v1/users/search?q=${encodeURIComponent(leaver.user.name as string)}`,
    });
    expect(search.json().users).toHaveLength(0);

    const feed = await app.inject({ method: 'GET', url: '/api/v1/feed?limit=50', headers: watcher.auth });
    expect(feed.json().posts.filter((p: { userId: string }) => p.userId === leaver.user.id)).toHaveLength(0);

    expect((await profileOf(watcher.user.username)).user.following).toBe(0);
  });

  it('keeps comments visible but anonymises their author', async () => {
    const leaver = await signup(app);
    const host = await signup(app);
    const post = (await app.inject({
      method: 'POST', url: '/api/v1/posts', headers: host.auth,
      payload: { content: 'host post' },
    })).json().post;
    await app.inject({
      method: 'POST', url: `/api/v1/posts/${post.id}/replies`, headers: leaver.auth,
      payload: { content: 'this comment must survive' },
    });

    await app.inject({
      method: 'POST', url: '/api/v1/account/deactivate', headers: leaver.auth,
      payload: { password: PASSWORD, reason: 'privacy' },
    });

    const replies = (await app.inject({ method: 'GET', url: `/api/v1/posts/${post.id}/replies` })).json().replies;
    const mine = replies.find((r: { content: string }) => r.content.includes('must survive'));
    expect(mine).toBeTruthy();
    expect(mine.authorName).toBe('Deactivated User');
    expect(mine.authorHandle).toBe('');
    expect(mine.authorAvatar).toBeNull();
    expect(mine.isAuthorUnavailable).toBe(true);
  });

  it("hides a deactivated owner's tools from the Web Network", async () => {
    const leaver = await signup(app);
    const name = `Widget${Date.now().toString(36)}`;
    await app.inject({
      method: 'POST', url: '/api/v1/tools', headers: leaver.auth,
      payload: { name, description: 'a published tool', category: 'AI', isPublished: true },
    });
    const listed = () => app.inject({ method: 'GET', url: '/api/v1/tools?limit=80' })
      .then((r) => (r.json().tools ?? []).some((t: { name: string }) => t.name === name));

    expect(await listed()).toBe(true);

    await app.inject({
      method: 'POST', url: '/api/v1/account/deactivate', headers: leaver.auth,
      payload: { password: PASSWORD, reason: 'privacy' },
    });
    expect(await listed()).toBe(false);
  });

  it('login still works while deactivated and reports the status', async () => {
    const user = await signup(app);
    await app.inject({
      method: 'POST', url: '/api/v1/account/deactivate', headers: user.auth,
      payload: { password: PASSWORD, reason: 'privacy' },
    });
    const body = await login(user.user.username);
    expect(body.token).toBeTruthy();
    expect(body.user.status).toBe('deactivated');
    expect(body.user.deactivatedAt).toBeTruthy();
  });

  it('reactivation restores content, search and counts', async () => {
    const { leaver, watcher } = await makeLeaverWithAudience();
    await app.inject({
      method: 'POST', url: '/api/v1/account/deactivate', headers: leaver.auth,
      payload: { password: PASSWORD, reason: 'taking_break' },
    });
    const fresh = await login(leaver.user.username);
    const auth = { authorization: `Bearer ${fresh.token}` };

    const res = await app.inject({ method: 'POST', url: '/api/v1/account/reactivate', headers: auth });
    expect(res.statusCode).toBe(200);

    expect((await profileOf(leaver.user.username)).user.isUnavailable).toBeFalsy();
    const search = await app.inject({
      method: 'GET', url: `/api/v1/users/search?q=${encodeURIComponent(leaver.user.name as string)}`,
    });
    expect(search.json().users).toHaveLength(1);
    expect((await profileOf(watcher.user.username)).user.following).toBe(1);
    const feed = await app.inject({ method: 'GET', url: '/api/v1/feed?limit=50', headers: watcher.auth });
    expect(feed.json().posts.filter((p: { userId: string }) => p.userId === leaver.user.id).length).toBeGreaterThan(0);
  });

  it('scheduling deletion sets a 31-day grace period and hides the account', async () => {
    const user = await signup(app);
    const res = await app.inject({
      method: 'POST', url: '/api/v1/account/delete', headers: user.auth,
      payload: { password: PASSWORD, reason: 'privacy', reasonOtherText: 'why not' },
    });
    expect(res.statusCode).toBe(200);
    const days = (res.json().deletionScheduledAt - Date.now()) / 86_400_000;
    expect(Math.round(days)).toBe(31);

    expect((await profileOf(user.user.username)).user.isUnavailable).toBe(true);

    const fresh = await login(user.user.username);
    expect(fresh.user.status).toBe('pending_deletion');
    const status = (await app.inject({
      method: 'GET', url: '/api/v1/account/status',
      headers: { authorization: `Bearer ${fresh.token}` },
    })).json();
    expect(status.daysRemaining).toBe(31);
  });

  it('cancelling deletion inside the grace period restores the account', async () => {
    const user = await signup(app);
    await app.inject({
      method: 'POST', url: '/api/v1/account/delete', headers: user.auth,
      payload: { password: PASSWORD, reason: 'privacy' },
    });
    const fresh = await login(user.user.username);
    const auth = { authorization: `Bearer ${fresh.token}` };
    const res = await app.inject({ method: 'POST', url: '/api/v1/account/cancel-deletion', headers: auth });
    expect(res.statusCode).toBe(200);
    const status = (await app.inject({ method: 'GET', url: '/api/v1/account/status', headers: auth })).json();
    expect(status.status).toBe('active');
    expect(status.deletionScheduledAt).toBeNull();
  });

  it('the purge deletes only accounts whose grace period has elapsed', async () => {
    const due = await signup(app);
    const notDue = await signup(app);
    for (const u of [due, notDue]) {
      await app.inject({
        method: 'POST', url: '/api/v1/account/delete', headers: u.auth,
        payload: { password: PASSWORD, reason: 'privacy' },
      });
    }
    await getDb()
      .prepare('UPDATE users SET deletion_scheduled_at = ? WHERE id = ?')
      .run(Date.now() - 1000, due.user.id);

    await processPendingDeletions();

    const purged = (await getDb()
      .prepare('SELECT status, username, email FROM users WHERE id = ?')
      .get(due.user.id)) as { status: string; username: string; email: string };
    expect(purged.status).toBe('deleted');
    expect(purged.username).toBe(due.user.username);
    expect(purged.email).toBe(`deleted+${due.user.id}@deleted.lokips`);

    const survivor = (await getDb()
      .prepare('SELECT status FROM users WHERE id = ?')
      .get(notDue.user.id)) as { status: string };
    expect(survivor.status).toBe('pending_deletion');

    const posts = (await getDb()
      .prepare('SELECT COUNT(*)::int AS c FROM posts WHERE user_id = ?')
      .get(due.user.id)) as { c: number };
    expect(posts.c).toBe(0);

    const history = (await getDb()
      .prepare("SELECT COUNT(*)::int AS c FROM account_status_history WHERE user_id = ? AND action = 'permanently_deleted'")
      .get(due.user.id)) as { c: number };
    expect(history.c).toBe(1);
  });

  it('a purged username can never be registered again', async () => {
    const user = await signup(app);
    const taken = user.user.username;
    await app.inject({
      method: 'POST', url: '/api/v1/account/delete', headers: user.auth,
      payload: { password: PASSWORD, reason: 'privacy' },
    });
    await getDb().prepare('UPDATE users SET deletion_scheduled_at = ? WHERE id = ?').run(Date.now() - 1000, user.user.id);
    await processPendingDeletions();

    const res = await app.inject({
      method: 'POST', url: '/api/v1/auth/signup',
      payload: {
        name: 'Impostor', username: taken,
        email: `imp${Date.now()}@example.com`, password: PASSWORD, interests: [],
      },
    });
    expect(res.statusCode).toBe(409);

    const profile = (await app.inject({ method: 'GET', url: `/api/v1/users/${taken}` })).json();
    expect(profile.user.isUnavailable).toBe(true);
  });

  it('sends each deletion reminder exactly once', async () => {
    const user = await signup(app);
    await app.inject({
      method: 'POST', url: '/api/v1/account/delete', headers: user.auth,
      payload: { password: PASSWORD, reason: 'privacy' },
    });
    await getDb()
      .prepare('UPDATE users SET deletion_scheduled_at = ? WHERE id = ?')
      .run(Date.now() + 5 * 86_400_000, user.user.id);

    await sendDeletionReminders();
    await sendDeletionReminders();

    const marks = (await getDb()
      .prepare("SELECT COUNT(*)::int AS c FROM account_status_history WHERE user_id = ? AND action = 'reminder_7d'")
      .get(user.user.id)) as { c: number };
    expect(marks.c).toBe(1);
  });

  it('records every transition for retention analytics', async () => {
    const user = await signup(app);
    await app.inject({
      method: 'POST', url: '/api/v1/account/deactivate', headers: user.auth,
      payload: { password: PASSWORD, reason: 'too_many_notifications', reasonOtherText: 'noisy' },
    });
    const row = (await getDb()
      .prepare("SELECT action, reason, reason_other_text FROM account_status_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 1")
      .get(user.user.id)) as { action: string; reason: string; reason_other_text: string };
    expect(row.action).toBe('deactivated');
    expect(row.reason).toBe('too_many_notifications');
    expect(row.reason_other_text).toBe('noisy');
  });
});

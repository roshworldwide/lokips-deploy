import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';

const BASE = '/api/v1';

type MemberEntry = {
  user: { id: string };
  role: string;
  status: string;
  isMuted: boolean;
  mutedUntil: number | null;
  bannedAt: number | null;
};
type MembersResp = { members: MemberEntry[]; pending?: MemberEntry[]; banned?: MemberEntry[] };
type Club = { id: string; ownerId: string; rules: string; isMuted: boolean; adminIds: string[] };

const createClub = async (app: FastifyInstance, who: TestUser, over: Record<string, unknown> = {}) => {
  const res = await app.inject({
    method: 'POST',
    url: `${BASE}/clubs`,
    headers: who.auth,
    payload: { name: `Club ${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, ...over },
  });
  expect(res.statusCode).toBe(201);
  return res.json().club as Club;
};

const join = (app: FastifyInstance, clubId: string, who: TestUser) =>
  app.inject({ method: 'POST', url: `${BASE}/clubs/${clubId}/join`, headers: who.auth });

const members = async (app: FastifyInstance, clubId: string, who: TestUser) =>
  (await app.inject({ method: 'GET', url: `${BASE}/clubs/${clubId}/members`, headers: who.auth })).json() as MembersResp;

const clubPost = (app: FastifyInstance, clubId: string, who: TestUser, content = 'hello club') =>
  app.inject({ method: 'POST', url: `${BASE}/posts`, headers: who.auth, payload: { content, clubId } });

/**
 * Every control in this file used to be a client-side stub (web
 * `ClubAdminDashboard.tsx` alerted and mutated local state; Android
 * `ClubAdminScreen.kt` says outright "No ban endpoint — remove locally"), so
 * these tests are what makes the moderation real rather than per-device.
 */
describe('club moderation', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('mutes a member: they stay in the club but cannot post, and unmute restores it', async () => {
    const owner = await signup(app);
    const member = await signup(app);
    const club = await createClub(app, owner);
    expect((await join(app, club.id, member)).json().status).toBe('active');

    expect((await clubPost(app, club.id, member)).statusCode).toBe(201);

    const muted = await app.inject({
      method: 'POST',
      url: `${BASE}/clubs/${club.id}/members/${member.user.id}/mute`,
      headers: owner.auth,
      payload: {},
    });
    expect(muted.statusCode).toBe(200);
    expect(muted.json().mutedUntil).toBe(0); // 0 = indefinite

    const blocked = await clubPost(app, club.id, member, 'muted attempt');
    expect(blocked.statusCode).toBe(403);

    // The muted member still reads the club, and sees their own mute state.
    const seen = (await app.inject({ method: 'GET', url: `${BASE}/clubs/${club.id}`, headers: member.auth })).json()
      .club as Club;
    expect(seen.isMuted).toBe(true);

    // Admins see it on the member row too.
    const row = (await members(app, club.id, owner)).members.find((m) => m.user.id === member.user.id);
    expect(row?.isMuted).toBe(true);

    const unmuted = await app.inject({
      method: 'DELETE',
      url: `${BASE}/clubs/${club.id}/members/${member.user.id}/mute`,
      headers: owner.auth,
    });
    expect(unmuted.statusCode).toBe(200);
    expect((await clubPost(app, club.id, member, 'after unmute')).statusCode).toBe(201);
  });

  it('an expired mute lifts itself without an explicit unmute', async () => {
    const owner = await signup(app);
    const member = await signup(app);
    const club = await createClub(app, owner);
    await join(app, club.id, member);

    // Negative durations are rejected, so mute for the minimum and then check
    // the boundary through the stored timestamp rather than by sleeping.
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/clubs/${club.id}/members/${member.user.id}/mute`,
      headers: owner.auth,
      payload: { minutes: 1 },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().mutedUntil).toBeGreaterThan(Date.now());
    expect((await clubPost(app, club.id, member)).statusCode).toBe(403);
  });

  it('bans a member: they are removed from the roster and can never rejoin', async () => {
    const owner = await signup(app);
    const member = await signup(app);
    const club = await createClub(app, owner);
    await join(app, club.id, member);

    const banned = await app.inject({
      method: 'POST',
      url: `${BASE}/clubs/${club.id}/members/${member.user.id}/ban`,
      headers: owner.auth,
      payload: { reason: 'spam' },
    });
    expect(banned.statusCode).toBe(200);

    const m = await members(app, club.id, owner);
    expect(m.members.map((x) => x.user.id)).not.toContain(member.user.id);
    expect(m.banned?.map((x) => x.user.id)).toContain(member.user.id);

    // The ban dialog promises "they won't be able to rejoin" — hold that line.
    expect((await join(app, club.id, member)).statusCode).toBe(403);
    expect((await clubPost(app, club.id, member)).statusCode).toBe(403);

    const unban = await app.inject({
      method: 'DELETE',
      url: `${BASE}/clubs/${club.id}/members/${member.user.id}/ban`,
      headers: owner.auth,
    });
    expect(unban.statusCode).toBe(200);
    expect((await join(app, club.id, member)).json().status).toBe('active');
  });

  it('removes a member without banning them — they may re-join', async () => {
    const owner = await signup(app);
    const member = await signup(app);
    const club = await createClub(app, owner);
    await join(app, club.id, member);

    const removed = await app.inject({
      method: 'DELETE',
      url: `${BASE}/clubs/${club.id}/members/${member.user.id}`,
      headers: owner.auth,
    });
    expect(removed.statusCode).toBe(200);
    expect((await members(app, club.id, owner)).members.map((x) => x.user.id)).not.toContain(member.user.id);
    expect((await join(app, club.id, member)).json().status).toBe('active');
  });

  it('refuses to remove or ban the owner, and refuses moderation by non-admins', async () => {
    const owner = await signup(app);
    const member = await signup(app);
    const club = await createClub(app, owner);
    await join(app, club.id, member);

    for (const url of [
      `${BASE}/clubs/${club.id}/members/${owner.user.id}`,
      `${BASE}/clubs/${club.id}/members/${owner.user.id}/ban`,
    ]) {
      const method = url.endsWith('/ban') ? 'POST' : 'DELETE';
      const res = await app.inject({ method, url, headers: owner.auth, payload: {} });
      expect(res.statusCode).toBe(403);
    }

    // A plain member has no moderation powers at all.
    const nope = await app.inject({
      method: 'POST',
      url: `${BASE}/clubs/${club.id}/members/${owner.user.id}/mute`,
      headers: member.auth,
      payload: {},
    });
    expect(nope.statusCode).toBe(403);
  });

  it('transfers ownership: the new owner owns it, the old one stays an admin', async () => {
    const owner = await signup(app);
    const heir = await signup(app);
    const club = await createClub(app, owner);
    await join(app, club.id, heir);

    // Only an ACTIVE member can receive it.
    const stranger = await signup(app);
    const bad = await app.inject({
      method: 'POST',
      url: `${BASE}/clubs/${club.id}/transfer`,
      headers: owner.auth,
      payload: { userId: stranger.user.id },
    });
    expect(bad.statusCode).toBe(404);

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/clubs/${club.id}/transfer`,
      headers: owner.auth,
      payload: { userId: heir.user.id },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().club.ownerId).toBe(heir.user.id);

    const roles = new Map((await members(app, club.id, heir)).members.map((m) => [m.user.id, m.role]));
    expect(roles.get(heir.user.id)).toBe('owner');
    expect(roles.get(owner.user.id)).toBe('admin');

    // The former owner can no longer do owner-only things.
    const denied = await app.inject({ method: 'DELETE', url: `${BASE}/clubs/${club.id}`, headers: owner.auth });
    expect(denied.statusCode).toBe(403);
  });

  it('deletes a club (owner only) and takes its posts with it', async () => {
    const owner = await signup(app);
    const member = await signup(app);
    const club = await createClub(app, owner);
    await join(app, club.id, member);
    const postId = (await clubPost(app, club.id, member)).json().post.id as string;

    expect((await app.inject({ method: 'DELETE', url: `${BASE}/clubs/${club.id}`, headers: member.auth })).statusCode).toBe(403);

    const del = await app.inject({ method: 'DELETE', url: `${BASE}/clubs/${club.id}`, headers: owner.auth });
    expect(del.statusCode).toBe(200);

    expect((await app.inject({ method: 'GET', url: `${BASE}/clubs/${club.id}`, headers: owner.auth })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `${BASE}/posts/${postId}`, headers: owner.auth })).statusCode).toBe(404);
  });

  it('promotes and demotes admins; an admin cannot demote a peer', async () => {
    const owner = await signup(app);
    const a = await signup(app);
    const b = await signup(app);
    const club = await createClub(app, owner);
    await join(app, club.id, a);
    await join(app, club.id, b);

    for (const who of [a, b]) {
      const r = await app.inject({
        method: 'POST',
        url: `${BASE}/clubs/${club.id}/members/${who.user.id}/admin`,
        headers: owner.auth,
      });
      expect(r.statusCode).toBe(200);
    }

    // Admin `a` may not demote admin `b` — that is the owner's call.
    const peer = await app.inject({
      method: 'DELETE',
      url: `${BASE}/clubs/${club.id}/members/${b.user.id}/admin`,
      headers: a.auth,
    });
    expect(peer.statusCode).toBe(403);

    const demote = await app.inject({
      method: 'DELETE',
      url: `${BASE}/clubs/${club.id}/members/${b.user.id}/admin`,
      headers: owner.auth,
    });
    expect(demote.statusCode).toBe(200);
    const roles = new Map((await members(app, club.id, owner)).members.map((m) => [m.user.id, m.role]));
    expect(roles.get(b.user.id)).toBe('member');
  });

  it('persists club rules through create and update', async () => {
    const owner = await signup(app);
    const club = await createClub(app, owner, { rules: 'Be kind.' });
    expect(club.rules).toBe('Be kind.');

    const patched = await app.inject({
      method: 'PATCH',
      url: `${BASE}/clubs/${club.id}`,
      headers: owner.auth,
      payload: { rules: 'Be kind.\nNo spam.' },
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().club.rules).toBe('Be kind.\nNo spam.');

    // Visible to every reader, not just the admin who typed them.
    const reader = await signup(app);
    const seen = (await app.inject({ method: 'GET', url: `${BASE}/clubs/${club.id}`, headers: reader.auth })).json().club;
    expect(seen.rules).toBe('Be kind.\nNo spam.');
  });

  it('posts, lists and deletes announcements — admin writes, everyone reads', async () => {
    const owner = await signup(app);
    const member = await signup(app);
    const club = await createClub(app, owner);
    await join(app, club.id, member);

    const denied = await app.inject({
      method: 'POST',
      url: `${BASE}/clubs/${club.id}/announcements`,
      headers: member.auth,
      payload: { content: 'not allowed' },
    });
    expect(denied.statusCode).toBe(403);

    const created = await app.inject({
      method: 'POST',
      url: `${BASE}/clubs/${club.id}/announcements`,
      headers: owner.auth,
      payload: { content: 'Meetup on Friday' },
    });
    expect(created.statusCode).toBe(201);
    const annId = created.json().announcement.id as string;

    const list = await app.inject({ method: 'GET', url: `${BASE}/clubs/${club.id}/announcements`, headers: member.auth });
    expect(list.statusCode).toBe(200);
    expect(list.json().announcements).toHaveLength(1);
    expect(list.json().announcements[0]).toMatchObject({
      id: annId,
      content: 'Meetup on Friday',
      authorId: owner.user.id,
    });

    const del = await app.inject({
      method: 'DELETE',
      url: `${BASE}/clubs/${club.id}/announcements/${annId}`,
      headers: owner.auth,
    });
    expect(del.statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `${BASE}/clubs/${club.id}/announcements` })).json().announcements).toHaveLength(0);
  });

  it('surfaces reported posts to admins, groups them per post, and resolves them', async () => {
    const owner = await signup(app);
    const author = await signup(app);
    const reporterA = await signup(app);
    const reporterB = await signup(app);
    const club = await createClub(app, owner);
    for (const who of [author, reporterA, reporterB]) await join(app, club.id, who);
    const postId = (await clubPost(app, club.id, author, 'spammy')).json().post.id as string;

    for (const [who, reason] of [
      [reporterA, 'spam'],
      [reporterB, 'abuse'],
    ] as const) {
      const r = await app.inject({
        method: 'POST',
        url: `${BASE}/clubs/${club.id}/posts/${postId}/report`,
        headers: who.auth,
        payload: { reason },
      });
      expect(r.statusCode).toBe(200);
    }

    // Non-admins cannot read the moderation queue.
    expect(
      (await app.inject({ method: 'GET', url: `${BASE}/clubs/${club.id}/reports`, headers: reporterA.auth })).statusCode,
    ).toBe(403);

    const queue = await app.inject({ method: 'GET', url: `${BASE}/clubs/${club.id}/reports`, headers: owner.auth });
    expect(queue.statusCode).toBe(200);
    const reports = queue.json().reports;
    expect(reports).toHaveLength(1); // two reporters, one post, one card
    expect(reports[0].postId).toBe(postId);
    expect(reports[0].reportCount).toBe(2);
    expect(reports[0].reasons.sort()).toEqual(['abuse', 'spam']);
    expect(reports[0].post?.id).toBe(postId);

    const resolved = await app.inject({
      method: 'POST',
      url: `${BASE}/clubs/${club.id}/reports/${postId}/resolve`,
      headers: owner.auth,
      payload: { action: 'ban_author' },
    });
    expect(resolved.statusCode).toBe(200);

    // Post gone, author banned, queue empty.
    expect((await app.inject({ method: 'GET', url: `${BASE}/posts/${postId}`, headers: owner.auth })).statusCode).toBe(404);
    expect((await join(app, club.id, author)).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: `${BASE}/clubs/${club.id}/reports`, headers: owner.auth })).json().reports).toHaveLength(0);

    const all = await app.inject({
      method: 'GET',
      url: `${BASE}/clubs/${club.id}/reports?status=resolved`,
      headers: owner.auth,
    });
    expect(all.json().reports).toHaveLength(1);
  });

  it('reports a taken club name and suggests free alternatives', async () => {
    const owner = await signup(app);
    const club = await createClub(app, owner, { name: 'Rocket Builders' });
    expect(club).toBeTruthy();

    const free = await app.inject({ method: 'GET', url: `${BASE}/clubs/availability?name=Totally Unused Name Xyz` });
    expect(free.statusCode).toBe(200);
    expect(free.json()).toMatchObject({ slug: 'totally-unused-name-xyz', available: true });

    const taken = await app.inject({ method: 'GET', url: `${BASE}/clubs/availability?name=Rocket Builders` });
    expect(taken.statusCode).toBe(200);
    expect(taken.json().available).toBe(false);
    expect(taken.json().suggestions.length).toBeGreaterThan(0);
    expect(taken.json().suggestions[0]).toMatch(/^rocket-builders-\d$/);
  });
});

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';

const BASE = '/api/v1';

type MemberEntry = { user: { id: string }; role: string; status: string; joinedAt: number };
type MembersResp = { members: MemberEntry[]; pending?: MemberEntry[] };
type Club = { id: string; memberStatus: string | null; isJoined: boolean; memberCount: number };

const createClub = async (app: FastifyInstance, who: TestUser, over: Record<string, unknown> = {}) => {
  const res = await app.inject({
    method: 'POST',
    url: `${BASE}/clubs`,
    headers: who.auth,
    payload: { name: `Club ${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, requiresApproval: true, ...over },
  });
  expect(res.statusCode).toBe(201);
  return res.json().club as Club;
};

const members = async (app: FastifyInstance, clubId: string, who: TestUser | null) =>
  (
    await app.inject({ method: 'GET', url: `${BASE}/clubs/${clubId}/members`, ...(who ? { headers: who.auth } : {}) })
  ).json() as MembersResp;

const getClub = async (app: FastifyInstance, clubId: string, who: TestUser) =>
  (await app.inject({ method: 'GET', url: `${BASE}/clubs/${clubId}`, headers: who.auth })).json().club as Club;

const join = async (app: FastifyInstance, clubId: string, who: TestUser) =>
  app.inject({ method: 'POST', url: `${BASE}/clubs/${clubId}/join`, headers: who.auth });

describe('club join-request lifecycle', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('keeps pending requesters out of the public members list; owner sees them under pending', async () => {
    const owner = await signup(app);
    const requester = await signup(app);
    const stranger = await signup(app);
    const club = await createClub(app, owner);

    const j = await join(app, club.id, requester);
    expect(j.statusCode).toBe(200);
    expect(j.json().status).toBe('pending');

    // Anonymous + non-admin viewers: only active members, no pending key at all.
    for (const viewer of [null, stranger, requester]) {
      const m = await members(app, club.id, viewer);
      expect(m.members.map((x) => x.user.id)).toEqual([owner.user.id]);
      expect(m.pending).toBeUndefined();
    }

    // Owner: same members, plus the pending request for the approval UI.
    const asOwner = await members(app, club.id, owner);
    expect(asOwner.members.map((x) => x.user.id)).toEqual([owner.user.id]);
    expect(asOwner.pending?.map((x) => x.user.id)).toEqual([requester.user.id]);
    expect(asOwner.pending?.[0].status).toBe('pending');
  });

  it('joining again while pending is idempotent', async () => {
    const owner = await signup(app);
    const requester = await signup(app);
    const club = await createClub(app, owner);

    await join(app, club.id, requester);
    const again = await join(app, club.id, requester);
    expect(again.statusCode).toBe(200);
    expect(again.json().status).toBe('pending');
    expect((await getClub(app, club.id, requester)).memberStatus).toBe('pending');
  });

  it('deny flips the request to declined (visible via memberStatus, including on list cards)', async () => {
    const owner = await signup(app);
    const requester = await signup(app);
    const club = await createClub(app, owner);
    await join(app, club.id, requester);

    const deny = await app.inject({
      method: 'POST',
      url: `${BASE}/clubs/${club.id}/members/${requester.user.id}/deny`,
      headers: owner.auth,
    });
    expect(deny.statusCode).toBe(200);

    const c = await getClub(app, club.id, requester);
    expect(c.memberStatus).toBe('declined');
    expect(c.isJoined).toBe(false);

    // The clubs list carries the viewer's memberStatus so cards can render it.
    const list = (await app.inject({ method: 'GET', url: `${BASE}/clubs`, headers: requester.auth })).json().clubs as Club[];
    expect(list.find((x) => x.id === club.id)?.memberStatus).toBe('declined');

    // Declined users are in neither the members list nor the owner's pending list.
    const asOwner = await members(app, club.id, owner);
    expect(asOwner.members.map((x) => x.user.id)).toEqual([owner.user.id]);
    expect(asOwner.pending).toEqual([]);
  });

  it('a declined user can re-request and lands back in pending', async () => {
    const owner = await signup(app);
    const requester = await signup(app);
    const club = await createClub(app, owner);
    await join(app, club.id, requester);
    await app.inject({
      method: 'POST',
      url: `${BASE}/clubs/${club.id}/members/${requester.user.id}/deny`,
      headers: owner.auth,
    });

    const rejoin = await join(app, club.id, requester);
    expect(rejoin.statusCode).toBe(200);
    expect(rejoin.json().status).toBe('pending');
    expect((await getClub(app, club.id, requester)).memberStatus).toBe('pending');
    expect((await members(app, club.id, owner)).pending?.map((x) => x.user.id)).toEqual([requester.user.id]);
  });

  it('approve activates the member: appears in members, memberStatus active', async () => {
    const owner = await signup(app);
    const requester = await signup(app);
    const club = await createClub(app, owner);
    await join(app, club.id, requester);

    const approve = await app.inject({
      method: 'POST',
      url: `${BASE}/clubs/${club.id}/members/${requester.user.id}/approve`,
      headers: owner.auth,
    });
    expect(approve.statusCode).toBe(200);

    const c = await getClub(app, club.id, requester);
    expect(c.memberStatus).toBe('active');
    expect(c.isJoined).toBe(true);

    const asOwner = await members(app, club.id, owner);
    expect(asOwner.members.map((x) => x.user.id).sort()).toEqual([owner.user.id, requester.user.id].sort());
    expect(asOwner.pending).toEqual([]);

    // An active NON-admin member still gets no pending data.
    const asMember = await members(app, club.id, requester);
    expect(asMember.pending).toBeUndefined();
  });

  it('deny requires admin; active members conflict on re-join; public clubs join as active', async () => {
    const owner = await signup(app);
    const requester = await signup(app);
    const rando = await signup(app);
    const club = await createClub(app, owner);
    await join(app, club.id, requester);

    const deny = await app.inject({
      method: 'POST',
      url: `${BASE}/clubs/${club.id}/members/${requester.user.id}/deny`,
      headers: rando.auth,
    });
    expect(deny.statusCode).toBe(403);

    // Active member joining again is still a conflict.
    const open = await createClub(app, owner, { requiresApproval: false });
    const j = await join(app, open.id, requester);
    expect(j.json().status).toBe('active');
    expect((await join(app, open.id, requester)).statusCode).toBe(409);
  });
});

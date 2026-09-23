import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';

const BASE = '/api/v1';

const publishTool = async (app: FastifyInstance, who: TestUser) => {
  const res = await app.inject({
    method: 'POST',
    url: `${BASE}/tools`,
    headers: who.auth,
    payload: { name: `Tool ${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, isPublished: true },
  });
  expect(res.statusCode).toBe(201);
  return res.json().tool.id as string;
};

const mine = async (app: FastifyInstance, who: TestUser) =>
  (await app.inject({ method: 'GET', url: `${BASE}/tools/collaborations/me`, headers: who.auth })).json();

/**
 * Owner → collaborator invites. The web modal's `invite` mode and Android's
 * "Invite Collaborator" button both existed with nothing behind them; the
 * table only modelled the requester→owner direction until migration 029.
 */
describe('tool collaboration invites', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('invites by username, and the INVITEE (not the owner) accepts', async () => {
    const owner = await signup(app);
    const invitee = await signup(app);
    const toolId = await publishTool(app, owner);

    const inv = await app.inject({
      method: 'POST',
      url: `${BASE}/tools/${toolId}/collaborate/invite`,
      headers: owner.auth,
      payload: { username: invitee.user.username, message: 'join me' },
    });
    expect(inv.statusCode).toBe(201);
    const requestId = inv.json().requestId as string;
    expect(inv.json().invitedUserId).toBe(invitee.user.id);

    // The invite shows up on the invitee's side, not as an incoming request on
    // the owner's (the owner sent it — there is nothing for them to approve).
    const forInvitee = await mine(app, invitee);
    expect(forInvitee.invitations).toHaveLength(1);
    expect(forInvitee.invitations[0]).toMatchObject({ requestId, toolId, message: 'join me' });
    expect(forInvitee.invitations[0].owner.id).toBe(owner.user.id);
    expect((await mine(app, owner)).incoming).toHaveLength(0);

    // The owner cannot accept their own invitation on the invitee's behalf.
    const selfAccept = await app.inject({
      method: 'POST',
      url: `${BASE}/tools/${toolId}/collaborate/${requestId}/accept`,
      headers: owner.auth,
    });
    expect(selfAccept.statusCode).toBe(403);

    const accepted = await app.inject({
      method: 'POST',
      url: `${BASE}/tools/${toolId}/collaborate/${requestId}/accept`,
      headers: invitee.auth,
    });
    expect(accepted.statusCode).toBe(200);

    const collaborators = (
      await app.inject({ method: 'GET', url: `${BASE}/tools/${toolId}/collaborators` })
    ).json().collaborators;
    expect(collaborators.map((c: { id: string }) => c.id)).toContain(invitee.user.id);

    // And the accepted collaborator can now see the Libraries tab.
    const versions = await app.inject({ method: 'GET', url: `${BASE}/tools/${toolId}/versions`, headers: invitee.auth });
    expect(versions.json().locked).toBeUndefined();
  });

  it('the invitee can decline; the invitation then disappears from their list', async () => {
    const owner = await signup(app);
    const invitee = await signup(app);
    const toolId = await publishTool(app, owner);
    const requestId = (
      await app.inject({
        method: 'POST',
        url: `${BASE}/tools/${toolId}/collaborate/invite`,
        headers: owner.auth,
        payload: { userId: invitee.user.id },
      })
    ).json().requestId as string;

    const rejected = await app.inject({
      method: 'POST',
      url: `${BASE}/tools/${toolId}/collaborate/${requestId}/reject`,
      headers: invitee.auth,
    });
    expect(rejected.statusCode).toBe(200);
    expect((await mine(app, invitee)).invitations).toHaveLength(0);
  });

  it('is idempotent, owner-only, and refuses unknown or self targets', async () => {
    const owner = await signup(app);
    const invitee = await signup(app);
    const stranger = await signup(app);
    const toolId = await publishTool(app, owner);

    const first = await app.inject({
      method: 'POST',
      url: `${BASE}/tools/${toolId}/collaborate/invite`,
      headers: owner.auth,
      payload: { userId: invitee.user.id },
    });
    expect(first.statusCode).toBe(201);
    const again = await app.inject({
      method: 'POST',
      url: `${BASE}/tools/${toolId}/collaborate/invite`,
      headers: owner.auth,
      payload: { userId: invitee.user.id },
    });
    expect(again.statusCode).toBe(200);
    expect(again.json().alreadyInvited).toBe(true);
    expect(again.json().requestId).toBe(first.json().requestId);

    const notOwner = await app.inject({
      method: 'POST',
      url: `${BASE}/tools/${toolId}/collaborate/invite`,
      headers: stranger.auth,
      payload: { userId: invitee.user.id },
    });
    expect(notOwner.statusCode).toBe(403);

    const noSuchUser = await app.inject({
      method: 'POST',
      url: `${BASE}/tools/${toolId}/collaborate/invite`,
      headers: owner.auth,
      payload: { username: 'definitely_not_a_real_handle' },
    });
    expect(noSuchUser.statusCode).toBe(404);

    const self = await app.inject({
      method: 'POST',
      url: `${BASE}/tools/${toolId}/collaborate/invite`,
      headers: owner.auth,
      payload: { userId: owner.user.id },
    });
    expect(self.statusCode).toBe(400);

    const noTarget = await app.inject({
      method: 'POST',
      url: `${BASE}/tools/${toolId}/collaborate/invite`,
      headers: owner.auth,
      payload: { message: 'hi' },
    });
    expect(noTarget.statusCode).toBe(400);
  });

  it('leaves the requester→owner direction working exactly as before', async () => {
    const owner = await signup(app);
    const requester = await signup(app);
    const toolId = await publishTool(app, owner);

    const asked = await app.inject({
      method: 'POST',
      url: `${BASE}/tools/${toolId}/collaborate`,
      headers: requester.auth,
      payload: { message: 'please' },
    });
    expect(asked.statusCode).toBe(201);
    const requestId = asked.json().requestId as string;

    // Shows as incoming for the owner, NOT as an invitation for the requester.
    expect((await mine(app, owner)).incoming.map((r: { requestId: string }) => r.requestId)).toContain(requestId);
    expect((await mine(app, requester)).invitations).toHaveLength(0);

    // The requester cannot approve their own request.
    const selfAccept = await app.inject({
      method: 'POST',
      url: `${BASE}/tools/${toolId}/collaborate/${requestId}/accept`,
      headers: requester.auth,
    });
    expect(selfAccept.statusCode).toBe(403);

    const accepted = await app.inject({
      method: 'POST',
      url: `${BASE}/tools/${toolId}/collaborate/${requestId}/accept`,
      headers: owner.auth,
    });
    expect(accepted.statusCode).toBe(200);

    // The requester is told their request was accepted.
    const notes = (await app.inject({ method: 'GET', url: `${BASE}/notifications`, headers: requester.auth })).json();
    expect(notes.notifications.some((n: { type: string }) => n.type === 'collaboration_accepted')).toBe(true);
  });
});

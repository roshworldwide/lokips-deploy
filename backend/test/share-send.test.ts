import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';
import { pushTo } from '../src/lib/pushNotify.js';

// Capture pushes instead of sending them (the share copy is asserted below).
// Hoisted above the imports, so the routes get this pushTo too.
vi.mock('../src/lib/pushNotify.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/pushNotify.js')>()),
  pushTo: vi.fn(async () => {}),
}));

const BASE = '/api/v1';
const NOT_ACCEPTING = { code: 'NotAcceptingMessages', message: 'This account is not accepting messages.' };
const UNAVAILABLE = { code: 'PostUnavailable', message: 'This post is no longer available.' };
// Upper-case extension plus a query and fragment: still a video by its URL.
const CLIP = 'https://cdn.example.com/media/clip.MP4?sig=abc#t=1';

/**
 * Share spec v2 + the 2026-10-05 backend contract (items 4–10):
 *
 *  - `/share-recipients` lists a private account only when it and the sender
 *    follow each other, and treats a typed `%` / `_` literally;
 *  - a SHARE re-checks the recipient's current settings even inside an
 *    existing thread, failing with exactly NotAcceptingMessages;
 *  - a share of a post the sender or recipient can't open is PostUnavailable;
 *  - the send response, the thread, and the inbox row all carry the share in
 *    the same normalised shape; the notification says what was shared.
 */
describe('share send contract', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => {
    vi.mocked(pushTo).mockClear();
  });

  const inject = (as: TestUser | null, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
    app.inject({ method, url: `${BASE}${url}`, ...(as ? { headers: as.auth } : {}), ...(payload ? { payload } : {}) });

  const listedIds = async (as: TestUser, q = '') => {
    const res = await inject(as, 'GET', `/share-recipients?limit=50${q ? `&q=${encodeURIComponent(q)}` : ''}`);
    expect(res.statusCode).toBe(200);
    return (res.json().recipients as { id: string }[]).map((r) => r.id);
  };
  const follow = (from: TestUser, to: TestUser) => inject(from, 'POST', `/follows/${to.user.id}`);
  const setMe = (u: TestUser, payload: Record<string, unknown>) => inject(u, 'PATCH', '/users/me', payload);
  const startChat = (from: TestUser, to: TestUser) => inject(from, 'POST', '/conversations', { targetUserId: to.user.id });
  const thread = async (from: TestUser, to: TestUser) => (await startChat(from, to)).json().conversationId as string;
  const send = (as: TestUser, conversationId: string, payload: object) =>
    inject(as, 'POST', `/conversations/${conversationId}/messages`, payload);
  const post = async (as: TestUser, payload: object = { content: 'worth sharing' }) => {
    const res = await inject(as, 'POST', '/posts', payload);
    expect(res.statusCode).toBe(201);
    return res.json().post.id as string;
  };
  const messages = async (as: TestUser, conversationId: string) =>
    (await inject(as, 'GET', `/conversations/${conversationId}/messages`)).json().messages as Record<string, any>[];
  const inboxRow = async (as: TestUser, conversationId: string) =>
    ((await inject(as, 'GET', '/conversations')).json().conversations as any[]).find((c) => c.id === conversationId);
  const setStatus = (u: TestUser, status: string) =>
    getDb().prepare('UPDATE users SET status = ? WHERE id = ?').run(status, u.user.id);
  const markDeleted = (u: TestUser) => getDb().prepare('UPDATE users SET deleted_at = ? WHERE id = ?').run(Date.now(), u.user.id);

  describe('share recipients', () => {
    it('lists a private account only when the two follow each other', async () => {
      const sender = await signup(app);
      const priv = await signup(app);
      await setMe(priv, { isPrivate: true });

      // Neither follows: hidden, and the send API refuses too.
      expect(await listedIds(sender)).not.toContain(priv.user.id);
      expect((await startChat(sender, priv)).statusCode).toBe(403);

      // It follows the sender, but the sender doesn't follow it: still hidden
      // (S15 + P-a), and still not sendable — sending needs the sender to follow.
      await follow(priv, sender);
      expect(await listedIds(sender)).not.toContain(priv.user.id);
      expect((await startChat(sender, priv)).json().code).toBe('MessagesFollowersOnly');

      // Sender requests → private owner approves → they follow each other: listed.
      expect((await follow(sender, priv)).json().pending).toBe(true);
      expect((await inject(priv, 'POST', `/follows/${sender.user.id}/accept`)).statusCode).toBe(200);
      const rows = (await inject(sender, 'GET', '/share-recipients?limit=50')).json().recipients as any[];
      const row = rows.find((r) => r.id === priv.user.id);
      expect(row).toBeTruthy();
      expect(row.followsMe).toBe(true); // a follower, so in the first group (S14)
      expect((await startChat(sender, priv)).statusCode).toBe(201);
    });

    it('keeps a private account the sender follows (one-way) out of the list, though it is sendable', async () => {
      const sender = await signup(app);
      const priv = await signup(app);
      await setMe(priv, { isPrivate: true });
      await follow(sender, priv);
      await inject(priv, 'POST', `/follows/${sender.user.id}/accept`);
      // Sender follows it; it does not follow back → not offered (list ⊆ send).
      expect(await listedIds(sender)).not.toContain(priv.user.id);
      expect((await startChat(sender, priv)).statusCode).toBe(201);
    });

    it('every listed row can be started — across all privacy settings', async () => {
      const sender = await signup(app);
      const configs: Record<string, unknown>[] = [
        {},
        { whoCanMessage: 'followers' },
        { whoCanMessage: 'following' },
        { allowMessages: false },
        { isPrivate: true },
      ];
      const people: TestUser[] = [];
      for (const cfg of configs) {
        for (const relation of ['none', 'theyFollow', 'iFollow', 'mutual'] as const) {
          const u = await signup(app);
          await setMe(u, cfg);
          if (relation === 'theyFollow' || relation === 'mutual') await follow(u, sender);
          if (relation === 'iFollow' || relation === 'mutual') {
            await follow(sender, u);
            await inject(u, 'POST', `/follows/${sender.user.id}/accept`); // private: approve
          }
          people.push(u);
        }
      }
      const listed = new Set(await listedIds(sender));
      for (const u of people) {
        if (listed.has(u.user.id)) expect((await startChat(sender, u)).statusCode).toBe(201);
      }
      // …and the rule is not vacuous: some of them are listed, some are not.
      expect(people.filter((u) => listed.has(u.user.id)).length).toBeGreaterThan(3);
      expect(people.filter((u) => !listed.has(u.user.id)).length).toBeGreaterThan(3);
      // 21 signups at ~0.7s of bcrypt each already take ~15s, half the default
      // budget; a loaded machine or a small CI runner must not time it out.
    }, 120_000);

    it('treats a typed _ and % literally, not as wildcards', async () => {
      const sender = await signup(app);
      const tag = Date.now().toString(36);
      const underscored = await signup(app, { username: `wq_${tag}` });
      const lookalike = await signup(app, { username: `wqx${tag}` });
      const percent = await signup(app, { name: `100% Real ${tag}` });
      const notPercent = await signup(app, { name: `1000 Real ${tag}` });

      const byUnderscore = await listedIds(sender, `wq_${tag}`);
      expect(byUnderscore).toContain(underscored.user.id);
      expect(byUnderscore).not.toContain(lookalike.user.id); // `_` is not "any one character"

      const byPercent = await listedIds(sender, `100% Real ${tag}`);
      expect(byPercent).toContain(percent.user.id);
      expect(byPercent).not.toContain(notPercent.user.id); // `%` is not "anything"

      // A bare % no longer lists everyone.
      expect(await listedIds(sender, '%')).toEqual([percent.user.id]);
      expect(await listedIds(sender, '\\')).toEqual([]);
    });
  });

  describe('a share re-checks the recipient in an existing thread', () => {
    it('refuses with exactly NotAcceptingMessages after the recipient tightens their setting; plain DMs stay grandfathered', async () => {
      const sender = await signup(app);
      const friend = await signup(app);
      const conv = await thread(sender, friend);
      const postId = await post(sender);
      expect((await send(sender, conv, { sharedPostId: postId })).statusCode).toBe(201);

      await setMe(friend, { whoCanMessage: 'followers' });
      const refused = await send(sender, conv, { sharedPostId: postId, body: 'see this' });
      expect(refused.statusCode).toBe(403);
      expect(refused.json()).toMatchObject(NOT_ACCEPTING);
      // A plain message in the same thread still goes through (grandfathered).
      expect((await send(sender, conv, { body: 'still here' })).statusCode).toBe(201);

      // Following them satisfies 'followers' again.
      await follow(sender, friend);
      expect((await send(sender, conv, { sharedPostId: postId })).statusCode).toBe(201);
    });

    it('refuses a share when messages are off, when they are private and unfollowed, and across a block', async () => {
      const sender = await signup(app);
      const postId = await post(sender);

      const off = await signup(app);
      const c1 = await thread(sender, off);
      await setMe(off, { allowMessages: false });
      expect((await send(sender, c1, { sharedPostId: postId })).json()).toMatchObject(NOT_ACCEPTING);

      const priv = await signup(app);
      const c2 = await thread(sender, priv);
      await setMe(priv, { isPrivate: true });
      expect((await send(sender, c2, { sharedPostId: postId })).json()).toMatchObject(NOT_ACCEPTING);

      const following = await signup(app);
      const c3 = await thread(sender, following);
      await setMe(following, { whoCanMessage: 'following' });
      expect((await send(sender, c3, { sharedPostId: postId })).json()).toMatchObject(NOT_ACCEPTING);
      await follow(following, sender); // they follow the sender → allowed again
      expect((await send(sender, c3, { sharedPostId: postId })).statusCode).toBe(201);

      const blocker = await signup(app);
      const c4 = await thread(sender, blocker);
      await inject(blocker, 'POST', `/blocks/${sender.user.id}`);
      const blockedShare = await send(sender, c4, { sharedPostId: postId });
      expect(blockedShare.statusCode).toBe(403);
      expect(blockedShare.json()).toMatchObject(NOT_ACCEPTING);
      // A plain DM across a block keeps its own code.
      expect((await send(sender, c4, { body: 'hello?' })).json().code).toBe('Blocked');
    });

    it('refuses a share to a deactivated or deleted account, and a new thread with one', async () => {
      const sender = await signup(app);
      const postId = await post(sender);

      const away = await signup(app);
      const conv = await thread(sender, away);
      await setStatus(away, 'deactivated');
      expect((await send(sender, conv, { sharedPostId: postId })).json()).toMatchObject(NOT_ACCEPTING);
      // The existing thread itself is still found (grandfathered)…
      expect((await startChat(sender, away)).statusCode).toBe(200);
      // …but nobody can START one with an inactive account.
      const fresh = await signup(app);
      const away2 = await signup(app);
      await setStatus(away2, 'pending_deletion');
      const refused = await startChat(fresh, away2);
      expect(refused.statusCode).toBe(403);
      expect(refused.json()).toMatchObject(NOT_ACCEPTING);

      const gone = await signup(app);
      const conv2 = await thread(sender, gone);
      await markDeleted(gone);
      expect((await send(sender, conv2, { sharedPostId: postId })).json()).toMatchObject(NOT_ACCEPTING);
      expect((await startChat(fresh, gone)).json()).toMatchObject(NOT_ACCEPTING);
    });
  });

  describe('PostUnavailable', () => {
    it('refuses a missing, deleted or not-yet-published post', async () => {
      const sender = await signup(app);
      const friend = await signup(app);
      const conv = await thread(sender, friend);

      const missing = await send(sender, conv, { sharedPostId: 'pst_does_not_exist' });
      expect(missing.statusCode).toBe(404);
      expect(missing.json()).toMatchObject(UNAVAILABLE);

      const deleted = await post(sender);
      await inject(sender, 'DELETE', `/posts/${deleted}`);
      expect((await send(sender, conv, { sharedPostId: deleted })).json()).toMatchObject(UNAVAILABLE);

      const scheduled = await post(sender, { content: 'later', scheduledAt: Date.now() + 60 * 60 * 1000 });
      expect((await send(sender, conv, { sharedPostId: scheduled })).json()).toMatchObject(UNAVAILABLE);
    });

    it('refuses a post the RECIPIENT cannot open (author blocked them, or author deactivated)', async () => {
      const sender = await signup(app);
      const friend = await signup(app);
      const author = await signup(app);
      const conv = await thread(sender, friend);
      const postId = await post(author);

      await inject(author, 'POST', `/blocks/${friend.user.id}`);
      const res = await send(sender, conv, { sharedPostId: postId });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject(UNAVAILABLE);

      await inject(author, 'DELETE', `/blocks/${friend.user.id}`);
      expect((await send(sender, conv, { sharedPostId: postId })).statusCode).toBe(201);

      await setStatus(author, 'deactivated');
      expect((await send(sender, conv, { sharedPostId: postId })).json()).toMatchObject(UNAVAILABLE);
    });

    it('refuses a post the SENDER cannot open (they blocked its author)', async () => {
      const sender = await signup(app);
      const friend = await signup(app);
      const author = await signup(app);
      const conv = await thread(sender, friend);
      const postId = await post(author);
      await inject(sender, 'POST', `/blocks/${author.user.id}`);
      expect((await send(sender, conv, { sharedPostId: postId })).json()).toMatchObject(UNAVAILABLE);
    });
  });

  describe('share shape', () => {
    it('returns the hydrated share in the send response, identical to the thread', async () => {
      const sender = await signup(app);
      const friend = await signup(app);
      const conv = await thread(sender, friend);
      // No mediaType sent: the server infers it from the first URL.
      const postId = await post(sender, {
        content: 'a clip',
        media: [CLIP],
        mediaMeta: [{ width: 1080, height: 1920, duration: 3 }],
      });

      const sent = await send(sender, conv, { sharedPostId: postId, body: 'watch this' });
      expect(sent.statusCode).toBe(201);
      const msg = sent.json().message;
      expect(msg).toMatchObject({
        body: 'watch this',
        sharedPostId: postId,
        deletedForEveryone: false,
        sharedPost: {
          id: postId,
          media: [CLIP],
          mediaMeta: [{ width: 1080, height: 1920, duration: 3 }],
          mediaType: 'video',
          content: 'a clip',
          author: { id: sender.user.id, username: sender.user.username },
        },
      });

      const inThread = (await messages(friend, conv)).find((m) => m.id === msg.id)!;
      expect(inThread.sharedPost).toEqual(msg.sharedPost);
      expect(inThread.sharedPostId).toBe(postId);

      // A plain message carries the fields too, empty.
      const plain = (await send(sender, conv, { body: 'hi' })).json().message;
      expect(plain).toMatchObject({ sharedPostId: null, sharedPost: null, deletedForEveryone: false });
    });

    it('reports mediaMeta as [] when unknown and normalises a NULL mediaType everywhere', async () => {
      const sender = await signup(app);
      const friend = await signup(app);
      const conv = await thread(sender, friend);
      const photo = await post(sender, { content: '', media: ['https://cdn.example.com/p/pic.JPEG?x=1'] });
      const text = await post(sender, { content: 'just words' });

      const a = (await send(sender, conv, { sharedPostId: photo })).json().message.sharedPost;
      expect(a.mediaType).toBe('image');
      expect(a.mediaMeta).toEqual([]);
      const b = (await send(sender, conv, { sharedPostId: text })).json().message.sharedPost;
      expect(b.mediaType).toBeNull();
      expect(b.media).toEqual([]);

      // The post serializer agrees (feed, profile, detail…).
      expect((await inject(friend, 'GET', `/posts/${photo}`)).json().post.mediaType).toBe('image');
      // A stored type always wins over the extension.
      const tagged = await post(sender, { content: '', media: [CLIP], mediaType: 'image' });
      expect((await inject(friend, 'GET', `/posts/${tagged}`)).json().post.mediaType).toBe('image');
    });

    it('nulls sharedPost (keeping sharedPostId) for a viewer who can no longer open the post', async () => {
      const sender = await signup(app);
      const friend = await signup(app);
      const author = await signup(app);
      const conv = await thread(sender, friend);
      const postId = await post(author, { content: 'by someone else', media: [CLIP] });
      const msgId = (await send(sender, conv, { sharedPostId: postId })).json().message.id;
      const card = async (viewer: TestUser) => (await messages(viewer, conv)).find((m) => m.id === msgId)!;

      // Author blocks the recipient: only the recipient loses the card.
      await inject(author, 'POST', `/blocks/${friend.user.id}`);
      expect((await card(friend)).sharedPost).toBeNull();
      expect((await card(friend)).sharedPostId).toBe(postId);
      expect((await card(sender)).sharedPost?.id).toBe(postId);
      await inject(author, 'DELETE', `/blocks/${friend.user.id}`);
      expect((await card(friend)).sharedPost?.id).toBe(postId);

      // Unpublished again (rescheduled): nobody can open it.
      await getDb().prepare('UPDATE posts SET scheduled_at = ? WHERE id = ?').run(Date.now() + 3_600_000, postId);
      expect((await card(sender)).sharedPost).toBeNull();
      await getDb().prepare('UPDATE posts SET scheduled_at = NULL WHERE id = ?').run(postId);

      // Author deactivated: gone for both, id kept.
      await setStatus(author, 'deactivated');
      expect((await card(sender)).sharedPost).toBeNull();
      expect((await card(friend)).sharedPostId).toBe(postId);
    });
  });

  describe('inbox lastMessage', () => {
    it('labels a share with its normalised type and a document with its name', async () => {
      const sender = await signup(app);
      const friend = await signup(app);
      const conv = await thread(sender, friend);
      const clip = await post(sender, { content: '', media: [CLIP] });

      await send(sender, conv, { sharedPostId: clip });
      expect((await inboxRow(friend, conv)).lastMessage).toMatchObject({
        body: '',
        sharedPostId: clip,
        sharedPostMediaType: 'video',
        documentName: null,
        deletedForEveryone: false,
      });

      await send(sender, conv, { body: '', mediaUrl: 'https://cdn.example.com/d/report.pdf', document: { name: 'Q3 report.pdf', size: 2048 } });
      expect((await inboxRow(friend, conv)).lastMessage).toMatchObject({
        documentName: 'Q3 report.pdf',
        sharedPostId: null,
        sharedPostMediaType: null,
      });
    });

    it('still labels a clip deleted after it was shared; only a row that is gone loses the label', async () => {
      const sender = await signup(app);
      const friend = await signup(app);
      const conv = await thread(sender, friend);
      const clip = await post(sender, { content: '', media: [CLIP] });
      await send(sender, conv, { sharedPostId: clip });

      // A post delete is soft: the thread's card is unavailable…
      expect((await inject(sender, 'DELETE', `/posts/${clip}`)).statusCode).toBe(200);
      expect((await messages(friend, conv)).find((m) => m.sharedPostId === clip)!.sharedPost).toBeNull();
      // …but the row keeps its media, so the inbox still says what was shared.
      expect((await inboxRow(friend, conv)).lastMessage).toMatchObject({ sharedPostId: clip, sharedPostMediaType: 'video' });

      // A hard delete (an account purge) nulls the FK, and with it both fields.
      await getDb().prepare('DELETE FROM posts WHERE id = ?').run(clip);
      expect((await inboxRow(friend, conv)).lastMessage).toMatchObject({ sharedPostId: null, sharedPostMediaType: null });
    });

    it('a message deleted for everyone previews as a bare tombstone, and its share is cleared', async () => {
      const sender = await signup(app);
      const friend = await signup(app);
      const conv = await thread(sender, friend);
      const clip = await post(sender, { content: '', media: [CLIP] });
      const msgId = (await send(sender, conv, { sharedPostId: clip, body: 'note' })).json().message.id;

      const del = await inject(sender, 'POST', `/conversations/${conv}/messages/${msgId}/delete`, { scope: 'everyone' });
      expect(del.statusCode).toBe(200);
      for (const viewer of [sender, friend]) {
        expect((await inboxRow(viewer, conv)).lastMessage).toEqual({
          body: '',
          senderId: sender.user.id,
          createdAt: expect.any(Number),
          mediaUrl: null,
          sharedPostId: null,
          sharedPostMediaType: null,
          documentName: null,
          deletedForEveryone: true,
        });
      }
      const row = (await getDb().prepare('SELECT shared_post_id FROM messages WHERE id = ?').get(msgId)) as {
        shared_post_id: string | null;
      };
      expect(row.shared_post_id).toBeNull();

      // A document wiped the same way loses its name.
      const docId = (
        await send(sender, conv, { mediaUrl: 'https://cdn.example.com/d/x.pdf', document: { name: 'x.pdf', size: 1 } })
      ).json().message.id;
      await inject(sender, 'POST', `/conversations/${conv}/messages/${docId}/delete`, { scope: 'everyone' });
      expect((await inboxRow(friend, conv)).lastMessage).toMatchObject({ documentName: null, deletedForEveryone: true });
    });

    it('skips messages the viewer deleted for themselves', async () => {
      const sender = await signup(app);
      const friend = await signup(app);
      const conv = await thread(sender, friend);
      await send(sender, conv, { body: 'first' });
      const second = (await send(sender, conv, { body: 'second' })).json().message.id;

      await inject(friend, 'POST', `/conversations/${conv}/messages/${second}/delete`, { scope: 'me' });
      expect((await inboxRow(friend, conv)).lastMessage.body).toBe('first');
      // Only for them — the sender still previews the newest.
      expect((await inboxRow(sender, conv)).lastMessage.body).toBe('second');

      // Everything deleted for me → no preview at all.
      const first = (await messages(friend, conv)).find((m) => m.body === 'first')!;
      await inject(friend, 'POST', `/conversations/${conv}/messages/${first.id}/delete`, { scope: 'me' });
      expect((await inboxRow(friend, conv)).lastMessage).toBeNull();
    });
  });

  describe('share notification + share count', () => {
    const notificationFor = async (to: TestUser, conversationId: string) => {
      const rows = (await getDb()
        .prepare(`SELECT payload_json FROM notifications WHERE user_id = ? AND conversation_id = ? ORDER BY created_at DESC`)
        .all(to.user.id, conversationId)) as { payload_json: string }[];
      return JSON.parse(rows[0].payload_json) as Record<string, unknown>;
    };
    const lastPushTo = (to: TestUser) =>
      vi
        .mocked(pushTo)
        .mock.calls.filter(([userId]) => userId === to.user.id)
        .map(([, p]) => p)
        .pop()!;

    it("says '<name> shared a clip with you' for a clip with no note, and carries sharedPostId", async () => {
      const sender = await signup(app, { name: 'Asha Rao' });
      const friend = await signup(app);
      await follow(friend, sender); // not a message request
      const conv = await thread(sender, friend);
      const clip = await post(sender, { content: '', media: [CLIP] });
      await send(sender, conv, { sharedPostId: clip });

      const n = await notificationFor(friend, conv);
      expect(n.messagePreview).toBe('Asha Rao shared a clip with you');
      expect(n.sharedPostId).toBe(clip);
      expect(lastPushTo(friend)).toMatchObject({ title: 'Asha Rao shared a clip with you', type: 'message', conversationId: conv });
    });

    it("says '<name> shared a post with you' for anything that isn't a video", async () => {
      const sender = await signup(app, { name: 'Asha Rao' });
      const friend = await signup(app);
      const conv = await thread(sender, friend);
      const photo = await post(sender, { content: 'pic', media: ['https://cdn.example.com/p/a.png'] });
      await send(sender, conv, { sharedPostId: photo, body: '   ' }); // whitespace = no note

      const n = await notificationFor(friend, conv);
      expect(n.messagePreview).toBe('Asha Rao shared a post with you');
      expect(n.sharedPostId).toBe(photo);
      expect(lastPushTo(friend).title).toBe('Asha Rao shared a post with you');
      // The whitespace note was not stored as a body either.
      expect((await messages(friend, conv)).pop()!.body).toBe('');
    });

    it('a share WITH a note keeps the note as the preview', async () => {
      const sender = await signup(app, { name: 'Asha Rao' });
      const friend = await signup(app);
      await follow(friend, sender);
      const conv = await thread(sender, friend);
      const clip = await post(sender, { content: '', media: [CLIP] });
      await send(sender, conv, { sharedPostId: clip, body: 'lol look' });

      const n = await notificationFor(friend, conv);
      expect(n.messagePreview).toBe('lol look');
      expect(n.sharedPostId).toBe(clip);
      expect(lastPushTo(friend)).toMatchObject({ title: 'Asha Rao', body: 'lol look' });
    });

    it("records a post_shares row on the 'dm' channel and counts it on the post", async () => {
      const sender = await signup(app);
      const friend = await signup(app);
      const conv = await thread(sender, friend);
      const postId = await post(sender);
      await send(sender, conv, { sharedPostId: postId });
      await send(sender, conv, { body: 'not a share' });

      const rows = (await getDb()
        .prepare('SELECT user_id, channel FROM post_shares WHERE post_id = ?')
        .all(postId)) as { user_id: string; channel: string }[];
      expect(rows).toEqual([{ user_id: sender.user.id, channel: 'dm' }]);
      expect((await inject(sender, 'GET', `/posts/${postId}`)).json().post.shares).toBe(1);

      // A refused share records nothing.
      await setMe(friend, { allowMessages: false });
      await send(sender, conv, { sharedPostId: postId });
      expect(((await getDb().prepare('SELECT COUNT(*) AS c FROM post_shares WHERE post_id = ?').get(postId)) as { c: number }).c).toBe(1);
    });
  });
});

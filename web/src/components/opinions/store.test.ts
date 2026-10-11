import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

// The thread loads, votes and deletes go through these; nothing reaches the network.
vi.mock('@/lib/api/opinions', async (orig) => {
  const actual = await orig<typeof import('@/lib/api/opinions')>();
  return { ...actual, fetchLTopic: vi.fn(), voteOpinion: vi.fn(), deleteOpinion: vi.fn(), deleteLTopic: vi.fn() };
});

// Every case below is a signed-in action. Since 2026-10-11 reading Opinions is
// public and the store gates its WRITES on the saved token (`gateWrite`), so a
// token has to be present or each vote/delete is swallowed in favour of a
// sign-in prompt.
beforeAll(() => localStorage.setItem('lokips_token', 'test-token'));

import { deleteLTopic, deleteOpinion, fetchLTopic, voteOpinion, type ApiLTopic, type ApiOpinion } from '@/lib/api/opinions';
import { useOpinions } from './store';

const topic: ApiLTopic = {
  id: 't', slug: 'x', name: 'L.x', description: 'd', logo: null,
  createdAt: 0, opinionCount: 4, views: 0, creatorHandle: 'c', isSaved: false,
};
const opinion = (id: string, upvotes: number, createdAt: number): ApiOpinion => ({
  id, topicId: 't', authorOpinionId: 'opinionAAAAAA', text: id, avatarSeed: 's',
  upvotes, downvotes: 0, views: 0, createdAt, myVote: null, isSaved: false, isMine: false,
});

/**
 * The "downvote lands on the wrong opinion" bug (Opinions spec, 2026-10-01):
 * only the clicked id changes, and the thread re-ranks on the server's answer —
 * not on the optimistic click, which slid the card out from under the pointer.
 */
describe('opinion votes', () => {
  beforeEach(() => vi.mocked(voteOpinion).mockReset());

  it('change only the clicked opinion, and re-rank on the server answer', async () => {
    const [a, b, c, d] = [opinion('a', 2, 4), opinion('b', 1, 3), opinion('c', 1, 2), opinion('d', 0, 1)];
    vi.mocked(fetchLTopic).mockResolvedValue({ topic, opinions: [d, c, b, a], nextCursor: null, focus: null });
    let answer!: (o: ApiOpinion) => void;
    vi.mocked(voteOpinion).mockReturnValue(new Promise((resolve) => (answer = resolve)));

    await useOpinions.getState().loadThread('x');
    const ids = () => useOpinions.getState().threads.t.ids;
    expect(ids()).toEqual(['a', 'b', 'c', 'd']);

    useOpinions.getState().vote('b', 'down');
    expect(voteOpinion).toHaveBeenCalledWith('b', 'down');
    const now = useOpinions.getState().opinions;
    expect(now.b).toMatchObject({ upvotes: 1, downvotes: 1, myVote: 'down' });
    expect([now.a, now.c, now.d]).toEqual([a, c, d]);
    expect(ids()).toEqual(['a', 'b', 'c', 'd']); // b keeps its slot until the server answers

    answer({ ...b, downvotes: 1, myVote: 'down' });
    await Promise.resolve();
    // b is now score 0: below c (score 1), above d (score 0, fewer upvotes).
    expect(ids()).toEqual(['a', 'c', 'b', 'd']);
    expect(useOpinions.getState().flashId).toBe('b');
  });
});

/**
 * Item 5 of the 2026-10-04 request: an L.Topic's creator may delete it, and an
 * opinion's author may delete the opinion. Whatever goes must leave every list
 * at once — the thread, home, My Opinions, and Saved / the profile tab, which
 * keep only ids and read the rest from the store's maps.
 */
describe('deleting', () => {
  beforeEach(() => {
    vi.mocked(deleteOpinion).mockReset();
    vi.mocked(deleteLTopic).mockReset();
    useOpinions.setState({
      topics: { t: { ...topic, opinionCount: 2, isMine: true }, u: { ...topic, id: 'u', slug: 'y', name: 'L.y' } },
      opinions: { a: opinion('a', 1, 2), b: opinion('b', 0, 1), z: { ...opinion('z', 0, 1), topicId: 'u' } },
      threads: { t: { ids: ['a', 'b'], cursor: null }, u: { ids: ['z'], cursor: null } },
      homeIds: ['t', 'u'],
      mineIds: ['a', 'z'],
      composeTopicId: 't',
      toast: null,
    });
  });

  it('an opinion leaves its thread, My Opinions and the map, and its topic count drops', async () => {
    vi.mocked(deleteOpinion).mockResolvedValue({ ok: true });
    await useOpinions.getState().removeOpinion('a');
    const s = useOpinions.getState();
    expect(deleteOpinion).toHaveBeenCalledWith('a');
    expect(s.opinions.a).toBeUndefined();
    expect(s.threads.t.ids).toEqual(['b']);
    expect(s.mineIds).toEqual(['z']);
    expect(s.topics.t.opinionCount).toBe(1);
    expect(s.toast).toBe('Opinion deleted');
  });

  it('a refused opinion delete keeps everything and toasts why', async () => {
    vi.mocked(deleteOpinion).mockRejectedValue(new Error('not your opinion'));
    await useOpinions.getState().removeOpinion('a');
    const s = useOpinions.getState();
    expect(s.opinions.a).toBeDefined();
    expect(s.threads.t.ids).toEqual(['a', 'b']);
    expect(s.topics.t.opinionCount).toBe(2);
    expect(s.toast).toBe('not your opinion');
  });

  it('a topic takes all its opinions with it, from every list', async () => {
    vi.mocked(deleteLTopic).mockResolvedValue({ ok: true });
    await expect(useOpinions.getState().removeTopic('t')).resolves.toBe(true);
    const s = useOpinions.getState();
    expect(deleteLTopic).toHaveBeenCalledWith('t');
    expect(s.topics.t).toBeUndefined();
    expect(s.threads.t).toBeUndefined();
    expect(Object.keys(s.opinions)).toEqual(['z']); // the other topic's opinion stays
    expect(s.homeIds).toEqual(['u']);
    expect(s.mineIds).toEqual(['z']);
    expect(s.composeTopicId).toBeNull(); // no sheet left open on a topic that's gone
    expect(s.toast).toBe('Topic deleted');
  });

  it('a refused topic delete changes nothing and toasts why', async () => {
    vi.mocked(deleteLTopic).mockRejectedValue(new Error('not your topic'));
    await expect(useOpinions.getState().removeTopic('t')).resolves.toBe(false);
    const s = useOpinions.getState();
    expect(s.topics.t).toBeDefined();
    expect(s.homeIds).toEqual(['t', 'u']);
    expect(Object.keys(s.opinions)).toEqual(['a', 'b', 'z']);
    expect(s.toast).toBe('not your topic');
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';

// The thread loads and votes go through these; nothing reaches the network.
vi.mock('@/lib/api/opinions', async (orig) => {
  const actual = await orig<typeof import('@/lib/api/opinions')>();
  return { ...actual, fetchLTopic: vi.fn(), voteOpinion: vi.fn() };
});

import { fetchLTopic, voteOpinion, type ApiLTopic, type ApiOpinion } from '@/lib/api/opinions';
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

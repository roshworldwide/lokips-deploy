import { describe, it, expect } from 'vitest';
import { dedupeFeedPosts } from './feedOrder';

describe('dedupeFeedPosts', () => {
  it("keeps the server's order (followed → trending → others) and only drops repeats", () => {
    const batch = [
      { id: 'followed-new', timestamp: '2026-10-01T00:00:00Z' },
      { id: 'trending-old', timestamp: '2026-09-01T00:00:00Z' },
      { id: 'random-newest', timestamp: '2026-10-03T00:00:00Z' },
      { id: 'trending-old', timestamp: '2026-09-01T00:00:00Z' },
    ];
    // Not re-sorted newest-first: that used to put "random-newest" on top.
    expect(dedupeFeedPosts(batch).map((p) => p.id)).toEqual(['followed-new', 'trending-old', 'random-newest']);
  });

  it("keeps the viewer's just-created post on top (addPost prepends it)", () => {
    expect(dedupeFeedPosts([{ id: 'mine' }, { id: 'a' }, { id: 'b' }]).map((p) => p.id)).toEqual(['mine', 'a', 'b']);
  });
});

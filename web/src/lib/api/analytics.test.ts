import { describe, it, expect } from 'vitest';
import {
  decodeAnalyticsDashboard,
  engagementRate,
  formatEngagementRate,
  totalEngagement,
} from '@/lib/api/analytics';

const CURRENT = {
  overview: {
    totalPosts: 4, totalLikes: 6, totalReplies: 3, totalReposts: 1, totalImpressions: 200,
    totalFollowers: 9, totalTools: 0, profileViews: 5, toolImpressions: 7,
  },
  topPosts: [{ id: 'p1', content: 'hi', likes: 6, replies: 3, reposts: 1, impressions: 150 }],
  topTools: [] as unknown[],
};

// The shape served before the bot-free fields were added.
const OLDER = {
  overview: {
    totalPosts: 4, totalLikes: 6, totalReposts: 1, totalImpressions: 200,
    totalFollowers: 9, totalTools: 0, profileViews: 5,
  },
  topPosts: [{ id: 'p1', content: 'hi', likes: 6, impressions: 150 }],
  topTools: [{ id: 't1', name: 'Tool', views: 2, likes: 1 }],
};

describe('decodeAnalyticsDashboard', () => {
  it('decodes totalReplies and topPosts replies/reposts when present', () => {
    const d = decodeAnalyticsDashboard(CURRENT);
    expect(d.overview.totalReplies).toBe(3);
    expect(d.overview.toolImpressions).toBe(7);
    expect(d.topPosts[0]).toEqual({ id: 'p1', content: 'hi', likes: 6, replies: 3, reposts: 1, impressions: 150 });
  });

  it('leaves the newer fields undefined on an older server', () => {
    const d = decodeAnalyticsDashboard(OLDER);
    expect(d.overview.totalReplies).toBeUndefined();
    expect(d.overview.toolImpressions).toBeUndefined();
    expect(d.topPosts[0].replies).toBeUndefined();
    expect(d.topPosts[0].reposts).toBeUndefined();
    expect(d.topTools).toHaveLength(1);
  });

  it('accepts numeric strings and survives a malformed body', () => {
    const d = decodeAnalyticsDashboard({ overview: { totalLikes: '12', totalReplies: '2' } });
    expect(d.overview.totalLikes).toBe(12);
    expect(d.overview.totalReplies).toBe(2);
    expect(d.topPosts).toEqual([]);
    expect(decodeAnalyticsDashboard(null).overview.totalImpressions).toBe(0);
  });
});

describe('engagement rate', () => {
  it('is (likes + replies + reposts) / impressions', () => {
    const o = decodeAnalyticsDashboard(CURRENT).overview;
    expect(totalEngagement(o)).toBe(10);
    expect(engagementRate(o)).toBeCloseTo(0.05);
    expect(formatEngagementRate(o)).toBe('5.0%');
  });

  it('counts no replies when the server does not send them', () => {
    expect(totalEngagement(decodeAnalyticsDashboard(OLDER).overview)).toBe(7);
  });

  it('is 0 with no impressions and a dash when the dashboard is unavailable', () => {
    const o = decodeAnalyticsDashboard({ overview: { totalLikes: 3 } }).overview;
    expect(engagementRate(o)).toBe(0);
    expect(formatEngagementRate(null)).toBe('—');
  });
});

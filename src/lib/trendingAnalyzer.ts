export interface TrendingTopic {
  id: string;
  rank: number;
  hashtag: string;
  category: string;
  postCount: number;
  trendingScore: number;
  recentCount: number;
  uniqueUsers: number;
}

export function analyzeTrending(): TrendingTopic[] { return []; }
export function getCachedTrending(): TrendingTopic[] { return []; }
export function invalidateTrendingCache(): void {}
export function runStartupTrendingAnalysis(): void {}

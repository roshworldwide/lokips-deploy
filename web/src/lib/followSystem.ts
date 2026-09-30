export interface User {
  id: string;
  name: string;
  username: string;
  bio: string;
  profession: string;
  category: string;
  verified: boolean;
  followers: number;
  following: number;
  posts: number;
  avatar?: string;
  location?: string;
  website?: string;
}

export const SUGGESTED_USERS: User[] = [];

export const FollowManager = {
  follow(_userId: string): void {},
  unfollow(_userId: string): void {},
  isFollowing(_userId: string): boolean { return false; },
  getFollowerCount(_userId: string): number { return 0; },
  getSuggestedUsers(_limit?: number): User[] { return []; },
  getRecommendations(): User[] { return []; },
};

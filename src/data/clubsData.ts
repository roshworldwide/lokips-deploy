export interface ClubMember {
  id: string;
  name: string;
  username: string;
  avatar: string;
  role: 'admin' | 'member';
  joinedDate: string;
  isVerified?: boolean;
}

export interface ClubPost {
  id: string;
  author: ClubMember;
  content: string;
  timestamp: string;
  likes: number;
  comments: number;
  reposts: number;
  isLiked: boolean;
  isReposted: boolean;
  images?: string[];
}

export interface ClubDetails {
  id: string;
  name: string;
  description: string;
  category: string;
  memberCount: number;
  isPrivate: boolean;
  coverImage?: string;
  avatar: string;
  isJoined: boolean;
  isVerified: boolean;
  createdDate: string;
  location: string;
  website?: string;
  joinPolicy: 'everyone' | 'approval' | 'invite';
  tags: string[];
  rules: Array<{ id: string; title: string; description: string }>;
  admins: ClubMember[];
  recentMembers: Array<{ id: string; name: string; username: string; avatar: string; role: 'member'; joinedDate: string }>;
  topPosts: ClubPost[];
  latestPosts: ClubPost[];
  isUserCreated?: boolean;
  ownerId?: string;
  createdBy?: string;
  adminIds?: string[];
}

export const clubsData: Record<string, ClubDetails> = {};

export const getClubById = (_clubId: string): ClubDetails | null => null;

export const getAllClubIds = (): string[] => [];

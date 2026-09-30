import { User, AITool, Post } from '@/lib/index';

export interface Review {
  id: string;
  toolId: string;
  userId: string;
  userName: string;
  userAvatar: string;
  rating: number;
  comment: string;
  timestamp: string;
}

export const demoUsers: User[] = [];
export const demoAITools: AITool[] = [];
export const demoPosts: Post[] = [];

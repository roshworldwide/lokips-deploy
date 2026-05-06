import React, { createContext, useContext, useState, useEffect } from 'react';
import { Post, User } from '@/lib/index';

// Simple demo data fallback
const DEMO_POSTS: Post[] = [];
const DEMO_USERS: User[] = [];

// User interests categories
export const INTEREST_CATEGORIES = [
  'Technology', 'AI & Machine Learning', 'Web Development', 'Mobile Development',
  'Data Science', 'Cybersecurity', 'Cloud Computing', 'DevOps',
  'Design', 'UI/UX', 'Graphic Design', 'Product Design',
  'Business', 'Entrepreneurship', 'Marketing', 'Finance',
  'Science', 'Research', 'Innovation', 'Startups',
  'Gaming', 'Entertainment', 'Sports', 'Travel',
  'Health', 'Fitness', 'Lifestyle', 'Food',
  'Education', 'Career', 'Productivity', 'News'
];

// Suggested accounts for new users
export const SUGGESTED_ACCOUNTS = [
  { id: 'u1', username: 'sarah_chen', name: 'Sarah Chen', category: 'AI & Machine Learning', followers: 15200 },
  { id: 'u2', username: 'alex_dev', name: 'Alex Rivera', category: 'Web Development', followers: 8900 },
  { id: 'u3', username: 'jordan_design', name: 'Jordan Kim', category: 'UI/UX', followers: 12400 },
  { id: 'u4', username: 'marcus_data', name: 'Marcus Johnson', category: 'Data Science', followers: 9800 },
  { id: 'u5', username: 'emily_startup', name: 'Emily Davis', category: 'Entrepreneurship', followers: 18600 },
  { id: 'u6', username: 'david_security', name: 'David Wilson', category: 'Cybersecurity', followers: 7300 },
  { id: 'u7', username: 'lisa_mobile', name: 'Lisa Zhang', category: 'Mobile Development', followers: 11200 },
  { id: 'u8', username: 'ryan_cloud', name: 'Ryan Thompson', category: 'Cloud Computing', followers: 14500 }
];

interface UserProfile {
  id: string;
  interests: string[];
  following: string[];
  followers: string[];
}

interface SimpleFeedContextType {
  userProfile: UserProfile | null;
  setUserInterests: (interests: string[]) => void;
  followUser: (userId: string) => void;
  unfollowUser: (userId: string) => void;
  getSuggestedAccounts: (interests: string[]) => typeof SUGGESTED_ACCOUNTS;
  initializeNewUser: (userId: string, interests: string[], initialFollows: string[]) => void;
}

const SimpleFeedContext = createContext<SimpleFeedContextType | undefined>(undefined);

export function SimpleFeedProvider({ children }: { children: React.ReactNode }) {
  const [userProfiles, setUserProfiles] = useState<Record<string, UserProfile>>({});

  // Initialize new user
  const initializeNewUser = (userId: string, interests: string[], initialFollows: string[]) => {
    const newProfile: UserProfile = {
      id: userId,
      interests,
      following: initialFollows,
      followers: []
    };
    
    setUserProfiles(prev => ({
      ...prev,
      [userId]: newProfile
    }));
    
    console.log('👤 New user initialized:', userId, 'with interests:', interests);
  };

  // Set user interests
  const setUserInterests = (interests: string[]) => {
    const userId = 'current_user';
    
    setUserProfiles(prev => ({
      ...prev,
      [userId]: {
        ...prev[userId],
        interests
      }
    }));
  };

  // Follow/unfollow users
  const followUser = (targetUserId: string) => {
    const userId = 'current_user';
    
    setUserProfiles(prev => ({
      ...prev,
      [userId]: {
        ...prev[userId],
        following: [...(prev[userId]?.following || []), targetUserId]
      }
    }));
  };

  const unfollowUser = (targetUserId: string) => {
    const userId = 'current_user';
    
    setUserProfiles(prev => ({
      ...prev,
      [userId]: {
        ...prev[userId],
        following: (prev[userId]?.following || []).filter(id => id !== targetUserId)
      }
    }));
  };

  // Get suggested accounts based on interests
  const getSuggestedAccounts = (interests: string[]) => {
    return SUGGESTED_ACCOUNTS
      .filter(account => interests.includes(account.category))
      .sort((a, b) => b.followers - a.followers)
      .slice(0, 8);
  };

  const currentUserProfile = userProfiles['current_user'] || null;

  return (
    <SimpleFeedContext.Provider value={{
      userProfile: currentUserProfile,
      setUserInterests,
      followUser,
      unfollowUser,
      getSuggestedAccounts,
      initializeNewUser
    }}>
      {children}
    </SimpleFeedContext.Provider>
  );
}

export function useSimpleFeed() {
  const context = useContext(SimpleFeedContext);
  if (context === undefined) {
    throw new Error('useSimpleFeed must be used within a SimpleFeedProvider');
  }
  return context;
}
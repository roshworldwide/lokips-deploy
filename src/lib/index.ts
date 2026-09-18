export const ROUTE_PATHS = {
  HOME: '/',
  SOCIAL: '/social',
  VIDEOS: '/videos',
  CLUBS: '/clubs',
  CLUB_DETAIL: '/club/:id',
  AI_NETWORK: '/ai-network',
  MARKETPLACE: '/marketplace',
  PROFILE: '/profile/:username',
  MESSAGES: '/messages',
  PUBLISH: '/publish',
  MANAGE_PROJECTS: '/manage-projects',
  TOOL_DETAIL: '/tool/:id',
  POST_DETAIL: '/post/:postId',
  COLLABORATION: '/project/:projectId/collaboration',
  SAVED: '/saved',
  SETTINGS: '/settings',
  PREMIUM: '/premium',
  FINANCE_OFFICE: '/finance',
  SERVICES: '/services',
  ADS_OFFICE: '/ads-office',
  ANALYTICS: '/analytics',
  DASHBOARD: '/dashboard',
  NOTIFICATIONS: '/notifications',
  SEARCH: '/search',
  SEARCH_RESULTS: '/search/results',
  HELP_CENTRE: '/help',
  CONTACT_SUPPORT: '/contact-support',
  LOGIN: '/login',
  SIGNUP: '/signup',
  AUTH: '/auth',
  MOBILE_CREATE_POST: '/mobile/create-post',
  EDIT_PROFILE: '/edit-profile',
  REVENUE_ANALYTICS: '/revenue-analytics'
} as const;

export type UserType = 'user' | 'company';

export interface User {
  id: string;
  name: string;
  username: string;
  avatar: string;
  banner?: string;
  bio: string;
  birthday?: string;
  type: UserType;
  followers: number;
  following: number;
  isVerified: boolean;
  isPremium?: boolean;
  isPrivate?: boolean;
  whoCanMessage?: "everyone" | "following" | "followers";
  joinedDate: string;
  location?: string;
  website?: string;
  email?: string;
  phone?: string;
  phoneVerified?: boolean;
  allowMessages: boolean;
  isFollowing?: boolean;
  skills?: string[];
  company?: string;
  companyLink?: string;
  currentRole?: string;
  professionalCompany?: string;
  cvPublished?: boolean;
  tagline?: string;
  industry?: string;
  companySize?: string;
  country?: string;
  city?: string;
  address?: string;
  description?: string;
  subscriptionTier?: 'free' | 'portfolio' | 'bureaucrat';
  subscriptionStartedAt?: number | null;
  isOnboarded?: boolean;
  interests?: string[];
  followingList?: string[];
}

export type AIToolCategory = string;

export interface AITool {
  id: string;
  name: string;
  tagline: string;
  description: string;
  technicalSpecs?: string;
  useCases?: string[];
  requirements?: string;
  documentation?: string;
  demoUrl?: string;
  githubUrl?: string;
  price: number | 'free';
  sellerId: string;
  publisherId?: string;
  userId?: string;
  publisherName?: string;
  publisherHandle?: string;
  publisherAvatar?: string | null;
  category: AIToolCategory;
  customCategory?: string;
  rating: number;
  commentsCount: number;
  likesCount: number;
  sharesCount: number;
  impressions?: number;
  tags: string[];
  hashtags: string[];
  type: 'Tools' | 'API Keys';
  listingType?: 'live' | 'offline';
  imageUrl: string;
  image?: string;
  banner?: string;
  bannerUrl?: string;
  publishedAt: string;
  version: string;
  parameters?: string;
  modelSize?: string;
  accuracy?: string;
  performance?: string;
  supportedLanguages?: string[];
  license?: string;
  hasCodeLibrary?: boolean;
  libraries?: any[];
  repositoryUrl?: string;
  contactEmail?: string;
  contactPhone?: string;
  allowMessages: boolean;
  collaborators?: string[];
  collaborationRequests?: string[];
  websiteUrl?: string;
  pricingType?: 'monthly' | 'yearly' | 'one-time';
}

export interface Post {
  id: string;
  userId: string;
  authorName?: string;
  authorHandle?: string;
  authorAvatar?: string | null;
  authorSubscriptionTier?: string;
  content: string;
  media?: string | string[] | null;
  mediaType?: 'image' | 'video';
  likes: number;
  comments: number;
  shares: number;
  reposts: number;
  impressions?: number;
  timestamp: string;
  isLiked?: boolean;
  isReposted?: boolean;
  isSaved?: boolean;
  likedBy?: string[];
  repostedBy?: string[];
  savedBy?: string[];
  isRepost?: boolean;
  originalPostId?: string;
  originalUserId?: string;
  hashtags?: string[];
  threadId?: string;
  threadPosition?: number;
  isThreadHead?: boolean;
  parentId?: string | null;
  isComment?: boolean;
  parentPostId?: string;
  parentCommentId?: string;
  replyLevel?: number;
  images?: string[];
  videos?: string[];
  clubId?: string;
  clubName?: string;
  isClubPost?: boolean;
  replySettings?: {
    permission: 'everyone' | 'following' | 'mentioned' | 'verified';
    canChange: boolean;
  };
  scheduledAt?: number | null;
  isScheduled?: boolean;
}

export interface Message {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  timestamp: string;
  status: 'sent' | 'delivered' | 'read';
}

export interface Comment {
  id: string;
  userId: string;
  toolId: string;
  content: string;
  timestamp: string;
  likes: number;
  impressions?: number;
  isLiked?: boolean;
}

export const MOCK_USERS: User[] = [
  {
    id: 'u1',
    name: 'Sarah Chen',
    username: 'sarah_ai',
    avatar: 'https://images.unsplash.com/photo-1764391801025-9cee2194f564?q=80&w=200&h=200&fit=crop',
    bio: 'Building the future of neural architectures. Senior Researcher at Lokips Labs.',
    type: 'user',
    followers: 12400,
    following: 890,
    isVerified: true,
    joinedDate: '2026-01-12',
    location: 'San Francisco, CA',
    allowMessages: true,
  },
  {
    id: 'c1',
    name: 'NeuralFlow Inc.',
    username: 'neuralflow',
    avatar: 'https://images.unsplash.com/photo-1763739530672-4aadafbd81ff?q=80&w=200&h=200&fit=crop',
    bio: 'Enterprise-grade AI models for the next generation of automation.',
    type: 'company',
    followers: 85000,
    following: 12,
    isVerified: true,
    joinedDate: '2026-02-01',
    location: 'Global',
    allowMessages: true,
  }
];

export const MOCK_AI_TOOLS: AITool[] = [
  {
    id: 't1',
    name: 'GhostCoder Pro',
    tagline: 'Predictive code generation for Rust and Zig.',
    description: 'GhostCoder Pro leverages a custom-tuned 120B parameter model to provide context-aware code completions that are 40% faster than industry standards.',
    price: 4199,
    pricingType: 'monthly',
    sellerId: 'c1',
    category: 'Code',
    rating: 4.8,
    commentsCount: 1240,
    likesCount: 2400,
    sharesCount: 180,
    tags: ['coding', 'rust', 'productivity', 'llm'],
    hashtags: ['#Coding', '#Rust', '#AI'],
    type: 'Tools',
    imageUrl: 'https://images.unsplash.com/photo-1660165458059-57cfb6cc87e5?q=80&w=800&auto=format&fit=crop',
    publishedAt: '2026-02-05',
    version: '2.4.0',
    allowMessages: true,
    collaborators: ['u1', 'u2'],
    websiteUrl: 'https://ghostcoder.dev',
  },
  {
    id: 'm1',
    name: 'Titan-V3 Vision Base',
    tagline: 'Foundation vision model with 0.5ms latency.',
    description: 'A raw weights model designed for edge devices. Optimized for real-time object detection and semantic segmentation.',
    price: 'free',
    pricingType: 'one-time',
    sellerId: 'u1',
    category: 'Computer Vision',
    rating: 4.9,
    commentsCount: 856,
    likesCount: 1700,
    sharesCount: 120,
    tags: ['computer-vision', 'open-weights', 'edge-ai'],
    hashtags: ['#ComputerVision', '#EdgeAI', '#OpenSource'],
    type: 'Tools',
    imageUrl: 'https://images.unsplash.com/photo-1737505599159-5ffc1dcbc08f?q=80&w=800&auto=format&fit=crop',
    publishedAt: '2026-02-06',
    version: '1.0.1',
    parameters: '12B',
    allowMessages: true,
    collaborators: ['u3'],
    websiteUrl: 'https://titan-vision.ai',
  },
  {
    id: 't2',
    name: 'Sonic-X v4',
    tagline: 'Hyper-realistic audio synthesis for game engines.',
    description: 'Sonic-X v4 provides low-latency spatial audio generation. Perfect for AAA game development and immersive VR experiences.',
    price: 16750,
    pricingType: 'yearly',
    sellerId: 'c1',
    category: 'Audio',
    rating: 4.7,
    commentsCount: 450,
    likesCount: 1200,
    sharesCount: 89,
    tags: ['audio', 'synthesis', 'gamedev', 'spatial'],
    hashtags: ['#AudioAI', '#GameDev', '#SpatialAudio'],
    type: 'API Keys',
    imageUrl: 'https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?q=80&w=800&auto=format&fit=crop',
    publishedAt: '2026-02-03',
    version: '4.0.0',
    allowMessages: true,
    collaborators: ['u4', 'u5'],
    websiteUrl: 'https://sonic-x.audio',
  },
  {
    id: 't3',
    name: 'Visionary Canvas',
    tagline: 'AI-native design tool for professional illustrators.',
    description: 'Combines traditional brush controls with deep latent space manipulation for pixel-perfect AI-guided art creation.',
    price: 1260,
    pricingType: 'monthly',
    sellerId: 'u1',
    category: 'Computer Vision',
    rating: 4.5,
    commentsCount: 89,
    likesCount: 89,
    sharesCount: 89,
    tags: ['design', 'art', 'generative', 'creative'],
    hashtags: ['#DigitalArt', '#AIArt', '#CreativeTools'],
    type: 'Tools',
    imageUrl: 'https://images.unsplash.com/photo-1541961017774-22349e4a1262?q=80&w=800&auto=format&fit=crop',
    publishedAt: '2026-02-01',
    version: '0.9.5-beta',
    allowMessages: true,
    collaborators: ['u2'],
    websiteUrl: 'https://visionary-canvas.art',
  },
  {
    id: 't_airevolution1',
    name: 'AI Revolution Platform',
    tagline: 'Democratizing AI for everyone',
    description: 'A comprehensive platform bringing the #AIRevolution to businesses of all sizes. Build, train, and deploy AI models without coding. Perfect for startups and enterprises looking to leverage machine learning.',
    category: 'LLM',
    price: 4999,
    sellerId: 'u1',
    tags: ['AIRevolution', 'MachineLearning', 'NoCode', 'Enterprise'],
    hashtags: ['#AIRevolution', '#MachineLearning', '#NoCode'],
    type: 'Tools',
    likesCount: 3456,
    commentsCount: 234,
    sharesCount: 567,
    rating: 4.8,
    imageUrl: 'https://images.unsplash.com/photo-1677442136019-21780ecad995?q=80&w=800&auto=format&fit=crop',
    publishedAt: '2026-02-05',
    version: '2.1.0',
    allowMessages: true,
    collaborators: [],
    websiteUrl: 'https://airevolution.ai',
  },
  {
    id: 't_climate1',
    name: 'ClimateAI Predictor',
    tagline: 'AI-powered climate change analysis',
    description: 'Advanced #ClimateChange modeling and prediction tool using machine learning. Analyze environmental data, predict weather patterns, and assess climate risks for your region. Essential for sustainability planning.',
    category: 'Data Analytics',
    price: 'free',
    sellerId: 'u2',
    tags: ['ClimateChange', 'Environment', 'DataScience', 'Sustainability'],
    hashtags: ['#ClimateChange', '#Environment', '#Sustainability'],
    type: 'Tools',
    likesCount: 2890,
    commentsCount: 178,
    sharesCount: 445,
    rating: 4.9,
    imageUrl: 'https://images.unsplash.com/photo-1569163139394-de4798aa62b6?q=80&w=800&auto=format&fit=crop',
    publishedAt: '2026-02-04',
    version: '1.5.2',
    allowMessages: true,
    collaborators: ['u3'],
    websiteUrl: 'https://climateai.org',
  },
  {
    id: 't_ml1',
    name: 'ML Studio Pro',
    tagline: 'Professional machine learning toolkit',
    description: 'Complete #MachineLearning development environment with pre-built models, AutoML capabilities, and deployment tools. Supports TensorFlow, PyTorch, and scikit-learn. Perfect for data scientists and ML engineers.',
    category: 'Predictive Analytics',
    price: 7999,
    sellerId: 'u1',
    tags: ['MachineLearning', 'DataScience', 'AI', 'AutoML'],
    hashtags: ['#MachineLearning', '#DataScience', '#AI'],
    type: 'Tools',
    likesCount: 4123,
    commentsCount: 289,
    sharesCount: 678,
    rating: 4.7,
    imageUrl: 'https://images.unsplash.com/photo-1551288049-bebda4e38f71?q=80&w=800&auto=format&fit=crop',
    publishedAt: '2026-02-03',
    version: '3.0.1',
    allowMessages: true,
    collaborators: ['u2'],
    websiteUrl: 'https://mlstudio.pro',
  }
];

export const MOCK_POSTS: Post[] = [
  {
    id: 'p1',
    userId: 'u1',
    authorName: 'Sarah Chen',
    authorHandle: 'sarah_ai',
    authorAvatar: 'https://images.unsplash.com/photo-1764391801025-9cee2194f564?q=80&w=200&h=200&fit=crop',
    content: 'Just pushed a major update to Titan-V3. The latency on mobile GPUs is now under 1ms. Feedback welcome! 🚀 #AI #ComputerVision',
    media: 'https://images.unsplash.com/photo-1749006590324-d6b2e90ab1c0?q=80&w=1200&auto=format&fit=crop',
    likes: 1240,
    comments: 84,
    shares: 230,
    reposts: 156,
    timestamp: '2026-02-06T14:30:00Z',
    isLiked: true,
    isReposted: false,
    hashtags: ['#AI', '#ComputerVision', '#Mobile']
  },
  {
    id: 'p2',
    userId: 'c1',
    authorName: 'NeuralFlow Inc.',
    authorHandle: 'neuralflow',
    authorAvatar: null,
    content: "We're excited to announce our partnership with Lokips. All NeuralFlow premium models will now be available exclusively on the Web Network.",
    likes: 4500,
    comments: 120,
    shares: 890,
    reposts: 678,
    timestamp: '2026-02-06T09:00:00Z',
    isReposted: false,
    hashtags: ['#Partnership', '#AINetwork', '#NeuralFlow']
  },
  {
    id: 'p_spacex1',
    userId: 'u2',
    authorName: 'Alex Chen',
    authorHandle: 'alexchen_dev',
    authorAvatar: null,
    content: 'Incredible launch today! Space X just achieved another milestone with their reusable rocket technology. The future of space exploration is here. #spacex #space',
    media: '',
    likes: 3420,
    comments: 245,
    shares: 567,
    reposts: 423,
    timestamp: '2026-02-08T14:30:00Z',
    isReposted: false,
    hashtags: ['#spacex', '#space']
  },
  {
    id: 'p_computervision1',
    userId: 'u1',
    authorName: 'Sarah Chen',
    authorHandle: 'sarah_ai',
    authorAvatar: 'https://images.unsplash.com/photo-1764391801025-9cee2194f564?q=80&w=200&h=200&fit=crop',
    content: 'Our new #computervision model achieves 98% accuracy on real-time object detection. This is a game-changer for autonomous systems and robotics! 🚀',
    media: 'https://images.unsplash.com/photo-1677442136019-21780ecad995?q=80&w=1200&auto=format&fit=crop',
    likes: 2890,
    comments: 178,
    shares: 445,
    reposts: 334,
    timestamp: '2026-02-08T11:15:00Z',
    isReposted: false,
    hashtags: ['#computervision', '#AI', '#MachineLearning']
  },
  {
    id: 'p_aistartups1',
    userId: 'u3',
    authorName: 'Dr. Elena Rodriguez',
    authorHandle: 'elena_ai_research',
    authorAvatar: null,
    content: 'Excited to announce our seed funding round! Building the next generation of #AIStartups focused on ethical AI and transparency. Join us on this journey! 🚀🤖',
    media: '',
    likes: 1567,
    comments: 89,
    shares: 234,
    reposts: 156,
    timestamp: '2026-02-08T09:45:00Z',
    isReposted: false,
    hashtags: ['#AIStartups', '#StartupLife', '#EthicalAI']
  },
  {
    id: 'p_tts1',
    userId: 'u2',
    authorName: 'Alex Chen',
    authorHandle: 'alexchen_dev',
    authorAvatar: null,
    content: 'Just tested the latest Text to speech AI model - the voice quality is incredibly natural! Perfect for accessibility applications and content creation. Highly recommend checking it out.',
    media: '',
    likes: 2134,
    comments: 145,
    shares: 389,
    reposts: 267,
    timestamp: '2026-02-07T16:20:00Z',
    isReposted: false,
    hashtags: ['#TextToSpeech', '#AI', '#Accessibility']
  },
  {
    id: 'p_quantum1',
    userId: 'u1',
    authorName: 'Sarah Chen',
    authorHandle: 'sarah_ai',
    authorAvatar: 'https://images.unsplash.com/photo-1764391801025-9cee2194f564?q=80&w=200&h=200&fit=crop',
    content: 'Breakthrough in quantum computing! New algorithm reduces error rates by 40%. This could accelerate drug discovery and climate modeling significantly. The future is quantum! ⚛️',
    media: 'https://images.unsplash.com/photo-1635070041078-e363dbe005cb?q=80&w=1200&auto=format&fit=crop',
    likes: 4567,
    comments: 312,
    shares: 789,
    reposts: 623,
    timestamp: '2026-02-07T13:00:00Z',
    isReposted: false,
    hashtags: ['#QuantumComputing', '#Science', '#Innovation']
  },
  {
    id: 'p_remotework1',
    userId: 'u3',
    authorName: 'Dr. Elena Rodriguez',
    authorHandle: 'elena_ai_research',
    authorAvatar: null,
    content: 'Remote work has transformed how we collaborate. Our team is now distributed across 12 countries and productivity has never been higher! #Remotework is the future of work. 🌍💻',
    media: '',
    likes: 1890,
    comments: 156,
    shares: 445,
    reposts: 334,
    timestamp: '2026-02-07T10:30:00Z',
    isReposted: false,
    hashtags: ['#Remotework', '#FutureOfWork', '#DigitalNomad']
  }
];

export const formatCurrency = (amount: number | 'free'): string => {
  if (amount === 'free') return 'Free';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
  }).format(amount);
};

export const formatCompactNumber = (num: number): string => {
  return new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(num);
};

export const formatJoinedDate = (value: string | number | undefined | null): string => {
  if (value === undefined || value === null || value === '') return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
};

export const getRelativeTime = (dateString: string): string => {
  const date = new Date(dateString);
  const now = new Date();
  const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffInSeconds < 60) return 'just now';
  if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)}m`;
  if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)}h`;
  if (diffInSeconds < 604800) return `${Math.floor(diffInSeconds / 86400)}d`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

export function formatImpressions(count: number | undefined): string {
  if (!count || count === 0) return '0';
  
  if (count < 1000) {
    return count.toString();
  } else if (count < 1000000) {
    return (count / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
  } else if (count < 1000000000) {
    return (count / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  } else {
    return (count / 1000000000).toFixed(1).replace(/\.0$/, '') + 'B';
  }
}

export function generateImpressions(likes: number, comments: number, shares: number, itemId?: string): number {
  const totalEngagement = likes + comments + shares;
  
  let multiplier = 25;
  if (itemId) {
    const hash = itemId.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    multiplier = 10 + (hash % 40);
  }
  
  return Math.floor(totalEngagement * multiplier);
}

export function stripMediaFromPost(post: any): any {
  const isBase64 = (s: unknown) =>
    typeof s === 'string' && s.startsWith('data:') && s.length > 50_000;
  const scrubArray = (arr: unknown[]) =>
    arr.map(item => (isBase64(item) ? '[media-stripped]' : item));

  return {
    ...post,
    images: Array.isArray(post.images) ? scrubArray(post.images) : post.images,
    videos: Array.isArray(post.videos) ? scrubArray(post.videos) : post.videos,
    media: Array.isArray(post.media)
      ? scrubArray(post.media)
      : isBase64(post.media)
      ? '[media-stripped]'
      : post.media,
    authorAvatar: isBase64(post.authorAvatar) ? null : post.authorAvatar,
  };
}

export function safeLocalStorageSet(key: string, value: unknown): boolean {
  const attempt = (v: unknown) => {
    try {
      localStorage.setItem(key, JSON.stringify(v));
      return true;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'QuotaExceededError') {
        return false;
      }
      throw e;
    }
  };

  if (attempt(value)) return true;

  if (Array.isArray(value)) {
    const stripped = value.map(item =>
      item && typeof item === 'object' && 'id' in item ? stripMediaFromPost(item) : item
    );
    if (attempt(stripped)) {
      console.warn(`⚠️ safeLocalStorageSet: stripped media from "${key}" to fit quota`);
      return true;
    }
    const trimmed = stripped.slice(0, Math.max(1, Math.floor(stripped.length / 2)));
    if (attempt(trimmed)) {
      console.warn(`⚠️ safeLocalStorageSet: trimmed "${key}" to ${trimmed.length} items to fit quota`);
      return true;
    }
  }

  console.error(`❌ safeLocalStorageSet: could not save "${key}" — localStorage full, skipping.`);
  return false;
}

export const FileFingerprint = {
  async generateHash(file: File): Promise<string> {
    const SAMPLE = 131072;
    const MAX_FULL = 4 * 1024 * 1024;

    const readBlob = (blob: Blob): Promise<ArrayBuffer> =>
      new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = (e) => resolve(e.target!.result as ArrayBuffer);
        fr.onerror = reject;
        fr.readAsArrayBuffer(blob);
      });

    let buffer: ArrayBuffer;

    if (file.size <= MAX_FULL) {
      buffer = await readBlob(file);
    } else {
      const [a, b, c] = await Promise.all([
        readBlob(file.slice(0, SAMPLE)),
        readBlob(file.slice(Math.floor(file.size / 2) - SAMPLE / 2, Math.floor(file.size / 2) + SAMPLE / 2)),
        readBlob(file.slice(file.size - SAMPLE)),
      ]);
      const combined = new Uint8Array(a.byteLength + b.byteLength + c.byteLength);
      combined.set(new Uint8Array(a), 0);
      combined.set(new Uint8Array(b), a.byteLength);
      combined.set(new Uint8Array(c), a.byteLength + b.byteLength);
      buffer = combined.buffer;
    }

    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');

    return `sha256-${hashHex}-${file.size}`;
  },

  async checkFiles(files: File[], currentUserId: string, currentToolId?: string): Promise<any[]> {
    if (!files || files.length === 0) return [];

    const fingerprints: any[] = (() => {
      try { return JSON.parse(localStorage.getItem('lokips_file_fingerprints') || '[]'); }
      catch { return []; }
    })();

    if (fingerprints.length === 0) {
      console.log('🔒 Fingerprint DB is empty — no duplicates possible yet');
      return [];
    }

    const allTools: any[] = [];

    const violations: any[] = [];

    for (const file of files) {
      let hash: string;
      try {
        hash = await FileFingerprint.generateHash(file);
      } catch (e) {
        console.error('Hash generation failed for', file.name, e);
        continue;
      }

      console.log(`🔍 Checking file "${file.name}" (${file.size} bytes) → hash: ${hash}`);

      const matches = fingerprints.filter((fp: any) => {
        if (!fp.hash) return false;
        if (currentToolId && fp.toolId === currentToolId) return false;
        return fp.hash === hash;
      });

      console.log(`🔍 Matches found: ${matches.length}`, matches.map((m: any) => ({ toolId: m.toolId, publisherId: m.publisherId })));

      if (matches.length === 0) continue;

      const match = matches[0];
      const originalTool = allTools.find((t: any) => t.id === match.toolId);
      const type = match.publisherId !== currentUserId ? 'plagiarism' : 'duplicate';

      violations.push({
        fileName: file.name,
        hash,
        originalToolId: match.toolId,
        originalToolName: originalTool?.name || match.toolName || 'an existing project',
        originalPublisherId: match.publisherId,
        originalPublisherName: originalTool?.publisherName || match.publisherName || 'another user',
        type,
      });

      break;
    }

    return violations;
  },

  async registerProject(toolId: string, publisherId: string, toolName: string, files: File[]): Promise<void> {
    if (!files || files.length === 0) return;

    const fingerprints: any[] = (() => {
      try { return JSON.parse(localStorage.getItem('lokips_file_fingerprints') || '[]'); }
      catch { return []; }
    })();

    let added = 0;
    for (const file of files) {
      let hash: string;
      try {
        hash = await FileFingerprint.generateHash(file);
      } catch (e) {
        console.error('Hash generation failed for', file.name, e);
        continue;
      }

      const alreadyExists = fingerprints.some((fp: any) => fp.hash === hash && fp.toolId === toolId);
      if (!alreadyExists) {
        fingerprints.push({
          id: 'fpr-' + Date.now() + '-' + Math.random().toString(36).substr(2, 6),
          hash,
          fileName: file.name,
          fileSize: file.size,
          fileType: file.type || 'application/octet-stream',
          toolId,
          toolName,
          publisherId,
          registeredAt: Date.now(),
        });
        added++;
      }
    }

    try {
      localStorage.setItem('lokips_file_fingerprints', JSON.stringify(fingerprints));
      console.log(`🔒 Registered ${added} new fingerprint(s) for tool "${toolName}" (${toolId}). Total in DB: ${fingerprints.length}`);
    } catch (e) {
      console.error('Failed to save fingerprints', e);
    }
  },

  async registerCollaborationFile(toolId: string, publisherId: string, file: File): Promise<void> {
    try {
      const fingerprints: any[] = JSON.parse(localStorage.getItem('lokips_file_fingerprints') || '[]');
      const hash = await FileFingerprint.generateHash(file);
      if (!fingerprints.some((fp: any) => fp.hash === hash && fp.toolId === toolId)) {
        fingerprints.push({
          id: 'fpr-collab-' + Date.now(),
          hash,
          fileName: file.name,
          fileSize: file.size,
          fileType: file.type || 'unknown',
          toolId,
          publisherId,
          isCollaborationFile: true,
          registeredAt: Date.now(),
        });
        localStorage.setItem('lokips_file_fingerprints', JSON.stringify(fingerprints));
      }
    } catch (e) {
      console.error('registerCollaborationFile failed', e);
    }
  },

  migrateExistingFingerprints(): void {
    const MIGRATION_KEY = 'lokips_fingerprints_migrated_v3';
    if (localStorage.getItem(MIGRATION_KEY)) return;
    localStorage.removeItem('lokips_file_fingerprints');
    localStorage.removeItem('lokips_fingerprints_migrated');
    localStorage.removeItem('lokips_fingerprints_migrated_v2');
    localStorage.setItem(MIGRATION_KEY, 'true');
    console.log('🔒 FileFingerprint v3: cleared legacy hashes — SHA-256 content hashing active');
  },
};
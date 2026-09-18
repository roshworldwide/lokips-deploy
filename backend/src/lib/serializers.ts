export type UserRow = {
  status?: string | null;
  deactivated_at?: number | null;
  deletion_scheduled_at?: number | null;
  id: string;
  name: string;
  username: string;
  email: string;
  bio: string;
  avatar_url: string | null;
  banner_url: string | null;
  type: 'individual' | 'company' | 'club';
  is_verified: number;
  verified_at: number | null;
  is_onboarded: number;
  allow_messages: number;
  email_verified: number;
  email_verified_at: number | null;
  phone: string | null;
  phone_verified: number;
  joined_date: string;
  created_at: number;
  tagline: string | null;
  industry: string | null;
  company_size: string | null;
  country: string | null;
  city: string | null;
  address: string | null;
  description: string | null;
  current_role: string | null;
  professional_company: string | null;
  company_link: string | null;
  website: string | null;
  location: string | null;
  subscription_tier: 'free' | 'portfolio' | 'bureaucrat';
  subscription_started_at: number | null;
};

function safeJsonArray(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? (v as string[]) : [];
  } catch {
    return [];
  }
}

export function publicUser(
  row: UserRow,
  extra: { followers?: number; following?: number; interests?: string[]; followingList?: string[] } = {},
): Record<string, unknown> {
  return {
    status: row.status ?? 'active',
    deactivatedAt: row.deactivated_at ?? null,
    deletionScheduledAt: row.deletion_scheduled_at ?? null,
    id: row.id,
    name: row.name,
    username: row.username,
    bio: row.bio,
    avatar: row.avatar_url,
    banner: row.banner_url,
    type: row.type,
    isVerified: !!row.is_verified,
    verifiedAt: row.verified_at,
    isOnboarded: !!row.is_onboarded,
    allowMessages: !!row.allow_messages,
    joinedDate: row.joined_date,
    createdAt: row.created_at,
    tagline: row.tagline,
    industry: row.industry,
    companySize: row.company_size,
    country: row.country,
    city: row.city,
    description: row.description,
    currentRole: row.current_role,
    professionalCompany: row.professional_company,
    companyLink: row.company_link,
    website: row.website,
    location: row.location,
    cvPublished: !!(row as { cv_published?: number }).cv_published,
    pinnedPostId: (row as { pinned_post_id?: string | null }).pinned_post_id ?? null,
    birthday: (row as { birthday?: string | null }).birthday ?? null,
    skills: safeJsonArray((row as { skills_json?: string }).skills_json),
    isPrivate: !!(row as { is_private?: number }).is_private,
    whoCanMessage: (row as { who_can_message?: string }).who_can_message ?? 'everyone',
    subscriptionTier: row.subscription_tier,
    subscriptionStartedAt: row.subscription_started_at,
    followers: extra.followers ?? 0,
    following: extra.following ?? 0,
    interests: extra.interests ?? [],
    followingList: extra.followingList ?? [],
  };
}

export function selfUser(
  row: UserRow,
  extra: { followers?: number; following?: number; interests?: string[]; followingList?: string[] } = {},
): Record<string, unknown> {
  return {
    ...publicUser(row, extra),
    email: row.email,
    emailVerified: !!row.email_verified,
    emailVerifiedAt: row.email_verified_at,
    phone: row.phone,
    phoneVerified: !!row.phone_verified,
    address: row.address,
  };
}

export type PostRow = {
  id: string;
  user_id: string;
  content: string;
  media_json: string;
  media_type: string | null;
  hashtags_json: string;
  club_id: string | null;
  thread_id: string | null;
  parent_id: string | null;
  is_thread_head: number;
  reply_permission: 'everyone' | 'following' | 'mentioned' | 'verified';
  created_at: number;
  scheduled_at?: number | null;
  poll_json?: string | null;
};

export function publicPost(
  row: PostRow,
  author: { name: string; username: string; avatar: string | null; subscriptionTier?: string } | null,
  counts: { likes: number; reposts: number; comments: number; shares: number; impressions: number },
  state: { isLiked: boolean; isReposted: boolean; isSaved: boolean } = {
    isLiked: false,
    isReposted: false,
    isSaved: false,
  },
  poll?: { options: string[]; votes: number[]; totalVotes: number; myVote: number | null } | null,
): Record<string, unknown> {
  return {
    id: row.id,
    userId: row.user_id,
    authorName: author?.name ?? 'Unknown',
    authorHandle: author?.username ?? 'unknown',
    authorAvatar: author?.avatar ?? null,
    authorSubscriptionTier: author?.subscriptionTier ?? 'free',
    content: row.content,
    media: safeParse<unknown[]>(row.media_json) ?? [],
    mediaType: row.media_type,
    hashtags: safeParse<string[]>(row.hashtags_json) ?? [],
    clubId: row.club_id,
    threadId: row.thread_id,
    parentId: row.parent_id,
    isThreadHead: !!row.is_thread_head,
    replySettings: { permission: row.reply_permission, canChange: true },
    timestamp: new Date(row.created_at).toISOString(),
    createdAt: row.created_at,
    scheduledAt: row.scheduled_at ?? null,
    isScheduled: !!row.scheduled_at && row.scheduled_at > Date.now(),
    likes: counts.likes,
    reposts: counts.reposts,
    comments: counts.comments,
    shares: counts.shares,
    impressions: counts.impressions,
    isLiked: state.isLiked,
    isReposted: state.isReposted,
    isSaved: state.isSaved,
    poll: poll ?? pollFromRow(row),
  };
}

function pollFromRow(row: PostRow): Record<string, unknown> | null {
  const options = safeParse<string[]>(row.poll_json ?? null);
  if (!options || options.length < 2) return null;
  return { options, votes: options.map(() => 0), totalVotes: 0, myVote: null };
}

export function safeParse<T>(json: string | null): T | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

export function extractHashtags(content: string): string[] {
  const out = new Set<string>();
  const re = /#([a-zA-Z0-9_]{1,40})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) out.add(m[1].toLowerCase());
  return [...out];
}

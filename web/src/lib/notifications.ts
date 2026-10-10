// Notification system for Lokips platform
import type { ApiNotification } from '@/lib/api/notifications';

export interface Notification {
  id: string;
  type: 'like' | 'comment' | 'reply' | 'repost' | 'tool_like' | 'follow' | 'follow_request' | 'follow_accepted' | 'message' | 'collaboration' | 'collaboration_request' | 'mention' | 'club_post';
  userId: string;
  userName: string;
  userAvatar: string | null;
  userHandle?: string;
  postId?: string | null;
  postPreview?: string | null;
  postImage?: string | null;
  toolId?: string | null;
  toolName?: string | null;
  commentText?: string | null;
  messagePreview?: string | null;
  clubId?: string | null;
  clubName?: string | null;
  projectName?: string | null;
  conversationId?: string | null;
  message?: string | null; // Custom message for notifications
  isRead: boolean;
  createdAt: number;
}

/** Adapt the wire shape to the legacy {@link Notification} that NotificationItem expects. */
export function toLegacy(n: ApiNotification): Notification {
  const p = n.payload || {};
  const get = (k: string) => (p as Record<string, unknown>)[k];
  return {
    id: n.id,
    type: n.type as Notification['type'],
    userId: (n.actorId ?? (get('userId') as string) ?? '') as string,
    userName: (get('userName') as string) || (get('userHandle') as string) || 'Someone',
    userAvatar: (get('userAvatar') as string | null) ?? null,
    userHandle: (get('userHandle') as string) ?? '',
    postId: n.postId,
    postPreview: (get('postPreview') as string | null) ?? null,
    postImage: (get('postImage') as string | null) ?? null,
    toolId: n.toolId,
    toolName: (get('toolName') as string | null) ?? null,
    commentText: (get('commentText') as string | null) ?? null,
    messagePreview: (get('messagePreview') as string | null) ?? null,
    clubId: n.clubId,
    clubName: (get('clubName') as string | null) ?? null,
    projectName: (get('projectName') as string | null) ?? null,
    conversationId: n.conversationId,
    message: (get('message') as string | null) ?? null,
    isRead: n.isRead,
    createdAt: n.createdAt,
  };
}

const GROUP_WINDOW_MS = 24 * 60 * 60 * 1000;

function groupKey(n: ApiNotification): string | null {
  switch (n.type) {
    case 'like':
    case 'repost':
      return n.postId ? `${n.type}:${n.postId}` : null;
    case 'tool_like':
      return n.toolId ? `tool_like:${n.toolId}` : null;
    case 'follow':
      return 'follow';
    case 'message':
      return n.conversationId ? `message:${n.conversationId}` : null;
    default:
      return null;
  }
}

/**
 * X-style rows: one per (type, target) within a day of the group's newest item
 * — "A and 2 others liked your post", "Bapu sent you 5 messages". Input and
 * output are newest first; a group sits where its newest item was.
 */
export function groupNotifications(list: ApiNotification[]): ApiNotification[][] {
  const groups: ApiNotification[][] = [];
  const open = new Map<string, ApiNotification[]>();
  for (const n of list) {
    const key = groupKey(n);
    const g = key ? open.get(key) : undefined;
    if (g && g[0].createdAt - n.createdAt < GROUP_WINDOW_MS) {
      g.push(n);
      continue;
    }
    const fresh = [n];
    groups.push(fresh);
    if (key) open.set(key, fresh);
  }
  return groups;
}

export function createNotification(type: Notification['type'], data: any) {
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
  
  // Don't notify yourself
  if (data.targetUserId === currentUser?.id) return;
  if (data.userId === currentUser?.id) return;
  
  const notification: Notification = {
    id: 'notif-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5),
    type,
    userId: data.userId,
    userName: data.userName,
    userAvatar: data.userAvatar || null,
    userHandle: data.userHandle || '',
    postId: data.postId || null,
    postPreview: data.postPreview || null,
    postImage: data.postImage || null,
    toolId: data.toolId || null,
    toolName: data.toolName || null,
    commentText: data.commentText || null,
    messagePreview: data.messagePreview || null,
    clubId: data.clubId || null,
    clubName: data.clubName || null,
    projectName: data.projectName || null,
    conversationId: data.conversationId || null,
    isRead: false,
    createdAt: Date.now(),
  };
  
  // Save to localStorage
  const all = JSON.parse(localStorage.getItem('lokips_notifications') || '[]');
  all.unshift(notification);
  
  // Keep max 100 notifications
  if (all.length > 100) all.length = 100;
  
  localStorage.setItem('lokips_notifications', JSON.stringify(all));
  
  // Dispatch event for real-time update
  window.dispatchEvent(new CustomEvent('lokips-new-notification', { detail: notification }));
  
  // Update unread count
  const unread = all.filter((n: Notification) => !n.isRead).length;
  window.dispatchEvent(new CustomEvent('lokips-unread-count', { detail: unread }));
}

export function generateDemoNotifications() {
  const existing = JSON.parse(localStorage.getItem('lokips_notifications') || '[]');
  if (existing.length > 0) return; // Already have notifications
  
  const demoNotifs: Notification[] = [
    {
      id: 'demo-notif-1',
      type: 'like',
      userId: 'demo-user-1',
      userName: 'Sarah Chen',
      userHandle: 'sarah_ai',
      userAvatar: null,
      postPreview: 'Just launched our new computer vision model!',
      isRead: false,
      createdAt: Date.now() - 120000,
    },
    {
      id: 'demo-notif-2',
      type: 'follow',
      userId: 'demo-user-2',
      userName: 'Alex Rivera',
      userHandle: 'alex_dev',
      userAvatar: null,
      isRead: false,
      createdAt: Date.now() - 600000,
    },
    {
      id: 'demo-notif-3',
      type: 'comment',
      userId: 'demo-user-3',
      userName: 'Mike Johnson',
      userHandle: 'mike_j',
      userAvatar: null,
      commentText: 'This is incredible work! How did you achieve this?',
      postPreview: 'Exploring the future of AI',
      isRead: true,
      createdAt: Date.now() - 3600000,
    },
    {
      id: 'demo-notif-4',
      type: 'repost',
      userId: 'demo-user-4',
      userName: 'Emma Wilson',
      userHandle: 'emma_w',
      userAvatar: null,
      postPreview: 'New breakthrough in NLP research',
      isRead: true,
      createdAt: Date.now() - 7200000,
    },
    {
      id: 'demo-notif-5',
      type: 'tool_like',
      userId: 'demo-user-5',
      userName: 'David Park',
      userHandle: 'david_p',
      userAvatar: null,
      toolName: 'AI Vision Pro',
      isRead: true,
      createdAt: Date.now() - 14400000,
    },
    {
      id: 'demo-notif-6',
      type: 'message',
      userId: 'demo-user-6',
      userName: 'Lisa Wang',
      userHandle: 'lisa_wang',
      userAvatar: null,
      messagePreview: 'Hey! I loved your latest project. Can we chat?',
      isRead: true,
      createdAt: Date.now() - 28800000,
    },
  ];
  
  localStorage.setItem('lokips_notifications', JSON.stringify(demoNotifs));
}

/** X's notification date: "now", "5m", "3h", then "Oct 6" (+ year when not this year). */
export function shortTime(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return 'now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  const d = new Date(timestamp);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  });
}

export function getTimeAgo(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  
  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
  
  return new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

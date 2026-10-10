import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Notification, getTimeAgo } from '@/lib/notifications';
import { acceptCollaboration, rejectCollaboration } from '@/lib/api/tools';
import { AtSign, Handshake, Heart, Mail, MessageCircle, Repeat2, User, Users, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface NotificationItemProps {
  notification: Notification;
  /** The rest of a grouped row, newest first (see `groupNotifications`). */
  others?: Notification[];
  onClick: (notification: Notification) => void;
}

// ─── Handle Accept / Decline from within the notification ────────────────────
async function handleCollabResponse(notification: any, responseStatus: 'accepted' | 'declined') {
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');

  // 1. Accept/reject the collaboration request on the backend.
  const toolId = notification.toolId || notification.projectId;
  const requestId = notification.requestId;
  if (toolId && requestId) {
    try {
      if (responseStatus === 'accepted') await acceptCollaboration(toolId, requestId);
      else await rejectCollaboration(toolId, requestId);
    } catch (e) {
      console.error('Collaboration response failed:', e);
    }
  }

  // 2. Mark this notification as responded in publisher's notifications
  const publisherNotifs = JSON.parse(localStorage.getItem(`lokips_notifications_${currentUser.id}`) || '[]');
  const updatedPublisherNotifs = publisherNotifs.map((n: any) =>
    (n.id === notification.id || (n.type === 'collaboration_request' && n.requestId === notification.requestId))
      ? { ...n, responded: true, responseStatus, isRead: true }
      : n
  );
  localStorage.setItem(`lokips_notifications_${currentUser.id}`, JSON.stringify(updatedPublisherNotifs));

  // 3. Notify the REQUESTER (the person who sent the request)
  const requesterNotif = {
    id: 'notif-collab-resp-' + Date.now(),
    type: responseStatus === 'accepted' ? 'collaboration_accepted' : 'collaboration_declined',
    userId: currentUser.id,
    userName: currentUser.name,
    userAvatar: currentUser.avatar || null,
    targetUserId: notification.userId,
    publisherName: currentUser.name,
    publisherAvatar: currentUser.avatar || null,
    toolId: notification.toolId || notification.projectId,
    toolName: notification.toolName || notification.projectName,
    isRead: false,
    createdAt: Date.now(),
  };

  const requesterNotifs = JSON.parse(localStorage.getItem(`lokips_notifications_${notification.userId}`) || '[]');
  requesterNotifs.unshift(requesterNotif);
  localStorage.setItem(`lokips_notifications_${notification.userId}`, JSON.stringify(requesterNotifs));

  // Dispatch event so UI refreshes
  window.dispatchEvent(new CustomEvent('collab-response-updated', { detail: { notificationId: notification.id } }));

  console.log('🤝 Collaboration', responseStatus, 'for', notification.toolName || notification.projectName);
}

export function NotificationItem({ notification, others = [], onClick }: NotificationItemProps) {
  const navigate = useNavigate();
  const timeAgo = getTimeAgo(notification.createdAt);
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
  const [responded, setResponded] = useState((notification as any).responded || false);
  const [responseStatus, setResponseStatus] = useState<string | null>((notification as any).responseStatus || null);

  // ─── COLLABORATION REQUEST — shown to PUBLISHER only ─────────────────────
  if (notification.type === 'collaboration_request') {
    const notifAny = notification as any;
    const isPublisher = notifAny.targetUserId === currentUser.id;

    return (
      <div
        style={{ background: notification.isRead ? '#FFFFFF' : '#F8FBFE' }}
        className="flex gap-3 p-4 border-b border-border"
      >
        {/* Requester avatar */}
        <div style={{
          width: 40, height: 40, borderRadius: '50%', background: '#7C3AED20',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          flexShrink: 0, overflow: 'hidden', fontSize: 18,
        }}>
          {notification.userAvatar
            ? <img src={notification.userAvatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
            : '🤝'
          }
        </div>

        <div style={{ flex: 1 }}>
          <p style={{ fontSize: 14, color: '#0F1419', margin: '0 0 4px', lineHeight: 1.4 }}>
            <strong>{notification.userName}</strong> requested collaboration on{' '}
            <strong>{(notifAny.toolName || notifAny.projectName)}</strong>
          </p>
          {notifAny.message && (
            <p style={{ fontSize: 13, color: '#536471', margin: '0 0 8px', fontStyle: 'italic' }}>
              "{notifAny.message}"
            </p>
          )}

          {/* Accept/Decline — ONLY shown to publisher, ONLY when not yet responded */}
          {isPublisher && !responded && (
            <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleCollabResponse(notifAny, 'accepted');
                  setResponded(true);
                  setResponseStatus('accepted');
                }}
                style={{
                  padding: '6px 16px', borderRadius: 9999, fontSize: 13, fontWeight: 700,
                  background: '#1D9BF0', color: '#FFFFFF', border: 'none', cursor: 'pointer',
                }}
              >Accept</button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleCollabResponse(notifAny, 'declined');
                  setResponded(true);
                  setResponseStatus('declined');
                }}
                style={{
                  padding: '6px 16px', borderRadius: 9999, fontSize: 13, fontWeight: 700,
                  background: '#FFFFFF', color: '#F4212E', border: '1px solid #F4212E', cursor: 'pointer',
                }}
              >Decline</button>
            </div>
          )}

          {/* Already responded */}
          {(responded || (notifAny.responded)) && (
            <span style={{
              fontSize: 12, fontWeight: 600,
              color: (responseStatus || notifAny.responseStatus) === 'accepted' ? '#2E7D32' : '#DC2626',
            }}>
              {(responseStatus || notifAny.responseStatus) === 'accepted' ? '✓ Accepted' : '✕ Declined'}
            </span>
          )}

          <div style={{ fontSize: 12, color: '#536471', marginTop: 6 }}>{timeAgo}</div>
        </div>
      </div>
    );
  }

  // ─── COLLABORATION ACCEPTED — shown to requester ─────────────────────────
  if (notification.type === 'collaboration_accepted' as any) {
    const notifAny = notification as any;
    return (
      <div
        style={{ background: notification.isRead ? '#FFFFFF' : '#F0FFF4' }}
        className="flex gap-3 p-4 border-b border-border"
      >
        <div style={{
          width: 40, height: 40, borderRadius: '50%', background: '#E8F5E9',
          color: '#2E7D32', display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 20, flexShrink: 0,
        }}>✓</div>
        <div style={{ flex: 1 }}>
          <p style={{ fontSize: 14, color: '#0F1419', margin: '0 0 2px', lineHeight: 1.4 }}>
            <strong>{notifAny.publisherName || notification.userName}</strong> accepted your collaboration request for{' '}
            <strong>{notifAny.toolName}</strong>
          </p>
          <p style={{ fontSize: 12, color: '#536471', margin: '2px 0 0' }}>
            You can now upload files to this project.
          </p>
          <div style={{ fontSize: 12, color: '#536471', marginTop: 6 }}>{timeAgo}</div>
        </div>
      </div>
    );
  }

  // ─── COLLABORATION DECLINED — shown to requester ─────────────────────────
  if (notification.type === 'collaboration_declined' as any) {
    const notifAny = notification as any;
    return (
      <div
        style={{ background: notification.isRead ? '#FFFFFF' : '#FFF5F5' }}
        className="flex gap-3 p-4 border-b border-border"
      >
        <div style={{
          width: 40, height: 40, borderRadius: '50%', background: '#FFE4E4',
          color: '#DC2626', display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 20, flexShrink: 0,
        }}>✕</div>
        <div style={{ flex: 1 }}>
          <p style={{ fontSize: 14, color: '#0F1419', margin: 0, lineHeight: 1.4 }}>
            <strong>{notifAny.publisherName || notification.userName}</strong> declined your collaboration request for{' '}
            <strong>{notifAny.toolName}</strong>
          </p>
          <div style={{ fontSize: 12, color: '#536471', marginTop: 6 }}>{timeAgo}</div>
        </div>
      </div>
    );
  }

  // ─── FILE UPLOADED — shown to publisher ──────────────────────────────────
  if (notification.type === 'collaboration_file_upload' as any) {
    const notifAny = notification as any;
    return (
      <div
        style={{ background: notification.isRead ? '#FFFFFF' : '#F8FBFE' }}
        className="flex gap-3 p-4 border-b border-border"
      >
        <div style={{
          width: 40, height: 40, borderRadius: '50%', background: '#EFF3F4',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 20, flexShrink: 0,
        }}>📁</div>
        <div style={{ flex: 1 }}>
          <p style={{ fontSize: 14, color: '#0F1419', margin: 0, lineHeight: 1.4 }}>
            <strong>{notification.userName}</strong> uploaded a new file for{' '}
            <strong>{notifAny.toolName}</strong>
          </p>
          {notifAny.fileName && (
            <p style={{ fontSize: 12, color: '#536471', margin: '2px 0 0' }}>
              📄 {notifAny.fileName}
            </p>
          )}
          <div style={{ fontSize: 12, color: '#536471', marginTop: 6 }}>{timeAgo}</div>
        </div>
      </div>
    );
  }

  // ─── UPDATE APPROVED ──────────────────────────────────────────────────────
  if (notification.type === 'collaboration_update_approved' as any) {
    const notifAny = notification as any;
    return (
      <div
        style={{ background: notification.isRead ? '#FFFFFF' : '#F0FFF4' }}
        className="flex gap-3 p-4 border-b border-border"
      >
        <div style={{
          width: 40, height: 40, borderRadius: '50%', background: '#E8F5E9',
          color: '#2E7D32', display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 20, flexShrink: 0,
        }}>✅</div>
        <div style={{ flex: 1 }}>
          <p style={{ fontSize: 14, color: '#0F1419', margin: 0, lineHeight: 1.4 }}>
            <strong>{notifAny.publisherName || notification.userName}</strong> approved your update for{' '}
            <strong>{notifAny.toolName}</strong>
          </p>
          {notifAny.fileName && (
            <p style={{ fontSize: 12, color: '#536471', margin: '2px 0 0' }}>📄 {notifAny.fileName} has been merged.</p>
          )}
          <div style={{ fontSize: 12, color: '#536471', marginTop: 6 }}>{timeAgo}</div>
        </div>
      </div>
    );
  }

  // ─── UPDATE REJECTED ──────────────────────────────────────────────────────
  if (notification.type === 'collaboration_update_rejected' as any) {
    const notifAny = notification as any;
    return (
      <div
        style={{ background: notification.isRead ? '#FFFFFF' : '#FFF5F5' }}
        className="flex gap-3 p-4 border-b border-border"
      >
        <div style={{
          width: 40, height: 40, borderRadius: '50%', background: '#FFE4E4',
          color: '#DC2626', display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 20, flexShrink: 0,
        }}>❌</div>
        <div style={{ flex: 1 }}>
          <p style={{ fontSize: 14, color: '#0F1419', margin: 0, lineHeight: 1.4 }}>
            <strong>{notifAny.publisherName || notification.userName}</strong> rejected your update for{' '}
            <strong>{notifAny.toolName}</strong>
          </p>
          {notifAny.fileName && (
            <p style={{ fontSize: 12, color: '#536471', margin: '2px 0 0' }}>📄 {notifAny.fileName}</p>
          )}
          <div style={{ fontSize: 12, color: '#536471', marginTop: 6 }}>{timeAgo}</div>
        </div>
      </div>
    );
  }

  // ─── COPYRIGHT ATTEMPT — shown to original publisher ─────────────────────
  if ((notification as any).type === 'copyright_attempt') {
    const notifAny = notification as any;
    return (
      <div
        style={{ padding: '12px 16px', borderBottom: '1px solid #EFF3F4', background: '#FFF5F5' }}
        className="flex gap-3"
      >
        <div style={{
          width: 40, height: 40, borderRadius: '50%', background: '#F4212E',
          color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 18, flexShrink: 0,
        }}>⚠️</div>
        <div style={{ flex: 1 }}>
          <p style={{ fontSize: 14, color: '#0F1419', margin: '0 0 4px', lineHeight: 1.4 }}>
            <strong>{notifAny.userName}</strong> attempted to publish files matching your project{' '}
            <strong>{notifAny.toolName}</strong>
          </p>
          {notifAny.fileName && (
            <p style={{ fontSize: 13, color: '#536471', margin: 0 }}>
              File: {notifAny.fileName} — Publishing was blocked automatically.
            </p>
          )}
          <div style={{ fontSize: 12, color: '#536471', marginTop: 6 }}>{timeAgo}</div>
        </div>
      </div>
    );
  }

  // ─── COPYRIGHT REPORT — shown to reported tool's publisher ────────────────
  if ((notification as any).type === 'copyright_report') {
    const notifAny = notification as any;
    return (
      <div
        style={{ padding: '12px 16px', borderBottom: '1px solid #EFF3F4', background: '#FFF8E1' }}
        className="flex gap-3"
      >
        <span style={{ fontSize: 24, flexShrink: 0 }}>🚩</span>
        <div style={{ flex: 1 }}>
          <p style={{ fontSize: 14, color: '#0F1419', margin: '0 0 4px', lineHeight: 1.4 }}>
            Your project <strong>{notifAny.toolName}</strong> has been reported for copyrighted content by{' '}
            {notifAny.reporterName || notifAny.userName}.
          </p>
          {notifAny.additionalInfo && (
            <p style={{ fontSize: 13, color: '#536471', margin: 0, fontStyle: 'italic' }}>
              Details: "{notifAny.additionalInfo}"
            </p>
          )}
          <div style={{ fontSize: 12, color: '#536471', marginTop: 6 }}>{timeAgo}</div>
        </div>
      </div>
    );
  }

  // ─── DEFAULT: the social types, drawn like X's notifications tab ─────────
  // A type icon in the left column, the actors' avatars, then one line of
  // text and the thing it is about. `others` are the rest of a grouped row
  // ("A and 2 others liked your post", "Bapu sent you 5 messages").
  const group = [notification, ...others];
  const actors = group.filter((n, i) => group.findIndex((m) => m.userId === n.userId) === i);
  const { Icon, color, fill } = TYPE_ICON[notification.type] ?? TYPE_ICON.like;
  const andOthers = actors.length > 1 ? ` and ${actors.length - 1} other${actors.length > 2 ? 's' : ''}` : '';
  const action = actionText(notification, group.length);
  const snippet =
    notification.type === 'comment' || notification.type === 'reply' || notification.type === 'mention'
      ? notification.commentText
      : notification.type === 'message'
        ? notification.messagePreview
        : notification.type === 'tool_like'
          ? notification.toolName
          : notification.type === 'like' || notification.type === 'repost'
            ? notification.postPreview
            : null;
  // Someone's words to you read as content; a preview of your own post reads muted.
  const snippetIsTheirs = ['comment', 'reply', 'mention', 'message'].includes(notification.type);

  return (
    <div
      onClick={() => onClick(notification)}
      className={cn(
        'flex cursor-pointer gap-3 border-b border-border px-4 py-3 transition-colors hover:bg-muted/40',
        !notification.isRead && 'bg-[#1D9BF0]/[0.05]',
      )}
    >
      <div className="flex w-10 shrink-0 justify-end pt-0.5">
        <Icon className="size-7" style={{ color }} fill={fill ? color : 'none'} strokeWidth={fill ? 1.5 : 2} />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex gap-1">
          {actors.slice(0, 6).map((a) => (
            <Avatar key={a.userId || a.id} className="size-8">
              <AvatarImage src={a.userAvatar || undefined} className="object-cover" />
              <AvatarFallback className="text-xs font-semibold">{(a.userName || '?').charAt(0).toUpperCase()}</AvatarFallback>
            </Avatar>
          ))}
        </div>
        <p className="mt-2 text-[15px] leading-5 text-foreground">
          <span className="font-bold">{notification.userName}</span>
          {andOthers} {action}
          <span className="text-muted-foreground"> · {timeAgo}</span>
        </p>
        {snippet && (
          <p className={cn('mt-1 text-[15px] leading-5', snippetIsTheirs ? 'line-clamp-3 text-foreground' : 'line-clamp-2 text-muted-foreground')}>
            {snippet}
          </p>
        )}
        {!snippet && notification.postImage && (
          <img src={notification.postImage} alt="" className="mt-2 size-16 rounded-lg object-cover" />
        )}

        {/* Legacy collaboration type (invite) */}
        {notification.type === 'collaboration' && (
          <div className="flex gap-2 mt-2">
            <Button size="sm" className="h-8 text-xs" onClick={(e) => e.stopPropagation()}>
              Accept
            </Button>
            <Button size="sm" variant="outline" className="h-8 text-xs" onClick={(e) => e.stopPropagation()}>
              Decline
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

const TYPE_ICON: Record<string, { Icon: LucideIcon; color: string; fill?: boolean }> = {
  like: { Icon: Heart, color: '#F91880', fill: true },
  tool_like: { Icon: Heart, color: '#F91880', fill: true },
  repost: { Icon: Repeat2, color: '#00BA7C' },
  follow: { Icon: User, color: '#1D9BF0', fill: true },
  follow_request: { Icon: User, color: '#1D9BF0', fill: true },
  follow_accepted: { Icon: User, color: '#1D9BF0', fill: true },
  comment: { Icon: MessageCircle, color: '#1D9BF0' },
  reply: { Icon: MessageCircle, color: '#1D9BF0' },
  mention: { Icon: AtSign, color: '#1D9BF0' },
  message: { Icon: Mail, color: '#1D9BF0' },
  collaboration: { Icon: Handshake, color: '#7856FF' },
  club_post: { Icon: Users, color: '#F97316' },
};

function actionText(n: Notification, count: number): string {
  switch (n.type) {
    case 'like': return 'liked your post';
    case 'repost': return 'reposted your post';
    case 'tool_like': return 'liked your tool';
    case 'follow': return 'followed you';
    case 'follow_request': return 'wants to follow you';
    case 'follow_accepted': return 'accepted your follow request';
    case 'comment': return 'replied to your post';
    case 'reply': return 'replied to your reply';
    case 'mention': return 'mentioned you';
    case 'message': return count > 1 ? `sent you ${count} messages` : 'sent you a message';
    case 'collaboration': return 'invited you to collaborate';
    case 'club_post': return `posted in ${n.clubName ?? 'a club'}`;
    default: return n.message ? n.message.replace(n.userName || '', '').trim() : '';
  }
}

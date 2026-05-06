import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Notification, getTimeAgo } from '@/lib/notifications';

interface NotificationItemProps {
  notification: Notification;
  onClick: (notification: Notification) => void;
}

// ─── Handle Accept / Decline from within the notification ────────────────────
function handleCollabResponse(notification: any, responseStatus: 'accepted' | 'declined') {
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');

  // 1. Update the collaboration request status in the tool data
  const toolStorageKeys = ['lokips_tools', 'lokips_user_tools'];
  for (const key of toolStorageKeys) {
    const tools = JSON.parse(localStorage.getItem(key) || '[]');
    const toolIndex = tools.findIndex((t: any) => t.id === (notification.toolId || notification.projectId));
    if (toolIndex >= 0) {
      if (!tools[toolIndex].collaborationRequests) tools[toolIndex].collaborationRequests = [];
      const reqIndex = tools[toolIndex].collaborationRequests.findIndex(
        (r: any) => r.id === notification.requestId || r.userId === notification.userId
      );
      if (reqIndex >= 0) {
        tools[toolIndex].collaborationRequests[reqIndex].status = responseStatus;
        tools[toolIndex].collaborationRequests[reqIndex].respondedAt = Date.now();

        if (responseStatus === 'accepted') {
          if (!tools[toolIndex].collaborators) tools[toolIndex].collaborators = [];
          const alreadyCollab = tools[toolIndex].collaborators.some(
            (c: any) => (typeof c === 'string' ? c === notification.userId : c.userId === notification.userId)
          );
          if (!alreadyCollab) {
            tools[toolIndex].collaborators.push({
              userId: notification.userId,
              userName: notification.userName,
              userAvatar: notification.userAvatar,
              addedAt: Date.now(),
            });
          }
        }
      }
      localStorage.setItem(key, JSON.stringify(tools));
      break;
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

export function NotificationItem({ notification, onClick }: NotificationItemProps) {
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

  // ─── DEFAULT: existing notification types ────────────────────────────────
  const config: Record<string, { icon: string; color: string; label: string }> = {
    like: { icon: '❤️', color: '#F91880', label: 'liked your post' },
    comment: { icon: '💬', color: '#1D9BF0', label: 'commented on your post' },
    reply: { icon: '💬', color: '#1D9BF0', label: 'replied to your comment' },
    repost: { icon: '🔄', color: '#00BA7C', label: 'reposted your post' },
    tool_like: { icon: '❤️', color: '#F91880', label: 'liked your tool' },
    follow: { icon: '👤', color: '#1D9BF0', label: 'started following you' },
    follow_request: { icon: '👤', color: '#1D9BF0', label: 'wants to follow you' },
    follow_accepted: { icon: '✓', color: '#1D9BF0', label: 'accepted your invitation & followed back!' },
    message: { icon: '📩', color: '#1D9BF0', label: 'sent you a message' },
    collaboration: { icon: '🤝', color: '#7C3AED', label: 'invited you to collaborate' },
    mention: { icon: '@', color: '#1D9BF0', label: 'mentioned you' },
    club_post: { icon: '🏛️', color: '#F97316', label: '' },
  };

  const { icon, color, label } = config[notification.type] || config.like;

  return (
    <div
      onClick={() => onClick(notification)}
      className="flex gap-3 p-4 border-b border-border cursor-pointer transition-colors hover:bg-muted/50"
      style={{
        background: notification.isRead ? '#FFFFFF' : '#F8FBFE',
      }}
    >
      {/* Icon */}
      <div
        className="flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center text-xl"
        style={{ backgroundColor: color + '20' }}
      >
        {icon}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        {/* Avatar + text */}
        <div className="flex items-start gap-2 mb-1">
          <Avatar className="w-6 h-6 flex-shrink-0">
            <AvatarImage src={notification.userAvatar || undefined} />
            <AvatarFallback className="text-xs">
              {(notification.userName || 'U').charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>

          <p className="text-sm leading-tight">
            <span className="font-semibold">{notification.userName || 'Unknown User'}</span>
            {' '}
            {notification.message
              ? notification.message.replace(notification.userName || '', '').trim()
              : (notification.type === 'club_post'
                  ? `New post in ${(notification as any).clubName}`
                  : label)}
          </p>
        </div>

        {/* Preview text */}
        {((notification as any).postPreview || (notification as any).commentText || (notification as any).messagePreview || notification.toolName) && (
          <div className="text-sm text-muted-foreground mb-1">
            {notification.type === 'comment' || notification.type === 'reply'
              ? `"${((notification as any).commentText || '').substring(0, 40)}..."`
              : ''}
            {notification.type === 'tool_like'
              ? `🔧 ${notification.toolName}`
              : ''}
            {notification.type === 'message'
              ? `"${((notification as any).messagePreview || '').substring(0, 40)}..."`
              : ''}
            {(notification.type === 'like' || notification.type === 'repost') && (notification as any).postPreview
              ? `"${(notification as any).postPreview.substring(0, 50)}..."`
              : ''}
            {notification.type === 'follow' && (notification as any).userHandle
              ? `@${(notification as any).userHandle}`
              : ''}
          </div>
        )}

        {/* Post image thumbnail */}
        {(notification as any).postImage && (
          <div className="mb-2">
            <img
              src={(notification as any).postImage}
              alt="Post"
              className="w-8 h-8 rounded object-cover"
            />
          </div>
        )}

        {/* Follow back button */}
        {notification.type === 'follow' && (
          <div className="mt-2">
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              onClick={(e) => e.stopPropagation()}
            >
              Follow back
            </Button>
          </div>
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

        {/* Time ago */}
        <div className="text-xs text-muted-foreground mt-1">
          {timeAgo}
        </div>
      </div>

      {/* Unread dot */}
      {!notification.isRead && (
        <div className="flex-shrink-0 w-2 h-2 bg-primary rounded-full mt-2" />
      )}
    </div>
  );
}

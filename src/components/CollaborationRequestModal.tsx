import React, { useState } from 'react';
import { X, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

interface CollaborationRequestModalProps {
  show: boolean;
  onClose: () => void;
  projectName: string;
  projectId?: string;
  ownerId?: string;
  mode: 'invite' | 'request';
  onSendRequest: (userId: string, message: string) => void;
}

export function CollaborationRequestModal({
  show,
  onClose,
  projectName,
  projectId,
  ownerId,
  mode,
  onSendRequest,
}: CollaborationRequestModalProps) {
  const [message, setMessage] = useState('');

  if (!show) return null;

  const handleSendRequest = () => {
    const currentUserJson = localStorage.getItem('lokips_current_user');
    if (!currentUserJson) {
      alert('Please log in to send requests');
      return;
    }
    const currentUser = JSON.parse(currentUserJson);

    if (mode === 'request') {
      if (!ownerId) {
        alert('Owner information not available');
        return;
      }

      // ── FIX: Save request into the TOOL'S collaborationRequests array ──
      const allToolsKeys = ['lokips_tools', 'lokips_user_tools'];
      let saved = false;

      for (const key of allToolsKeys) {
        const tools = JSON.parse(localStorage.getItem(key) || '[]');
        const toolIndex = tools.findIndex((t: any) => t.id === projectId);
        if (toolIndex >= 0) {
          if (!tools[toolIndex].collaborationRequests) tools[toolIndex].collaborationRequests = [];

          // Prevent duplicate requests
          const existing = tools[toolIndex].collaborationRequests.find(
            (r: any) => r.userId === currentUser.id
          );
          if (existing) {
            alert(
              existing.status === 'accepted'
                ? 'You are already a collaborator on this project.'
                : 'You have already requested collaboration. Waiting for approval.'
            );
            onClose();
            return;
          }

          const request = {
            id: 'collab-' + Date.now(),
            userId: currentUser.id,
            userName: currentUser.name,
            userHandle: currentUser.username,
            userAvatar: currentUser.avatar || null,
            message: message || '',
            status: 'pending',
            requestedAt: Date.now(),
            respondedAt: null as number | null,
          };

          tools[toolIndex].collaborationRequests.push(request);
          localStorage.setItem(key, JSON.stringify(tools));
          saved = true;

          // ── Notify the PUBLISHER (ownerId) — saved to their user-specific notifications ──
          const notification = {
            id: 'notif-collab-' + Date.now(),
            type: 'collaboration_request',
            userId: currentUser.id,
            userName: currentUser.name,
            userHandle: currentUser.username,
            userAvatar: currentUser.avatar || null,
            targetUserId: ownerId,
            projectId: projectId,
            projectName: projectName,
            toolId: projectId,
            toolName: projectName,
            requestId: request.id,
            message: message || '',
            responded: false,
            responseStatus: null as string | null,
            isRead: false,
            createdAt: Date.now(),
          };

          const ownerNotifs = JSON.parse(localStorage.getItem(`lokips_notifications_${ownerId}`) || '[]');
          ownerNotifs.unshift(notification);
          localStorage.setItem(`lokips_notifications_${ownerId}`, JSON.stringify(ownerNotifs));

          // Dispatch real-time event (only fires on publisher's tab if they happen to be viewing)
          window.dispatchEvent(new CustomEvent('lokips-new-notification', { detail: notification }));

          console.log('🤝 Collaboration requested:', { projectId, requesterId: currentUser.id, publisherId: ownerId });
          break;
        }
      }

      if (!saved) {
        // Fallback: save notification anyway even if tool not found in storage
        const notification = {
          id: 'notif-collab-' + Date.now(),
          type: 'collaboration_request',
          userId: currentUser.id,
          userName: currentUser.name,
          userHandle: currentUser.username,
          userAvatar: currentUser.avatar || null,
          targetUserId: ownerId,
          projectId: projectId,
          projectName: projectName,
          toolId: projectId,
          toolName: projectName,
          requestId: 'collab-' + Date.now(),
          message: message || '',
          responded: false,
          responseStatus: null as string | null,
          isRead: false,
          createdAt: Date.now(),
        };
        const ownerNotifs = JSON.parse(localStorage.getItem(`lokips_notifications_${ownerId}`) || '[]');
        ownerNotifs.unshift(notification);
        localStorage.setItem(`lokips_notifications_${ownerId}`, JSON.stringify(ownerNotifs));
        window.dispatchEvent(new CustomEvent('lokips-new-notification', { detail: notification }));
      }

      onSendRequest(currentUser.id, message);
    }

    setMessage('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[10000] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-background border border-border rounded-2xl w-full max-w-md shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-border">
          <div>
            <h2 className="text-xl font-bold flex items-center gap-2">
              <UserPlus className="w-5 h-5" />
              Request Collaboration
            </h2>
            <p className="text-sm text-muted-foreground mt-1">
              on "{projectName}"
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose}>
            <X className="w-5 h-5" />
          </Button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          <div>
            <label className="text-sm font-medium block mb-2">
              Message to publisher <span className="text-muted-foreground">(optional)</span>
            </label>
            <Textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Tell the publisher why you'd like to collaborate..."
              rows={4}
              className="resize-none"
            />
          </div>

          <div className="flex gap-3">
            <Button variant="outline" className="flex-1" onClick={onClose}>
              Cancel
            </Button>
            <Button className="flex-1" onClick={handleSendRequest}>
              Send Request
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

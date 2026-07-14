import React, { useState } from 'react';
import { X, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { requestCollaboration } from '@/lib/api/tools';
import { apiErrorMessage } from '@/lib/apiClient';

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
  // All hooks must run on every render — declaring useState after the `!show`
  // early return changed the hook count between renders, which made React throw
  // "Rendered more hooks than during the previous render" when the modal opened.
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  if (!show) return null;

  const handleSendRequest = async () => {
    if (mode === 'request') {
      if (!projectId) {
        alert('Project information not available');
        return;
      }
      setBusy(true);
      try {
        // Backend records the request + notifies the owner (idempotency aside).
        await requestCollaboration(projectId, message || undefined);
      } catch (e) {
        setBusy(false);
        alert(apiErrorMessage(e));
        return;
      }
      setBusy(false);
      onSendRequest('', message);
    } else {
      // 'invite' mode has no backend endpoint yet — just surface to the parent.
      onSendRequest('', message);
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
            <Button className="flex-1" onClick={handleSendRequest} disabled={busy}>
              Send Request
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

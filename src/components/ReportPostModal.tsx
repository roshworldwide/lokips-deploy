import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { reportPost } from '@/lib/api/posts';
import { apiErrorMessage } from '@/lib/apiClient';
import type { Post } from '@/lib/index';

interface ReportPostModalProps {
  post: Post;
  author: any;
  isOpen: boolean;
  onClose: () => void;
}

export function ReportPostModal({ post, author, isOpen, onClose }: ReportPostModalProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const reasons = [
    'Spam or misleading',
    'Harassment or bullying',
    'Hate speech',
    'Inappropriate content',
    "Off-topic / Doesn't belong",
    'Other'
  ];

  const handleSubmit = async () => {
    if (!reason) {
      toast({
        title: "Please select a reason",
        variant: "destructive"
      });
      return;
    }

    const clubId = post.clubId;

    // Ordinary (non-club) posts go to the Lokips moderation team via the API.
    // This path used to bail out with "Cannot report a non-club post", which
    // is why Report Post appeared to do nothing outside clubs.
    if (!clubId) {
      setSubmitting(true);
      try {
        await reportPost(post.id, reason, notes || undefined);
        toast({
          title: 'Report submitted',
          description: 'Thanks — the Lokips team will review this post.',
        });
        onClose();
      } catch (e) {
        toast({ title: 'Error', description: apiErrorMessage(e), variant: 'destructive' });
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const report = {
      id: 'report-' + Date.now(),
      postId: post.id,
      postContent: post.content,
      postAuthorName: author?.name || 'Unknown',
      postAuthorHandle: author?.username ? `@${author.username}` : '@unknown',
      reportedBy: user?.name || 'Anonymous',
      reportedByHandle: user?.username ? `@${user.username}` : '@anonymous',
      reason: reason,
      notes: notes || '',
      clubId: clubId,
      createdAt: Date.now(),
      status: 'pending',
    };

    const existing = JSON.parse(localStorage.getItem(`club_reports_${clubId}`) || '[]');
    
    // Check if already reported by this user
    const alreadyReported = existing.some((r: any) => r.postId === post.id && r.reportedByHandle === (user?.username ? `@${user.username}` : '@anonymous'));
    
    if (alreadyReported) {
      toast({
        title: "Already reported",
        description: "You have already reported this post.",
        variant: "destructive"
      });
      onClose();
      return;
    }

    existing.unshift(report);
    localStorage.setItem(`club_reports_${clubId}`, JSON.stringify(existing));

    toast({
      title: "Report submitted",
      description: "Admin will review it.",
    });
    
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-background/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-card border border-border rounded-2xl w-full max-w-md shadow-xl overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="flex justify-between items-center p-4 border-b border-border">
          <h2 className="text-lg font-bold">Report Post</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            ✕
          </button>
        </div>
        
        <div className="p-5">
          <p className="font-semibold mb-3">Why are you reporting this post?</p>
          
          <div className="space-y-2 mb-5">
            {reasons.map(r => (
              <label key={r} className="flex items-center gap-3 cursor-pointer p-2 hover:bg-muted/50 rounded-lg transition-colors">
                <input 
                  type="radio" 
                  name="report_reason" 
                  value={r} 
                  checked={reason === r}
                  onChange={() => setReason(r)}
                  className="w-4 h-4 text-primary focus:ring-primary"
                />
                <span className="text-sm">{r}</span>
              </label>
            ))}
          </div>
          
          <div className="mb-5">
            <label className="block text-sm font-semibold mb-2">Additional notes (optional):</label>
            <Textarea 
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Provide more details..."
              className="w-full bg-muted/30 border-border resize-none h-24"
            />
          </div>
          
          <Button 
            onClick={handleSubmit} 
            className="w-full rounded-full font-bold"
            disabled={!reason}
          >
            Submit Report
          </Button>
        </div>
      </div>
    </div>
  );
}
import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { reportPost } from '@/lib/api/posts';
import { apiErrorMessage } from '@/lib/apiClient';
import type { Post } from '@/lib/index';
import { useLanguage } from '@/contexts/LanguageContext';

interface ReportPostModalProps {
  post: Post;
  author: any;
  isOpen: boolean;
  onClose: () => void;
}

export function ReportPostModal({ post, isOpen, onClose }: ReportPostModalProps) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  /**
   * `value` is what `reportPost` sends to the moderation team, so it stays
   * English in every language — a moderator should not have to read the
   * reporter's interface language to triage a report. Only `label` is
   * translated.
   */
  const reasons = [
    { value: 'Spam or misleading', label: t('report.reason_spam', 'Spam or misleading') },
    { value: 'Harassment or bullying', label: t('report.reason_harassment', 'Harassment or bullying') },
    { value: 'Hate speech', label: t('report.reason_hate', 'Hate speech') },
    { value: 'Inappropriate content', label: t('report.reason_inappropriate', 'Inappropriate content') },
    { value: "Off-topic / Doesn't belong", label: t('report.reason_offtopic', "Off-topic / Doesn't belong") },
    { value: 'Other', label: t('common.other', 'Other') },
  ];

  const handleSubmit = async () => {
    if (!reason) {
      toast({
        title: t('report.select_reason', 'Please select a reason'),
        variant: "destructive"
      });
      return;
    }

    // Reports go to the Lokips moderation team via the API.
    setSubmitting(true);
    try {
      await reportPost(post.id, reason, notes || undefined);
      toast({
        title: t('report.submitted', 'Report submitted'),
        description: t('report.submitted_desc', 'Thanks — the Lokips team will review this post.'),
      });
      onClose();
    } catch (e) {
      toast({ title: 'Error', description: apiErrorMessage(e), variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-background/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-card border border-border rounded-2xl w-full max-w-md shadow-xl overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="flex justify-between items-center p-4 border-b border-border">
          <h2 className="text-lg font-bold">{t('feed.report', 'Report post')}</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            ✕
          </button>
        </div>
        
        <div className="p-5">
          <p className="font-semibold mb-3">{t('report.why', 'Why are you reporting this post?')}</p>
          
          <div className="space-y-2 mb-5">
            {reasons.map(r => (
              <label key={r.value} className="flex items-center gap-3 cursor-pointer p-2 hover:bg-muted/50 rounded-lg transition-colors">
                <input
                  type="radio"
                  name="report_reason"
                  value={r.value}
                  checked={reason === r.value}
                  onChange={() => setReason(r.value)}
                  className="w-4 h-4 text-primary focus:ring-primary"
                />
                <span className="text-sm">{r.label}</span>
              </label>
            ))}
          </div>
          
          <div className="mb-5">
            <label className="block text-sm font-semibold mb-2">
              {t('report.notes_label', 'Additional notes (optional):')}
            </label>
            <Textarea 
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder={t('report.notes_placeholder', 'Provide more details...')}
              className="w-full bg-muted/30 border-border resize-none h-24"
            />
          </div>
          
          <Button 
            onClick={handleSubmit} 
            className="w-full rounded-full font-bold"
            disabled={!reason}
          >
            {t('report.submit', 'Submit Report')}
          </Button>
        </div>
      </div>
    </div>
  );
}
import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, MessageSquare } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/useAuth';
import { useToolInteractions } from '@/contexts/ToolInteractionsContext';
import { ApiToolComment, fetchToolComments, postToolComment } from '@/lib/api/tools';
import { apiErrorMessage } from '@/lib/apiClient';

/**
 * Server-backed comments for a Web Network tool.
 *
 * Replaces the legacy `CommentThread`, which kept tool comments in
 * localStorage: a comment left on desktop never reached the backend, so the
 * count stayed at 0 for everyone else and the phone apps showed nothing
 * (client report 2026-07-29, issue 2B). Talks to
 * `GET/POST /tools/:id/comments`, exactly like Android and iOS.
 */
export function ToolComments({ toolId }: { toolId: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { bumpComments } = useToolInteractions();
  const [comments, setComments] = useState<ApiToolComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!toolId) return;
    setLoading(true);
    try {
      setComments(await fetchToolComments(toolId));
      setError(null);
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [toolId]);

  useEffect(() => { void load(); }, [load]);

  const submit = async () => {
    const text = draft.trim();
    if (!text || submitting || !user) return;
    setSubmitting(true);
    try {
      await postToolComment(toolId, text);
      setDraft('');
      // Reflect the new comment (and its count) everywhere immediately.
      bumpComments(toolId, 1);
      await load();
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  const when = (ts: number) => {
    const diff = Math.max(0, Date.now() - ts);
    const m = Math.floor(diff / 60_000);
    if (m < 1) return 'now';
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h`;
    const d = Math.floor(h / 24);
    if (d < 7) return `${d}d`;
    return new Date(ts).toLocaleDateString();
  };

  return (
    <div className="space-y-4">
      {user && (
        <div className="flex gap-3">
          <Avatar className="w-9 h-9 flex-shrink-0">
            {user.avatar && <AvatarImage src={user.avatar} />}
            <AvatarFallback>{(user.name || 'U')[0]}</AvatarFallback>
          </Avatar>
          <div className="flex-1">
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Add a comment…"
              className="min-h-[72px] resize-none"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void submit();
              }}
            />
            <div className="flex justify-end mt-2">
              <Button size="sm" onClick={submit} disabled={!draft.trim() || submitting}>
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Comment'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      {loading && comments.length === 0 ? (
        <div className="py-8 flex justify-center">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        </div>
      ) : comments.length === 0 ? (
        <div className="py-10 text-center">
          <MessageSquare className="w-10 h-10 mx-auto mb-3 text-muted-foreground/50" />
          <p className="text-sm text-muted-foreground">No comments yet. Be the first.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {comments.map((c) => (
            <div key={c.id} className="flex gap-3 py-2">
              <Avatar
                className="w-9 h-9 flex-shrink-0 cursor-pointer"
                onClick={() => navigate(`/profile/${c.author.username}`)}
              >
                {c.author.avatar && <AvatarImage src={c.author.avatar} />}
                <AvatarFallback>{(c.author.name || 'U')[0]}</AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-sm">{c.author.name}</span>
                  <span className="text-xs text-muted-foreground">@{c.author.username}</span>
                  <span className="text-xs text-muted-foreground">· {when(c.createdAt)}</span>
                </div>
                <p className="text-sm mt-1 whitespace-pre-wrap break-words">{c.content}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

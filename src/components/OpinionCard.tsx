import React from 'react';
import { formatDistanceToNow } from 'date-fns';
import { ThumbsDown, ThumbsUp, Trash2, VenetianMask } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ApiOpinion } from '@/lib/api/opinions';

/**
 * One pseudonymous opinion.
 *
 * The identity row shows the author's **Opinion ID** — a stable per-account
 * handle like `opinion7k2xq9m4rt` — and nothing else. **There is deliberately
 * no avatar, name, or username on this card, and no prop to add one.**
 * `ApiOpinion` carries no account; the server's `publicOpinion()` drops
 * `author_id`, so there is nothing to render even if a future design asked.
 *
 * Because the ID is stable, all of one person's opinions are visibly linked to
 * each other. That is the intended design, but it means the card must never
 * appear anywhere that also shows whose account it is — don't render it on a
 * profile, and don't put a username beside it. See `lib/api/opinions.ts`.
 *
 * `isMine` is safe: the server computes it against the requesting user's own
 * id, so the "You" marker appears only on your own screen.
 */
export interface OpinionCardProps {
  opinion: ApiOpinion;
  /** Rendered above the body on "My Opinions", where the topic isn't obvious. */
  topicTitle?: string;
  onTopicClick?: () => void;
  onVote?: (value: 1 | -1) => void;
  onDelete?: () => void;
  /** Voting is hidden on "My Opinions" — you can't usefully vote on yourself. */
  showVotes?: boolean;
}

function formatCount(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return String(count);
}

export function OpinionCard({
  opinion,
  topicTitle,
  onTopicClick,
  onVote,
  onDelete,
  showVotes = true,
}: OpinionCardProps) {
  return (
    <div className="border border-border rounded-2xl p-4 sm:p-5">
      {topicTitle && (
        <button
          type="button"
          onClick={onTopicClick}
          className="text-xs text-muted-foreground hover:underline mb-2 block text-left truncate max-w-full"
        >
          on “{topicTitle}”
        </button>
      )}

      <div className="flex items-center gap-2 mb-2 flex-wrap">
        <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
          <VenetianMask className="w-4 h-4 text-muted-foreground" />
        </div>
        {/* The pseudonym. Monospaced because it's an identifier people will
            compare across opinions to spot the same author twice. */}
        <span className="text-sm font-semibold font-mono text-muted-foreground break-all">
          {opinion.opinionId ?? 'unknown'}
        </span>
        {opinion.isMine && (
          <span className="text-xs font-semibold text-primary bg-primary/10 rounded-full px-2 py-0.5">
            You
          </span>
        )}
        <span className="text-xs text-muted-foreground">
          · {formatDistanceToNow(new Date(opinion.createdAt), { addSuffix: true })}
        </span>
      </div>

      <p className="text-sm sm:text-base whitespace-pre-wrap break-words">{opinion.body}</p>

      <div className="flex items-center gap-2 mt-3">
        {showVotes && (
          <>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Agree"
              aria-pressed={opinion.myVote === 1}
              onClick={() => onVote?.(1)}
              className={cn(
                'h-8 px-2 rounded-full text-muted-foreground hover:text-green-600',
                opinion.myVote === 1 && 'text-green-600 bg-green-500/10',
              )}
            >
              <ThumbsUp className="w-4 h-4 mr-1" />
              {formatCount(opinion.agreeCount)}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Disagree"
              aria-pressed={opinion.myVote === -1}
              onClick={() => onVote?.(-1)}
              className={cn(
                'h-8 px-2 rounded-full text-muted-foreground hover:text-destructive',
                opinion.myVote === -1 && 'text-destructive bg-destructive/10',
              )}
            >
              <ThumbsDown className="w-4 h-4 mr-1" />
              {formatCount(opinion.disagreeCount)}
            </Button>
          </>
        )}

        {opinion.isMine && onDelete && (
          <Button
            variant="ghost"
            size="sm"
            aria-label="Delete opinion"
            onClick={onDelete}
            className="h-8 w-8 p-0 ml-auto text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        )}
      </div>
    </div>
  );
}

export default OpinionCard;

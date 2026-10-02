import React, { useEffect, useRef, useState } from 'react';
import { Share, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { avatarBackground, formatAgo, formatCount } from '@/lib/opinionsFormat';
import type { ApiOpinion } from '@/lib/api/opinions';

/**
 * One anonymous opinion, in the prototype's layout.
 *
 * The identity row shows the author's **Opinion ID** — a stable per-account
 * handle like `opinion7k2xq9` — and nothing else. **There is deliberately no
 * avatar image, name, or username on this card, and no prop to add one.**
 * `ApiOpinion` carries no account; the server's `publicOpinion()` drops
 * `author_id`, so there is nothing to render even if a future design asked. The
 * coloured mark is derived from the Opinion ID itself, which reveals no more
 * than the ID already does.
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
  /**
   * Drop the Opinion ID row and show only the timestamp. Used on "My Opinions",
   * where every card is yours and the header already names your ID.
   */
  showIdentity?: boolean;
  /** Tint the card — the opinion the URL pointed at. */
  highlight?: boolean;
}

/** The prototype's chunky vote arrow. Filled when the viewer has voted. */
export function VoteArrow({ dir, active }: { dir: 'up' | 'down'; active: boolean }) {
  const up = dir === 'up';
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
      <path
        d={
          up
            ? 'M12 3.2 19.2 13.2H15.4V20.8H8.6V13.2H4.8L12 3.2Z'
            : 'M12 20.8 4.8 10.8H8.6V3.2H15.4V10.8H19.2L12 20.8Z'
        }
        fill={active ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The author mark. Colour is seeded from the Opinion ID, never the account. */
function OpinionMark({ seed }: { seed: string }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex w-10 h-10 shrink-0 items-center justify-center rounded-full text-base font-bold text-white"
      style={{ background: avatarBackground(seed) }}
    >
      bt
    </span>
  );
}

/**
 * Clamped to four lines with a Show more toggle. Measured after paint rather
 * than guessed from the character count, because whether four lines overflow
 * depends on the viewport.
 */
function OpinionBody({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    setOverflows(el.scrollHeight > el.clientHeight + 1);
  }, [text, open]);

  return (
    <div className="mt-1">
      <p
        ref={ref}
        className={cn('text-base whitespace-pre-wrap break-words', !open && 'line-clamp-4')}
      >
        {text}
      </p>
      {overflows && (
        <button
          type="button"
          className="mt-1 text-sm font-medium text-primary"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  );
}

export function OpinionCard({
  opinion,
  topicTitle,
  onTopicClick,
  onVote,
  onDelete,
  showVotes = true,
  showIdentity = true,
  highlight = false,
}: OpinionCardProps) {
  const id = opinion.opinionId ?? 'unknown';

  const share = async () => {
    const url = `${window.location.origin}/topic/${opinion.topicId}#opinion-${opinion.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ url });
        return;
      }
      await navigator.clipboard.writeText(url);
    } catch {
      /* the user dismissed the share sheet, or the clipboard is blocked */
    }
  };

  const voteButton = (dir: 'up' | 'down', count: number, label: string) => {
    const value = dir === 'up' ? 1 : -1;
    const active = opinion.myVote === value;
    return (
      <button
        type="button"
        aria-pressed={active}
        aria-label={`${label}, ${count}`}
        onClick={() => onVote?.(value as 1 | -1)}
        className={cn(
          'inline-flex h-11 items-center gap-1 rounded-full px-1 text-sm tabular-nums',
          active
            ? dir === 'up'
              ? 'text-primary'
              : 'text-destructive'
            : 'text-muted-foreground hover:text-foreground',
        )}
      >
        <VoteArrow dir={dir} active={active} />
        {formatCount(count)}
      </button>
    );
  };

  return (
    <article
      id={`opinion-${opinion.id}`}
      className={cn('scroll-mt-28 py-3', highlight && 'rounded-2xl bg-primary/5 px-2')}
    >
      {topicTitle && (
        <button
          type="button"
          onClick={onTopicClick}
          className="mb-2 block max-w-full truncate text-left text-xs text-muted-foreground hover:underline"
        >
          on “{topicTitle}”
        </button>
      )}

      {showIdentity ? (
        <div className="flex gap-3">
          <OpinionMark seed={id} />
          <div className="min-w-0">
            {/* The pseudonym. Monospaced because it's an identifier people
                compare across opinions to spot the same author twice. */}
            <p className="truncate font-mono text-sm font-bold">
              {id}
              {opinion.isMine && (
                <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 font-sans text-xs font-semibold text-primary">
                  You
                </span>
              )}
            </p>
            <p className="text-sm text-muted-foreground">{formatAgo(opinion.createdAt)}</p>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{formatAgo(opinion.createdAt)}</p>
      )}

      <OpinionBody text={opinion.body} />

      <div className="mt-1 flex items-center justify-between text-muted-foreground">
        {showVotes ? (
          <>
            {voteButton('up', opinion.agreeCount, 'Agree')}
            {voteButton('down', opinion.disagreeCount, 'Disagree')}
          </>
        ) : (
          <span className="text-sm tabular-nums">
            {formatCount(opinion.agreeCount)} agree · {formatCount(opinion.disagreeCount)} disagree
          </span>
        )}

        <button
          type="button"
          aria-label="Share opinion"
          onClick={() => void share()}
          className="inline-flex w-11 h-11 items-center justify-center rounded-full hover:text-foreground"
        >
          <Share className="w-5 h-5" strokeWidth={1.75} />
        </button>

        {opinion.isMine && onDelete && (
          <button
            type="button"
            aria-label="Delete opinion"
            onClick={onDelete}
            className="inline-flex w-11 h-11 items-center justify-center rounded-full hover:text-destructive"
          >
            <Trash2 className="w-5 h-5" strokeWidth={1.75} />
          </button>
        )}
      </div>
    </article>
  );
}

export default OpinionCard;

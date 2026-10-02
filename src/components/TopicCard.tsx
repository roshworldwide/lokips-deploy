import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Share, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import {
  formatCount,
  topicCreatedLabel,
  topicDisplayName,
  topicLetter,
} from '@/lib/opinionsFormat';
import type { ApiTopic } from '@/lib/api/opinions';

/**
 * One L.Topic, as a card.
 *
 * **This is the only L.Topic card in the app.** The Opinions section feed
 * (`pages/Opinions.tsx`) and the L.Topics tab on a user's profile
 * (`pages/Profile.tsx`) both render it, which is what keeps the two surfaces
 * looking identical — they are the same component, not two copies that have to
 * be kept in sync. Change it here and both move together.
 *
 * The layout follows the product prototype: square mark, name, count and age,
 * description, the creator handle pinned top-right, then the two actions. It
 * shows a creator because topics are attributed. It shows an *opinion count*
 * but never opinion content or authors: `ApiTopic` carries no way to reach
 * them. See `lib/api/opinions.ts`.
 */
export interface TopicCardProps {
  topic: ApiTopic;
  /**
   * Hide the creator handle. Used on a profile, where every card belongs to the
   * profile owner shown in the header above and repeating the handle on each
   * card is noise.
   */
  hideCreator?: boolean;
  /** Show a delete button. The caller decides; the server enforces it. */
  canDelete?: boolean;
  onDelete?: (id: string) => void;
}

/** The topic's square mark — its first letter after the `L.` prefix. */
export function TopicMark({ name, size = 'md' }: { name: string; size?: 'md' | 'lg' }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-primary font-bold text-primary-foreground ${
        size === 'lg' ? 'w-16 h-16 text-lg' : 'w-10 h-10 text-base'
      }`}
    >
      {topicLetter(name)}
    </span>
  );
}

export function TopicCard({ topic, hideCreator = false, canDelete = false, onDelete }: TopicCardProps) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const creator = topic.creator;
  const name = topicDisplayName(topic.title);

  const open = () => navigate(`/topic/${topic.id}`);
  // The composer lives on the topic page; the card just asks for it to be open
  // on arrival, so there is one composer and one posting path, not two.
  const write = () => navigate(`/topic/${topic.id}?compose=1`);

  const share = async () => {
    const url = `${window.location.origin}/topic/${topic.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: name, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast({ title: 'Link copied' });
    } catch {
      /* the user dismissed the share sheet, or the clipboard is blocked */
    }
  };

  return (
    <section className="relative border-b border-border px-4 py-4 lg:rounded-2xl lg:border lg:px-5 lg:py-5">
      <button type="button" onClick={open} className="w-full text-left">
        <div className="flex gap-3 pr-24">
          <TopicMark name={name} />
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-primary">{name}</h2>
            <p className="text-sm text-muted-foreground">
              {formatCount(topic.opinionsCount)}{' '}
              {topic.opinionsCount === 1 ? 'opinion' : 'opinions'} ·{' '}
              {topicCreatedLabel(topic.createdAt)}
            </p>
          </div>
        </div>
        {topic.description && (
          <p className="mt-3 text-base font-semibold line-clamp-3">{topic.description}</p>
        )}
      </button>

      {!hideCreator && creator && (
        <div className="absolute top-4 right-4 lg:right-5">
          <button
            type="button"
            onClick={(e) => {
              // The handle is its own link; don't also open the topic.
              e.stopPropagation();
              navigate(`/profile/${creator.username}`);
            }}
            className="shrink-0 text-sm font-bold text-primary hover:underline"
          >
            by (@{creator.username})
          </button>
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex w-3/5 gap-1.5">
          <button
            type="button"
            onClick={write}
            className="inline-flex h-8 min-w-0 flex-1 items-center justify-center rounded-full bg-foreground px-2 text-xs font-bold text-background hover:opacity-80"
          >
            Write opinion
          </button>
          <button
            type="button"
            onClick={open}
            className="inline-flex h-8 min-w-0 flex-1 items-center justify-center rounded-full bg-foreground px-2 text-xs font-bold text-background hover:opacity-80"
          >
            View opinion thread
          </button>
        </div>

        <button
          type="button"
          aria-label="Share topic"
          onClick={(e) => {
            e.stopPropagation();
            void share();
          }}
          className="inline-flex w-8 h-8 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-muted"
        >
          <Share className="w-4 h-4" strokeWidth={1.75} />
        </button>

        {canDelete && (
          <button
            type="button"
            aria-label="Delete topic"
            onClick={(e) => {
              e.stopPropagation();
              onDelete?.(topic.id);
            }}
            className="inline-flex w-8 h-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}

        {topic.category && (
          <Badge variant="secondary" className="ml-auto text-xs">
            {topic.category}
          </Badge>
        )}
      </div>
    </section>
  );
}

export default TopicCard;

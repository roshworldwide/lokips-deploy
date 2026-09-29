import React from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { MessageSquare, Trash2 } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { VerifiedBadge } from '@/components/VerifiedBadge';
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
 * It shows a topic's creator, because topics are attributed. It shows an
 * *opinion count* but never opinion content or authors: `ApiTopic` carries no
 * way to reach them. See `lib/api/opinions.ts`.
 */
export interface TopicCardProps {
  topic: ApiTopic;
  /**
   * Hide the creator row. Used on a profile, where every card belongs to the
   * profile owner shown in the header above and repeating the handle on each
   * card is noise.
   */
  hideCreator?: boolean;
  /** Show a delete button. The caller decides; the server enforces it. */
  canDelete?: boolean;
  onDelete?: (id: string) => void;
}

function formatCount(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return String(count);
}

export function TopicCard({ topic, hideCreator = false, canDelete = false, onDelete }: TopicCardProps) {
  const navigate = useNavigate();
  const creator = topic.creator;

  return (
    <div
      className="border border-border rounded-2xl p-4 sm:p-6 hover:bg-muted/30 transition-colors cursor-pointer"
      onClick={() => navigate(`/topic/${topic.id}`)}
    >
      {!hideCreator && creator && (
        <div
          className="flex items-center gap-2 mb-3"
          onClick={(e) => {
            // The creator row is its own link; don't also open the topic.
            e.stopPropagation();
            navigate(`/profile/${creator.username}`);
          }}
        >
          <Avatar className="w-8 h-8 flex-shrink-0">
            {creator.avatar ? <AvatarImage src={creator.avatar} alt={creator.name} /> : null}
            <AvatarFallback className="text-xs font-bold">
              {creator.name.charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="flex items-center gap-1 min-w-0">
            <span className="font-semibold text-sm truncate hover:underline">{creator.name}</span>
            {creator.isVerified && <VerifiedBadge size={14} />}
            <span className="text-sm text-muted-foreground truncate">@{creator.username}</span>
          </div>
        </div>
      )}

      <div className="flex items-start justify-between gap-3">
        <h3 className="font-bold text-base sm:text-lg leading-snug flex-1">{topic.title}</h3>
        {canDelete && (
          <Button
            variant="ghost"
            size="sm"
            aria-label="Delete topic"
            onClick={(e) => {
              e.stopPropagation();
              onDelete?.(topic.id);
            }}
            className="h-8 w-8 p-0 flex-shrink-0 text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>

      {topic.description && (
        <p className="text-sm text-muted-foreground mt-2 line-clamp-3">{topic.description}</p>
      )}

      <div className="flex items-center gap-3 mt-3 text-sm text-muted-foreground flex-wrap">
        <span className="flex items-center gap-1">
          <MessageSquare className="w-4 h-4" />
          {formatCount(topic.opinionsCount)}{' '}
          {topic.opinionsCount === 1 ? 'opinion' : 'opinions'}
        </span>
        {topic.category && (
          <Badge variant="secondary" className="text-xs">
            {topic.category}
          </Badge>
        )}
        <span className="text-xs">
          {formatDistanceToNow(new Date(topic.createdAt), { addSuffix: true })}
        </span>
      </div>
    </div>
  );
}

export default TopicCard;

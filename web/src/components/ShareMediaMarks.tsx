import { Image as ImageIcon, Video } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * The two marks share spec v2 puts ON the media — on the Send preview (§S3/S4)
 * and on the inbox card (§S12): a type badge in the upper-right corner and the
 * author's avatar + @handle in the lower-right. Both are positioned inside the
 * box that is sized to the media, so they always sit on the picture rather
 * than on letterbox bars.
 *
 * Class names here steer clear of the substrings the legacy CSS keys on
 * (`avatar`, `cover`, `pill`, `chip`… — see context/web.md "Gotchas"); the
 * avatar is a background image because the legacy `img { height: auto }`
 * turns a cropped <img> back into its file's shape — an oval.
 */
export function MediaKindBadge({ video, small = false }: { video: boolean; small?: boolean }) {
  const Icon = video ? Video : ImageIcon;
  return (
    <span
      data-testid="media-kind-badge"
      data-kind={video ? 'video' : 'image'}
      aria-label={video ? 'Video' : 'Photo'}
      className={cn(
        'pointer-events-none absolute grid place-items-center rounded-full bg-black/60 text-white',
        small ? 'right-1.5 top-1.5 size-6' : 'right-2 top-2 size-7',
      )}
    >
      <Icon className={small ? 'size-3' : 'size-3.5'} />
    </span>
  );
}

export function AuthorHandleTag({
  handle,
  avatar,
  small = false,
  className,
}: {
  handle: string;
  avatar?: string | null;
  small?: boolean;
  /** Overrides the default lower-right placement (the text-only card lays it out inline). */
  className?: string;
}) {
  return (
    <span
      data-testid="author-handle-tag"
      className={cn(
        'pointer-events-none flex max-w-[calc(100%-0.75rem)] items-center gap-1 rounded-full bg-black/55 font-semibold text-white',
        small ? 'py-0.5 pl-0.5 pr-2 text-[11px]' : 'py-1 pl-1 pr-2.5 text-xs',
        className ?? (small ? 'absolute bottom-1.5 right-1.5' : 'absolute bottom-2 right-2'),
      )}
    >
      <span
        aria-hidden
        className={cn('shrink-0 rounded-full bg-white/30 bg-center bg-no-repeat', small ? 'size-4' : 'size-[18px]')}
        style={avatar ? { backgroundImage: `url("${avatar}")`, backgroundSize: 'cover' } : undefined}
      />
      <span className="truncate">@{handle}</span>
    </span>
  );
}

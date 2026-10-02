import React, { useState } from 'react';
import { feedCardAspect } from '@/lib/mediaAspect';

interface FeedImageProps {
  src: string;
  alt?: string;
  className?: string;
}

/**
 * A single image post in the feed, shaped by the photo itself.
 *
 * The sibling of `FeedVideo` and deliberately the same shape of code, because
 * the product spec ("Lokips — Media format", 1 Oct 2026) applies one rule to
 * both: the card takes the file's ratio and the media is contained, never
 * cover-cropped. A wide photo is not cropped into a tall card; a tall photo is
 * not stretched into a wide one.
 *
 * This exists as a component rather than a className in `Cards.tsx` because the
 * same treatment is needed in three places there, and that file is already
 * ~1.6k lines. Keeping the rule in one place is what stops the surfaces
 * drifting apart again.
 *
 * Multi-image grids do NOT use this — see the note at their call site.
 */
export function FeedImage({ src, alt = '', className = '' }: FeedImageProps) {
  // Null until the image decodes. Unlike <video> (which reports an intrinsic
  // 2:1 before metadata) an <img> simply has no size yet, so there is nothing
  // to jitter away from and we can let it flow until measured.
  const [cardAspect, setCardAspect] = useState<number | null>(null);

  return (
    <div
      className={`relative w-full overflow-hidden bg-black ${className}`}
      style={cardAspect ? { aspectRatio: String(cardAspect) } : undefined}
    >
      <img
        src={src}
        alt={alt}
        onLoad={(e) => {
          const el = e.currentTarget;
          setCardAspect(feedCardAspect(el.naturalWidth, el.naturalHeight));
        }}
        // `contain` inside a box already carrying the photo's own ratio paints
        // edge to edge with no bars. The bars only appear for a ratio extreme
        // enough that `feedCardAspect` clamped it — which is the intended
        // outcome, since the alternative is cropping the photo.
        className={
          cardAspect
            ? 'absolute inset-0 w-full h-full object-contain hover:opacity-95 transition-opacity'
            : 'w-full h-auto object-contain hover:opacity-95 transition-opacity'
        }
      />
    </div>
  );
}

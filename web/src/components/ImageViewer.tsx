import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

/**
 * Full-screen photo viewer, Instagram behaviour: tap a photo in a chat, or a
 * profile picture, and it opens whole over a dim backdrop; the X, Esc or a tap
 * beside the photo closes it. `round` shows a large centred circle, the way
 * instagram.com enlarges a profile picture. Photos are fitted, never cropped
 * (lib/mediaAspect's rule) — only the round variant crops, like a profile
 * picture everywhere else.
 *
 * Radix primitives (focus trap, Esc, scroll lock) rather than ui/dialog's
 * DialogContent, whose overlay is pinned at z-50 — under the phone top bar,
 * which the legacy CSS lifts to z-index 1000 (context/web.md "Gotchas"). That
 * CSS also pins every [role="dialog"] ≤640px to the bottom of the screen with
 * `top: auto`; giving the content the full dynamic-viewport height makes the
 * pin a no-op. The round photo is a background image because the legacy
 * `img { height: auto !important }` turns a square-cropped <img> back into its
 * file's own shape — an oval. Class names here avoid the substrings that CSS
 * keys on (`cover`, `avatar`, `overlay`, `dialog`…).
 */
export function ImageViewer({ src, alt = '', round = false, onClose }: {
  /** The photo to show; null keeps the viewer closed. */
  src: string | null | undefined;
  alt?: string;
  round?: boolean;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  return (
    <DialogPrimitive.Root open={!!src} onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[1100] bg-black/90" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          // The content spans the screen, so Radix never sees an "outside"
          // tap: a tap on the backdrop part of it closes here instead.
          onClick={(e) => e.target === e.currentTarget && onClose()}
          className="lk-reset fixed inset-0 z-[1100] flex h-dvh w-full items-center justify-center p-4 outline-none sm:p-12"
        >
          <DialogPrimitive.Title className="sr-only">{alt || 'Photo'}</DialogPrimitive.Title>
          {round ? (
            <div
              role="img"
              aria-label={alt}
              className="rounded-full bg-muted bg-center bg-no-repeat shadow-2xl"
              style={{ width: 'min(80vw, 70dvh, 24rem)', aspectRatio: '1', backgroundImage: `url("${src}")`, backgroundSize: 'cover' }}
            />
          ) : (
            <img src={src ?? undefined} alt={alt} className="max-h-full max-w-full rounded-lg object-contain" />
          )}
          <DialogPrimitive.Close
            aria-label={t('common.close', 'Close')}
            className="absolute right-3 top-3 grid size-10 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="size-5" />
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

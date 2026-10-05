import { useEffect, useRef, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';

/** How far a double-tap zooms in, and the pinch limits. */
const TAP_ZOOM = 2.5;
const MAX_ZOOM = 4;
/** A downward drag this far (px) on the un-zoomed photo dismisses it. */
const DISMISS_DRAG = 120;

interface View {
  scale: number;
  x: number;
  y: number;
}
const FIT: View = { scale: 1, x: 0, y: 0 };

/**
 * Full-screen photo viewer, Instagram behaviour: tap a photo in a chat, or a
 * profile picture, and it opens whole over a dark backdrop; the X, Esc or a tap
 * beside the photo closes it. `round` shows a large centred circle, the way
 * instagram.com enlarges a profile picture. Photos are fitted, never cropped
 * (lib/mediaAspect's rule) — only the round variant crops, like a profile
 * picture everywhere else.
 *
 * A chat photo can be looked at closely (P-m): double-tap (double-click) zooms
 * in on that spot and back out, two fingers pinch, a zoomed photo pans with
 * one finger, and on the un-zoomed photo a swipe down (or up) dismisses it,
 * the backdrop fading as it goes.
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
  // How far the photo has been dragged towards dismissal — the backdrop fades.
  const [dragY, setDragY] = useState(0);
  useEffect(() => {
    if (!src) setDragY(0);
  }, [src]);
  return (
    <DialogPrimitive.Root open={!!src} onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        {/* Black behind a photo; a dim backdrop behind a profile picture, as
            instagram.com does. */}
        <DialogPrimitive.Overlay
          className={`fixed inset-0 z-[1100] ${round ? 'bg-black/70' : 'bg-black/95'}`}
          style={dragY ? { opacity: Math.max(0.25, 1 - Math.abs(dragY) / 400) } : undefined}
        />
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
            src && <ZoomablePhoto key={src} src={src} alt={alt} onDismiss={onClose} onDrag={setDragY} />
          )}
          <DialogPrimitive.Close
            aria-label="Close"
            className="absolute right-3 top-3 grid size-10 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="size-5" />
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function ZoomablePhoto({ src, alt, onDismiss, onDrag }: {
  src: string;
  alt: string;
  onDismiss: () => void;
  onDrag: (dy: number) => void;
}) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [view, setView] = useState<View>(FIT);
  const [dragY, setDragYState] = useState(0);
  const setDragY = (dy: number) => {
    setDragYState(dy);
    onDrag(dy);
  };
  const [moving, setMoving] = useState(false);
  const viewRef = useRef(view);
  viewRef.current = view;
  // Active pointers, and the gesture they started.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<
    | { kind: 'pan'; start: { x: number; y: number }; from: View }
    | { kind: 'pinch'; dist: number; mid: { x: number; y: number }; from: View }
    | { kind: 'drag'; startY: number }
    | null
  >(null);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  // Touch double-taps are recognised from pointer events; a browser that also
  // fires `dblclick` for them must not toggle the zoom a second time.
  const lastPointerType = useRef<string>('mouse');

  // Pinch on a laptop trackpad arrives as ctrl + wheel. A native listener,
  // because React's wheel handler is passive and the page would zoom too.
  useEffect(() => {
    const el = imgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const next = Math.min(MAX_ZOOM, Math.max(1, viewRef.current.scale * Math.exp(-e.deltaY / 100)));
      setView(next <= 1.01 ? FIT : zoomAt(next, e.clientX, e.clientY));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Keep a zoomed photo from being pushed off screen. */
  const clamp = (v: View): View => {
    const el = imgRef.current;
    if (!el || v.scale <= 1) return FIT;
    const maxX = ((v.scale - 1) * el.clientWidth) / 2;
    const maxY = ((v.scale - 1) * el.clientHeight) / 2;
    return { scale: v.scale, x: Math.max(-maxX, Math.min(maxX, v.x)), y: Math.max(-maxY, Math.min(maxY, v.y)) };
  };

  /** Zoom to `scale` keeping the screen point (cx, cy) where it is. */
  const zoomAt = (scale: number, cx: number, cy: number, from: View = viewRef.current) => {
    const r = imgRef.current?.getBoundingClientRect();
    if (!r) return from;
    // The photo's centre with no pan applied: the rect is drawn at the
    // CURRENT view (scaling about the centre doesn't move it), which during a
    // pinch is no longer the view the gesture started from.
    const now = viewRef.current;
    const ox = r.left + r.width / 2 - now.x;
    const oy = r.top + r.height / 2 - now.y;
    const px = (cx - ox - from.x) / from.scale;
    const py = (cy - oy - from.y) / from.scale;
    return clamp({ scale, x: cx - ox - scale * px, y: cy - oy - scale * py });
  };

  const toggleZoom = (cx: number, cy: number) => {
    setView((v) => (v.scale > 1 ? FIT : zoomAt(TAP_ZOOM, cx, cy, v)));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    lastPointerType.current = e.pointerType;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* unsupported */ }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setMoving(true);
    const pts = [...pointers.current.values()];
    if (pts.length === 2) {
      const [a, b] = pts;
      gesture.current = {
        kind: 'pinch',
        dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        from: viewRef.current,
      };
      setDragY(0);
    } else if (pts.length === 1) {
      gesture.current = viewRef.current.scale > 1
        ? { kind: 'pan', start: { x: e.clientX, y: e.clientY }, from: viewRef.current }
        : { kind: 'drag', startY: e.clientY };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    if (g.kind === 'pinch') {
      const pts = [...pointers.current.values()];
      if (pts.length < 2) return;
      const [a, b] = pts;
      const scale = Math.min(MAX_ZOOM, Math.max(1, (g.from.scale * Math.hypot(a.x - b.x, a.y - b.y)) / g.dist));
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const zoomed = zoomAt(scale, g.mid.x, g.mid.y, g.from);
      setView(clamp({ scale, x: zoomed.x + (mid.x - g.mid.x), y: zoomed.y + (mid.y - g.mid.y) }));
    } else if (g.kind === 'pan') {
      setView(clamp({ ...g.from, x: g.from.x + e.clientX - g.start.x, y: g.from.y + e.clientY - g.start.y }));
    } else {
      setDragY(e.clientY - g.startY);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const start = gesture.current;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size > 0) {
      // A finger lifted off a pinch: carry on panning with the one left.
      const [rest] = [...pointers.current.values()];
      gesture.current = viewRef.current.scale > 1
        ? { kind: 'pan', start: rest, from: viewRef.current }
        : { kind: 'drag', startY: rest.y };
      return;
    }
    gesture.current = null;
    setMoving(false);
    if (start?.kind === 'drag') {
      const dy = e.clientY - start.startY;
      setDragY(0);
      if (Math.abs(dy) > DISMISS_DRAG) {
        onDismiss();
        return;
      }
      // A touch double-tap (a mouse double-click arrives as `dblclick`).
      if (e.pointerType !== 'mouse' && Math.abs(dy) < 10) {
        const now = Date.now();
        const prev = lastTap.current;
        if (prev && now - prev.t < 300 && Math.hypot(prev.x - e.clientX, prev.y - e.clientY) < 30) {
          lastTap.current = null;
          toggleZoom(e.clientX, e.clientY);
        } else {
          lastTap.current = { t: now, x: e.clientX, y: e.clientY };
        }
      }
    }
  };

  const onPointerCancel = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) {
      gesture.current = null;
      setMoving(false);
      setDragY(0);
    }
  };

  return (
    <img
      ref={imgRef}
      src={src}
      alt={alt}
      draggable={false}
      data-testid="zoomable-photo"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onDoubleClick={(e) => {
        if (lastPointerType.current === 'mouse') toggleZoom(e.clientX, e.clientY);
      }}
      className="max-h-full max-w-full select-none rounded-lg object-contain"
      style={{
        transform: `translate(${view.x}px, ${view.y + dragY}px) scale(${view.scale})`,
        transition: moving ? 'none' : 'transform 0.2s ease-out',
        touchAction: 'none',
        cursor: view.scale > 1 ? 'grab' : 'zoom-in',
      }}
    />
  );
}

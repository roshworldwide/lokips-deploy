import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Check, Image as ImageIcon, Link2, Loader2, Play, Search, Send, Video, X } from 'lucide-react';
import { Dialog, DialogOverlay, DialogPortal, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { apiErrorMessage } from '@/lib/apiClient';
import { useVisibleViewport } from '@/hooks/useKeyboardInset';
import {
  fetchShareRecipients, findOrCreateConversation, sendMessageApi, type ShareRecipient,
} from '@/lib/api/messages';

/** Product cap — client-side only, there is no batch share endpoint. */
const MAX_RECIPIENTS = 5;

export interface SendPostTarget {
  id: string;
  media?: string | string[] | null;
  mediaType?: string | null;
  authorHandle?: string;
  authorAvatar?: string | null;
}

/**
 * Send video / Send post — "Lokips — Send video & inbox share (v2)" §1–§5.
 *
 * Phone widths follow the spec literally (preview, then search; focusing search
 * drops the preview so the list gets the room). On a laptop there is no
 * keyboard to make room for, so the same pieces sit side by side in a dialog
 * instead of stacking — the web's own look rather than a phone screen in a box.
 * Android: `SendPostScreen.kt`; iOS: `SendPostView.swift`.
 */
export function SendPostDialog({
  open, onClose, post,
}: { open: boolean; onClose: () => void; post: SendPostTarget }) {
  const { t } = useLanguage();
  const media = Array.isArray(post.media) ? post.media[0] : post.media;
  const isVideo = post.mediaType === 'video';
  const url = `${window.location.origin}/post/${post.id}`;

  const [q, setQ] = useState('');
  const [people, setPeople] = useState<ShareRecipient[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // A text field has focus — on phones, the keyboard is up. Spec §2 drops the
  // preview while SEARCH has focus; the note field does the same, or with the
  // keyboard up the preview pushes the note and Send down out of view.
  const [typing, setTyping] = useState(false);
  const viewport = useVisibleViewport(open);
  const gen = useRef(0);

  // Debounced reload; `gen` drops a slow response that a newer query overtook.
  useEffect(() => {
    if (!open) {
      // A field focused at close never reports its blur (it unmounts), which
      // would leave the next open without its preview.
      setTyping(false);
      return;
    }
    const my = ++gen.current;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetchShareRecipients({ q });
        if (my === gen.current) { setPeople(r.recipients); setCursor(r.nextCursor); setLoadError(null); }
      } catch (e) {
        // Surface it: an unreachable/undeployed endpoint must not read as "nobody to send to".
        if (my === gen.current) { setPeople([]); setCursor(null); setLoadError(apiErrorMessage(e)); }
      } finally {
        if (my === gen.current) setLoading(false);
      }
    }, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, open]);

  const loadMore = async () => {
    if (!cursor || loading) return;
    const my = gen.current;
    setLoading(true);
    try {
      const r = await fetchShareRecipients({ q, cursor });
      if (my !== gen.current) return;
      setPeople((prev) => {
        const known = new Set(prev.map((p) => p.id));
        return [...prev, ...r.recipients.filter((p) => !known.has(p.id))];
      });
      setCursor(r.nextCursor);
    } catch {
      /* cursor kept, scrolling again retries */
    } finally {
      setLoading(false);
    }
  };

  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length < MAX_RECIPIENTS ? [...s, id] : s));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  };

  const send = async () => {
    if (!selected.length || sending) return;
    setSending(true);
    setError(null);
    const results = await Promise.allSettled(selected.map(async (id) => {
      const { conversationId } = await findOrCreateConversation(id);
      await sendMessageApi(conversationId, { body: note.trim(), sharedPostId: post.id });
    }));
    setSending(false);
    // §5: the setting can change after the list loaded; the send API is the authority.
    if (results.every((r) => r.status === 'rejected')) setError('This account is not accepting messages.');
    else onClose();
  };

  // Not ui/dialog's DialogContent — the legacy CSS (context/web.md "Gotchas")
  // broke it three ways on phones: its z-50 sat under the top bar, which that
  // CSS makes `fixed` at z-index 1000, so with search focused (preview gone)
  // the search box slid up under the bar; the `<header>` here was itself made
  // `fixed` to the top, out of the layout; and [role="dialog"] ≤640px is
  // pinned to the bottom of the LAYOUT viewport, under the keyboard. So: the
  // overlay and a box above z-1000, the box sized to the VISUAL viewport (as
  // Opinions' compose sheet does), and the dialog — `.lk-vv` in index.css
  // takes it out of the pin — just fills the box. `.lk-reset` keeps the legacy
  // button padding / focus rules off the buttons.
  //
  // The box stops click propagation: React bubbles portal events up the
  // component tree, and Videos.tsx renders this inside the reel, so a tap on
  // the search box or the list reached the reel's tap-to-pause behind it
  // (pausing it, or unmuting it).
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogPortal>
        <DialogOverlay className="z-[1010]" />
        <div
          className="lk-reset fixed inset-x-0 top-0 z-[1010] flex justify-center sm:items-center sm:p-6"
          style={viewport ? { top: viewport.top, height: viewport.height } : { bottom: 0 }}
          onClick={(e) => e.stopPropagation()}
        >
          <DialogPrimitive.Content className="lk-vv flex h-full w-full flex-col bg-background outline-none sm:h-[34rem] sm:max-h-full sm:max-w-3xl sm:rounded-lg sm:border sm:shadow-lg">
            <div className="flex items-center gap-2 border-b px-4 py-3">
              <button onClick={onClose} aria-label={t('common.close', 'Close')} className="rounded-full p-1 hover:bg-muted">
                <X className="size-5" />
              </button>
              <DialogTitle className="flex-1 text-base">{isVideo ? 'Send video' : 'Send post'}</DialogTitle>
              <DialogDescription className="sr-only">{t('share.send_to_people', 'Send this post to people on Lokips')}</DialogDescription>
              {/* Outside Lokips — these skip the recipient list and its privacy rules. */}
              <button onClick={copy} aria-label={t('share.copy_link', 'Copy link')} className="grid size-9 place-items-center rounded-full bg-muted hover:bg-muted/70">
                {copied ? <Check className="size-4" /> : <Link2 className="size-4" />}
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(url)}`}
                target="_blank"
                rel="noreferrer"
                aria-label={t('share.to_whatsapp', 'Share to WhatsApp')}
                className="grid size-9 place-items-center rounded-full bg-[#25D366] text-white"
              >
                <svg viewBox="0 0 24 24" className="size-4 fill-current">
                  <path d="M12 2a10 10 0 0 0-8.6 15L2 22l5.1-1.3A10 10 0 1 0 12 2zm5.8 14.1c-.2.7-1.4 1.3-1.9 1.3-.5.1-1.1.1-1.8-.1-.4-.1-1-.3-1.7-.6-3-1.3-4.9-4.3-5-4.5-.1-.2-1.2-1.6-1.2-3s.8-2.1 1-2.4c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.4.6-.4.4c-.1.2-.3.3-.1.6.2.3.7 1.2 1.5 1.9 1 .9 1.9 1.2 2.2 1.3.3.1.4.1.6-.1l.8-1c.2-.3.4-.2.6-.1l2 1c.3.1.5.2.5.3.1.2.1.8-.1 1.6z" />
                </svg>
              </a>
            </div>

            <div className="flex min-h-0 flex-1 flex-col md:flex-row">
              {/* Media only — no caption, no "Shared from" line. Hidden while a
                  text field has focus on phones (spec §2). */}
              <div className={cn('shrink-0 p-4 md:flex md:w-[22rem] md:items-center md:border-r', typing && 'hidden md:flex')}>
                <div className="relative h-56 w-full overflow-hidden rounded-2xl bg-black md:h-auto md:aspect-[3/4]">
                  {media && (isVideo
                    ? <PreviewVideo src={media} />
                    : <img src={media} alt="" className="size-full object-contain" />)}
                  <span className="pointer-events-none absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-black/60 text-white">
                    {isVideo ? <Video className="size-3.5" /> : <ImageIcon className="size-3.5" />}
                  </span>
                  {post.authorHandle && (
                    <span className="pointer-events-none absolute bottom-2 right-2 flex items-center gap-1.5 rounded-full bg-black/55 py-1 pl-1 pr-2.5 text-xs font-semibold text-white">
                      <Avatar className="size-[18px]">
                        <AvatarImage src={post.authorAvatar ?? undefined} />
                        <AvatarFallback className="text-[8px]">{post.authorHandle[0]}</AvatarFallback>
                      </Avatar>
                      @{post.authorHandle}
                    </span>
                  )}
                </div>
              </div>

              {/* A tap on a person or on Send must not blur the field being
                  typed in: on phones the blur brings the preview back, the
                  list jumps ~15rem, and the tap lands on whatever moved under
                  the finger — picking people from a search didn't work. */}
              <div
                className="flex min-h-0 flex-1 flex-col"
                onMouseDown={(e) => { if ((e.target as Element).closest('button')) e.preventDefault(); }}
              >
                <div className="relative px-4 pt-4">
                  <Search className="pointer-events-none absolute left-7 top-1/2 mt-2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder={t('share.search_people', 'Search people')}
                    onFocus={() => setTyping(true)}
                    onBlur={() => setTyping(false)}
                    className="rounded-full bg-muted pl-9"
                  />
                </div>
                <ul
                  className="min-h-0 flex-1 overflow-y-auto py-2"
                  onScroll={(e) => {
                    const t = e.currentTarget;
                    if (t.scrollHeight - t.scrollTop - t.clientHeight < 120) loadMore();
                  }}
                >
                  {people.map((p) => {
                    const on = selected.includes(p.id);
                    const blocked = !on && selected.length >= MAX_RECIPIENTS;
                    return (
                      <li key={p.id}>
                        <button
                          disabled={blocked}
                          onClick={() => toggle(p.id)}
                          className="flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-muted/60 disabled:opacity-40"
                        >
                          <Avatar className="size-10">
                            <AvatarImage src={p.avatar ?? undefined} />
                            <AvatarFallback>{p.name?.[0] ?? '?'}</AvatarFallback>
                          </Avatar>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold">{p.name}</span>
                            <span className="block truncate text-xs text-muted-foreground">@{p.username}</span>
                          </span>
                          <span
                            className={cn(
                              'grid size-5 place-items-center rounded-full border',
                              on ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/50',
                            )}
                          >
                            {on && <Check className="size-3" />}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                  {loading && (
                    <li className="grid place-items-center py-4">
                      <Loader2 className="size-5 animate-spin text-muted-foreground" />
                    </li>
                  )}
                  {!loading && !people.length && (
                    <li className="p-6 text-sm text-muted-foreground">{loadError ? `Couldn't load people: ${loadError}` : q ? 'No people found' : 'No one to send to yet'}</li>
                  )}
                </ul>

                <div className="border-t p-3">
                  {(error || selected.length >= MAX_RECIPIENTS) && (
                    <p className={cn('mb-2 text-xs', error ? 'text-destructive' : 'text-muted-foreground')}>
                      {error ?? `You can send to ${MAX_RECIPIENTS} people at a time`}
                    </p>
                  )}
                  <div className="flex items-center gap-2">
                    <Input
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder={t('share.add_message', 'Add a message')}
                      onFocus={() => setTyping(true)}
                      onBlur={() => setTyping(false)}
                      onKeyDown={(e) => e.key === 'Enter' && send()}
                      className="rounded-full bg-muted"
                    />
                    <button
                      onClick={send}
                      disabled={!selected.length || sending}
                      aria-label={t('share.send', 'Send')}
                      className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground disabled:opacity-40"
                    >
                      {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </DialogPrimitive.Content>
        </div>
      </DialogPortal>
    </Dialog>
  );
}

/**
 * The preview's clip, playable: tap to play / pause, a play mark while paused
 * (it used to be a bare <video> under a decorative Play icon — nothing
 * happened on tap). Muted because the reel behind the dialog keeps its sound.
 * `#t=0.1` paints the first frame from metadata (no server-side poster).
 * Its own component so the play state resets each time the dialog opens.
 */
function PreviewVideo({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  };
  return (
    <button type="button" onClick={toggle} aria-label={playing ? 'Pause video' : 'Play video'} className="block size-full">
      <video
        ref={ref}
        src={src.includes('#') ? src : `${src}#t=0.1`}
        muted
        playsInline
        loop
        preload="metadata"
        tabIndex={-1}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className="pointer-events-none size-full object-contain"
      />
      {!playing && (
        <Play className="pointer-events-none absolute left-1/2 top-1/2 size-11 -translate-x-1/2 -translate-y-1/2 fill-white text-white" />
      )}
    </button>
  );
}

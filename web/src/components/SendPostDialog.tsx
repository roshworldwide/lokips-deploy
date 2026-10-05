import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ArrowLeft, Check, Link2, Loader2, Play, Search, Send, X } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogOverlay, DialogPortal, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { VerifiedBadge } from '@/components/VerifiedBadge';
import { AuthorHandleTag, MediaKindBadge } from '@/components/ShareMediaMarks';
import { cn } from '@/lib/utils';
import { apiErrorMessage } from '@/lib/apiClient';
import { feedCardAspect } from '@/lib/mediaAspect';
import { firstMedia, isVideoPost, mediaMetaAspect, shareFailureText, type MediaMetaEntry } from '@/lib/sharedPost';
import { useVisibleViewport } from '@/hooks/useKeyboardInset';
import { holdPlayback } from '@/lib/playbackHold';
import {
  fetchShareRecipients, findOrCreateConversation, sendMessageApi, type ShareRecipient,
} from '@/lib/api/messages';

/** Product cap — client-side only, there is no batch share endpoint. */
const MAX_RECIPIENTS = 5;

/**
 * Preview sizing (product rule P-g): full width, height from the media's own
 * aspect, capped. Below the preview the screen still needs the search field,
 * a usable slice of the list and the composer (`RESERVED_H`); when the
 * keyboard leaves less room than that the preview shrinks, and below
 * `MIN_PREVIEW_H` it steps aside entirely rather than pushing Send off screen.
 */
const PREVIEW_CAP_H = 320;
const RESERVED_H = 264;
const MIN_PREVIEW_H = 96;

/** The real WhatsApp mark (Simple Icons, CC0), drawn white on #25D366 (P-h). */
const WHATSAPP_PATH =
  'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z';

export interface SendPostTarget {
  id: string;
  media?: string | string[] | null;
  mediaType?: string | null;
  /** The post's stored dimensions (`mediaMeta`) — sizes the preview before the media loads. */
  mediaMeta?: (MediaMetaEntry | null)[] | null;
  /** Shown as the preview of a text-only post (no media to show). */
  content?: string | null;
  authorHandle?: string;
  authorAvatar?: string | null;
}

/** The loose post shapes the feed, profile, detail and Clips surfaces carry. */
interface ShareablePost {
  id: string;
  media?: string | string[] | null;
  videos?: string[];
  images?: string[];
  mediaType?: string | null;
  mediaMeta?: (MediaMetaEntry | null)[] | null;
  content?: string | null;
  authorHandle?: string;
  authorAvatar?: string | null;
  author?: { username?: string; avatar?: string | null } | null;
}

/** The Send target for a post as any surface holds it (media may live in `videos`/`images`). */
export function sendTargetFor(post: ShareablePost): SendPostTarget {
  const own = firstMedia(post.media) ? post.media : null;
  const media = own ?? (post.videos?.length ? post.videos : post.images?.length ? post.images : null);
  return {
    id: post.id,
    media,
    mediaType: post.mediaType ?? (!own && post.videos?.length ? 'video' : null),
    mediaMeta: post.mediaMeta ?? null,
    content: post.content ?? '',
    authorHandle: post.authorHandle ?? post.author?.username,
    authorAvatar: post.authorAvatar ?? post.author?.avatar ?? null,
  };
}

interface Failure {
  id: string;
  text: string;
}

/**
 * Send video / Send post — "Lokips — Send video & inbox share (v2)".
 *
 * One column at every width, as the spec lays it out (§S1–S5): the header
 * (back, title, Copy link + WhatsApp — in every state), the media-only
 * preview with its type badge and @handle ON the media, then Search people,
 * the list and the optional note + Send. Focusing search is Instagram's
 * search mode (§S6, P-i): the preview leaves the layout, the field sits
 * directly under the header, the list takes the rest of the space above the
 * keyboard, and the composer steps aside unless someone is picked (then a
 * compact Send bar). Back, Esc, browser back, the field's ×, the keyboard's
 * Search key and plain unfocus all leave search mode first (§S7).
 *
 * Android: `SendPostScreen.kt`; iOS: `SendPostView.swift`.
 */
export function SendPostDialog({
  open, onClose, post,
}: { open: boolean; onClose: () => void; post: SendPostTarget }) {
  const media = firstMedia(post.media);
  const isVideo = isVideoPost(post);
  const url = `${window.location.origin}/post/${post.id}`;

  const [q, setQ] = useState('');
  const [people, setPeople] = useState<ShareRecipient[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Kept as whole rows, not ids: a pick must survive the search that found it
  // being cleared, and a failed send names the person.
  const [selected, setSelected] = useState<ShareRecipient[]>([]);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [failures, setFailures] = useState<Failure[]>([]);
  const [copied, setCopied] = useState(false);
  // Search mode = the search field has focus (§S6).
  const [searching, setSearching] = useState(false);
  // The media's own aspect, read off the element when the post has no
  // `mediaMeta` (older rows) — clamped like a feed card.
  const [measured, setMeasured] = useState<number | null>(null);
  const [bodyH, setBodyH] = useState(0);

  const viewport = useVisibleViewport(open);
  const contentRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  // Bumped by every new query and by closing: a response from an older
  // generation is dropped instead of overwriting newer state.
  const gen = useRef(0);
  const loadingMoreRef = useRef(false);
  const openRef = useRef(open);
  openRef.current = open;
  const searchingRef = useRef(searching);
  searchingRef.current = searching;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Closing forgets everything. This component stays mounted (closed) under
  // every reel and post card, so a reopen used to show the last search, the
  // last note and — worst — the last people still ticked: one tap re-sent.
  // Only on the open → closed edge: on mount the state is already fresh, and
  // the new [] each setter gets would re-render every card's closed dialog.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (open || !wasOpen.current) {
      wasOpen.current = open;
      return;
    }
    wasOpen.current = false;
    gen.current++;
    loadingMoreRef.current = false;
    setQ('');
    setPeople([]);
    setCursor(null);
    setLoading(false);
    setLoadingMore(false);
    setLoadError(null);
    setSelected([]);
    setNote('');
    setSending(false);
    setFailures([]);
    setCopied(false);
    setSearching(false);
    setMeasured(null);
  }, [open]);

  // Debounced reload for the open dialog and each new query.
  useEffect(() => {
    if (!open) return;
    const my = ++gen.current;
    loadingMoreRef.current = false;
    setLoadingMore(false);
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetchShareRecipients({ q });
        if (my !== gen.current) return;
        setPeople(r.recipients);
        setCursor(r.nextCursor);
        setLoadError(null);
        listRef.current?.scrollTo?.({ top: 0 });
      } catch (e) {
        // Surface it: an unreachable endpoint must not read as "nobody to send to".
        if (my === gen.current) { setPeople([]); setCursor(null); setLoadError(apiErrorMessage(e)); }
      } finally {
        if (my === gen.current) setLoading(false);
      }
    }, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, open]);

  // Next page. Its own flag, not `loading`: a new query that starts while a
  // page is in flight owns `loading`, and this request's late `finally` used
  // to switch the new query's spinner off.
  const loadMore = async () => {
    if (!cursor || loading || loadingMoreRef.current) return;
    const my = gen.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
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
      if (my === gen.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  };

  // P-e: nothing else plays while the Send screen is open — the reel behind
  // it, a feed video — and whatever was playing resumes afterwards. Three
  // parts: pause what plays now; hold playback (lib/playbackHold.ts) so the
  // feed doesn't START a video that scrolls into view as Share is tapped (it
  // did, with sound, a moment after the dialog opened); and pause anything
  // that starts anyway (the reel's `autoPlay` once its data arrives) — `play`
  // doesn't bubble, so the listener captures. On close: resume, then release,
  // so a feed video the hold kept waiting still goes through FeedVideo's
  // one-at-a-time coordinator.
  useEffect(() => {
    if (!open) return;
    const paused: HTMLVideoElement[] = [];
    const stop = (v: EventTarget | null) => {
      if (!(v instanceof HTMLVideoElement) || v.paused || contentRef.current?.contains(v)) return;
      v.pause();
      if (!paused.includes(v)) paused.push(v);
    };
    document.querySelectorAll('video').forEach(stop);
    const release = holdPlayback();
    const onPlay = (e: Event) => stop(e.target);
    document.addEventListener('play', onPlay, true);
    return () => {
      document.removeEventListener('play', onPlay, true);
      for (const v of paused) if (v.isConnected) v.play().catch(() => {});
      release();
    };
  }, [open]);

  const leaveSearch = useCallback(() => {
    inputRef.current?.blur();
    setSearching(false);
  }, []);

  // Browser / phone back (§S7): leaves search mode first, then closes — never
  // the page underneath (the reel, /post/:id). One same-URL history entry is
  // kept while open; back consumes it. Spreading the router's own state
  // (key/idx) makes React Router read it as the page it already shows — the
  // same guard the signup wizard uses (pages/Auth.tsx).
  useEffect(() => {
    if (!open) return;
    const arm = () => window.history.pushState({ ...window.history.state, lokipsSendPost: true }, '');
    arm();
    let armed = true;
    const onPop = () => {
      if (!armed) return;
      if (searchingRef.current) {
        leaveSearch();
        arm();
        return;
      }
      armed = false;
      onCloseRef.current();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      // Closed some other way: drop the entry, but only while it is still the
      // current one — never undo a navigation that happened meanwhile.
      if (armed && window.history.state?.lokipsSendPost) window.history.back();
    };
  }, [open, leaveSearch]);

  // How much room the column has, for the preview's cap (see PREVIEW_CAP_H).
  useLayoutEffect(() => {
    if (!open) return;
    const el = bodyRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => setBodyH(el.clientHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  // Leaving (or entering) search mode starts the list from the top.
  useEffect(() => {
    listRef.current?.scrollTo?.({ top: 0 });
  }, [searching]);

  const previewMaxH = bodyH ? Math.min(PREVIEW_CAP_H, bodyH - RESERVED_H) : PREVIEW_CAP_H;
  const showPreview = !searching && previewMaxH >= MIN_PREVIEW_H;

  const toggle = (p: ShareRecipient) => {
    setSelected((s) => (s.some((x) => x.id === p.id)
      ? s.filter((x) => x.id !== p.id)
      : s.length < MAX_RECIPIENTS ? [...s, p] : s));
  };

  const copy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        // No async clipboard (an insecure context): the legacy copy command,
        // from a field inside the dialog so its focus trap doesn't fight it.
        const box = document.createElement('textarea');
        box.value = url;
        box.setAttribute('readonly', '');
        box.style.cssText = 'position:absolute;opacity:0;pointer-events:none';
        (contentRef.current ?? document.body).appendChild(box);
        box.select();
        const ok = document.execCommand('copy');
        box.remove();
        if (!ok) throw new Error('copy failed');
      }
      setCopied(true);
      // As long as the check mark: the toast covers the header on phones.
      toast.success('Link copied', { duration: 1500 });
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy the link");
    }
  };

  // One message per person (there is no batch endpoint), and each result
  // counts on its own (P-b): delivered people leave the selection, failed ones
  // stay ticked and are named with the reason, and the screen stays open
  // until everything went — then it closes with "Sent".
  const send = async () => {
    if (!selected.length || sending) return;
    const targets = selected;
    const body = note.trim();
    setSending(true);
    setFailures([]);
    const results = await Promise.allSettled(targets.map(async (p) => {
      const { conversationId } = await findOrCreateConversation(p.id);
      await sendMessageApi(conversationId, { body, sharedPostId: post.id });
    }));
    if (!openRef.current) return;
    setSending(false);
    const failed: { person: ShareRecipient; text: string }[] = [];
    results.forEach((r, i) => {
      if (r.status === 'rejected') failed.push({ person: targets[i], text: shareFailureText(r.reason) });
    });
    if (!failed.length) {
      toast.success('Sent');
      onClose();
      return;
    }
    const delivered = targets.filter((p) => !failed.some((f) => f.person.id === p.id));
    if (delivered.length) toast.success(`Sent to ${delivered.map((p) => `@${p.username}`).join(', ')}`);
    setSelected(failed.map((f) => f.person));
    // With one person picked the reason is shown as is ("This account is not
    // accepting messages."); with several, each line names whose send failed.
    setFailures(failed.map((f) => ({
      id: f.person.id,
      text: targets.length > 1 ? `@${f.person.username}: ${f.text}` : f.text,
    })));
  };

  const back = () => (searchingRef.current ? leaveSearch() : onClose());
  const clearSearch = () => {
    setQ('');
    leaveSearch();
  };

  const shownFailures = failures.filter((f) => selected.some((p) => p.id === f.id));
  const atCap = selected.length >= MAX_RECIPIENTS;
  // While searching the composer steps aside — unless someone is picked, in
  // which case a compact Send bar stays reachable (P-i).
  const showComposer = !searching || selected.length > 0;

  // Not ui/dialog's DialogContent — the legacy CSS (context/web.md "Gotchas")
  // broke it three ways on phones: its z-50 sat under the top bar, which that
  // CSS makes `fixed` at z-index 1000; the `<header>` it held was itself made
  // `fixed`; and [role="dialog"] ≤640px is pinned to the bottom of the LAYOUT
  // viewport, under the keyboard. So: the overlay and a box above every other
  // layer — PostDetailModal sits at z-[10001] and opens Send from inside, so
  // the dialog used to open invisibly behind it — the box sized to the VISUAL
  // viewport, and the dialog (`.lk-vv` in index.css takes it out of the pin)
  // filling it. `.lk-reset` keeps the legacy button padding / focus rules off.
  //
  // The box stops click propagation: React bubbles portal events up the
  // component tree, and this renders inside a reel (tap = pause) and inside
  // post cards (tap = open the post). The overlay does too: a click outside
  // closes on pointerdown, and the click that follows lands on the overlay
  // while it fades out.
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogPortal>
        <DialogOverlay className="z-[10050] bg-black/60" onClick={(e) => e.stopPropagation()} />
        <div
          className="lk-reset fixed inset-x-0 top-0 z-[10050] flex justify-center sm:items-center sm:p-6"
          style={viewport ? { top: viewport.top, height: viewport.height } : { bottom: 0 }}
          onClick={(e) => e.stopPropagation()}
        >
          <DialogPrimitive.Content
            ref={contentRef}
            tabIndex={-1}
            // Focus the dialog itself: focusing the search field would open the
            // keyboard (search mode) the moment the screen appears.
            onOpenAutoFocus={(e) => { e.preventDefault(); contentRef.current?.focus(); }}
            onEscapeKeyDown={(e) => {
              if (searchingRef.current) {
                e.preventDefault();
                leaveSearch();
              }
            }}
            // A press on any button here — a person, ×, Send, and the header's
            // back arrow — must not blur the field being typed in. The blur
            // would end search mode before the tap lands: the preview comes
            // back, the list moves under the finger, and Back saw search mode
            // already over and closed the screen instead of leaving it.
            onMouseDown={(e) => { if ((e.target as Element).closest('button')) e.preventDefault(); }}
            className="lk-vv flex h-full w-full flex-col overflow-hidden bg-background outline-none sm:h-[min(48rem,100%)] sm:max-w-[30rem] sm:rounded-2xl sm:border sm:shadow-xl"
          >
            <div className="flex shrink-0 items-center gap-2 border-b px-2 py-2">
              <button type="button" onClick={back} aria-label="Back" className="grid size-10 place-items-center rounded-full hover:bg-muted">
                <ArrowLeft className="size-5" />
              </button>
              <DialogTitle className="min-w-0 flex-1 truncate text-base font-semibold">{isVideo ? 'Send video' : 'Send post'}</DialogTitle>
              <DialogDescription className="sr-only">Send this post to people on Lokips</DialogDescription>
              {/* Outside Lokips (§S18): these skip the list and its privacy rules. */}
              <button
                type="button"
                onClick={copy}
                aria-label={copied ? 'Link copied' : 'Copy link'}
                className="grid size-10 place-items-center rounded-full bg-muted hover:bg-muted/70"
              >
                {copied ? <Check className="size-4 text-primary" /> : <Link2 className="size-4" />}
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(url)}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Share to WhatsApp"
                className="mr-1 grid size-10 place-items-center rounded-full bg-[#25D366] text-white"
              >
                <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="#FFFFFF">
                  <path d={WHATSAPP_PATH} />
                </svg>
              </a>
            </div>

            <div ref={bodyRef} className="flex min-h-0 flex-1 flex-col">
              {/* The search field below keeps its identity (this slot stays a
                  `false`), so hiding the preview never remounts it — focus
                  and the keyboard survive. */}
              {showPreview && (
                <SharePreview
                  post={post}
                  media={media}
                  isVideo={isVideo}
                  aspect={mediaMetaAspect(post.mediaMeta) ?? measured ?? (isVideo ? 9 / 16 : 1)}
                  maxH={previewMaxH}
                  onMeasured={setMeasured}
                />
              )}

              <div className="relative shrink-0 px-4 pb-2 pt-3">
                <Search className="pointer-events-none absolute left-7 top-[calc(50%+2px)] size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  ref={inputRef}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onFocus={() => setSearching(true)}
                  onBlur={() => setSearching(false)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); leaveSearch(); } }}
                  enterKeyHint="search"
                  autoComplete="off"
                  placeholder="Search people"
                  aria-label="Search people"
                  className="h-10 w-full rounded-full bg-muted pl-9 pr-10 text-sm outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/30"
                />
                {q && (
                  <button
                    type="button"
                    onClick={clearSearch}
                    aria-label="Clear search"
                    className="absolute right-6 top-[calc(50%+2px)] grid size-7 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-background"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>

              <ul
                ref={listRef}
                aria-label="People"
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1"
                onScroll={(e) => {
                  const t = e.currentTarget;
                  if (t.scrollHeight - t.scrollTop - t.clientHeight < 120) void loadMore();
                }}
              >
                {people.map((p) => {
                  const on = selected.some((x) => x.id === p.id);
                  const blocked = !on && atCap;
                  const failed = shownFailures.some((f) => f.id === p.id);
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        disabled={blocked}
                        onClick={() => toggle(p)}
                        aria-pressed={on}
                        className="flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-muted/60 disabled:opacity-40"
                      >
                        <Avatar className="size-11">
                          <AvatarImage src={p.avatar ?? undefined} />
                          <AvatarFallback>{p.name?.[0] ?? '?'}</AvatarFallback>
                        </Avatar>
                        <span className="min-w-0 flex-1">
                          <span className="flex min-w-0 items-center gap-1">
                            <span className="truncate text-sm font-semibold">{p.name}</span>
                            {p.isVerified && <VerifiedBadge size={14} />}
                          </span>
                          <span className={cn('block truncate text-xs', failed ? 'text-destructive' : 'text-muted-foreground')}>@{p.username}</span>
                        </span>
                        <span
                          aria-hidden
                          className={cn(
                            'grid size-6 shrink-0 place-items-center rounded-full border-2',
                            on ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/40',
                          )}
                        >
                          {on && <Check className="size-3.5" strokeWidth={3} />}
                        </span>
                      </button>
                    </li>
                  );
                })}
                {(loading || loadingMore) && (
                  <li className="grid place-items-center py-4" aria-label="Loading">
                    <Loader2 className="size-5 animate-spin text-muted-foreground" />
                  </li>
                )}
                {!loading && !people.length && (
                  <li className="px-6 py-8 text-center text-sm text-muted-foreground">
                    {loadError ? `Couldn't load people: ${loadError}` : q ? 'No people found' : 'No one to send to yet'}
                  </li>
                )}
              </ul>

              {showComposer && (
                <div className="shrink-0 border-t px-3 pb-3 pt-2">
                  {(shownFailures.length > 0 || atCap) && (
                    <div className="mb-2 space-y-0.5 px-1 text-xs" role={shownFailures.length ? 'alert' : undefined}>
                      {shownFailures.map((f) => <p key={f.id} className="text-destructive">{f.text}</p>)}
                      {atCap && <p className="text-muted-foreground">You can send to {MAX_RECIPIENTS} people at a time</p>}
                    </div>
                  )}
                  {searching ? (
                    <button
                      type="button"
                      onClick={send}
                      disabled={sending}
                      className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60"
                    >
                      {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                      <span className="truncate">
                        Send to {selected.length === 1 ? selected[0].name : `${selected.length} people`}
                      </span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <input
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void send(); } }}
                        placeholder="Add a message"
                        aria-label="Add a message"
                        maxLength={2000}
                        className="h-10 min-w-0 flex-1 rounded-full bg-muted px-4 text-sm outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/30"
                      />
                      <button
                        type="button"
                        onClick={send}
                        disabled={!selected.length || sending}
                        aria-label="Send"
                        className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground disabled:opacity-40"
                      >
                        {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </DialogPrimitive.Content>
        </div>
      </DialogPortal>
    </Dialog>
  );
}

/**
 * The media and nothing else (§S2): no "Shared from" line, no caption. The box
 * takes the media's aspect and is capped in height, narrowing so that its
 * edges ARE the media's edges — which is what puts the badge and the @handle
 * ON the picture (P-g). A post with no media shows its text instead of an
 * empty black box with a photo badge.
 */
function SharePreview({
  post, media, isVideo, aspect, maxH, onMeasured,
}: {
  post: SendPostTarget;
  media: string | null;
  isVideo: boolean;
  aspect: number;
  maxH: number;
  onMeasured: (aspect: number | null) => void;
}) {
  const handle = post.authorHandle;
  if (!media) {
    return (
      <div className="shrink-0 px-4 pt-4" data-testid="send-preview">
        <div
          data-testid="send-preview-text"
          className="relative overflow-hidden rounded-2xl border bg-muted/40 px-4 pb-11 pt-4"
          style={{ maxHeight: maxH }}
        >
          <p className="line-clamp-5 whitespace-pre-wrap break-words text-[15px] leading-snug">{post.content}</p>
          {handle && <AuthorHandleTag handle={handle} avatar={post.authorAvatar} />}
        </div>
      </div>
    );
  }
  return (
    <div className="flex shrink-0 justify-center px-4 pt-4" data-testid="send-preview">
      <div
        data-testid="send-preview-media"
        className="relative overflow-hidden rounded-2xl bg-black"
        style={{ aspectRatio: String(aspect), width: `min(100%, ${Math.floor(maxH * aspect)}px)` }}
      >
        {isVideo
          ? <PreviewVideo src={media} onMeasured={onMeasured} />
          : (
            <img
              src={media}
              alt=""
              className="lk-fill"
              onLoad={(e) => onMeasured(feedCardAspect(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight))}
            />
          )}
        <MediaKindBadge video={isVideo} />
        {handle && <AuthorHandleTag handle={handle} avatar={post.authorAvatar} />}
      </div>
    </div>
  );
}

/**
 * The preview's clip (P-e): a tap plays it WITH sound — the tap is the user
 * gesture that allows it — and another tap pauses. `#t=0.1` paints the first
 * frame from the clip itself (there is no server-side poster). Unmounting
 * (search mode hides the preview, or the screen closes) releases the element's
 * decoder and download rather than leaving it to the garbage collector.
 */
function PreviewVideo({ src, onMeasured }: { src: string; onMeasured: (aspect: number | null) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const v = ref.current;
    return () => {
      if (!v) return;
      v.pause();
      v.removeAttribute('src');
      v.load();
    };
  }, []);
  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    if (v.paused) {
      v.muted = false;
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  };
  return (
    <button type="button" onClick={toggle} aria-label={playing ? 'Pause video' : 'Play video'} className="absolute inset-0 block size-full">
      <video
        ref={ref}
        src={src.includes('#') ? src : `${src}#t=0.1`}
        playsInline
        loop
        preload="metadata"
        tabIndex={-1}
        onLoadedMetadata={(e) => onMeasured(feedCardAspect(e.currentTarget.videoWidth, e.currentTarget.videoHeight))}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className="lk-fill pointer-events-none"
      />
      {!playing && (
        <span className="pointer-events-none absolute left-1/2 top-1/2 grid size-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/45">
          <Play className="ml-0.5 size-7 fill-white text-white" />
        </span>
      )}
    </button>
  );
}

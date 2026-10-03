import { useEffect, useRef, useState } from 'react';
import { Check, Image as ImageIcon, Link2, Loader2, Play, Search, Send, Video, X } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { apiErrorMessage } from '@/lib/apiClient';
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
  const [searchFocused, setSearchFocused] = useState(false);
  const gen = useRef(0);

  // Debounced reload; `gen` drops a slow response that a newer query overtook.
  useEffect(() => {
    if (!open) return;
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

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex h-[100dvh] max-w-none flex-col gap-0 rounded-none p-0 sm:h-[34rem] sm:max-w-3xl sm:rounded-lg [&>button:last-child]:hidden">
        <header className="flex items-center gap-2 border-b px-4 py-3">
          <button onClick={onClose} aria-label="Close" className="rounded-full p-1 hover:bg-muted">
            <X className="size-5" />
          </button>
          <DialogTitle className="flex-1 text-base">{isVideo ? 'Send video' : 'Send post'}</DialogTitle>
          <DialogDescription className="sr-only">Send this post to people on Lokips</DialogDescription>
          {/* Outside Lokips — these skip the recipient list and its privacy rules. */}
          <button onClick={copy} aria-label="Copy link" className="grid size-9 place-items-center rounded-full bg-muted hover:bg-muted/70">
            {copied ? <Check className="size-4" /> : <Link2 className="size-4" />}
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(url)}`}
            target="_blank"
            rel="noreferrer"
            aria-label="Share to WhatsApp"
            className="grid size-9 place-items-center rounded-full bg-[#25D366] text-white"
          >
            <svg viewBox="0 0 24 24" className="size-4 fill-current">
              <path d="M12 2a10 10 0 0 0-8.6 15L2 22l5.1-1.3A10 10 0 1 0 12 2zm5.8 14.1c-.2.7-1.4 1.3-1.9 1.3-.5.1-1.1.1-1.8-.1-.4-.1-1-.3-1.7-.6-3-1.3-4.9-4.3-5-4.5-.1-.2-1.2-1.6-1.2-3s.8-2.1 1-2.4c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.4.6-.4.4c-.1.2-.3.3-.1.6.2.3.7 1.2 1.5 1.9 1 .9 1.9 1.2 2.2 1.3.3.1.4.1.6-.1l.8-1c.2-.3.4-.2.6-.1l2 1c.3.1.5.2.5.3.1.2.1.8-.1 1.6z" />
            </svg>
          </a>
        </header>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Media only — no caption, no "Shared from" line. Hidden while the
              search box has focus on phones (spec §2). */}
          <div className={cn('shrink-0 p-4 md:flex md:w-[22rem] md:items-center md:border-r', searchFocused && 'hidden md:flex')}>
            <div className="relative h-56 w-full overflow-hidden rounded-2xl bg-black md:h-auto md:aspect-[3/4]">
              {media && (isVideo
                ? <video src={media} muted playsInline preload="metadata" className="size-full object-contain" />
                : <img src={media} alt="" className="size-full object-contain" />)}
              {isVideo && (
                <Play className="absolute left-1/2 top-1/2 size-11 -translate-x-1/2 -translate-y-1/2 fill-white text-white" />
              )}
              <span className="absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-black/60 text-white">
                {isVideo ? <Video className="size-3.5" /> : <ImageIcon className="size-3.5" />}
              </span>
              {post.authorHandle && (
                <span className="absolute bottom-2 right-2 flex items-center gap-1.5 rounded-full bg-black/55 py-1 pl-1 pr-2.5 text-xs font-semibold text-white">
                  <Avatar className="size-[18px]">
                    <AvatarImage src={post.authorAvatar ?? undefined} />
                    <AvatarFallback className="text-[8px]">{post.authorHandle[0]}</AvatarFallback>
                  </Avatar>
                  @{post.authorHandle}
                </span>
              )}
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col">
            <div className="relative px-4 pt-4">
              <Search className="pointer-events-none absolute left-7 top-1/2 mt-2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search people"
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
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
                  placeholder="Add a message"
                  onKeyDown={(e) => e.key === 'Enter' && send()}
                  className="rounded-full bg-muted"
                />
                <button
                  onClick={send}
                  disabled={!selected.length || sending}
                  aria-label="Send"
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground disabled:opacity-40"
                >
                  {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                </button>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

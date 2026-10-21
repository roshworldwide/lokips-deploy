import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useNavigate } from 'react-router-dom';
import { Bookmark, Eye, Loader2, MoreHorizontal, Share, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useAuth } from '@/hooks/useAuth';
import { useVisibleViewport } from '@/hooks/useKeyboardInset';
import { apiErrorMessage } from '@/lib/apiClient';
import { cn } from '@/lib/utils';
import { fetchLTopics, type ApiLTopic, type ApiOpinion } from '@/lib/api/opinions';
import {
  avatarBackground,
  formatAgo,
  formatCount,
  opinionPath,
  queueView,
  scoreOf,
  topicCreatedLabel,
  topicLetter,
  topicPath,
  useOpinions,
} from './store';

/**
 * Opinions building blocks. Behaviour follows the original Opinions prototype
 * (kmIRRr5mpiSC07ZH-grok-workspace/src/components/opinions/OpinionsApp.tsx);
 * the look is the app's own — shadcn tokens and `Button`, laptop-first.
 */

export const TEXT_BODY = 'text-[15px] leading-relaxed';

/** Round ghost icon button with the feed's tinted hover (see PostActions). */
const ICON_BTN =
  'inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary';

/** The apps' colours for a cast vote (iOS/Android `LokipsColor.blue` / `.danger`). */
const VOTE_UP = 'text-[#1D9BF0]';
const VOTE_DOWN = 'text-[#F4212E]';

/**
 * A vote mark: an OUTLINE triangle, as in the Opinions reference and the apps
 * (SF Symbols `arrowtriangle.up` / `arrowtriangle.down`). It is never filled —
 * a cast vote shows only in the colour (Lokips blue up, red down, otherwise
 * muted), which the button sets as `currentColor`. (It used to be a filled
 * arrow with a shaft.)
 */
export function VoteTriangle({ dir }: { dir: 'up' | 'down' }) {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px] shrink-0" aria-hidden="true" data-vote-icon={dir}>
      <path
        d={dir === 'up' ? 'M12 5 20 18.5H4Z' : 'M12 19 4 5.5H20Z'}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Stacking for Opinions overlays: index.css pins XLayout's phone top bar at z-1000. */
const Z_OVERLAY = 'z-[1010]';

export function TopicMark({ name, logo, big = false }: { name: string; logo?: string | null; big?: boolean }) {
  if (logo) {
    // `size-*!` and an inline object-fit because index.css sets `img { height: auto }`
    // (the size utility alone loses) and stretches any class containing "cover" on phones.
    return (
      <img
        src={logo}
        alt=""
        className={`${big ? 'size-16!' : 'size-12!'} shrink-0 rounded-xl border border-border`}
        style={{ objectFit: 'cover' }}
      />
    );
  }
  return (
    <span
      className={`inline-flex ${big ? 'size-16 text-2xl' : 'size-12 text-lg'} shrink-0 items-center justify-center rounded-xl bg-primary/10 font-bold text-primary`}
    >
      {topicLetter(name)}
    </span>
  );
}

export function BtAvatar({ seed }: { seed: string }) {
  return (
    <span
      className="op-bt-mark inline-flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
      style={{ background: avatarBackground(seed) }}
      aria-hidden="true"
    >
      bt
    </span>
  );
}

/** Reports `onVisible` once, the first time the element scrolls into view. */
function useSeen(onVisible: () => void, enabled = true, threshold = 0) {
  const ref = useRef<HTMLElement>(null);
  const cb = useRef(onVisible);
  cb.current = onVisible;
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    const watcher = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          cb.current();
          watcher.disconnect();
        }
      },
      { threshold },
    );
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [enabled, threshold]);
  return ref;
}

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
      <p ref={ref} className={`${TEXT_BODY} whitespace-pre-wrap break-words ${open ? '' : 'line-clamp-6'}`}>
        {text}
      </p>
      {overflows ? (
        <button type="button" className="mt-1 text-sm font-medium text-primary hover:underline" onClick={() => setOpen((v) => !v)}>
          {open ? 'Show less' : 'Show more'}
        </button>
      ) : null}
    </div>
  );
}

function OpinionActions({ id, slug }: { id: string; slug: string }) {
  const { t } = useLanguage();
  const opinion = useOpinions((s) => s.opinions[id]);
  const vote = useOpinions((s) => s.vote);
  const toggleSave = useOpinions((s) => s.toggleSaveOpinion);
  const share = useOpinions((s) => s.share);
  if (!opinion) return null;

  const voteBtn = (dir: 'up' | 'down', count: number, label: string) => {
    const active = opinion.myVote === dir;
    const tone =
      dir === 'up'
        ? cn('hover:bg-[#1D9BF0]/10 hover:text-[#1D9BF0]', active && VOTE_UP)
        : cn('hover:bg-[#F4212E]/10 hover:text-[#F4212E]', active && VOTE_DOWN);
    // `-mx-1.5` cancels the padding, so the hit area grows without moving the
    // marks: the gaps below are measured between what you see.
    return (
      <button
        type="button"
        aria-pressed={active}
        aria-label={`${label}, ${count}`}
        onClick={() => vote(id, dir)}
        data-vote={dir}
        className={cn('-mx-1.5 inline-flex h-9 items-center gap-1 rounded-full px-1.5 text-sm tabular-nums text-muted-foreground transition-colors', tone)}
      >
        <VoteTriangle dir={dir} />
        {formatCount(count)}
      </button>
    );
  };

  // Up and down sit 12px apart, then a clear 24px before the views — they used
  // to be spread evenly (justify-between), so views read as a third vote.
  // `ms-6`, not `ml-6`: a legacy ≤768px rule restyles the exact `.ml-6` class.
  return (
    <div className="mt-2 flex max-w-lg items-center" data-testid="opinion-actions">
      <div className="flex items-center gap-3">
        {voteBtn('up', opinion.upvotes, 'Upvote')}
        {voteBtn('down', opinion.downvotes, 'Downvote')}
      </div>
      <span
        className="ms-6 inline-flex h-9 items-center gap-1 text-sm tabular-nums text-muted-foreground"
        aria-label={`${opinion.views} views`}
        data-testid="opinion-views"
      >
        <Eye className="size-[18px]" strokeWidth={1.75} />
        {formatCount(opinion.views)}
      </span>
      <div className="-mr-2 ml-auto flex items-center">
        <button type="button" aria-label={t('opinions.share_opinion', 'Share opinion')} onClick={() => share(opinionPath(slug, id))} className={ICON_BTN}>
          <Share className="size-[18px]" strokeWidth={1.75} />
        </button>
        <button
          type="button"
          aria-pressed={opinion.isSaved}
          aria-label={opinion.isSaved ? 'Unsave opinion' : 'Save opinion'}
          onClick={() => toggleSave(id)}
          className={cn(ICON_BTN, opinion.isSaved && 'text-primary')}
        >
          <Bookmark className={`size-[18px] ${opinion.isSaved ? 'fill-current' : ''}`} strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}

/**
 * Delete (own) / Report (others). Not in the prototype — kept because
 * anonymous content needs a report path (Play Store UGC policy).
 */
function OpinionMenu({ id }: { id: string }) {
  const { t } = useLanguage();
  const isMine = useOpinions((s) => s.opinions[id]?.isMine);
  const removeOpinion = useOpinions((s) => s.removeOpinion);
  const report = useOpinions((s) => s.report);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={t('opinions.opinion_options', 'Opinion options')} className={cn(ICON_BTN, '-my-1.5 -mr-2 size-8')}>
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {isMine ? (
          <DropdownMenuItem className="text-destructive" onClick={() => removeOpinion(id)}>
            Delete opinion
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onClick={() => report(id)}>{t('opinions.report', 'Report opinion')}</DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * "Delete topic" for the topic's creator only (`isMine` on the topic; missing
 * on older servers = hidden). Asks first, since every opinion in the topic goes
 * with it (DELETE /opinions/topics/:id cascades); `onDeleted` runs after the
 * store has dropped it from every list.
 */
export function TopicMenu({ id, onDeleted, className }: { id: string; onDeleted?: () => void; className?: string }) {
  const { t } = useLanguage();
  const isMine = useOpinions((s) => !!s.topics[id]?.isMine);
  const name = useOpinions((s) => s.topics[id]?.name);
  const removeTopic = useOpinions((s) => s.removeTopic);
  const [confirming, setConfirming] = useState(false);
  if (!isMine) return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={t('opinions.topic_options', 'Topic options')} className={cn(ICON_BTN, 'size-8', className)}>
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem className="text-destructive" onClick={() => setConfirming(true)}>
            Delete topic
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Every opinion in this topic is deleted with it. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel', 'Cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={async () => {
                if (await removeTopic(id)) onDeleted?.();
              }}
            >
              Delete topic
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** One opinion, laid out like a feed post: avatar column, then header, body, actions. */
export function OpinionCard({
  id,
  slug,
  showIdentity = true,
  highlight = false,
  countView = true,
}: {
  id: string;
  slug: string;
  showIdentity?: boolean;
  highlight?: boolean;
  countView?: boolean;
}) {
  const opinion = useOpinions((s) => s.opinions[id]);
  const ref = useSeen(() => queueView('opinion', id), countView);
  if (!opinion) return null;

  return (
    <article
      ref={ref}
      id={`opinion-${id}`}
      // scroll-mt: a re-ranked card scrolled into view clears the sticky screen bar.
      className={`flex scroll-mt-[calc(var(--op-top)_+_var(--op-bar)_+_1rem)] gap-3 px-5 py-4 transition-colors ${highlight ? 'bg-primary/5' : 'hover:bg-muted/30'}`}
    >
      {showIdentity ? <BtAvatar seed={opinion.avatarSeed} /> : null}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-sm">
          {showIdentity ? <span className="truncate font-bold">{opinion.authorOpinionId}</span> : null}
          <span className="shrink-0 text-muted-foreground">
            {showIdentity ? '· ' : ''}
            {formatAgo(opinion.createdAt)}
          </span>
          <span className="ml-auto">
            <OpinionMenu id={id} />
          </span>
        </div>
        <OpinionBody text={opinion.text} />
        <OpinionActions id={id} slug={slug} />
      </div>
    </article>
  );
}

export function CreatorHandle({ handle }: { handle: string }) {
  const navigate = useNavigate();
  if (!handle) return null;
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        navigate(`/profile/${handle}`);
      }}
      className="truncate text-sm text-muted-foreground hover:text-primary hover:underline"
    >
      by @{handle}
    </button>
  );
}

export function TopicShare({ slug }: { slug: string }) {
  const { t } = useLanguage();
  const share = useOpinions((s) => s.share);
  return (
    <button
      type="button"
      aria-label={t('opinions.share_topic', 'Share topic')}
      onClick={(event) => {
        event.stopPropagation();
        share(topicPath(slug));
      }}
      className={ICON_BTN}
    >
      <Share className="size-[18px]" strokeWidth={1.75} />
    </button>
  );
}

export function TopicSave({ id }: { id: string }) {
  const saved = useOpinions((s) => !!s.topics[id]?.isSaved);
  const toggleSaveTopic = useOpinions((s) => s.toggleSaveTopic);
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={saved ? 'Unsave topic' : 'Save topic'}
      onClick={(event) => {
        event.stopPropagation();
        toggleSaveTopic(id);
      }}
      className={cn(ICON_BTN, saved && 'text-primary')}
    >
      <Bookmark className={`size-[18px] ${saved ? 'fill-current' : ''}`} strokeWidth={1.75} />
    </button>
  );
}

/**
 * One L.Topic as a bento card — shared by the Opinions home grid and the
 * profile "L.Topics" tab so both look identical. Without `onWrite` (the
 * profile), "Write opinion" opens the topic with the compose sheet up.
 */
export function TopicCard({ id, onWrite, from }: { id: string; onWrite?: () => void; from?: 'saved' }) {
  const topic = useOpinions((s) => s.topics[id]);
  const navigate = useNavigate();
  const ref = useSeen(() => queueView('topic', id), true, 0.35);
  if (!topic) return null;
  const open = () => navigate(topicPath(topic.slug), { state: { from } });
  const write = onWrite ?? (() => navigate(topicPath(topic.slug), { state: { compose: true, from } }));

  return (
    <section
      ref={ref}
      className="flex flex-col rounded-2xl border border-border bg-card p-5 transition-all hover:border-primary/30 hover:shadow-md"
    >
      <div className="flex items-start gap-3">
        <button type="button" onClick={open} tabIndex={-1} aria-hidden="true" className="shrink-0">
          <TopicMark name={topic.name} logo={topic.logo} />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg leading-tight font-bold">
            <button type="button" onClick={open} className="max-w-full truncate text-left hover:text-primary">
              {topic.name}
            </button>
          </h2>
          <div className="mt-1 flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
            <CreatorHandle handle={topic.creatorHandle} />
            {topic.creatorHandle ? <span aria-hidden="true">·</span> : null}
            <span className="shrink-0">{topicCreatedLabel(topic.createdAt)}</span>
          </div>
        </div>
      </div>
      {/* Pointer shortcut into the thread; keyboard users have the title and "View thread". */}
      <p onClick={open} className={`mt-3 line-clamp-3 cursor-pointer ${TEXT_BODY} break-words text-foreground/90`}>
        {topic.description}
      </p>
      <div className="mt-auto flex items-center gap-4 pt-4 text-sm text-muted-foreground">
        <span className="tabular-nums">
          <span className="font-semibold text-foreground">{formatCount(topic.opinionCount)}</span> opinions
        </span>
        <span className="inline-flex items-center gap-1 tabular-nums" aria-label={`${topic.views} views`}>
          <Eye className="size-4" strokeWidth={1.75} />
          {formatCount(topic.views)}
        </span>
      </div>
      <div className="mt-4 flex items-center gap-2 border-t border-border pt-4">
        <Button size="sm" className="rounded-full" onClick={write}>
          Write opinion
        </Button>
        <Button size="sm" variant="outline" className="rounded-full" onClick={open}>
          View thread
        </Button>
        <div className="ml-auto flex items-center">
          <TopicShare slug={topic.slug} />
          <TopicSave id={topic.id} />
        </div>
      </div>
    </section>
  );
}

function useDismiss(onClose: () => void) {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);
}

/**
 * "You'll appear as <opinionId>. Anonymous to others, always." — the viewer's
 * anonymous identity, from `GET /opinions/me`, with the "bt" mark the opinion
 * will carry. Loading and failure have their own lines (the post itself still
 * goes out under the right ID: the server stamps it).
 */
export function ComposeIdentity({ seed }: { seed: string }) {
  const { t } = useLanguage();
  const viewer = useOpinions((s) => s.viewer);
  const status = useOpinions((s) => s.viewerStatus);
  const ensureViewer = useOpinions((s) => s.ensureViewer);
  useEffect(() => {
    void ensureViewer();
  }, [ensureViewer]);

  return (
    <div className="flex items-center gap-3 border-b border-border bg-muted/40 px-6 py-3" data-testid="compose-identity">
      <BtAvatar seed={seed} />
      <div className="min-w-0 flex-1 text-sm leading-snug" aria-live="polite">
        {viewer ? (
          <p className="truncate">
            You'll appear as <span className="font-bold text-foreground">{viewer.opinionId}</span>.
          </p>
        ) : status === 'error' ? (
          <p>{t('opinions.appear_under_id', "You'll appear under your anonymous opinion ID.")}</p>
        ) : (
          <p className="flex items-center gap-1.5 text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            Loading your opinion ID…
          </p>
        )}
        <p className="text-muted-foreground">{t('opinions.anonymous_always', 'Anonymous to others, always.')}</p>
      </div>
      {!viewer && status === 'error' ? (
        <Button variant="ghost" size="sm" className="shrink-0 rounded-full text-primary" onClick={() => void ensureViewer()}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}

/** "Write your opinion" dialog. Mounted by the Opinions page; opened via `openCompose`. */
export function ComposeModal() {
  const topicId = useOpinions((s) => s.composeTopicId);
  const topic = useOpinions((s) => (s.composeTopicId ? s.topics[s.composeTopicId] : undefined));
  if (!topicId || !topic) return null;
  return <ComposeSheet topic={topic} />;
}

function ComposeSheet({ topic }: { topic: ApiLTopic }) {
  const { t } = useLanguage();
  const closeCompose = useOpinions((s) => s.closeCompose);
  const postOpinion = useOpinions((s) => s.postOpinion);
  const [text, setText] = useState('');
  const [truncated, setTruncated] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [avatarSeed] = useState(() => `draft-${Math.random().toString(36).slice(2, 10)}`);
  const titleId = useId();
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const viewport = useVisibleViewport();
  useDismiss(closeCompose);
  useEffect(() => {
    areaRef.current?.focus();
  }, []);

  const canPost = text.trim().length > 0 && text.length <= 5000 && !posting;

  const onChange = (value: string) => {
    if (value.length > 5000) {
      setText(value.slice(0, 5000));
      setTruncated(true);
      return;
    }
    setText(value);
    setTruncated(false);
  };

  const submit = async () => {
    setPosting(true);
    setError(null);
    let opinion: ApiOpinion;
    try {
      opinion = await postOpinion(topic.id, text, avatarSeed);
    } catch (e) {
      // Keep the dialog and the draft; the server rolls a failed post back, so retrying is safe.
      setError(apiErrorMessage(e));
      return;
    } finally {
      setPosting(false);
    }
    requestAnimationFrame(() => {
      document.getElementById(`opinion-${opinion.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  // Phones: a bottom sheet sitting right on top of the keyboard (the overlay
  // spans only the visible viewport, and the sheet may use all of it, its body
  // scrolling). Wider: the centred dialog. The header, the identity line and
  // the buttons never scroll away — only the topic and the text do.
  return (
    <div
      className={`fixed inset-x-0 top-0 ${Z_OVERLAY} flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-6`}
      style={viewport ? { top: viewport.top, height: viewport.height } : { bottom: 0 }}
      onMouseDown={closeCompose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="op-compose flex max-h-full w-full max-w-xl animate-in flex-col overflow-hidden rounded-t-2xl border border-border bg-card text-card-foreground shadow-2xl fade-in-0 zoom-in-95 duration-200 sm:max-h-[85dvh] sm:rounded-2xl"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border px-6 py-3 sm:py-4">
          <h2 id={titleId} className="text-xl font-bold">
            {t('opinions.write_your_opinion', 'Write your opinion')}
          </h2>
          <Button variant="ghost" size="icon" aria-label={t('common.close', 'Close')} onClick={closeCompose} className="-mr-2 rounded-full">
            <X />
          </Button>
        </div>
        <ComposeIdentity seed={avatarSeed} />
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          <div className="flex gap-3 rounded-xl bg-muted/50 p-3">
            <TopicMark name={topic.name} logo={topic.logo} />
            <div className="min-w-0">
              <p className="truncate font-bold">{topic.name}</p>
              <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{topic.description}</p>
            </div>
          </div>
          <textarea
            ref={areaRef}
            value={text}
            rows={6}
            aria-label={t('opinions.your_opinion', 'Your opinion')}
            placeholder={t('opinions.write_placeholder', 'What do you think? Speak freely.')}
            onChange={(event) => onChange(event.target.value)}
            className={`mt-4 w-full resize-none bg-transparent ${TEXT_BODY} outline-none placeholder:text-muted-foreground`}
          />
          <div className="flex justify-between gap-3 text-xs">
            <span className="text-destructive">{truncated ? 'Max 5000 characters.' : ''}</span>
            <span className="tabular-nums text-muted-foreground">{text.length}/5000</span>
          </div>
          {error ? (
            <p role="alert" className="mt-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              Couldn't post your opinion. {error}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-6 py-3">
          <Button variant="ghost" className="rounded-full" onClick={closeCompose}>
            Cancel
          </Button>
          <Button className="rounded-full px-5" disabled={!canPost} onClick={() => void submit()}>
            {posting ? <Loader2 className="animate-spin" /> : null}
            {posting ? 'Posting…' : error ? 'Try again' : 'Post opinion'}
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * Binds the Opinions store to the signed-in account before anything inside
 * loads (`bindAccount`). After the "add account" flow — a sign-in with no page
 * reload — the store still held the first account's opinion ID, so the compose
 * sheet said "You'll appear as" someone else. For the one frame it takes to
 * reset, nothing renders.
 */
export function OpinionsAccountGate({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const ownerId = useOpinions((s) => s.ownerId);
  const bindAccount = useOpinions((s) => s.bindAccount);
  useEffect(() => {
    bindAccount(userId);
  }, [userId, bindAccount]);
  if (ownerId !== null && ownerId !== userId) return null;
  return <>{children}</>;
}

/** The profile "L.Topics" tab: topics this user started. Their (anonymous) opinions never show here. */
export function UserLTopics({ userId }: { userId: string }) {
  return (
    <OpinionsAccountGate>
      <UserLTopicsList userId={userId} />
    </OpinionsAccountGate>
  );
}

function UserLTopicsList({ userId }: { userId: string }) {
  const { t } = useLanguage();
  const putTopics = useOpinions((s) => s.putTopics);
  const [ids, setIds] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIds(null);
    setError(null);
    fetchLTopics({ userId }).then(
      (r) => {
        if (cancelled) return;
        putTopics(r.topics);
        setIds(r.topics.map((t) => t.id));
      },
      (e) => {
        if (!cancelled) setError(apiErrorMessage(e));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [userId, putTopics]);

  if (error) return <p className="py-12 text-center text-sm text-destructive">{error}</p>;
  if (!ids) return <p className="py-12 text-center text-sm text-muted-foreground">Loading…</p>;
  return (
    <div className="op-root">
      {ids.length === 0 ? (
        <div className="rounded-xl border bg-muted/20 py-12 text-center text-muted-foreground">{t('opinions.no_topics', 'No L.Topics yet.')}</div>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          {ids.map((id) => (
            <TopicCard key={id} id={id} />
          ))}
        </div>
      )}
      <OpinionsToast />
    </div>
  );
}

/**
 * The Saved page's Opinions tab: saved L.Topics, then saved opinions. Each is
 * saved on its own, and unsaving one anywhere drops it from here at once.
 */
export function SavedOpinions({ topicIds, opinionIds }: { topicIds: string[]; opinionIds: string[] }) {
  const topics = useOpinions((s) => s.topics);
  const opinions = useOpinions((s) => s.opinions);
  const navigate = useNavigate();
  const savedTopics = topicIds.filter((id) => topics[id]?.isSaved);
  const savedOpinions = opinionIds.filter((id) => opinions[id]?.isSaved && opinions[id].topic);
  const heading = (label: string, count: number) => (
    <h2 className="mb-3 text-sm font-semibold text-muted-foreground">
      {label} <span className="tabular-nums">({count})</span>
    </h2>
  );

  return (
    <div className="op-root space-y-8">
      {savedTopics.length > 0 ? (
        <section>
          {heading('L.Topics', savedTopics.length)}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {savedTopics.map((id) => (
              <TopicCard key={id} id={id} from="saved" />
            ))}
          </div>
        </section>
      ) : null}
      {savedOpinions.length > 0 ? (
        <section>
          {heading('Opinions', savedOpinions.length)}
          <div className="space-y-4">
            {savedOpinions.map((id) => {
              const opinion = opinions[id];
              const topic = opinion.topic!;
              return (
                <article key={id} className="overflow-hidden rounded-2xl border border-border bg-card">
                  <button
                    type="button"
                    onClick={() => navigate(opinionPath(topic.slug, id), { state: { from: 'saved' } })}
                    className="flex w-full items-center gap-3 border-b border-border px-5 py-3 text-left transition-colors hover:bg-muted/30"
                  >
                    <TopicMark name={topic.name} logo={topics[topic.id]?.logo} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold">{topic.name}</p>
                      <p className="truncate text-sm text-muted-foreground">{topic.description}</p>
                    </div>
                    <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                      <span className="font-semibold text-foreground">{formatCount(scoreOf(opinion))}</span> score
                    </span>
                  </button>
                  <OpinionCard id={id} slug={topic.slug} countView={false} />
                </article>
              );
            })}
          </div>
        </section>
      ) : null}
      <OpinionsToast />
    </div>
  );
}

export function OpinionsToast() {
  const toast = useOpinions((s) => s.toast);
  const clearToast = useOpinions((s) => s.clearToast);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(clearToast, 2200);
    return () => window.clearTimeout(timer);
  }, [toast, clearToast]);
  if (!toast) return null;
  return (
    <div
      role="status"
      className={`fixed bottom-8 left-1/2 ${Z_OVERLAY} -translate-x-1/2 animate-in rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background shadow-lg fade-in-0 slide-in-from-bottom-2`}
    >
      {toast}
    </div>
  );
}

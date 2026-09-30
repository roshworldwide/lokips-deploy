import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bookmark, Eye, MoreHorizontal, Share, X } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { apiErrorMessage } from '@/lib/apiClient';
import { fetchLTopics, type ApiLTopic } from '@/lib/api/opinions';
import {
  avatarBackground,
  formatAgo,
  formatCount,
  opinionPath,
  queueView,
  topicCreatedLabel,
  topicLetter,
  topicPath,
  useOpinions,
} from './store';

/**
 * Opinions building blocks, ported 1:1 from the Opinions prototype
 * (kmIRRr5mpiSC07ZH-grok-workspace/src/components/opinions/OpinionsApp.tsx).
 * Colours come from the `op-*` tokens in index.css.
 */

export const TEXT_BODY = 'text-[15px] leading-[1.45]';

export function VoteArrow({ dir, active }: { dir: 'up' | 'down'; active: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0" aria-hidden="true">
      <path
        d={dir === 'up' ? 'M12 3.2 19.2 13.2H15.4V20.8H8.6V13.2H4.8L12 3.2Z' : 'M12 20.8 4.8 10.8H8.6V3.2H15.4V10.8H19.2L12 20.8Z'}
        fill={active ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TopicMark({ name, logo, size = 'size-10' }: { name: string; logo?: string | null; size?: string }) {
  if (logo) return <img src={logo} alt="" className={`${size} shrink-0 rounded-[12px] object-cover`} />;
  return (
    <span
      className={`op-topic-mark inline-flex ${size} shrink-0 items-center justify-center rounded-[12px] text-base font-bold text-white`}
    >
      {topicLetter(name)}
    </span>
  );
}

export function BtAvatar({ seed }: { seed: string }) {
  return (
    <span
      className="op-bt-mark inline-flex size-10 shrink-0 items-center justify-center rounded-[12px] text-base font-bold text-white"
      style={{ background: avatarBackground(seed) }}
      aria-hidden="true"
    >
      bt
    </span>
  );
}

export function Pill({
  children,
  onClick,
  tone,
  type = 'button',
  disabled,
  full,
}: {
  children: ReactNode;
  onClick?: () => void;
  tone: 'fill' | 'outline' | 'ghost';
  type?: 'button' | 'submit';
  disabled?: boolean;
  full?: boolean;
}) {
  const toneClass =
    tone === 'fill'
      ? 'bg-op-blue text-white hover:bg-op-blue-deep disabled:opacity-40'
      : tone === 'outline'
        ? 'border border-op-blue bg-op-sheet text-op-blue hover:bg-op-blue-wash'
        : 'border border-op-line bg-op-sheet text-op-ink hover:bg-black/5 dark:hover:bg-white/5';
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex h-10 items-center justify-center rounded-full px-4 text-sm font-bold ${toneClass} ${full ? 'w-full' : ''}`}
    >
      {children}
    </button>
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
      <p ref={ref} className={`${TEXT_BODY} whitespace-pre-wrap break-words text-op-ink ${open ? '' : 'line-clamp-4'}`}>
        {text}
      </p>
      {overflows ? (
        <button type="button" className="mt-1 text-sm font-medium text-op-blue" onClick={() => setOpen((v) => !v)}>
          {open ? 'Show less' : 'Show more'}
        </button>
      ) : null}
    </div>
  );
}

function OpinionActions({ id, slug }: { id: string; slug: string }) {
  const opinion = useOpinions((s) => s.opinions[id]);
  const vote = useOpinions((s) => s.vote);
  const toggleSave = useOpinions((s) => s.toggleSaveOpinion);
  const share = useOpinions((s) => s.share);
  if (!opinion) return null;

  const voteBtn = (dir: 'up' | 'down', count: number, label: string) => {
    const active = opinion.myVote === dir;
    const color = dir === 'up' ? 'text-op-blue' : 'text-op-danger';
    return (
      <button
        type="button"
        aria-pressed={active}
        aria-label={`${label}, ${count}`}
        onClick={() => vote(id, dir)}
        className={`inline-flex h-11 items-center gap-1 rounded-full px-1 text-sm tabular-nums ${active ? color : 'text-op-muted hover:text-op-ink'}`}
      >
        <VoteArrow dir={dir} active={active} />
        {formatCount(count)}
      </button>
    );
  };

  return (
    <div className="mt-1 flex items-center justify-between text-op-muted">
      {voteBtn('up', opinion.upvotes, 'Upvote')}
      {voteBtn('down', opinion.downvotes, 'Downvote')}
      <span className="inline-flex h-11 items-center gap-1 text-sm tabular-nums" aria-label={`${opinion.views} views`}>
        <Eye className="size-5" strokeWidth={1.75} />
        {formatCount(opinion.views)}
      </span>
      <button
        type="button"
        aria-label="Share opinion"
        onClick={() => share(opinionPath(slug, id))}
        className="inline-flex size-11 items-center justify-center rounded-full hover:text-op-ink"
      >
        <Share className="size-5" strokeWidth={1.75} />
      </button>
      <button
        type="button"
        aria-pressed={opinion.isSaved}
        aria-label={opinion.isSaved ? 'Unsave opinion' : 'Save opinion'}
        onClick={() => toggleSave(id)}
        className={`inline-flex size-11 items-center justify-center rounded-full ${opinion.isSaved ? 'text-op-blue' : 'hover:text-op-ink'}`}
      >
        <Bookmark className={`size-5 ${opinion.isSaved ? 'fill-op-blue' : ''}`} strokeWidth={1.75} />
      </button>
    </div>
  );
}

/**
 * Delete (own) / Report (others). Not in the prototype — kept because
 * anonymous content needs a report path (Play Store UGC policy).
 */
function OpinionMenu({ id }: { id: string }) {
  const isMine = useOpinions((s) => s.opinions[id]?.isMine);
  const removeOpinion = useOpinions((s) => s.removeOpinion);
  const report = useOpinions((s) => s.report);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Opinion options"
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-op-muted hover:text-op-ink"
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {isMine ? (
          <DropdownMenuItem className="text-destructive" onClick={() => removeOpinion(id)}>
            Delete opinion
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onClick={() => report(id)}>Report opinion</DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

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
      className={`scroll-mt-40 py-3 ${highlight ? 'rounded-[16px] bg-op-blue-wash px-2' : ''}`}
    >
      <div className="flex items-start gap-3">
        {showIdentity ? (
          <>
            <BtAvatar seed={opinion.avatarSeed} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-op-ink">{opinion.authorOpinionId}</p>
              <p className="text-sm text-op-muted">{formatAgo(opinion.createdAt)}</p>
            </div>
          </>
        ) : (
          <p className="flex-1 text-sm text-op-muted">{formatAgo(opinion.createdAt)}</p>
        )}
        <OpinionMenu id={id} />
      </div>
      <OpinionBody text={opinion.text} />
      <OpinionActions id={id} slug={slug} />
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
      className="shrink-0 text-sm font-bold text-op-blue hover:underline"
    >
      by (@{handle})
    </button>
  );
}

export function TopicShare({ slug }: { slug: string }) {
  const share = useOpinions((s) => s.share);
  return (
    <button
      type="button"
      aria-label="Share topic"
      onClick={(event) => {
        event.stopPropagation();
        share(topicPath(slug));
      }}
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-op-ink"
    >
      <Share className="size-4" strokeWidth={1.75} />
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
      className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full ${saved ? 'text-op-blue' : 'text-op-ink'}`}
    >
      <Bookmark className={`size-4 ${saved ? 'fill-op-blue' : ''}`} strokeWidth={1.75} />
    </button>
  );
}

/**
 * One L.Topic — shared by the Opinions home grid and the profile "L.Topics"
 * tab so both look identical. Without `onWrite` (the profile), "Write opinion"
 * opens the topic with the compose sheet up.
 */
export function TopicCard({ id, onWrite }: { id: string; onWrite?: () => void }) {
  const topic = useOpinions((s) => s.topics[id]);
  const navigate = useNavigate();
  const ref = useSeen(() => queueView('topic', id), true, 0.35);
  if (!topic) return null;
  const open = () => navigate(topicPath(topic.slug));
  const write = onWrite ?? (() => navigate(topicPath(topic.slug), { state: { compose: true } }));

  return (
    <section
      ref={ref}
      className="relative border-b border-op-line px-4 py-4 lg:rounded-[16px] lg:border lg:px-5 lg:py-5"
    >
      <button type="button" onClick={open} className="w-full text-left">
        <div className="flex gap-3 pr-24">
          <TopicMark name={topic.name} logo={topic.logo} />
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-op-blue">{topic.name}</h2>
            <p className="text-sm text-op-muted">
              {formatCount(topic.opinionCount)} opinions · {topicCreatedLabel(topic.createdAt)}
            </p>
          </div>
        </div>
        <p className={`mt-3 ${TEXT_BODY} break-words font-semibold text-op-ink`}>{topic.description}</p>
      </button>
      <div className="absolute top-4 right-4 lg:right-5">
        <CreatorHandle handle={topic.creatorHandle} />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex w-3/5 gap-1.5">
          <button
            type="button"
            onClick={write}
            className="inline-flex h-8 min-w-0 flex-1 items-center justify-center rounded-full bg-op-ink px-2 text-xs font-bold text-op-on-ink hover:opacity-80"
          >
            Write opinion
          </button>
          <button
            type="button"
            onClick={open}
            className="inline-flex h-8 min-w-0 flex-1 items-center justify-center rounded-full bg-op-ink px-2 text-xs font-bold text-op-on-ink hover:opacity-80"
          >
            View opinion thread
          </button>
        </div>
        <TopicShare slug={topic.slug} />
        <TopicSave id={topic.id} />
        <span
          className="ml-auto inline-flex items-center gap-1 text-sm tabular-nums text-op-muted"
          aria-label={`${topic.views} views`}
        >
          <Eye className="size-4" strokeWidth={1.75} />
          {formatCount(topic.views)}
        </span>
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

/** "Write your opinion" sheet. Mounted by the Opinions page; opened via `openCompose`. */
export function ComposeModal() {
  const topicId = useOpinions((s) => s.composeTopicId);
  const topic = useOpinions((s) => (s.composeTopicId ? s.topics[s.composeTopicId] : undefined));
  if (!topicId || !topic) return null;
  return <ComposeSheet topic={topic} />;
}

function ComposeSheet({ topic }: { topic: ApiLTopic }) {
  const closeCompose = useOpinions((s) => s.closeCompose);
  const postOpinion = useOpinions((s) => s.postOpinion);
  const viewer = useOpinions((s) => s.viewer);
  const [text, setText] = useState('');
  const [truncated, setTruncated] = useState(false);
  const [posting, setPosting] = useState(false);
  const [avatarSeed] = useState(() => `draft-${Math.random().toString(36).slice(2, 10)}`);
  const titleId = useId();
  const areaRef = useRef<HTMLTextAreaElement>(null);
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
    const opinion = await postOpinion(topic.id, text, avatarSeed);
    setPosting(false);
    if (!opinion) return;
    requestAnimationFrame(() => {
      document.getElementById(`opinion-${opinion.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  return (
    <div className="fixed inset-0 z-[70] flex justify-center bg-black/40" onMouseDown={closeCompose}>
      <div className="flex h-full w-full max-w-[600px] items-start px-2 pt-2 sm:items-center sm:py-6">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="op-sheet-in flex max-h-[calc(100dvh-1rem)] w-full flex-col overflow-hidden rounded-[16px] bg-op-sheet text-op-ink shadow-xl sm:max-h-[90dvh]"
          onMouseDown={(event) => event.stopPropagation()}
        >
          <div className="flex items-center gap-2 border-b border-op-line px-2 py-2">
            <button
              type="button"
              aria-label="Close"
              onClick={closeCompose}
              className="inline-flex size-11 items-center justify-center rounded-full"
            >
              <X className="size-5" />
            </button>
            <h2 id={titleId} className="text-xl font-bold">
              Write your opinion
            </h2>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <div className="flex gap-3">
              <div className="flex flex-col items-center">
                <TopicMark name={topic.name} logo={topic.logo} />
                <span className="mt-1 w-0.5 flex-1 bg-op-line" />
              </div>
              <div className="min-w-0 flex-1 pb-3">
                <p className="text-lg font-bold leading-tight text-op-blue">{topic.name}</p>
                <p className="text-sm text-op-muted">{topicCreatedLabel(topic.createdAt)}</p>
                <p className={`mt-2 ${TEXT_BODY} break-words font-semibold text-op-ink`}>{topic.description}</p>
                <p className="mt-3 text-sm text-op-blue">Writing in {topic.name}</p>
              </div>
            </div>
            <div className="mt-1 flex gap-3">
              <BtAvatar seed={avatarSeed} />
              <div className="relative min-w-0 flex-1">
                <textarea
                  ref={areaRef}
                  value={text}
                  rows={8}
                  placeholder="What do you think? Speak freely."
                  onChange={(event) => onChange(event.target.value)}
                  className={`min-h-44 w-full resize-none bg-transparent pb-6 ${TEXT_BODY} text-op-ink outline-none placeholder:text-op-muted`}
                />
                <span className="absolute right-0 bottom-0 text-xs tabular-nums text-op-muted">{text.length}/5000</span>
              </div>
            </div>
            <p className="mt-3 text-sm text-op-muted">
              {viewer
                ? `You'll appear as ${viewer.opinionId}. Anonymous to others, always.`
                : "You'll appear under your opinion ID. Anonymous to others, always."}
            </p>
            {truncated ? <p className="mt-1 text-sm text-op-danger">Max 5000 characters.</p> : null}
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-op-line px-4 py-3">
            <div className="flex gap-2">
              <Pill tone="ghost" onClick={closeCompose}>
                Cancel
              </Pill>
              <Pill tone="fill" disabled={!canPost} onClick={() => void submit()}>
                Post opinion
              </Pill>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The profile "L.Topics" tab: topics this user started. Their (anonymous) opinions never show here. */
export function UserLTopics({ userId }: { userId: string }) {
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

  if (error) return <p className="py-12 text-center text-sm text-op-danger">{error}</p>;
  if (!ids) return <p className="py-12 text-center text-sm text-op-muted">Loading…</p>;
  return (
    <div className="max-w-2xl bg-op-sheet text-op-ink">
      {ids.length === 0 ? (
        <p className={`py-12 text-center ${TEXT_BODY} text-op-muted`}>No L.Topics yet.</p>
      ) : (
        <div className="lg:space-y-4">
          {ids.map((id) => (
            <TopicCard key={id} id={id} />
          ))}
        </div>
      )}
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
      className="fixed bottom-24 left-1/2 z-[70] -translate-x-1/2 rounded-full bg-op-blue px-4 py-2 text-sm font-bold text-white shadow-lg"
    >
      {toast}
    </div>
  );
}

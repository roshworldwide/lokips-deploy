import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Bookmark, Eye, Flag, Loader2, MoreHorizontal, Share, Trash2, type LucideIcon } from 'lucide-react';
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
 * since 2026-10-04 the LOOK is the iOS reference design
 * (ios/LokipsiOS/Features/Opinions/OpinionsViews.swift): its palette, type
 * scale and layouts, and light-only like iOS, whatever the app's theme.
 * Everything here renders inside `.op-root` (see index.css).
 */

/** iOS `LokipsColor`, as literal hex rather than theme tokens: Opinions ignores dark mode. */
export const C = {
  ink: 'text-[#0F1419]',
  muted: 'text-[#536471]',
  blue: 'text-[#1D9BF0]',
  danger: 'text-[#F4212E]',
  line: 'border-[#EFF3F4]',
  wash: 'bg-[#E8F5FD]',
} as const;

/** SwiftUI text styles at the default Dynamic Type size (px / line height). */
export const T = {
  title2: 'text-[22px] leading-7',
  title3: 'text-[20px] leading-[25px]',
  headline: 'text-[17px] leading-[22px] font-semibold',
  body: 'text-[17px] leading-[22px]',
  sub: 'text-[15px] leading-5',
  caption: 'text-[12px] leading-4',
  caption2: 'text-[11px] leading-[13px]',
} as const;

/** A bare icon, as iOS draws them; the hover tint is the web's only addition. */
const ICON_BTN =
  'inline-flex size-8 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[#1D9BF0]/10';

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

/** iOS `TopicMark`: the logo, or the topic's letter on a blue gradient; 40px, 12px corners. */
export function TopicMark({ name, logo, big = false }: { name: string; logo?: string | null; big?: boolean }) {
  if (logo) {
    // `size-*!` and an inline object-fit because index.css sets `img { height: auto }`
    // (the size utility alone loses) and stretches any class containing "cover" on phones.
    return (
      <img src={logo} alt="" className={`${big ? 'size-16!' : 'size-10!'} shrink-0 rounded-[12px]`} style={{ objectFit: 'cover' }} />
    );
  }
  return (
    <span
      className={`inline-flex ${big ? 'size-16 text-[26px]' : 'size-10 text-[17px]'} shrink-0 items-center justify-center rounded-[12px] font-bold text-white`}
      style={{ background: 'linear-gradient(135deg, #1D9BF0, #8ECDF8)' }}
      aria-hidden="true"
    >
      {topicLetter(name)}
    </span>
  );
}

/** iOS `BtMark`: "bt" on a solid colour picked from the seed; 36px, 8px corners. */
export function BtAvatar({ seed }: { seed: string }) {
  return (
    <span
      className="op-bt-mark inline-flex size-9 shrink-0 items-center justify-center rounded-[8px] text-[12px] font-bold text-white"
      style={{ background: avatarBackground(seed) }}
      aria-hidden="true"
    >
      bt
    </span>
  );
}

/** iOS `BlackPill`: a 32px ink capsule, up to 140px wide. */
function BlackPill({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-8 min-w-0 max-w-[140px] flex-1 truncate rounded-full bg-[#0F1419] px-3 ${T.caption} font-bold text-white transition-opacity hover:opacity-85`}
    >
      {children}
    </button>
  );
}

/** The outlined capsule iOS uses for "View all opinions" / "View in thread". */
export function OutlinePill({
  onClick,
  children,
  className = C.blue,
}: {
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-[#EFF3F4] px-3.5 py-2 text-[15px] leading-5 font-bold transition-colors hover:bg-[#F7F9F9]',
        className,
      )}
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

type MenuItem = { label: string; icon: LucideIcon; danger?: boolean; onSelect: () => void };

/**
 * The ⋯ menu, drawn like the feed post card's (`MeatballMenu.tsx`): a white
 * 280px panel with 12px corners, icon + label rows, the destructive one red.
 * It portals out of `.op-root`, so it carries the class itself to stay light.
 */
function OptionsMenu({ label, items }: { label: string; items: MenuItem[] }) {
  // After a pick, focus stays where the action put it (the confirm dialog):
  // Radix hands it back to the trigger only once its close animation ends,
  // which would pull it off the dialog. Escape / click-away still return it.
  const picked = useRef(false);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={label} className={cn(ICON_BTN, C.muted, 'hover:text-[#1D9BF0]')}>
        <MoreHorizontal className="size-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="op-root w-[280px] rounded-[12px] border-[#EFF3F4] bg-white p-0 shadow-[0_4px_20px_rgba(0,0,0,0.15)]"
        onCloseAutoFocus={(event) => {
          if (picked.current) event.preventDefault();
          picked.current = false;
        }}
      >
        {items.map((item) => (
          <DropdownMenuItem
            key={item.label}
            onSelect={() => {
              picked.current = true;
              item.onSelect();
            }}
            className={cn(
              'cursor-pointer gap-3 rounded-none px-4 py-3 text-[14px] focus:bg-[#F7F9F9]',
              item.danger ? 'text-[#F4212E] focus:text-[#F4212E]' : 'text-[#0F1419] focus:text-[#0F1419]',
            )}
          >
            <item.icon className="size-4 shrink-0" />
            {item.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * "Are you sure?" before a delete. (The feed's ⋯ deletes a post without
 * asking; a topic takes every opinion in it along, so Opinions asks.)
 * Portalled to <body>, inside its own `.op-root`, so no transformed or blurred
 * ancestor can trap the `fixed` overlay.
 */
function ConfirmDelete({
  title,
  body,
  onConfirm,
  onClose,
}: {
  title: string;
  body: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const bodyId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  useDismiss(onClose);
  useEffect(() => {
    // A tick later, once the menu item that opened this has let go of focus.
    // Cancel, not Delete: Enter on a stray keypress must not destroy anything.
    const timer = window.setTimeout(() => cancelRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  return createPortal(
    <div className="op-root">
      <div className={`fixed inset-0 ${Z_OVERLAY} flex items-center justify-center bg-black/40 p-4`} onMouseDown={onClose}>
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={bodyId}
          className="w-full max-w-[340px] rounded-[16px] bg-white p-6 shadow-xl"
          onMouseDown={(event) => event.stopPropagation()}
        >
          <h2 id={titleId} className={`${T.title3} font-bold tracking-normal ${C.ink}`}>
            {title}
          </h2>
          <p id={bodyId} className={`mt-2 ${T.sub} ${C.muted}`}>
            {body}
          </p>
          <div className="mt-6 flex flex-col gap-3">
            <button
              type="button"
              onClick={() => {
                onClose();
                onConfirm();
              }}
              className={`h-11 rounded-full bg-[#F4212E] ${T.sub} font-bold text-white transition-opacity hover:opacity-90`}
            >
              Delete
            </button>
            <button
              ref={cancelRef}
              type="button"
              onClick={onClose}
              className={`h-11 rounded-full border ${C.line} ${T.sub} font-bold ${C.ink} transition-colors hover:bg-[#F7F9F9]`}
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * The ⋯ at an opinion's top right: Delete for its author, Report for everyone
 * else (anonymous content needs a report path — Play Store UGC policy).
 */
function OpinionMenu({ id }: { id: string }) {
  const isMine = useOpinions((s) => s.opinions[id]?.isMine);
  const removeOpinion = useOpinions((s) => s.removeOpinion);
  const report = useOpinions((s) => s.report);
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <OptionsMenu
        label="Opinion options"
        items={
          isMine
            ? [{ label: 'Delete opinion', icon: Trash2, danger: true, onSelect: () => setConfirming(true) }]
            : [{ label: 'Report opinion', icon: Flag, onSelect: () => report(id) }]
        }
      />
      {confirming ? (
        <ConfirmDelete
          title="Delete opinion?"
          body="It will be removed from this topic for everyone. This can't be undone."
          onConfirm={() => void removeOpinion(id)}
          onClose={() => setConfirming(false)}
        />
      ) : null}
    </>
  );
}

/** The ⋯ with "Delete topic", for the topic's creator only; nothing for anyone else. */
export function TopicMenu({ topic, onDeleted }: { topic: ApiLTopic; onDeleted?: () => void }) {
  const removeTopic = useOpinions((s) => s.removeTopic);
  const [confirming, setConfirming] = useState(false);
  if (!topic.isMine) return null;
  const n = topic.opinionCount;
  const what =
    n === 0 ? topic.name : `${topic.name} and ${n === 1 ? 'its 1 opinion' : `all ${formatCount(n)} opinions in it`}`;
  return (
    <>
      <OptionsMenu
        label="Topic options"
        items={[{ label: 'Delete topic', icon: Trash2, danger: true, onSelect: () => setConfirming(true) }]}
      />
      {confirming ? (
        <ConfirmDelete
          title="Delete this topic?"
          body={`${what} will be removed for everyone. This can't be undone.`}
          onConfirm={() =>
            void removeTopic(topic.id).then((ok) => {
              if (ok) onDeleted?.();
            })
          }
          onClose={() => setConfirming(false)}
        />
      ) : null}
    </>
  );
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
    <div>
      <p ref={ref} className={`${T.body} ${C.ink} whitespace-pre-wrap break-words ${open ? '' : 'line-clamp-6'}`}>
        {text}
      </p>
      {overflows ? (
        <button type="button" className={`mt-1 ${T.sub} font-semibold ${C.blue} hover:underline`} onClick={() => setOpen((v) => !v)}>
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
    // `-mx-1.5` cancels the padding, so the hit area grows without moving the
    // marks: the gaps below are measured between what you see.
    return (
      <button
        type="button"
        aria-pressed={active}
        aria-label={`${label}, ${count}`}
        onClick={() => vote(id, dir)}
        data-vote={dir}
        className={cn(
          '-mx-1.5 inline-flex h-8 items-center gap-1 rounded-full px-1.5 tabular-nums transition-colors',
          C.muted,
          dir === 'up' ? 'hover:text-[#1D9BF0]' : 'hover:text-[#F4212E]',
          active && (dir === 'up' ? C.blue : C.danger),
        )}
      >
        <VoteTriangle dir={dir} />
        {formatCount(count)}
      </button>
    );
  };

  // iOS (client 2026-10-03): up and down 12px apart, then 24px before the
  // views, so the counts don't read as one row of numbers.
  // `ms-6`, not `ml-6`: a legacy ≤768px rule restyles the exact `.ml-6` class.
  return (
    <div className={`mt-2 flex items-center ${T.sub}`} data-testid="opinion-actions">
      <div className="flex items-center gap-3">
        {voteBtn('up', opinion.upvotes, 'Upvote')}
        {voteBtn('down', opinion.downvotes, 'Downvote')}
      </div>
      <span
        className={`ms-6 inline-flex h-8 items-center gap-1 tabular-nums ${C.muted}`}
        aria-label={`${opinion.views} views`}
        data-testid="opinion-views"
      >
        <Eye className="size-[18px]" strokeWidth={1.75} />
        {formatCount(opinion.views)}
      </span>
      <div className="-mr-1.5 ml-auto flex items-center">
        {/* Blue like iOS, whose ShareLink here takes the tint colour. */}
        <button type="button" aria-label="Share opinion" onClick={() => share(opinionPath(slug, id))} className={cn(ICON_BTN, C.blue)}>
          <Share className="size-[18px]" strokeWidth={1.75} />
        </button>
        <button
          type="button"
          aria-pressed={opinion.isSaved}
          aria-label={opinion.isSaved ? 'Unsave opinion' : 'Save opinion'}
          onClick={() => toggleSave(id)}
          className={cn(ICON_BTN, opinion.isSaved ? C.blue : C.muted)}
        >
          <Bookmark className={`size-[18px] ${opinion.isSaved ? 'fill-current' : ''}`} strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}

/**
 * iOS `OpinionCard`: the "bt" mark with the opinion ID and age (or just the
 * age), the text, then votes · views · share · save. Never anything that
 * names an account — the author is only ever their opinion ID.
 */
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

  // iOS pads a highlighted card by 8 and washes it blue; here the padding is
  // always there (pulled back by the negative margin), so nothing shifts when
  // a card flashes. scroll-mt: a card scrolled into view clears the sticky bar.
  return (
    <article
      ref={ref}
      id={`opinion-${id}`}
      className={cn(
        '-mx-2 scroll-mt-[calc(var(--op-top)_+_var(--op-bar)_+_1rem)] rounded-[16px] p-2 transition-colors',
        highlight && C.wash,
      )}
    >
      <div className="flex items-start gap-2.5">
        {showIdentity ? (
          <>
            <BtAvatar seed={opinion.avatarSeed} />
            <div className="min-w-0 flex-1">
              <p className={`truncate ${T.sub} font-bold ${C.ink}`}>{opinion.authorOpinionId}</p>
              <p className={`${T.sub} ${C.muted}`}>{formatAgo(opinion.createdAt)}</p>
            </div>
          </>
        ) : (
          <p className={`min-w-0 flex-1 ${T.sub} ${C.muted}`}>{formatAgo(opinion.createdAt)}</p>
        )}
        <div className="-mt-1.5 -mr-1.5">
          <OpinionMenu id={id} />
        </div>
      </div>
      <div className="mt-2">
        <OpinionBody text={opinion.text} />
      </div>
      <OpinionActions id={id} slug={slug} />
    </article>
  );
}

/** The topic's creator — topics are attributed on purpose. Opens their profile. */
export function CreatorHandle({ handle, small = false }: { handle: string; small?: boolean }) {
  const navigate = useNavigate();
  if (!handle) return null;
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        navigate(`/profile/${handle}`);
      }}
      className={`max-w-full truncate font-bold ${C.blue} hover:underline ${small ? T.caption : T.sub}`}
    >
      by @{handle}
    </button>
  );
}

export function TopicShare({ slug, className }: { slug: string; className?: string }) {
  const share = useOpinions((s) => s.share);
  return (
    <button
      type="button"
      aria-label="Share topic"
      onClick={(event) => {
        event.stopPropagation();
        share(topicPath(slug));
      }}
      className={cn(ICON_BTN, C.ink, className)}
    >
      <Share className="size-[18px]" strokeWidth={1.75} />
    </button>
  );
}

export function TopicSave({ id, className }: { id: string; className?: string }) {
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
      className={cn(ICON_BTN, saved ? C.blue : C.ink, className)}
    >
      <Bookmark className={`size-[18px] ${saved ? 'fill-current' : ''}`} strokeWidth={1.75} />
    </button>
  );
}

/**
 * iOS `TopicCard`, one row of a list with a hairline under it — shared by the
 * Opinions home, the profile "L.Topics" tab and Saved. Without `onWrite` (the
 * profile, Saved), "Write opinion" opens the topic with the compose sheet up.
 * No click handler sits on the card itself: the ⋯ menu and its confirm dialog
 * portal out, and React would bubble their clicks into it.
 */
export function TopicCard({ id, onWrite, from }: { id: string; onWrite?: () => void; from?: 'saved' }) {
  const topic = useOpinions((s) => s.topics[id]);
  const navigate = useNavigate();
  const ref = useSeen(() => queueView('topic', id), true, 0.35);
  if (!topic) return null;
  const open = () => navigate(topicPath(topic.slug), { state: { from } });
  const write = onWrite ?? (() => navigate(topicPath(topic.slug), { state: { compose: true, from } }));

  return (
    <section ref={ref} className={`border-b ${C.line} bg-white p-4`}>
      <div className="flex items-start gap-3">
        <button type="button" onClick={open} tabIndex={-1} aria-hidden="true" className="shrink-0">
          <TopicMark name={topic.name} logo={topic.logo} />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className={`truncate ${T.headline} tracking-normal ${C.blue}`}>
            <button type="button" onClick={open} className="max-w-full truncate text-left hover:underline">
              {topic.name}
            </button>
          </h2>
          <p onClick={open} className={`mt-0.5 cursor-pointer ${T.sub} tabular-nums ${C.muted}`}>
            {formatCount(topic.opinionCount)} opinions · {topicCreatedLabel(topic.createdAt)}
          </p>
        </div>
        <div className="-mt-1 -mr-1.5 flex max-w-[45%] min-w-0 items-center gap-1 pl-2">
          <CreatorHandle handle={topic.creatorHandle} />
          <TopicMenu topic={topic} />
        </div>
      </div>
      {/* Pointer shortcut into the thread; keyboard users have the title and "View thread". */}
      <p onClick={open} className={`mt-2.5 cursor-pointer ${T.body} font-semibold break-words ${C.ink}`}>
        {topic.description}
      </p>
      <div className="mt-3 flex items-center gap-2">
        <BlackPill onClick={write}>Write opinion</BlackPill>
        <BlackPill onClick={open}>View thread</BlackPill>
        <div className="-mr-1.5 ml-auto flex shrink-0 items-center">
          <TopicShare slug={topic.slug} />
          <TopicSave id={topic.id} />
          <span
            className={`ml-1 inline-flex items-center gap-1 ${T.sub} tabular-nums ${C.muted}`}
            aria-label={`${topic.views} views`}
          >
            <Eye className="size-[18px]" strokeWidth={1.75} />
            {formatCount(topic.views)}
          </span>
        </div>
      </div>
    </section>
  );
}

/**
 * "You'll appear as <opinionId>. Anonymous to others, always." — the viewer's
 * anonymous identity, from `GET /opinions/me`, with the "bt" mark the opinion
 * will carry. Loading and failure have their own lines (the post itself still
 * goes out under the right ID: the server stamps it).
 */
export function ComposeIdentity({ seed }: { seed: string }) {
  const viewer = useOpinions((s) => s.viewer);
  const status = useOpinions((s) => s.viewerStatus);
  const ensureViewer = useOpinions((s) => s.ensureViewer);
  useEffect(() => {
    void ensureViewer();
  }, [ensureViewer]);

  return (
    <div className="flex items-center gap-2.5" data-testid="compose-identity">
      <BtAvatar seed={seed} />
      <div className={`min-w-0 flex-1 ${T.sub}`} aria-live="polite">
        {viewer ? (
          <p className={`truncate font-bold ${C.ink}`}>
            You'll appear as <span>{viewer.opinionId}</span>.
          </p>
        ) : status === 'error' ? (
          <p className={`font-bold ${C.ink}`}>You'll appear under your anonymous opinion ID.</p>
        ) : (
          <p className={`flex items-center gap-1.5 ${C.muted}`}>
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            Loading your opinion ID…
          </p>
        )}
        <p className={C.muted}>Anonymous to others, always.</p>
      </div>
      {!viewer && status === 'error' ? (
        <button
          type="button"
          className={`shrink-0 rounded-full px-3 py-1.5 ${T.sub} font-semibold ${C.blue} hover:bg-[#1D9BF0]/10`}
          onClick={() => void ensureViewer()}
        >
          Retry
        </button>
      ) : null}
    </div>
  );
}

/** "Write your opinion" sheet. Mounted by the Opinions page; opened via `openCompose`. */
export function ComposeModal() {
  const topicId = useOpinions((s) => s.composeTopicId);
  const topic = useOpinions((s) => (s.composeTopicId ? s.topics[s.composeTopicId] : undefined));
  if (!topicId || !topic) return null;
  return <ComposeSheet topic={topic} />;
}

/**
 * iOS `ComposeView`: Cancel · "Write your opinion" · Post opinion across the
 * top, then the topic, "Writing in …", who you'll appear as, and the outlined
 * editor (blue while focused) with its count inside.
 */
function ComposeSheet({ topic }: { topic: ApiLTopic }) {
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
      // Keep the sheet and the draft; the server rolls a failed post back, so retrying is safe.
      setError(apiErrorMessage(e));
      return;
    } finally {
      setPosting(false);
    }
    requestAnimationFrame(() => {
      document.getElementById(`opinion-${opinion.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  // The overlay spans only the visible viewport, so on a phone the sheet sits
  // right on top of the keyboard; wider, it's a centred dialog. The bar with
  // Cancel / Post never scrolls away — only the body does.
  return (
    <div
      className={`fixed inset-x-0 top-0 ${Z_OVERLAY} flex items-end justify-center bg-black/40 sm:items-center sm:p-6`}
      style={viewport ? { top: viewport.top, height: viewport.height } : { bottom: 0 }}
      onMouseDown={closeCompose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="op-compose flex max-h-full w-full max-w-xl animate-in flex-col overflow-hidden rounded-t-[16px] bg-white shadow-2xl fade-in-0 zoom-in-95 duration-200 sm:max-h-[85dvh] sm:rounded-[16px]"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className={`flex h-14 shrink-0 items-center gap-2 border-b ${C.line} px-4`}>
          <div className="flex-1 basis-0">
            <button type="button" onClick={closeCompose} className={`${T.body} ${C.blue} hover:opacity-70`}>
              Cancel
            </button>
          </div>
          <h2 id={titleId} className={`${T.headline} tracking-normal ${C.ink}`}>
            Write your opinion
          </h2>
          <div className="flex flex-1 basis-0 justify-end">
            <button
              type="button"
              disabled={!canPost}
              onClick={() => void submit()}
              className={`inline-flex items-center gap-1.5 ${T.body} font-semibold ${C.blue} hover:opacity-70 disabled:text-[#536471]/50 disabled:hover:opacity-100`}
            >
              {posting ? <Loader2 className="size-4 animate-spin" /> : null}
              {posting ? 'Posting…' : error ? 'Try again' : 'Post opinion'}
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <p className={`${T.title3} font-bold break-words ${C.blue}`}>{topic.name}</p>
          <p className={`${T.body} font-semibold break-words ${C.ink}`}>{topic.description}</p>
          <p className={`${T.sub} ${C.blue}`}>Writing in {topic.name}</p>
          <ComposeIdentity seed={avatarSeed} />
          <div
            className={`relative rounded-[12px] border ${C.line} px-2 pt-1 pb-[22px] transition-colors focus-within:border-[#1D9BF0] focus-within:shadow-[0_0_0_0.5px_#1D9BF0]`}
          >
            <textarea
              ref={areaRef}
              value={text}
              aria-label="Your opinion"
              placeholder="What do you think? Speak freely."
              onChange={(event) => onChange(event.target.value)}
              className={`block min-h-[180px] w-full resize-none bg-transparent px-1 py-2 ${T.body} ${C.ink} caret-[#1D9BF0] outline-none placeholder:text-[#536471]`}
            />
            <span className={`absolute right-2 bottom-2 ${T.caption} tabular-nums ${C.muted}`}>{text.length}/5000</span>
          </div>
          {truncated ? <p className={`${T.sub} ${C.danger}`}>Max 5000 characters.</p> : null}
          {error ? (
            <p role="alert" className={`rounded-[12px] bg-[#F4212E]/10 px-3 py-2 ${T.sub} ${C.danger}`}>
              Couldn't post your opinion. {error}
            </p>
          ) : null}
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
  const putTopics = useOpinions((s) => s.putTopics);
  const topics = useOpinions((s) => s.topics);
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

  if (error) return <p className={`py-12 text-center ${T.sub} ${C.danger}`}>{error}</p>;
  if (!ids) return <p className={`py-12 text-center ${T.sub} ${C.muted}`}>Loading…</p>;
  // A topic deleted from here (its ⋯) leaves the store's map, so it drops out.
  const live = ids.filter((id) => topics[id]);
  return (
    <div className="op-root bg-white">
      {live.length === 0 ? (
        <p className={`py-16 text-center ${T.body} ${C.muted}`}>No L.Topics yet.</p>
      ) : (
        live.map((id) => <TopicCard key={id} id={id} />)
      )}
      <OpinionsToast />
    </div>
  );
}

/**
 * The Saved page's Opinions tab (iOS `SavedOpinionsList`): saved L.Topics,
 * then saved opinions under their topic. Each is saved on its own, and
 * unsaving or deleting one anywhere drops it from here at once.
 */
export function SavedOpinions({ topicIds, opinionIds }: { topicIds: string[]; opinionIds: string[] }) {
  const topics = useOpinions((s) => s.topics);
  const opinions = useOpinions((s) => s.opinions);
  const navigate = useNavigate();
  const savedTopics = topicIds.filter((id) => topics[id]?.isSaved);
  const savedOpinions = opinionIds.filter((id) => opinions[id]?.isSaved && opinions[id].topic);
  const heading = (label: string) => <h2 className={`px-4 pt-4 pb-1 ${T.sub} font-bold tracking-normal ${C.ink}`}>{label}</h2>;

  return (
    <div className="op-root bg-white">
      {savedTopics.length > 0 ? (
        <section>
          {heading('L.Topics')}
          {savedTopics.map((id) => (
            <TopicCard key={id} id={id} from="saved" />
          ))}
        </section>
      ) : null}
      {savedOpinions.length > 0 ? (
        <section>
          {heading('Opinions')}
          {savedOpinions.map((id) => {
            const opinion = opinions[id];
            const topic = opinion.topic!;
            const openIt = () => navigate(opinionPath(topic.slug, id), { state: { from: 'saved' } });
            return (
              <div key={id} className={`border-b ${C.line} px-4 py-2`}>
                <div className="flex items-center gap-3">
                  <button type="button" onClick={openIt} className={`min-w-0 truncate text-left ${T.headline} ${C.blue} hover:underline`}>
                    {topic.name}
                  </button>
                  <span className={`ml-auto shrink-0 ${T.sub} tabular-nums ${C.muted}`}>
                    <span className={`font-semibold ${C.ink}`}>{formatCount(scoreOf(opinion))}</span> score
                  </span>
                </div>
                <OpinionCard id={id} slug={topic.slug} countView={false} />
                <div className="flex justify-end pb-1">
                  <OutlinePill onClick={openIt} className={C.ink}>
                    View in thread
                  </OutlinePill>
                </div>
              </div>
            );
          })}
        </section>
      ) : null}
      <OpinionsToast />
    </div>
  );
}

/** iOS's toast: bold white on a blue capsule near the bottom, gone after 2.2s. */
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
      className={`fixed bottom-7 left-1/2 ${Z_OVERLAY} -translate-x-1/2 animate-in rounded-full bg-[#1D9BF0] px-4 py-2 ${T.sub} font-bold text-white shadow-lg fade-in-0 slide-in-from-bottom-2`}
    >
      {toast}
    </div>
  );
}

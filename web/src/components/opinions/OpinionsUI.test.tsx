import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const auth = vi.hoisted(() => ({ user: { id: 'acct-a' } as { id: string } | null }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: auth.user, isAuthenticated: !!auth.user }) }));
vi.mock('@/lib/api/opinions', async (orig) => {
  const actual = await orig<typeof import('@/lib/api/opinions')>();
  return { ...actual, fetchMyOpinions: vi.fn(), recordOpinionViews: vi.fn(() => Promise.resolve({ topics: {}, opinions: {} })) };
});

import { fetchMyOpinions, type ApiLTopic, type ApiOpinion } from '@/lib/api/opinions';
import { useOpinions } from './store';
import { ComposeIdentity, ComposeModal, OpinionCard, OpinionsAccountGate, SavedOpinions, TopicCard } from './OpinionsUI';

beforeAll(() => {
  // jsdom has no IntersectionObserver; the cards only use it to count views.
  globalThis.IntersectionObserver = class {
    observe() {}
    disconnect() {}
    unobserve() {}
    takeRecords() { return []; }
  } as unknown as typeof IntersectionObserver;
});

const topic: ApiLTopic = {
  id: 't1', slug: 'Diwali2026', name: 'L.Diwali2026', description: 'How are you celebrating?', logo: null,
  createdAt: 0, opinionCount: 2, views: 5, creatorHandle: 'bob', isSaved: true,
};
const opinion = (id: string, over: Partial<ApiOpinion> = {}): ApiOpinion => ({
  id, topicId: 't1', authorOpinionId: 'opinionAAAAAA', text: `text of ${id}`, avatarSeed: 's',
  upvotes: 3, downvotes: 1, views: 7, createdAt: Date.now(), myVote: null, isSaved: false, isMine: false,
  topic: { id: 't1', slug: 'Diwali2026', name: 'L.Diwali2026', description: 'How are you celebrating?' },
  ...over,
});

function resetStore(over: Partial<ReturnType<typeof useOpinions.getState>> = {}) {
  useOpinions.setState({
    ownerId: 'acct-a', viewer: null, viewerStatus: 'idle', topics: {}, opinions: {}, threads: {},
    homeIds: [], homeCursor: null, homeLoaded: false, mineIds: [], mineCursor: null, mineLoaded: false,
    composeTopicId: null, toast: null, flashId: null, ...over,
  });
}

beforeEach(() => {
  vi.mocked(fetchMyOpinions).mockReset();
  auth.user = { id: 'acct-a' };
  resetStore();
});

const renderIn = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('vote marks', () => {
  it('are outline triangles: never filled, blue when up-voted, red when down-voted, muted otherwise', () => {
    resetStore({
      opinions: {
        up: opinion('up', { myVote: 'up' }),
        down: opinion('down', { myVote: 'down' }),
        none: opinion('none'),
      },
    });
    renderIn(
      <>
        <OpinionCard id="up" slug="Diwali2026" countView={false} />
        <OpinionCard id="down" slug="Diwali2026" countView={false} />
        <OpinionCard id="none" slug="Diwali2026" countView={false} />
      </>,
    );
    const [upCard, downCard, noneCard] = screen.getAllByTestId('opinion-actions');
    const btn = (card: HTMLElement, dir: 'up' | 'down') => card.querySelector(`[data-vote=${dir}]`) as HTMLElement;

    for (const card of [upCard, downCard, noneCard]) {
      const up = btn(card, 'up').querySelector('path')!;
      const down = btn(card, 'down').querySelector('path')!;
      expect(up.getAttribute('fill')).toBe('none');
      expect(down.getAttribute('fill')).toBe('none');
      expect(up.getAttribute('d')).toBe('M12 5 20 18.5H4Z'); // apex up, flat base: a triangle, no shaft
      expect(down.getAttribute('d')).toBe('M12 19 4 5.5H20Z');
    }
    expect(btn(upCard, 'up').className).toContain('text-[#1D9BF0]');
    expect(btn(upCard, 'up')).toHaveAttribute('aria-pressed', 'true');
    expect(btn(upCard, 'up')).toHaveTextContent('3');
    expect(btn(downCard, 'down').className).toContain('text-[#F4212E]');
    expect(btn(downCard, 'up').className).toContain('text-[#536471]');
    expect(btn(noneCard, 'up').className).toContain('text-[#536471]');
    expect(btn(noneCard, 'down').className).toContain('text-[#536471]');
  });

  it('sit 12px apart, with 24px before the views', () => {
    resetStore({ opinions: { o: opinion('o') } });
    renderIn(<OpinionCard id="o" slug="Diwali2026" countView={false} />);
    const row = screen.getByTestId('opinion-actions');
    const votes = row.querySelector('[data-vote=up]')!.parentElement!;
    expect(votes).toContainElement(row.querySelector('[data-vote=down]') as HTMLElement);
    expect(votes.className).toContain('gap-3'); // 12px
    const views = screen.getByTestId('opinion-views');
    expect(views.className).toContain('ms-6'); // 24px (not `ml-6`: a legacy phone rule restyles it)
    expect(views).toHaveTextContent('7');
    expect(row.className).not.toContain('justify-between');
  });
});

describe('compose identity ("You\'ll appear as …")', () => {
  it('shows the opinion ID from GET /opinions/me', async () => {
    vi.mocked(fetchMyOpinions).mockResolvedValue({ opinionId: 'opinion5OFC52', handle: 'asha', opinions: [], nextCursor: null });
    renderIn(<ComposeIdentity seed="s" />);
    expect(screen.getByText('Loading your opinion ID…')).toBeInTheDocument();
    expect(await screen.findByText('opinion5OFC52')).toBeInTheDocument();
    expect(screen.getByTestId('compose-identity')).toHaveTextContent(
      /You'll appear as opinion5OFC52\.\s*Anonymous to others, always\./,
    );
    expect(fetchMyOpinions).toHaveBeenCalledTimes(1);
  });

  it('falls back when /opinions/me fails, and Retry tries again', async () => {
    vi.mocked(fetchMyOpinions).mockRejectedValueOnce(new Error('offline'));
    renderIn(<ComposeIdentity seed="s" />);
    expect(await screen.findByText("You'll appear under your anonymous opinion ID.")).toBeInTheDocument();
    expect(screen.getByText('Anonymous to others, always.')).toBeInTheDocument();
    vi.mocked(fetchMyOpinions).mockResolvedValueOnce({ opinionId: 'opinionZZZZZZ', handle: 'asha', opinions: [], nextCursor: null });
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('opinionZZZZZZ')).toBeInTheDocument();
    expect(fetchMyOpinions).toHaveBeenCalledTimes(2);
  });

  it('treats a response without an opinion ID as a failure, never "You\'ll appear as ."', async () => {
    vi.mocked(fetchMyOpinions).mockResolvedValue({ opinionId: '', handle: 'asha', opinions: [], nextCursor: null });
    renderIn(<ComposeIdentity seed="s" />);
    expect(await screen.findByText("You'll appear under your anonymous opinion ID.")).toBeInTheDocument();
    expect(screen.queryByText(/You'll appear as/)).toBeNull();
  });

  it('sits above the text box in the sheet', async () => {
    vi.mocked(fetchMyOpinions).mockResolvedValue({ opinionId: 'opinion5OFC52', handle: 'asha', opinions: [], nextCursor: null });
    resetStore({ topics: { t1: topic }, composeTopicId: 't1' });
    renderIn(<ComposeModal />);
    const dialog = screen.getByRole('dialog');
    const identity = within(dialog).getByTestId('compose-identity');
    const box = within(dialog).getByRole('textbox', { name: 'Your opinion' });
    expect(identity.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(await within(identity).findByText('opinion5OFC52')).toBeInTheDocument();
  });

  it("never shows another account's ID after an account switch without a reload", async () => {
    resetStore({ ownerId: 'acct-a', viewer: { opinionId: 'opinionAAAAAA', handle: 'a' }, viewerStatus: 'ready' });
    auth.user = { id: 'acct-b' };
    vi.mocked(fetchMyOpinions).mockResolvedValue({ opinionId: 'opinionBBBBBB', handle: 'b', opinions: [], nextCursor: null });
    renderIn(
      <OpinionsAccountGate>
        <ComposeIdentity seed="s" />
      </OpinionsAccountGate>,
    );
    expect(await screen.findByText('opinionBBBBBB')).toBeInTheDocument();
    expect(screen.queryByText('opinionAAAAAA')).toBeNull();
    expect(useOpinions.getState().ownerId).toBe('acct-b');
  });

  it('the first bind adopts the account without dropping what is already loaded', () => {
    resetStore({ ownerId: null, topics: { t1: topic } });
    act(() => useOpinions.getState().bindAccount('acct-a'));
    expect(useOpinions.getState().topics.t1).toBeDefined();
    act(() => useOpinions.getState().bindAccount('acct-b'));
    expect(useOpinions.getState().topics).toEqual({});
  });
});

describe('⋯ menus', () => {
  it("offer a topic's options to its creator only", () => {
    resetStore({ topics: { t1: topic, t2: { ...topic, id: 't2', isMine: true } } });
    renderIn(<TopicCard id="t1" />);
    expect(screen.queryByRole('button', { name: 'Topic options' })).toBeNull();
    renderIn(<TopicCard id="t2" />);
    expect(screen.getByRole('button', { name: 'Topic options' })).toBeInTheDocument();
  });

  it('sit at the top right of every opinion, the author\'s and everyone else\'s', () => {
    resetStore({ opinions: { mine: opinion('mine', { isMine: true }), theirs: opinion('theirs') } });
    renderIn(
      <>
        <OpinionCard id="mine" slug="Diwali2026" countView={false} />
        <OpinionCard id="theirs" slug="Diwali2026" countView={false} />
      </>,
    );
    expect(screen.getAllByRole('button', { name: 'Opinion options' })).toHaveLength(2);
  });
});

describe('Saved → Opinions', () => {
  it('lists saved L.Topics, then saved opinions with their topic and score', async () => {
    resetStore({
      topics: { t1: topic },
      opinions: { o1: opinion('o1', { isSaved: true, upvotes: 5, downvotes: 1 }), o2: opinion('o2', { isSaved: false }) },
    });
    renderIn(<SavedOpinions topicIds={['t1']} opinionIds={['o1', 'o2']} />);
    expect(screen.getByText('L.Topics')).toBeInTheDocument();
    expect(screen.getAllByText('L.Diwali2026').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('text of o1')).toBeInTheDocument();
    expect(screen.queryByText('text of o2')).toBeNull(); // not saved
    expect(screen.getByText('score').parentElement).toHaveTextContent('4 score');

    // Unsaving anywhere drops it here at once.
    act(() => useOpinions.setState((s) => ({ opinions: { ...s.opinions, o1: { ...s.opinions.o1, isSaved: false } } })));
    await waitFor(() => expect(screen.queryByText('text of o1')).toBeNull());
    expect(screen.getByText('How are you celebrating?')).toBeInTheDocument(); // the topic stays
  });
});

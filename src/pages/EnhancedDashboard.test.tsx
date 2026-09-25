import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/lib/api/analytics', async (orig) => {
  const actual = await orig<typeof import('@/lib/api/analytics')>();
  return { ...actual, fetchAnalyticsDashboard: vi.fn() };
});

import { decodeAnalyticsDashboard, fetchAnalyticsDashboard } from '@/lib/api/analytics';
import EnhancedDashboard from '@/pages/EnhancedDashboard';
import { installMemoryLocalStorage } from '@/test/memoryLocalStorage';

beforeAll(installMemoryLocalStorage);

// Bot-free server totals (spec R3).
const DASHBOARD = decodeAnalyticsDashboard({
  overview: {
    totalPosts: 1, totalLikes: 6, totalReplies: 3, totalReposts: 1, totalImpressions: 200,
    totalFollowers: 0, totalTools: 0, profileViews: 0, toolImpressions: 0,
  },
  topPosts: [{ id: 'p1', content: 'server top post', likes: 6, replies: 3, reposts: 1, impressions: 200 }],
  topTools: [],
});

// A local post whose visible counters include bot likes — must never feed analytics.
const LOCAL_POST = {
  id: 'p1', userId: 'me', content: 'local copy', impressions: 200,
  likes: Array.from({ length: 50 }, (_, i) => `u${i}`), comments: ['c1', 'c2', 'c3', 'c4', 'c5'], reposts: [] as string[],
};

// StatCard = <div><div><icon/><span>label</span></div><p>value</p></div>
function statCard(label: string): HTMLElement {
  const span = screen
    .getAllByText(label)
    .find((el) => el.tagName === 'SPAN' && el.parentElement?.nextElementSibling?.tagName === 'P');
  return span!.parentElement!.parentElement!;
}

function renderDashboard(user: Record<string, unknown>) {
  localStorage.setItem('lokips_current_user', JSON.stringify(user));
  localStorage.setItem('lokips_all_posts', JSON.stringify([LOCAL_POST]));
  return render(
    <MemoryRouter>
      <EnhancedDashboard />
    </MemoryRouter>,
  );
}

describe('EnhancedDashboard analytics (R3)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(fetchAnalyticsDashboard).mockReset();
  });

  it('takes likes, engagement and top posts from /analytics/dashboard', async () => {
    vi.mocked(fetchAnalyticsDashboard).mockResolvedValue(DASHBOARD);
    renderDashboard({ id: 'me', username: 'me' });

    expect(await within(statCard('Likes')).findByText('6')).toBeInTheDocument();
    expect(within(statCard('Likes')).queryByText('50')).toBeNull();
    expect(within(statCard('Impressions')).getByText('200')).toBeInTheDocument();
    expect(screen.getByText('server top post')).toBeInTheDocument();
    expect(screen.queryByText('local copy')).toBeNull();
    // (6 + 3 + 1) / 200
    expect(screen.getByText('5.0%')).toBeInTheDocument();
  });

  it('shows a dash instead of the visible counters when the dashboard fails', async () => {
    vi.mocked(fetchAnalyticsDashboard).mockRejectedValue(new Error('offline'));
    renderDashboard({ id: 'me', username: 'me' });

    expect(await within(statCard('Likes')).findByText('—')).toBeInTheDocument();
    expect(within(statCard('Impressions')).getByText('—')).toBeInTheDocument();
    expect(screen.queryByText('50')).toBeNull();
    expect(screen.queryByText('local copy')).toBeNull();
  });

  it('company view: engagement rate and total engagement come from the server', async () => {
    vi.mocked(fetchAnalyticsDashboard).mockResolvedValue(DASHBOARD);
    renderDashboard({ id: 'me', username: 'me', accountType: 'company' });

    expect(await screen.findByText('5.0%')).toBeInTheDocument();
    expect(screen.getByText('Total Engagement').previousElementSibling).toHaveTextContent('10');
  });

  it('company view: dashes when the dashboard fails', async () => {
    vi.mocked(fetchAnalyticsDashboard).mockRejectedValue(new Error('offline'));
    renderDashboard({ id: 'me', username: 'me', accountType: 'company' });

    expect(await screen.findByText('Engagement Rate')).toBeInTheDocument();
    await vi.waitFor(() =>
      expect(screen.getByText('Engagement Rate').previousElementSibling).toHaveTextContent('—'),
    );
    expect(screen.getByText('Total Engagement').previousElementSibling).toHaveTextContent('—');
  });
});

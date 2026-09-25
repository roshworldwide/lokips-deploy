import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NotificationItem } from '@/components/NotificationItem';
import { toLegacy } from '@/lib/notifications';
import type { ApiNotification } from '@/lib/api/notifications';
import { installMemoryLocalStorage } from '@/test/memoryLocalStorage';

beforeAll(installMemoryLocalStorage);

const LIKE: ApiNotification = {
  id: 'n1', type: 'like', actorId: 'bot1', postId: 'p1', toolId: null, clubId: null,
  conversationId: null, payload: { userName: 'Newsbot', userHandle: 'newsbot' }, isRead: false,
  createdAt: Date.now(),
};

function renderRow(n: ApiNotification) {
  return render(
    <MemoryRouter>
      <NotificationItem notification={toLegacy(n)} onClick={() => {}} />
    </MemoryRouter>,
  );
}

describe('NotificationItem actor badge', () => {
  it('shows the badge after the actor name when actorIsBot is true', () => {
    renderRow({ ...LIKE, actorIsBot: true, actorBotLabel: 'Automated' });
    const badge = screen.getByTestId('bot-badge');
    expect(badge).toHaveTextContent('Automated');
    expect(badge.previousElementSibling).toHaveTextContent('Newsbot');
  });

  it('shows no badge when the fields are omitted', () => {
    renderRow(LIKE);
    expect(screen.getByText('Newsbot')).toBeInTheDocument();
    expect(screen.queryByTestId('bot-badge')).toBeNull();
  });
});

import { describe, it, expect } from 'vitest';
import { toLegacy } from '@/lib/notifications';
import type { ApiNotification } from '@/lib/api/notifications';

const BASE: ApiNotification = {
  id: 'n1', type: 'like', actorId: 'bot1', postId: 'p1', toolId: null, clubId: null,
  conversationId: null, payload: { userName: 'Newsbot', userHandle: 'newsbot' }, isRead: false,
  createdAt: 0,
};

describe('toLegacy bot badge fields', () => {
  it('maps top-level actorIsBot / actorBotLabel onto the row', () => {
    const n = toLegacy({ ...BASE, actorIsBot: true, actorBotLabel: 'Automated' });
    expect(n.userIsBot).toBe(true);
    expect(n.userBotLabel).toBe('Automated');
    expect(n.userName).toBe('Newsbot');
  });

  it('leaves them undefined when omitted', () => {
    const n = toLegacy(BASE);
    expect(n.userIsBot).toBeUndefined();
    expect(n.userBotLabel).toBeUndefined();
  });

  it('never reads bot status from the creation-time payload snapshot', () => {
    const n = toLegacy({ ...BASE, payload: { ...BASE.payload, isBot: true, actorIsBot: true, userIsBot: true } });
    expect(n.userIsBot).toBeUndefined();
  });
});

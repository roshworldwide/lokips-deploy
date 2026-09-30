import { createLucideIcon } from 'lucide-react';

/**
 * Reply: a rounded-rectangle speech bubble whose tail drops from the bottom
 * edge, left of centre (client design 2026-09-30, same path as Android's
 * `LokipsIcons.Reply`). Used wherever the UI means "reply" — action bars, reply
 * counts, reply threads, reply notifications. Messages keeps `MessageCircle`.
 */
export const ReplyIcon = createLucideIcon('ReplyBubble', [
  ['path', { d: 'M6 21v-4a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-7z', key: 'reply-bubble' }],
]);

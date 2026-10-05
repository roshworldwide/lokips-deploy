import { getDb } from '../db.js';
import { AppError } from './errors.js';
import { activeUserSql } from './accountStatus.js';

/**
 * Who may message whom — ONE rule, used by every path that decides it:
 *
 *   - `GET /share-recipients`  — the "Search people" list (as a SQL filter)
 *   - `POST /conversations`    — starting a new thread
 *   - `POST /conversations/:id/messages` with `sharedPostId` — a share re-checks
 *     it even inside an existing thread (share spec v2 §5 / product decision
 *     P-b, 2026-10-05)
 *
 * They used to be three hand-written copies (two SQL, one JS), and the share
 * spec was written precisely because the list and the send drifted apart: the
 * app offered a row and then the send was refused. Now the SQL below IS the
 * rule — `messagingCheck` evaluates the very same fragment for a single
 * recipient and only reads the other columns to explain a refusal.
 *
 * The recipient (`u`) accepts messages from the sender when:
 *   - the account is live: not deactivated / pending deletion, not deleted;
 *   - `allow_messages = 1`;
 *   - no block exists in either direction;
 *   - their `who_can_message` rule passes:
 *       everyone  → anyone;
 *       following → only accounts the RECIPIENT follows;
 *       followers → only the recipient's followers (the SENDER follows them);
 *     and a private account is `followers` whatever it has stored.
 *
 * The share list is deliberately stricter for private accounts (it lists one
 * only when the two follow each other — decision P-a); that extra condition
 * lives with the list query, not here, because sending still only requires the
 * sender to follow the private account.
 */

/** Why `messagingCheck` refused, in the precedence POST /conversations has always reported. */
export type MessagingRefusal = 'blocked' | 'inactive' | 'messages_off' | 'following_only' | 'followers_only';

export type MessagingTarget = { id: string; username: string; refusal: MessagingRefusal | null };

/**
 * SQL predicate: the account aliased `u` accepts messages from `senderId`.
 * Returns the fragment with its own `?` placeholders and the values they bind,
 * in order — splice `params` into the caller's list exactly where `sql` sits.
 */
export function canMessageSql(senderId: string, u = 'u'): { sql: string; params: string[] } {
  return {
    sql: `(
      ${u}.deleted_at IS NULL
      AND ${activeUserSql(u)}
      AND ${u}.allow_messages = 1
      AND NOT EXISTS (
        SELECT 1 FROM user_blocks mb
         WHERE (mb.blocker_id = ${u}.id AND mb.blocked_id = ?)
            OR (mb.blocker_id = ? AND mb.blocked_id = ${u}.id)
      )
      AND CASE
            WHEN ${u}.is_private = 1 OR COALESCE(${u}.who_can_message, 'everyone') = 'followers'
              THEN EXISTS (SELECT 1 FROM follows mf WHERE mf.follower_id = ? AND mf.followed_id = ${u}.id)
            WHEN COALESCE(${u}.who_can_message, 'everyone') = 'following'
              THEN EXISTS (SELECT 1 FROM follows mf WHERE mf.follower_id = ${u}.id AND mf.followed_id = ?)
            ELSE TRUE
          END
    )`,
    params: [senderId, senderId, senderId, senderId],
  };
}

/**
 * The same rule for one recipient. `null` when the account does not exist;
 * otherwise `refusal` is null when the sender may message them.
 */
export async function messagingCheck(senderId: string, recipientId: string): Promise<MessagingTarget | null> {
  const rule = canMessageSql(senderId, 'u');
  const row = (await getDb()
    .prepare(
      `SELECT u.id, u.username,
              ${rule.sql} AS allowed,
              EXISTS (
                SELECT 1 FROM user_blocks b
                 WHERE (b.blocker_id = u.id AND b.blocked_id = ?) OR (b.blocker_id = ? AND b.blocked_id = u.id)
              ) AS blocked,
              (u.deleted_at IS NULL AND ${activeUserSql('u')}) AS active,
              u.allow_messages = 1 AS messages_on,
              u.is_private = 1 AS is_private,
              COALESCE(u.who_can_message, 'everyone') AS who_can_message
         FROM users u
        WHERE u.id = ?`,
    )
    .get(...rule.params, senderId, senderId, recipientId)) as
    | {
        id: string;
        username: string;
        allowed: boolean;
        blocked: boolean;
        active: boolean;
        messages_on: boolean;
        is_private: boolean;
        who_can_message: string;
      }
    | undefined;
  if (!row) return null;
  let refusal: MessagingRefusal | null = null;
  if (!row.allowed) {
    // Only explains the verdict the shared SQL already reached; it never
    // overturns it. The final fallback is unreachable while the two agree.
    refusal = row.blocked
      ? 'blocked'
      : !row.active
        ? 'inactive'
        : !row.messages_on
          ? 'messages_off'
          : row.is_private || row.who_can_message === 'followers'
            ? 'followers_only'
            : row.who_can_message === 'following'
              ? 'following_only'
              : 'messages_off';
  }
  return { id: row.id, username: row.username, refusal };
}

/**
 * What a refused share answers with (contract item 5). Clients show the
 * message verbatim, naming the person when several were selected, so keep the
 * wording exactly — the iOS, Android and web share flows all match on it.
 */
export const NotAcceptingMessages = () =>
  new AppError(403, 'NotAcceptingMessages', 'This account is not accepting messages.');

/** A share of a post the sender or a recipient can no longer open. */
export const PostUnavailable = () => new AppError(404, 'PostUnavailable', 'This post is no longer available.');

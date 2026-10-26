/**
 * Who may do what with someone's drops — one place, used by drops.routes.ts,
 * the profile ring (`dropsRing`) and the DM drop-mention card. Each rule reads
 * the author's (or the mentioned person's) Settings v2 choices:
 *
 *   drops.audience      everyone | followers | close_friends
 *                       (a private account is never "everyone")
 *   lists.drops_hidden  people the author hid their drops from
 *   drops.replies       everyone | following | off
 *   drops.allow_reshare whether a mentioned person may add it to their drop
 *   drops.show_ring     the blue ring on the author's profile
 *   mentions.who        everyone | following | no_one (the mentioned person)
 *
 * Blocks, in either direction, end everything; so does an inactive account.
 */
import { getDb } from '../db.js';
import { activeUserSql } from './accountStatus.js';
import { isBlockedEitherWay } from './blocks.js';
import { settingForUsers } from './settings.js';

type Author = { id: string; is_private: number; active: boolean };

async function author(authorId: string): Promise<Author | undefined> {
  return (await getDb()
    .prepare(`SELECT u.id, u.is_private, (u.deleted_at IS NULL AND ${activeUserSql('u')}) AS active FROM users u WHERE u.id = ?`)
    .get(authorId)) as Author | undefined;
}

async function follows(follower: string, followed: string): Promise<boolean> {
  return !!(await getDb()
    .prepare('SELECT 1 FROM follows WHERE follower_id = ? AND followed_id = ?')
    .get(follower, followed));
}

async function onList(owner: string, list: 'close_friends' | 'drops_hidden' | 'restricted', member: string): Promise<boolean> {
  return !!(await getDb()
    .prepare('SELECT 1 FROM user_lists WHERE user_id = ? AND list = ? AND member_id = ?')
    .get(owner, list, member));
}

/** Whether `viewer` may see `authorId`'s (non-event) drops at all. */
export async function canSeeAuthorDrops(viewer: string, authorId: string): Promise<boolean> {
  if (viewer === authorId) return true;
  const a = await author(authorId);
  if (!a || !a.active) return false;
  if (await isBlockedEitherWay(viewer, authorId)) return false;
  if (await onList(authorId, 'drops_hidden', viewer)) return false;
  const audience = (await settingForUsers([authorId], 'drops.audience')).get(authorId);
  if (audience === 'close_friends') return onList(authorId, 'close_friends', viewer);
  if (audience === 'everyone' && a.is_private !== 1) return true;
  return follows(viewer, authorId);
}

/**
 * The subset of `authorIds` whose drops `viewer` may see — the batch form for
 * feeds. Blocks and inactive accounts are expected to be filtered already.
 */
export async function visibleAuthors(viewer: string, authorIds: string[]): Promise<Set<string>> {
  const ids = [...new Set(authorIds)];
  const out = new Set<string>();
  if (ids.length === 0) return out;
  const db = getDb();
  const ph = ids.map(() => '?').join(',');
  const [audiences, privacy, followed, lists] = await Promise.all([
    settingForUsers(ids, 'drops.audience'),
    db.prepare(`SELECT id, is_private FROM users WHERE id IN (${ph})`).all(...ids) as Promise<{ id: string; is_private: number }[]>,
    db
      .prepare(`SELECT followed_id FROM follows WHERE follower_id = ? AND followed_id IN (${ph})`)
      .all(viewer, ...ids) as Promise<{ followed_id: string }[]>,
    db
      .prepare(`SELECT user_id, list FROM user_lists WHERE member_id = ? AND user_id IN (${ph}) AND list IN ('close_friends','drops_hidden')`)
      .all(viewer, ...ids) as Promise<{ user_id: string; list: string }[]>,
  ]);
  const priv = new Map(privacy.map((p) => [p.id, p.is_private === 1]));
  const follow = new Set(followed.map((f) => f.followed_id));
  const close = new Set(lists.filter((l) => l.list === 'close_friends').map((l) => l.user_id));
  const hiddenFrom = new Set(lists.filter((l) => l.list === 'drops_hidden').map((l) => l.user_id));
  for (const id of ids) {
    if (id === viewer) {
      out.add(id);
      continue;
    }
    if (hiddenFrom.has(id)) continue;
    const audience = audiences.get(id);
    const ok =
      audience === 'close_friends' ? close.has(id) : audience === 'everyone' && !priv.get(id) ? true : follow.has(id);
    if (ok) out.add(id);
  }
  return out;
}

/** Reply rule beyond the per-drop "Disable reply" and the private-account rule. */
export async function authorAllowsReply(authorId: string, replier: string): Promise<boolean> {
  const rule = (await settingForUsers([authorId], 'drops.replies')).get(authorId);
  if (rule === 'off') return false;
  if (rule === 'following') return follows(authorId, replier);
  return true;
}

/** Whether a drop's author allows replies from anyone at all (for `canReply`). */
export async function repliesRule(authorIds: string[]): Promise<Map<string, unknown>> {
  return settingForUsers(authorIds, 'drops.replies');
}

/**
 * Whether `viewer` may add drop `dropId` to their own drop: it is live, they
 * are mentioned in it, its author is public, allows reshares, and neither has
 * blocked the other. A close-friends drop, or one the author hid from the
 * viewer, never travels further (the reshare goes to the viewer's audience).
 */
export async function canReshareDrop(dropId: string, viewer: string, now = Date.now()): Promise<boolean> {
  const db = getDb();
  const d = (await db
    .prepare(
      `SELECT d.user_id, d.mentions_json, d.stickers_json, u.is_private
         FROM drops d JOIN users u ON u.id = d.user_id
        WHERE d.id = ? AND d.expires_at > ? AND u.deleted_at IS NULL AND ${activeUserSql('u')}`,
    )
    .get(dropId, now)) as { user_id: string; mentions_json: string | null; stickers_json: string | null; is_private: number } | undefined;
  if (!d || d.user_id === viewer || d.is_private === 1) return false;
  if (!(await isMentioned(d, viewer))) return false;
  if ((await settingForUsers([d.user_id], 'drops.allow_reshare')).get(d.user_id) === false) return false;
  if ((await settingForUsers([d.user_id], 'drops.audience')).get(d.user_id) === 'close_friends') return false;
  if (await onList(d.user_id, 'drops_hidden', viewer)) return false;
  return !(await isBlockedEitherWay(viewer, d.user_id));
}

/** Whether `viewer` is mentioned on a drop — by user id (iOS) or by a handle sticker (Android). */
export async function isMentioned(d: { mentions_json: string | null; stickers_json: string | null }, viewer: string): Promise<boolean> {
  try {
    const m = d.mentions_json ? (JSON.parse(d.mentions_json) as { userId?: string }[]) : [];
    if (m.some((x) => x.userId === viewer)) return true;
  } catch {
    /* ignore */
  }
  try {
    const s = d.stickers_json ? (JSON.parse(d.stickers_json) as { type?: string; handle?: string }[]) : [];
    const handles = s.filter((x) => x.type === 'mention' && x.handle).map((x) => x.handle!.replace(/^@/, '').toLowerCase());
    if (handles.length === 0) return false;
    const me = (await getDb().prepare('SELECT username FROM users WHERE id = ?').get(viewer)) as { username: string } | undefined;
    return !!me && handles.includes(me.username.toLowerCase());
  } catch {
    return false;
  }
}

/** Whether `authorId` may mention `mentionedId` (their "Who can mention you"). */
export async function mentionAllowed(authorId: string, mentionedId: string): Promise<boolean> {
  if (authorId === mentionedId) return false;
  const m = await author(mentionedId);
  if (!m || !m.active) return false;
  if (await isBlockedEitherWay(authorId, mentionedId)) return false;
  const rule = (await settingForUsers([mentionedId], 'mentions.who')).get(mentionedId);
  if (rule === 'no_one') return false;
  if (rule === 'following') return follows(mentionedId, authorId);
  return true;
}

/**
 * The ring around `authorId`'s photo as `viewer` sees it: `unseen` while they
 * have live drops the viewer hasn't watched, `seen` once all are watched,
 * `none` when there are none the viewer may see (or the author hides it).
 */
export async function dropsRing(authorId: string, viewer: string | null, now = Date.now()): Promise<'none' | 'unseen' | 'seen'> {
  if (!viewer) return 'none';
  if ((await settingForUsers([authorId], 'drops.show_ring')).get(authorId) === false) return 'none';
  if (!(await canSeeAuthorDrops(viewer, authorId))) return 'none';
  const row = (await getDb()
    .prepare(
      `SELECT COUNT(*) AS total,
              COUNT(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM drop_views v WHERE v.drop_id = d.id AND v.user_id = ?)) AS unseen
         FROM drops d
        WHERE d.user_id = ? AND d.event_id IS NULL AND d.expires_at > ?
          AND NOT EXISTS (SELECT 1 FROM drop_reports r WHERE r.reporter_id = ? AND r.media_url = d.media_url)`,
    )
    .get(viewer, authorId, now, viewer)) as { total: number; unseen: number };
  if (Number(row.total) === 0) return 'none';
  if (authorId === viewer) return 'seen';
  return Number(row.unseen) > 0 ? 'unseen' : 'seen';
}

/**
 * The ring as an imagined viewer would see it, for "View profile as": someone
 * signed in who doesn't follow the author (`public`), or a follower who isn't
 * on their close friends list. Live drops read as `unseen` to them.
 */
export async function dropsRingAs(authorId: string, as: 'public' | 'follower', now = Date.now()): Promise<'none' | 'unseen'> {
  if ((await settingForUsers([authorId], 'drops.show_ring')).get(authorId) === false) return 'none';
  const a = await author(authorId);
  if (!a || !a.active) return 'none';
  const audience = (await settingForUsers([authorId], 'drops.audience')).get(authorId);
  const visible = audience === 'close_friends' ? false : as === 'follower' ? true : audience === 'everyone' && a.is_private !== 1;
  if (!visible) return 'none';
  const live = await getDb()
    .prepare('SELECT 1 FROM drops WHERE user_id = ? AND event_id IS NULL AND expires_at > ? LIMIT 1')
    .get(authorId, now);
  return live ? 'unseen' : 'none';
}

import { getDb } from '../db.js';
import { activeUserSql } from './accountStatus.js';

/**
 * The follower count a profile shows: active accounts only, so a deactivated
 * follower stops counting and the number matches the list beneath it.
 *
 * `GET /users/:username` and the follow / unfollow responses both read it from
 * here. A follow button that adds one locally and then reloads the profile is
 * exactly how B7's "count goes up again on refresh" happened, so clients now
 * take the number from the server — which only works while both endpoints
 * count the same way.
 */
export async function followerCount(userId: string): Promise<number> {
  const row = (await getDb()
    .prepare(
      `SELECT COUNT(*) AS c FROM follows f JOIN users u ON u.id = f.follower_id
        WHERE f.followed_id = ? AND ${activeUserSql('u')}`,
    )
    .get(userId)) as { c: number };
  return row.c;
}

/**
 * The viewer's relationship to `targetId`, for the profile's follow button:
 * whether they follow it, have a pending request to it (private accounts),
 * and whether it follows them back.
 */
export async function followState(
  viewerId: string,
  targetId: string,
): Promise<{ isFollowing: boolean; isFollowRequested: boolean; followsYou: boolean }> {
  // A request only means something while the target is private: one left
  // over from before the account went public (nothing approves it then), or
  // one a follow already superseded, must not draw "Requested".
  const row = (await getDb()
    .prepare(
      `SELECT EXISTS (SELECT 1 FROM follows WHERE follower_id = ? AND followed_id = ?) AS is_following,
              EXISTS (
                SELECT 1 FROM follow_requests fr JOIN users t ON t.id = fr.target_id
                 WHERE fr.requester_id = ? AND fr.target_id = ? AND t.is_private = 1
              ) AS is_requested,
              EXISTS (SELECT 1 FROM follows WHERE follower_id = ? AND followed_id = ?) AS follows_you`,
    )
    .get(viewerId, targetId, viewerId, targetId, targetId, viewerId)) as {
    is_following: boolean;
    is_requested: boolean;
    follows_you: boolean;
  };
  return {
    isFollowing: row.is_following,
    isFollowRequested: row.is_requested && !row.is_following,
    followsYou: row.follows_you,
  };
}

import { describe, it, expect } from 'vitest';
import {
  authorEligible,
  dropState,
  clipHasThumbnail,
  embedState,
  graphemeLength,
  hashtagState,
  isActive,
  isClip,
  isPublished,
  opinionsTopicState,
  ownPostEmbedState,
  postState,
  ROBOTS,
  robotsFor,
  statusFor,
  toolCategoryState,
  toolState,
  userState,
  type SeoPost,
  type SeoUser,
} from '../src/lib/seoVisibility.js';

/**
 * Every row of the spec's section 4 tables, as a test.
 *
 * These are pure functions by design, so this file needs no Postgres — unlike
 * the rest of `test/`. That matters: the visibility rules are the part of the
 * SEO work where a mistake is expensive and silent (a private account's posts
 * leaking into Google cannot be un-published), so they have to be testable
 * anywhere, including a machine with no database.
 */

const NOW = 1_800_000_000_000;

const user = (over: Partial<SeoUser> = {}): SeoUser => ({
  id: 'u1',
  username: 'bapu',
  name: 'Bapu Singh',
  bio: 'Building Lokips.',
  status: 'active',
  deleted_at: null,
  is_private: 0,
  is_bot: 0,
  search_visible: 1,
  ...over,
});

const post = (over: Partial<SeoPost> = {}): SeoPost => ({
  id: 'p1',
  user_id: 'u1',
  // 20+ graphemes, so the thin-content rule does not fire by accident.
  content: 'A post long enough to be worth indexing.',
  media: [],
  media_type: null,
  created_at: NOW - 1000,
  deleted_at: null,
  scheduled_at: null,
  parent_id: null,
  club_id: null,
  ...over,
});

describe('isActive', () => {
  it('is true for an ordinary account', () => {
    expect(isActive(user())).toBe(true);
  });

  it.each([
    ['deactivated', { status: 'deactivated' }],
    ['pending_deletion', { status: 'pending_deletion' }],
    ['deleted', { deleted_at: NOW }],
  ])('is false when %s', (_label, over) => {
    expect(isActive(user(over))).toBe(false);
  });
});

describe('authorEligible', () => {
  it('is true only for an active, public, human, opted-in account', () => {
    expect(authorEligible(user())).toBe(true);
  });

  it.each([
    ['private', { is_private: 1 }],
    ['a bot', { is_bot: 1 }],
    ['opted out of search', { search_visible: 0 }],
    ['deactivated', { status: 'deactivated' }],
  ])('is false when the author is %s', (_label, over) => {
    expect(authorEligible(user(over))).toBe(false);
  });
});

/** Section 4.1. */
describe('userState — profiles', () => {
  it('indexes a public account with a post', () => {
    expect(userState(user(), 1)).toBe('index');
  });

  it('indexes a public account with no posts but a bio', () => {
    expect(userState(user({ bio: 'Hello.' }), 0)).toBe('index');
  });

  it('noindexes an empty profile (decision 2.6)', () => {
    // Thin content: a name and nothing else, times thousands, drags the whole
    // site's quality signal down.
    expect(userState(user({ bio: '' }), 0)).toBe('noindex');
    expect(userState(user({ bio: '   ' }), 0)).toBe('noindex');
    expect(userState(user({ bio: null }), 0)).toBe('noindex');
  });

  it('noindexes a private account', () => {
    expect(userState(user({ is_private: 1 }), 5)).toBe('noindex');
  });

  it('noindexes an account that opted out', () => {
    expect(userState(user({ search_visible: 0 }), 5)).toBe('noindex');
  });

  it('noindexes a house account (decision 2.3)', () => {
    expect(userState(user({ is_bot: 1 }), 5)).toBe('noindex');
  });

  it.each([
    ['deactivated', { status: 'deactivated' }],
    ['pending deletion', { status: 'pending_deletion' }],
    ['deleted', { deleted_at: NOW }],
  ])('404s a %s account', (_label, over) => {
    // Must not leak the name of an account that is gone.
    expect(userState(user(over), 5)).toBe('unavailable');
  });

  it('puts inactive ahead of every opt-out', () => {
    // A deactivated private bot is still a 404, not a noindex 200.
    expect(userState(user({ status: 'deactivated', is_private: 1, is_bot: 1 }), 0)).toBe(
      'unavailable',
    );
  });
});

/** Section 4.2. */
describe('postState — posts, replies and clips', () => {
  it('indexes a substantial public post', () => {
    expect(postState(post(), user(), NOW)).toBe('index');
  });

  it('noindexes a short post with no media', () => {
    expect(postState(post({ content: 'ok' }), user(), NOW)).toBe('noindex');
  });

  it('indexes a short post that has a photo', () => {
    expect(postState(post({ content: 'ok', media: ['https://x/a.jpg'] }), user(), NOW)).toBe(
      'index',
    );
  });

  it('counts the 20-character threshold in graphemes', () => {
    // 19 Devanagari graphemes: under the line even though .length is far more.
    const hindi = 'क'.repeat(19);
    expect(graphemeLength(hindi)).toBe(19);
    expect(postState(post({ content: hindi }), user(), NOW)).toBe('noindex');
    expect(postState(post({ content: 'क'.repeat(20) }), user(), NOW)).toBe('index');
  });

  it('does not let a single emoji clear the threshold', () => {
    // .length would read 2 per emoji and 10 emoji as 20 "characters".
    expect(postState(post({ content: '😀'.repeat(10) }), user(), NOW)).toBe('noindex');
  });

  it('noindexes a clip with no media to make a poster from', () => {
    const clip = post({ media_type: 'video', media: [] });
    expect(isClip(clip)).toBe(true);
    expect(clipHasThumbnail(clip)).toBe(false);
    expect(postState(clip, user(), NOW)).toBe('noindex');
  });

  it('indexes a clip that has media', () => {
    expect(
      postState(post({ media_type: 'video', media: ['https://x/v.mp4'] }), user(), NOW),
    ).toBe('index');
  });

  it('noindexes a post by a bot or an opted-out author, but still serves it', () => {
    expect(postState(post(), user({ is_bot: 1 }), NOW)).toBe('noindex');
    expect(postState(post(), user({ search_visible: 0 }), NOW)).toBe('noindex');
  });

  it('404s a post by a private author', () => {
    // Not 403 and not a stub: it must not confirm the post exists.
    expect(postState(post(), user({ is_private: 1 }), NOW)).toBe('unavailable');
  });

  it.each([
    ['deactivated', { status: 'deactivated' }],
    ['pending deletion', { status: 'pending_deletion' }],
    ['deleted', { deleted_at: NOW }],
  ])('404s a post whose author is %s', (_label, over) => {
    expect(postState(post(), user(over), NOW)).toBe('unavailable');
  });

  it('410s a deleted post', () => {
    expect(postState(post({ deleted_at: NOW }), user(), NOW)).toBe('gone');
  });

  it('410s a deleted post even when the author is also gone', () => {
    // Deletion is checked first: the content is gone whoever is asking.
    expect(postState(post({ deleted_at: NOW }), user({ status: 'deactivated' }), NOW)).toBe(
      'gone',
    );
  });

  it('404s a scheduled post that has not published yet', () => {
    // 410 would wrongly claim it once existed publicly.
    const future = post({ scheduled_at: NOW + 60_000 });
    expect(isPublished(future, NOW)).toBe(false);
    expect(postState(future, user(), NOW)).toBe('unavailable');
  });

  it('indexes a scheduled post once its time has passed', () => {
    expect(postState(post({ scheduled_at: NOW - 1 }), user(), NOW)).toBe('index');
  });

  it('404s a club post', () => {
    // Club posts are club-only: every public surface in posts.routes.ts
    // filters club_id IS NULL. 404 rather than a stub, so it does not confirm
    // the post exists inside a club.
    expect(postState(post({ club_id: 'club-1' }), user(), NOW)).toBe('unavailable');
  });

  it('410s a deleted club post rather than hiding the deletion', () => {
    // Deletion is still checked first - the content is gone either way.
    expect(postState(post({ club_id: 'c1', deleted_at: NOW }), user(), NOW)).toBe('gone');
  });

  it('404s when the author row is missing', () => {
    expect(postState(post(), null, NOW)).toBe('unavailable');
  });

  it('treats a reply the same as a post', () => {
    expect(postState(post({ parent_id: 'p0' }), user(), NOW)).toBe('index');
    expect(postState(post({ parent_id: 'p0', content: 'ok' }), user(), NOW)).toBe('noindex');
  });
});

/** Section 4.3. */
describe('embedState — posts inside other pages', () => {
  it('embeds an eligible author in full', () => {
    expect(embedState(post(), user(), NOW)).toBe('full');
  });

  it('degrades a bot or opted-out author to a bare link', () => {
    // Visible to a logged-out visitor, so not "unavailable" — but its text
    // must not be rendered into a page we ask Google to index. This is what
    // stops an opt-out being undone by someone else's page quoting them.
    expect(embedState(post(), user({ is_bot: 1 }), NOW)).toBe('link');
    expect(embedState(post(), user({ search_visible: 0 }), NOW)).toBe('link');
  });

  it('keeps a short post embeddable in full', () => {
    // Thin content is a reason not to INDEX the post's own page, not a reason
    // to hide a reply.
    expect(embedState(post({ content: 'ok' }), user(), NOW)).toBe('full');
  });

  it.each([
    ['deleted', post({ deleted_at: NOW }), user()],
    ['by a private author', post(), user({ is_private: 1 })],
    ['by a deactivated author', post(), user({ status: 'deactivated' })],
    ['not yet published', post({ scheduled_at: NOW + 1 }), user()],
  ])('marks a post %s unavailable', (_label, p, u) => {
    expect(embedState(p, u, NOW)).toBe('unavailable');
  });

  it('marks a club post unavailable as an embed too', () => {
    // Otherwise a club post could be rendered in full as someone's reply or
    // quoted post, which is the leak the page-level 404 exists to prevent.
    expect(embedState(post({ club_id: 'c1' }), user(), NOW)).toBe('unavailable');
  });

  it('marks a missing post or author unavailable', () => {
    expect(embedState(null, user(), NOW)).toBe('unavailable');
    expect(embedState(post(), null, NOW)).toBe('unavailable');
  });
});

describe('ownPostEmbedState — the profile exception', () => {
  it("shows an opted-out owner's own posts in full on their own profile", () => {
    // The profile's robots value already covers them; opting out of SEARCH
    // must not hide someone's posts from their own page.
    expect(ownPostEmbedState(post(), user({ search_visible: 0 }), NOW)).toBe('full');
    expect(ownPostEmbedState(post(), user({ is_bot: 1 }), NOW)).toBe('full');
  });

  it('still hides a deleted or unpublished post', () => {
    expect(ownPostEmbedState(post({ deleted_at: NOW }), user(), NOW)).toBe('unavailable');
    expect(ownPostEmbedState(post({ scheduled_at: NOW + 1 }), user(), NOW)).toBe('unavailable');
  });
});

/** Section 4.4. */
describe('other pages', () => {
  it('indexes a hashtag with 3+ recent indexable posts', () => {
    expect(hashtagState(3)).toBe('index');
    expect(hashtagState(2)).toBe('noindex');
    expect(hashtagState(0)).toBe('noindex');
  });

  it('indexes an Opinions topic with 3+ opinions, unless the flag is off', () => {
    expect(opinionsTopicState(3, true)).toBe('index');
    expect(opinionsTopicState(2, true)).toBe('noindex');
    // SEO_INDEX_OPINIONS=false pulls the whole surface out of search.
    expect(opinionsTopicState(50, false)).toBe('noindex');
  });

  it('indexes a published tool and noindexes an unpublished one', () => {
    expect(toolState({ isPublished: true })).toBe('index');
    expect(toolState({ isPublished: false })).toBe('noindex');
    // No 410 case: `tools` has no deleted_at, so a removed tool is a deleted
    // row and is indistinguishable from one that never existed. It 404s.
  });

  it('indexes a category once it has a live tool', () => {
    expect(toolCategoryState(1)).toBe('index');
    expect(toolCategoryState(0)).toBe('noindex');
  });
});

describe('dropState (decision 2.7)', () => {
  it('is noindex, nofollow while live', () => {
    // nofollow too, not merely noindex: every link out of a Drop leads to more
    // ephemeral content.
    expect(dropState({ expires_at: NOW + 60_000 }, NOW)).toBe('noindex-nofollow');
    expect(robotsFor('noindex-nofollow')).toBe(ROBOTS['noindex-nofollow']);
  });

  it('is gone once expired', () => {
    // 410, not 404: it did exist, and 410 drops it from the index faster.
    expect(dropState({ expires_at: NOW }, NOW)).toBe('gone');
    expect(dropState({ expires_at: NOW - 1 }, NOW)).toBe('gone');
    expect(statusFor('gone')).toBe(410);
  });

  it('is never index, at any expiry', () => {
    for (const d of [NOW - 1e9, NOW, NOW + 1e9]) {
      expect(dropState({ expires_at: d }, NOW)).not.toBe('index');
    }
  });
});

describe('statusFor and robotsFor', () => {
  it('maps states to HTTP statuses', () => {
    expect(statusFor('index')).toBe(200);
    expect(statusFor('noindex')).toBe(200);
    expect(statusFor('noindex-nofollow')).toBe(200);
    expect(statusFor('unavailable')).toBe(404);
    expect(statusFor('gone')).toBe(410);
  });

  it('gives no robots value for 404 and 410', () => {
    expect(robotsFor('unavailable')).toBeNull();
    expect(robotsFor('gone')).toBeNull();
  });

  it('asks for a large image preview when indexing', () => {
    // Without max-image-preview:large, Google shows a thumbnail instead of a
    // proper image in results, which costs clicks on a visual feed.
    expect(robotsFor('index')).toBe(ROBOTS.index);
    expect(ROBOTS.index).toContain('max-image-preview:large');
  });
});

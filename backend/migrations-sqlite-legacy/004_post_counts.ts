import type { Migration } from './helpers.js';
import { addColumn } from './helpers.js';

/**
 * Denormalized engagement counts on posts, maintained by triggers on the
 * engagement tables. Backfills from existing rows, then installs triggers so
 * the feed reads O(1) columns instead of five COUNT(*) subqueries per page.
 */
export const m004PostCounts: Migration = {
  version: 4,
  name: 'post_denormalized_counts',
  up: (db) => {
    addColumn(db, 'posts', 'likes_count', 'INTEGER NOT NULL DEFAULT 0');
    addColumn(db, 'posts', 'reposts_count', 'INTEGER NOT NULL DEFAULT 0');
    addColumn(db, 'posts', 'replies_count', 'INTEGER NOT NULL DEFAULT 0');
    addColumn(db, 'posts', 'shares_count', 'INTEGER NOT NULL DEFAULT 0');
    addColumn(db, 'posts', 'impressions_count', 'INTEGER NOT NULL DEFAULT 0');

    // Backfill from current data.
    db.exec(`
      UPDATE posts SET
        likes_count       = (SELECT COUNT(*) FROM post_likes       WHERE post_id = posts.id),
        reposts_count     = (SELECT COUNT(*) FROM post_reposts     WHERE post_id = posts.id),
        replies_count     = (SELECT COUNT(*) FROM replies          WHERE post_id = posts.id),
        shares_count      = (SELECT COUNT(*) FROM post_shares      WHERE post_id = posts.id),
        impressions_count = (SELECT COUNT(*) FROM post_impressions WHERE post_id = posts.id);
    `);

    // Triggers keep the counts in sync. MAX(0, …) guards against underflow.
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS trg_post_likes_ai AFTER INSERT ON post_likes BEGIN
        UPDATE posts SET likes_count = likes_count + 1 WHERE id = NEW.post_id;
      END;
      CREATE TRIGGER IF NOT EXISTS trg_post_likes_ad AFTER DELETE ON post_likes BEGIN
        UPDATE posts SET likes_count = MAX(0, likes_count - 1) WHERE id = OLD.post_id;
      END;

      CREATE TRIGGER IF NOT EXISTS trg_post_reposts_ai AFTER INSERT ON post_reposts BEGIN
        UPDATE posts SET reposts_count = reposts_count + 1 WHERE id = NEW.post_id;
      END;
      CREATE TRIGGER IF NOT EXISTS trg_post_reposts_ad AFTER DELETE ON post_reposts BEGIN
        UPDATE posts SET reposts_count = MAX(0, reposts_count - 1) WHERE id = OLD.post_id;
      END;

      CREATE TRIGGER IF NOT EXISTS trg_replies_ai AFTER INSERT ON replies BEGIN
        UPDATE posts SET replies_count = replies_count + 1 WHERE id = NEW.post_id;
      END;
      CREATE TRIGGER IF NOT EXISTS trg_replies_ad AFTER DELETE ON replies BEGIN
        UPDATE posts SET replies_count = MAX(0, replies_count - 1) WHERE id = OLD.post_id;
      END;

      CREATE TRIGGER IF NOT EXISTS trg_post_shares_ai AFTER INSERT ON post_shares BEGIN
        UPDATE posts SET shares_count = shares_count + 1 WHERE id = NEW.post_id;
      END;
      CREATE TRIGGER IF NOT EXISTS trg_post_shares_ad AFTER DELETE ON post_shares BEGIN
        UPDATE posts SET shares_count = MAX(0, shares_count - 1) WHERE id = OLD.post_id;
      END;

      CREATE TRIGGER IF NOT EXISTS trg_post_impressions_ai AFTER INSERT ON post_impressions BEGIN
        UPDATE posts SET impressions_count = impressions_count + 1 WHERE id = NEW.post_id;
      END;
      CREATE TRIGGER IF NOT EXISTS trg_post_impressions_ad AFTER DELETE ON post_impressions BEGIN
        UPDATE posts SET impressions_count = MAX(0, impressions_count - 1) WHERE id = OLD.post_id;
      END;
    `);
  },
};

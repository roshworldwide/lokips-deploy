/**
 * Lokips — Search page API router (admin + public).
 *
 * Mount it inside your existing Express app:
 *     const searchRouter = require("./admin_api/router")(pool);
 *     app.use(searchRouter);
 *
 * Or run it standalone with server.js.
 *
 * ADMIN routes (need Authorization: Bearer <token>):
 *   GET    /admin/me                   -> verify token, returns { email }
 *   POST   /admin/hero-cards           -> create a card (goes live immediately,
 *                                         retires the card previously live in that slot)
 *   GET    /admin/hero-cards           -> last 50 cards, newest first
 *   GET    /admin/hero-cards/active    -> what is live right now, per slot
 *   DELETE /admin/hero-cards/:id       -> take a card down (sets expires_at = NOW())
 *
 * PUBLIC routes (used by the Lokips app):
 *   GET    /api/trending               -> { hero, list }
 *   GET    /api/news                   -> { heroes, features }
 *
 * ⚠ ADAPT: the /api/trending list query assumes posts(hashtag, created_at).
 *   Change column names to match the real Lokips posts table.
 */

const express = require("express");
const { requireAdmin } = require("./auth");
const { validateHeroCard } = require("./validate");

// Tiny in-memory rate limiter: 60 admin writes/min per admin email.
// Fine for a single instance. Use Redis if you run multiple instances.
function makeRateLimiter({ windowMs, max }) {
  const hits = new Map();
  return (req, res, next) => {
    const key = (req.admin && req.admin.email) || req.ip;
    const now = Date.now();
    const bucket = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (bucket.length >= max) {
      return res.status(429).json({ error: "rate_limited", message: "Too many requests — slow down" });
    }
    bucket.push(now);
    hits.set(key, bucket);
    next();
  };
}

module.exports = function buildRouter(pool) {
  const router = express.Router();
  const writeLimiter = makeRateLimiter({ windowMs: 60_000, max: 60 });

  // ---------------------------------------------------------------
  // ADMIN
  // ---------------------------------------------------------------

  router.get("/admin/me", requireAdmin, (req, res) => {
    res.json({ email: req.admin.email });
  });

  router.post("/admin/hero-cards", requireAdmin, writeLimiter, async (req, res) => {
    const result = validateHeroCard(req.body);
    if (!result.ok) {
      return res.status(400).json({ error: "validation_failed", details: result.errors });
    }
    const c = result.card;

    // One live card per slot: retire whatever is live in this slot, then insert.
    // Without this, an older card would silently come back when a newer one expires.
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `UPDATE curated_hero_cards
            SET expires_at = NOW()
          WHERE slot = $1 AND (expires_at IS NULL OR expires_at > NOW())`,
        [c.slot]
      );
      const { rows } = await client.query(
        `INSERT INTO curated_hero_cards
           (slot, kind, badge_label, badge_color, headline,
            hashtag, article_url, article_source, chips,
            post_count, cta_label, expires_at, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         RETURNING id, slot, created_at`,
        [
          c.slot, c.kind, c.badge_label, c.badge_color, c.headline,
          c.hashtag, c.article_url, c.article_source, c.chips,
          c.post_count, c.cta_label, c.expires_at,
          req.admin.email, // always the authenticated admin, never trust the client
        ]
      );
      await client.query("COMMIT");
      console.log(`[admin] ${req.admin.email} created card id=${rows[0].id} slot=${c.slot}`);
      res.status(201).json(rows[0]);
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      console.error("[admin] insert failed", err);
      res.status(500).json({ error: "db_error", message: "Could not save card" });
    } finally {
      client.release();
    }
  });

  router.get("/admin/hero-cards", requireAdmin, async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT id, slot, kind, badge_label, badge_color, headline, hashtag,
                article_url, article_source, chips, post_count, cta_label,
                expires_at, created_by, created_at
         FROM curated_hero_cards
         ORDER BY created_at DESC
         LIMIT 50`
      );
      res.json({ cards: rows });
    } catch (err) {
      console.error("[admin] list failed", err);
      res.status(500).json({ error: "db_error" });
    }
  });

  router.get("/admin/hero-cards/active", requireAdmin, async (req, res) => {
    try {
      const { rows } = await pool.query(`SELECT * FROM v_active_hero_cards ORDER BY slot`);
      res.json({ cards: rows });
    } catch (err) {
      console.error("[admin] active failed", err);
      res.status(500).json({ error: "db_error" });
    }
  });

  router.delete("/admin/hero-cards/:id", requireAdmin, writeLimiter, async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "bad_id" });
    }
    try {
      // Soft delete: keeps the row for history, removes it from v_active_hero_cards.
      const { rowCount } = await pool.query(
        `UPDATE curated_hero_cards SET expires_at = NOW() WHERE id = $1`,
        [id]
      );
      if (rowCount === 0) return res.status(404).json({ error: "not_found" });
      console.log(`[admin] ${req.admin.email} took down card id=${id}`);
      res.json({ ok: true, id });
    } catch (err) {
      console.error("[admin] delete failed", err);
      res.status(500).json({ error: "db_error" });
    }
  });

  // ---------------------------------------------------------------
  // PUBLIC (Lokips app)
  // ---------------------------------------------------------------

  router.get("/api/trending", async (req, res) => {
    try {
      const hero = await pool.query(
        `SELECT * FROM v_active_hero_cards WHERE slot = 'trending_hero'`
      );
      // ⚠ ADAPT column names to the real posts table
      const list = await pool.query(
        `SELECT p.hashtag,
                COUNT(*)::int            AS post_count,
                COALESCE(tc.category, 'General') AS category
         FROM posts p
         LEFT JOIN topic_categories tc ON tc.hashtag = p.hashtag
         WHERE p.created_at > NOW() - INTERVAL '24 hours'
           AND p.hashtag IS NOT NULL AND p.hashtag <> ''
         GROUP BY p.hashtag, tc.category
         ORDER BY post_count DESC
         LIMIT 10`
      );
      res.set("Cache-Control", "public, max-age=60");
      res.json({
        hero: hero.rows[0] || null,
        list: list.rows.map((r, i) => ({ rank: i + 1, ...r })),
      });
    } catch (err) {
      console.error("[api] trending failed", err);
      res.status(500).json({ error: "db_error" });
    }
  });

  router.get("/api/news", async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT * FROM v_active_hero_cards
         WHERE slot IN ('news_hero_1','news_hero_2',
                        'news_feature_1','news_feature_2','news_feature_3')
         ORDER BY slot`
      );
      res.set("Cache-Control", "public, max-age=60");
      res.json({
        heroes:   rows.filter((r) => r.slot.startsWith("news_hero_")),
        features: rows.filter((r) => r.slot.startsWith("news_feature_")),
        // User posts tagged #news come from the EXISTING Lokips feed endpoint.
        // The app renders them below the features. Nothing to change there.
      });
    } catch (err) {
      console.error("[api] news failed", err);
      res.status(500).json({ error: "db_error" });
    }
  });

  return router;
};

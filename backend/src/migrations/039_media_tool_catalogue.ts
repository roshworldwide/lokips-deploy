import bcrypt from 'bcryptjs';
import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Web Network media analysis fix guide (Bapu, 2026-09-12), problems 3 & 5.
 *
 * The FlipaClip re-test failed because the `tools` catalogue had no "2D
 * Animation" row at all, so matchTools() fell through to whatever category
 * DID match (audio tools) — see webNetworkMedia.ts. This seeds the missing
 * consumer-tier animation tools.
 *
 * They need a real owner (`tools.owner_id` is NOT NULL), so this also creates
 * one system account, "Lokips Official" (verified), instead of leaving
 * publisherName/Handle null — which is what rendered as "Unknown Publisher
 * @unknown" on the tool card.
 */
export const m039: Migration = {
  version: 39,
  name: 'media_tool_catalogue',
  async up(db: Db): Promise<void> {
    const OWNER_ID = 'usr_lokips_official';
    const now = Date.now();

    // `username`/`email` are separately UNIQUE from `id` — a live database can
    // already have a real user on 'lokips' (it did, and crash-looped every
    // boot: `ON CONFLICT (id)` doesn't catch a `users_username_key` hit, and
    // once that throws inside this migration's transaction every later
    // statement in the same tx — including recording schema_version — fails
    // too). Namespaced, not-human-guessable username/email + a BARE
    // `ON CONFLICT DO NOTHING` (matches any unique violation, not just `id`)
    // means this can never throw here again.
    const passwordHash = await bcrypt.hash(`no-login-${OWNER_ID}-${now}`, 10);
    await db
      .prepare(
        `INSERT INTO users (id, name, username, email, password_hash, bio, is_verified, is_onboarded, joined_date, created_at, updated_at)
         VALUES (?, 'Lokips Official', ?, ?, ?, 'Curated tools recommended by Web Network.', 1, 1, ?, ?, ?)
         ON CONFLICT DO NOTHING`,
      )
      .run(OWNER_ID, OWNER_ID, `${OWNER_ID}@system.lokips.internal`, passwordHash, new Date(now).toISOString().split('T')[0], now, now);

    // If the insert above was skipped for some other reason, there's no owner
    // to hang the catalogue tools off — skip seeding rather than throw an FK
    // violation (this data is a nice-to-have, never worth crash-looping boot).
    const owner = await db.prepare('SELECT id FROM users WHERE id = ?').get<{ id: string }>(OWNER_ID);
    if (!owner) return;

    const TOOLS: { name: string; tagline: string; category: string; website: string; priceInr: number }[] = [
      { name: 'FlipaClip', tagline: 'Frame-by-frame 2D animation app for phones. Free with premium tier.', category: '2D Animation', website: 'https://flipaclip.com', priceInr: 0 },
      { name: 'Rough Animator', tagline: 'Frame-by-frame animation app for iPad and desktop, professional-grade.', category: '2D Animation', website: 'https://roughanimator.com', priceInr: 499 },
      { name: 'Krita', tagline: 'Free open-source digital painting and 2D animation software.', category: '2D Animation', website: 'https://krita.org', priceInr: 0 },
      { name: 'Animaker', tagline: 'Web-based animation builder with drag-and-drop character library.', category: '2D Animation', website: 'https://animaker.com', priceInr: 0 },
      { name: 'Toonly', tagline: 'Drag-and-drop 2D animation tool designed for cartoon-style explainers.', category: '2D Animation', website: 'https://toonly.com', priceInr: 1999 },
      { name: 'OpenToonz', tagline: "Free professional 2D animation software used by Studio Ghibli.", category: '2D Animation', website: 'https://opentoonz.github.io', priceInr: 0 },
      { name: 'Adobe Animate', tagline: 'Industry-standard 2D animation software used by professional studios.', category: '2D Animation', website: 'https://www.adobe.com/products/animate.html', priceInr: 1675 },
      { name: 'Powtoon', tagline: 'Web-based animation platform for business explainers and social videos.', category: '2D Animation', website: 'https://powtoon.com', priceInr: 0 },
    ];

    const insertTool = db.prepare(
      `INSERT INTO tools (id, owner_id, name, slug, tagline, description, category, image_url, website_url, price_inr, is_published, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT (slug) DO NOTHING`,
    );
    for (const t of TOOLS) {
      const id = `tool_${t.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
      const slug = `${t.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-official`;
      const logo = `https://www.google.com/s2/favicons?domain=${new URL(t.website).hostname}&sz=256`;
      await insertTool.run(id, OWNER_ID, t.name, slug, t.tagline, t.tagline, t.category, logo, t.website, t.priceInr, now, now);
    }
  },
};

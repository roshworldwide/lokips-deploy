/**
 * Supabase cloud database seeder.
 * Run with: npm run seed
 *
 * Required env vars in .env:
 *   VITE_SUPABASE_URL              (already set)
 *   VITE_SUPABASE_ANON_KEY         (already set)
 *   SUPABASE_SERVICE_ROLE_KEY      <-- ADD THIS
 *      Get it from Supabase Dashboard -> Settings -> API -> service_role (secret).
 *      Treat it like a password; never commit to git, never ship to the browser.
 *
 * Two-client design:
 *   - anon client      : used for supabase.auth.signUp() so the on_auth_user_created
 *                        trigger fires naturally and populates public.users.
 *   - service-role client : bypasses RLS so we can bulk-insert posts/likes/follows/
 *                           clubs/replies on behalf of any user.
 */

import { createClient } from '@supabase/supabase-js';
import { faker } from '@faker-js/faker';

const url = process.env.VITE_SUPABASE_URL;
const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.error('❌  Missing required env vars in .env:');
  if (!url) console.error('    VITE_SUPABASE_URL');
  if (!anonKey) console.error('    VITE_SUPABASE_ANON_KEY');
  if (!serviceKey) {
    console.error('    SUPABASE_SERVICE_ROLE_KEY');
    console.error('    -> Get this from Supabase Dashboard -> Settings -> API -> service_role (secret).');
  }
  process.exit(1);
}

const anon = createClient(url, anonKey, { auth: { persistSession: false } });
const admin = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const SEED_PASSWORD = 'Lokips@2026';
const NUM_USERS = 50;
const NUM_POSTS = 200;
const NUM_CLUB_POSTS_EACH = 8;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ─── Domain content ─────────────────────────────────────────────────────────

const INDUSTRIES = [
  'Technology', 'Finance', 'Healthcare', 'Education', 'Design',
  'Marketing', 'Legal', 'Engineering', 'Product', 'Data Science',
  'DevOps', 'Consulting', 'Media', 'Sustainability', 'Cybersecurity',
];

const HASHTAG_POOLS: Record<string, string[]> = {
  Technology: ['#AI', '#MachineLearning', '#OpenSource', '#CloudComputing', '#DevTools', '#TypeScript', '#Golang'],
  Finance: ['#FinTech', '#Investing', '#Startup', '#VentureCapital', '#Crypto', '#FinancialPlanning'],
  Healthcare: ['#HealthTech', '#MedAI', '#Telemedicine', '#BioTech', '#MentalHealth'],
  Education: ['#EdTech', '#LearningInPublic', '#OnlineLearning', '#Pedagogy'],
  Design: ['#UIDesign', '#UXResearch', '#Figma', '#DesignSystems', '#ProductDesign'],
  Marketing: ['#GrowthHacking', '#ContentMarketing', '#SEO', '#B2BMarketing', '#BrandStrategy'],
  Legal: ['#LegalTech', '#IPLaw', '#StartupLaw', '#Compliance'],
  Engineering: ['#SystemDesign', '#DistributedSystems', '#Microservices', '#APIs'],
  'Data Science': ['#DataScience', '#MLOps', '#Analytics', '#Python', '#BigData'],
  DevOps: ['#DevOps', '#Kubernetes', '#CI_CD', '#InfraAsCode', '#SRE'],
  Consulting: ['#Strategy', '#Management', '#DigitalTransformation'],
  Media: ['#ContentCreation', '#Podcasting', '#Journalism', '#Storytelling'],
  Sustainability: ['#ClimateAction', '#GreenTech', '#Sustainability', '#ESG'],
  Cybersecurity: ['#AppSec', '#ZeroTrust', '#ThreatIntel', '#SIEM'],
  Product: ['#ProductManagement', '#Roadmap', '#UserResearch', '#Agile'],
};
const ALL_HASHTAGS = Object.values(HASHTAG_POOLS).flat();

const PROFESSIONS = [
  'Software Engineer', 'Product Manager', 'UX Designer', 'Data Scientist',
  'DevOps Engineer', 'Tech Lead', 'CTO', 'Founder', 'Growth Marketer',
  'Backend Engineer', 'Frontend Engineer', 'Machine Learning Engineer',
  'Security Researcher', 'Platform Engineer', 'Solutions Architect',
  'Principal Engineer', 'Engineering Manager', 'Staff Engineer', 'VP Engineering',
  'Head of Product',
];

const BIO_TEMPLATES = [
  (role: string, ind: string) => `${role} specialising in ${ind.toLowerCase()} innovation. Passionate about building products that scale. Open to collaboration.`,
  (role: string, ind: string) => `Building the future of ${ind.toLowerCase()}. ${role} with deep focus on execution, systems thinking, and clean code.`,
  (role: string) => `${role} · 8+ years turning complex problems into elegant solutions. I write about engineering culture and architecture.`,
  (role: string, ind: string) => `${role} at the intersection of ${ind.toLowerCase()} and AI. Previously at Google, Stripe, and two successful startups.`,
  (role: string, ind: string) => `${ind} ${role}. I ship code, mentor teams, and occasionally break prod (only on Fridays). Building in public.`,
  (role: string) => `${role} obsessed with developer experience and product velocity. If the DX isn't delightful, the product won't succeed.`,
  (role: string, ind: string) => `Founder & ${role}. Building tools for ${ind.toLowerCase()} professionals. Ex-FAANG. Angel investor.`,
];

const POST_TEMPLATES = [
  (tags: string[]) => `Hot take: most teams don't have a technical debt problem — they have a decision-making debt problem. The code is just evidence. ${tags.join(' ')}`,
  (tags: string[]) => `Unpopular opinion: documentation is a product. If you wouldn't ship a product without a spec, don't ship code without docs. ${tags.join(' ')}`,
  (tags: string[]) => `Three things I wish I knew earlier in my career:\n1. Clarity of communication > volume of work\n2. Saying "no" is a skill\n3. Your network compounds like interest\n\n${tags.join(' ')}`,
  (tags: string[]) => `The best engineers I've worked with share one trait: they make the people around them better. Not by being the smartest — by being the most intentional. ${tags.join(' ')}`,
  (tags: string[]) => `We rewrote our entire search infrastructure last quarter. Latency dropped by 70%. The lesson? Premature optimisation is overrated; delayed refactoring is underrated. ${tags.join(' ')}`,
  (tags: string[]) => `PSA: "move fast and break things" was never good engineering advice. It was a culture memo that got mistaken for system design. ${tags.join(' ')}`,
  (tags: string[]) => `Hiring managers: the best signal of a senior engineer isn't the problems they've solved — it's the problems they've prevented. Design your interviews accordingly. ${tags.join(' ')}`,
  (tags: string[]) => `We're at an inflection point in ${tags[0] ?? 'tech'}. The companies that win in the next 5 years won't just adopt new tools — they'll redesign their entire operating model around them.`,
  (tags: string[]) => `Reminder: a system that's 99.9% available is still down ~8.7 hours a year. Define your SLAs before you celebrate your uptime. ${tags.join(' ')}`,
  (tags: string[]) => `The hardest part of scaling a team from 5 → 50 engineers isn't the code. It's the invisible coordination overhead that grows quadratically with headcount. ${tags.join(' ')}`,
  (tags: string[]) => `A product that delights 1000 users deeply is worth more than one that mildly interests 1 million. Focus beats scale — until it doesn't. ${tags.join(' ')}`,
  (tags: string[]) => `Building with ${tags[0] ?? 'AI'} in 2026: the tooling has never been better; the judgment about what to build has never been more important. ${tags.slice(1).join(' ')}`,
  (tags: string[]) => `Code review is one of the highest-leverage activities in software engineering. It's mentorship, alignment, and quality assurance — all in one asynchronous interaction. ${tags.join(' ')}`,
  (tags: string[]) => `Observability isn't a feature — it's a prerequisite. You cannot operate what you cannot measure. Ship metrics before features. ${tags.join(' ')}`,
  (tags: string[]) => `The future of ${tags[0] ?? 'software'} is composable, verifiable, and collaborative. The teams building those primitives today will define the next decade. ${tags.slice(1).join(' ')}`,
];

const REPLY_TEMPLATES = [
  "Couldn't agree more. This is something my team has been wrestling with for months.",
  'Counterpoint: the constraint is usually org structure, not tooling. Fix the org first.',
  'This aged well. We went through exactly this transition last year — painful but necessary.',
  'The key insight here is often missed: velocity without direction is just churn.',
  "Great framing. I'd add that the same principle applies at the product level.",
  'Saved this. Sharing it in our next engineering retro.',
  'Experienced this firsthand at my previous company. The pattern is almost universal.',
  'Strong disagree on point 2 — in my experience the opposite tends to be true at scale.',
  'The part about decision-making debt resonates deeply. We called it "strategy drift."',
  'Worth reading alongside the paper on "software design decisions and technical longevity."',
  "We built exactly this. Happy to share learnings if it's useful to anyone here.",
  "The best engineers I've seen obsess over *why* before *how*. This captures it perfectly.",
];

const CLUBS_SEED = [
  { name: 'AI Builders Guild', slug: 'ai-builders-guild', description: 'Practitioners building production AI systems. Weekly threads on architecture, deployment, and what actually works in the real world.', category: 'Technology', tags: ['AI', 'MLOps', 'Production', 'LLMs'] },
  { name: 'Founder Frequency', slug: 'founder-frequency', description: 'Early-stage founders sharing unfiltered lessons from 0→1. No fluff, no growth-hacking myths — just honest accounts of building.', category: 'Business', tags: ['Startups', 'Founding', 'VentureCapital', 'Product'] },
  { name: 'Platform Engineering', slug: 'platform-engineering', description: 'Internal platform teams, infrastructure as product, and the art of making developers 10× more productive without sacrificing reliability.', category: 'Engineering', tags: ['DevOps', 'Kubernetes', 'InternalTools', 'SRE'] },
  { name: 'Design Systems Collective', slug: 'design-systems-collective', description: 'Designers and engineers co-creating scalable, accessible design systems. Token-first, component-driven, and built for collaboration.', category: 'Design', tags: ['DesignSystems', 'Accessibility', 'Figma', 'UIEngineering'] },
  { name: 'Data-Driven Product', slug: 'data-driven-product', description: 'Product managers and data scientists building measurement frameworks that actually inform decisions — not just confirm priors.', category: 'Product', tags: ['ProductAnalytics', 'Experimentation', 'DataScience', 'Metrics'] },
];

// ─── Helpers ────────────────────────────────────────────────────────────────

function pickOne<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}
function pickRandom<T>(arr: T[], n = 1): T[] {
  return [...arr].sort(() => Math.random() - 0.5).slice(0, n);
}
function randomHashtags(industry: string, count = 3): string[] {
  const pool = [...(HASHTAG_POOLS[industry] ?? []), ...ALL_HASHTAGS];
  return [...new Set(pool.sort(() => Math.random() - 0.5))].slice(0, count);
}
function generateBio(role: string, ind: string): string {
  return pickOne(BIO_TEMPLATES)(role, ind);
}
function generatePost(industry: string): { content: string; hashtags: string[] } {
  const tags = randomHashtags(industry, faker.number.int({ min: 2, max: 4 }));
  return { content: pickOne(POST_TEMPLATES)(tags), hashtags: tags };
}
function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 14)}`;
}
const NOW = Date.now();
function ts(offsetMs = 0): number {
  return NOW - Math.floor(Math.random() * offsetMs);
}
async function chunkInsert<T>(table: string, rows: T[], chunkSize = 200): Promise<void> {
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await admin.from(table).insert(chunk);
    if (error) throw new Error(`insert ${table} (chunk ${i}-${i + chunk.length}): ${error.message}`);
  }
}

// ─── Phases ─────────────────────────────────────────────────────────────────

async function wipe(): Promise<void> {
  console.log('🗑   Wiping all auth users (cascades to public.users + dependents)…');
  let deleted = 0;
  // Paginate through auth.users and delete each
  let page = 1;
  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`listUsers: ${error.message}`);
    if (!data.users.length) break;
    for (const u of data.users) {
      const { error: delErr } = await admin.auth.admin.deleteUser(u.id);
      if (delErr) console.warn(`   warn: failed to delete ${u.id}: ${delErr.message}`);
      else deleted++;
    }
    if (data.users.length < 1000) break;
    page++;
  }

  // Tables that don't FK to users (safety net)
  for (const t of ['support_callbacks', 'support_tickets', 'profile_views']) {
    await admin.from(t).delete().gte('id', 0).select('id', { count: 'exact', head: true });
  }
  console.log(`   Deleted ${deleted} auth users.`);
}

interface SeededUser {
  id: string;
  authId: string;
  username: string;
  email: string;
  industry: string;
  role: string;
}

async function seedUsers(): Promise<SeededUser[]> {
  console.log(`👤  Signing up ${NUM_USERS} users via supabase.auth.signUp()…`);
  const seen = new Set<string>();
  const users: SeededUser[] = [];

  for (let i = 0; i < NUM_USERS; i++) {
    const firstName = faker.person.firstName();
    const lastName = faker.person.lastName();
    const name = `${firstName} ${lastName}`;
    let username = `${firstName}_${lastName}_${i}`
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .slice(0, 24);
    while (seen.has(username)) username = `${username}_${faker.string.alphanumeric(3)}`;
    seen.add(username);

    const email = `lokips_seed_${i}_${faker.string.alphanumeric(6).toLowerCase()}@lokips.test`;
    const industry = pickOne(INDUSTRIES);
    const role = pickOne(PROFESSIONS);
    const type = i < 45 ? 'individual' : 'company';

    const { data, error } = await anon.auth.signUp({
      email,
      password: SEED_PASSWORD,
      options: { data: { name, username, type } },
    });
    if (error) {
      console.error(`   ❌  signUp failed for #${i} (${email}): ${error.message}`);
      throw error;
    }
    if (!data.user) throw new Error(`signUp #${i}: no user returned`);

    // Wait for the on_auth_user_created trigger to populate public.users.
    let row: { id: string } | null = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      const r = await admin.from('users').select('id').eq('auth_id', data.user.id).maybeSingle();
      if (r.data) {
        row = r.data as { id: string };
        break;
      }
      await sleep(150);
    }

    // Fallback: if the trigger didn't run (or silently logged a warning), create
    // the public.users row ourselves via service-role. Production frontend signups
    // would still rely on the trigger; this is just a seed-time safety net.
    if (!row) {
      const newId = `usr_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 14)}`;
      const { data: inserted, error: insErr } = await admin.from('users').insert({
        id: newId,
        auth_id: data.user.id,
        name,
        username,
        email,
        type,
        joined_date: new Date().toISOString().split('T')[0],
        created_at: Date.now(),
        updated_at: Date.now(),
      }).select('id').single();
      if (insErr) {
        throw new Error(`fallback insert into users failed for ${email}: ${insErr.message}`);
      }
      row = inserted as { id: string };
      if (i === 0) {
        console.log('   ⚠  Trigger did not populate public.users — falling back to manual insert.');
        console.log('       (See debug-trigger SQL in the seed instructions to diagnose.)');
      }
    }

    // Enrich the public.users row with profile data the trigger doesn't populate.
    await admin
      .from('users')
      .update({
        bio: generateBio(role, industry),
        tagline: `${role} · ${industry}`,
        industry,
        current_role_title: role,
        country: faker.location.country(),
        city: faker.location.city(),
        is_verified: faker.datatype.boolean({ probability: 0.3 }),
        open_to_work: i % 5 === 0,
        is_hiring: i % 7 === 0,
        subscription_tier: i < 5 ? 'bureaucrat' : i < 15 ? 'portfolio' : 'free',
        is_onboarded: true,
        updated_at: Date.now(),
      })
      .eq('id', row.id);

    users.push({ id: row.id, authId: data.user.id, username, email, industry, role });

    // Sign out the anon client so the next signUp doesn't operate under the previous session.
    await anon.auth.signOut();

    if ((i + 1) % 10 === 0) console.log(`   …${i + 1}/${NUM_USERS}`);

    // Small delay to be polite to the auth rate limiter.
    await sleep(150);
  }

  // Bulk-insert interests
  const interestRows: Array<{ user_id: string; interest: string }> = [];
  for (const u of users) {
    const interests = pickRandom(HASHTAG_POOLS[u.industry] ?? ALL_HASHTAGS, faker.number.int({ min: 2, max: 4 }));
    for (const interest of interests) {
      interestRows.push({ user_id: u.id, interest: interest.replace('#', '') });
    }
  }
  await admin.from('user_interests').upsert(interestRows, { onConflict: 'user_id,interest' });
  console.log(`   Created ${users.length} users with ${interestRows.length} interests.`);
  return users;
}

async function seedFollows(users: SeededUser[]): Promise<void> {
  console.log('👥  Seeding follows (each user follows 8–20 others)…');
  const rows: Array<{ follower_id: string; followed_id: string; created_at: number }> = [];
  for (const u of users) {
    const targets = pickRandom(
      users.filter((other) => other.id !== u.id),
      faker.number.int({ min: 8, max: 20 }),
    );
    for (const t of targets) {
      rows.push({ follower_id: u.id, followed_id: t.id, created_at: ts(60 * 24 * 60 * 60 * 1000) });
    }
  }
  // Use upsert in case of any duplicate follower_id+followed_id pairs.
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await admin.from('follows').upsert(rows.slice(i, i + 200), { onConflict: 'follower_id,followed_id' });
    if (error) throw error;
  }
  console.log(`   Inserted ${rows.length} follows.`);
}

async function seedPosts(users: SeededUser[]): Promise<string[]> {
  console.log(`📝  Seeding ${NUM_POSTS} posts…`);
  const rows: Array<{ id: string; user_id: string; content: string; hashtags_json: string[]; created_at: number }> = [];
  const postIds: string[] = [];
  for (let i = 0; i < NUM_POSTS; i++) {
    const u = pickOne(users);
    const { content, hashtags } = generatePost(u.industry);
    const id = makeId('pst');
    rows.push({
      id,
      user_id: u.id,
      content,
      hashtags_json: hashtags,
      created_at: ts(60 * 24 * 60 * 60 * 1000),
    });
    postIds.push(id);
  }
  await chunkInsert('posts', rows, 100);
  console.log(`   Inserted ${postIds.length} posts.`);
  return postIds;
}

async function seedLikes(postIds: string[], users: SeededUser[]): Promise<void> {
  console.log('❤️   Seeding post likes (triggers fan out notifications)…');
  const seen = new Set<string>();
  const rows: Array<{ post_id: string; user_id: string; created_at: number }> = [];
  for (const postId of postIds) {
    const likers = pickRandom(users, faker.number.int({ min: 3, max: 25 }));
    for (const u of likers) {
      const key = `${postId}|${u.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ post_id: postId, user_id: u.id, created_at: ts(30 * 24 * 60 * 60 * 1000) });
    }
  }
  // Inserts here cascade to the on_post_like_created trigger which writes notifications.
  await chunkInsert('post_likes', rows, 200);
  console.log(`   Inserted ${rows.length} likes (notification rows generated by trigger).`);
}

async function seedSaves(postIds: string[], users: SeededUser[]): Promise<void> {
  console.log('💾  Seeding post saves…');
  const seen = new Set<string>();
  const rows: Array<{ post_id: string; user_id: string; saved_at: number }> = [];
  for (const postId of pickRandom(postIds, Math.floor(postIds.length * 0.4))) {
    const savers = pickRandom(users, faker.number.int({ min: 1, max: 6 }));
    for (const u of savers) {
      const key = `${postId}|${u.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ post_id: postId, user_id: u.id, saved_at: ts(20 * 24 * 60 * 60 * 1000) });
    }
  }
  await chunkInsert('post_saves', rows, 200);
  console.log(`   Inserted ${rows.length} saves.`);
}

async function seedClubs(users: SeededUser[]): Promise<{ clubIds: string[]; categories: string[] }> {
  console.log(`🏛   Seeding ${CLUBS_SEED.length} clubs with members…`);
  const clubIds: string[] = [];
  const categories: string[] = [];
  for (let ci = 0; ci < CLUBS_SEED.length; ci++) {
    const c = CLUBS_SEED[ci];
    const owner = users[ci * 10 % users.length];
    const id = makeId('clb');
    const created_at = ts(60 * 24 * 60 * 60 * 1000);

    const { error } = await admin.from('clubs').insert({
      id,
      name: c.name,
      slug: c.slug,
      description: c.description,
      category: c.category,
      is_private: false,
      requires_approval: false,
      owner_id: owner.id,
      activity_level: 'high',
      is_verified: true,
      created_at,
    });
    if (error) throw error;

    // Owner as 'owner' role
    await admin.from('club_members').insert({
      club_id: id, user_id: owner.id, role: 'owner', status: 'active', joined_at: created_at,
    });

    // 8–18 other members
    const members = pickRandom(
      users.filter((u) => u.id !== owner.id),
      faker.number.int({ min: 8, max: 18 }),
    );
    await chunkInsert('club_members', members.map((m) => ({
      club_id: id, user_id: m.id, role: 'member', status: 'active',
      joined_at: ts(45 * 24 * 60 * 60 * 1000),
    })), 50);

    // Tags
    if (c.tags.length) {
      await admin.from('club_tags').upsert(
        c.tags.map((tag) => ({ club_id: id, tag })),
        { onConflict: 'club_id,tag' },
      );
    }

    clubIds.push(id);
    categories.push(c.category);
  }
  console.log(`   Inserted ${clubIds.length} clubs.`);
  return { clubIds, categories };
}

async function seedClubPosts(clubIds: string[], categories: string[]): Promise<string[]> {
  console.log('📰  Seeding club posts…');
  const rows: Array<{ id: string; user_id: string; club_id: string; content: string; hashtags_json: string[]; created_at: number }> = [];
  const postIds: string[] = [];
  for (let ci = 0; ci < clubIds.length; ci++) {
    const clubId = clubIds[ci];
    const category = categories[ci];

    // Get current active members of this club to draw authors from.
    const { data: memberRows, error } = await admin
      .from('club_members')
      .select('user_id')
      .eq('club_id', clubId)
      .eq('status', 'active');
    if (error) throw error;
    const members = (memberRows ?? []).map((r: { user_id: string }) => r.user_id);

    for (let p = 0; p < NUM_CLUB_POSTS_EACH; p++) {
      const userId = pickOne(members);
      const { content, hashtags } = generatePost(category);
      const id = makeId('pst');
      rows.push({
        id, user_id: userId, club_id: clubId, content, hashtags_json: hashtags,
        created_at: ts(30 * 24 * 60 * 60 * 1000),
      });
      postIds.push(id);
    }
  }
  await chunkInsert('posts', rows, 100);
  console.log(`   Inserted ${rows.length} club posts.`);
  return postIds;
}

async function seedReplies(postIds: string[], users: SeededUser[]): Promise<void> {
  console.log('💬  Seeding threaded replies (triggers fan out reply notifications)…');
  const topLevel: Array<{ id: string; post_id: string; parent_reply_id: null; user_id: string; content: string; mentioned_users_json: never[]; created_at: number }> = [];
  const topLevelIds: string[] = [];
  const postsWithReplies = pickRandom(postIds, Math.min(60, postIds.length));
  for (const postId of postsWithReplies) {
    const count = faker.number.int({ min: 1, max: 4 });
    for (let r = 0; r < count; r++) {
      const id = makeId('rpl');
      topLevel.push({
        id,
        post_id: postId,
        parent_reply_id: null,
        user_id: pickOne(users).id,
        content: pickOne(REPLY_TEMPLATES),
        mentioned_users_json: [],
        created_at: ts(20 * 24 * 60 * 60 * 1000),
      });
      topLevelIds.push(id);
    }
  }
  await chunkInsert('replies', topLevel, 100);

  // Fetch parent post_ids for the nested replies (we need them again to attach properly).
  const parentTargets = pickRandom(topLevel, Math.min(40, topLevel.length));
  const nested = parentTargets.map((parent) => ({
    id: makeId('rpl'),
    post_id: parent.post_id,
    parent_reply_id: parent.id,
    user_id: pickOne(users).id,
    content: pickOne(REPLY_TEMPLATES),
    mentioned_users_json: [] as never[],
    created_at: ts(10 * 24 * 60 * 60 * 1000),
  }));
  await chunkInsert('replies', nested, 100);

  // Like a sample of replies
  const likeRows: Array<{ reply_id: string; user_id: string; created_at: number }> = [];
  const seen = new Set<string>();
  for (const r of topLevel) {
    const likers = pickRandom(users, faker.number.int({ min: 0, max: 8 }));
    for (const u of likers) {
      const key = `${r.id}|${u.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      likeRows.push({ reply_id: r.id, user_id: u.id, created_at: ts(15 * 24 * 60 * 60 * 1000) });
    }
  }
  if (likeRows.length) await chunkInsert('reply_likes', likeRows, 200);
  console.log(`   Inserted ${topLevel.length} top-level + ${nested.length} nested replies, ${likeRows.length} reply likes.`);
}

// ─── Main ───────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const t0 = Date.now();
  console.log(`\n🌱  Seeding Supabase at ${url}\n`);

  await wipe();
  const users = await seedUsers();
  await seedFollows(users);
  const postIds = await seedPosts(users);
  await seedLikes(postIds, users);
  await seedSaves(postIds, users);
  const { clubIds, categories } = await seedClubs(users);
  await seedClubPosts(clubIds, categories);
  await seedReplies(postIds, users);

  // Final counts
  const counts: Record<string, number> = {};
  for (const t of ['users', 'posts', 'follows', 'post_likes', 'replies', 'clubs', 'club_members', 'notifications']) {
    const { count } = await admin.from(t).select('*', { count: 'exact', head: true });
    counts[t] = count ?? 0;
  }

  console.log('\n✅  Seed complete.');
  console.log(`   Took ${((Date.now() - t0) / 1000).toFixed(1)}s\n`);
  console.log(`   users         : ${counts.users}`);
  console.log(`   posts         : ${counts.posts}`);
  console.log(`   follows       : ${counts.follows}`);
  console.log(`   post_likes    : ${counts.post_likes}`);
  console.log(`   replies       : ${counts.replies}`);
  console.log(`   clubs         : ${counts.clubs}`);
  console.log(`   club_members  : ${counts.club_members}`);
  console.log(`   notifications : ${counts.notifications}  (auto-generated by triggers)\n`);
  console.log(`   Login with any seed user — password: ${SEED_PASSWORD}`);
  console.log('   Sample emails follow the pattern lokips_seed_<i>_<random>@lokips.test\n');
}

main().catch((err) => {
  console.error('\n❌  Seed failed:');
  console.error(err);
  process.exit(1);
});

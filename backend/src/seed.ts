/**
 * Lokips Database Seeder
 * Usage: npm run seed
 *
 * Wipes all seeded data and populates the database with:
 *   - 50 realistic users with hashed passwords
 *   - 200 posts spread across users with hashtags
 *   - 5 active clubs with members
 *   - Interlocking follows, likes, replies
 */

import { faker } from '@faker-js/faker';
import bcrypt from 'bcryptjs';
import { getDb } from './db.js';
import { makeId } from './lib/paginate.js';

const SEED_PASSWORD = 'Lokips@2026';
const HASH = await bcrypt.hash(SEED_PASSWORD, 10);
const NOW = Date.now();

// ─── Helpers ──────────────────────────────────────────────────────────────────

function ts(offsetMs = 0): number {
  return NOW - Math.floor(Math.random() * offsetMs);
}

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

function randomHashtags(industry: string, count = 3): string[] {
  const pool = [...(HASHTAG_POOLS[industry] ?? []), ...ALL_HASHTAGS];
  const shuffled = pool.sort(() => Math.random() - 0.5);
  return [...new Set(shuffled)].slice(0, count);
}

function pickRandom<T>(arr: T[], n = 1): T[] {
  const shuffled = [...arr].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, n);
}

function pickOne<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

// ─── Users ────────────────────────────────────────────────────────────────────

const PROFESSIONS = [
  'Software Engineer', 'Product Manager', 'UX Designer', 'Data Scientist',
  'DevOps Engineer', 'Tech Lead', 'CTO', 'Founder', 'Growth Marketer',
  'Backend Engineer', 'Frontend Engineer', 'Machine Learning Engineer',
  'Security Researcher', 'Platform Engineer', 'Solutions Architect',
  'Principal Engineer', 'Engineering Manager', 'Staff Engineer', 'VP Engineering',
  'Head of Product',
];

const BIO_TEMPLATES = [
  (role: string, industry: string) =>
    `${role} specialising in ${industry.toLowerCase()} innovation. Passionate about building products that scale. Open to collaboration.`,
  (role: string, industry: string) =>
    `Building the future of ${industry.toLowerCase()}. ${role} with a deep focus on execution, systems thinking, and clean code.`,
  (role: string, _: string) =>
    `${role} · 8+ years turning complex problems into elegant solutions. I write about engineering culture and architecture.`,
  (role: string, industry: string) =>
    `${role} at the intersection of ${industry.toLowerCase()} and AI. Previously at Google, Stripe, and two successful startups.`,
  (role: string, industry: string) =>
    `${industry} ${role}. I ship code, mentor teams, and occasionally break prod (only on Fridays). Building in public.`,
  (role: string, _: string) =>
    `${role} obsessed with developer experience and product velocity. If the DX isn't delightful, the product won't succeed.`,
  (role: string, industry: string) =>
    `Founder & ${role}. Building tools for ${industry.toLowerCase()} professionals. Ex-FAANG. Angel investor.`,
];

function generateBio(role: string, industry: string): string {
  return pickOne(BIO_TEMPLATES)(role, industry);
}

// ─── Posts ────────────────────────────────────────────────────────────────────

const POST_TEMPLATES = [
  (tags: string[]) =>
    `Hot take: most teams don't have a technical debt problem — they have a decision-making debt problem. The code is just evidence. ${tags.join(' ')}`,
  (tags: string[]) =>
    `Unpopular opinion: documentation is a product. If you wouldn't ship a product without a spec, don't ship code without docs. ${tags.join(' ')}`,
  (tags: string[]) =>
    `Three things I wish I knew earlier in my career:\n1. Clarity of communication > volume of work\n2. Saying "no" is a skill\n3. Your network compounds like interest\n\n${tags.join(' ')}`,
  (tags: string[]) =>
    `The best engineers I've worked with share one trait: they make the people around them better. Not by being the smartest — by being the most intentional. ${tags.join(' ')}`,
  (tags: string[]) =>
    `We rewrote our entire search infrastructure last quarter. Latency dropped by 70%. The lesson? Premature optimisation is overrated; delayed refactoring is underrated. ${tags.join(' ')}`,
  (tags: string[]) =>
    `PSA: "move fast and break things" was never good engineering advice. It was a culture memo that got mistaken for system design. ${tags.join(' ')}`,
  (tags: string[]) =>
    `Hiring managers: the best signal of a senior engineer isn't the problems they've solved — it's the problems they've prevented. Design your interviews accordingly. ${tags.join(' ')}`,
  (tags: string[]) =>
    `We're at an inflection point in ${tags[0] ?? 'tech'}. The companies that win in the next 5 years won't just adopt new tools — they'll redesign their entire operating model around them.`,
  (tags: string[]) =>
    `Reminder: a system that's 99.9% available is still down ~8.7 hours a year. Define your SLAs before you celebrate your uptime. ${tags.join(' ')}`,
  (tags: string[]) =>
    `The hardest part of scaling a team from 5 → 50 engineers isn't the code. It's the invisible coordination overhead that grows quadratically with headcount. ${tags.join(' ')}`,
  (tags: string[]) =>
    `A product that delights 1000 users deeply is worth more than one that mildly interests 1 million. Focus beats scale — until it doesn't. ${tags.join(' ')}`,
  (tags: string[]) =>
    `Building with ${tags[0] ?? 'AI'} in 2026: the tooling has never been better; the judgment about what to build has never been more important. ${tags.slice(1).join(' ')}`,
  (tags: string[]) =>
    `Code review is one of the highest-leverage activities in software engineering. It's mentorship, alignment, and quality assurance — all in one asynchronous interaction. ${tags.join(' ')}`,
  (tags: string[]) =>
    `Observability isn't a feature — it's a prerequisite. You cannot operate what you cannot measure. Ship metrics before features. ${tags.join(' ')}`,
  (tags: string[]) =>
    `The future of ${tags[0] ?? 'software'} is composable, verifiable, and collaborative. The teams building those primitives today will define the next decade. ${tags.slice(1).join(' ')}`,
];

function generatePost(industry: string): { content: string; hashtags: string[] } {
  const tags = randomHashtags(industry, faker.number.int({ min: 2, max: 4 }));
  const template = pickOne(POST_TEMPLATES);
  return { content: template(tags), hashtags: tags };
}

// ─── Reply templates ──────────────────────────────────────────────────────────

const REPLY_TEMPLATES = [
  'Couldn\'t agree more. This is something my team has been wrestling with for months.',
  'Counterpoint: the constraint is usually org structure, not tooling. Fix the org first.',
  'This aged well. We went through exactly this transition last year — painful but necessary.',
  'The key insight here is often missed: velocity without direction is just churn.',
  'Great framing. I\'d add that the same principle applies at the product level.',
  'Saved this. Sharing it in our next engineering retro.',
  'Experienced this firsthand at my previous company. The pattern is almost universal.',
  'Strong disagree on point 2 — in my experience the opposite tends to be true at scale.',
  'The part about decision-making debt resonates deeply. We called it "strategy drift."',
  'Worth reading alongside the paper on "software design decisions and technical longevity."',
  'We built exactly this. Happy to share learnings if it\'s useful to anyone here.',
  'The best engineers I\'ve seen obsess over *why* before *how*. This captures it perfectly.',
];

// ─── Club metadata ────────────────────────────────────────────────────────────

const CLUBS_SEED = [
  {
    name: 'AI Builders Guild',
    slug: 'ai-builders-guild',
    description: 'Practitioners building production AI systems. Weekly threads on architecture, deployment, and what actually works in the real world.',
    category: 'Technology',
    tags: ['AI', 'MLOps', 'Production', 'LLMs'],
  },
  {
    name: 'Founder Frequency',
    slug: 'founder-frequency',
    description: 'Early-stage founders sharing unfiltered lessons from 0→1. No fluff, no growth-hacking myths — just honest accounts of building.',
    category: 'Business',
    tags: ['Startups', 'Founding', 'VentureCapital', 'Product'],
  },
  {
    name: 'Platform Engineering',
    slug: 'platform-engineering',
    description: 'Internal platform teams, infrastructure as product, and the art of making developers 10× more productive without sacrificing reliability.',
    category: 'Engineering',
    tags: ['DevOps', 'Kubernetes', 'InternalTools', 'SRE'],
  },
  {
    name: 'Design Systems Collective',
    slug: 'design-systems-collective',
    description: 'Designers and engineers co-creating scalable, accessible design systems. Token-first, component-driven, and built for collaboration.',
    category: 'Design',
    tags: ['DesignSystems', 'Accessibility', 'Figma', 'UIEngineering'],
  },
  {
    name: 'Data-Driven Product',
    slug: 'data-driven-product',
    description: 'Product managers and data scientists building measurement frameworks that actually inform decisions — not just confirm priors.',
    category: 'Product',
    tags: ['ProductAnalytics', 'Experimentation', 'DataScience', 'Metrics'],
  },
];

// ─── Main seed function ───────────────────────────────────────────────────────

async function seed() {
  const db = getDb();

  console.log('🗑  Wiping previous seed data…');

  db.transaction(() => {
    // Cascade-safe deletion order
    db.exec(`
      DELETE FROM job_applications;
      DELETE FROM ad_events;
      DELETE FROM ad_campaigns;
      DELETE FROM payouts;
      DELETE FROM banking_details;
      DELETE FROM innovation_saves;
      DELETE FROM innovation_ideas;
      DELETE FROM support_callbacks;
      DELETE FROM support_tickets;
      DELETE FROM profile_views;
      DELETE FROM post_impressions;
      DELETE FROM post_shares;
      DELETE FROM post_reposts;
      DELETE FROM post_saves;
      DELETE FROM post_likes;
      DELETE FROM reply_reposts;
      DELETE FROM reply_likes;
      DELETE FROM replies;
      DELETE FROM tool_collaboration_requests;
      DELETE FROM tool_reports;
      DELETE FROM tool_comments;
      DELETE FROM tool_saves;
      DELETE FROM tool_likes;
      DELETE FROM tool_tags;
      DELETE FROM tools;
      DELETE FROM jobs;
      DELETE FROM job_credits;
      DELETE FROM companies;
      DELETE FROM club_post_reports;
      DELETE FROM club_tags;
      DELETE FROM club_members;
      DELETE FROM clubs;
      DELETE FROM messages;
      DELETE FROM conversation_participants;
      DELETE FROM conversations;
      DELETE FROM notifications;
      DELETE FROM posts;
      DELETE FROM follows;
      DELETE FROM user_interests;
      DELETE FROM password_resets;
      DELETE FROM email_verifications;
      DELETE FROM users;
      DELETE FROM schema_version;
    `);
    db.prepare('INSERT OR REPLACE INTO schema_version (version, applied_at) VALUES (1, ?)').run(Date.now());
  })();

  console.log('👤  Seeding 50 users…');

  const userIds: string[] = [];
  const usernames: string[] = [];

  const insertUser = db.prepare(`
    INSERT INTO users (
      id, name, username, email, password_hash, bio,
      type, is_verified, is_onboarded, allow_messages,
      email_verified, joined_date, created_at, updated_at,
      tagline, industry, current_role, country, city,
      open_to_work, is_hiring, subscription_tier
    ) VALUES (
      @id, @name, @username, @email, @password_hash, @bio,
      @type, @is_verified, 1, 1,
      1, @joined_date, @created_at, @created_at,
      @tagline, @industry, @current_role, @country, @city,
      @open_to_work, @is_hiring, @subscription_tier
    )
  `);

  const insertInterest = db.prepare(
    'INSERT OR IGNORE INTO user_interests (user_id, interest) VALUES (?, ?)',
  );

  db.transaction(() => {
    // Stable QA account — deterministic creds for the iOS review loop + UI test.
    // created_at = NOW so hoursSinceSignup < 24 → no phone-verify gate; the
    // INSERT already sets is_onboarded = 1, so this user lands straight on the feed.
    const qaId = makeId('usr');
    insertUser.run({
      id: qaId,
      name: 'QA Reviewer',
      username: 'qa_reviewer',
      email: 'qa@lokips.dev',
      password_hash: HASH,
      bio: 'Walking every screen so launch day is smooth.',
      type: 'individual',
      is_verified: 1,
      joined_date: new Date(NOW).toISOString().split('T')[0],
      created_at: NOW,
      tagline: 'Quality Assurance · Product',
      industry: 'Technology',
      current_role: 'QA Engineer',
      country: 'India',
      city: 'Bengaluru',
      open_to_work: 0,
      is_hiring: 0,
      subscription_tier: 'free',
    });
    usernames.push('qa_reviewer');
    userIds.push(qaId);

    for (let i = 0; i < 50; i++) {
      const id = makeId('usr');
      const industry = pickOne(INDUSTRIES);
      const role = pickOne(PROFESSIONS);
      const firstName = faker.person.firstName();
      const lastName = faker.person.lastName();
      const name = `${firstName} ${lastName}`;
      // Deterministic but unique usernames
      let username = faker.internet
        .username({ firstName, lastName })
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_')
        .slice(0, 24);
      if (usernames.includes(username)) username = `${username}_${i}`;
      usernames.push(username);

      const createdAt = ts(90 * 24 * 60 * 60 * 1000); // up to 90 days ago

      insertUser.run({
        id,
        name,
        username,
        email: faker.internet.email({ firstName, lastName }).toLowerCase(),
        password_hash: HASH,
        bio: generateBio(role, industry),
        type: i < 45 ? 'individual' : 'company',
        is_verified: faker.datatype.boolean({ probability: 0.3 }) ? 1 : 0,
        joined_date: new Date(createdAt).toISOString().split('T')[0],
        created_at: createdAt,
        tagline: `${role} · ${industry}`,
        industry,
        current_role: role,
        country: faker.location.country(),
        city: faker.location.city(),
        open_to_work: i % 5 === 0 ? 1 : 0,
        is_hiring: i % 7 === 0 ? 1 : 0,
        subscription_tier: i < 5 ? 'bureaucrat' : i < 15 ? 'portfolio' : 'free',
      });

      // Add 2–4 interests per user
      const interests = pickRandom(HASHTAG_POOLS[industry] ?? ALL_HASHTAGS, faker.number.int({ min: 2, max: 4 }));
      for (const interest of interests) {
        insertInterest.run(id, interest.replace('#', ''));
      }

      userIds.push(id);
    }
  })();

  console.log('👥  Seeding follows (each user follows 8–20 others)…');

  const insertFollow = db.prepare(`
    INSERT OR IGNORE INTO follows (follower_id, followed_id, created_at) VALUES (?, ?, ?)
  `);

  db.transaction(() => {
    for (const followerId of userIds) {
      const targets = pickRandom(
        userIds.filter(id => id !== followerId),
        faker.number.int({ min: 8, max: 20 }),
      );
      for (const followedId of targets) {
        insertFollow.run(followerId, followedId, ts(60 * 24 * 60 * 60 * 1000));
      }
    }
  })();

  console.log('📝  Seeding 200 posts…');

  const postIds: string[] = [];
  const postUserIds: string[] = [];

  const insertPost = db.prepare(`
    INSERT INTO posts (
      id, user_id, content, media_json, hashtags_json,
      is_thread_head, reply_permission, created_at
    ) VALUES (
      @id, @user_id, @content, '[]', @hashtags_json,
      1, 'everyone', @created_at
    )
  `);

  db.transaction(() => {
    for (let i = 0; i < 200; i++) {
      const userId = pickOne(userIds);
      const userRow = db.prepare('SELECT industry FROM users WHERE id = ?').get(userId) as { industry: string };
      const { content, hashtags } = generatePost(userRow?.industry ?? 'Technology');
      const id = makeId('pst');
      const createdAt = ts(60 * 24 * 60 * 60 * 1000);

      insertPost.run({
        id,
        user_id: userId,
        content,
        hashtags_json: JSON.stringify(hashtags),
        created_at: createdAt,
      });

      postIds.push(id);
      postUserIds.push(userId);
    }
  })();

  console.log('❤️  Seeding post likes…');

  const insertLike = db.prepare(
    'INSERT OR IGNORE INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)',
  );

  db.transaction(() => {
    for (const postId of postIds) {
      const likers = pickRandom(userIds, faker.number.int({ min: 3, max: 25 }));
      for (const userId of likers) {
        insertLike.run(postId, userId, ts(30 * 24 * 60 * 60 * 1000));
      }
    }
  })();

  console.log('💬  Seeding threaded replies…');

  const insertReply = db.prepare(`
    INSERT INTO replies (
      id, post_id, parent_reply_id, user_id, content,
      mentioned_users_json, created_at
    ) VALUES (?, ?, ?, ?, ?, '[]', ?)
  `);

  const insertReplyLike = db.prepare(
    'INSERT OR IGNORE INTO reply_likes (reply_id, user_id, created_at) VALUES (?, ?, ?)',
  );

  db.transaction(() => {
    // Seed ~100 top-level replies across posts, then ~40 nested replies
    const postsWithReplies = pickRandom(postIds, 60);
    const topLevelReplyIds: string[] = [];

    for (const postId of postsWithReplies) {
      const replyCount = faker.number.int({ min: 1, max: 4 });
      for (let r = 0; r < replyCount; r++) {
        const replyId = makeId('rpl');
        const replyUserId = pickOne(userIds);
        const content = pickOne(REPLY_TEMPLATES);
        const createdAt = ts(20 * 24 * 60 * 60 * 1000);

        insertReply.run(replyId, postId, null, replyUserId, content, createdAt);
        topLevelReplyIds.push(replyId);

        // Like some replies
        const likers = pickRandom(userIds, faker.number.int({ min: 0, max: 8 }));
        for (const lu of likers) {
          insertReplyLike.run(replyId, lu, ts(15 * 24 * 60 * 60 * 1000));
        }
      }
    }

    // Nested replies (threads)
    const nestedTargets = pickRandom(topLevelReplyIds, 40);
    for (const parentId of nestedTargets) {
      const parentRow = db.prepare('SELECT post_id FROM replies WHERE id = ?').get(parentId) as { post_id: string };
      if (!parentRow) continue;
      const replyId = makeId('rpl');
      const replyUserId = pickOne(userIds);
      insertReply.run(
        replyId, parentRow.post_id, parentId, replyUserId,
        pickOne(REPLY_TEMPLATES),
        ts(10 * 24 * 60 * 60 * 1000),
      );
    }
  })();

  console.log('🏛  Seeding 5 clubs…');

  const clubIds: string[] = [];

  const insertClub = db.prepare(`
    INSERT INTO clubs (
      id, name, slug, description, category,
      is_private, requires_approval, owner_id,
      activity_level, is_verified, created_at
    ) VALUES (
      @id, @name, @slug, @description, @category,
      0, 0, @owner_id, 'high', 1, @created_at
    )
  `);

  const insertClubMember = db.prepare(`
    INSERT OR IGNORE INTO club_members (club_id, user_id, role, status, joined_at)
    VALUES (?, ?, ?, 'active', ?)
  `);

  const insertClubTag = db.prepare(
    'INSERT OR IGNORE INTO club_tags (club_id, tag) VALUES (?, ?)',
  );

  db.transaction(() => {
    for (let ci = 0; ci < CLUBS_SEED.length; ci++) {
      const clubData = CLUBS_SEED[ci];
      const id = makeId('clb');
      const ownerId = userIds[ci * 10]; // spread owners across user pool
      const createdAt = ts(60 * 24 * 60 * 60 * 1000);

      insertClub.run({
        id,
        name: clubData.name,
        slug: clubData.slug,
        description: clubData.description,
        category: clubData.category,
        owner_id: ownerId,
        created_at: createdAt,
      });

      // Owner as admin
      insertClubMember.run(id, ownerId, 'owner', createdAt);

      // 8–18 members per club
      const members = pickRandom(
        userIds.filter(uid => uid !== ownerId),
        faker.number.int({ min: 8, max: 18 }),
      );
      for (const memberId of members) {
        insertClubMember.run(id, memberId, 'member', ts(45 * 24 * 60 * 60 * 1000));
      }

      // Tags
      for (const tag of clubData.tags) {
        insertClubTag.run(id, tag);
      }

      clubIds.push(id);
    }
  })();

  // ─── Club posts ────────────────────────────────────────────────────────────

  console.log('📰  Seeding club posts…');

  db.transaction(() => {
    for (let ci = 0; ci < clubIds.length; ci++) {
      const clubId = clubIds[ci];
      const memberRows = db.prepare(
        "SELECT user_id FROM club_members WHERE club_id = ? AND status = 'active'",
      ).all(clubId) as { user_id: string }[];
      const memberUserIds = memberRows.map(r => r.user_id);
      const category = CLUBS_SEED[ci].category;

      for (let p = 0; p < 8; p++) {
        const postUserId = pickOne(memberUserIds);
        const { content, hashtags } = generatePost(category);
        const postId = makeId('pst');
        insertPost.run({
          id: postId,
          user_id: postUserId,
          content,
          hashtags_json: JSON.stringify(hashtags),
          created_at: ts(30 * 24 * 60 * 60 * 1000),
        });
        // Update post with club_id
        db.prepare('UPDATE posts SET club_id = ? WHERE id = ?').run(clubId, postId);
        postIds.push(postId);
        postUserIds.push(postUserId);
      }
    }
  })();

  console.log('💾  Seeding post saves…');

  const insertSave = db.prepare(
    'INSERT OR IGNORE INTO post_saves (post_id, user_id, saved_at) VALUES (?, ?, ?)',
  );

  db.transaction(() => {
    for (const postId of pickRandom(postIds, 80)) {
      const savers = pickRandom(userIds, faker.number.int({ min: 1, max: 6 }));
      for (const uid of savers) {
        insertSave.run(postId, uid, ts(20 * 24 * 60 * 60 * 1000));
      }
    }
  })();

  // ─── Jobs ────────────────────────────────────────────────────────────────
  console.log('💼  Seeding jobs…');

  const JOB_TITLES = [
    'Senior Software Engineer', 'Full-Stack Engineer', 'Backend Engineer (Node.js)',
    'Frontend Engineer (React)', 'Platform Engineer', 'DevOps Engineer',
    'ML Research Engineer', 'Applied ML Engineer', 'Data Scientist',
    'Product Manager', 'Senior Product Designer', 'Engineering Manager',
    'Technical Lead', 'Staff Engineer', 'Solutions Architect',
    'Cloud Engineer (AWS)', 'Site Reliability Engineer', 'Mobile Engineer (iOS)',
    'Mobile Engineer (Android)', 'Security Engineer',
  ];
  const COMPANIES = [
    'Stripe India', 'Razorpay', 'Zomato', 'Swiggy', 'Flipkart', 'Cred',
    'Postman', 'Freshworks', 'Zerodha', 'Atlan', 'Hasura', 'BrowserStack',
    'Glean', 'Rippling', 'Ramp', 'Linear', 'Vercel', 'Anthropic',
    'Lokips', 'Loom',
  ];
  const LOCATIONS = [
    'Bengaluru, India', 'Hyderabad, India', 'Mumbai, India', 'Delhi NCR, India',
    'Pune, India', 'Chennai, India', 'Remote (India)', 'Remote (Global)',
    'San Francisco, CA', 'New York, NY', 'London, UK', 'Singapore',
  ];
  const SALARIES = [
    '₹18-28L/yr', '₹25-40L/yr', '₹35-55L/yr', '₹50-80L/yr', '₹70L-1.2Cr/yr',
    '$120k-180k/yr', '$150k-220k/yr', '$180k-260k/yr',
  ];
  const EXPERIENCE = ['1-3 years', '3-5 years', '5-8 years', '8+ years', 'Senior (8+)'];
  const MODES = ['remote', 'hybrid', 'onsite'];
  const TYPES = ['full_time', 'part_time', 'contract', 'internship'];

  const insertJob = db.prepare(`
    INSERT INTO jobs (
      id, publisher_id, title, company, location, mode, type, salary, experience,
      skills_json, tags_json, description, is_hot, hot_until, created_at
    ) VALUES (
      @id, @publisher_id, @title, @company, @location, @mode, @type, @salary, @experience,
      @skills, @tags, @description, @is_hot, @hot_until, @created_at
    )
  `);

  const NUM_JOBS = 30;
  db.transaction(() => {
    for (let i = 0; i < NUM_JOBS; i++) {
      const publisher = pickOne(userIds);
      const isHot = faker.datatype.boolean({ probability: 0.25 });
      const createdAt = ts(30 * 24 * 60 * 60 * 1000);
      const skills = pickRandom(
        ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'Python', 'Go', 'AWS', 'Docker', 'Kubernetes', 'Rust', 'GraphQL', 'Redis'],
        faker.number.int({ min: 3, max: 6 }),
      );
      insertJob.run({
        id: makeId('job'),
        publisher_id: publisher,
        title: pickOne(JOB_TITLES),
        company: pickOne(COMPANIES),
        location: pickOne(LOCATIONS),
        mode: pickOne(MODES),
        type: pickOne(TYPES),
        salary: pickOne(SALARIES),
        experience: pickOne(EXPERIENCE),
        skills: JSON.stringify(skills),
        tags: JSON.stringify(pickRandom(['Engineering', 'Product', 'Design', 'Data', 'AI', 'Infrastructure'], 2)),
        description: `We're hiring an experienced engineer to ship reliable, well-tested code. You'll work cross-functionally with product, design, and ops to ship features that real users depend on. Strong background in modern web stacks expected. Hybrid-friendly, async-first culture.`,
        is_hot: isHot ? 1 : 0,
        hot_until: isHot ? createdAt + 7 * 24 * 60 * 60 * 1000 : null,
        created_at: createdAt,
      });
    }
  })();

  // ─── Tools (the Marketplace surface) ───────────────────────────────────────
  console.log('🧰  Seeding tools…');
  const TOOL_SEED = [
    { name: 'PixelForge AI', category: 'Design', tagline: 'Generate production-ready UI mockups from a prompt.', price: 0 },
    { name: 'QueryPilot', category: 'Data Science', tagline: 'Natural-language SQL for your warehouse.', price: 499 },
    { name: 'DeployBot', category: 'DevOps', tagline: 'Zero-config CI/CD for indie teams.', price: 999 },
    { name: 'InboxZero AI', category: 'Product', tagline: 'Triage and draft replies to your whole inbox.', price: 299 },
    { name: 'LegalLens', category: 'Legal', tagline: 'Plain-English contract review in seconds.', price: 1499 },
    { name: 'GrowthGraph', category: 'Marketing', tagline: 'Attribution analytics that actually make sense.', price: 0 },
    { name: 'SoundScribe', category: 'Media', tagline: 'Transcribe and caption any podcast.', price: 199 },
    { name: 'HealthPulse', category: 'Healthcare', tagline: 'Symptom triage assistant for clinics.', price: 0 },
    { name: 'CodeReviewer GPT', category: 'Engineering', tagline: 'Catch bugs before your teammates do.', price: 799 },
    { name: 'BudgetWise', category: 'Finance', tagline: 'Personal finance that plans ahead.', price: 0 },
    { name: 'TeachMate', category: 'Education', tagline: 'Build a full course from one outline.', price: 399 },
    { name: 'SecureScan', category: 'Cybersecurity', tagline: 'Continuous vuln scanning for small teams.', price: 1299 },
  ];
  const insertTool = db.prepare(`
    INSERT INTO tools (id, owner_id, name, slug, tagline, description, category, image_url, website_url, price_inr, is_published, created_at, updated_at)
    VALUES (@id, @owner_id, @name, @slug, @tagline, @description, @category, @image_url, @website_url, @price_inr, 1, @created_at, @created_at)
  `);
  const insertToolTag = db.prepare('INSERT OR IGNORE INTO tool_tags (tool_id, tag) VALUES (?, ?)');
  const insertToolLike = db.prepare('INSERT OR IGNORE INTO tool_likes (tool_id, user_id, created_at) VALUES (?, ?, ?)');
  const toolIds: string[] = [];
  db.transaction(() => {
    TOOL_SEED.forEach((t, i) => {
      const id = makeId('tool');
      const owner = userIds[(i + 1) % userIds.length];
      const slug = `${t.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-${i}`;
      const createdAt = ts(60 * 24 * 60 * 60 * 1000);
      insertTool.run({
        id,
        owner_id: owner,
        name: t.name,
        slug,
        tagline: t.tagline,
        description: `${t.tagline}\n\n${t.name} helps teams move faster with a focused, well-designed workflow. Built by an indie maker on Lokips.`,
        category: t.category,
        image_url: null,
        website_url: `https://example.com/${slug}`,
        price_inr: t.price,
        created_at: createdAt,
      });
      for (const tag of [t.category, 'AI', 'Tools']) insertToolTag.run(id, tag);
      for (const u of pickRandom(userIds, faker.number.int({ min: 2, max: 12 }))) insertToolLike.run(id, u, createdAt + 1000);
      toolIds.push(id);
    });
  })();

  // ─── Innovation ideas ──────────────────────────────────────────────────────
  console.log('💡  Seeding innovation ideas…');
  const IDEA_SEED = [
    { title: 'Offline-first note sync without a server', body: 'CRDTs + local SQLite, sync via QR handoff. No accounts, no cloud.' },
    { title: 'Carbon-aware job scheduler', body: 'Shift batch compute to when the grid is greenest. API + k8s operator.' },
    { title: 'AI rubber-duck for code reviews', body: 'Explains why a diff is risky, not just what changed.' },
    { title: 'Community fridge logistics app', body: 'Match surplus food to nearby fridges with volunteer routing.' },
    { title: 'Voice-first journaling for elders', body: 'Daily prompts, transcribed, shareable with family.' },
    { title: 'Resume to portfolio site in one click', body: 'Parse a PDF resume into a clean static site.' },
    { title: 'Local-first password vault', body: 'No cloud, sync over your own LAN, audited crypto.' },
    { title: 'Micro-grants for open source', body: 'Stripe-powered $50 bounties for good-first-issues.' },
  ];
  const insertIdea = db.prepare('INSERT INTO innovation_ideas (id, author_id, title, body, tags_json, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  db.transaction(() => {
    IDEA_SEED.forEach((idea, i) => {
      insertIdea.run(makeId('idea'), userIds[(i + 3) % userIds.length], idea.title, idea.body, JSON.stringify(['Innovation', 'Startup']), ts(45 * 24 * 60 * 60 * 1000));
    });
  })();

  // ─── Notifications for qa_reviewer (so the Activity tab has content) ────────
  // Includes a `tool_version` row — a type the iOS app doesn't model — to prove
  // the notifications list still decodes (NotificationType falls back to .unknown).
  console.log('🔔  Seeding notifications for qa_reviewer…');
  const qa = db.prepare("SELECT id FROM users WHERE username = 'qa_reviewer'").get() as { id: string } | undefined;
  if (qa) {
    const somePost = db.prepare('SELECT id FROM posts LIMIT 1').get() as { id: string } | undefined;
    const insertNotif = db.prepare(`
      INSERT INTO notifications (id, user_id, actor_id, type, post_id, tool_id, payload_json, is_read, created_at)
      VALUES (@id, @user_id, @actor_id, @type, @post_id, @tool_id, @payload_json, @is_read, @created_at)
    `);
    db.transaction(() => {
      const actors = pickRandom(userIds, 10);
      const types = ['like', 'repost', 'reply', 'follow', 'message', 'like', 'reply', 'follow', 'tool_like', 'tool_version'];
      types.forEach((type, i) => {
        const actorId = actors[i % actors.length];
        const actor = db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(actorId) as { name: string; username: string; avatar_url: string | null };
        insertNotif.run({
          id: makeId('ntf'),
          user_id: qa.id,
          actor_id: actorId,
          type,
          post_id: ['like', 'repost', 'reply'].includes(type) ? (somePost?.id ?? null) : null,
          tool_id: ['tool_like', 'tool_version'].includes(type) ? (toolIds[0] ?? null) : null,
          payload_json: JSON.stringify({
            userName: actor.name,
            userHandle: actor.username,
            userAvatar: actor.avatar_url,
            postPreview: 'Great point — totally agree with this.',
          }),
          is_read: i > 6 ? 1 : 0,
          created_at: ts(5 * 24 * 60 * 60 * 1000),
        });
      });
    })();
  }

  // ─── Final summary ─────────────────────────────────────────────────────────

  const counts = {
    users: (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c,
    posts: (db.prepare('SELECT COUNT(*) AS c FROM posts').get() as { c: number }).c,
    clubs: (db.prepare('SELECT COUNT(*) AS c FROM clubs').get() as { c: number }).c,
    follows: (db.prepare('SELECT COUNT(*) AS c FROM follows').get() as { c: number }).c,
    likes: (db.prepare('SELECT COUNT(*) AS c FROM post_likes').get() as { c: number }).c,
    replies: (db.prepare('SELECT COUNT(*) AS c FROM replies').get() as { c: number }).c,
    tools: (db.prepare('SELECT COUNT(*) AS c FROM tools').get() as { c: number }).c,
    ideas: (db.prepare('SELECT COUNT(*) AS c FROM innovation_ideas').get() as { c: number }).c,
    notifications: (db.prepare('SELECT COUNT(*) AS c FROM notifications').get() as { c: number }).c,
  };

  console.log('\n✅  Seed complete!');
  console.log(`   Users:   ${counts.users}`);
  console.log(`   Posts:   ${counts.posts}`);
  console.log(`   Clubs:   ${counts.clubs}`);
  console.log(`   Follows: ${counts.follows}`);
  console.log(`   Likes:   ${counts.likes}`);
  console.log(`   Replies: ${counts.replies}`);
  console.log(`   Tools:   ${counts.tools}`);
  console.log(`   Ideas:   ${counts.ideas}`);
  console.log(`   Notifs:  ${counts.notifications} (for qa_reviewer)`);
  console.log(`\n   Password for all accounts: ${SEED_PASSWORD}`);
  console.log(`   ⭐ Primary review login: qa_reviewer / ${SEED_PASSWORD} (lands straight on the feed)`);
}

seed().catch((err) => {
  console.error('❌  Seed failed:', err);
  process.exit(1);
});

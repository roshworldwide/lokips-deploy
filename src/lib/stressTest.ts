/**
 * Supabase concurrent-load stress test.
 * Run with: npm run stress-test
 *
 * Scenarios (sequential):
 *   1. Viral Post   — 100 concurrent likes+replies on a single post (race-tests
 *                     the on_post_like_created and on_reply_created triggers)
 *   2. Chat Flood   — 50 concurrent messages in one conversation, with a
 *                     realtime subscription to verify broadcast fidelity
 *   3. Feed Query   — 200 concurrent decorated-post SELECTs to test connection
 *                     pooling and read latency
 *
 * Telemetry: total wall time, per-task median/p95/max latency, and error
 * counts categorised by Postgres SQLSTATE / PostgREST code / HTTP status.
 *
 * Requires a populated database — run `npm run seed` first if empty.
 */

import { createClient, RealtimeChannel } from '@supabase/supabase-js';

const url = process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error('❌  Missing env vars. Need VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
  realtime: { params: { eventsPerSecond: 100 } },
});

// ─── Telemetry helpers ──────────────────────────────────────────────────────

interface BatchResult {
  label: string;
  total: number;
  successes: number;
  failures: number;
  totalMs: number;
  medianMs: number;
  p95Ms: number;
  maxMs: number;
  minMs: number;
  errors: Record<string, number>;
}

function categorizeError(err: unknown): string {
  if (!err) return 'unknown';
  const e = err as {
    code?: string | number;
    message?: string;
    status?: number;
    details?: string;
    hint?: string;
  };
  const code = String(e.code ?? '');
  const status = e.status;
  const msg = (e.message ?? '').toLowerCase();

  if (status === 429 || msg.includes('rate') || msg.includes('too many requests')) return '429_RATE_LIMIT';
  if (typeof status === 'number' && status >= 500) return `5xx_${status}`;
  if (code === '23505') return 'pg_unique_violation';
  if (code === '23503') return 'pg_fk_violation';
  if (code === '23514') return 'pg_check_violation';
  if (code === '40P01') return 'pg_deadlock';
  if (code === '40001') return 'pg_serialization_failure';
  if (code === '57014') return 'pg_query_canceled';
  if (code === '53300' || code === '53400') return 'pg_too_many_connections';
  if (code === 'P0001') return 'trigger_raised_exception';
  if (code.startsWith('PGRST')) return `postgrest_${code}`;
  if (msg.includes('fetch failed') || msg.includes('network')) return 'network_error';
  if (msg.includes('timeout')) return 'timeout';
  return code || `other:${msg.slice(0, 50)}`;
}

async function runBatch<T>(label: string, tasks: Array<() => Promise<T>>): Promise<BatchResult> {
  const taskTimes: number[] = [];
  const errorBuckets: Record<string, number> = {};
  let successes = 0;
  let failures = 0;
  let firstError: unknown = null;

  const wallStart = Date.now();
  const results = await Promise.allSettled(
    tasks.map(async (t) => {
      const taskStart = Date.now();
      try {
        const r = await t();
        taskTimes.push(Date.now() - taskStart);
        return r;
      } catch (err) {
        taskTimes.push(Date.now() - taskStart);
        const cat = categorizeError(err);
        errorBuckets[cat] = (errorBuckets[cat] ?? 0) + 1;
        if (!firstError) firstError = err;
        throw err;
      }
    }),
  );
  const totalMs = Date.now() - wallStart;

  for (const r of results) {
    if (r.status === 'fulfilled') successes++;
    else failures++;
  }

  taskTimes.sort((a, b) => a - b);
  const median = taskTimes[Math.floor(taskTimes.length / 2)] ?? 0;
  const p95 = taskTimes[Math.floor(taskTimes.length * 0.95)] ?? 0;
  const max = taskTimes[taskTimes.length - 1] ?? 0;
  const min = taskTimes[0] ?? 0;

  // Print
  console.log(`\n━━━ ${label} ━━━`);
  console.log(`   Concurrent tasks   : ${tasks.length}`);
  console.log(`   Wall-clock         : ${totalMs}ms`);
  console.log(`   Successful         : ${successes}/${tasks.length}`);
  console.log(`   Failed             : ${failures}`);
  console.log(`   Per-task latency   : min=${min}ms · median=${median}ms · p95=${p95}ms · max=${max}ms`);
  if (Object.keys(errorBuckets).length) {
    console.log(`   Errors by category :`);
    for (const [cat, n] of Object.entries(errorBuckets)) {
      console.log(`     - ${cat.padEnd(28, ' ')} ${n}`);
    }
    if (firstError) {
      const e = firstError as { code?: string; message?: string; details?: string };
      console.log(`   First error sample : code=${e.code ?? '?'} msg="${(e.message ?? '').slice(0, 120)}"`);
    }
  }
  console.log('');

  return {
    label,
    total: tasks.length,
    successes,
    failures,
    totalMs,
    medianMs: median,
    p95Ms: p95,
    maxMs: max,
    minMs: min,
    errors: errorBuckets,
  };
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 14)}`;
}

// ─── Setup: ensure we have data to stress test against ─────────────────────

interface FixtureData {
  postId: string;
  postAuthorId: string;
  userIds: string[];
  conversationId: string;
  conversationParticipants: string[];
}

async function loadFixtures(): Promise<FixtureData> {
  // Pick a random existing post.
  const { data: postRows, error: postErr } = await admin
    .from('posts')
    .select('id, user_id')
    .is('deleted_at', null)
    .limit(1);
  if (postErr) throw new Error(`fetch post: ${postErr.message}`);
  if (!postRows || postRows.length === 0) {
    throw new Error('No posts in the database. Run `npm run seed` first.');
  }
  const post = postRows[0] as { id: string; user_id: string };

  // Pull 100 user ids (we have 50 from seed; cap at whatever exists).
  const { data: userRows, error: userErr } = await admin.from('users').select('id').limit(100);
  if (userErr) throw new Error(`fetch users: ${userErr.message}`);
  if (!userRows || userRows.length === 0) {
    throw new Error('No users in the database. Run `npm run seed` first.');
  }
  const userIds = (userRows as Array<{ id: string }>).map((r) => r.id);

  // Find or create a conversation. The seeder doesn't create one, so we always
  // make a fresh stress-test conversation between the first two users.
  const { data: convRows } = await admin
    .from('conversations')
    .select('id, last_message_at')
    .order('last_message_at', { ascending: false })
    .limit(1);
  let conversationId: string;
  let participants: string[];
  if (convRows && convRows.length > 0) {
    conversationId = (convRows[0] as { id: string }).id;
    const { data: partRows } = await admin
      .from('conversation_participants')
      .select('user_id')
      .eq('conversation_id', conversationId);
    participants = ((partRows ?? []) as Array<{ user_id: string }>).map((r) => r.user_id);
  } else {
    conversationId = makeId('cnv');
    const now = Date.now();
    const { error: cErr } = await admin
      .from('conversations')
      .insert({ id: conversationId, created_at: now, last_message_at: now });
    if (cErr) throw new Error(`create conversation: ${cErr.message}`);
    participants = userIds.slice(0, 2);
    const { error: pErr } = await admin.from('conversation_participants').insert(
      participants.map((u) => ({ conversation_id: conversationId, user_id: u, joined_at: now })),
    );
    if (pErr) throw new Error(`add participants: ${pErr.message}`);
    console.log(`   (created stress-test conversation ${conversationId} with 2 participants)`);
  }
  if (participants.length === 0) {
    throw new Error('Conversation has no participants — this should never happen.');
  }

  return {
    postId: post.id,
    postAuthorId: post.user_id,
    userIds,
    conversationId,
    conversationParticipants: participants,
  };
}

// ─── Scenario 1: Viral Post ─────────────────────────────────────────────────
// 50 likes from 50 distinct users + 50 replies = 100 concurrent inserts.
// Triggers (on_post_like_created, on_reply_created) will fire for each row.

async function viralPostScenario(f: FixtureData): Promise<BatchResult> {
  // Likes need (post_id, user_id) uniqueness. Use up to 50 distinct non-author
  // users so every like is a fresh insert that fires the notification trigger.
  const candidates = f.userIds.filter((uid) => uid !== f.postAuthorId);
  const likers = candidates.slice(0, Math.min(50, candidates.length));

  // Clear any pre-existing likes from these users on this post so the test
  // exercises the trigger every run instead of failing 50× on unique violations.
  await admin.from('post_likes').delete().eq('post_id', f.postId).in('user_id', likers);

  const tasks: Array<() => Promise<unknown>> = [];

  // 50 concurrent likes
  for (const uid of likers) {
    tasks.push(async () => {
      const { error } = await admin.from('post_likes').insert({
        post_id: f.postId,
        user_id: uid,
        created_at: Date.now(),
      });
      if (error) throw error;
    });
  }

  // 50 concurrent replies (no uniqueness, so every reply is unique by id)
  for (let i = 0; i < 50; i++) {
    const uid = candidates[i % candidates.length];
    tasks.push(async () => {
      const id = makeId('rpl_stress');
      const { error } = await admin.from('replies').insert({
        id,
        post_id: f.postId,
        parent_reply_id: null,
        user_id: uid,
        content: `Stress test reply #${i} at ${Date.now()}`,
        mentioned_users_json: [],
        created_at: Date.now(),
      });
      if (error) throw error;
    });
  }

  return runBatch('1. Viral Post — 50 likes + 50 replies @ same instant', tasks);
}

// ─── Scenario 2: Chat Flood + Realtime fidelity ─────────────────────────────

interface ChatFloodResult {
  batch: BatchResult;
  realtimeReceived: number;
  realtimeExpected: number;
  realtimeStatus: string;
  realtimeWaitMs: number;
}

async function chatFloodScenario(f: FixtureData): Promise<ChatFloodResult> {
  const expected = 50;
  let received = 0;
  let realtimeStatus = 'INIT';

  const channel: RealtimeChannel = admin
    .channel(`stress-${f.conversationId}-${Date.now()}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${f.conversationId}`,
      },
      () => {
        received++;
      },
    );

  const subscribed = await new Promise<string>((resolve) => {
    channel.subscribe((status) => {
      realtimeStatus = status;
      if (status === 'SUBSCRIBED' || status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        resolve(status);
      }
    });
  });

  if (subscribed !== 'SUBSCRIBED') {
    console.log(`   ⚠  Realtime subscription failed: status=${subscribed} — message-broadcast count will be 0`);
  } else {
    // Brief settle so the channel is fully ready before we start blasting.
    await new Promise((r) => setTimeout(r, 500));
  }

  const sender = f.conversationParticipants[0];
  const tasks: Array<() => Promise<unknown>> = Array.from({ length: expected }, (_, i) => async () => {
    const id = makeId('msg_stress');
    const { error } = await admin.from('messages').insert({
      id,
      conversation_id: f.conversationId,
      sender_id: sender,
      body: `Stress test message #${i} @ ${Date.now()}`,
      created_at: Date.now(),
    });
    if (error) throw error;
  });

  const batch = await runBatch('2. Chat Flood — 50 concurrent messages', tasks);

  // Wait for realtime delivery — give it up to 8s to drain.
  const waitStart = Date.now();
  while (received < expected && Date.now() - waitStart < 8000) {
    await new Promise((r) => setTimeout(r, 200));
  }
  const realtimeWaitMs = Date.now() - waitStart;

  console.log(`   Realtime broadcasts received : ${received}/${expected}  (status=${realtimeStatus}, drain=${realtimeWaitMs}ms)`);
  if (received < expected && batch.successes === expected) {
    console.log(`   ⚠  Realtime dropped ${expected - received} payloads — Realtime publication may be off, or table not in supabase_realtime publication.`);
  }

  await admin.removeChannel(channel);
  return { batch, realtimeReceived: received, realtimeExpected: expected, realtimeStatus, realtimeWaitMs };
}

// ─── Scenario 3: Global Feed Query (read fan-out) ───────────────────────────

async function feedQueryScenario(): Promise<BatchResult> {
  const tasks: Array<() => Promise<unknown>> = Array.from({ length: 200 }, () => async () => {
    const { error } = await admin
      .from('posts')
      .select(`
        id, content, created_at,
        author:users!posts_user_id_fkey(id, name, username, avatar_url, is_verified),
        likes:post_likes(count),
        comments:replies(count)
      `)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) throw error;
  });
  return runBatch('3. Feed Query — 200 concurrent decorated-post selects', tasks);
}

// ─── Main ───────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log(`\n🔥  Supabase concurrent-load stress test against ${url}\n`);
  console.log('   Loading fixtures…');
  const fixtures = await loadFixtures();
  console.log(`   Target post   : ${fixtures.postId} (author ${fixtures.postAuthorId})`);
  console.log(`   User pool     : ${fixtures.userIds.length} users`);
  console.log(`   Conversation  : ${fixtures.conversationId} (${fixtures.conversationParticipants.length} participants)`);

  // Snapshot notification count to measure trigger fan-out from scenario 1.
  const before = await admin.from('notifications').select('*', { count: 'exact', head: true });
  const notifCountBefore = before.count ?? 0;

  const r1 = await viralPostScenario(fixtures);

  // Give triggers a moment to flush before measuring fan-out.
  await new Promise((r) => setTimeout(r, 500));
  const after = await admin.from('notifications').select('*', { count: 'exact', head: true });
  const notifCountAfter = after.count ?? 0;
  const triggerFanout = notifCountAfter - notifCountBefore;
  console.log(`   Notification trigger fan-out : +${triggerFanout} rows (expected up to ${r1.successes} for non-self-actions)`);

  const r2 = await chatFloodScenario(fixtures);
  const r3 = await feedQueryScenario();

  // ─── Summary ──────────────────────────────────────────────────────────────
  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log(' STRESS TEST SUMMARY');
  console.log('═══════════════════════════════════════════════════════════════');
  for (const r of [r1, r2.batch, r3]) {
    const errStr = Object.keys(r.errors).length
      ? Object.entries(r.errors).map(([k, v]) => `${k}=${v}`).join(', ')
      : 'none';
    console.log(`\n  ${r.label}`);
    console.log(`    success ${r.successes}/${r.total}  ·  wall ${r.totalMs}ms  ·  per-task p95 ${r.p95Ms}ms`);
    console.log(`    errors  : ${errStr}`);
  }
  console.log(`\n  Trigger fan-out  : +${triggerFanout} notifications generated by ${r1.successes} like/reply inserts`);
  console.log(`  Realtime fidelity: ${r2.realtimeReceived}/${r2.realtimeExpected} broadcasts received (status=${r2.realtimeStatus})\n`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\n❌  Stress test crashed:');
    console.error(err);
    process.exit(1);
  });

import bcrypt from 'bcryptjs';
import { getDb } from '../src/db.js';

async function main() {
  const db = getDb();
  const hash = await bcrypt.hash('Lokips@2026', 10);
  const now = Date.now();

  const insertUser = db.prepare(`
    INSERT INTO users (
      id, name, username, email, password_hash, bio,
      type, is_verified, is_onboarded, allow_messages,
      email_verified, joined_date, created_at, updated_at,
      tagline, industry, "current_role", country, city,
      open_to_work, is_hiring, subscription_tier
    ) VALUES (
      'usr_alex_johnson_test', 'Alex Johnson', 'alex_johnson', 'alex_johnson@lokips.dev', ?, 'Lokips QA test user',
      'individual', 1, 1, 1,
      1, ?, ?, ?,
      'QA & Reliability', 'Technology', 'Lead QA Engineer', 'India', 'Bengaluru',
      0, 0, 'free'
    ) ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash
  `);

  await insertUser.run(
    hash,
    new Date(now).toISOString().split('T')[0],
    now,
    now,
  );

  console.log('Test user alex_johnson ensured successfully!');
  process.exit(0);
}

main().catch((err) => {
  console.error('Error ensuring test user:', err);
  process.exit(1);
});

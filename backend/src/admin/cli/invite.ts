/**
 * `npm run admin:invite -- --email someone@example.com`
 *
 * Creates an admin invite and prints the link. Section 2.5: this is how the
 * **first** admin gets in, run by a developer with production access, because
 * there is no public sign-up and `POST /admin/team/invite` needs a session that
 * nobody has yet.
 *
 * It also works for any later invite, which is the escape hatch when everyone
 * has lost their authenticator at once.
 *
 * The link is printed, not emailed, by default: the person running this has a
 * terminal in front of them, and printing avoids depending on `EMAIL_ENABLED`
 * being configured on the box where the first admin is created. Pass `--email-it`
 * to send it as well.
 */
process.env.ADMIN_API = 'true';

/**
 * Marks this file as a module. Without a top-level import or export,
 * TypeScript treats it as a SCRIPT sharing one global scope with every
 * other script in the program — and `main` is then a duplicate of the other
 * entry point's `main`. Everything real here is imported dynamically, after
 * ADMIN_API is set above, so there is no other top-level import to do it.
 */
export {};

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const read = (flag: string): string | undefined => {
    const i = args.indexOf(flag);
    if (i === -1) return undefined;
    const v = args[i + 1];
    return v && !v.startsWith('--') ? v : undefined;
  };

  const email = (read('--email') ?? '').trim().toLowerCase();
  const alsoEmail = args.includes('--email-it');

  if (!email || !/^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(email)) {
    console.error('usage: npm run admin:invite -- --email <address> [--email-it]');
    process.exit(2);
  }

  const { initDb, closeDb, getDb } = await import('../../db.js');
  const { randomToken, sha256Hex } = await import('../secrets.js');
  const { logSystemActivity } = await import('../activity.js');
  const { inviteBaseUrl } = await import('../routes/auth.routes.js');

  /**
   * `initDb()` here, unlike in `admin/server.ts`: this script is run by a
   * developer as the migrating role, and it is the one moment where making
   * sure migration 062 has actually been applied is the helpful thing to do
   * rather than a race.
   */
  await initDb();
  const db = getDb();
  const now = Date.now();

  const existing = await db
    .prepare('SELECT id, name, removed_at FROM admin_users WHERE email = ?')
    .get<{ id: string; name: string; removed_at: string | number | null }>(email);
  if (existing && existing.removed_at === null) {
    console.error(`${email} is already on the team (${existing.name}). Nothing to do.`);
    await closeDb();
    process.exit(1);
  }

  const token = randomToken();
  const INVITE_TTL_MS = 72 * 60 * 60 * 1000;

  await db.transaction(async () => {
    // A new invite replaces any older one for this address, matching the
    // endpoint's behaviour so the two cannot leave two live links.
    await db.prepare(`DELETE FROM admin_tokens WHERE email = ? AND kind = 'invite'`).run(email);
    await db
      .prepare(
        `INSERT INTO admin_tokens (token_hash, kind, email, created_by, expires_at)
         VALUES (?, 'invite', ?, NULL, ?)`,
      )
      .run(sha256Hex(token), email, now + INVITE_TTL_MS);
  })();

  const link = `${inviteBaseUrl()}/invite?token=${encodeURIComponent(token)}`;
  // Section 2.5: "The script's invite says 'Lokips' as the inviter."
  await logSystemActivity('Lokips', 'team', 'invited', email, now);

  if (alsoEmail) {
    const { emailProvider } = await import('../../providers/email.js');
    const provider = emailProvider();
    await provider.send({
      to: email,
      subject: "You're invited to Lokips Admin",
      text:
        `Lokips invited you to Lokips Admin. Set up your account: ${link}. ` +
        `This link expires in 72 hours.`,
    });
    console.log(`Emailed via ${provider.name}.`);
    if (provider.name === 'dev') {
      console.log('(EMAIL_ENABLED is off, so that went to stdout, not to an inbox.)');
    }
  }

  console.log('');
  console.log(`Invite for ${email}${existing ? ' (reactivating a removed member)' : ''}:`);
  console.log('');
  console.log(`  ${link}`);
  console.log('');
  console.log('Expires in 72 hours, single use. Send it over a channel you trust —');
  console.log('whoever opens it sets the password and the authenticator.');

  await closeDb();
}

main().catch((err) => {
  console.error('[admin:invite] failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});

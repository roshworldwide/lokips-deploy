/**
 * The admin API's entry point — its own deployable (section 1).
 *
 * Run with `npm run admin:dev` locally, `node dist/admin/server.js` in
 * production, on `ADMIN_API_PORT`. It shares this repository, this database and
 * these libraries with the product API, and shares **no process and no port**
 * with it. Section 1: "Not mounted on the public app API. A bug in one must not
 * expose the other."
 *
 * `ADMIN_API=true` is set before anything that reads the environment is
 * imported, which is what makes `ADMIN_ENC_KEY` and the WebAuthn origin checks
 * mandatory here and nowhere else. `src/env.ts` reads `process.env` at module
 * load, so this assignment has to happen before the first static import runs —
 * hence the dynamic imports below rather than top-level ones.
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
  const { env } = await import('../env.js');
  const { getDb, closeDb } = await import('../db.js');
  const { buildAdminApp } = await import('./app.js');
  const { adminAuthRoutes } = await import('./routes/auth.routes.js');
  const { adminInviteRoutes } = await import('./routes/invites.routes.js');
  const { adminTeamRoutes } = await import('./routes/team.routes.js');
  const { adminMetricsRoutes } = await import('./routes/metrics.routes.js');
  const { adminNotificationRoutes } = await import('./routes/notifications.routes.js');
  const { adminAutomationRoutes } = await import('./routes/automations.routes.js');

  /**
   * `initDb()` is deliberately NOT called.
   *
   * It applies `schema.pg.sql` and runs every migration, which this process
   * must not do for two reasons: the product API owns schema changes, and the
   * admin API connects as `lokips_admin_api` (section 11), a role with no
   * right to create tables — so `initDb()` here would either race the product
   * API's migrations or fail on a permission error at boot.
   *
   * Instead, check that the tables this process needs are actually there. The
   * alternative is booting happily and answering 500 on the first sign-in,
   * with the real cause ("migration 062 was never applied") three layers down
   * in a stack trace.
   */
  const missing: string[] = [];
  for (const table of [
    'admin_users',
    'admin_sessions',
    'admin_tokens',
    'admin_passkeys',
    'admin_login_challenges',
    'admin_webauthn_challenges',
    'admin_auth_failures',
    'admin_activity',
    'admin_security_log',
    // Sections 4 to 8. Listed so a half-applied migration names the table
    // that is missing rather than 500ing on the first dashboard load.
    'admin_daily_metrics',
    'admin_drop_event_stats',
    'admin_drop_event_totals',
    'user_activity_summary',
    'notification_templates',
    'notification_rules',
    'campaigns',
    'campaign_recipients',
    'automations',
    'automation_runs',
  ]) {
    const row = await getDb()
      .prepare(
        `SELECT 1 AS ok FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = ?`,
      )
      .get<{ ok: number }>(table);
    if (!row) missing.push(table);
  }
  if (missing.length) {
    throw new Error(
      `admin tables are missing: ${missing.join(', ')}. ` +
        'Deploy the backend so migration 062_admin_portal runs, then start this.',
    );
  }

  const app = await buildAdminApp();
  await app.register(adminAuthRoutes);
  await app.register(adminInviteRoutes);
  await app.register(adminTeamRoutes);
  await app.register(adminMetricsRoutes);
  await app.register(adminNotificationRoutes);
  await app.register(adminAutomationRoutes);

  const close = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'admin api shutting down');
    await app.close();
    await closeDb();
    process.exit(0);
  };
  process.on('SIGTERM', () => void close('SIGTERM'));
  process.on('SIGINT', () => void close('SIGINT'));

  await app.listen({ port: env.ADMIN_API_PORT, host: env.HOST });
  app.log.info(
    {
      port: env.ADMIN_API_PORT,
      origin: env.ADMIN_WEB_ORIGIN,
      rpId: env.WEBAUTHN_RP_ID,
      email: (await import('../providers/email.js')).emailProvider().name,
    },
    'admin api listening',
  );
}

main().catch((err) => {
  console.error('[admin] failed to start:', err);
  process.exit(1);
});

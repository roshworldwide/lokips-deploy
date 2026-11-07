/**
 * Refer gifts that need a person (C9). Compiled into dist/, so it runs inside the
 * production container, as the bots CLI does:
 *
 *   docker compose -f deploy/ec2/docker-compose.prod.yml --env-file deploy/ec2/.env.production \
 *     exec -T backend node dist/refer/cli.js list
 *
 * Locally: npx tsx --env-file=.env src/refer/cli.ts <command>
 *
 *   list                                 claims waiting: a code to send, or a review
 *   send <claimId> <code> [redeem-by]    email the code, keep its last 4 characters
 *   approve <claimId>                    a reviewed claim is real: deliver it
 *   cancel <claimId>                     it isn't: the rules let Lokips cancel it
 *
 * The admin portal's "Gift codes to send" list (C9) isn't built yet; this is the
 * way to do it until then.
 */
import { initDb } from '../db.js';
import { approveClaim, cancelClaim, claimsWaiting, sendGiftCode } from '../lib/refer.js';

async function main(): Promise<void> {
  const [command, id, code, redeemBy] = process.argv.slice(2);
  await initDb();
  switch (command) {
    case 'list': {
      const rows = await claimsWaiting();
      if (rows.length === 0) console.log('Nothing waiting.');
      for (const r of rows) {
        const when = new Date(Number(r.claimed_at)).toISOString().slice(0, 16);
        const flag = r.review ? 'REVIEW' : (r.delivery ?? 'code_email');
        console.log(`${r.id}  ${when}  ${flag}  ${r.gift ?? '?'} · ${r.detail ?? ''}  @${r.username}  ${r.email ?? 'no email'}`);
      }
      break;
    }
    case 'send':
      if (!id || !code) throw new Error('usage: send <claimId> <code> [redeem-by]');
      await sendGiftCode(id, code, redeemBy);
      console.log(`Sent. Only its last 4 characters are kept.`);
      break;
    case 'approve':
      if (!id) throw new Error('usage: approve <claimId>');
      await approveClaim(id);
      console.log('Approved and delivered.');
      break;
    case 'cancel':
      if (!id) throw new Error('usage: cancel <claimId>');
      await cancelClaim(id);
      console.log('Cancelled.');
      break;
    default:
      throw new Error('usage: list | send <claimId> <code> [redeem-by] | approve <claimId> | cancel <claimId>');
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });

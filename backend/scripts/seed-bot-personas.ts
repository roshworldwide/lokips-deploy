/**
 * Seed the bot house accounts from docs/bots/personas.json (spec §5).
 *
 *   npx tsx --env-file=.env scripts/seed-bot-personas.ts            # insert what's missing
 *   npx tsx --env-file=.env scripts/seed-bot-personas.ts --update   # also overwrite persona text from the file
 *
 * Idempotent. In production (no tsx in the image) run the compiled CLI instead:
 *   docker compose -f deploy/docker-compose.prod.yml exec -T backend \
 *     node dist/bots/cli.js seed < backend/docs/bots/personas.json
 */
import { runCli } from '../src/bots/cli.js';

runCli(['seed', '--file', 'docs/bots/personas.json', ...process.argv.slice(2)])
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });

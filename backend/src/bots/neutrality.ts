/**
 * Political neutrality hook (spec §7.10). The check itself is built by the
 * Lokips team; this is only the client. Configure with
 *
 *   NEUTRALITY_CHECK_TARGET=https://…   (internal HTTPS endpoint, POST JSON)
 *
 * Unset → the hook is skipped (the political rules stay in every political
 * persona's system prompt). Any error or the 10 s timeout → DON'T publish.
 *
 * A Lambda ARN is not invoked directly: that needs @aws-sdk/client-lambda,
 * which this backend doesn't ship. Expose the Lambda through a Function URL
 * and set that instead. An ARN here fails closed (nothing political publishes).
 */
import type { SourceItemForPrompt } from './prompts.js';

export interface NeutralityRequest {
  persona: string;
  action: 'post' | 'reply';
  text: string;
  target_post_text: string | null;
  source_item: SourceItemForPrompt | null;
}

export type NeutralityOutcome =
  | { kind: 'skipped' }
  | { kind: 'decided'; approved: boolean; reason: string; partiesMentioned: string[]; raw: unknown }
  | { kind: 'error'; error: string };

export const NEUTRALITY_TIMEOUT_MS = 10_000;

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export async function checkNeutrality(
  req: NeutralityRequest,
  target: string | undefined = process.env.NEUTRALITY_CHECK_TARGET,
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
): Promise<NeutralityOutcome> {
  const t = target?.trim();
  if (!t) return { kind: 'skipped' };
  if (/^arn:aws:lambda:/i.test(t)) {
    return { kind: 'error', error: 'NEUTRALITY_CHECK_TARGET is a Lambda ARN; use its Function URL (HTTPS) instead' };
  }
  if (!/^https:\/\//i.test(t) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(t)) {
    return { kind: 'error', error: 'NEUTRALITY_CHECK_TARGET must be an https:// URL' };
  }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), NEUTRALITY_TIMEOUT_MS);
  try {
    const res = await fetchImpl(t, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(req),
      signal: ctl.signal,
    });
    if (!res.ok) return { kind: 'error', error: `neutrality check HTTP ${res.status}` };
    const raw = (await res.json()) as { approved?: unknown; reason?: unknown; parties_mentioned?: unknown };
    if (typeof raw?.approved !== 'boolean') return { kind: 'error', error: 'neutrality check returned no boolean "approved"' };
    return {
      kind: 'decided',
      approved: raw.approved,
      reason: typeof raw.reason === 'string' ? raw.reason : '',
      partiesMentioned: Array.isArray(raw.parties_mentioned) ? raw.parties_mentioned.map(String) : [],
      raw,
    };
  } catch (err) {
    const aborted = (err as { name?: string })?.name === 'AbortError';
    return { kind: 'error', error: aborted ? 'neutrality check timed out (10 s)' : `neutrality check failed: ${(err as Error).message}` };
  } finally {
    clearTimeout(timer);
  }
}

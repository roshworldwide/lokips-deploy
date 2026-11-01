/**
 * Linked sign-ins (Settings > Linked sign-ins): a Google or Apple account attached to a Lokips
 * account. The phone gets an OpenID Connect ID token from the provider; the server checks the
 * RS256 signature against the provider's published keys (nothing is trusted from the client),
 * then the issuer, audience and expiry. Linking is off for a provider until its client ids are
 * configured (GOOGLE_CLIENT_IDS / APPLE_CLIENT_IDS). This only links: it does not sign anyone in.
 */
import { createPublicKey, createVerify, type JsonWebKey } from 'node:crypto';
import { getDb } from '../db.js';
import { env } from '../env.js';

export type Provider = 'google' | 'apple';

interface Config {
  jwks: string;
  issuers: string[];
  audiences: () => string[];
}

const split = (v: string | undefined) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

const CONFIG: Record<Provider, Config> = {
  google: {
    jwks: 'https://www.googleapis.com/oauth2/v3/certs',
    issuers: ['https://accounts.google.com', 'accounts.google.com'],
    audiences: () => split(env.GOOGLE_CLIENT_IDS),
  },
  apple: {
    jwks: 'https://appleid.apple.com/auth/keys',
    issuers: ['https://appleid.apple.com'],
    audiences: () => split(env.APPLE_CLIENT_IDS),
  },
};

export const isProvider = (v: string): v is Provider => v === 'google' || v === 'apple';
export const providerEnabled = (p: Provider) => CONFIG[p].audiences().length > 0;
export const identitiesEnabled = () => providerEnabled('google') || providerEnabled('apple');

type Jwk = JsonWebKey & { kid?: string };
const keyCache = new Map<Provider, { at: number; keys: Jwk[] }>();

async function keysFor(p: Provider, force = false): Promise<Jwk[]> {
  const hit = keyCache.get(p);
  if (!force && hit && Date.now() - hit.at < 60 * 60_000) return hit.keys;
  const res = await fetch(CONFIG[p].jwks, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`jwks ${res.status}`);
  const keys = ((await res.json()) as { keys?: Jwk[] }).keys ?? [];
  keyCache.set(p, { at: Date.now(), keys });
  return keys;
}

export interface Verified {
  subject: string;
  email: string | null;
}

/** Verifies an ID token; null when it is not a valid, current token for this app. Never throws. */
export async function verifyIdToken(p: Provider, token: string, now = Date.now()): Promise<Verified | null> {
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || token.length > 4096) return null;
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as { alg?: string; kid?: string };
    if (header.alg !== 'RS256' || !header.kid) return null;
    let jwk = (await keysFor(p)).find((k) => k.kid === header.kid);
    if (!jwk) jwk = (await keysFor(p, true)).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const ok = createVerify('RSA-SHA256')
      .update(`${parts[0]}.${parts[1]}`)
      .verify(createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(parts[2], 'base64url'));
    if (!ok) return null;
    return checkClaims(p, JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')), now);
  } catch {
    return null;
  }
}

/** The claims half of verification, split out so it is testable without the network. */
export function checkClaims(p: Provider, c: Record<string, unknown>, now = Date.now()): Verified | null {
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (typeof c.iss !== 'string' || !CONFIG[p].issuers.includes(c.iss)) return null;
  if (!aud.some((a) => typeof a === 'string' && CONFIG[p].audiences().includes(a))) return null;
  if (typeof c.exp !== 'number' || c.exp * 1000 <= now) return null;
  if (typeof c.sub !== 'string' || !c.sub) return null;
  const email = typeof c.email === 'string' && (c.email_verified === true || c.email_verified === 'true') ? c.email : null;
  return { subject: c.sub, email };
}

export interface Identity {
  provider: Provider;
  email: string | null;
  linkedAt: string;
}

export async function listIdentities(userId: string): Promise<Identity[]> {
  const rows = (await getDb()
    .prepare('SELECT provider, email, created_at FROM user_identities WHERE user_id = ? ORDER BY created_at')
    .all(userId)) as { provider: Provider; email: string | null; created_at: number | string }[];
  return rows.map((r) => ({ provider: r.provider, email: r.email, linkedAt: new Date(Number(r.created_at)).toISOString() }));
}

/** 'linked' | 'taken' (this provider account belongs to someone else) | 'already' (this person has one). */
export async function linkIdentity(userId: string, p: Provider, v: Verified): Promise<'linked' | 'taken' | 'already'> {
  const db = getDb();
  const owner = (await db.prepare('SELECT user_id FROM user_identities WHERE provider = ? AND subject = ?').get(p, v.subject)) as
    | { user_id: string }
    | undefined;
  if (owner) return owner.user_id === userId ? 'already' : 'taken';
  const mine = await db.prepare('SELECT 1 AS x FROM user_identities WHERE user_id = ? AND provider = ?').get(userId, p);
  if (mine) return 'already';
  await db
    .prepare('INSERT INTO user_identities (user_id, provider, subject, email, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(userId, p, v.subject, v.email, Date.now());
  return 'linked';
}

export async function unlinkIdentity(userId: string, p: Provider): Promise<boolean> {
  const r = (await getDb().prepare('DELETE FROM user_identities WHERE user_id = ? AND provider = ? RETURNING provider').get(userId, p)) as
    | { provider: string }
    | undefined;
  return !!r;
}

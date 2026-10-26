/**
 * Message delivery receipts from the iOS notification service extension.
 *
 * Each message push carries `deliveryReceipt: {u, exp, sig}`. As the push
 * lands, the extension (no keychain, no app group, no session) calls
 * `POST /conversations/:id/delivered?u=&exp=&sig=` — the signature IS the
 * credential. It proves the server issued this receipt for this recipient and
 * this conversation, and it can't be replayed for anyone else.
 *
 * `exp = deliveredAt + TTL`: the instant the push was created is folded into
 * the signed expiry, so the server can mark exactly "delivered up to here"
 * (every message created by then) and never a later message the phone hasn't
 * received. TTL covers APNs store-and-forward for an offline phone.
 *
 * The signature is hex: the extension builds the URL with
 * URLComponents.queryItems, which leaves `+` raw, and Fastify's query parser
 * turns a raw `+` into a space — a base64 signature would fail at random.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../env.js';

export const RECEIPT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Derived from JWT_SECRET so no new secret has to be provisioned. */
function key(): Buffer {
  return createHash('sha256').update(`delivery-receipt:${env.JWT_SECRET}`, 'utf8').digest();
}

function sign(conversationId: string, userId: string, exp: number): string {
  return createHmac('sha256', key()).update(`${conversationId}\n${userId}\n${exp}`, 'utf8').digest('hex');
}

export interface DeliveryReceipt {
  u: string;
  exp: number;
  sig: string;
}

export function makeReceipt(conversationId: string, userId: string, deliveredAt = Date.now()): DeliveryReceipt {
  const exp = deliveredAt + RECEIPT_TTL_MS;
  return { u: userId, exp, sig: sign(conversationId, userId, exp) };
}

/**
 * The delivered-up-to instant a valid receipt grants, or null when it's
 * forged, for someone else, or expired.
 */
export function verifyReceipt(
  conversationId: string,
  userId: string,
  exp: number,
  sig: string,
  now = Date.now(),
): number | null {
  if (!Number.isSafeInteger(exp) || exp < now) return null;
  if (!/^[0-9a-f]{64}$/.test(sig)) return null;
  const expected = Buffer.from(sign(conversationId, userId, exp), 'hex');
  const given = Buffer.from(sig, 'hex');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return exp - RECEIPT_TTL_MS;
}

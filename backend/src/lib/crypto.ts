import { createHash, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { env } from '../env.js';

const PREFIX = 'gcm1:';
const DEV_FALLBACK_SECRET = 'lokips-dev-insecure-banking-enc-key-change-me-32+';

function key(): Buffer {
  const secret =
    env.BANKING_ENC_KEY ?? (env.NODE_ENV === 'production' ? '' : DEV_FALLBACK_SECRET);
  if (!secret) {
    throw new Error('BANKING_ENC_KEY is required to encrypt/decrypt banking PII');
  }
  return createHash('sha256').update(secret, 'utf8').digest();
}

export function isEncrypted(v: string | null | undefined): boolean {
  return typeof v === 'string' && v.startsWith(PREFIX);
}

export function encryptField(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + Buffer.concat([iv, tag, ct]).toString('base64');
}

export function decryptField(stored: string): string {
  if (!isEncrypted(stored)) return stored;
  const raw = Buffer.from(stored.slice(PREFIX.length), 'base64');
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ct = raw.subarray(28);
  const d = createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
}

export function maskAccount(last4: string | null | undefined): string {
  const tail = (last4 ?? '').slice(-4);
  return tail ? `••••••${tail}` : '••••';
}

export function maskPan(storedPan: string | null | undefined): string | null {
  if (!storedPan) return null;
  let pan: string;
  try {
    pan = decryptField(storedPan);
  } catch {
    return '••••';
  }
  if (pan.length <= 4) return '••••';
  return `${pan.slice(0, 2)}••••${pan.slice(-2)}`;
}

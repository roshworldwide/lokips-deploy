import type { FastifyReply, FastifyRequest } from 'fastify';
import { Unauthorized } from '../lib/errors.js';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string; username: string };
    user: { sub: string; username: string };
  }
}

/** Hard auth: throws 401 if no/invalid token. */
export async function requireUser(req: FastifyRequest, _reply: FastifyReply): Promise<void> {
  try {
    await req.jwtVerify();
  } catch {
    throw Unauthorized();
  }
}

/** Soft auth: populates req.user when present, ignores missing/invalid. */
export async function optionalUser(req: FastifyRequest, _reply: FastifyReply): Promise<void> {
  try {
    await req.jwtVerify();
  } catch {
    /* anon */
  }
}

export function currentUserId(req: FastifyRequest): string {
  const u = (req as unknown as { user?: { sub?: string } }).user;
  if (!u?.sub) throw Unauthorized();
  return u.sub;
}

export function tryCurrentUserId(req: FastifyRequest): string | null {
  const u = (req as unknown as { user?: { sub?: string } }).user;
  return u?.sub ?? null;
}

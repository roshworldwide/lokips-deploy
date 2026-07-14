import type { FastifyReply, FastifyRequest } from 'fastify';
import { Unauthorized } from '../lib/errors.js';
import { isSessionActive } from '../lib/sessions.js';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string; username: string; sid: string };
    user: { sub: string; username: string; sid: string };
  }
}

/** Hard auth: throws 401 if no/invalid token OR the session has been revoked. */
export async function requireUser(req: FastifyRequest, _reply: FastifyReply): Promise<void> {
  try {
    await req.jwtVerify();
  } catch {
    throw Unauthorized();
  }
  // Tokens issued before sessions existed have no sid → treated as invalid.
  const sid = (req.user as { sid?: string }).sid;
  if (!sid || !(await isSessionActive(sid))) throw Unauthorized('session expired or revoked');
}

/** Soft auth: populates req.user when present + session active; ignores otherwise. */
export async function optionalUser(req: FastifyRequest, _reply: FastifyReply): Promise<void> {
  try {
    await req.jwtVerify();
    const sid = (req.user as { sid?: string }).sid;
    if (!sid || !(await isSessionActive(sid))) {
      (req as unknown as { user?: unknown }).user = undefined; // treat as anon
    }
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

/** The session id (sid) embedded in the current request's token. */
export function currentSessionId(req: FastifyRequest): string | null {
  const u = (req as unknown as { user?: { sid?: string } }).user;
  return u?.sid ?? null;
}

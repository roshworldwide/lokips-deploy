import type { FastifyRequest } from 'fastify';

/**
 * The caller's address, as the rate limiter keys it. `Fly-Client-IP` is
 * stamped by Fly's edge and cannot be forged by the caller (any
 * client-supplied copy is overwritten), so it is a sounder bucket key than
 * req.ip, which derives from X-Forwarded-For. Falls back to req.ip off-Fly.
 */
export function clientIp(req: FastifyRequest): string {
  const flyIp = req.headers['fly-client-ip'];
  if (typeof flyIp === 'string' && flyIp) return flyIp;
  return req.ip;
}

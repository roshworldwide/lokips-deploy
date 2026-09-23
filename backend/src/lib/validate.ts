import type { FastifyRequest } from 'fastify';
import { z, type ZodTypeAny } from 'zod';
import { BadRequest } from './errors.js';

/**
 * Parse a request component (body / query / params) against a Zod schema.
 * Throws AppError(400) with a flat list of {path,message} on failure.
 */
export function parse<T extends ZodTypeAny>(schema: T, value: unknown): z.infer<T> {
  const r = schema.safeParse(value);
  if (!r.success) {
    const details = r.error.issues.map((i) => ({
      path: i.path.join('.'),
      message: i.message,
    }));
    throw BadRequest('validation failed', details);
  }
  return r.data;
}

export function parseBody<T extends ZodTypeAny>(req: FastifyRequest, schema: T): z.infer<T> {
  return parse(schema, req.body);
}
export function parseQuery<T extends ZodTypeAny>(req: FastifyRequest, schema: T): z.infer<T> {
  return parse(schema, req.query);
}
export function parseParams<T extends ZodTypeAny>(req: FastifyRequest, schema: T): z.infer<T> {
  return parse(schema, req.params);
}

/** Common reusable schemas. */
export const Cursor = z
  .object({
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export const IdParam = z.object({ id: z.string().min(1).max(128) }).strict();

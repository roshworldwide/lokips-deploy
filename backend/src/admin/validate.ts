/**
 * Request parsing for the admin API.
 *
 * Separate from `lib/validate.ts` because that one throws
 * `BadRequest('validation failed', details)`, which serialises as
 * `{ error, details }` — the product API's shape. The admin contract is
 * `{ message }` and the frontend shows that string to the person
 * (`http.ts` reads `message`), so a validation failure here has to arrive in
 * the same envelope as everything else or the portal renders "Something went
 * wrong." for a typo in an email field.
 */
import type { FastifyRequest } from 'fastify';
import type { z, ZodTypeAny } from 'zod';
import { AdminError } from './app.js';

function parse<T extends ZodTypeAny>(schema: T, value: unknown, what: string): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    // One issue, in plain English, with the field name the person can see.
    // The full issue list is deliberately not returned: it is noise to the
    // reader and a description of the schema to anyone else.
    const issue = result.error.issues[0];
    const field = issue.path.join('.');
    throw new AdminError(400, field ? `${field}: ${issue.message}` : `Invalid ${what}.`);
  }
  return result.data;
}

export function body<T extends ZodTypeAny>(req: FastifyRequest, schema: T): z.infer<T> {
  return parse(schema, req.body ?? {}, 'request');
}

export function query<T extends ZodTypeAny>(req: FastifyRequest, schema: T): z.infer<T> {
  return parse(schema, req.query ?? {}, 'query');
}

export function params<T extends ZodTypeAny>(req: FastifyRequest, schema: T): z.infer<T> {
  return parse(schema, req.params ?? {}, 'path');
}

/** `bigint` arrives from pg as a string; the contract wants an ISO string. */
export function iso(at: string | number | null | undefined): string | null {
  if (at === null || at === undefined) return null;
  const ms = Number(at);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

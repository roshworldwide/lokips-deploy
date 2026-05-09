export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const BadRequest = (m: string, details?: unknown) =>
  new AppError(400, 'BadRequest', m, details);
export const Unauthorized = (m = 'authentication required') =>
  new AppError(401, 'Unauthorized', m);
export const Forbidden = (m = 'forbidden') => new AppError(403, 'Forbidden', m);
export const NotFound = (m = 'not found') => new AppError(404, 'NotFound', m);
export const Conflict = (m: string) => new AppError(409, 'Conflict', m);
export const TooMany = (m = 'too many requests') =>
  new AppError(429, 'TooManyRequests', m);

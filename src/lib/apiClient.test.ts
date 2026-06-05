import { describe, it, expect } from 'vitest';
import { ApiError, apiErrorMessage } from '@/lib/apiClient';

describe('apiClient error envelope', () => {
  it('ApiError carries status, code, message, details, requestId', () => {
    const e = new ApiError(409, 'Conflict', 'username already taken', { field: 'username' }, 'req_123');
    expect(e).toBeInstanceOf(Error);
    expect(e.status).toBe(409);
    expect(e.code).toBe('Conflict');
    expect(e.message).toBe('username already taken');
    expect(e.details).toEqual({ field: 'username' });
    expect(e.requestId).toBe('req_123');
  });

  it('apiErrorMessage extracts the message from any error shape', () => {
    expect(apiErrorMessage(new ApiError(400, 'BadRequest', 'bad input'))).toBe('bad input');
    expect(apiErrorMessage(new Error('boom'))).toBe('boom');
    expect(apiErrorMessage('a string error')).toBe('a string error');
    expect(apiErrorMessage({ message: 'objy' })).toBe('objy');
    expect(apiErrorMessage(null)).toBe('Unknown error');
    expect(apiErrorMessage(42)).toBe('Unknown error');
  });
});

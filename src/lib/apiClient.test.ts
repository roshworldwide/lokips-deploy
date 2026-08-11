import { describe, it, expect } from 'vitest';
import {
  ApiError,
  apiErrorMessage,
  friendlyErrorMessage,
  isOfflineError,
  OFFLINE_MESSAGE,
} from '@/lib/apiClient';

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

  it('transport failures are reported as offline, never as a raw network string', () => {
    const netErr = new ApiError(0, 'NetworkError', 'Network Error');
    expect(isOfflineError(netErr)).toBe(true);
    expect(apiErrorMessage(netErr)).toBe(OFFLINE_MESSAGE);
    expect(friendlyErrorMessage(netErr)).toBe(OFFLINE_MESSAGE);

    // A gateway that can't reach the app server reads the same way to a user.
    expect(isOfflineError(new ApiError(503, 'ServiceUnavailable', 'upstream down'))).toBe(true);
  });

  it('real API errors keep the server message', () => {
    const e = new ApiError(409, 'Conflict', 'username already taken');
    expect(isOfflineError(e)).toBe(false);
    expect(friendlyErrorMessage(e)).toBe('username already taken');
  });
});

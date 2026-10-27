import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/apiClient', async (orig) => {
  const actual = await orig<typeof import('@/lib/apiClient')>();
  return { ...actual, apiPost: vi.fn() };
});

import { ApiError, apiPost } from '@/lib/apiClient';
import { logImpression } from '@/lib/api/posts';

describe('logImpression', () => {
  beforeEach(() => {
    vi.mocked(apiPost).mockReset();
  });

  it("'ok' when the server takes it", async () => {
    vi.mocked(apiPost).mockResolvedValue({ ok: true });
    await expect(logImpression('p1')).resolves.toBe('ok');
    expect(vi.mocked(apiPost)).toHaveBeenCalledWith('/posts/p1/impression');
  });

  it.each([
    ['offline (network error)', 0],
    ['rate-limited', 429],
    ['a server error', 500],
    ['unavailable', 503],
  ])("'retry' when %s (%i)", async (_label, status) => {
    vi.mocked(apiPost).mockRejectedValue(new ApiError(status, 'x', 'x'));
    await expect(logImpression('p1')).resolves.toBe('retry');
  });

  it.each([
    ['a malformed id', 400],
    ['a signed-out session', 401],
    ['forbidden', 403],
    ['a deleted post', 404],
  ])("'drop' for %s (%i): sending it again can't succeed", async (_label, status) => {
    vi.mocked(apiPost).mockRejectedValue(new ApiError(status, 'x', 'x'));
    await expect(logImpression('p1')).resolves.toBe('drop');
  });

  it("'retry' for an error that isn't an ApiError", async () => {
    vi.mocked(apiPost).mockRejectedValue(new Error('boom'));
    await expect(logImpression('p1')).resolves.toBe('retry');
  });
});

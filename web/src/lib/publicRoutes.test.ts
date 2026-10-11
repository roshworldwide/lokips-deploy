import { describe, it, expect } from 'vitest';
import { isAuthPath, isPublicPath } from './publicRoutes';

describe('which routes a signed-out visitor may open', () => {
  it('opens the content and discovery pages', () => {
    for (const path of [
      '/',
      '/social',
      '/videos',
      '/ai-network',
      '/search',
      '/search/results',
      '/premium',
      '/services',
      '/help',
    ]) {
      expect(isPublicPath(path), path).toBe(true);
    }
  });

  it('opens the parameterised content pages', () => {
    for (const path of [
      '/tool/abc123',
      '/post/p1',
      '/post/p1/thread/r2',
    ]) {
      expect(isPublicPath(path), path).toBe(true);
    }
  });

  it('gates profiles and Opinions behind sign-in', () => {
    for (const path of [
      '/profile',
      '/profile/arjun',
      '/profile/arjun/followers-following',
      '/followers/arjun',
      '/u/arjun',
      '/opinions',
      '/opinions/climate',
      '/opinions/climate/op-9',
      '/opinions/my-opinions',
    ]) {
      expect(isPublicPath(path), path).toBe(false);
    }
  });

  it('keeps the per-account pages gated', () => {
    for (const path of [
      '/messages',
      '/notifications',
      '/settings',
      '/saved',
      '/publish',
      '/manage-projects',
      '/dashboard',
      '/revenue-analytics',
      '/ads-office',
      '/edit-profile',
      '/analytics',
      '/mobile/create-post',
      '/edit-tool/abc',
    ]) {
      expect(isPublicPath(path), path).toBe(false);
    }
  });

  it('does not let a prefix swallow a sibling route', () => {
    expect(isPublicPath('/tools-admin')).toBe(false);
    expect(isPublicPath('/searching')).toBe(false);
  });

  it('recognises the auth and setup routes separately', () => {
    for (const path of ['/auth', '/login', '/signup', '/onboarding', '/create-company']) {
      expect(isAuthPath(path), path).toBe(true);
    }
    expect(isAuthPath('/social')).toBe(false);
  });
});

import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { env } from '../src/env.js';
import {
  ANDROID_UPDATE_MESSAGE,
  androidBuild,
  compareVersions,
  iosClient,
  isAndroidUpdateRequired,
  isUpdateRequired,
  setLiveIosVersionForTests,
  UPDATE_REQUIRED_MESSAGE,
} from '../src/lib/appUpdate.js';
import { makeApp } from './helpers.js';

const BASE = '/api/v1';
const IOS_45 = 'Lokips/45 CFNetwork/3826.500.111.2.2 Darwin/24.4.0'; // 1.0.19 on the App Store
const IOS_66 = 'Lokips/66 CFNetwork/3860.100.1 Darwin/25.0.0'; // 1.0.20 on the App Store
const IOS_67 = 'Lokips/67 CFNetwork/3860.100.1 Darwin/25.0.0'; // 1.0.21, which sends its version

/** Every iOS update is mandatory (lib/appUpdate.ts). */
describe('compareVersions', () => {
  it('compares number by number', () => {
    expect(compareVersions('1.0.9', '1.0.20')).toBe(-1);
    expect(compareVersions('1.0.20', '1.0.20')).toBe(0);
    expect(compareVersions('1.1', '1.0.99')).toBe(1);
    expect(compareVersions('2', '1.9.9')).toBe(1);
    expect(compareVersions('1.0', '1.0.0')).toBe(0);
  });
});

describe('iosClient', () => {
  it('reads the version a 1.0.21+ build sends', () => {
    expect(iosClient({ 'user-agent': IOS_67, 'x-app-version': '1.0.21', 'x-os-version': '26.0.1' }))
      .toEqual({ version: '1.0.21', osVersion: '26.0.1' });
  });

  it('maps an older build to the version it shipped as', () => {
    expect(iosClient({ 'user-agent': IOS_45 })).toEqual({ version: '1.0.19', osVersion: null });
    expect(iosClient({ 'user-agent': 'Lokips/12 CFNetwork/1 Darwin/23.0.0' })?.version).toBe('1.0.19');
    expect(iosClient({ 'user-agent': 'Lokips/46 CFNetwork/1 Darwin/24.0.0' })?.version).toBe('1.0.20');
    expect(iosClient({ 'user-agent': IOS_66 })?.version).toBe('1.0.20');
  });

  it("doesn't guess for a newer build that sent no version", () => {
    expect(iosClient({ 'user-agent': IOS_67 })).toBeNull();
    expect(iosClient({ 'user-agent': IOS_67, 'x-app-version': 'garbage' })).toBeNull();
  });

  it('never matches anything but the iOS app', () => {
    for (const agent of [
      'okhttp/4.12.0',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
      'LokipsNotificationService/66 CFNetwork/3860.100.1 Darwin/25.0.0',
      'curl/8.7.1',
      undefined,
    ]) {
      expect(iosClient({ 'user-agent': agent }), String(agent)).toBeNull();
    }
  });
});

describe('isUpdateRequired', () => {
  const live = { version: '1.0.21', minimumOsVersion: '17.0' };

  it('refuses anything older than the live version', () => {
    expect(isUpdateRequired({ version: '1.0.20', osVersion: null }, live)).toBe(true);
    expect(isUpdateRequired({ version: '1.0.19', osVersion: null }, live)).toBe(true);
  });

  it('lets the live version, and anything newer (review, TestFlight), through', () => {
    expect(isUpdateRequired({ version: '1.0.21', osVersion: null }, live)).toBe(false);
    expect(isUpdateRequired({ version: '1.0.22', osVersion: null }, live)).toBe(false);
  });

  it('refuses nobody while the live version is unknown', () => {
    expect(isUpdateRequired({ version: '1.0.1', osVersion: null }, null)).toBe(false);
    expect(isUpdateRequired(null, live)).toBe(false);
  });

  it("doesn't refuse a device that can't install the new version", () => {
    const needs18 = { version: '1.0.21', minimumOsVersion: '18.0' };
    expect(isUpdateRequired({ version: '1.0.20', osVersion: null }, needs18)).toBe(false);
    expect(isUpdateRequired({ version: '1.0.20', osVersion: '17.6' }, needs18)).toBe(false);
    expect(isUpdateRequired({ version: '1.0.20', osVersion: '18.1' }, needs18)).toBe(true);
  });
});

describe('androidBuild / isAndroidUpdateRequired', () => {
  it('reads the build only from an Android client', () => {
    expect(androidBuild({ 'x-app-platform': 'android', 'x-app-build': '55' })).toBe(55);
    expect(androidBuild({ 'x-app-build': '55' })).toBeNull();
    expect(androidBuild({ 'x-app-platform': 'android', 'x-app-build': 'x' })).toBeNull();
    expect(androidBuild({ 'x-app-platform': 'android' })).toBeNull();
  });

  it('refuses only builds below a non-zero floor', () => {
    expect(isAndroidUpdateRequired(54, 55)).toBe(true);
    expect(isAndroidUpdateRequired(55, 55)).toBe(false);
    expect(isAndroidUpdateRequired(1, 0)).toBe(false);
    expect(isAndroidUpdateRequired(null, 55)).toBe(false);
  });
});

describe('the API refuses outdated Android apps', () => {
  let app: FastifyInstance;
  const was = env.ANDROID_MIN_VERSION_CODE;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    env.ANDROID_MIN_VERSION_CODE = was;
    await app.close();
  });

  const get = (headers: Record<string, string>) =>
    app.inject({ method: 'GET', url: `${BASE}/users/search?q=a`, headers });

  it('answers 426 below the floor with the Google Play message, 200 at or above it', async () => {
    env.ANDROID_MIN_VERSION_CODE = 55;
    const old = await get({ 'x-app-platform': 'android', 'x-app-build': '54' });
    expect(old.statusCode).toBe(426);
    expect(old.json()).toMatchObject({ code: 'UpdateRequired', message: ANDROID_UPDATE_MESSAGE });
    expect((await get({ 'x-app-platform': 'android', 'x-app-build': '55' })).statusCode).toBe(200);
    expect((await get({})).statusCode).toBe(200);
  });

  it('refuses nobody while the floor is 0', async () => {
    env.ANDROID_MIN_VERSION_CODE = 0;
    expect((await get({ 'x-app-platform': 'android', 'x-app-build': '1' })).statusCode).toBe(200);
  });
});

describe('the API refuses outdated iOS apps', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    setLiveIosVersionForTests(null);
    await app.close();
  });
  afterEach(() => setLiveIosVersionForTests(null));

  const get = (headers: Record<string, string>) =>
    app.inject({ method: 'GET', url: `${BASE}/users/search?q=a`, headers });

  it('answers 426 UpdateRequired to an app older than the live version', async () => {
    setLiveIosVersionForTests({ version: '1.0.20', minimumOsVersion: '17.0' });
    const res = await get({ 'user-agent': IOS_45 });
    expect(res.statusCode).toBe(426);
    expect(res.json()).toMatchObject({ code: 'UpdateRequired', error: 'UpdateRequired', message: UPDATE_REQUIRED_MESSAGE });
  });

  it('serves the live version, newer builds, web and Android', async () => {
    setLiveIosVersionForTests({ version: '1.0.20', minimumOsVersion: '17.0' });
    expect((await get({ 'user-agent': IOS_66 })).statusCode).toBe(200);
    expect((await get({ 'user-agent': IOS_67, 'x-app-version': '1.0.21' })).statusCode).toBe(200);
    expect((await get({ 'user-agent': 'okhttp/4.12.0' })).statusCode).toBe(200);
    expect((await get({ 'user-agent': 'Mozilla/5.0' })).statusCode).toBe(200);
  });

  it('refuses 1.0.20 once 1.0.21 is live, and the header decides for new builds', async () => {
    setLiveIosVersionForTests({ version: '1.0.21', minimumOsVersion: '17.0' });
    expect((await get({ 'user-agent': IOS_66 })).statusCode).toBe(426);
    expect((await get({ 'user-agent': IOS_67, 'x-app-version': '1.0.21' })).statusCode).toBe(200);
    expect((await get({ 'user-agent': IOS_67, 'x-app-version': '1.0.20' })).statusCode).toBe(426);
  });

  it('refuses nobody while the App Store answer is unknown', async () => {
    setLiveIosVersionForTests(null);
    expect((await get({ 'user-agent': IOS_45 })).statusCode).toBe(200);
  });

  it('leaves /health alone', async () => {
    setLiveIosVersionForTests({ version: '9.0.0', minimumOsVersion: '17.0' });
    expect((await app.inject({ method: 'GET', url: '/health', headers: { 'user-agent': IOS_45 } })).statusCode).toBe(200);
  });
});

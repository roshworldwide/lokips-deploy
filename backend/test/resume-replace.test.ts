import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';

const BASE = '/api/v1';

/**
 * The AI parse itself needs a real OPENAI_API_KEY and a network call, which
 * tests don't have (see resume-upload.test.ts — every existing assertion is
 * written around the "no key configured" `parsed: false` outcome). To cover
 * what happens on a *successful* parse — the only branch that writes
 * `data_json` — the parser functions are mocked here so the route logic
 * under test is real, only the OpenAI call is stubbed.
 */
vi.mock('../src/lib/resumeParse.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/resumeParse.js')>();
  return { ...actual, parseResume: vi.fn(), parseResumeSmart: vi.fn() };
});

import { EMPTY_PROFESSIONAL, parseResume, parseResumeSmart, type ProfessionalData } from '../src/lib/resumeParse.js';

const mockedParseResume = vi.mocked(parseResume);
const mockedParseResumeSmart = vi.mocked(parseResumeSmart);

const DATA_A: ProfessionalData = {
  ...EMPTY_PROFESSIONAL,
  currentRole: 'Engineer A',
  currentCompany: 'Acme',
  skills: ['Python', 'Django'],
};

const DATA_B: ProfessionalData = {
  ...EMPTY_PROFESSIONAL,
  currentRole: 'Engineer B',
  skills: ['Go'],
};

function multipart(filename: string, content: Buffer) {
  const boundary = '----lokipsReplaceBoundary';
  const payload = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
        `Content-Type: application/octet-stream\r\n\r\n`,
    ),
    content,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

describe('resume parse replaces the saved profile instead of merging', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('POST /me/resume: uploading a second resume replaces the first, field for field', async () => {
    const user = await signup(app);

    mockedParseResumeSmart.mockResolvedValueOnce({ ok: true, data: DATA_A });
    const { payload, headers } = multipart('first.pdf', Buffer.from('irrelevant bytes'));
    const first = await app.inject({
      method: 'POST',
      url: `${BASE}/professional/me/resume`,
      headers: { ...headers, ...user.auth },
      payload,
    });
    expect(first.statusCode).toBe(200);
    expect(first.json().parsed).toBe(true);

    const me1 = await app.inject({ method: 'GET', url: `${BASE}/professional/me`, headers: user.auth });
    expect(me1.json().data.currentRole).toBe('Engineer A');
    expect(me1.json().data.currentCompany).toBe('Acme');
    expect(me1.json().data.skills).toEqual(['Python', 'Django']);

    mockedParseResumeSmart.mockResolvedValueOnce({ ok: true, data: DATA_B });
    const second1 = multipart('second.pdf', Buffer.from('irrelevant bytes'));
    const second = await app.inject({
      method: 'POST',
      url: `${BASE}/professional/me/resume`,
      headers: { ...second1.headers, ...user.auth },
      payload: second1.payload,
    });
    expect(second.statusCode).toBe(200);

    const me2 = await app.inject({ method: 'GET', url: `${BASE}/professional/me`, headers: user.auth });
    const data = me2.json().data;
    expect(data.currentRole).toBe('Engineer B');
    expect(data.skills).toEqual(['Go']);
    // The old resume's fields must be gone, not merged in alongside the new ones.
    expect(data.currentCompany).toBe('');
  });

  it('POST /me/resume/parse: re-parsing text replaces the first result, field for field', async () => {
    const user = await signup(app);

    mockedParseResume.mockResolvedValueOnce({ ok: true, data: DATA_A });
    const first = await app.inject({
      method: 'POST',
      url: `${BASE}/professional/me/resume/parse`,
      headers: user.auth,
      payload: { text: 'resume text A', fileName: 'a.pdf' },
    });
    expect(first.statusCode).toBe(200);
    expect(first.json().parsed).toBe(true);

    mockedParseResume.mockResolvedValueOnce({ ok: true, data: DATA_B });
    const second = await app.inject({
      method: 'POST',
      url: `${BASE}/professional/me/resume/parse`,
      headers: user.auth,
      payload: { text: 'resume text B', fileName: 'b.pdf' },
    });
    expect(second.statusCode).toBe(200);

    const me = await app.inject({ method: 'GET', url: `${BASE}/professional/me`, headers: user.auth });
    const data = me.json().data;
    expect(data.currentRole).toBe('Engineer B');
    expect(data.skills).toEqual(['Go']);
    expect(data.currentCompany).toBe('');
  });

  it('a failed parse leaves the previously saved profile untouched', async () => {
    const user = await signup(app);

    mockedParseResume.mockResolvedValueOnce({ ok: true, data: DATA_A });
    await app.inject({
      method: 'POST',
      url: `${BASE}/professional/me/resume/parse`,
      headers: user.auth,
      payload: { text: 'resume text A', fileName: 'a.pdf' },
    });

    mockedParseResume.mockResolvedValueOnce({ ok: false, reason: 'unreadable', message: 'could not read the text' });
    const failed = await app.inject({
      method: 'POST',
      url: `${BASE}/professional/me/resume/parse`,
      headers: user.auth,
      payload: { text: 'x', fileName: 'bad.pdf' },
    });
    expect(failed.statusCode).toBe(200);
    expect(failed.json().parsed).toBe(false);

    const me = await app.inject({ method: 'GET', url: `${BASE}/professional/me`, headers: user.auth });
    // Still Engineer A's saved data — an unreadable re-parse didn't wipe it.
    expect(me.json().data.currentRole).toBe('Engineer A');
  });
});

describe('POST /me/resume/reparse — backward-compat alias for retired clients', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('no longer 404s, and behaves like /me/resume/parse for a JSON body', async () => {
    const user = await signup(app);
    mockedParseResume.mockResolvedValueOnce({ ok: true, data: DATA_A });
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/professional/me/resume/reparse`,
      headers: user.auth,
      payload: { text: 'resume text A', fileName: 'a.pdf' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().parsed).toBe(true);

    const me = await app.inject({ method: 'GET', url: `${BASE}/professional/me`, headers: user.auth });
    expect(me.json().data.currentRole).toBe('Engineer A');
  });

  it('behaves like /me/resume for a multipart file upload', async () => {
    const user = await signup(app);
    mockedParseResumeSmart.mockResolvedValueOnce({ ok: true, data: DATA_B });
    const { payload, headers } = multipart('old_client.pdf', Buffer.from('irrelevant bytes'));
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/professional/me/resume/reparse`,
      headers: { ...headers, ...user.auth },
      payload,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().resumeName).toBe('old_client.pdf');

    const me = await app.inject({ method: 'GET', url: `${BASE}/professional/me`, headers: user.auth });
    expect(me.json().data.currentRole).toBe('Engineer B');
  });
});

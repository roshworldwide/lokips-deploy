import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';

const BASE = '/api/v1';

/**
 * The full document the three clients send: web `src/lib/api/professional.ts`,
 * Android `data/model/Professional.kt`, and — for reading — Corporate View's
 * `src/lib/lokipsData.ts`. The schema is `.strict()`, so any field the server
 * doesn't know about fails the whole save; that is exactly what happened when
 * the clients grew `skillLevels` / `projects` / `languages` / `awards` and the
 * extra profile links and the server hadn't.
 */
const FULL = {
  fullName: 'Arjun Mehta',
  currentRole: 'Staff Engineer',
  currentCompany: 'Acme',
  industry: 'Software',
  yearsOfExperience: '8',
  summary: 'Builds things.',
  experiences: [
    {
      company: 'Acme',
      title: 'Staff Engineer',
      employmentType: 'Full-time',
      startDate: 'Jan 2022',
      endDate: 'Present',
      current: true,
      location: 'Bengaluru',
      description: ['Led the platform team'],
      achievements: ['Cut p99 by 40%'],
      technologies: ['TypeScript', 'Postgres'],
    },
  ],
  education: [
    {
      institution: 'IIT Bombay',
      degree: 'B.Tech',
      fieldOfStudy: 'Computer Science',
      startYear: '2016',
      endYear: '2020',
      grade: '9.1',
      location: 'Mumbai',
      description: 'Robotics club',
    },
  ],
  skills: ['TypeScript', 'Postgres'],
  skillLevels: [
    { skill: 'TypeScript', proficiency: 'Expert' },
    { skill: 'Postgres', proficiency: 'Advanced' },
  ],
  certifications: [
    {
      name: 'AWS SAA',
      issuer: 'Amazon',
      year: '2023',
      credentialId: 'ABC-123',
      credentialUrl: 'https://example.com/cred',
      expiryDate: '2026',
      noExpiry: false,
    },
  ],
  projects: [
    {
      title: 'Lokips',
      description: 'A network',
      technologies: ['React'],
      githubUrl: 'https://github.com/x/y',
      liveUrl: 'https://lokips.com',
      imageUrl: 'https://img.example/1.png',
      featured: true,
    },
  ],
  languages: [
    { language: 'English', proficiency: 'Fluent' },
    { language: 'Hindi', proficiency: 'Native' },
  ],
  awards: [{ title: 'Best Paper', organization: 'ACM', year: '2021', description: 'For X' }],
  achievements: ['Spoke at a conference'],
  portfolioUrl: 'https://portfolio.example',
  linkedinUrl: 'https://linkedin.com/in/x',
  githubUrl: 'https://github.com/x',
  websiteUrl: 'https://example.com',
  twitterUrl: 'https://x.com/x',
  leetcodeUrl: 'https://leetcode.com/x',
  codeforcesUrl: 'https://codeforces.com/profile/x',
  hackerrankUrl: 'https://hackerrank.com/x',
  behanceUrl: 'https://behance.net/x',
  dribbbleUrl: 'https://dribbble.com/x',
};

describe('professional details', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('accepts and returns the whole document every client sends', async () => {
    const me = await signup(app);
    const put = await app.inject({ method: 'PUT', url: `${BASE}/professional/me`, headers: me.auth, payload: FULL });
    expect(put.statusCode).toBe(200);
    expect(put.json().data).toMatchObject(FULL);

    const got = await app.inject({ method: 'GET', url: `${BASE}/professional/me`, headers: me.auth });
    expect(got.statusCode).toBe(200);
    expect(got.json().data).toMatchObject(FULL);
    // The resume file is never stored server-side, so no URL is ever handed back.
    expect(got.json()).not.toHaveProperty('resumeUrl');
    expect(got.json()).toHaveProperty('resumeName');
    expect(got.json()).toHaveProperty('parsingAvailable');
  });

  /**
   * The Lokips profile shows a "Corporate View" control only once there is a
   * published CV behind it — a fresh account (or one with an empty document)
   * must look 100% social.
   */
  it('cvPublished flips only when professional content is saved', async () => {
    const me = await signup(app);
    const before = (await app.inject({ method: 'GET', url: `${BASE}/users/${me.user.username}` })).json().user;
    expect(before.cvPublished).toBe(false);

    // An explicit save with no content is still not a published CV.
    await app.inject({ method: 'PUT', url: `${BASE}/professional/me`, headers: me.auth, payload: { summary: 'Hello' } });
    expect((await app.inject({ method: 'GET', url: `${BASE}/auth/me`, headers: me.auth })).json().user.cvPublished).toBe(false);

    await app.inject({ method: 'PUT', url: `${BASE}/professional/me`, headers: me.auth, payload: { skills: ['Go'] } });
    expect((await app.inject({ method: 'GET', url: `${BASE}/users/${me.user.username}` })).json().user.cvPublished).toBe(true);
  });

  /**
   * `PUT /me/publish` and `canPublish`/`published` on `GET /me` exist only so
   * the iOS "Publish Corporate View" switch (built for an explicit publish
   * step) works unmodified against this fork, which auto-publishes on save —
   * there is no separate draft state to flip.
   */
  it('GET /me exposes canPublish/published; PUT /me/publish is a no-op once there is content', async () => {
    const me = await signup(app);
    const before = (await app.inject({ method: 'GET', url: `${BASE}/professional/me`, headers: me.auth })).json();
    expect(before.canPublish).toBe(false);
    expect(before.published).toBe(false);

    const early = await app.inject({ method: 'PUT', url: `${BASE}/professional/me/publish`, headers: me.auth });
    expect(early.statusCode).toBe(400);

    await app.inject({ method: 'PUT', url: `${BASE}/professional/me`, headers: me.auth, payload: { skills: ['Go'] } });
    const after = (await app.inject({ method: 'GET', url: `${BASE}/professional/me`, headers: me.auth })).json();
    expect(after.canPublish).toBe(true);
    expect(after.published).toBe(true);

    const publish = await app.inject({ method: 'PUT', url: `${BASE}/professional/me/publish`, headers: me.auth });
    expect(publish.statusCode).toBe(200);
    expect(publish.json()).toEqual({ ok: true, published: true });
  });

  it('mirrors the headline fields onto the user row', async () => {
    const me = await signup(app);
    await app.inject({ method: 'PUT', url: `${BASE}/professional/me`, headers: me.auth, payload: FULL });
    const user = (await app.inject({ method: 'GET', url: `${BASE}/users/${me.user.username}` })).json().user;
    expect(user.currentRole).toBe('Staff Engineer');
    expect(user.professionalCompany).toBe('Acme');
    expect(user.skills).toEqual(['TypeScript', 'Postgres']);
  });

  /**
   * Corporate View (corporateview.lokips.com/{username}) reads this endpoint
   * unauthenticated and renders skill tiers, projects and awards straight from
   * it — those sections were permanently empty while the server dropped the
   * fields on save.
   */
  it('serves the rich document publicly for Corporate View', async () => {
    const me = await signup(app);
    await app.inject({ method: 'PUT', url: `${BASE}/professional/me`, headers: me.auth, payload: FULL });

    const pub = await app.inject({ method: 'GET', url: `${BASE}/professional/${me.user.username}` });
    expect(pub.statusCode).toBe(200);
    const data = pub.json().data;
    expect(data.skillLevels).toHaveLength(2);
    expect(data.projects[0].title).toBe('Lokips');
    expect(data.awards[0].organization).toBe('ACM');
    expect(data.websiteUrl).toBe('https://example.com');
    expect(data.experiences[0].current).toBe(true);
    expect(data.experiences[0].technologies).toEqual(['TypeScript', 'Postgres']);
    expect(data.education[0].description).toBe('Robotics club');
    expect(data.certifications[0].credentialUrl).toBe('https://example.com/cred');
  });

  it('unknown fields are rejected rather than silently dropped', async () => {
    const me = await signup(app);
    const res = await app.inject({
      method: 'PUT',
      url: `${BASE}/professional/me`,
      headers: me.auth,
      payload: { ...FULL, somethingNew: 'x' },
    });
    expect(res.statusCode).toBe(400);
  });

  /**
   * The resume file is extracted to text in the browser and never uploaded —
   * all three clients POST `{ text, fileName }` here. Without an API key the
   * route still has to answer honestly (and save the filename label) rather
   * than 404 or throw.
   */
  it('takes already-extracted resume text and never persists it', async () => {
    const me = await signup(app);
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/professional/me/resume/parse`,
      headers: me.auth,
      payload: { text: 'Jane Doe — Staff Engineer at Acme. '.repeat(20), fileName: 'jane.pdf' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.ok).toBe(true);
    expect(body.resumeName).toBe('jane.pdf');
    // With no OPENAI_API_KEY in tests, parsing is unavailable — the contract is
    // a typed "not parsed" result, never a 5xx.
    expect(typeof body.parsed).toBe('boolean');
    expect(typeof body.message).toBe('string');

    // The label persists so "Resume Import" can show status across sessions...
    const me1 = await app.inject({ method: 'GET', url: `${BASE}/professional/me`, headers: me.auth });
    expect(me1.json().resumeName).toBe('jane.pdf');

    // ...and DELETE clears it.
    expect((await app.inject({ method: 'DELETE', url: `${BASE}/professional/me/resume`, headers: me.auth })).statusCode).toBe(200);
    const me2 = await app.inject({ method: 'GET', url: `${BASE}/professional/me`, headers: me.auth });
    expect(me2.json().resumeName).toBeNull();
  });

  it('a re-parse without a filename keeps the existing label', async () => {
    const me = await signup(app);
    await app.inject({
      method: 'POST',
      url: `${BASE}/professional/me/resume/parse`,
      headers: me.auth,
      payload: { text: 'x'.repeat(500), fileName: 'first.pdf' },
    });
    const again = await app.inject({
      method: 'POST',
      url: `${BASE}/professional/me/resume/parse`,
      headers: me.auth,
      payload: { text: 'x'.repeat(500) },
    });
    expect(again.json().resumeName).toBe('first.pdf');
  });
});

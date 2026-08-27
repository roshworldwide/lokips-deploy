import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';

const BASE = '/api/v1';

/**
 * The iOS Professional/Corporate View rewrite (2026-08-28) introduced fields
 * that existed on no client and no server: skill levels, projects, languages,
 * awards, seven extra links, and richer experience/education/certification
 * entries. `ProfessionalSchema` is `.strict()`, so saving from that build
 * returned 400 and the whole Professional form was unusable.
 */
describe('professional: extended fields', () => {
  let app: FastifyInstance;
  let me: TestUser;

  beforeAll(async () => {
    app = await makeApp();
    me = await signup(app);
  });
  afterAll(async () => {
    await app.close();
  });

  /** Exactly what the iOS client now encodes. */
  const iosPayload = {
    currentRole: 'Staff Engineer',
    currentCompany: 'Lokips',
    industry: 'Technology',
    yearsOfExperience: '8',
    summary: 'Builds things.',
    experiences: [
      {
        company: 'Lokips',
        title: 'Staff Engineer',
        employmentType: 'Full-time',
        startDate: 'Jan 2024',
        endDate: '',
        current: true,
        location: 'Bengaluru',
        description: ['Led the iOS rewrite'],
        achievements: ['Shipped 1.0'],
        technologies: ['Swift', 'SwiftUI'],
      },
    ],
    education: [
      {
        institution: 'IIT',
        degree: 'BTech',
        fieldOfStudy: 'CS',
        startYear: '2016',
        endYear: '2020',
        grade: '9.1',
        location: 'Delhi',
        description: 'Thesis on distributed systems',
      },
    ],
    skills: ['Swift', 'TypeScript'],
    skillLevels: [
      { skill: 'Swift', proficiency: 'Expert' },
      { skill: 'TypeScript', proficiency: 'Advanced' },
    ],
    certifications: [
      {
        name: 'AWS SA',
        issuer: 'Amazon',
        year: '2023',
        credentialId: 'ABC-123',
        credentialUrl: 'https://verify.example.com/abc',
        expiryDate: '2027-01-01',
        noExpiry: false,
      },
    ],
    projects: [
      {
        title: 'Lokips iOS',
        description: 'The app',
        technologies: ['Swift'],
        githubUrl: 'https://github.com/x/y',
        liveUrl: 'https://lokips.com',
        imageUrl: '',
        featured: true,
      },
    ],
    languages: [
      { language: 'English', proficiency: 'Native' },
      { language: 'Hindi', proficiency: 'Fluent' },
    ],
    awards: [{ title: 'Best App', organization: 'Somebody', year: '2026', description: 'For the app' }],
    achievements: ['Something'],
    portfolioUrl: 'https://p.example.com',
    linkedinUrl: 'https://linkedin.com/in/x',
    githubUrl: 'https://github.com/x',
    websiteUrl: 'https://me.example.com',
    twitterUrl: 'https://x.com/x',
    leetcodeUrl: 'https://leetcode.com/x',
    codeforcesUrl: 'https://codeforces.com/profile/x',
    hackerrankUrl: 'https://hackerrank.com/x',
    behanceUrl: 'https://behance.net/x',
    dribbbleUrl: 'https://dribbble.com/x',
  };

  it('accepts the full iOS payload and round-trips every field', async () => {
    const put = await app.inject({
      method: 'PUT',
      url: `${BASE}/professional/me`,
      headers: me.auth,
      payload: iosPayload,
    });
    expect(put.statusCode, put.body).toBe(200);

    const got = await app.inject({ method: 'GET', url: `${BASE}/professional/me`, headers: me.auth });
    const d = got.json().data;

    // Sub-fields used to be silently stripped by the nested schemas.
    expect(d.experiences[0].current).toBe(true);
    expect(d.experiences[0].employmentType).toBe('Full-time');
    expect(d.experiences[0].technologies).toEqual(['Swift', 'SwiftUI']);
    expect(d.education[0].description).toBe('Thesis on distributed systems');
    expect(d.certifications[0].credentialId).toBe('ABC-123');
    expect(d.certifications[0].noExpiry).toBe(false);
    // Top-level additions used to be a hard 400.
    expect(d.skillLevels).toHaveLength(2);
    expect(d.projects[0].featured).toBe(true);
    expect(d.languages[0]).toEqual({ language: 'English', proficiency: 'Native' });
    expect(d.awards[0].title).toBe('Best App');
    expect(d.leetcodeUrl).toBe('https://leetcode.com/x');
    expect(d.dribbbleUrl).toBe('https://dribbble.com/x');
  });

  it('a web-shaped save does not wipe the fields only iOS knows about', async () => {
    // The web form posts exactly the original 13 keys and nothing else.
    const webPayload = {
      currentRole: 'Principal Engineer',
      currentCompany: 'Lokips',
      industry: 'Technology',
      yearsOfExperience: '9',
      summary: 'Updated from web.',
      experiences: [],
      education: [],
      skills: ['Swift'],
      certifications: [],
      achievements: [],
      portfolioUrl: '',
      linkedinUrl: '',
      githubUrl: '',
    };
    const put = await app.inject({
      method: 'PUT',
      url: `${BASE}/professional/me`,
      headers: me.auth,
      payload: webPayload,
    });
    expect(put.statusCode, put.body).toBe(200);

    const d = (await app.inject({ method: 'GET', url: `${BASE}/professional/me`, headers: me.auth })).json().data;
    // What web sent is applied…
    expect(d.currentRole).toBe('Principal Engineer');
    expect(d.experiences).toEqual([]);
    // …and what it never mentioned survives.
    expect(d.projects).toHaveLength(1);
    expect(d.languages).toHaveLength(2);
    expect(d.awards).toHaveLength(1);
    expect(d.skillLevels).toHaveLength(2);
    expect(d.dribbbleUrl).toBe('https://dribbble.com/x');
  });

  it('still lets a client clear a field it sends explicitly', async () => {
    const put = await app.inject({
      method: 'PUT',
      url: `${BASE}/professional/me`,
      headers: me.auth,
      payload: { projects: [], dribbbleUrl: '' },
    });
    expect(put.statusCode, put.body).toBe(200);
    const d = (await app.inject({ method: 'GET', url: `${BASE}/professional/me`, headers: me.auth })).json().data;
    expect(d.projects).toEqual([]);
    expect(d.dribbbleUrl).toBe('');
    // Untouched neighbours are still there.
    expect(d.languages).toHaveLength(2);
  });

  it('does not wipe the Edit Profile headline when the professional form is blank', async () => {
    const u = await signup(app);
    // Set the headline through Edit Profile, which owns these columns.
    const patch = await app.inject({
      method: 'PATCH',
      url: `${BASE}/users/me`,
      headers: u.auth,
      payload: { currentRole: 'Head of Design', professionalCompany: 'Acme', skills: ['Figma'] },
    });
    expect(patch.statusCode, patch.body).toBe(200);

    // Now save a professional document that says nothing about them.
    const put = await app.inject({
      method: 'PUT',
      url: `${BASE}/professional/me`,
      headers: u.auth,
      payload: { summary: 'Just a summary.', currentRole: '', currentCompany: '', skills: [] },
    });
    expect(put.statusCode, put.body).toBe(200);

    const me = (await app.inject({ method: 'GET', url: `${BASE}/auth/me`, headers: u.auth })).json().user;
    expect(me.currentRole).toBe('Head of Design');
    expect(me.professionalCompany).toBe('Acme');
    expect(me.skills).toEqual(['Figma']);
  });

  it('rejects an out-of-range proficiency and a blank skill entry', async () => {
    const bad = await app.inject({
      method: 'PUT',
      url: `${BASE}/professional/me`,
      headers: me.auth,
      payload: { skillLevels: [{ skill: 'Swift', proficiency: 'Wizard' }] },
    });
    expect(bad.statusCode).toBe(400);

    const blank = await app.inject({
      method: 'PUT',
      url: `${BASE}/professional/me`,
      headers: me.auth,
      payload: { skillLevels: [{ skill: '', proficiency: 'Expert' }] },
    });
    expect(blank.statusCode).toBe(400);
  });
});

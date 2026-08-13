import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';

/**
 * The 2026-08-11 client issue list, Work section:
 *
 *  • "If a user applies to a job at no condition that user must be allowed to
 *    apply for that same job again. Presently it's allowing user to apply
 *    multiple times to a same job by same company."
 *  • "Clicking an applicant redirects to the user profile — no, it should open
 *    the user's application" → the application has to carry the whole form.
 *  • Actioned applications move under their own status section.
 */
describe('job applications — one per person, full answers, status moves', () => {
  let app: FastifyInstance;
  let company: TestUser;
  let applicant: TestUser;
  let jobId: string;

  beforeAll(async () => {
    app = await makeApp();
    company = await signup(app, { type: 'company', name: 'Acme Inc' });
    applicant = await signup(app, { name: 'Ada Lovelace' });

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/jobs',
      headers: company.auth,
      payload: { title: 'Staff Engineer', company: 'Acme Inc', description: 'Build things.' },
    });
    expect(res.statusCode).toBe(201);
    jobId = res.json().job.id;
  });

  afterAll(async () => {
    await app?.close();
  });

  const applyPayload = {
    coverNote: 'Here is my cover letter.',
    phone: '+91 90000 00000',
    currentRole: 'Senior Engineer',
    experience: '5-8 years',
    expectedSalary: '₹40L',
    noticePeriod: '30 days',
    whyInterested: 'I want to work on the Web Network.',
  };

  it('accepts the first application and persists every field of the form', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/jobs/${jobId}/apply`,
      headers: applicant.auth,
      payload: applyPayload,
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ ok: true, status: 'pending' });

    const list = await app.inject({
      method: 'GET',
      url: `/api/v1/jobs/${jobId}/applications`,
      headers: company.auth,
    });
    expect(list.statusCode).toBe(200);
    const [row] = list.json().applications;
    // Everything the apply form collects must survive to the publisher's view.
    expect(row).toMatchObject({
      applicantId: applicant.user.id,
      name: 'Ada Lovelace',
      status: 'pending',
      coverNote: applyPayload.coverNote,
      phone: applyPayload.phone,
      currentRole: applyPayload.currentRole,
      experience: applyPayload.experience,
      expectedSalary: applyPayload.expectedSalary,
      noticePeriod: applyPayload.noticePeriod,
      whyInterested: applyPayload.whyInterested,
    });
    expect(row.email).toBe(applicant.user.email);
  });

  it('refuses a second application to the same job with 409', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/jobs/${jobId}/apply`,
      headers: applicant.auth,
      payload: { coverNote: 'Trying again' },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('Conflict');
    expect(res.json().message).toMatch(/already applied/i);

    // …and no duplicate row was created.
    const list = await app.inject({
      method: 'GET',
      url: `/api/v1/jobs/${jobId}/applications`,
      headers: company.auth,
    });
    expect(list.json().applications).toHaveLength(1);
  });

  it('refuses withdrawal, so re-applying is impossible', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/jobs/${jobId}/apply`,
      headers: applicant.auth,
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().message).toMatch(/cannot be withdrawn/i);

    // The application is still there — the loophole is closed.
    const list = await app.inject({
      method: 'GET',
      url: `/api/v1/jobs/${jobId}/applications`,
      headers: company.auth,
    });
    expect(list.json().applications).toHaveLength(1);
  });

  it('reports the viewer\'s own application state on the job payload', async () => {
    const mine = await app.inject({ method: 'GET', url: `/api/v1/jobs/${jobId}`, headers: applicant.auth });
    expect(mine.json().job).toMatchObject({ hasApplied: true, applicationStatus: 'pending' });

    // A stranger sees a clean job, and so does an anonymous visitor.
    const other = await signup(app);
    const theirs = await app.inject({ method: 'GET', url: `/api/v1/jobs/${jobId}`, headers: other.auth });
    expect(theirs.json().job).toMatchObject({ hasApplied: false, applicationStatus: null });

    const anon = await app.inject({ method: 'GET', url: `/api/v1/jobs/${jobId}` });
    expect(anon.json().job.hasApplied).toBe(false);

    // The list endpoint carries it too (the Apply button is rendered there).
    const list = await app.inject({ method: 'GET', url: '/api/v1/jobs', headers: applicant.auth });
    const listed = list.json().jobs.find((j: { id: string }) => j.id === jobId);
    expect(listed.hasApplied).toBe(true);
  });

  it('moves an application to the status the publisher picks', async () => {
    for (const status of ['shortlisted', 'accepted', 'rejected'] as const) {
      const patch = await app.inject({
        method: 'PATCH',
        url: `/api/v1/jobs/${jobId}/applications/${applicant.user.id}`,
        headers: company.auth,
        payload: { status },
      });
      expect(patch.statusCode).toBe(200);

      const list = await app.inject({
        method: 'GET',
        url: `/api/v1/jobs/${jobId}/applications`,
        headers: company.auth,
      });
      expect(list.json().applications[0].status).toBe(status);

      // The applicant sees the decision on the job itself.
      const job = await app.inject({ method: 'GET', url: `/api/v1/jobs/${jobId}`, headers: applicant.auth });
      expect(job.json().job.applicationStatus).toBe(status);
    }
  });

  it('still blocks applying to your own job', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/jobs/${jobId}/apply`,
      headers: company.auth,
      payload: {},
    });
    expect(res.statusCode).toBe(400);
  });
});

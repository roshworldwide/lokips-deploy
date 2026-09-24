/**
 * Company subscription prices (Blank 60.pdf, 24 Sep 2026): Portfolio ₹1,999
 * and Bureaucrat ₹2,999 a month; yearly stays 12 × monthly. Individual prices
 * are unchanged. The plan follows the ACCOUNT, so a company can't buy at the
 * individual price and an individual can't buy the company plan.
 */
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeApp, signup } from './helpers.js';

const BASE = '/api/v1';
let app: FastifyInstance;

beforeAll(async () => {
  app = await makeApp();
});
afterAll(async () => {
  await app.close();
});

const subscribe = async (auth: Record<string, string>, payload: Record<string, unknown>) =>
  app.inject({ method: 'POST', url: `${BASE}/premium/subscribe`, headers: auth, payload });

describe('company plan pricing', () => {
  it.each([
    ['portfolio', 'monthly', 1999],
    ['portfolio', 'yearly', 23988],
    ['bureaucrat', 'monthly', 2999],
    ['bureaucrat', 'yearly', 35988],
  ])('company %s %s costs ₹%i', async (tier, period, amount) => {
    const co = await signup(app, { type: 'company', name: 'Acme Pvt Ltd' });
    const res = await subscribe(co.auth, { tier, plan: 'group', period });
    expect(res.statusCode).toBe(201);
    expect(res.json().order.amountInr).toBe(amount);
  });

  it('a company that omits the plan still pays the company price', async () => {
    const co = await signup(app, { type: 'company', name: 'Beta Pvt Ltd' });
    const res = await subscribe(co.auth, { tier: 'bureaucrat' });
    expect(res.json().order.amountInr).toBe(2999);
  });

  it('a company cannot buy at the individual price', async () => {
    const co = await signup(app, { type: 'company', name: 'Gamma Pvt Ltd' });
    expect((await subscribe(co.auth, { tier: 'portfolio', plan: 'individual' })).statusCode).toBe(400);
    const viaOrders = await app.inject({
      method: 'POST',
      url: `${BASE}/payments/orders`,
      headers: co.auth,
      payload: { kind: 'premium', ref: { tier: 'portfolio', plan: 'individual', period: 'monthly' } },
    });
    expect(viaOrders.statusCode).toBe(400);
  });

  it('an individual cannot buy the company plan, and individual prices are unchanged', async () => {
    const u = await signup(app);
    expect((await subscribe(u.auth, { tier: 'portfolio', plan: 'group' })).statusCode).toBe(400);
    expect((await subscribe(u.auth, { tier: 'portfolio' })).json().order.amountInr).toBe(499);
    const u2 = await signup(app);
    expect((await subscribe(u2.auth, { tier: 'bureaucrat', plan: 'individual', period: 'yearly' })).json().order.amountInr).toBe(10999);
  });
});

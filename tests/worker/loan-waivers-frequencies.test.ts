import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { app } from '../../src/worker/app';
import type { Env } from '../../src/worker/env';
import { addDays, addMonths } from '../../src/shared/finance/dates';

const BASE = 'http://localhost';
const PASSWORD = 'Credibas2026x';

async function call(
  method: string,
  path: string,
  options: { cookie?: string; body?: unknown } = {},
): Promise<Response> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.cookie) headers.cookie = options.cookie;
  headers['cf-connecting-ip'] = '10.5.0.1';

  return app.fetch(
    new Request(`${BASE}${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    }),
    env as unknown as Env,
    { waitUntil: () => undefined, passThroughOnException: () => undefined } as never,
  );
}

async function setup(suffix: string): Promise<{ cookie: string; clientId: string }> {
  const email = `waivers-${suffix}@credibas.test`;
  const registered = await call('POST', '/api/auth/register', {
    body: { fullName: `Persona ${suffix}`, email, password: PASSWORD, acceptTerms: true },
  });
  expect(registered.status).toBe(201);
  await env.DB.prepare(`UPDATE users SET email_verified_at = ? WHERE email = ?`).bind(Date.now(), email).run();

  const login = await call('POST', '/api/auth/login', { body: { email, password: PASSWORD } });
  expect(login.status).toBe(200);
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0] as string;

  const orgResponse = await call('POST', '/api/organizations', {
    cookie,
    body: { name: `Financiera ${suffix}`, currency: 'NIO', timezone: 'America/Managua' },
  });
  expect(orgResponse.status).toBe(201);

  const clientResponse = await call('POST', '/api/clients', {
    cookie,
    body: {
      fullName: `Cliente ${suffix}`,
      identification: null,
      phone: '8888-0000',
      email: null,
      address: null,
      references: [],
      notes: null,
      status: 'active',
    },
  });
  expect(clientResponse.status).toBe(201);
  const clientId = ((await clientResponse.json()) as { clientId: string }).clientId;
  return { cookie, clientId };
}

async function createLoan(
  cookie: string,
  clientId: string,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const today = new Date().toISOString().slice(0, 10);
  const response = await call('POST', '/api/loans', {
    cookie,
    body: {
      clientId,
      currency: 'NIO',
      principalCents: 100_000,
      interestRateBps: 0,
      amortizationMethod: 'flat_interest',
      installmentCount: 2,
      frequency: 'monthly',
      customDays: null,
      disbursementDate: today,
      firstDueDate: addMonths(today, 1),
      feeCents: 0,
      lateFeeDailyBps: 0,
      graceDays: 0,
      notes: null,
      ...overrides,
    },
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { loanId: string }).loanId;
}

interface InstallmentPayload {
  id: string;
  dueDate: string;
  interestCents: number;
  totalCents: number;
  lateFeeAccruedCents: number;
}

interface LoanDetail {
  loan: {
    status: string;
    totalInterestCents: number;
    metrics: { outstandingCents: number };
  };
  installments: InstallmentPayload[];
}

async function detail(cookie: string, loanId: string): Promise<LoanDetail> {
  const response = await call('GET', `/api/loans/${loanId}`, { cookie });
  expect(response.status).toBe(200);
  return (await response.json()) as LoanDetail;
}

describe('frecuencias ampliadas', () => {
  it('genera cuotas trimestrales cada 3 meses y anuales cada 12', async () => {
    const { cookie, clientId } = await setup('freq');
    const today = new Date().toISOString().slice(0, 10);

    const quarterlyLoan = await createLoan(cookie, clientId, {
      installmentCount: 4,
      frequency: 'quarterly',
      firstDueDate: addMonths(today, 3),
    });
    const quarterly = await detail(cookie, quarterlyLoan);
    expect(quarterly.installments.map((item) => item.dueDate)).toEqual([
      addMonths(today, 3),
      addMonths(today, 6),
      addMonths(today, 9),
      addMonths(today, 12),
    ]);

    const preview = await call('POST', '/api/loans/preview', {
      cookie,
      body: {
        principalCents: 120_000,
        interestRateBps: 1200,
        amortizationMethod: 'fixed_installment',
        installmentCount: 3,
        frequency: 'yearly',
        customDays: null,
        firstDueDate: addMonths(today, 12),
        feeCents: 0,
      },
    });
    expect(preview.status).toBe(200);
    const payload = (await preview.json()) as { schedule: Array<{ dueDate: string }> };
    expect(payload.schedule.map((item) => item.dueDate)).toEqual([
      addMonths(today, 12),
      addMonths(today, 24),
      addMonths(today, 36),
    ]);
  });
});

describe('condonaciones de interés y mora', () => {
  it('condona interés parcialmente, reduce saldos y audita; rechaza excesos', async () => {
    const { cookie, clientId } = await setup('interes');
    const loanId = await createLoan(cookie, clientId, { interestRateBps: 2000, installmentCount: 2 });
    const before = await detail(cookie, loanId);
    const first = before.installments[0];
    expect(first).toBeTruthy();
    expect(first!.interestCents).toBeGreaterThan(200);
    const waiveCents = 100;
    const outstandingBefore = before.loan.metrics.outstandingCents;
    const totalInterestBefore = before.loan.totalInterestCents;

    const created = await call('POST', `/api/loans/${loanId}/waivers`, {
      cookie,
      body: {
        installmentId: first!.id,
        component: 'interest',
        amountCents: waiveCents,
        reason: 'Acuerdo comercial con el cliente',
      },
    });
    expect(created.status).toBe(201);
    const waiverId = ((await created.json()) as { waiverId: string }).waiverId;

    const after = await detail(cookie, loanId);
    const afterFirst = after.installments[0]!;
    expect(afterFirst.interestCents).toBe(first!.interestCents - waiveCents);
    expect(afterFirst.totalCents).toBe(first!.totalCents - waiveCents);
    expect(after.loan.metrics.outstandingCents).toBe(outstandingBefore - waiveCents);
    expect(after.loan.totalInterestCents).toBe(totalInterestBefore - waiveCents);

    const listed = await call('GET', `/api/loans/${loanId}/waivers`, { cookie });
    expect(listed.status).toBe(200);
    const items = ((await listed.json()) as {
      items: Array<{ id: string; component: string; amountCents: number }>;
    }).items;
    expect(items.find((item) => item.id === waiverId)).toMatchObject({ component: 'interest', amountCents: waiveCents });

    const audit = await env.DB.prepare(
      `SELECT COUNT(*) AS total FROM audit_logs WHERE action = 'loan.waiver_created' AND entity_id = ?`,
    )
      .bind(waiverId)
      .first<{ total: number }>();
    expect(Number(audit?.total ?? 0)).toBe(1);

    const excess = await call('POST', `/api/loans/${loanId}/waivers`, {
      cookie,
      body: {
        installmentId: first!.id,
        component: 'interest',
        amountCents: 9_999_999,
        reason: 'Intento de condonar de más',
      },
    });
    expect(excess.status).toBe(409);
  });

  it('condona mora devengada no pagada y rechaza excesos', async () => {
    const { cookie, clientId } = await setup('mora');
    const today = new Date().toISOString().slice(0, 10);
    const loanId = await createLoan(cookie, clientId, {
      installmentCount: 2,
      frequency: 'monthly',
      disbursementDate: addDays(today, -20),
      firstDueDate: addDays(today, -10),
      lateFeeDailyBps: 100,
      graceDays: 0,
    });

    const payment = await call('POST', '/api/payments', {
      cookie,
      body: { loanId, amountCents: 1_000, method: 'cash', paidAt: today, mode: 'regular' },
    });
    expect(payment.status).toBe(201);

    const before = await detail(cookie, loanId);
    const target = before.installments[0]!;
    expect(target.lateFeeAccruedCents).toBeGreaterThan(500);
    const outstandingBefore = before.loan.metrics.outstandingCents;

    const created = await call('POST', `/api/loans/${loanId}/waivers`, {
      cookie,
      body: {
        installmentId: target.id,
        component: 'late_fee',
        amountCents: 500,
        reason: 'Condonación por pago puntual acordado',
      },
    });
    expect(created.status).toBe(201);

    const after = await detail(cookie, loanId);
    expect(after.installments[0]!.lateFeeAccruedCents).toBe(target.lateFeeAccruedCents - 500);
    expect(after.loan.metrics.outstandingCents).toBe(outstandingBefore - 500);

    const excess = await call('POST', `/api/loans/${loanId}/waivers`, {
      cookie,
      body: {
        installmentId: target.id,
        component: 'late_fee',
        amountCents: 9_999_999,
        reason: 'Intento de condonar de más',
      },
    });
    expect(excess.status).toBe(409);
  });
});

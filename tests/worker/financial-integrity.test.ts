import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { app } from '../../src/worker/app';
import type { Env } from '../../src/worker/env';
import { addMonths } from '../../src/shared/finance/dates';

const BASE = 'http://localhost';
const PASSWORD = 'Credibas2026x';

interface CallOptions {
  cookie?: string;
  ip?: string;
  body?: unknown;
}

async function call(method: string, path: string, options: CallOptions = {}): Promise<Response> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.cookie) headers.cookie = options.cookie;
  headers['cf-connecting-ip'] = options.ip ?? '10.1.0.1';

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

function sessionCookie(response: Response): string {
  const raw = response.headers.get('set-cookie');
  if (!raw) throw new Error('La respuesta no incluyó cookie de sesión');
  return raw.split(';')[0] as string;
}

async function registerVerifiedUser(suffix: string, ip: string): Promise<string> {
  const email = `integridad-${suffix}@credibas.test`;
  const registered = await call('POST', '/api/auth/register', {
    ip,
    body: { fullName: `Integridad ${suffix}`, email, password: PASSWORD, acceptTerms: true },
  });
  expect(registered.status).toBe(201);

  await env.DB.prepare(`UPDATE users SET email_verified_at = ? WHERE email = ?`).bind(Date.now(), email).run();
  const login = await call('POST', '/api/auth/login', { ip, body: { email, password: PASSWORD } });
  expect(login.status).toBe(200);
  return sessionCookie(login);
}

async function createOrganization(cookie: string, name: string): Promise<string> {
  const response = await call('POST', '/api/organizations', {
    cookie,
    body: { name, currency: 'NIO', timezone: 'America/Managua' },
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { orgId: string }).orgId;
}

async function createClient(cookie: string, suffix: string): Promise<string> {
  const response = await call('POST', '/api/clients', {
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
  expect(response.status).toBe(201);
  return ((await response.json()) as { clientId: string }).clientId;
}

async function createLoan(cookie: string, clientId: string, idempotencyKey: string): Promise<string> {
  const today = new Date().toISOString().slice(0, 10);
  const response = await call('POST', '/api/loans', {
    cookie,
    body: {
      clientId,
      currency: 'NIO',
      principalCents: 100_000,
      interestRateBps: 0,
      amortizationMethod: 'flat_interest',
      installmentCount: 1,
      frequency: 'monthly',
      customDays: null,
      disbursementDate: today,
      firstDueDate: addMonths(today, 1),
      feeCents: 0,
      lateFeeDailyBps: 0,
      graceDays: 0,
      notes: null,
      idempotencyKey,
    },
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { loanId: string }).loanId;
}

describe('integridad financiera', () => {
  it('reutiliza el mismo préstamo y pago con la misma clave de idempotencia', async () => {
    const cookie = await registerVerifiedUser('pagos', '10.1.0.10');
    const orgId = await createOrganization(cookie, 'Financiera Idempotente');
    const clientId = await createClient(cookie, 'idempotente');

    const loanId = await createLoan(cookie, clientId, 'loan-key-0001');
    const repeatedLoanId = await createLoan(cookie, clientId, 'loan-key-0001');
    expect(repeatedLoanId).toBe(loanId);

    const loanCount = await env.DB.prepare(`SELECT COUNT(*) AS total FROM loans WHERE org_id = ? AND id = ?`)
      .bind(orgId, loanId)
      .first<{ total: number }>();
    expect(loanCount?.total).toBe(1);

    await env.DB.prepare(
      `UPDATE installments
          SET due_date = date('now', '-2 days'), status = 'overdue', late_fee_accrued_cents = 500
        WHERE loan_id = ?`,
    )
      .bind(loanId)
      .run();

    const dashboard = await call('GET', '/api/reports/dashboard?currency=NIO', { cookie });
    expect(dashboard.status).toBe(200);
    const dashboardPayload = (await dashboard.json()) as {
      totals: { portfolioOutstandingCents: number; overdueAmountCents: number };
    };
    expect(dashboardPayload.totals.portfolioOutstandingCents).toBe(100_500);
    expect(dashboardPayload.totals.overdueAmountCents).toBe(100_500);

    const paymentBody = {
      loanId,
      amountCents: 100_000,
      method: 'transfer',
      paidAt: new Date().toISOString().slice(0, 10),
      reference: null,
      notes: null,
      mode: 'regular',
      idempotencyKey: 'payment-key-0001',
    };

    const firstPayment = await call('POST', '/api/payments', { cookie, body: paymentBody });
    expect(firstPayment.status).toBe(201);
    const firstPayload = (await firstPayment.json()) as { paymentId: string };

    const repeatedPayment = await call('POST', '/api/payments', { cookie, body: paymentBody });
    expect(repeatedPayment.status).toBe(201);
    const repeatedPayload = (await repeatedPayment.json()) as { paymentId: string };
    expect(repeatedPayload.paymentId).toBe(firstPayload.paymentId);

    const paymentCount = await env.DB.prepare(`SELECT COUNT(*) AS total FROM payments WHERE org_id = ?`)
      .bind(orgId)
      .first<{ total: number }>();
    expect(paymentCount?.total).toBe(1);

    const reversed = await call('POST', `/api/payments/${firstPayload.paymentId}/reverse`, {
      cookie,
      body: { reason: 'Prueba de reversión para reportes' },
    });
    expect(reversed.status).toBe(200);

    const afterReversal = await call('GET', '/api/reports/dashboard?currency=NIO', { cookie });
    expect(afterReversal.status).toBe(200);
    const afterReversalPayload = (await afterReversal.json()) as { totals: { capitalRecoveredCents: number } };
    expect(afterReversalPayload.totals.capitalRecoveredCents).toBe(0);
  });

  it('bloquea una segunda caja abierta y exige el módulo de caja', async () => {
    const cookie = await registerVerifiedUser('caja', '10.1.0.11');
    const orgId = await createOrganization(cookie, 'Financiera Caja');

    const trialCash = await call('GET', '/api/cash/registers', { cookie });
    expect(trialCash.status).toBe(403);

    await env.DB.prepare(`UPDATE subscriptions SET plan_id = (SELECT id FROM plans WHERE key = 'professional') WHERE org_id = ?`)
      .bind(orgId)
      .run();

    const opened = await call('POST', '/api/cash/registers/open', {
      cookie,
      body: { openingBalanceCents: 0, notes: null },
    });
    expect(opened.status).toBe(201);
    const registerId = ((await opened.json()) as { registerId: string }).registerId;

    const duplicated = await call('POST', '/api/cash/registers/open', {
      cookie,
      body: { openingBalanceCents: 0, notes: null },
    });
    expect(duplicated.status).toBe(409);

    const count = await env.DB.prepare(
      `SELECT COUNT(*) AS total FROM cash_registers WHERE org_id = ? AND status = 'open'`,
    )
      .bind(orgId)
      .first<{ total: number }>();
    expect(count?.total).toBe(1);

    const closed = await call('POST', `/api/cash/registers/${registerId}/close`, {
      cookie,
      body: { notes: null },
    });
    expect(closed.status).toBe(200);
    const closedPayload = (await closed.json()) as { expectedBalanceCents: number };
    expect(closedPayload.expectedBalanceCents).toBe(0);

    const arqueo = await call('POST', `/api/cash/registers/${registerId}/arqueo`, {
      cookie,
      body: { countedBalanceCents: 0, notes: null },
    });
    expect(arqueo.status).toBe(200);
    const arqueoPayload = (await arqueo.json()) as { expectedBalanceCents: number; differenceCents: number };
    expect(arqueoPayload.differenceCents).toBe(0);

    const duplicatedClose = await call('POST', `/api/cash/registers/${registerId}/close`, {
      cookie,
      body: { notes: null },
    });
    expect(duplicatedClose.status).toBe(409);

    const duplicatedArqueo = await call('POST', `/api/cash/registers/${registerId}/arqueo`, {
      cookie,
      body: { countedBalanceCents: 0, notes: null },
    });
    expect(duplicatedArqueo.status).toBe(409);
  });
});

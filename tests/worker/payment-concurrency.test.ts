import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { app } from '../../src/worker/app';
import { dbFrom } from '../../src/worker/db';
import type { Env } from '../../src/worker/env';
import { createPaymentWithAllocations } from '../../src/worker/repositories/payments';
import { addMonths } from '../../src/shared/finance/dates';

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
  headers['cf-connecting-ip'] = '10.2.0.1';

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

async function setupLoan(
  suffix: string,
  principalCents: number,
  installmentCount: number,
): Promise<{ cookie: string; orgId: string; clientId: string; loanId: string; userId: string }> {
  const email = `concurrencia-${suffix}@credibas.test`;
  const registered = await call('POST', '/api/auth/register', {
    body: { fullName: `Persona ${suffix}`, email, password: PASSWORD, acceptTerms: true },
  });
  expect(registered.status).toBe(201);

  const userRow = await env.DB.prepare(`SELECT id FROM users WHERE email = ?`).bind(email).first<{ id: string }>();
  expect(userRow?.id).toBeTruthy();
  const userId = userRow?.id as string;
  await env.DB.prepare(`UPDATE users SET email_verified_at = ? WHERE email = ?`)
    .bind(Date.now(), email)
    .run();

  const login = await call('POST', '/api/auth/login', { body: { email, password: PASSWORD } });
  expect(login.status).toBe(200);
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0] as string;

  const orgResponse = await call('POST', '/api/organizations', {
    cookie,
    body: { name: `Financiera ${suffix}`, currency: 'NIO', timezone: 'America/Managua' },
  });
  expect(orgResponse.status).toBe(201);
  const orgId = ((await orgResponse.json()) as { orgId: string }).orgId;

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

  const today = new Date().toISOString().slice(0, 10);
  const loanResponse = await call('POST', '/api/loans', {
    cookie,
    body: {
      clientId,
      currency: 'NIO',
      principalCents,
      interestRateBps: 0,
      amortizationMethod: 'flat_interest',
      installmentCount,
      frequency: 'monthly',
      customDays: null,
      disbursementDate: today,
      firstDueDate: addMonths(today, 1),
      feeCents: 0,
      lateFeeDailyBps: 0,
      graceDays: 0,
      notes: null,
    },
  });
  expect(loanResponse.status).toBe(201);
  const loanId = ((await loanResponse.json()) as { loanId: string }).loanId;

  return { cookie, orgId, clientId, loanId, userId };
}

function stalePaymentInput(
  setup: { orgId: string; clientId: string; loanId: string; userId: string },
  installmentId: string,
  principalCents: number,
) {
  return {
    orgId: setup.orgId,
    clientId: setup.clientId,
    loanId: setup.loanId,
    amountCents: principalCents,
    currency: 'NIO' as const,
    method: 'cash' as const,
    reference: null,
    paidAt: new Date().toISOString().slice(0, 10),
    notes: null,
    userId: setup.userId,
    allocations: [
      {
        installmentId,
        principalCents,
        interestCents: 0,
        feeCents: 0,
        lateFeeCents: 0,
      },
    ],
  };
}

describe('PAY-001: guarda de concurrencia al registrar pagos', () => {
  it('rechaza el segundo pago con saldo obsoleto sin escribir nada', async () => {
    const setup = await setupLoan('regular', 100_000, 1);
    const detail = await call('GET', `/api/loans/${setup.loanId}`, { cookie: setup.cookie });
    expect(detail.status).toBe(200);
    const payload = (await detail.json()) as { installments: Array<{ id: string }> };
    const installmentId = payload.installments[0]?.id;
    expect(installmentId).toBeTruthy();

    const db = dbFrom(env.DB as unknown as Parameters<typeof dbFrom>[0]);
    const now = Date.now();

    const first = await createPaymentWithAllocations(
      db,
      stalePaymentInput(setup, installmentId as string, 100_000),
      now,
    );

    // Simula la segunda petición que leyó el saldo antes de que la primera escribiera.
    await expect(
      createPaymentWithAllocations(
        db,
        stalePaymentInput(setup, installmentId as string, 100_000),
        now + 1,
      ),
    ).rejects.toThrow(/saldo pendiente cambió/i);

    const payments = await db.count(
      'SELECT COUNT(*) AS total FROM payments WHERE org_id = ? AND loan_id = ? AND status != ?',
      [setup.orgId, setup.loanId, 'reversed'],
    );
    expect(payments).toBe(1);

    const allocations = await db.count(
      'SELECT COUNT(*) AS total FROM payment_allocations WHERE org_id = ? AND payment_id = ?',
      [setup.orgId, first],
    );
    expect(allocations).toBe(1);

    const installment = await db.first<{ paid_principal_cents: number }>(
      'SELECT paid_principal_cents FROM installments WHERE org_id = ? AND id = ?',
      [setup.orgId, installmentId as string],
    );
    expect(installment?.paid_principal_cents).toBe(100_000);

    const loan = await db.first<{ status: string }>(
      'SELECT status FROM loans WHERE org_id = ? AND id = ?',
      [setup.orgId, setup.loanId],
    );
    expect(loan?.status).toBe('settled');
  });

  it('rechaza un abono a capital cuando el capital pendiente ya no alcanza', async () => {
    const setup = await setupLoan('capital', 100_000, 2);
    const detail = await call('GET', `/api/loans/${setup.loanId}`, { cookie: setup.cookie });
    const payload = (await detail.json()) as { installments: Array<{ id: string }> };
    const firstInstallmentId = payload.installments[0]?.id;
    expect(firstInstallmentId).toBeTruthy();

    const db = dbFrom(env.DB as unknown as Parameters<typeof dbFrom>[0]);
    const now = Date.now();

    await createPaymentWithAllocations(
      db,
      { ...stalePaymentInput(setup, firstInstallmentId as string, 50_000), guardOutstanding: 'principal' },
      now,
    );

    await expect(
      createPaymentWithAllocations(
        db,
        { ...stalePaymentInput(setup, firstInstallmentId as string, 60_000), guardOutstanding: 'principal' },
        now + 1,
      ),
    ).rejects.toThrow(/saldo pendiente cambió/i);

    const payments = await db.count(
      'SELECT COUNT(*) AS total FROM payments WHERE org_id = ? AND loan_id = ?',
      [setup.orgId, setup.loanId],
    );
    expect(payments).toBe(1);

    const paidPrincipal = await db.sum(
      'SELECT COALESCE(SUM(paid_principal_cents), 0) AS total FROM installments WHERE org_id = ? AND loan_id = ?',
      [setup.orgId, setup.loanId],
    );
    expect(paidPrincipal).toBe(50_000);
  });
});

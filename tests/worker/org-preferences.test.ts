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
  headers['cf-connecting-ip'] = options.ip ?? '10.6.0.1';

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

async function registerVerifiedUser(suffix: string, ip: string): Promise<{ cookie: string; email: string }> {
  const email = `prefs-${suffix}@credibas.test`;
  const registered = await call('POST', '/api/auth/register', {
    ip,
    body: { fullName: `Prefs ${suffix}`, email, password: PASSWORD, acceptTerms: true },
  });
  expect(registered.status).toBe(201);
  await env.DB.prepare(`UPDATE users SET email_verified_at = ? WHERE email = ?`).bind(Date.now(), email).run();
  const login = await call('POST', '/api/auth/login', { ip, body: { email, password: PASSWORD } });
  expect(login.status).toBe(200);
  return { cookie: sessionCookie(login), email };
}

async function createOrganization(cookie: string, name: string): Promise<string> {
  const response = await call('POST', '/api/organizations', {
    cookie,
    body: { name, currency: 'NIO', timezone: 'America/Managua' },
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { orgId: string }).orgId;
}

async function createClient(cookie: string, fullName: string): Promise<string> {
  const response = await call('POST', '/api/clients', {
    cookie,
    body: {
      fullName,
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

async function createLoan(cookie: string, clientId: string): Promise<string> {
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
    },
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { loanId: string }).loanId;
}

interface CurrentOrgPayload {
  preferences: {
    defaultLateFeeDailyBps?: number;
    defaultGraceDays?: number;
    paymentMethods?: string[];
    reminderDaysBeforeDue?: number;
    allocationOrder?: string[];
  } | null;
}

describe('preferencias de la organización', () => {
  it('persiste las políticas de cobro y recordatorios, y valida rangos', async () => {
    const owner = await registerVerifiedUser('owner', '10.6.0.10');
    await createOrganization(owner.cookie, 'Financiera Preferencias');

    const initial = (await (await call('GET', '/api/organizations/current', { cookie: owner.cookie })).json()) as CurrentOrgPayload;
    expect(initial.preferences?.defaultLateFeeDailyBps).toBe(50);
    expect(initial.preferences?.defaultGraceDays).toBe(0);
    expect(initial.preferences?.reminderDaysBeforeDue).toBe(2);
    expect(initial.preferences?.paymentMethods).toEqual(['cash', 'transfer']);

    const invalid = await call('PATCH', '/api/organizations/current', {
      cookie: owner.cookie,
      ip: '10.6.0.10',
      body: { reminderDaysBeforeDue: 45 },
    });
    expect(invalid.status).toBe(400);

    const updated = await call('PATCH', '/api/organizations/current', {
      cookie: owner.cookie,
      ip: '10.6.0.10',
      body: {
        defaultLateFeeDailyBps: 75,
        defaultGraceDays: 2,
        paymentMethods: ['cash'],
        reminderDaysBeforeDue: 5,
      },
    });
    expect(updated.status).toBe(200);

    const after = (await (await call('GET', '/api/organizations/current', { cookie: owner.cookie })).json()) as CurrentOrgPayload;
    expect(after.preferences?.defaultLateFeeDailyBps).toBe(75);
    expect(after.preferences?.defaultGraceDays).toBe(2);
    expect(after.preferences?.paymentMethods).toEqual(['cash']);
    expect(after.preferences?.reminderDaysBeforeDue).toBe(5);
  });

  it('rechaza pagos con métodos de pago no habilitados en la organización', async () => {
    const owner = await registerVerifiedUser('pay', '10.6.0.11');
    await createOrganization(owner.cookie, 'Financiera Métodos');
    await call('PATCH', '/api/organizations/current', {
      cookie: owner.cookie,
      ip: '10.6.0.11',
      body: { paymentMethods: ['cash'] },
    });

    const clientId = await createClient(owner.cookie, 'Cliente Métodos');
    const loanId = await createLoan(owner.cookie, clientId);
    const today = new Date().toISOString().slice(0, 10);

    const rejected = await call('POST', '/api/payments', {
      cookie: owner.cookie,
      ip: '10.6.0.11',
      body: { loanId, amountCents: 50_000, method: 'transfer', paidAt: today, mode: 'regular' },
    });
    expect(rejected.status).toBe(400);

    const accepted = await call('POST', '/api/payments', {
      cookie: owner.cookie,
      ip: '10.6.0.11',
      body: { loanId, amountCents: 50_000, method: 'cash', paidAt: today, mode: 'regular' },
    });
    expect(accepted.status).toBe(201);
  });
});

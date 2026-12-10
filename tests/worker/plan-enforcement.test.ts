import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { app } from '../../src/worker/app';
import type { Env } from '../../src/worker/env';
import { addDays, addMonths, todayInTimezone } from '../../src/shared/finance/dates';

const BASE = 'http://localhost';
const PASSWORD = 'Credibas2026x';
const TODAY = todayInTimezone('America/Managua');

interface CallOptions {
  cookie?: string;
  ip?: string;
  body?: unknown;
}

async function call(method: string, path: string, options: CallOptions = {}): Promise<Response> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.cookie) headers.cookie = options.cookie;
  headers['cf-connecting-ip'] = options.ip ?? '10.2.0.1';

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
  const email = `plan-${suffix}@credibas.test`;
  const registered = await call('POST', '/api/auth/register', {
    ip,
    body: { fullName: `Plan ${suffix}`, email, password: PASSWORD, acceptTerms: true },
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
      phone: '8888-1111',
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
      disbursementDate: TODAY,
      firstDueDate: addMonths(TODAY, 1),
      feeCents: 0,
      lateFeeDailyBps: 0,
      graceDays: 0,
      notes: null,
    },
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { loanId: string }).loanId;
}

async function setPlanLimit(orgId: string, metric: string, value: number): Promise<void> {
  const subscription = await env.DB.prepare(`SELECT plan_id FROM subscriptions WHERE org_id = ?`)
    .bind(orgId)
    .first<{ plan_id: string }>();
  expect(subscription?.plan_id).toBeTruthy();
  await env.DB.prepare(
    `INSERT INTO plan_limits (plan_id, limit_key, limit_value) VALUES (?, ?, ?)
     ON CONFLICT (plan_id, limit_key) DO UPDATE SET limit_value = excluded.limit_value`,
  )
    .bind(subscription?.plan_id, metric, value)
    .run();
}

describe('enforcement de plan', () => {
  it('deja la cuenta en solo lectura cuando la suscripción expiró', async () => {
    const cookie = await registerVerifiedUser('expired', '10.2.0.10');
    const orgId = await createOrganization(cookie, 'Financiera Vencida');
    const clientId = await createClient(cookie, 'Vencida');

    await env.DB.prepare(`UPDATE subscriptions SET status = 'expired' WHERE org_id = ?`).bind(orgId).run();

    const patch = await call('PATCH', `/api/clients/${clientId}`, { cookie, body: { fullName: 'Nombre Nuevo' } });
    expect(patch.status).toBe(402);
    expect(((await patch.json()) as { error: { code: string } }).error.code).toBe('subscription_inactive');

    const read = await call('GET', `/api/clients/${clientId}`, { cookie });
    expect(read.status).toBe(200);

    const reactivate = await call('POST', '/api/subscriptions/request', {
      cookie,
      body: { planKey: 'starter', billingCycle: 'monthly' },
    });
    expect(reactivate.status).not.toBe(402);
  });

  it('no permite más exportaciones que el cupo mensual del plan', async () => {
    const cookie = await registerVerifiedUser('exports', '10.2.0.11');
    const orgId = await createOrganization(cookie, 'Financiera Exporta');
    await setPlanLimit(orgId, 'exports_per_month', 1);

    const first = await call('GET', '/api/clients/export.xlsx', { cookie });
    expect(first.status).toBe(200);

    const second = await call('GET', '/api/clients/export.xlsx', { cookie });
    expect(second.status).toBe(402);
    const payload = (await second.json()) as { error: { code: string; details?: { metric?: string } } };
    expect(payload.error.code).toBe('plan_limit_reached');
    expect(payload.error.details?.metric).toBe('exports_per_month');

    const counter = await env.DB.prepare(
      `SELECT amount FROM usage_counters WHERE org_id = ? AND metric = 'exports_per_month'`,
    )
      .bind(orgId)
      .first<{ amount: number }>();
    expect(counter?.amount).toBe(1);
  });

  it('recorta los reportes al historial incluido en el plan', async () => {
    const cookie = await registerVerifiedUser('history', '10.2.0.12');
    const orgId = await createOrganization(cookie, 'Financiera Historial');
    await setPlanLimit(orgId, 'history_days', 30);

    const response = await call('GET', `/api/reports/dashboard?from=2000-01-01&to=${TODAY}`, { cookie });
    expect(response.status).toBe(200);
    const payload = (await response.json()) as { period: { from: string; to: string } };
    expect(payload.period.from).toBe(addDays(TODAY, -30));
  });

  it('no elimina clientes con préstamos sin liquidar', async () => {
    const cookie = await registerVerifiedUser('delete', '10.2.0.13');
    await createOrganization(cookie, 'Financiera Borra');
    const clientId = await createClient(cookie, 'Con Mora');
    const loanId = await createLoan(cookie, clientId);

    await env.DB.prepare(`UPDATE loans SET status = 'defaulted' WHERE id = ?`).bind(loanId).run();
    const blocked = await call('DELETE', `/api/clients/${clientId}`, { cookie });
    expect(blocked.status).toBe(409);

    await env.DB.prepare(`UPDATE loans SET status = 'cancelled' WHERE id = ?`).bind(loanId).run();
    const deleted = await call('DELETE', `/api/clients/${clientId}`, { cookie });
    expect(deleted.status).toBe(200);
  });

  it('responde 400 (no 500) ante cuerpos inválidos en rutas con JSON crudo', async () => {
    const cookie = await registerVerifiedUser('bodies', '10.2.0.14');
    await createOrganization(cookie, 'Financiera Cuerpos');

    const switchOrg = await call('POST', '/api/auth/switch-org', { cookie, body: {} });
    expect(switchOrg.status).toBe(400);

    const invitation = await call('POST', '/api/auth/accept-invitation', { cookie, body: { token: 42 } });
    expect(invitation.status).toBe(400);
  });

  it('responde 200 sin sesión en /api/auth/me sin registrar un error', async () => {
    const response = await call('GET', '/api/auth/me');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ user: null });
  });
});

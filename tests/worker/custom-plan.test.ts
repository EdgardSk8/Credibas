import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { app } from '../../src/worker/app';
import type { Env } from '../../src/worker/env';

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
  headers['cf-connecting-ip'] = options.ip ?? '10.3.0.1';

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

async function registerUser(suffix: string, ip: string): Promise<{ cookie: string; email: string }> {
  const email = `custom-${suffix}@credibas.test`;
  const registered = await call('POST', '/api/auth/register', {
    ip,
    body: { fullName: `Plan ${suffix}`, email, password: PASSWORD, acceptTerms: true },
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

describe('planes personalizados', () => {
  it('cobra los complementos y guarda la selección en la solicitud', async () => {
    const { cookie } = await registerUser('cotiza', '10.3.0.10');
    const orgId = await createOrganization(cookie, 'Financiera Cotiza');

    const response = await call('POST', '/api/subscriptions/request', {
      cookie,
      body: {
        planKey: 'trial',
        billingCycle: 'monthly',
        moduleKeys: [],
        addons: [{ key: 'user_1', quantity: 1 }],
      },
    });
    expect(response.status).toBe(201);
    const payload = (await response.json()) as { amountCents: number; id: string };
    expect(payload.amountCents).toBe(200);

    const row = await env.DB.prepare(
      `SELECT plan_id, amount_cents, currency, addons_json, status FROM subscription_requests WHERE id = ?`,
    )
      .bind(payload.id)
      .first<{ plan_id: string; amount_cents: number; currency: string; addons_json: string; status: string }>();
    expect(row?.plan_id).toBe('plan_trial');
    expect(row?.amount_cents).toBe(200);
    expect(row?.currency).toBe('USD');
    expect(JSON.parse(row?.addons_json ?? '[]')).toEqual([{ key: 'user_1', quantity: 1 }]);
    expect(row?.status).toBe('pending');

    const org = await env.DB.prepare(`SELECT id FROM organizations WHERE id = ?`).bind(orgId).first();
    expect(org?.id).toBe(orgId);
  });

  it('rechaza el plan gratuito sin personalización', async () => {
    const { cookie } = await registerUser('gratis', '10.3.0.11');
    await createOrganization(cookie, 'Financiera Gratis');

    const response = await call('POST', '/api/subscriptions/request', {
      cookie,
      body: { planKey: 'trial', billingCycle: 'monthly', moduleKeys: [], addons: [] },
    });
    expect(response.status).toBe(400);
  });

  it('rechaza complementos no disponibles para el plan', async () => {
    const { cookie } = await registerUser('invalido', '10.3.0.12');
    await createOrganization(cookie, 'Financiera Invalida');

    const response = await call('POST', '/api/subscriptions/request', {
      cookie,
      body: {
        planKey: 'trial',
        billingCycle: 'monthly',
        moduleKeys: [],
        addons: [{ key: 'branch_1', quantity: 1 }],
      },
    });
    expect(response.status).toBe(400);
    const payload = (await response.json()) as { error: { code: string } };
    expect(['addon_inactive', 'addon_not_available']).toContain(payload.error.code);
  });

  it('al aprobar aplica el plan y los complementos de la solicitud', async () => {    const { cookie, email } = await registerUser('aprueba', '10.3.0.13');
    const orgId = await createOrganization(cookie, 'Financiera Aprueba');

    const requested = await call('POST', '/api/subscriptions/request', {
      cookie,
      body: {
        planKey: 'starter',
        billingCycle: 'monthly',
        moduleKeys: ['cash'],
        addons: [{ key: 'user_1', quantity: 1 }],
      },
    });
    expect(requested.status).toBe(201);
    const { id: requestId, amountCents } = (await requested.json()) as { id: string; amountCents: number };
    expect(amountCents).toBe(1490 + 700 + 200);

    await env.DB.prepare(`UPDATE users SET is_platform_admin = 1 WHERE email = ?`).bind(email).run();
    const adminLogin = await call('POST', '/api/auth/login', {
      ip: '10.3.0.14',
      body: { email, password: PASSWORD },
    });
    expect(adminLogin.status).toBe(200);
    const adminCookie = sessionCookie(adminLogin);

    const approved = await call('POST', `/api/admin/subscription-requests/${requestId}/approve`, {
      cookie: adminCookie,
      ip: '10.3.0.14',
    });
    expect(approved.status).toBe(200);

    const addon = await env.DB.prepare(
      `SELECT sa.quantity, a.key
         FROM subscription_addons sa
         JOIN addons a ON a.id = sa.addon_id
         JOIN subscriptions s ON s.id = sa.subscription_id
        WHERE s.org_id = ? AND sa.status = 'active'`,
    )
      .bind(orgId)
      .first<{ quantity: number; key: string }>();
    expect(addon?.key).toBe('user_1');
    expect(Number(addon?.quantity)).toBe(1);

    const moduleRow = await env.DB.prepare(
      `SELECT m.key
         FROM subscription_modules sm
         JOIN modules m ON m.id = sm.module_id
         JOIN subscriptions s ON s.id = sm.subscription_id
        WHERE s.org_id = ? AND sm.status = 'active'`,
    )
      .bind(orgId)
      .first<{ key: string }>();
    expect(moduleRow?.key).toBe('cash');

    const invoice = await env.DB.prepare(
      `SELECT amount_cents FROM invoices WHERE org_id = ? AND status = 'paid'`,
    )
      .bind(orgId)
      .first<{ amount_cents: number }>();
    expect(Number(invoice?.amount_cents)).toBe(amountCents);

    const current = await env.DB.prepare(
      `SELECT p.key FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.org_id = ?`,
    )
      .bind(orgId)
      .first<{ key: string }>();
    expect(current?.key).toBe('starter');
  });

  it('cotiza y aplica límites objetivo prorrateados por unidad', async () => {
    const { cookie, email } = await registerUser('limites', '10.3.0.15');
    const orgId = await createOrganization(cookie, 'Financiera Limites');

    const quoted = await call('POST', '/api/subscriptions/quote', {
      cookie,
      body: {
        planKey: 'professional',
        billingCycle: 'monthly',
        moduleKeys: [],
        addons: [],
        limits: { users: 10, clients: 2200 },
      },
    });
    expect(quoted.status).toBe(200);
    const quote = ((await quoted.json()) as {
      quote: { totalCents: number; effectiveLimits: Record<string, number> };
    }).quote;
    // 2 usuarios extra × $2 + 1200 clientes extra × ($3 / 500).
    expect(quote.totalCents).toBe(3990 + 2 * 200 + Math.ceil((1200 * 300) / 500));
    expect(quote.effectiveLimits.users).toBe(10);
    expect(quote.effectiveLimits.clients).toBe(2200);

    const requested = await call('POST', '/api/subscriptions/request', {
      cookie,
      body: {
        planKey: 'professional',
        billingCycle: 'monthly',
        moduleKeys: [],
        addons: [],
        limits: { users: 300 },
      },
    });
    expect(requested.status).toBe(201);
    const { id, amountCents } = (await requested.json()) as { id: string; amountCents: number };
    expect(amountCents).toBe(3990 + 292 * 200);

    await env.DB.prepare(`UPDATE users SET is_platform_admin = 1 WHERE email = ?`).bind(email).run();
    const adminLogin = await call('POST', '/api/auth/login', {
      ip: '10.3.0.16',
      body: { email, password: PASSWORD },
    });
    const adminCookie = sessionCookie(adminLogin);

    const approved = await call('POST', `/api/admin/subscription-requests/${id}/approve`, {
      cookie: adminCookie,
      ip: '10.3.0.16',
    });
    expect(approved.status).toBe(200);

    const stored = await env.DB.prepare(
      `SELECT custom_limits_json FROM subscriptions WHERE org_id = ?`,
    )
      .bind(orgId)
      .first<{ custom_limits_json: string }>();
    expect(JSON.parse(stored?.custom_limits_json ?? '{}')).toEqual({ users: 300 });

    const current = await call('GET', '/api/subscriptions/current', { cookie });
    expect(current.status).toBe(200);
    const payload = (await current.json()) as {
      subscription: { usage: Array<{ metric: string; limit: number }> };
    };
    const users = payload.subscription.usage.find((item) => item.metric === 'users');
    expect(users?.limit).toBe(300);
  });
});

import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { app } from '../../src/worker/app';
import type { Env } from '../../src/worker/env';

const BASE = 'http://localhost';
const PASSWORD = 'Credibas2026x';
const DAY = 86_400_000;

async function call(method: string, path: string, options: { cookie?: string; ip?: string; body?: unknown } = {}): Promise<Response> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.cookie) headers.cookie = options.cookie;
  headers['cf-connecting-ip'] = options.ip ?? '10.4.0.1';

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
  const email = `advance-${suffix}@credibas.test`;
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

describe('pago adelantado de suscripción', () => {
  it('rechaza adelantar el plan gratuito', async () => {
    const { cookie } = await registerUser('gratis', '10.4.0.10');
    await createOrganization(cookie, 'Financiera Gratis');

    const response = await call('POST', '/api/subscriptions/advance-payment', {
      cookie,
      ip: '10.4.0.10',
    });
    expect(response.status).toBe(400);
  });

  it('crea una solicitud pendiente, evita duplicados y el administrador confirma extendiendo el período', async () => {
    const { cookie, email } = await registerUser('pago', '10.4.0.11');
    const orgId = await createOrganization(cookie, 'Financiera Adelanto');
    const periodEnd = Date.now() + 10 * DAY;

    const plan = await env.DB.prepare(`SELECT id, name FROM plans WHERE key = 'starter'`).first<{
      id: string;
      name: string;
    }>();
    if (!plan) throw new Error('Plan starter no encontrado');
    await env.DB.prepare(
      `UPDATE subscriptions
          SET plan_id = ?, status = 'active', billing_cycle = 'monthly', current_period_end = ?, grace_ends_at = ?
        WHERE org_id = ?`,
    )
      .bind(plan.id, periodEnd, periodEnd + 7 * DAY, orgId)
      .run();

    const first = await call('POST', '/api/subscriptions/advance-payment', { cookie, ip: '10.4.0.11' });
    expect(first.status).toBe(200);
    const created = (await first.json()) as {
      id: string;
      reference: string;
      amountCents: number;
      currency: string;
      alreadyPending: boolean;
    };
    expect(created.amountCents).toBe(1490);
    expect(created.currency).toBe('USD');
    expect(created.alreadyPending).toBe(false);
    expect(created.reference).toMatch(/^ADV-/);

    const row = await env.DB.prepare(
      `SELECT provider, provider_ref, amount_cents, status, raw_json FROM billing_payments WHERE id = ?`,
    )
      .bind(created.id)
      .first<{ provider: string; provider_ref: string; amount_cents: number; status: string; raw_json: string }>();
    expect(row?.provider).toBe('manual');
    expect(row?.status).toBe('pending');
    expect(row?.amount_cents).toBe(1490);
    expect(JSON.parse(row?.raw_json ?? '{}').kind).toBe('advance_payment');

    const second = await call('POST', '/api/subscriptions/advance-payment', { cookie, ip: '10.4.0.11' });
    expect(second.status).toBe(200);
    const repeated = (await second.json()) as { id: string; alreadyPending: boolean };
    expect(repeated.id).toBe(created.id);
    expect(repeated.alreadyPending).toBe(true);
    const count = await env.DB.prepare(`SELECT COUNT(*) AS total FROM billing_payments WHERE org_id = ?`)
      .bind(orgId)
      .first<{ total: number }>();
    expect(Number(count?.total)).toBe(1);

    await env.DB.prepare(`UPDATE users SET is_platform_admin = 1 WHERE email = ?`).bind(email).run();
    const adminLogin = await call('POST', '/api/auth/login', {
      ip: '10.4.0.12',
      body: { email, password: PASSWORD },
    });
    expect(adminLogin.status).toBe(200);
    const adminCookie = sessionCookie(adminLogin);

    const pending = await call('GET', '/api/admin/billing-payments', { cookie: adminCookie, ip: '10.4.0.12' });
    expect(pending.status).toBe(200);
    const listed = (await pending.json()) as {
      items: Array<{
        id: string;
        orgName: string;
        planName: string | null;
        billingCycle: string | null;
        reference: string | null;
        amountCents: number;
      }>;
    };
    const item = listed.items.find((entry) => entry.id === created.id);
    expect(item?.orgName).toBe('Financiera Adelanto');
    expect(item?.planName).toBe(plan.name);
    expect(item?.billingCycle).toBe('monthly');
    expect(item?.reference).toBe(created.reference);
    expect(item?.amountCents).toBe(1490);

    const confirmed = await call('POST', `/api/admin/billing-payments/${created.id}/confirm`, {
      cookie: adminCookie,
      ip: '10.4.0.12',
    });
    expect(confirmed.status).toBe(200);

    const after = await env.DB.prepare(
      `SELECT bp.status, s.current_period_end
         FROM billing_payments bp
         JOIN subscriptions s ON s.org_id = bp.org_id
        WHERE bp.id = ?`,
    )
      .bind(created.id)
      .first<{ status: string; current_period_end: number }>();
    expect(after?.status).toBe('confirmed');
    expect(Number(after?.current_period_end)).toBe(periodEnd + 30 * DAY);
  });
});

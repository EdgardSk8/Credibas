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

async function registerVerifiedUser(suffix: string, ip: string): Promise<string> {
  const email = `cash-${suffix}@credibas.test`;
  const registered = await call('POST', '/api/auth/register', {
    ip,
    body: { fullName: `Caja ${suffix}`, email, password: PASSWORD, acceptTerms: true },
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

async function enableProfessional(orgId: string): Promise<void> {
  const subscription = await env.DB.prepare(`SELECT plan_id FROM subscriptions WHERE org_id = ?`)
    .bind(orgId)
    .first<{ plan_id: string }>();
  expect(subscription?.plan_id).toBeTruthy();
  await env.DB.prepare(
    `INSERT INTO plan_limits (plan_id, limit_key, limit_value) VALUES (?, 'users', -1)
     ON CONFLICT (plan_id, limit_key) DO UPDATE SET limit_value = -1`,
  )
    .bind(subscription?.plan_id)
    .run();
  await env.DB.prepare(`UPDATE subscriptions SET plan_id = (SELECT id FROM plans WHERE key = 'professional') WHERE org_id = ?`)
    .bind(orgId)
    .run();
}

async function createMemberLogin(ownerCookie: string, fullName: string, roleKey: string, ip: string): Promise<string> {
  const response = await call('POST', '/api/organizations/members', {
    cookie: ownerCookie,
    ip,
    body: { fullName, roleKey },
  });
  expect(response.status).toBe(201);
  const payload = (await response.json()) as {
    member: { email: string; temporaryPassword: string };
  };
  const login = await call('POST', '/api/auth/login', {
    ip,
    body: { email: payload.member.email, password: payload.member.temporaryPassword },
  });
  expect(login.status).toBe(200);
  return sessionCookie(login);
}

async function openRegister(cookie: string, ip: string): Promise<string> {
  const response = await call('POST', '/api/cash/registers/open', {
    cookie,
    ip,
    body: { openingBalanceCents: 0, notes: null },
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { registerId: string }).registerId;
}

describe('caja independiente por cobrador', () => {
  it('cada cobrador abre su caja y solo puede operar la suya; el supervisor puede cerrarla', async () => {
    const owner = await registerVerifiedUser('owner', '10.4.0.10');
    const orgId = await createOrganization(owner, 'Financiera Cajas');
    await enableProfessional(orgId);

    const ownerRegisterId = await openRegister(owner, '10.4.0.10');
    const collector = await createMemberLogin(owner, 'Cobrador Uno', 'collector', '10.4.0.11');
    const collectorRegisterId = await openRegister(collector, '10.4.0.11');

    // El cobrador no puede abrir una segunda caja propia.
    const duplicated = await call('POST', '/api/cash/registers/open', {
      cookie: collector,
      ip: '10.4.0.11',
      body: { openingBalanceCents: 0, notes: null },
    });
    expect(duplicated.status).toBe(409);

    // El cobrador no puede cerrar ni tocar la caja del propietario.
    const foreignClose = await call('POST', `/api/cash/registers/${ownerRegisterId}/close`, {
      cookie: collector,
      ip: '10.4.0.11',
      body: { countedBalanceCents: 0, notes: null },
    });
    expect(foreignClose.status).toBe(403);

    // Tampoco puede arquear su propia caja: eso lo confirma el propietario o un mando.
    const ownClose = await call('POST', `/api/cash/registers/${collectorRegisterId}/close`, {
      cookie: collector,
      ip: '10.4.0.11',
      body: { countedBalanceCents: 0, notes: null },
    });
    expect(ownClose.status).toBe(403);

    const foreignMovement = await call('POST', `/api/cash/registers/${ownerRegisterId}/movements`, {
      cookie: collector,
      ip: '10.4.0.11',
      body: { direction: 'out', category: 'gasto', amountCents: 100, description: 'no permitido' },
    });
    expect(foreignMovement.status).toBe(404);

    // La caja del cobrador aparece entre las abiertas para el propietario.
    const current = await call('GET', '/api/cash/registers/current', { cookie: owner, ip: '10.4.0.10' });
    expect(current.status).toBe(200);
    const currentPayload = (await current.json()) as {
      register: { id: string } | null;
      openRegisters: Array<{ id: string; openedByName: string }>;
    };
    expect(currentPayload.register?.id).toBe(ownerRegisterId);
    expect(currentPayload.openRegisters.map((item) => item.id).sort()).toEqual(
      [ownerRegisterId, collectorRegisterId].sort(),
    );
    expect(currentPayload.openRegisters.some((item) => item.openedByName === 'Cobrador Uno')).toBe(true);

    // El cobrador solo ve su propia caja.
    const collectorCurrent = await call('GET', '/api/cash/registers/current', { cookie: collector, ip: '10.4.0.11' });
    const collectorPayload = (await collectorCurrent.json()) as { openRegisters: Array<{ id: string }> };
    expect(collectorPayload.openRegisters.map((item) => item.id)).toEqual([collectorRegisterId]);

    // El supervisor puede cerrar y arquear la caja del cobrador.
    const supervisor = await createMemberLogin(owner, 'Supervisora Cajas', 'supervisor', '10.4.0.12');
    const supervisorClose = await call('POST', `/api/cash/registers/${collectorRegisterId}/close`, {
      cookie: supervisor,
      ip: '10.4.0.12',
      body: { countedBalanceCents: 0, notes: 'Arqueo del cobrador' },
    });
    expect(supervisorClose.status).toBe(200);

    // El cobrador no ve el historial de cajas del propietario.
    const collectorHistory = await call('GET', '/api/cash/registers', { cookie: collector, ip: '10.4.0.11' });
    const historyPayload = (await collectorHistory.json()) as { items: Array<{ openedByName: string }> };
    expect(historyPayload.items.length).toBeGreaterThan(0);
    expect(historyPayload.items.every((item) => item.openedByName === 'Cobrador Uno')).toBe(true);
  });
});

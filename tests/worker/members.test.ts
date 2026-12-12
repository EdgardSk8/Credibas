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

async function registerVerifiedUser(suffix: string, ip: string): Promise<string> {
  const email = `members-${suffix}@credibas.test`;
  const registered = await call('POST', '/api/auth/register', {
    ip,
    body: { fullName: `Equipo ${suffix}`, email, password: PASSWORD, acceptTerms: true },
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

interface CreatedMember {
  member: {
    memberId: string;
    userId: string;
    fullName: string;
    email: string;
    roleKey: string;
    roleName: string;
    generatedEmail: boolean;
    temporaryPassword: string;
  };
}

async function createMember(cookie: string, body: Record<string, unknown>): Promise<Response> {
  return call('POST', '/api/organizations/members', { cookie, body });
}

describe('alta directa de usuarios del equipo', () => {
  it('crea un cobrador con correo generado y permite iniciar sesión', async () => {
    const owner = await registerVerifiedUser('owner', '10.3.0.10');
    const orgId = await createOrganization(owner, 'Financiera Equipo');
    await setPlanLimit(orgId, 'users', 5);
    await setPlanLimit(orgId, 'collectors', 2);

    const response = await createMember(owner, { fullName: 'Edgard Téllez', roleKey: 'collector' });
    expect(response.status).toBe(201);
    const payload = (await response.json()) as CreatedMember;
    expect(payload.member.email).toBe('edgardtellez@credibas.nic');
    expect(payload.member.generatedEmail).toBe(true);
    expect(payload.member.roleName).toBe('Cobrador');
    expect(payload.member.temporaryPassword.length).toBeGreaterThanOrEqual(8);

    const login = await call('POST', '/api/auth/login', {
      ip: '10.3.0.11',
      body: { email: payload.member.email, password: payload.member.temporaryPassword },
    });
    expect(login.status).toBe(200);
    const collectorCookie = sessionCookie(login);

    const me = await call('GET', '/api/auth/me', { cookie: collectorCookie });
    expect(me.status).toBe(200);
    const mePayload = (await me.json()) as { activeOrgId: string; memberships: Array<{ role: string }> };
    expect(mePayload.activeOrgId).toBe(orgId);
    expect(mePayload.memberships[0]?.role).toBe('collector');

    // El cobrador no tiene members.invite y no puede crear más usuarios.
    const forbidden = await createMember(collectorCookie, { fullName: 'Otro Cobrador', roleKey: 'collector' });
    expect(forbidden.status).toBe(403);
  });

  it('numera el correo cuando el nombre ya está en uso', async () => {
    const owner = await registerVerifiedUser('numbering', '10.3.0.20');
    const orgId = await createOrganization(owner, 'Financiera Nombres');
    await setPlanLimit(orgId, 'users', 10);
    await setPlanLimit(orgId, 'collectors', 10);

    const first = (await (await createMember(owner, { fullName: 'Rebeca Mora', roleKey: 'collector' })).json()) as CreatedMember;
    const second = (await (await createMember(owner, { fullName: 'Rebeca Mora', roleKey: 'collector' })).json()) as CreatedMember;

    expect(first.member.email).toBe('rebecamora@credibas.nic');
    expect(second.member.email).toBe('rebecamora2@credibas.nic');
  });

  it('respeta el límite de usuarios del plan', async () => {
    const owner = await registerVerifiedUser('limit', '10.3.0.30');
    const orgId = await createOrganization(owner, 'Financiera Límite');
    await setPlanLimit(orgId, 'users', 1);

    const response = await createMember(owner, { fullName: 'Cobrador Extra', roleKey: 'collector' });
    expect(response.status).toBe(402);
    const payload = (await response.json()) as { error: { code: string; details?: { metric?: string } } };
    expect(payload.error.code).toBe('plan_limit_reached');
    expect(payload.error.details?.metric).toBe('users');
  });

  it('no permite crear el rol propietario', async () => {
    const owner = await registerVerifiedUser('owner-role', '10.3.0.40');
    const orgId = await createOrganization(owner, 'Financiera Propietario');
    await setPlanLimit(orgId, 'users', 5);

    const response = await createMember(owner, { fullName: 'Dueño Falso', roleKey: 'owner' });
    expect(response.status).toBe(400);
  });

  it('rechaza un correo que ya tiene cuenta', async () => {
    const owner = await registerVerifiedUser('existing', '10.3.0.50');
    const orgId = await createOrganization(owner, 'Financiera Correo');
    await setPlanLimit(orgId, 'users', 5);

    const response = await createMember(owner, {
      fullName: 'Correo Repetido',
      email: 'members-existing@credibas.test',
      roleKey: 'viewer',
    });
    expect(response.status).toBe(409);
  });

  it('expone el plan y los módulos activos al listar el equipo', async () => {
    const owner = await registerVerifiedUser('plan', '10.3.0.60');
    const orgId = await createOrganization(owner, 'Financiera Plan');
    await setPlanLimit(orgId, 'users', 5);

    const response = await call('GET', '/api/organizations/members', { cookie: owner });
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      plan: { key: string; name: string } | null;
      modules: string[];
    };
    expect(payload.plan?.key).toBe('trial');
    expect(payload.plan?.name).toBeTruthy();
    expect(payload.modules).toContain('core');
    expect(payload.modules).toContain('clients');
  });
});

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
  headers['cf-connecting-ip'] = options.ip ?? '10.5.0.1';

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
  const email = `cash-arqueo-${suffix}@credibas.test`;
  const registered = await call('POST', '/api/auth/register', {
    ip,
    body: { fullName: `Arqueo ${suffix}`, email, password: PASSWORD, acceptTerms: true },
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
  const orgId = ((await response.json()) as { orgId: string }).orgId;
  await env.DB.prepare(
    `INSERT INTO plan_limits (plan_id, limit_key, limit_value)
     SELECT plan_id, 'users', -1 FROM subscriptions WHERE org_id = ?
     ON CONFLICT (plan_id, limit_key) DO UPDATE SET limit_value = -1`,
  )
    .bind(orgId)
    .run();
  await env.DB.prepare(`UPDATE subscriptions SET plan_id = (SELECT id FROM plans WHERE key = 'professional') WHERE org_id = ?`)
    .bind(orgId)
    .run();
  return orgId;
}

async function openRegister(cookie: string, ip: string): Promise<string> {
  const response = await call('POST', '/api/cash/registers/open', {
    cookie,
    ip,
    body: { openingBalanceCents: 10_000, notes: null },
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { registerId: string }).registerId;
}

async function closeRegister(cookie: string, ip: string, registerId: string): Promise<void> {
  const response = await call('POST', `/api/cash/registers/${registerId}/close`, {
    cookie,
    ip,
    body: { notes: 'Cierre del turno' },
  });
  expect(response.status).toBe(200);
}

interface RegisterListPayload {
  items: Array<{
    id: string;
    status: string;
    expectedBalanceCents: number | null;
    countedBalanceCents: number | null;
    differenceCents: number | null;
    arquedAt: string | null;
    arquedByName: string | null;
  }>;
}

describe('revertir arqueo de caja', () => {
  it('cambia el estado de arqueada a por arquear y permite volver a arquear', async () => {
    const owner = await registerVerifiedUser('owner', '10.5.0.10');
    await createOrganization(owner, 'Financiera Arqueo');

    const registerId = await openRegister(owner, '10.5.0.10');
    await closeRegister(owner, '10.5.0.10', registerId);

    const arqued = await call('POST', `/api/cash/registers/${registerId}/arqueo`, {
      cookie: owner,
      ip: '10.5.0.10',
      body: { countedBalanceCents: 12_000, notes: 'Conteo inicial' },
    });
    expect(arqued.status).toBe(200);

    const afterArqueo = (await (
      await call('GET', '/api/cash/registers?limit=200', { cookie: owner })
    ).json()) as RegisterListPayload;
    const arquedRow = afterArqueo.items.find((item) => item.id === registerId);
    expect(arquedRow?.arquedAt).toBeTruthy();
    expect(arquedRow?.countedBalanceCents).toBe(12_000);
    expect(arquedRow?.differenceCents).toBe(2_000);

    // Una caja arqueada ya no aparece entre las pendientes de arqueo.
    const currentBefore = (await (
      await call('GET', '/api/cash/registers/current', { cookie: owner })
    ).json()) as { activeRegisters: Array<{ id: string }> };
    expect(currentBefore.activeRegisters.some((item) => item.id === registerId)).toBe(false);

    // Se revierte el arqueo: vuelve a quedar cerrada pendiente de arquear.
    const reverted = await call('DELETE', `/api/cash/registers/${registerId}/arqueo`, {
      cookie: owner,
      ip: '10.5.0.10',
    });
    expect(reverted.status).toBe(200);

    const afterRevert = (await (
      await call('GET', '/api/cash/registers?limit=200', { cookie: owner })
    ).json()) as RegisterListPayload;
    const revertedRow = afterRevert.items.find((item) => item.id === registerId);
    expect(revertedRow?.arquedAt).toBeNull();
    expect(revertedRow?.arquedByName).toBeNull();
    expect(revertedRow?.countedBalanceCents).toBeNull();
    expect(revertedRow?.differenceCents).toBeNull();
    expect(revertedRow?.expectedBalanceCents).toBe(10_000);

    const currentAfter = (await (
      await call('GET', '/api/cash/registers/current', { cookie: owner })
    ).json()) as { activeRegisters: Array<{ id: string }> };
    expect(currentAfter.activeRegisters.some((item) => item.id === registerId)).toBe(true);

    // Revertir de nuevo debe fallar: ya no está arqued.
    const revertAgain = await call('DELETE', `/api/cash/registers/${registerId}/arqueo`, {
      cookie: owner,
      ip: '10.5.0.10',
    });
    expect(revertAgain.status).toBe(409);

    // Se puede volver a arquear con un conteo distinto.
    const requeued = await call('POST', `/api/cash/registers/${registerId}/arqueo`, {
      cookie: owner,
      ip: '10.5.0.10',
      body: { countedBalanceCents: 10_000, notes: 'Recuento sin diferencias' },
    });
    expect(requeued.status).toBe(200);
  });

  it('no permite revertir una caja abierta ni deja que un cobrador lo haga', async () => {
    const owner = await registerVerifiedUser('owner2', '10.5.0.11');
    const orgId = await createOrganization(owner, 'Financiera Arqueo 2');

    const openId = await openRegister(owner, '10.5.0.11');
    const revertOpen = await call('DELETE', `/api/cash/registers/${openId}/arqueo`, {
      cookie: owner,
      ip: '10.5.0.11',
    });
    expect(revertOpen.status).toBe(409);

    // Cobrador: cierra su caja, el propietario la arquea y el cobrador no puede revertir.
    const invite = await call('POST', '/api/organizations/members', {
      cookie: owner,
      ip: '10.5.0.11',
      body: { fullName: 'Cobrador Arqueo', roleKey: 'collector' },
    });
    expect(invite.status).toBe(201);
    const member = ((await invite.json()) as { member: { email: string; temporaryPassword: string } }).member;
    const login = await call('POST', '/api/auth/login', {
      ip: '10.5.0.12',
      body: { email: member.email, password: member.temporaryPassword },
    });
    expect(login.status).toBe(200);
    const collector = sessionCookie(login);

    const collectorRegister = await openRegister(collector, '10.5.0.12');
    await closeRegister(collector, '10.5.0.12', collectorRegister);

    const arqueo = await call('POST', `/api/cash/registers/${collectorRegister}/arqueo`, {
      cookie: owner,
      ip: '10.5.0.11',
      body: { countedBalanceCents: 10_000, notes: null },
    });
    expect(arqueo.status).toBe(200);

    const collectorRevert = await call('DELETE', `/api/cash/registers/${collectorRegister}/arqueo`, {
      cookie: collector,
      ip: '10.5.0.12',
    });
    expect(collectorRevert.status).toBe(403);

    // Aislar: otra organización no puede revertir esta caja.
    const other = await registerVerifiedUser('other', '10.5.0.13');
    await createOrganization(other, 'Financiera Otra');
    const crossRevert = await call('DELETE', `/api/cash/registers/${collectorRegister}/arqueo`, {
      cookie: other,
      ip: '10.5.0.13',
    });
    expect(crossRevert.status).toBe(404);

    expect(orgId).toBeTruthy();
  });

  it('permite al propietario o administrador cerrar la caja abierta que un cobrador olvidó cerrar', async () => {
    const owner = await registerVerifiedUser('owner3', '10.5.0.20');
    const orgId = await createOrganization(owner, 'Financiera Cierre Admin');

    const inviteRole = async (fullName: string, roleKey: string, ip: string) => {
      const invite = await call('POST', '/api/organizations/members', {
        cookie: owner,
        body: { fullName, roleKey },
      });
      expect(invite.status).toBe(201);
      const member = ((await invite.json()) as {
        member: { email: string; temporaryPassword: string };
      }).member;
      const login = await call('POST', '/api/auth/login', {
        ip,
        body: { email: member.email, password: member.temporaryPassword },
      });
      expect(login.status).toBe(200);
      return sessionCookie(login);
    };

    const collector = await inviteRole('Cobrador Olvidadizo', 'collector', '10.5.0.21');
    const admin = await inviteRole('Administrador Cierre', 'admin', '10.5.0.22');

    // El cobrador abre su caja y no la cierra.
    const forgotten = await openRegister(collector, '10.5.0.21');

    // El administrador puede cerrarla y queda lista para arqueo.
    const closedByAdmin = await call('POST', `/api/cash/registers/${forgotten}/close`, {
      cookie: admin,
      ip: '10.5.0.22',
      body: { notes: 'Cierre administrativo por olvido del cobrador' },
    });
    expect(closedByAdmin.status).toBe(200);
    const closedPayload = (await closedByAdmin.json()) as { expectedBalanceCents: number };
    expect(closedPayload.expectedBalanceCents).toBe(10_000);

    const listAfterAdmin = (await (
      await call('GET', '/api/cash/registers?limit=200', { cookie: owner })
    ).json()) as RegisterListPayload;
    const forgottenRow = listAfterAdmin.items.find((item) => item.id === forgotten);
    expect(forgottenRow?.status).toBe('closed');

    // Cerrar de nuevo devuelve conflicto.
    const again = await call('POST', `/api/cash/registers/${forgotten}/close`, {
      cookie: owner,
      ip: '10.5.0.20',
      body: { notes: null },
    });
    expect(again.status).toBe(409);

    // El propietario también puede cerrar la caja abierta de otro cobrador.
    const collector2 = await inviteRole('Cobrador Dos', 'collector', '10.5.0.23');
    const forgotten2 = await openRegister(collector2, '10.5.0.23');
    const closedByOwner = await call('POST', `/api/cash/registers/${forgotten2}/close`, {
      cookie: owner,
      ip: '10.5.0.20',
      body: { notes: 'Cierre del propietario' },
    });
    expect(closedByOwner.status).toBe(200);

    // Un cobrador no puede cerrar la caja de otro cobrador ni la del propietario.
    const ownerRegister = await openRegister(owner, '10.5.0.20');
    const collectorStroke = await call('POST', `/api/cash/registers/${ownerRegister}/close`, {
      cookie: collector,
      ip: '10.5.0.21',
      body: { notes: null },
    });
    expect(collectorStroke.status).toBe(404);

    // Y otra organización no puede cerrar esta caja (aislamiento).
    const outsider = await registerVerifiedUser('outsider', '10.5.0.24');
    await createOrganization(outsider, 'Financiera Ajena Cierre');
    const crossClose = await call('POST', `/api/cash/registers/${ownerRegister}/close`, {
      cookie: outsider,
      ip: '10.5.0.24',
      body: { notes: null },
    });
    expect(crossClose.status).toBe(404);

    expect(orgId).toBeTruthy();
  });
});

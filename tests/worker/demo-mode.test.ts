import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { app } from '../../src/worker/app';
import { dbFrom } from '../../src/worker/db';
import type { Env } from '../../src/worker/env';

const BASE = 'http://localhost';
const NOW = Date.UTC(2026, 5, 15, 12, 0, 0);

const ORG = 'org_demo_test';
const USR_ADMIN = 'usr_demo_admin';
const USR_GUEST = 'usr_demo_guest';
const USR_REAL = 'usr_demo_real';
const ROL_OWNER = 'rol_demo_owner';
const ROL_COLLECTOR = 'rol_demo_collector';

const db = () => dbFrom((env as unknown as Env).DB);

async function call(method: string, path: string, cookie?: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = { accept: 'application/json', 'cf-connecting-ip': '10.9.9.9' };
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers['content-type'] = 'application/json';

  return app.fetch(
    new Request(`${BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env as unknown as Env,
    {
      waitUntil: () => undefined,
      passThroughOnException: () => undefined,
    } as never,
  );
}

async function seedDemoOrg(): Promise<void> {
  const database = db();

  for (const [id, email, admin, demoGuest] of [
    [USR_ADMIN, 'admin@demo.test', 1, 0],
    [USR_GUEST, 'invitado@demo.test', 0, 1],
    [USR_REAL, 'marioescoto@gmail.com', 0, 0],
  ] as const) {
    await database.run(
      `INSERT OR IGNORE INTO users (id, email, full_name, password_hash, password_salt, password_iterations, email_verified_at, is_platform_admin, status, created_at, updated_at, is_demo_guest)
       VALUES (?, ?, 'Demo', 'x', 'y', 1, ?, ?, 'active', ?, ?, ?)`,
      [id, email, NOW, admin, NOW, NOW, demoGuest],
    );
  }

  await database.run(
    `INSERT OR IGNORE INTO organizations (id, name, slug, owner_user_id, currency, status, created_at, updated_at)
     VALUES (?, 'Financiera Credibas', 'financiera-demo', ?, 'NIO', 'active', ?, ?)`,
    [ORG, USR_ADMIN, NOW, NOW],
  );

  await database.run(
    `INSERT OR IGNORE INTO roles (id, org_id, key, name, is_system, created_at) VALUES
       (?, ?, 'owner', 'Propietario', 1, ?),
       (?, ?, 'collector', 'Cobrador', 1, ?)`,
    [ROL_OWNER, ORG, NOW, ROL_COLLECTOR, ORG, NOW],
  );

  await database.run(
    `INSERT OR IGNORE INTO organization_members (id, org_id, user_id, role_id, status, created_at, updated_at) VALUES
       ('mem_demo_admin', ?, ?, ?, 'active', ?, ?),
       ('mem_demo_real', ?, ?, ?, 'active', ?, ?),
       ('mem_demo_guest', ?, ?, ?, 'active', ?, ?)`,
    [ORG, USR_ADMIN, ROL_OWNER, NOW, NOW, ORG, USR_REAL, ROL_OWNER, NOW - 10_000, NOW - 10_000, ORG, USR_GUEST, ROL_OWNER, NOW, NOW],
  );

  // Permiso de solo lectura necesario para cotizar planes (cálculo sin escritura).
  await database.run(
    `INSERT OR IGNORE INTO role_permissions (role_id, permission_key) VALUES (?, 'billing.read')`,
    [ROL_OWNER],
  );
}

describe('demo pública', () => {
  it('abre una sesión de solo lectura con un miembro sin privilegios de plataforma', async () => {
    await seedDemoOrg();

    const response = await call('POST', '/api/public/demo');
    expect(response.status).toBe(200);

    const cookie = (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    expect(cookie).toContain('credibas_session');

    const me = await call('GET', '/api/auth/me', cookie);
    expect(me.status).toBe(200);
    const body = (await me.json()) as { isDemo: boolean; user: { email: string; isPlatformAdmin: boolean } };

    expect(body.isDemo).toBe(true);
    expect(body.user.isPlatformAdmin).toBe(false);
    expect(body.user.email).toBe('invitado@demo.test');
  });

  it('no inicia sesión con una cuenta real si falta el invitado de demo', async () => {
    await seedDemoOrg();
    await db().run(`UPDATE users SET is_demo_guest = 0 WHERE id = ?`, [USR_GUEST]);

    const response = await call('POST', '/api/public/demo');
    expect(response.status).toBe(404);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('demo_unavailable');
    await db().run(`UPDATE users SET is_demo_guest = 1 WHERE id = ?`, [USR_GUEST]);
  });

  it('rechaza escrituras y el panel de plataforma', async () => {
    await seedDemoOrg();

    const session = await call('POST', '/api/public/demo');
    const cookie = (session.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

    const write = await call('POST', '/api/clients', cookie);
    expect(write.status).toBe(403);
    const writeBody = (await write.json()) as { error: { code: string } };
    expect(writeBody.error.code).toBe('demo_read_only');

    const admin = await call('GET', '/api/admin/overview', cookie);
    expect(admin.status).toBe(404);
  });

  it('permite cálculos de solo lectura pero sigue bloqueando cambios', async () => {
    await seedDemoOrg();

    const session = await call('POST', '/api/public/demo');
    const cookie = (session.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

    // Cotizar un plan es cálculo puro (no persiste): debe funcionar en la demo.
    const quote = await call('POST', '/api/subscriptions/quote', cookie, {
      planKey: 'solo',
      billingCycle: 'monthly',
      moduleKeys: [],
      addons: [],
    });
    expect(quote.status).toBe(200);
    const quoteBody = (await quote.json()) as { quote: { totalCents: number } };
    expect(quoteBody.quote.totalCents).toBe(1000);

    // Solicitar un cambio de plan sí es una escritura: sigue prohibida.
    const request = await call('POST', '/api/subscriptions/request', cookie, {
      planKey: 'solo',
      billingCycle: 'monthly',
      moduleKeys: [],
      addons: [],
    });
    expect(request.status).toBe(403);
    const body = (await request.json()) as { error: { code: string } };
    expect(body.error.code).toBe('demo_read_only');
  });

  it('permite iniciar sesión con una cuenta real desde la demo', async () => {
    await seedDemoOrg();

    const session = await call('POST', '/api/public/demo');
    const cookie = (session.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

    const login = await app.fetch(
      new Request(`${BASE}/api/auth/login`, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          cookie,
          'cf-connecting-ip': '10.9.9.9',
        },
        body: JSON.stringify({ email: 'nadie@demo.test', password: 'Clave1234' }),
      }),
      env as unknown as Env,
      { waitUntil: () => undefined, passThroughOnException: () => undefined } as never,
    );

    // La petición llega al login: credenciales inválidas (401), no demo_read_only (403).
    expect(login.status).toBe(401);
    const body = (await login.json()) as { error: { code: string } };
    expect(body.error.code).not.toBe('demo_read_only');

    // Las escrituras de la cuenta siguen bloqueadas en la sesión de demo.
    const changePassword = await app.fetch(
      new Request(`${BASE}/api/auth/change-password`, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          cookie,
          'cf-connecting-ip': '10.9.9.9',
        },
        body: JSON.stringify({ currentPassword: 'x', newPassword: 'Clave1234' }),
      }),
      env as unknown as Env,
      { waitUntil: () => undefined, passThroughOnException: () => undefined } as never,
    );
    expect(changePassword.status).toBe(403);
  });
});

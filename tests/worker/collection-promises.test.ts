import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { app } from '../../src/worker/app';
import type { Env } from '../../src/worker/env';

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
  headers['cf-connecting-ip'] = '10.3.0.1';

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

async function setup(suffix: string): Promise<{ cookie: string; clientId: string }> {
  const email = `promesas-${suffix}@credibas.test`;
  const registered = await call('POST', '/api/auth/register', {
    body: { fullName: `Persona ${suffix}`, email, password: PASSWORD, acceptTerms: true },
  });
  expect(registered.status).toBe(201);
  await env.DB.prepare(`UPDATE users SET email_verified_at = ? WHERE email = ?`).bind(Date.now(), email).run();

  const login = await call('POST', '/api/auth/login', { body: { email, password: PASSWORD } });
  expect(login.status).toBe(200);
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0] as string;

  const orgResponse = await call('POST', '/api/organizations', {
    cookie,
    body: { name: `Financiera ${suffix}`, currency: 'NIO', timezone: 'America/Managua' },
  });
  expect(orgResponse.status).toBe(201);
  const orgId = ((await orgResponse.json()) as { orgId: string }).orgId;
  await env.DB.prepare(
    `UPDATE subscriptions SET plan_id = (SELECT id FROM plans WHERE key = 'professional'), status = 'active' WHERE org_id = ?`,
  )
    .bind(orgId)
    .run();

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
  return { cookie, clientId };
}

describe('estado de promesas de pago (cobranza)', () => {
  it('crea una promesa pendiente y permite marcarla cumplida o incumplida con trazabilidad', async () => {
    const { cookie, clientId } = await setup('flujo');
    const today = new Date().toISOString().slice(0, 10);

    const created = await call('POST', '/api/collections/activities', {
      cookie,
      body: {
        clientId,
        type: 'promise',
        outcome: 'Promete pagar',
        notes: 'Pasará el viernes',
        promiseAmountCents: 50_000,
        promiseDate: today,
      },
    });
    expect(created.status).toBe(201);
    const activityId = ((await created.json()) as { activityId: string }).activityId;

    const promises = await call('GET', '/api/collections/promises', { cookie });
    expect(promises.status).toBe(200);
    const promiseItems = ((await promises.json()) as {
      items: Array<{ id: string; promiseStatus: string | null }>;
    }).items;
    expect(promiseItems.find((item) => item.id === activityId)?.promiseStatus).toBe('pending');

    const marked = await call('PATCH', `/api/collections/activities/${activityId}/promise`, {
      cookie,
      body: { status: 'kept' },
    });
    expect(marked.status).toBe(200);

    const afterMark = await call('GET', '/api/collections/activities?type=promise', { cookie });
    const activityItems = ((await afterMark.json()) as {
      items: Array<{ id: string; promiseStatus: string | null }>;
    }).items;
    expect(activityItems.find((item) => item.id === activityId)?.promiseStatus).toBe('kept');

    const audit = await env.DB.prepare(
      `SELECT COUNT(*) AS total FROM audit_logs WHERE org_id = (SELECT org_id FROM collection_activities WHERE id = ?) AND action = 'collection.promise_status_changed' AND entity_id = ?`,
    )
      .bind(activityId, activityId)
      .first<{ total: number }>();
    expect(Number(audit?.total ?? 0)).toBe(1);
  });

  it('valida estado, tipo de actividad y existencia', async () => {
    const { cookie, clientId } = await setup('validacion');
    const today = new Date().toISOString().slice(0, 10);

    const callActivity = await call('POST', '/api/collections/activities', {
      cookie,
      body: { clientId, type: 'call', outcome: 'Sin respuesta', notes: null },
    });
    expect(callActivity.status).toBe(201);
    const callId = ((await callActivity.json()) as { activityId: string }).activityId;

    const onCall = await call('PATCH', `/api/collections/activities/${callId}/promise`, {
      cookie,
      body: { status: 'kept' },
    });
    expect(onCall.status).toBe(400);

    const promiseActivity = await call('POST', '/api/collections/activities', {
      cookie,
      body: {
        clientId,
        type: 'promise',
        outcome: null,
        notes: null,
        promiseAmountCents: 10_000,
        promiseDate: today,
      },
    });
    expect(promiseActivity.status).toBe(201);
    const promiseId = ((await promiseActivity.json()) as { activityId: string }).activityId;

    const invalid = await call('PATCH', `/api/collections/activities/${promiseId}/promise`, {
      cookie,
      body: { status: 'otro' },
    });
    expect(invalid.status).toBe(400);

    const missing = await call('PATCH', `/api/collections/activities/act_inexistente/promise`, {
      cookie,
      body: { status: 'kept' },
    });
    expect(missing.status).toBe(404);
  });
});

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
  headers['cf-connecting-ip'] = options.ip ?? '10.0.0.1';

  const request = new Request(`${BASE}${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });

  return app.fetch(request, env as unknown as Env, {
    waitUntil: () => undefined,
    passThroughOnException: () => undefined,
  } as never);
}

function sessionCookie(response: Response): string {
  const raw = response.headers.get('set-cookie');
  if (!raw) throw new Error('La respuesta no incluyó cookie de sesión');
  return raw.split(';')[0] as string;
}

async function registerVerifiedUser(suffix: string, ip: string): Promise<{ cookie: string }> {
  const email = `referencia-${suffix}@credibas.test`;
  const registered = await call('POST', '/api/auth/register', {
    ip,
    body: { fullName: `Persona ${suffix}`, email, password: PASSWORD, acceptTerms: true },
  });
  expect(registered.status).toBe(201);

  await env.DB.prepare(`UPDATE users SET email_verified_at = ? WHERE email = ?`).bind(Date.now(), email).run();

  const login = await call('POST', '/api/auth/login', { ip, body: { email, password: PASSWORD } });
  expect(login.status).toBe(200);
  return { cookie: sessionCookie(login) };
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
    body: { fullName, identification: null, phone: '8888-0000', email: null, address: null, references: [], notes: null, status: 'active' },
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

const JPEG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01]);

async function uploadImage(cookie: string, paymentId: string, bytes: Uint8Array, type: string, name: string): Promise<Response> {
  const form = new FormData();
  form.append('image', new File([bytes.buffer as ArrayBuffer], name, { type }));
  const request = new Request(`${BASE}/api/payments/${paymentId}/reference-image`, {
    method: 'POST',
    headers: { cookie, 'cf-connecting-ip': '10.0.0.40' },
    body: form,
  });
  return app.fetch(request, env as unknown as Env, {
    waitUntil: () => undefined,
    passThroughOnException: () => undefined,
  } as never);
}

async function setupPayment(suffix: string, ip: string) {
  const user = await registerVerifiedUser(suffix, ip);
  await createOrganization(user.cookie, `Financiera ${suffix}`);
  const clientId = await createClient(user.cookie, `Cliente de ${suffix}`);
  const loanId = await createLoan(user.cookie, clientId);
  const today = new Date().toISOString().slice(0, 10);
  const payment = await call('POST', '/api/payments', {
    cookie: user.cookie,
    body: { loanId, amountCents: 50_000, method: 'transfer', paidAt: today, reference: 'TR-001', mode: 'regular' },
  });
  expect(payment.status).toBe(201);
  const paymentId = ((await payment.json()) as { paymentId: string }).paymentId;
  return { cookie: user.cookie, paymentId };
}

describe('imagen de referencia del pago', () => {
  it('adjunta una imagen, la sirve y la expone en el detalle del pago', async () => {
    const { cookie, paymentId } = await setupPayment('alfa', '10.0.0.41');

    const uploaded = await uploadImage(cookie, paymentId, JPEG_HEADER, 'image/jpeg', 'comprobante.jpg');
    expect(uploaded.status).toBe(200);
    const uploadedBody = (await uploaded.json()) as { ok: boolean; referenceImageUrl: string };
    expect(uploadedBody.referenceImageUrl).toBe(`/api/payments/${paymentId}/reference-image`);

    const detail = await call('GET', `/api/payments/${paymentId}`, { cookie });
    expect(detail.status).toBe(200);
    const detailBody = (await detail.json()) as { payment: { referenceImageUrl: string | null } };
    expect(detailBody.payment.referenceImageUrl).toBe(`/api/payments/${paymentId}/reference-image`);

    const image = await call('GET', `/api/payments/${paymentId}/reference-image`, { cookie });
    expect(image.status).toBe(200);
    expect(image.headers.get('content-type')).toBe('image/jpeg');
    const bytes = new Uint8Array(await image.arrayBuffer());
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xff, 0xd8, 0xff]);
  });

  it('rechaza archivos que no son imágenes o cuyo contenido no coincide', async () => {
    const { cookie, paymentId } = await setupPayment('beta', '10.0.0.42');

    const wrongContent = await uploadImage(cookie, paymentId, new TextEncoder().encode('no es una imagen'), 'image/jpeg', 'falso.jpg');
    expect(wrongContent.status).toBe(400);

    const wrongType = await uploadImage(cookie, paymentId, JPEG_HEADER, 'application/pdf', 'comprobante.pdf');
    expect(wrongType.status).toBe(400);
  });

  it('no permite ver ni adjuntar imágenes de otra organización', async () => {
    const owner = await setupPayment('gamma', '10.0.0.43');
    const uploaded = await uploadImage(owner.cookie, owner.paymentId, JPEG_HEADER, 'image/jpeg', 'comprobante.jpg');
    expect(uploaded.status).toBe(200);

    const intruder = await registerVerifiedUser('delta', '10.0.0.44');
    await createOrganization(intruder.cookie, 'Financiera Delta');

    const crossRead = await call('GET', `/api/payments/${owner.paymentId}/reference-image`, { cookie: intruder.cookie });
    expect(crossRead.status).toBe(404);

    const crossUpload = await uploadImage(intruder.cookie, owner.paymentId, JPEG_HEADER, 'image/jpeg', 'comprobante.jpg');
    expect(crossUpload.status).toBe(404);
  });

  it('no permite adjuntar imagen a un pago revertido', async () => {
    const { cookie, paymentId } = await setupPayment('epsilon', '10.0.0.45');

    const reversed = await call('POST', `/api/payments/${paymentId}/reverse`, {
      cookie,
      body: { reason: 'Pago duplicado detectado en conciliación' },
    });
    expect(reversed.status).toBe(200);

    const uploaded = await uploadImage(cookie, paymentId, JPEG_HEADER, 'image/jpeg', 'comprobante.jpg');
    expect(uploaded.status).toBe(409);
  });
});

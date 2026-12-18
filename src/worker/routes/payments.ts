import { Hono } from 'hono';
import { dbFrom } from '../db';
import { AppError } from '../lib/errors';
import { paginated, parseBody, parseQuery } from '../middleware/core';
import { requireAuth, requireOrg, requirePermission } from '../middleware/guards';
import { PERMISSIONS } from '../../shared/rbac';
import { paymentInputSchema, reversePaymentSchema } from '../../shared/validation';
import { paginationSchema } from '../../shared/validation';
import { getPayment, listPaymentAllocations, listPayments, setPaymentReferenceImage } from '../repositories/payments';
import { getInstallment } from '../repositories/loans';
import { registerPayment, reversePaymentService } from '../services/payment-service';
import { getOrgSetting } from '../repositories/organizations';
import { consumeExportQuota, getLimitState } from '../services/limits';
import { newId } from '../lib/crypto';
import { sniffFileType } from '../lib/file-type';
import { writeAudit } from '../repositories/audit';
import { mapPayment } from './mappers';
import { buildLoanContext } from './helpers';
import { todayInTimezone } from '../../shared/finance/dates';
import { buildXlsx, safeFileName, type XlsxCell } from '../lib/xlsx';
import type { AppEnv } from '../types';

export const paymentRoutes = new Hono<AppEnv>();

paymentRoutes.use('*', requireAuth, requireOrg);

const MAX_REFERENCE_IMAGE_BYTES = 512 * 1024;
const REFERENCE_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

paymentRoutes.get('/', requirePermission(PERMISSIONS.paymentsRead), async (c) => {
  const db = dbFrom(c.env.DB);
  const query = parseQuery(c, paginationSchema);
  const url = new URL(c.req.url);

  const { items, total } = await listPayments(db, c.get('orgId') as string, {
    search: query.search,
    status: query.status,
    method: url.searchParams.get('method') ?? undefined,
    from: url.searchParams.get('from') ?? undefined,
    to: url.searchParams.get('to') ?? undefined,
    loanId: url.searchParams.get('loanId') ?? undefined,
    clientId: url.searchParams.get('clientId') ?? undefined,
    page: query.page,
    pageSize: query.pageSize,
  });

  return c.json(paginated(items.map((item) => mapPayment(item)), query.page, query.pageSize, total));
});

paymentRoutes.post('/', requirePermission(PERMISSIONS.paymentsWrite), async (c) => {
  const db = dbFrom(c.env.DB);
  const context = await buildLoanContext(c);
  const input = await parseBody(c, paymentInputSchema);

  if (input.paidAt > todayInTimezone(c.get('orgTimezone'))) {
    throw AppError.badRequest('La fecha del pago no puede ser futura');
  }

  // Respeta los métodos de pago habilitados por la organización.
  const preferences = await getOrgSetting<{ paymentMethods?: string[] }>(
    db,
    c.get('orgId') as string,
    'org.preferences',
  );
  const allowedMethods = preferences?.paymentMethods ?? [];
  if (allowedMethods.length > 0 && !allowedMethods.includes(input.method)) {
    throw AppError.badRequest('El método de pago no está habilitado para esta organización');
  }

  const result = await registerPayment(c.env, db, context, input, Date.now());
  return c.json({ ok: true, ...result }, 201);
});

const paymentMethodLabel: Record<string, string> = {
  cash: 'Efectivo',
  transfer: 'Transferencia',
  card: 'Tarjeta',
  other: 'Otro',
};

const paymentStatusLabel: Record<string, string> = {
  confirmed: 'Pagado',
  reversed: 'Anulado',
};

paymentRoutes.get('/export.xlsx', requirePermission(PERMISSIONS.reportsExport), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const orgName = (c.get('orgName') as string | null) ?? 'Credibas';
  const today = todayInTimezone(c.get('orgTimezone'));

  await consumeExportQuota(db, orgId, c.get('orgTimezone'));

  const { items } = await listPayments(db, orgId, { page: 1, pageSize: 5_000 });

  const headers = ['Fecha', 'Préstamo', 'Cliente', 'Monto', 'Moneda', 'Método', 'Referencia', 'Estado', 'Registró'];
  const headerCells: XlsxCell[] = headers.map((value) => ({
    value,
    bold: true,
    color: '3B2E00',
    fill: 'F1E0A6',
    border: true,
  }));
  const rows: XlsxCell[][] = [
    headerCells,
    ...items.map((item): XlsxCell[] => [
      { value: item.paid_at, border: true },
      { value: item.loan_code, border: true },
      { value: item.client_name, border: true },
      { value: item.amount_cents / 100, align: 'right', border: true },
      { value: item.currency, border: true },
      { value: paymentMethodLabel[item.method] ?? item.method, border: true },
      { value: item.reference ?? '', border: true },
      { value: paymentStatusLabel[item.status] ?? item.status, border: true },
      { value: item.created_by_name ?? '', border: true },
    ]),
  ];
  const workbook = buildXlsx(
    {
      name: 'Pagos',
      columns: [{ width: 14 }, { width: 16 }, { width: 30 }, { width: 15 }, { width: 10 }, { width: 16 }, { width: 22 }, { width: 14 }, { width: 24 }],
      rows,
      freezeRows: 1,
    },
    { creator: orgName },
  );

  await writeAudit(
    db,
    { orgId, actorUserId: c.get('userId'), action: 'payment.exported', entityType: 'payment', entityId: null, after: { format: 'xlsx', count: items.length }, ip: c.get('clientIp') },
    Date.now(),
  );

  const fileName = `Pagos - ${safeFileName(orgName)} - ${today}.xlsx`;
  return new Response(workbook as unknown as BodyInit, {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      'content-length': String(workbook.byteLength),
    },
  });
});

paymentRoutes.get('/:id/reference-image', requirePermission(PERMISSIONS.paymentsRead), async (c) => {
  const db = dbFrom(c.env.DB);
  const payment = await getPayment(db, c.get('orgId') as string, c.req.param('id'));
  if (!payment?.reference_image_key) throw AppError.notFound('Este pago no tiene imagen adjunta');

  const object = await c.env.FILES.get(payment.reference_image_key);
  if (!object) throw AppError.notFound('La imagen ya no está disponible');

  return new Response(object.body, {
    headers: {
      'content-type': payment.reference_image_type ?? object.httpMetadata?.contentType ?? 'image/jpeg',
      'content-disposition': 'inline',
      'cache-control': 'private, max-age=0, must-revalidate',
    },
  });
});

paymentRoutes.post('/:id/reference-image', requirePermission(PERMISSIONS.paymentsWrite), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const payment = await getPayment(db, orgId, c.req.param('id'));
  if (!payment) throw AppError.notFound('Pago no encontrado');
  if (payment.status !== 'confirmed') {
    throw AppError.conflict('No se puede adjuntar una imagen a un pago revertido');
  }

  const form = await c.req.formData();
  const file = form.get('image');
  if (!(file instanceof File)) throw AppError.badRequest('Adjunta una imagen válida');
  if (file.size === 0) throw AppError.badRequest('La imagen está vacía');
  if (file.size > MAX_REFERENCE_IMAGE_BYTES) {
    throw AppError.badRequest('La imagen no puede superar 512 KB después de comprimirla');
  }
  if (!REFERENCE_IMAGE_TYPES.has(file.type)) {
    throw AppError.badRequest('Formato no permitido. Usa JPG, PNG o WEBP.');
  }

  const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (sniffFileType(header) !== file.type) {
    throw AppError.badRequest('El contenido de la imagen no corresponde al formato declarado');
  }

  const limits = await getLimitState(db, orgId);
  const storageLimit = limits.limits.storage_mb;
  if (storageLimit !== undefined && storageLimit >= 0) {
    const usedMb = limits.usage.storage_mb ?? 0;
    const incomingMb = Math.ceil(file.size / (1024 * 1024));
    if (usedMb + incomingMb > storageLimit) {
      throw AppError.limitExceeded(`Tu plan permite ${storageLimit} MB de almacenamiento.`, {
        metric: 'storage_mb',
        limit: storageLimit,
      });
    }
  }

  const now = Date.now();
  const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const key = `org/${orgId}/payments/${payment.id}/${newId('fil')}.${extension}`;
  await c.env.FILES.put(key, await file.arrayBuffer(), {
    httpMetadata: { contentType: file.type },
    customMetadata: { orgId, paymentId: payment.id, originalName: file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) },
  });

  await setPaymentReferenceImage(db, {
    orgId,
    paymentId: payment.id,
    r2Key: key,
    contentType: file.type,
    sizeBytes: file.size,
  });
  if (payment.reference_image_key) await c.env.FILES.delete(payment.reference_image_key);

  await writeAudit(
    db,
    {
      orgId,
      actorUserId: c.get('userId'),
      action: 'payment.reference_image_attached',
      entityType: 'payment',
      entityId: payment.id,
      before: { referenceImageKey: payment.reference_image_key },
      after: { referenceImageKey: key, sizeBytes: file.size, contentType: file.type },
      ip: c.get('clientIp'),
      userAgent: c.req.header('user-agent') ?? null,
    },
    now,
  );

  return c.json({ ok: true, referenceImageUrl: `/api/payments/${payment.id}/reference-image` });
});

paymentRoutes.get('/:id', requirePermission(PERMISSIONS.paymentsRead), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;

  const payment = await getPayment(db, orgId, c.req.param('id'));
  if (!payment) throw AppError.notFound('Pago no encontrado');

  const allocations = await listPaymentAllocations(db, orgId, payment.id);
  const detailed = await Promise.all(
    allocations.map(async (allocation) => {
      const installment = await getInstallment(db, orgId, allocation.installment_id);
      return { ...allocation, installmentNumber: installment?.number ?? 0 };
    }),
  );

  const summary = mapPayment(payment);
  return c.json({
    payment: {
      ...summary,
      allocations: detailed.map((item) => ({
        installmentId: item.installment_id,
        installmentNumber: item.installmentNumber,
        principalCents: item.principal_cents,
        interestCents: item.interest_cents,
        feeCents: item.fee_cents,
        lateFeeCents: item.late_fee_cents,
      })),
    },
  });
});

paymentRoutes.post('/:id/reverse', requirePermission(PERMISSIONS.paymentsReverse), async (c) => {
  const db = dbFrom(c.env.DB);
  const context = await buildLoanContext(c);
  const input = await parseBody(c, reversePaymentSchema);

  await reversePaymentService(c.env, db, context, c.req.param('id'), input.reason, Date.now());
  return c.json({ ok: true, message: 'Pago revertido y registrado en auditoría.' });
});

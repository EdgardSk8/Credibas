import { Hono } from 'hono';
import { dbFrom } from '../db';
import { AppError } from '../lib/errors';
import { paginated, parseBody, parseQuery } from '../middleware/core';
import { requireAuth, requireOrg, requirePermission } from '../middleware/guards';
import { PERMISSIONS } from '../../shared/rbac';
import { paymentInputSchema, reversePaymentSchema } from '../../shared/validation';
import { paginationSchema } from '../../shared/validation';
import { getPayment, listPaymentAllocations, listPayments } from '../repositories/payments';
import { getInstallment } from '../repositories/loans';
import { registerPayment, reversePaymentService } from '../services/payment-service';
import { consumeExportQuota } from '../services/limits';
import { writeAudit } from '../repositories/audit';
import { mapPayment } from './mappers';
import { buildLoanContext } from './helpers';
import { todayInTimezone } from '../../shared/finance/dates';
import { buildXlsx, safeFileName, type XlsxCell } from '../lib/xlsx';
import type { AppEnv } from '../types';

export const paymentRoutes = new Hono<AppEnv>();

paymentRoutes.use('*', requireAuth, requireOrg);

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

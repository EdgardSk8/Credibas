import { Hono } from 'hono';
import { z } from 'zod';
import { dbFrom } from '../db';
import { AppError } from '../lib/errors';
import { paginated, parseBody, parseQuery } from '../middleware/core';
import { requireAuth, requireOrg, requirePermission } from '../middleware/guards';
import { PERMISSIONS } from '../../shared/rbac';
import { loanAdjustmentSchema, loanCancelSchema, loanInputSchema, loanWaiverSchema, paginationSchema } from '../../shared/validation';
import { generateSchedule } from '../../shared/finance/schedule';
import { todayInTimezone } from '../../shared/finance/dates';
import { createLoanWaiver, getLoan, listInstallments, listLoanWaivers, listLoans } from '../repositories/loans';
import { listPayments } from '../repositories/payments';
import { adjustLoan, cancelLoan, createLoanForOrganization } from '../services/loan-service';
import { consumeExportQuota } from '../services/limits';
import { writeAudit } from '../repositories/audit';
import { mapInstallment, mapLoan, mapPayment } from './mappers';
import { buildLoanContext } from './helpers';
import { buildXlsx, safeFileName, type XlsxCell } from '../lib/xlsx';
import type { AppEnv } from '../types';

export const loanRoutes = new Hono<AppEnv>();

loanRoutes.use('*', requireAuth, requireOrg);

const previewSchema = z
  .object({
    principalCents: z.number().int().positive(),
    interestRateBps: z.number().int().min(0).max(10_000),
    amortizationMethod: z.enum(['flat_interest', 'fixed_installment', 'declining_principal']),
    installmentCount: z.number().int().min(1).max(520),
    frequency: z.enum(['daily', 'weekly', 'biweekly', 'monthly', 'bimonthly', 'quarterly', 'semiannual', 'yearly', 'custom']),
    customDays: z.number().int().positive().max(365).nullable().optional(),
    firstDueDate: z.iso.date(),
    feeCents: z.number().int().min(0).default(0),
  })
  .superRefine((value, ctx) => {
    if (value.frequency === 'custom' && !value.customDays) {
      ctx.addIssue({ code: 'custom', path: ['customDays'], message: 'Indica cada cuántos días se cobra' });
    }
  });

loanRoutes.post('/preview', requirePermission(PERMISSIONS.loansRead), async (c) => {
  const input = await parseBody(c, previewSchema);
  const schedule = generateSchedule({
    principalCents: input.principalCents,
    interestRateBps: input.interestRateBps,
    installmentCount: input.installmentCount,
    method: input.amortizationMethod,
    frequency: input.frequency,
    customDays: input.customDays ?? null,
    firstDueDate: input.firstDueDate,
    feeCents: input.feeCents,
  });

  return c.json({
    schedule: schedule.installments,
    totals: {
      totalPrincipalCents: schedule.totalPrincipalCents,
      totalInterestCents: schedule.totalInterestCents,
      totalFeeCents: schedule.totalFeeCents,
      totalToPayCents: schedule.totalToPayCents,
      annualizedRateBps: schedule.annualizedRateBps,
    },
  });
});

loanRoutes.get('/', requirePermission(PERMISSIONS.loansRead), async (c) => {
  const db = dbFrom(c.env.DB);
  const query = parseQuery(c, paginationSchema);
  const orgId = c.get('orgId') as string;
  const today = todayInTimezone(c.get('orgTimezone'));
  const clientId = new URL(c.req.url).searchParams.get('clientId') ?? undefined;

  const { items, total } = await listLoans(db, orgId, today, {
    search: query.search,
    status: query.status,
    clientId,
    page: query.page,
    pageSize: query.pageSize,
    sort: query.sort,
    direction: query.direction,
  });

  return c.json(paginated(items.map(mapLoan), query.page, query.pageSize, total));
});

loanRoutes.post('/', requirePermission(PERMISSIONS.loansWrite), async (c) => {
  const db = dbFrom(c.env.DB);
  const context = await buildLoanContext(c);
  const input = await parseBody(c, loanInputSchema);

  if (input.disbursementDate > todayInTimezone(c.get('orgTimezone'))) {
    throw AppError.badRequest('La fecha de desembolso no puede ser futura');
  }

  const { loanId } = await createLoanForOrganization(c.env, db, context, input, Date.now());
  return c.json({ ok: true, loanId }, 201);
});

const loanStatusLabel: Record<string, string> = {
  draft: 'Borrador',
  active: 'Activo',
  settled: 'Liquidado',
  defaulted: 'En mora',
  cancelled: 'Cancelado',
  restructured: 'Reestructurado',
};

const loanFrequencyLabel: Record<string, string> = {
  daily: 'Diaria',
  weekly: 'Semanal',
  biweekly: 'Quincenal',
  monthly: 'Mensual',
  bimonthly: 'Bimestral',
  quarterly: 'Trimestral',
  semiannual: 'Semestral',
  yearly: 'Anual',
  custom: 'Personalizada',
};

loanRoutes.get('/export.xlsx', requirePermission(PERMISSIONS.reportsExport), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const orgName = (c.get('orgName') as string | null) ?? 'Credibas';
  const today = todayInTimezone(c.get('orgTimezone'));

  await consumeExportQuota(db, orgId, c.get('orgTimezone'));

  const { items } = await listLoans(db, orgId, today, { page: 1, pageSize: 5_000, direction: 'desc' });
  const headers = [
    'Código', 'Cliente', 'Moneda', 'Capital', 'Tasa período', 'Cuotas', 'Frecuencia',
    'Desembolso', 'Total a pagar', 'Saldo pendiente', 'Saldo vencido', 'Estado',
  ];
  const headerCells: XlsxCell[] = headers.map((value) => ({
    value,
    bold: true,
    color: '3B2E00',
    fill: 'F1E0A6',
    border: true,
  }));
  const rows: XlsxCell[][] = [
    headerCells,
    ...items.map((row): XlsxCell[] => [
      { value: row.code, border: true },
      { value: row.client_name, border: true },
      { value: row.currency, border: true },
      { value: row.principal_cents / 100, align: 'right', border: true },
      { value: Number((row.interest_rate_bps / 100).toFixed(2)), format: 'percent', align: 'right', border: true },
      { value: row.installment_count, format: 'integer', align: 'right', border: true },
      { value: loanFrequencyLabel[row.frequency] ?? row.frequency, border: true },
      { value: row.disbursement_date, border: true },
      { value: row.total_to_pay_cents / 100, align: 'right', border: true },
      { value: Number(row.outstanding_cents ?? 0) / 100, align: 'right', border: true },
      { value: Number(row.overdue_cents ?? 0) / 100, align: 'right', border: true },
      { value: loanStatusLabel[row.status] ?? row.status, border: true },
    ]),
  ];
  const workbook = buildXlsx(
    {
      name: 'Préstamos',
      columns: [{ width: 16 }, { width: 30 }, { width: 10 }, { width: 15 }, { width: 15 }, { width: 10 }, { width: 16 }, { width: 14 }, { width: 17 }, { width: 17 }, { width: 15 }, { width: 16 }],
      rows,
      freezeRows: 1,
    },
    { creator: orgName },
  );

  await writeAudit(
    db,
    { orgId, actorUserId: c.get('userId'), action: 'loan.exported', entityType: 'loan', entityId: null, after: { format: 'xlsx', count: items.length }, ip: c.get('clientIp') },
    Date.now(),
  );

  const fileName = `Prestamos - ${safeFileName(orgName)} - ${today}.xlsx`;
  return new Response(workbook as unknown as BodyInit, {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      'content-length': String(workbook.byteLength),
    },
  });
});

loanRoutes.get('/:id', requirePermission(PERMISSIONS.loansRead), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const today = todayInTimezone(c.get('orgTimezone'));

  const loan = await getLoan(db, orgId, c.req.param('id'), today);
  if (!loan) throw AppError.notFound('Préstamo no encontrado');

  const installments = await listInstallments(db, orgId, loan.id, loan.schedule_version);
  const payments = await listPayments(db, orgId, { loanId: loan.id, page: 1, pageSize: 100 });

  return c.json({
    loan: mapLoan(loan),
    installments: installments.map(mapInstallment),
    payments: payments.items.map((payment) => mapPayment(payment)),
  });
});

loanRoutes.get('/:id/installments', requirePermission(PERMISSIONS.loansRead), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const today = todayInTimezone(c.get('orgTimezone'));
  const loan = await getLoan(db, orgId, c.req.param('id'), today);
  if (!loan) throw AppError.notFound('Préstamo no encontrado');

  const installments = await listInstallments(db, orgId, loan.id, loan.schedule_version);
  return c.json({ items: installments.map(mapInstallment), loan: mapLoan(loan) });
});

loanRoutes.get('/:id/payments', requirePermission(PERMISSIONS.paymentsRead), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const result = await listPayments(db, orgId, { loanId: c.req.param('id'), page: 1, pageSize: 100 });
  return c.json({ items: result.items.map((payment) => mapPayment(payment)) });
});

loanRoutes.get('/:id/waivers', requirePermission(PERMISSIONS.loansRead), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const loan = await getLoan(db, orgId, c.req.param('id'), todayInTimezone(c.get('orgTimezone')));
  if (!loan) throw AppError.notFound('Préstamo no encontrado');

  const items = await listLoanWaivers(db, orgId, loan.id);
  return c.json({
    items: items.map((item) => ({
      id: item.id,
      installmentId: item.installment_id,
      component: item.component,
      amountCents: item.amount_cents,
      reason: item.reason,
      createdAt: new Date(item.created_at).toISOString(),
      createdByName: item.created_by_name,
    })),
  });
});

loanRoutes.post('/:id/waivers', requirePermission(PERMISSIONS.loansAdjust), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const input = await parseBody(c, loanWaiverSchema);
  const loanId = c.req.param('id');
  const loan = await getLoan(db, orgId, loanId, todayInTimezone(c.get('orgTimezone')));
  if (!loan) throw AppError.notFound('Préstamo no encontrado');

  const now = Date.now();
  const result = await createLoanWaiver(
    db,
    {
      orgId,
      loanId,
      installmentId: input.installmentId,
      component: input.component,
      amountCents: input.amountCents,
      reason: input.reason,
      userId: c.get('userId') as string,
    },
    now,
  );

  if (!result.applied) {
    throw AppError.conflict(
      'El monto excede la mora o el interés pendiente de la cuota, o el préstamo ya no admite condonaciones. Revisa el saldo actualizado.',
    );
  }

  await writeAudit(
    db,
    {
      orgId,
      actorUserId: c.get('userId'),
      action: 'loan.waiver_created',
      entityType: 'loan_waiver',
      entityId: result.waiverId,
      after: {
        loanId,
        installmentId: input.installmentId,
        component: input.component,
        amountCents: input.amountCents,
        reason: input.reason,
      },
    },
    now,
  );

  return c.json({ ok: true, waiverId: result.waiverId }, 201);
});

loanRoutes.post('/:id/adjust', requirePermission(PERMISSIONS.loansAdjust), async (c) => {
  const db = dbFrom(c.env.DB);
  const context = await buildLoanContext(c);
  const input = await parseBody(c, loanAdjustmentSchema);

  const result = await adjustLoan(c.env, db, context, c.req.param('id'), input, Date.now());
  return c.json({ ok: true, version: result.version });
});

loanRoutes.post('/:id/cancel', requirePermission(PERMISSIONS.loansCancel), async (c) => {
  const db = dbFrom(c.env.DB);
  const context = await buildLoanContext(c);
  const body = await parseBody(c, loanCancelSchema);

  await cancelLoan(db, context, c.req.param('id'), body.reason, Date.now());
  return c.json({ ok: true });
});

import type { Env, MessageBatch, ScheduledController } from '../env';
import { dbFrom } from '../db';
import { sendEmail } from '../services/mailer';
import { purgeExpiredTokens } from '../repositories/tokens';
import { refreshOverdueInstallments } from '../repositories/loans';
import { refreshExpiredSubscriptions } from '../repositories/subscriptions';
import { runBillingCycle } from '../services/billing-cycle';
import { purgeRateLimits } from '../repositories/rate-limits';
import { deleteExpiredSessions } from '../repositories/sessions';
import { enqueueJob } from './queue';
import { calculateLateFeeCents } from '../../shared/finance/late-fees';
import { formatMoney } from '../../shared/finance/money';
import { addDays, diffDays, todayInTimezone } from '../../shared/finance/dates';
import { newId } from '../lib/crypto';
import type { JobMessage } from './types';
import type { Currency } from '../../shared/finance/types';
import type { Db } from '../db';

const AUDIT_RETENTION_DAYS = 365;
const NOTIFICATION_RETENTION_DAYS = 90;

/** Retención operativa: la auditoría se conserva un año; los avisos, 90 días. */
async function purgeOperationalData(db: Db, now: number): Promise<void> {
  await db.run(`DELETE FROM audit_logs WHERE created_at < ?`, [now - AUDIT_RETENTION_DAYS * 86_400_000]);
  await db.run(
    `DELETE FROM notifications
      WHERE created_at < ? AND status IN ('sent', 'read', 'failed')`,
    [now - NOTIFICATION_RETENTION_DAYS * 86_400_000],
  );
  await db.run(`DELETE FROM usage_counters WHERE period < ?`, [
    new Date(now - 400 * 86_400_000).toISOString().slice(0, 7),
  ]);
}

export async function handleQueue(env: Env, batch: MessageBatch<JobMessage>): Promise<void> {
  for (const message of batch.messages) {
    try {
      await processJob(env, message.body);
      message.ack();
    } catch (error) {
      console.error(`[queue] job ${message.body.type} falló (intento ${message.attempts}):`, error);
      message.retry({ delaySeconds: 60 });
    }
  }
}

async function processJob(env: Env, job: JobMessage): Promise<void> {
  const db = dbFrom(env.DB);
  const now = Date.now();

  switch (job.type) {
    case 'email.send':
      await sendEmail(env, { to: job.to, subject: job.subject, text: job.text, html: job.html });
      return;

    case 'maintenance.refresh-overdue': {
      await refreshOverdueInstallments(db, job.orgId, job.asOfDate, now);
      await accrueLateFeesForOrg(env, job.orgId, job.asOfDate, now);
      return;
    }

    case 'notifications.installment-reminders': {
      await createUpcomingReminders(env, job.orgId, job.asOfDate, now);
      return;
    }

    case 'notifications.overdue-digest': {
      await createOverdueDigest(env, job.orgId, job.asOfDate, now);
      return;
    }

    case 'billing.expire-subscriptions': {
      await refreshExpiredSubscriptions(db, now);
      return;
    }

    case 'billing.charge-due': {
      const result = await runBillingCycle(env, now);
      if (result.due > 0) console.log('[billing] ciclo ejecutado', result);
      return;
    }

    case 'cleanup.tokens': {
      await purgeExpiredTokens(db, now);
      await deleteExpiredSessions(db, now);
      await purgeRateLimits(db, now - 24 * 60 * 60 * 1000);
      await purgeOperationalData(db, now);
      return;
    }

    default: {
      const exhaustive: never = job;
      throw new Error(`Job no soportado: ${JSON.stringify(exhaustive)}`);
    }
  }
}

async function accrueLateFeesForOrg(env: Env, orgId: string, asOfDate: string, now: number): Promise<void> {  const db = dbFrom(env.DB);
  const rows = await db.all<{
    id: string;
    total_cents: number;
    paid_cents: number;
    due_date: string;
    late_fee_daily_bps: number;
    grace_days: number;
    late_fee_accrued_cents: number;
  }>(
    `SELECT i.id, i.total_cents,
            (i.paid_principal_cents + i.paid_interest_cents + i.paid_fee_cents) AS paid_cents,
            i.due_date, l.late_fee_daily_bps, l.grace_days, i.late_fee_accrued_cents
       FROM installments i
       JOIN loans l ON l.id = i.loan_id
      WHERE i.org_id = ? AND i.version = l.schedule_version AND l.status = 'active'
        AND l.deleted_at IS NULL AND l.late_fee_daily_bps > 0
        AND i.status IN ('pending', 'partial', 'overdue') AND i.due_date < ?
      LIMIT 2000`,
    [orgId, asOfDate],
  );

  const statements: Array<{ sql: string; params: Array<string | number | null> }> = [];
  for (const row of rows) {
    const fee = calculateLateFeeCents({
      totalCents: row.total_cents,
      paidCents: row.paid_cents,
      dueDate: row.due_date,
      asOfDate,
      dailyBps: row.late_fee_daily_bps,
      graceDays: row.grace_days,
    });
    if (fee !== row.late_fee_accrued_cents) {
      statements.push({
        sql: `UPDATE installments SET late_fee_accrued_cents = ?, updated_at = ? WHERE org_id = ? AND id = ?`,
        params: [fee, now, orgId, row.id],
      });
    }
    if (statements.length >= 100) {
      await db.batch(statements.splice(0, statements.length));
    }
  }
  if (statements.length > 0) await db.batch(statements);
}

async function orgOwner(
  env: Env,
  orgId: string,
): Promise<{ userId: string; email: string; name: string; currency: Currency } | null> {
  const db = dbFrom(env.DB);
  return db.first<{ userId: string; email: string; name: string; currency: Currency }>(
    `SELECT u.id AS userId, u.email, o.name, o.currency
       FROM organizations o JOIN users u ON u.id = o.owner_user_id
      WHERE o.id = ?`,
    [orgId],
  );
}

async function createUpcomingReminders(env: Env, orgId: string, asOfDate: string, now: number): Promise<void> {
  const db = dbFrom(env.DB);
  const preferences = await db.first<{ value_json: string }>(
    `SELECT value_json FROM settings WHERE org_id = ? AND key = 'org.preferences'`,
    [orgId],
  );
  let reminderDays = 2;
  if (preferences) {
    try {
      const parsed = JSON.parse(preferences.value_json) as { reminderDaysBeforeDue?: number };
      if (typeof parsed.reminderDaysBeforeDue === 'number') reminderDays = parsed.reminderDaysBeforeDue;
    } catch {
      // Ignora preferencias inválidas y usa el valor por defecto.
    }
  }

  const targetDate = addDays(asOfDate, reminderDays);
  const count = await db.count(
    `SELECT COUNT(*) AS total FROM installments i
       JOIN loans l ON l.id = i.loan_id
      WHERE i.org_id = ? AND i.version = l.schedule_version AND l.status = 'active'
        AND l.deleted_at IS NULL AND i.status IN ('pending', 'partial', 'overdue') AND i.due_date = ?`,
    [orgId, targetDate],
  );
  if (count === 0) return;

  const owner = await orgOwner(env, orgId);
  if (!owner) return;

  const rows = await db.all<{ clientId: string; fullName: string; loanCode: string; amountCents: number }>(
    `SELECT c.id AS clientId, c.full_name AS fullName, l.code AS loanCode,
            (i.total_cents - i.paid_principal_cents - i.paid_interest_cents - i.paid_fee_cents) AS amountCents
       FROM installments i
       JOIN loans l ON l.id = i.loan_id
       JOIN clients c ON c.id = l.client_id
      WHERE i.org_id = ? AND i.version = l.schedule_version AND l.status = 'active'
        AND l.deleted_at IS NULL AND i.status IN ('pending', 'partial', 'overdue') AND i.due_date = ?
      ORDER BY amountCents DESC
      LIMIT 3`,
    [orgId, targetDate],
  );

  const summary = rows
    .map((item) => `${item.fullName} (${item.loanCode}): ${formatMoney(item.amountCents, owner.currency)}`)
    .join(' · ');
  const remaining = count - rows.length;
  const body =
    summary.length > 0
      ? `${summary}${remaining > 0 ? ` · y ${remaining} cuota(s) más` : ''}`
      : `Revisa la agenda de cobros del ${targetDate}.`;
  const dayLabel = reminderDays === 1 ? 'día' : 'días';
  const title =
    count === 1
      ? `1 cuota vence en ${reminderDays} ${dayLabel}`
      : `${count} cuotas vencen en ${reminderDays} ${dayLabel}`;

  await db.run(
    `INSERT INTO notifications (id, org_id, user_id, type, title, body, channel, status, data_json, created_at, sent_at, read_at)
     VALUES (?, ?, ?, 'installment_reminder', ?, ?, 'in_app', 'sent', ?, ?, ?, NULL)`,
    [
      newId('ntf'),
      orgId,
      owner.userId,
      title,
      body,
      JSON.stringify({
        date: targetDate,
        count,
        clients: rows.map((item) => ({
          id: item.clientId,
          name: item.fullName,
          loan: item.loanCode,
          amountCents: item.amountCents,
        })),
      }),
      now,
      now,
    ],
  );
}

async function createOverdueDigest(env: Env, orgId: string, asOfDate: string, now: number): Promise<void> {
  const db = dbFrom(env.DB);
  const row = await db.first<{ count: number; clients: number; amount: number }>(
    `SELECT COUNT(*) AS count,
            COUNT(DISTINCT c.id) AS clients,
            COALESCE(SUM(i.principal_cents + i.interest_cents + i.fee_cents
              - i.paid_principal_cents - i.paid_interest_cents - i.paid_fee_cents), 0) AS amount
       FROM installments i
       JOIN loans l ON l.id = i.loan_id
       JOIN clients c ON c.id = l.client_id
      WHERE i.org_id = ? AND i.version = l.schedule_version AND l.status = 'active'
        AND l.deleted_at IS NULL AND i.status IN ('pending', 'partial', 'overdue') AND i.due_date < ?`,
    [orgId, asOfDate],
  );
  if (!row || Number(row.count) === 0) return;

  const owner = await orgOwner(env, orgId);
  if (!owner) return;

  const rows = await db.all<{ clientId: string; fullName: string; oldestDue: string; amountCents: number }>(
    `SELECT c.id AS clientId, c.full_name AS fullName, MIN(i.due_date) AS oldestDue,
            SUM(i.principal_cents + i.interest_cents + i.fee_cents
              - i.paid_principal_cents - i.paid_interest_cents - i.paid_fee_cents) AS amountCents
       FROM installments i
       JOIN loans l ON l.id = i.loan_id
       JOIN clients c ON c.id = l.client_id
      WHERE i.org_id = ? AND i.version = l.schedule_version AND l.status = 'active'
        AND l.deleted_at IS NULL AND i.status IN ('pending', 'partial', 'overdue') AND i.due_date < ?
      GROUP BY c.id
      ORDER BY amountCents DESC
      LIMIT 3`,
    [orgId, asOfDate],
  );

  const count = Number(row.count);
  const clientCount = Number(row.clients);
  const totalCents = Number(row.amount);
  const details = rows
    .map((item) => {
      const days = diffDays(item.oldestDue, asOfDate);
      return `${item.fullName}: ${formatMoney(item.amountCents, owner.currency)} (${days} ${days === 1 ? 'día' : 'días'})`;
    })
    .join(' · ');
  const remainingClients = clientCount - rows.length;
  const body =
    details.length > 0
      ? `${details}${remainingClients > 0 ? ` · y ${remainingClients} cliente(s) más` : ''}`
      : 'Revisa la gestión de cobros y contacta a los clientes con promesas pendientes.';
  const title = `${count} ${count === 1 ? 'cuota vencida' : 'cuotas vencidas'} · ${formatMoney(totalCents, owner.currency)}`;

  await db.run(
    `INSERT INTO notifications (id, org_id, user_id, type, title, body, channel, status, data_json, created_at, sent_at, read_at)
     VALUES (?, ?, ?, 'overdue_digest', ?, ?, 'in_app', 'sent', ?, ?, ?, NULL)`,
    [
      newId('ntf'),
      orgId,
      owner.userId,
      title,
      body,
      JSON.stringify({
        count,
        clientCount,
        amountCents: totalCents,
        asOfDate,
        topClients: rows.map((item) => ({
          id: item.clientId,
          name: item.fullName,
          amountCents: item.amountCents,
          oldestDue: item.oldestDue,
          days: diffDays(item.oldestDue, asOfDate),
        })),
      }),
      now,
      now,
    ],
  );
}

export async function runScheduled(env: Env, controller: ScheduledController): Promise<void> {
  const db = dbFrom(env.DB);
  const now = Date.now();

  await refreshExpiredSubscriptions(db, now);

  const orgs = await db.all<{ id: string; timezone: string }>(
    `SELECT id, timezone FROM organizations WHERE status = 'active' LIMIT 500`,
  );

  for (const org of orgs) {
    const asOfDate = todayInTimezone(org.timezone);
    await refreshOverdueInstallments(db, org.id, asOfDate, now);
  }

  if (controller.cron === '0 13 * * *') {
    for (const org of orgs) {
      const asOfDate = todayInTimezone(org.timezone);
      await env.JOBS.send({ type: 'maintenance.refresh-overdue', orgId: org.id, asOfDate } satisfies JobMessage);
      await env.JOBS.send({ type: 'notifications.installment-reminders', orgId: org.id, asOfDate } satisfies JobMessage);
      await env.JOBS.send({ type: 'notifications.overdue-digest', orgId: org.id, asOfDate } satisfies JobMessage);
    }
    await env.JOBS.send({ type: 'cleanup.tokens' } satisfies JobMessage);
    await env.JOBS.send({ type: 'billing.expire-subscriptions' } satisfies JobMessage);
  }

  // Cada 15 minutos: emite la renovación y ejecuta el cobro cuando corresponde.
  await enqueueJob(env, { type: 'billing.charge-due' });
}

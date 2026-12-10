import type { Db } from '../db';
import { AppError } from '../lib/errors';
import { applyAddonLimits } from '../../shared/billing/pricing';
import { todayInTimezone } from '../../shared/finance/dates';
import { getOrgUsage, getSubscription, getPlanLimits } from '../repositories/subscriptions';

export const LIMIT_LABELS: Record<string, string> = {
  users: 'Usuarios',
  clients: 'Clientes',
  active_loans: 'Préstamos activos',
  storage_mb: 'Almacenamiento (MB)',
  collectors: 'Cobradores',
  branches: 'Sucursales',
  exports_per_month: 'Exportaciones por mes',
  history_days: 'Días de historial',
};

export type LimitMetric = 'users' | 'clients' | 'active_loans' | 'storage_mb' | 'collectors' | 'branches';

export interface LimitState {
  planKey: string;
  limits: Record<string, number>;
  usage: Record<string, number>;
}

/**
 * Motor centralizado de límites: los valores viven en la base de datos
 * (planes y plan_limits), nunca dispersos en el código.
 */
export async function getLimitState(db: Db, orgId: string, timezone = 'America/Managua'): Promise<LimitState> {
  const subscription = await getSubscription(db, orgId);
  if (!subscription) {
    return { planKey: 'none', limits: {}, usage: {} };
  }

  const planLimits = await getPlanLimits(db, subscription.plan.id);
  const addonRows = await db.all<{ metric: string; unit_amount: number; quantity: number }>(
    `SELECT a.metric, a.unit_amount, sa.quantity
       FROM subscription_addons sa
       JOIN addons a ON a.id = sa.addon_id
      WHERE sa.subscription_id = ? AND sa.status = 'active' AND (sa.ends_at IS NULL OR sa.ends_at > ?)`,
    [subscription.id, Date.now()],
  );
  const limits = applyAddonLimits(
    planLimits,
    addonRows.map((row) => ({ metric: row.metric, unitAmount: Number(row.unit_amount), quantity: Number(row.quantity) })),
  );

  // Límites personalizados del plan armado por el cliente (objetivos exactos).
  for (const [metric, value] of Object.entries(parseCustomLimits(subscription.custom_limits_json))) {
    limits[metric] = value;
  }
  const orgUsage = await getOrgUsage(db, orgId);
  const exportsUsed = await readUsageCounter(db, orgId, 'exports_per_month', currentPeriod(timezone));

  return {
    planKey: subscription.plan.key,
    limits,
    usage: {
      users: orgUsage.members,
      clients: orgUsage.clients,
      active_loans: orgUsage.activeLoans,
      collectors: orgUsage.collectors,
      storage_mb: Math.ceil(orgUsage.storageBytes / (1024 * 1024)),
      branches: 0,
      exports_per_month: exportsUsed,
    },
  };
}

function currentPeriod(timezone: string): string {
  return todayInTimezone(timezone).slice(0, 7);
}

export function parseCustomLimits(value: string | null | undefined): Record<string, number> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    const limits: Record<string, number> = {};
    for (const [metric, item] of Object.entries(parsed)) {
      const numeric = Number(item);
      if (Number.isFinite(numeric)) limits[metric] = Math.floor(numeric);
    }
    return limits;
  } catch {
    return {};
  }
}

async function readUsageCounter(db: Db, orgId: string, metric: string, period: string): Promise<number> {
  const row = await db.first<{ amount: number }>(
    `SELECT amount FROM usage_counters WHERE org_id = ? AND metric = ? AND period = ?`,
    [orgId, metric, period],
  );
  return Number(row?.amount ?? 0);
}

/**
 * Consume una exportación del cupo mensual. El `UPDATE ... WHERE amount < límite`
 * hace que dos solicitudes simultáneas no puedan superar el mismo cupo.
 */
export async function consumeExportQuota(db: Db, orgId: string, timezone = 'America/Managua'): Promise<void> {
  const state = await getLimitState(db, orgId, timezone);
  const limit = state.limits.exports_per_month;
  if (limit === undefined || limit < 0) return;

  const row = await db.first<{ amount: number }>(
    `INSERT INTO usage_counters (org_id, metric, period, amount, updated_at)
     VALUES (?, 'exports_per_month', ?, 1, ?)
     ON CONFLICT (org_id, metric, period) DO UPDATE
       SET amount = amount + 1, updated_at = excluded.updated_at
       WHERE amount < ?
     RETURNING amount`,
    [orgId, currentPeriod(timezone), Date.now(), limit],
  );

  if (!row) {
    const current = await readUsageCounter(db, orgId, 'exports_per_month', currentPeriod(timezone));
    throw AppError.limitExceeded(
      `Alcanzaste el límite de ${LIMIT_LABELS.exports_per_month?.toLowerCase()} de tu plan (${limit}). Actualiza tu plan para continuar.`,
      { metric: 'exports_per_month', limit, current, planKey: state.planKey },
    );
  }
}

/** Días de historial visibles según el plan; `null` significa sin límite. */
export async function getHistoryDays(db: Db, orgId: string): Promise<number | null> {
  const state = await getLimitState(db, orgId);
  const limit = state.limits.history_days;
  return limit === undefined || limit < 0 ? null : limit;
}

export async function getActiveModuleKeys(db: Db, orgId: string): Promise<Set<string>> {
  const rows = await db.all<{ key: string }>(
    `SELECT DISTINCT m.key
       FROM subscriptions s
       JOIN plan_modules pm ON pm.plan_id = s.plan_id AND pm.included = 1
       JOIN modules m ON m.id = pm.module_id
      WHERE s.org_id = ?
      UNION
     SELECT DISTINCT m.key
       FROM subscriptions s
       JOIN subscription_modules sm ON sm.subscription_id = s.id
       JOIN modules m ON m.id = sm.module_id
      WHERE s.org_id = ? AND sm.status = 'active' AND (sm.ends_at IS NULL OR sm.ends_at > ?)`,
    [orgId, orgId, Date.now()],
  );
  return new Set(rows.map((row) => row.key));
}

export async function assertCanAdd(db: Db, orgId: string, metric: LimitMetric, amount = 1): Promise<void> {
  const state = await getLimitState(db, orgId);
  const limit = state.limits[metric];

  // -1 o ausente significa ilimitado.
  if (limit === undefined || limit < 0) return;

  const current = state.usage[metric] ?? 0;
  if (current + amount > limit) {
    const label = LIMIT_LABELS[metric] ?? metric;
    throw AppError.limitExceeded(
      `Alcanzaste el límite de ${label.toLowerCase()} de tu plan (${limit}). Actualiza tu plan para continuar.`,
      { metric, limit, current, planKey: state.planKey },
    );
  }
}

export async function assertWithinLimit(db: Db, orgId: string, metric: LimitMetric, nextValue: number): Promise<void> {
  const state = await getLimitState(db, orgId);
  const limit = state.limits[metric];
  if (limit === undefined || limit < 0) return;
  if (nextValue > limit) {
    const label = LIMIT_LABELS[metric] ?? metric;
    throw AppError.limitExceeded(`Superaste el límite de ${label.toLowerCase()} de tu plan (${limit}).`, {
      metric,
      limit,
      current: nextValue,
      planKey: state.planKey,
    });
  }
}

/** Una suscripción expirada conserva datos pero entra en modo lectura. */
export function assertSubscriptionWritable(status: string): void {
  if (status === 'expired' || status === 'canceled') {
    throw new AppError(
      'subscription_inactive',
      402,
      'Tu suscripción está inactiva. Reactiva tu plan para seguir operando; tus datos permanecen seguros.',
    );
  }
}

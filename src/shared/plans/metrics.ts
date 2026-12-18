/**
 * Vocabulario único de las métricas de plan (límites y complementos).
 * Cliente (planes, reportes, admin, configuración) y worker (mensajes de límite)
 * leen de aquí para no repetir etiquetas, unidades ni órdenes.
 */
export interface PlanMetricMeta {
  /** Clave técnica de la API (`limits`, `addons.metric`). */
  metric: string;
  /** Etiqueta visible en tablas, selects y comparativas. */
  label: string;
  /** Sustantivo en minúscula para frases («300 usuarios», «5 GB»). */
  noun: string;
}

export const PLAN_METRICS: readonly PlanMetricMeta[] = [
  { metric: 'users', label: 'Usuarios', noun: 'usuarios' },
  { metric: 'clients', label: 'Clientes', noun: 'clientes' },
  { metric: 'active_loans', label: 'Préstamos activos', noun: 'préstamos' },
  { metric: 'collectors', label: 'Cobradores', noun: 'cobradores' },
  { metric: 'storage_mb', label: 'Almacenamiento (MB)', noun: 'GB' },
  { metric: 'exports_per_month', label: 'Exportaciones por mes', noun: 'exportaciones' },
  { metric: 'history_days', label: 'Días de historial', noun: 'días' },
  // `branches` (Sucursales) no se anuncia hasta que exista el módulo.
];

/** Orden canónico de las métricas en tablas y reportes. */
export const PLAN_METRIC_KEYS: readonly string[] = PLAN_METRICS.map((item) => item.metric);

export const PLAN_METRIC_LABELS: Record<string, string> = Object.fromEntries(
  PLAN_METRICS.map((item) => [item.metric, item.label]),
);

export const PLAN_METRIC_NOUNS: Record<string, string> = Object.fromEntries(
  PLAN_METRICS.map((item) => [item.metric, item.noun]),
);

export function planMetricLabel(metric: string): string {
  return PLAN_METRIC_LABELS[metric] ?? metric;
}

export function planMetricNoun(metric: string): string {
  return PLAN_METRIC_NOUNS[metric] ?? metric;
}

/** Filas de la comparativa de planes (`{ metric, label }`). */
export const PLAN_LIMIT_ROWS: ReadonlyArray<{ metric: string; label: string }> = PLAN_METRICS.map(
  ({ metric, label }) => ({ metric, label }),
);

/**
 * Límite con unidad cuando aplica: almacenamiento en GB/MB, historial en días
 * y exportaciones por mes. `undefined` → `—`; los negativos son ilimitados.
 */
export function formatPlanLimit(metric: string, value: number | undefined): string {
  if (value === undefined) return '—';
  if (value < 0) return 'Ilimitado';
  if (metric === 'storage_mb') {
    return value >= 1024 ? `${Math.round(value / 1024)} GB` : `${value} MB`;
  }
  if (metric === 'history_days') {
    return `${value.toLocaleString('es-NI')} días`;
  }
  if (metric === 'exports_per_month') {
    return `${value} / mes`;
  }
  return value.toLocaleString('es-NI');
}

/**
 * Valor de un límite listo para mostrar: los negativos son ilimitados (`∞`) y
 * `undefined` usa `missing` porque cada vista decide (`∞` en planes, `—` en reportes).
 */
export function formatPlanLimitValue(value: number | undefined, missing = '∞'): string {
  if (value === undefined) return missing;
  if (value < 0) return '∞';
  return value.toLocaleString('es-NI');
}

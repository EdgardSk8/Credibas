export interface CatalogPlan {
  key: string;
  name: string;
  description: string | null;
  priceMonthlyCents: number;
  priceYearlyCents: number;
  currency: string;
  limits: Record<string, number>;
}

export interface CatalogModule {
  key: string;
  name: string;
  description: string | null;
  priceMonthlyCents: number;
  priceYearlyCents: number;
  isCore: boolean;
  isActive: boolean;
  dependencyKeys: string[];
  includedIn: string[];
  features: string[];
}

export interface CatalogAddon {
  key: string;
  name: string;
  description: string | null;
  metric: string;
  unitAmount: number;
  unitLabel: string;
  priceMonthlyCents: number;
  priceYearlyCents: number;
  isActive: boolean;
  maxByPlan: Record<string, number>;
}

export interface SubscriptionCatalog {
  plans: CatalogPlan[];
  modules: CatalogModule[];
  addons: CatalogAddon[];
}

export interface QuoteLine {
  kind: 'plan' | 'module' | 'addon' | 'limit';
  key: string;
  quantity: number;
  unitCents: number;
  totalCents: number;
}

export interface SubscriptionQuote {
  currency: string;
  billingCycle: 'monthly' | 'yearly';
  planKey: string;
  lines: QuoteLine[];
  includedModuleKeys: string[];
  addonLimits: Array<{ metric: string; unitAmount: number; quantity: number; totalAmount: number }>;
  totalCents: number;
  monthlyEquivalentCents: number;
  discountCents: number;
  effectiveLimits: Record<string, number>;
}

export type PlanCurrency = 'NIO' | 'USD';

/** El catálogo guarda la moneda como texto; los importes solo usan NIO/USD. */
export function asPlanCurrency(value: string | null | undefined): PlanCurrency {
  return value === 'NIO' ? 'NIO' : 'USD';
}

export const PLAN_LIMIT_ROWS: Array<{ metric: string; label: string }> = [  { metric: 'users', label: 'Usuarios' },
  { metric: 'clients', label: 'Clientes' },
  { metric: 'active_loans', label: 'Préstamos activos' },
  { metric: 'collectors', label: 'Cobradores' },
  { metric: 'storage_mb', label: 'Almacenamiento' },
  { metric: 'exports_per_month', label: 'Exportaciones / mes' },
  { metric: 'history_days', label: 'Historial' },
  { metric: 'branches', label: 'Sucursales' },
];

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

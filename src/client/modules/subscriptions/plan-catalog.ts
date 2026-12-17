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

/* Filas y formato de límites viven en @shared/plans/metrics (compartidos con el worker). */
export { PLAN_LIMIT_ROWS, formatPlanLimit } from '@shared/plans/metrics';

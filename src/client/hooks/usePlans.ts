import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { PlanSummary } from '@shared/types';

const FALLBACK_PLANS: PlanSummary[] = [
  {
    id: 'plan_trial',
    key: 'trial',
    name: 'Gratis',
    description: 'Para probar Credibas con tu cartera inicial.',
    priceMonthlyCents: 0,
    priceYearlyCents: 0,
    currency: 'USD',
    trialDays: 14,
    graceDays: 7,
    isActive: true,
    isPublic: true,
    sortOrder: 0,
    features: ['30 clientes', '15 préstamos activos', '1 usuario', '50 MB de almacenamiento', '2 exportaciones al mes', '30 días de historial'],
    limits: { users: 1, collectors: 0, clients: 30, active_loans: 15, branches: 1, storage_mb: 50, exports_per_month: 2, history_days: 30 },
  },
  {
    id: 'plan_solo',
    key: 'solo',
    name: 'Solo',
    description: 'Para prestamistas individuales que quieren ordenar su cartera.',
    priceMonthlyCents: 1000,
    priceYearlyCents: 10000,
    currency: 'USD',
    trialDays: 14,
    graceDays: 7,
    isActive: true,
    isPublic: true,
    sortOrder: 5,
    features: ['100 clientes', '50 préstamos activos', '1 usuario', '100 MB de almacenamiento', '5 exportaciones al mes', '90 días de historial'],
    limits: { users: 1, collectors: 0, clients: 100, active_loans: 50, branches: 1, storage_mb: 100, exports_per_month: 5, history_days: 90 },
  },
  {
    id: 'plan_starter',
    key: 'starter',
    name: 'Starter',
    description: 'Para negocios que empiezan a delegar cobros.',
    priceMonthlyCents: 1490,
    priceYearlyCents: 14900,
    currency: 'USD',
    trialDays: 14,
    graceDays: 7,
    isActive: true,
    isPublic: true,
    sortOrder: 10,
    features: ['200 clientes', '100 préstamos activos', '2 usuarios: 1 admin + 1 cobrador', 'Cobranza básica', '250 MB de almacenamiento', '10 exportaciones al mes', '180 días de historial'],
    limits: { users: 2, collectors: 1, clients: 200, active_loans: 100, branches: 1, storage_mb: 250, exports_per_month: 10, history_days: 180 },
  },
  {
    id: 'plan_professional',
    key: 'professional',
    name: 'Professional',
    description: 'Para negocios con equipo de cobranza y caja.',
    priceMonthlyCents: 3990,
    priceYearlyCents: 39900,
    currency: 'USD',
    trialDays: 14,
    graceDays: 7,
    isActive: true,
    isPublic: true,
    sortOrder: 20,
    features: ['1,000 clientes', '500 préstamos activos', '8 usuarios: 3 admins + 5 cobradores', 'Cobranza avanzada y control de caja incluidos', '2 GB de almacenamiento', '50 exportaciones al mes', '730 días de historial'],
    limits: { users: 8, collectors: 5, clients: 1000, active_loans: 500, branches: 2, storage_mb: 2048, exports_per_month: 50, history_days: 730 },
  },
  {
    id: 'plan_business',
    key: 'business',
    name: 'Business',
    description: 'Para financieras con cartera alta y equipos completos.',
    priceMonthlyCents: 7990,
    priceYearlyCents: 79900,
    currency: 'USD',
    trialDays: 14,
    graceDays: 7,
    isActive: true,
    isPublic: true,
    sortOrder: 30,
    features: ['Clientes y préstamos ilimitados', 'Usuarios y cobradores ilimitados', 'Todos los módulos incluidos', '10 GB de almacenamiento', 'Exportaciones e historial ilimitados'],
    limits: { users: -1, collectors: -1, clients: -1, active_loans: -1, branches: -1, storage_mb: 10240, exports_per_month: -1, history_days: -1 },
  },
];

export function usePublicPlans() {
  const query = useQuery({
    queryKey: ['public-plans'],
    queryFn: () => api.get<{ items: PlanSummary[] }>('/api/public/plans'),
    staleTime: 5 * 60_000,
  });

  const plans = query.data?.items?.length ? query.data.items : FALLBACK_PLANS;
  return { plans, isLoading: query.isLoading };
}

export { FALLBACK_PLANS };

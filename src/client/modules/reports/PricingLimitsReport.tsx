import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LoadingBlock } from '../../components/ui/EmptyState';
import { Pagination } from '../../components/ui/Pagination';
import { slicePage, TABLE_PAGE_SIZE } from '../../hooks/usePagination';
import { api, errorMessage } from '../../lib/api';
import { dateShort, money } from '../../lib/format';
import type { SubscriptionSummary, UsageSummary } from '@shared/types';
import type { Currency } from '@shared/finance/types';

interface SubscriptionConfig {
  planKey: string;
  billingCycle: 'monthly' | 'yearly';
  moduleKeys: string[];
  addons: Array<{ key: string; quantity: number }>;
  modules: Array<{ key: string; priceSnapshotCents: number }>;
  addonRows: Array<{ key: string; quantity: number; priceSnapshotCents: number }>;
}

interface CatalogModule {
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

interface CatalogAddon {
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

interface CatalogResponse {
  plans: Array<{ key: string }>;
  modules: CatalogModule[];
  addons: CatalogAddon[];
}

const LIMIT_LABELS: Record<string, string> = {
  users: 'Usuarios',
  clients: 'Clientes',
  active_loans: 'Préstamos activos',
  storage_mb: 'Almacenamiento (MB)',
  collectors: 'Cobradores',
  branches: 'Sucursales',
  exports_per_month: 'Exportaciones por mes',
  history_days: 'Días de historial',
};

const LIMIT_ORDER = [
  'users',
  'clients',
  'active_loans',
  'collectors',
  'branches',
  'storage_mb',
  'exports_per_month',
  'history_days',
];

const STATUS_LABELS: Record<SubscriptionSummary['status'], string> = {
  trialing: 'En prueba',
  active: 'Activo',
  past_due: 'Pago pendiente',
  canceled: 'Cancelado',
  expired: 'Vencido',
};

const STATUS_CLASSES: Record<SubscriptionSummary['status'], string> = {
  trialing: 'badge-accent',
  active: 'badge-success',
  past_due: 'badge-warning',
  canceled: 'badge-neutral',
  expired: 'badge-danger',
};

const number = (value: number) => new Intl.NumberFormat('es-NI').format(value);

const formatLimit = (value: number | undefined) => {
  if (value === undefined) return '—';
  return value < 0 ? '∞' : number(value);
};

export function PricingLimitsReport() {
  const [modulesPage, setModulesPage] = useState(1);
  const [modulesPageSize, setModulesPageSize] = useState<number>(TABLE_PAGE_SIZE);
  const [addonsPage, setAddonsPage] = useState(1);
  const [addonsPageSize, setAddonsPageSize] = useState<number>(TABLE_PAGE_SIZE);
  const [limitsPage, setLimitsPage] = useState(1);
  const [limitsPageSize, setLimitsPageSize] = useState<number>(TABLE_PAGE_SIZE);

  const currentQuery = useQuery({
    queryKey: ['subscription'],
    queryFn: () => api.get<{ subscription: SubscriptionSummary }>('/api/subscriptions/current'),
  });

  const configQuery = useQuery({
    queryKey: ['subscription-config'],
    queryFn: () => api.get<{ config: SubscriptionConfig }>('/api/subscriptions/config'),
  });

  const catalogQuery = useQuery({
    queryKey: ['subscription-catalog-report'],
    queryFn: () => api.get<CatalogResponse>('/api/subscriptions/catalog'),
  });

  if (currentQuery.isLoading || configQuery.isLoading || catalogQuery.isLoading) {
    return (
      <section className="card" style={{ marginTop: 'var(--space-3)' }}>
        <LoadingBlock label="Cargando precios y límites…" />
      </section>
    );
  }

  const error = currentQuery.error ?? configQuery.error ?? catalogQuery.error;
  const subscription = currentQuery.data?.subscription;
  const config = configQuery.data?.config;
  const catalog = catalogQuery.data;

  if (error || !subscription || !config || !catalog) {
    return (
      <section className="card" style={{ marginTop: 'var(--space-3)' }}>
        <div className="alert alert-danger">
          <span>{error ? errorMessage(error) : 'No se pudo cargar el reporte de precios y límites.'}</span>
        </div>
      </section>
    );
  }

  const plan = subscription.plan;
  const currency = plan.currency as Currency;
  const cycle = subscription.billingCycle;
  const cycleLabel = cycle === 'yearly' ? 'anual' : 'mensual';
  const planPrice = cycle === 'yearly' ? plan.priceYearlyCents : plan.priceMonthlyCents;
  const activeModuleKeys = new Set(config.moduleKeys);
  const activeAddonRows = new Map(config.addonRows.map((addon) => [addon.key, addon]));

  const modules = catalog.modules
    .filter((module) => module.isActive)
    .map((module) => ({
      ...module,
      included: module.includedIn.includes(plan.key),
      contracted: activeModuleKeys.has(module.key),
    }))
    .sort((a, b) => {
      const rank = (module: typeof a) => (module.included ? 0 : module.contracted ? 1 : 2);
      return rank(a) - rank(b) || a.name.localeCompare(b.name, 'es');
    });

  const addons = catalog.addons
    .filter(
      (addon) =>
        addon.isActive && (activeAddonRows.has(addon.key) || (addon.maxByPlan[plan.key] ?? 0) > 0),
    )
    .map((addon) => {
      const active = activeAddonRows.get(addon.key);
      const quantity = active?.quantity ?? 0;
      const unitPrice = active
        ? active.priceSnapshotCents
        : cycle === 'yearly'
          ? addon.priceYearlyCents
          : addon.priceMonthlyCents;

      return {
        ...addon,
        active,
        quantity,
        unitPrice,
        total: unitPrice * quantity,
        maxQuantity: addon.maxByPlan[plan.key] ?? 0,
      };
    })
    .sort((a, b) => Number(Boolean(b.active)) - Number(Boolean(a.active)) || a.name.localeCompare(b.name, 'es'));

  const moduleTotal = config.modules.reduce((sum, module) => sum + module.priceSnapshotCents, 0);
  const addonTotal = config.addonRows.reduce(
    (sum, addon) => sum + addon.priceSnapshotCents * addon.quantity,
    0,
  );
  const total = planPrice + moduleTotal + addonTotal;

  const usageByMetric = new Map(subscription.usage.map((usage) => [usage.metric, usage]));
  const addonAmountByMetric = new Map<string, number>();
  for (const addon of addons) {
    if (!addon.active) continue;
    const amount = addon.unitAmount * addon.quantity;
    addonAmountByMetric.set(addon.metric, (addonAmountByMetric.get(addon.metric) ?? 0) + amount);
  }

  const metrics = Array.from(
    new Set([...Object.keys(plan.limits), ...subscription.usage.map((usage) => usage.metric)]),
  ).sort((a, b) => {
    const indexA = LIMIT_ORDER.indexOf(a);
    const indexB = LIMIT_ORDER.indexOf(b);
    return (indexA < 0 ? LIMIT_ORDER.length : indexA) - (indexB < 0 ? LIMIT_ORDER.length : indexB);
  });

  const modulesView = slicePage(modules, modulesPage, modulesPageSize);
  const addonsView = slicePage(addons, addonsPage, addonsPageSize);
  const metricsView = slicePage(metrics, limitsPage, limitsPageSize);

  const limitRow = (metric: string) => {
    const usage: UsageSummary | undefined = usageByMetric.get(metric);
    const planLimit = plan.limits[metric];
    const addonAmount = addonAmountByMetric.get(metric) ?? 0;
    const effective =
      subscription.limits[metric] ??
      (planLimit !== undefined && planLimit >= 0 ? planLimit + addonAmount : planLimit);
    const percent =
      usage?.percent ?? (effective !== undefined && effective > 0 ? Math.round((usage?.used ?? 0) / effective * 100) : 0);

    return {
      metric,
      label: usage?.label ?? LIMIT_LABELS[metric] ?? metric,
      planLimit,
      addonAmount: planLimit !== undefined && planLimit < 0 ? null : addonAmount,
      effective,
      used: usage?.used ?? 0,
      percent: Math.min(100, Math.max(0, percent)),
    };
  };

  return (
    <section className="card" style={{ marginTop: 'var(--space-3)' }} aria-labelledby="pricing-limits-title">
      <div className="card-header">
        <div>
          <div className="card-title" id="pricing-limits-title">Precios y límites</div>
          <div className="card-subtitle">Tu plan, módulos, complementos y límites efectivos.</div>
        </div>
        <span className={`badge ${STATUS_CLASSES[subscription.status]}`}>
          {STATUS_LABELS[subscription.status]}
        </span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: 'var(--space-4)',
          marginBlock: 'var(--space-5)',
        }}
      >
        <div>
          <div className="field-label">Plan</div>
          <div style={{ fontWeight: 700 }}>{plan.name}</div>
          <span className="field-hint">Ciclo {cycleLabel}</span>
        </div>
        <div>
          <div className="field-label">Precio del plan</div>
          <div className="numeric" style={{ fontWeight: 700 }}>{money(planPrice, currency)}</div>
          <span className="field-hint">Ciclo {cycleLabel}</span>
        </div>
        <div>
          <div className="field-label">Módulos opcionales</div>
          <div className="numeric" style={{ fontWeight: 700 }}>{money(moduleTotal, currency)}</div>
          <span className="field-hint">
            {moduleTotal > 0 ? 'Precio congelado de módulos contratados.' : 'Todos los módulos están incluidos.'}
          </span>
        </div>
        <div>
          <div className="field-label">Complementos</div>
          <div className="numeric" style={{ fontWeight: 700 }}>{money(addonTotal, currency)}</div>
          <span className="field-hint">
            {addonTotal > 0 ? 'Capacidad adicional activa.' : 'Sin complementos activos.'}
          </span>
        </div>
        <div>
          <div className="field-label">Total del período</div>
          <div className="numeric" style={{ fontWeight: 700 }}>{money(total, currency)}</div>
          <span className="field-hint">Plan + módulos + complementos.</span>
        </div>
        <div>
          <div className="field-label">Fin del período</div>
          <div style={{ fontWeight: 700 }}>{dateShort(subscription.currentPeriodEnd)}</div>
          <span className="field-hint">Ciclo {cycleLabel}</span>
        </div>
      </div>

      <h3 style={{ fontSize: 'var(--text-md)', marginBottom: 'var(--space-2)' }}>Módulos</h3>
      <div className="table-wrap" style={{ border: 0 }}>
        <table className="table">
          <thead>
            <tr>
              <th>Módulo</th>
              <th>Estado</th>
              <th className="text-right">Mensual</th>
              <th className="text-right">Anual</th>
            </tr>
          </thead>
          <tbody>
            {modulesView.items.map((module) => (
              <tr key={module.key}>
                <td className="cell-strong">
                  {module.name}
                  {module.isCore && (
                    <span className="badge badge-neutral" style={{ marginLeft: 6 }}>
                      Núcleo
                    </span>
                  )}
                </td>
                <td>
                  <span
                    className={`badge ${
                      module.included ? 'badge-success' : module.contracted ? 'badge-accent' : 'badge-neutral'
                    }`}
                  >
                    {module.included ? 'Incluido' : module.contracted ? 'Contratado' : 'Disponible'}
                  </span>
                </td>
                <td className="text-right numeric">{money(module.priceMonthlyCents, currency)}</td>
                <td className="text-right numeric">{money(module.priceYearlyCents, currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pagination
          page={modulesView.page}
          totalPages={modulesView.totalPages}
          total={modulesView.total}
          pageSize={modulesView.pageSize}
          onPageChange={setModulesPage}
          onPageSizeChange={(size) => {
            setModulesPageSize(size);
            setModulesPage(1);
          }}
          itemLabel="módulos"
        />
      </div>
      <p className="field-hint" style={{ marginTop: 'var(--space-3)' }}>
        Los precios de la tabla son de catálogo. Los módulos incluidos no se cobran aparte; los contratados usan
        el precio congelado de tu suscripción. Los módulos no tienen un límite propio: los límites se definen por
        plan y por complementos.
      </p>

      <h3 style={{ fontSize: 'var(--text-md)', marginBlock: 'var(--space-5) var(--space-2)' }}>
        Complementos de capacidad
      </h3>
      {addons.length === 0 ? (
        <p className="field-hint">No hay complementos disponibles para este plan.</p>
      ) : (
        <div className="table-wrap" style={{ border: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Complemento</th>
                <th>Límite que agrega</th>
                <th>Estado</th>
                <th className="text-right">Cant.</th>
                <th className="text-right">Precio unitario</th>
                <th className="text-right">Total</th>
                <th className="text-right">Máx.</th>
              </tr>
            </thead>
            <tbody>
              {addonsView.items.map((addon) => (
                <tr key={addon.key}>
                  <td className="cell-strong">{addon.name}</td>
                  <td>
                    {LIMIT_LABELS[addon.metric] ?? addon.metric} · +{number(addon.unitAmount)} {addon.unitLabel}
                  </td>
                  <td>
                    <span className={`badge ${addon.active ? 'badge-success' : 'badge-neutral'}`}>
                      {addon.active ? 'Activo' : 'Disponible'}
                    </span>
                  </td>
                  <td className="text-right numeric">{addon.active ? addon.quantity : '—'}</td>
                  <td className="text-right numeric">{money(addon.unitPrice, currency)}</td>
                  <td className="text-right numeric">{addon.active ? money(addon.total, currency) : '—'}</td>
                  <td className="text-right numeric">{addon.maxQuantity > 0 ? addon.maxQuantity : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination
            page={addonsView.page}
            totalPages={addonsView.totalPages}
            total={addonsView.total}
            pageSize={addonsView.pageSize}
            onPageChange={setAddonsPage}
            onPageSizeChange={(size) => {
              setAddonsPageSize(size);
              setAddonsPage(1);
            }}
            itemLabel="complementos"
          />
        </div>
      )}
      <p className="field-hint" style={{ marginTop: 'var(--space-3)' }}>
        Precios por ciclo {cycleLabel}. Los complementos activos ya están incluidos en el total del período.
      </p>

      <h3 style={{ fontSize: 'var(--text-md)', marginBlock: 'var(--space-5) var(--space-2)' }}>
        Límites efectivos
      </h3>
      <div className="table-wrap" style={{ border: 0 }}>
        <table className="table">
          <thead>
            <tr>
              <th>Límite</th>
              <th className="text-right">Plan</th>
              <th className="text-right">Complementos</th>
              <th className="text-right">Efectivo</th>
              <th>Uso</th>
            </tr>
          </thead>
          <tbody>
            {metricsView.items.map((metric) => {
              const row = limitRow(metric);
              return (
                <tr key={metric}>
                  <td className="cell-strong">{row.label}</td>
                  <td className="text-right numeric">{formatLimit(row.planLimit)}</td>
                  <td className="text-right numeric">
                    {row.addonAmount === null ? '—' : row.addonAmount > 0 ? `+${number(row.addonAmount)}` : '—'}
                  </td>
                  <td className="text-right numeric">{formatLimit(row.effective)}</td>
                  <td style={{ minWidth: 140 }}>
                    <div className="row-between" style={{ gap: '0.5rem' }}>
                      <span className="numeric">
                        {number(row.used)} / {formatLimit(row.effective)}
                      </span>
                      <span className="field-hint">{row.percent}%</span>
                    </div>
                    {row.effective !== undefined && row.effective > 0 && (
                      <div className={`progress ${row.percent >= 85 ? 'progress-warning' : ''}`}>
                        <span style={{ width: `${row.percent}%` }} />
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <Pagination
          page={metricsView.page}
          totalPages={metricsView.totalPages}
          total={metricsView.total}
          pageSize={metricsView.pageSize}
          onPageChange={setLimitsPage}
          onPageSizeChange={(size) => {
            setLimitsPageSize(size);
            setLimitsPage(1);
          }}
          itemLabel="límites"
        />
      </div>
      <p className="field-hint" style={{ marginTop: 'var(--space-3)' }}>
        Efectivo = límite del plan + complementos activos. ∞ significa ilimitado.
      </p>
    </section>
  );
}

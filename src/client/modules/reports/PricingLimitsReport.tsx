import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { FieldHint } from '../../components/ui/Field';
import { LoadingBlock } from '../../components/ui/EmptyState';
import { Pagination } from '../../components/ui/Pagination';
import { slicePage, TABLE_PAGE_SIZE } from '../../hooks/usePagination';
import { api, errorMessage } from '../../lib/api';
import { dateShort, formatNumber, money } from '../../lib/format';
import { formatPlanLimitValue, PLAN_METRIC_KEYS, PLAN_METRIC_LABELS } from '@shared/plans/metrics';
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

const STATUS_LABELS: Record<SubscriptionSummary['status'], string> = {
  trialing: 'En prueba',
  active: 'Activo',
  past_due: 'Pago pendiente',
  canceled: 'Cancelado',
  expired: 'Vencido',
};

const STATUS_TONES: Record<SubscriptionSummary['status'], BadgeTone> = {
  trialing: 'accent',
  active: 'success',
  past_due: 'warning',
  canceled: 'neutral',
  expired: 'danger',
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
      <section className="card">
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
      <section className="card">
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
  )
    .filter((metric) => PLAN_METRIC_KEYS.includes(metric))
    .sort((a, b) => {
    const indexA = PLAN_METRIC_KEYS.indexOf(a);
    const indexB = PLAN_METRIC_KEYS.indexOf(b);
    return (indexA < 0 ? PLAN_METRIC_KEYS.length : indexA) - (indexB < 0 ? PLAN_METRIC_KEYS.length : indexB);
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
    const used = usage?.used ?? 0;

    return {
      metric,
      label: usage?.label ?? PLAN_METRIC_LABELS[metric] ?? metric,
      planLimit,
      addonAmount: planLimit !== undefined && planLimit < 0 ? null : addonAmount,
      effective,
      used,
      exceeded: effective !== undefined && effective >= 0 && used > effective,
      percent: Math.min(100, Math.max(0, percent)),
    };
  };

  return (
    <div className="stack">
      <section className="card" aria-labelledby="pricing-limits-title">
        <div className="card-header">
          <div className="card-title" id="pricing-limits-title">
            Precios y límites
            <FieldHint
              label="Precios y límites"
              text="Tu plan, módulos, complementos y límites efectivos del período actual."
            />
          </div>
          <Badge tone={STATUS_TONES[subscription.status]}>{STATUS_LABELS[subscription.status]}</Badge>
        </div>

        <div className="summary-strip summary-strip--plain summary-strip--compact">
          <div className="stat">
            <span className="stat-label">Plan</span>
            <strong className="stat-value">{plan.name}</strong>
            <span className="stat-meta">Ciclo {cycleLabel}</span>
          </div>
          <div className="stat">
            <span className="stat-label">Precio del plan</span>
            <strong className="stat-value">{money(planPrice, currency)}</strong>
            <span className="stat-meta">Ciclo {cycleLabel}</span>
          </div>
          <div className="stat">
            <span className="stat-label">Módulos opcionales</span>
            <strong className="stat-value">{money(moduleTotal, currency)}</strong>
            <span className="stat-meta">{moduleTotal > 0 ? 'Precio congelado' : 'Módulos incluidos'}</span>
          </div>
          <div className="stat">
            <span className="stat-label">Complementos</span>
            <strong className="stat-value">{money(addonTotal, currency)}</strong>
            <span className="stat-meta">{addonTotal > 0 ? 'Capacidad adicional' : 'Sin complementos'}</span>
          </div>
          <div className="stat stat-accent">
            <span className="stat-label">Total del período</span>
            <strong className="stat-value">{money(total, currency)}</strong>
            <span className="stat-meta">Plan + módulos + complementos</span>
          </div>
          <div className="stat">
            <span className="stat-label">Fin del período</span>
            <strong className="stat-value">{dateShort(subscription.currentPeriodEnd)}</strong>
            <span className="stat-meta">Ciclo {cycleLabel}</span>
          </div>
        </div>
      </section>

      <section className="card card-table">
        <div className="card-header">
          <div>
            <div className="card-title">Módulos</div>
            <div className="card-subtitle">Módulos del catálogo y su estado para tu plan.</div>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Módulo</th>
                <th>Estado</th>
                <th>Mensual</th>
                <th>Anual</th>
              </tr>
            </thead>
            <tbody>
              {modulesView.items.map((module) => (
                <tr key={module.key}>
                  <td className="cell-strong">
                    <span className="badge-row">
                      <span>{module.name}</span>
                      {module.isCore && <Badge tone="neutral">Núcleo</Badge>}
                    </span>
                  </td>
                  <td>
                    <Badge tone={module.included ? 'success' : module.contracted ? 'accent' : 'neutral'}>
                      {module.included ? 'Incluido' : module.contracted ? 'Contratado' : 'Disponible'}
                    </Badge>
                  </td>
                  <td className="numeric">{money(module.priceMonthlyCents, currency)}</td>
                  <td className="numeric">{money(module.priceYearlyCents, currency)}</td>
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
        <p className="field-hint">
          Los precios de la tabla son de catálogo. Los módulos incluidos no se cobran aparte; los contratados usan
          el precio congelado de tu suscripción. Los módulos no tienen un límite propio: los límites se definen por
          plan y por complementos.
        </p>
      </section>

      <section className="card card-table">
        <div className="card-header">
          <div>
            <div className="card-title">Complementos de capacidad</div>
            <div className="card-subtitle">Capacidad adicional disponible para tu plan.</div>
          </div>
        </div>
        {addons.length === 0 ? (
          <p className="field-hint">No hay complementos disponibles para este plan.</p>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Complemento</th>
                    <th>Límite que agrega</th>
                    <th>Estado</th>
                    <th>Cant.</th>
                    <th>Precio unitario</th>
                    <th>Total</th>
                    <th>Máx.</th>
                  </tr>
                </thead>
                <tbody>
                  {addonsView.items.map((addon) => (
                    <tr key={addon.key}>
                      <td className="cell-strong">{addon.name}</td>
                      <td className="text-xs">
                        {PLAN_METRIC_LABELS[addon.metric] ?? addon.metric} · +{formatNumber(addon.unitAmount)}{' '}
                        {addon.unitLabel}
                      </td>
                      <td>
                        <Badge tone={addon.active ? 'success' : 'neutral'}>
                          {addon.active ? 'Activo' : 'Disponible'}
                        </Badge>
                      </td>
                      <td className="numeric">{addon.active ? addon.quantity : '—'}</td>
                      <td className="numeric">{money(addon.unitPrice, currency)}</td>
                      <td className="numeric">{addon.active ? money(addon.total, currency) : '—'}</td>
                      <td className="numeric">{addon.maxQuantity > 0 ? addon.maxQuantity : '—'}</td>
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
            <p className="field-hint">
              Precios por ciclo {cycleLabel}. Los complementos activos ya están incluidos en el total del período.
            </p>
          </>
        )}
      </section>

      <section className="card card-table">
        <div className="card-header">
          <div>
            <div className="card-title">Límites efectivos</div>
            <div className="card-subtitle">Límite del plan más complementos activos, con tu uso actual.</div>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Límite</th>
                <th>Plan</th>
                <th>Complementos</th>
                <th>Efectivo</th>
                <th>Uso</th>
              </tr>
            </thead>
            <tbody>
              {metricsView.items.map((metric) => {
                const row = limitRow(metric);
                return (
                  <tr key={metric}>
                    <td className="cell-strong">{row.label}</td>
                    <td className="numeric">{formatPlanLimitValue(row.planLimit, '—')}</td>
                    <td className="numeric">
                      {row.addonAmount === null
                        ? '—'
                        : row.addonAmount > 0
                          ? `+${formatNumber(row.addonAmount)}`
                          : '—'}
                    </td>
                    <td className="numeric">{formatPlanLimitValue(row.effective, '—')}</td>
                    <td>
                      <div className="usage-row">
                        <div className="usage-label">
                          <span className="numeric">
                            {formatNumber(row.used)} / {formatPlanLimitValue(row.effective, '—')}
                          </span>
                          <span>{row.percent}%</span>
                        </div>
                        {row.effective !== undefined && row.effective > 0 && (
                          <div
                            className={`progress ${
                              row.exceeded ? 'progress-danger' : row.percent >= 85 ? 'progress-warning' : ''
                            }`}
                          >
                            <span style={{ width: `${row.percent}%` }} />
                          </div>
                        )}
                      </div>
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
        <p className="field-hint">
          Efectivo = límite del plan + complementos activos. ∞ significa ilimitado.
        </p>
      </section>
    </div>
  );
}
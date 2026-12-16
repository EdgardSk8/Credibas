import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '../../components/ui/Button';
import { FieldHint, Select } from '../../components/ui/Field';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useToast } from '../../components/ui/Toasts';
import { api, errorMessage } from '../../lib/api';
import { money } from '../../lib/format';
import { PLAN_LIMIT_ROWS, asPlanCurrency, type SubscriptionCatalog, type SubscriptionQuote } from './plan-catalog';

interface CustomPlanBuilderProps {
  catalog: SubscriptionCatalog;
  currentPlanKey: string;
  cycle: 'monthly' | 'yearly';
  onCycleChange: (cycle: 'monthly' | 'yearly') => void;
  canManage: boolean;
  pending: boolean;
  onSubmitted: () => Promise<unknown> | void;
}

const CONFIGURABLE_METRICS = ['users', 'clients', 'active_loans', 'storage_mb'] as const;
type ConfigurableMetric = (typeof CONFIGURABLE_METRICS)[number];

const METRIC_NOUNS: Record<string, string> = {
  users: 'usuarios',
  clients: 'clientes',
  active_loans: 'préstamos',
  storage_mb: 'GB',
};

function metricLabel(metric: string): string {
  return PLAN_LIMIT_ROWS.find((row) => row.metric === metric)?.label ?? metric;
}

function baseTargets(catalog: SubscriptionCatalog, planKey: string): Record<string, number> {
  const plan = catalog.plans.find((item) => item.key === planKey);
  const targets: Record<string, number> = {};
  for (const metric of CONFIGURABLE_METRICS) {
    const addon = catalog.addons.find(
      (item) => item.isActive && item.metric === metric && (item.maxByPlan[planKey] ?? 0) > 0,
    );
    if (addon) targets[metric] = plan?.limits[metric] ?? 0;
  }
  return targets;
}

/**
 * Constructor de plan: el cliente fija el objetivo de cada límite (p. ej. 300
 * usuarios) y el servidor cotiza solo el excedente sobre el plan, prorrateado
 * por usuario, cliente, préstamo o GB.
 */
export function CustomPlanBuilder({
  catalog,
  currentPlanKey,
  cycle,
  onCycleChange,
  canManage,
  pending,
  onSubmitted,
}: CustomPlanBuilderProps) {
  const toast = useToast();
  const selectablePlans = catalog.plans.filter((item) => item.priceMonthlyCents > 0 || item.priceYearlyCents > 0);
  const defaultPlanKey = selectablePlans.some((item) => item.key === currentPlanKey)
    ? currentPlanKey
    : selectablePlans[0]?.key ?? currentPlanKey;
  const [planKey, setPlanKey] = useState(defaultPlanKey);
  const [moduleKeys, setModuleKeys] = useState<string[]>([]);
  const [targets, setTargets] = useState<Record<string, number>>(() => baseTargets(catalog, defaultPlanKey));
  const [saving, setSaving] = useState(false);

  const plan =
    selectablePlans.find((item) => item.key === planKey) ?? selectablePlans[0] ?? catalog.plans[0];
  const activeModules = catalog.modules.filter((module) => module.isActive);
  const currency = asPlanCurrency(plan?.currency);

  const priceFor = (monthly: number, yearly: number) => (cycle === 'yearly' ? yearly : monthly);
  const isIncluded = (moduleKey: string) =>
    activeModules.some(
      (item) => item.key === moduleKey && (item.isCore || item.includedIn.includes(planKey)),
    );
  const addonFor = (metric: string) =>
    catalog.addons.find(
      (item) => item.isActive && item.metric === metric && (item.maxByPlan[planKey] ?? 0) > 0,
    );
  const baseFor = (metric: string) => plan?.limits[metric] ?? 0;
  const maxTargetFor = (metric: string) => {
    const addon = addonFor(metric);
    return addon ? baseFor(metric) + (addon.maxByPlan[planKey] ?? 0) * addon.unitAmount : baseFor(metric);
  };

  const limitsPayload = useMemo(() => {
    const result: Record<string, number> = {};
    for (const metric of CONFIGURABLE_METRICS) {
      const value = targets[metric] ?? 0;
      if (value > (plan?.limits[metric] ?? 0)) result[metric] = value;
    }
    return result;
  }, [targets, plan]);

  const requestBody = useMemo(
    () => ({ planKey, billingCycle: cycle, moduleKeys, addons: [], limits: limitsPayload }),
    [planKey, cycle, moduleKeys, limitsPayload],
  );
  const debouncedBody = useDebouncedValue(JSON.stringify(requestBody));

  const quoteQuery = useQuery({
    queryKey: ['subscription-quote', debouncedBody],
    queryFn: () => api.post<{ quote: SubscriptionQuote }>('/api/subscriptions/quote', JSON.parse(debouncedBody)),
    retry: false,
  });

  const quote = quoteQuery.data?.quote ?? null;
  const total = quote?.totalCents ?? 0;

  const changePlan = (nextKey: string) => {
    setPlanKey(nextKey);
    setModuleKeys([]);
    setTargets(baseTargets(catalog, nextKey));
  };

  const toggleModule = (module: { key: string; dependencyKeys: string[] }) => {
    if (isIncluded(module.key)) return;

    setModuleKeys((current) => {
      const selected = new Set(current);
      if (selected.has(module.key)) {
        selected.delete(module.key);
        let changed = true;
        while (changed) {
          changed = false;
          for (const candidate of activeModules) {
            if (!selected.has(candidate.key)) continue;
            const missing = candidate.dependencyKeys.some((key) => !selected.has(key) && !isIncluded(key));
            if (missing) {
              selected.delete(candidate.key);
              changed = true;
            }
          }
        }
        return [...selected];
      }

      selected.add(module.key);
      for (const dependencyKey of module.dependencyKeys) {
        if (!isIncluded(dependencyKey)) selected.add(dependencyKey);
      }
      return [...selected];
    });
  };

  const setTarget = (metric: ConfigurableMetric, raw: string) => {
    const factor = metric === 'storage_mb' ? 1024 : 1;
    const parsed = Number(raw);
    const max = maxTargetFor(metric);
    const value = Number.isFinite(parsed) ? Math.min(Math.max(Math.round(parsed * factor), 0), max) : 0;
    setTargets((current) => ({ ...current, [metric]: value }));
  };

  const submit = async () => {
    setSaving(true);
    try {
      await api.post('/api/subscriptions/request', requestBody);
      toast.success('Solicitud enviada. El administrador verificará tu pago.');
      await onSubmitted();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const disabled = !canManage || pending || quoteQuery.isError;

  if (!plan) return null;

  const limitLineLabel = (key: string, quantity: number) => {
    const amount =
      key === 'storage_mb'
        ? `${(quantity / 1024).toLocaleString('es-NI', { maximumFractionDigits: 1 })} GB`
        : `${quantity.toLocaleString('es-NI')} ${METRIC_NOUNS[key] ?? ''}`.trim();
    return `${metricLabel(key)} +${amount}`;
  };

  return (
    <section className="card subscription-card">
      <FieldHint
        label="Arma tu plan"
        text="Fija el total que necesitas de cada límite y el precio se calcula solo por el excedente."
      />
      <div className="card-header">
        <div className="card-title">Arma tu plan</div>
      </div>

      <div className="plan-builder-grid">
        <div className="plan-builder-col">
          <Select
            label="Plan base"
            value={planKey}
            onChange={(event) => changePlan(event.target.value)}
            options={selectablePlans.map((item) => ({
              value: item.key,
              label: `${item.name} · ${money(item.priceMonthlyCents, asPlanCurrency(item.currency))} / mes`,
            }))}
          />
        <div>
          <div className="field-label">Módulos</div>
          <div className="plan-builder-list">
            {activeModules.map((module) => {
              const included = module.isCore || module.includedIn.includes(planKey);
              const checked = included || moduleKeys.includes(module.key);
              return (
                <label key={module.key} className={`plan-option${included ? ' is-included' : ''}`}>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={included || !canManage || pending}
                    onChange={() => toggleModule(module)}
                  />
                  <span className="plan-option-body">
                    <strong>{module.name}</strong>
                    {module.description && (
                      <FieldHint label={module.name} title="¿Qué incluye?" text={module.description} />
                    )}
                  </span>
                  <span className="plan-option-price">
                    {included
                      ? 'Incluido'
                      : module.priceMonthlyCents > 0
                        ? `${money(priceFor(module.priceMonthlyCents, module.priceYearlyCents), currency)} / ${cycle === 'yearly' ? 'año' : 'mes'}`
                        : 'Sin costo'}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
        </div>

        <div className="plan-builder-col">
        <div className="field">
          <div className="field-label-row">
            <span className="field-label">Periodicidad</span>
          </div>
          <div className="segmented" role="group" aria-label="Periodicidad">
            <button
              type="button"
              className="tab"
              aria-pressed={cycle === 'monthly'}
              onClick={() => onCycleChange('monthly')}
            >
              Cada 30 días
            </button>
            <button
              type="button"
              className="tab"
              aria-pressed={cycle === 'yearly'}
              onClick={() => onCycleChange('yearly')}
            >
              Anual (−17%)
            </button>
          </div>
        </div>

        <div className="plan-builder-capacity">
          <div className="field-label">Capacidad: escribe el total que necesitas</div>
          <div className="plan-builder-list">
            {CONFIGURABLE_METRICS.filter((metric) => addonFor(metric)).map((metric) => {
              const addon = addonFor(metric);
              const base = baseFor(metric);
              const max = maxTargetFor(metric);
              const isStorage = metric === 'storage_mb';
              const displayValue = isStorage ? Math.round((targets[metric] ?? base) / 1024) : targets[metric] ?? base;
              const maxDisplay = isStorage ? Math.round(max / 1024) : max;
              const includedText = isStorage ? `${Math.round(base / 1024)} GB` : base.toLocaleString('es-NI');
              const maxText = isStorage ? `${maxDisplay.toLocaleString('es-NI')} GB` : maxDisplay.toLocaleString('es-NI');
              const addonPriceText = addon
                ? `${money(priceFor(addon.priceMonthlyCents, addon.priceYearlyCents), currency)} por ${
                    isStorage
                      ? `${(addon.unitAmount / 1024).toLocaleString('es-NI')} GB`
                      : addon.unitAmount > 1
                        ? `${addon.unitAmount.toLocaleString('es-NI')} ${addon.unitLabel}`
                        : addon.unitLabel
                  }`
                : null;
              const capacityHint = `Incluye ${includedText} · máx. ${maxText}${addonPriceText ? ` · ${addonPriceText}` : ''}`;
              return (
                <div key={metric} className="plan-option plan-option-target">
                  <span className="plan-option-body">
                    <strong>{metricLabel(metric)}</strong>
                    <span className="field-hint">{capacityHint}</span>
                  </span>
                  <input
                    className="input plan-option-qty text-xs"
                    type="number"
                    min={0}
                    max={maxDisplay}
                    step={1}
                    value={displayValue}
                    disabled={!canManage || pending}
                    onChange={(event) => setTarget(metric, event.target.value)}
                    aria-label={`Total de ${metricLabel(metric)}`}
                  />
                </div>
              );
            })}
          </div>
        </div>
        </div>

        <div className="plan-builder-footer">
        <div className="plan-quote">
          {quoteQuery.isError ? (
            <p className="field-hint plan-quote-error">{errorMessage(quoteQuery.error)}</p>
          ) : (
            <>
              {quote?.lines.map((line) => {
                const label =
                  line.kind === 'plan'
                    ? plan.name
                    : line.kind === 'module'
                      ? activeModules.find((item) => item.key === line.key)?.name ?? line.key
                      : line.kind === 'limit'
                        ? limitLineLabel(line.key, line.quantity)
                        : catalog.addons.find((item) => item.key === line.key)?.name ?? line.key;
                return (
                  <div key={`${line.kind}-${line.key}`} className="meta-row">
                    <span>{label}</span>
                    <strong className="numeric">{money(line.totalCents, asPlanCurrency(quote.currency))}</strong>
                  </div>
                );
              })}
              <div className="meta-row plan-quote-total">
                <span>Total</span>
                <strong className="numeric">
                  {money(total, asPlanCurrency(quote?.currency ?? plan.currency))} / {cycle === 'yearly' ? 'año' : 'mes'}
                </strong>
              </div>
              {quote && quote.effectiveLimits && (
                <p className="field-hint plan-quote-summary">
                  {(quote.effectiveLimits.users ?? 0).toLocaleString('es-NI')} usuarios ·{' '}
                  {(quote.effectiveLimits.clients ?? 0).toLocaleString('es-NI')} clientes ·{' '}
                  {(quote.effectiveLimits.active_loans ?? 0).toLocaleString('es-NI')} préstamos activos ·{' '}
                  {Math.round((quote.effectiveLimits.storage_mb ?? 0) / 1024)} GB
                </p>
              )}
            </>
          )}
        </div>

          <Button variant="primary" block loading={saving} disabled={disabled || quoteQuery.isLoading} onClick={submit}>
            {pending ? 'Solicitud pendiente' : 'Solicitar este plan'}
          </Button>
        </div>
      </div>
    </section>
  );
}

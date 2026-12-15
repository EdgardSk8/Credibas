import type { ReactNode } from 'react';
import { Check, Minus } from 'lucide-react';
import { Pagination } from '../../components/ui/Pagination';
import { usePagination } from '../../hooks/usePagination';
import { money } from '../../lib/format';
import { PLAN_LIMIT_ROWS, asPlanCurrency, formatPlanLimit, type SubscriptionCatalog } from './plan-catalog';

interface PlanComparisonProps {
  catalog: SubscriptionCatalog;
  currentPlanKey: string;
}

/** Comparativa completa: límites y módulos de todos los planes. */
export function PlanComparison({ catalog, currentPlanKey }: PlanComparisonProps) {
  const plans = catalog.plans;
  const modules = catalog.modules.filter((module) => module.isActive);

  const rows: ReactNode[] = [
    <tr key="price-monthly">
      <th scope="row">Precio mensual</th>
      {plans.map((plan) => (
        <td key={plan.key}>
          {plan.priceMonthlyCents > 0 ? money(plan.priceMonthlyCents, asPlanCurrency(plan.currency)) : 'Gratis'}
        </td>
      ))}
    </tr>,
    <tr key="price-yearly">
      <th scope="row">Precio anual</th>
      {plans.map((plan) => (
        <td key={plan.key}>
          {plan.priceYearlyCents > 0 ? money(plan.priceYearlyCents, asPlanCurrency(plan.currency)) : 'Gratis'}
        </td>
      ))}
    </tr>,
    ...PLAN_LIMIT_ROWS.map((row) => (
      <tr key={`limit-${row.metric}`}>
        <th scope="row">{row.label}</th>
        {plans.map((plan) => (
          <td key={plan.key}>{formatPlanLimit(row.metric, plan.limits[row.metric])}</td>
        ))}
      </tr>
    )),
    <tr key="section-modules" className="plan-compare-section">
      <th scope="row" colSpan={plans.length + 1}>
        Módulos
      </th>
    </tr>,
    ...modules.map((module) => (
      <tr key={`module-${module.key}`}>
        <th scope="row">
          {module.name}
          {module.isCore && <span className="plan-compare-note"> · base</span>}
        </th>
        {plans.map((plan) => {
          const included = module.isCore || module.includedIn.includes(plan.key);
          return (
            <td key={plan.key}>
              {included ? (
                <span className="plan-compare-yes">
                  <Check size={14} aria-hidden="true" /> Incluido
                </span>
              ) : module.priceMonthlyCents > 0 ? (
                <span className="plan-compare-no">
                  <Minus size={14} aria-hidden="true" /> {money(module.priceMonthlyCents, asPlanCurrency(plan.currency))} / mes
                </span>
              ) : (
                <span className="plan-compare-no">No incluido</span>
              )}
            </td>
          );
        })}
      </tr>
    )),
  ];
  const pageData = usePagination(rows);

  return (
    <div className="table-wrap plan-compare">
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Incluye</th>
            {plans.map((plan) => (
              <th key={plan.key} scope="col" className={plan.key === currentPlanKey ? 'is-current' : undefined}>
                <span className="plan-compare-name">{plan.name}</span>
                {plan.key === currentPlanKey && <span className="plan-compare-current">Actual</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{pageData.pageItems}</tbody>
      </table>
      <p className="field-hint" style={{ padding: '0.6rem 0.2rem 0' }}>
        Los módulos que no están incluidos se pueden agregar al armar un plan personalizado (precio mensual).
      </p>
      <Pagination
        page={pageData.page}
        totalPages={pageData.totalPages}
        total={pageData.total}
        pageSize={pageData.pageSize}
        onPageChange={pageData.setPage}
        onPageSizeChange={pageData.setPageSize}
        itemLabel="filas"
      />
    </div>
  );
}

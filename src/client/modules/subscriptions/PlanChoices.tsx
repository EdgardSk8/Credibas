import { Button } from '../../components/ui/Button';
import { money } from '../../lib/format';
import { asPlanCurrency, type CatalogPlan } from './plan-catalog';

interface PlanChoicesProps {
  plans: CatalogPlan[];
  cycle: 'monthly' | 'yearly';
  currentPlanKey: string;
  freePlanUsed: boolean;
  pending: boolean;
  canManage: boolean;
  startingFree: boolean;
  onChoose: (plan: CatalogPlan) => void;
  onStartFree: () => void;
}

/**
 * Selector de los planes por defecto del catálogo (stock): cada tarjeta muestra
 * el plan tal como está publicado, con su precio según la periodicidad elegida,
 * sin módulos ni complementos personalizados. La solicitud de pago se confirma
 * en `PlansPage`.
 */
export function PlanChoices({
  plans,
  cycle,
  currentPlanKey,
  freePlanUsed,
  pending,
  canManage,
  startingFree,
  onChoose,
  onStartFree,
}: PlanChoicesProps) {
  return (
    <div className="plan-choice-list">
      {plans.map((plan) => {
        const isFree = plan.priceMonthlyCents === 0 && plan.priceYearlyCents === 0;
        const isCurrent = plan.key === currentPlanKey;
        const blocked = !canManage || pending;
        const priceCents = cycle === 'yearly' ? plan.priceYearlyCents : plan.priceMonthlyCents;

        return (
          <div key={plan.key} className={`plan-choice${isCurrent ? ' is-current' : ''}`}>
            <div className="plan-choice-head">
              <strong>{plan.name}</strong>
              <span className="plan-choice-price">
                {isFree ? 'Gratis' : money(priceCents, asPlanCurrency(plan.currency))}
                {!isFree && <span> / {cycle === 'yearly' ? 'año' : 'mes'}</span>}
              </span>
            </div>
            {plan.description && <p className="field-hint">{plan.description}</p>}
            {isCurrent ? (
              <Button variant="ghost" size="sm" disabled>
                Plan actual
              </Button>
            ) : isFree ? (
              freePlanUsed ? (
                <Button variant="ghost" size="sm" disabled>
                  Ya utilizado
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={blocked}
                  loading={startingFree}
                  onClick={onStartFree}
                >
                  Comenzar gratis
                </Button>
              )
            ) : (
              <Button variant="secondary" size="sm" disabled={blocked} onClick={() => onChoose(plan)}>
                {pending ? 'Solicitud pendiente' : 'Elegir plan'}
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}

import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { PlanCard } from '../../components/marketing/PlanCard';
import { usePublicPlans } from '../../hooks/usePlans';
import { PLAN_LIMIT_ROWS, formatPlanLimit } from '../subscriptions/plan-catalog';

export function PricingPage() {
  const { plans } = usePublicPlans();
  const comparisonRows = PLAN_LIMIT_ROWS.map((row) => ({
    label: row.label,
    values: plans.map((plan) => formatPlanLimit(row.metric, plan.limits[row.metric])),
  }));

  return (
    <>
      <section className="hero" style={{ paddingBottom: '1.5rem' }}>
        <div className="container">
          <div className="hero-copy" style={{ maxWidth: '720px' }}>
            <span className="eyebrow">Planes y precios</span>
            <h1 style={{ fontSize: 'clamp(2.2rem, 4.4vw, 3.2rem)' }}>
              Un plan para cada tamaño de <em>cartera</em>
            </h1>
            <p className="hero-sub">
              Empieza gratis y sube de plan cuando tu cartera lo pida. Sin tarjeta obligatoria para comenzar y sin
              cargos ocultos.
            </p>
          </div>
        </div>
      </section>

      <section className="container" style={{ paddingBottom: 'var(--space-12)' }}>
        <div className="pricing-grid">
          {plans.map((plan) => (
            <PlanCard key={plan.id} plan={plan} />
          ))}
        </div>
        <p className="price-footnote">
          Los precios se muestran en USD y son hipótesis comerciales sujetas a revisión. Puedes cambiar o cancelar tu
          plan en cualquier momento desde la aplicación.
        </p>
      </section>

      <section className="container" style={{ paddingBottom: 'var(--space-16)' }}>
        <div className="section-title">
          <h2>Comparación de planes</h2>
        </div>

        <div className="comparison">
          <table>
            <thead>
              <tr>
                <th>Característica</th>
                {plans.map((plan) => (
                  <th key={plan.key}>{plan.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {comparisonRows.map((row) => (
                <tr key={row.label}>
                  <td>{row.label}</td>
                  {row.values.map((value, index) => (
                    <td key={index}>{value}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="container" style={{ paddingBottom: 'var(--space-16)' }}>
        <div className="split">
          <div className="stack">
            <span className="eyebrow">Facturación</span>
            <h2 style={{ fontSize: 'clamp(1.7rem, 3vw, 2.4rem)' }}>Preguntas sobre planes y pagos</h2>
            <p className="text-muted">
              Los planes de pago se activan cuando el pago se confirma en el backend, nunca porque el navegador diga que
              hubo éxito. Aceptamos transferencia y confirmación administrativa mientras habilitamos pasarelas con
              recurrencia.
            </p>
            <Link to="/contacto">
              <Button variant="secondary">
                Consultar facturación
                <ArrowRight size={15} />
              </Button>
            </Link>
          </div>

          <div className="faq">
            <details className="faq-item" open>
              <summary>¿Puedo cambiar de plan cuando quiera?</summary>
              <p>Sí. El cambio se aplica de inmediato y los límites se recalculan con el nuevo plan.</p>
            </details>
            <details className="faq-item">
              <summary>¿Qué pasa si supero un límite?</summary>
              <p>
                La operación que excede el límite se bloquea con un mensaje claro y la opción de actualizar. Nunca se
                borran datos por cambiar de plan.
              </p>
            </details>
            <details className="faq-item">
              <summary>¿Hay descuento anual?</summary>
              <p>Sí. El pago anual equivale a diez meses del plan mensual, con dos meses de ahorro.</p>
            </details>
            <details className="faq-item">
              <summary>¿Puedo cancelar?</summary>
              <p>
                Puedes cancelar la renovación en cualquier momento. Conservas acceso hasta el final del período pagado y
                luego tu cuenta pasa a modo de solo lectura.
              </p>
            </details>
          </div>
        </div>
      </section>
    </>
  );
}

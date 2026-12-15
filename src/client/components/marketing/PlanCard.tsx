import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import type { PlanSummary } from '@shared/types';
import { money } from '../../lib/format';
import { Button } from '../ui/Button';

const FEATURED = new Set(['professional']);

function limitLabel(plan: PlanSummary): string {
  const users = plan.limits.users;
  const loans = plan.limits.active_loans;
  const usersText =
    users === undefined ? null : users < 0 ? 'Usuarios ilimitados' : `${users} usuario${users === 1 ? '' : 's'}`;
  const loansText =
    loans === undefined
      ? null
      : loans < 0
        ? 'préstamos ilimitados'
        : `${loans.toLocaleString('es-NI')} préstamos activos`;
  if (usersText && loansText) return `${usersText} · ${loansText}`;
  return usersText ?? loansText ?? '';
}

export function PlanCard({ plan, cta = 'Comenzar prueba' }: { plan: PlanSummary; cta?: string }) {
  const featured = FEATURED.has(plan.key);
  const isFree = plan.priceMonthlyCents === 0 && plan.priceYearlyCents === 0;

  return (
    <article className={`price-card ${featured ? 'is-featured' : ''}`}>
      {featured && <span className="price-badge">Más elegido</span>}
      <div>
        <div className="price-name">{plan.name}</div>
        <p className="price-desc">{plan.description}</p>
      </div>

      <div className="price-amount">
        <strong>{isFree ? 'Gratis' : money(plan.priceMonthlyCents, 'USD')}</strong>
        {!isFree && <span>/ mes</span>}
      </div>

      <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-faint)', marginTop: '-0.6rem' }}>
        {isFree
          ? `Sin costo · ${plan.trialDays} días de prueba`
          : `o ${money(plan.priceYearlyCents, 'USD')} al año · ${plan.trialDays} días de prueba`}
      </p>

      <ul className="price-features">
        {plan.features.map((feature) => (
          <li key={feature}>
            <Check size={14} />
            {feature}
          </li>
        ))}
      </ul>

      {limitLabel(plan) && (
        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-faint)' }}>{limitLabel(plan)}</p>
      )}

      <Link to="/registro" style={{ marginTop: 'auto' }}>
        <Button variant={featured ? 'primary' : 'secondary'} block>
          {cta}
        </Button>
      </Link>
    </article>
  );
}

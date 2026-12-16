import { useQuery } from '@tanstack/react-query';
import { LoadingBlock } from '../../components/ui/EmptyState';
import { FieldHint } from '../../components/ui/Field';
import { api, errorMessage } from '../../lib/api';
import { PlanComparison } from './PlanComparison';
import type { SubscriptionCatalog } from './plan-catalog';
import type { SubscriptionSummary } from '@shared/types';

export function PlansPage() {
  const subscriptionQuery = useQuery({
    queryKey: ['subscription'],
    queryFn: () => api.get<{ subscription: SubscriptionSummary }>('/api/subscriptions/current'),
  });

  const catalogQuery = useQuery({
    queryKey: ['subscription-catalog'],
    queryFn: () => api.get<SubscriptionCatalog>('/api/subscriptions/catalog'),
  });

  const subscription = subscriptionQuery.data?.subscription;

  if (subscriptionQuery.isLoading || catalogQuery.isLoading) return <LoadingBlock label="Cargando planes…" />;
  if (subscriptionQuery.isError || catalogQuery.isError || !subscription) {
    return (
      <div className="alert alert-danger">
        <span>{errorMessage(subscriptionQuery.error ?? catalogQuery.error)}</span>
      </div>
    );
  }

  return (
    <div className="plans-page">
      <section className="card subscription-card">
        <FieldHint label="Qué incluye cada plan" text="Límites y módulos de todos los planes, lado a lado." />
        <div className="card-header">
          <div className="card-title">Qué incluye cada plan</div>
        </div>
        {catalogQuery.data && (
          <PlanComparison catalog={catalogQuery.data} currentPlanKey={subscription.plan.key} />
        )}
      </section>
    </div>
  );
}

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { LoadingBlock } from '../../components/ui/EmptyState';
import { FieldHint } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toasts';
import { useAuth } from '../../hooks/useAuth';
import { api, errorMessage } from '../../lib/api';
import { money, plural } from '../../lib/format';
import { PlanChoices } from './PlanChoices';
import { PlanComparison } from './PlanComparison';
import {
  BILLETERA_MOVIL,
  LAFISE,
  PAYMENT_WHATSAPP_DISPLAY,
  billeteraMovilUrl,
  paymentWhatsAppUrl,
} from './payment-info';
import { asPlanCurrency, type CatalogPlan, type SubscriptionCatalog } from './plan-catalog';
import { PERMISSIONS } from '@shared/rbac';
import type { SubscriptionRequestSummary, SubscriptionSummary } from '@shared/types';

interface PlanRequestMessageInput {
  plan: CatalogPlan;
  cycle: 'monthly' | 'yearly';
  currentPlanName: string;
  userName: string | null;
  userEmail: string | null;
  orgName: string | null;
}

/**
 * Mensaje de WhatsApp que recibe el administrador al solicitar un plan stock:
 * plan pedido, monto y datos personales de quien lo solicita.
 */
function planRequestMessage({
  plan,
  cycle,
  currentPlanName,
  userName,
  userEmail,
  orgName,
}: PlanRequestMessageInput): string {
  const cycleLabel = cycle === 'yearly' ? 'anual' : 'mensual';
  const priceCents = cycle === 'yearly' ? plan.priceYearlyCents : plan.priceMonthlyCents;
  return [
    'Hola, quiero solicitar un plan en Credibas.',
    '',
    `Plan: ${plan.name} (${cycleLabel})`,
    `Monto: ${money(priceCents, asPlanCurrency(plan.currency))}`,
    currentPlanName ? `Plan actual: ${currentPlanName}` : null,
    '',
    `Nombre: ${userName ?? '—'}`,
    `Correo: ${userEmail ?? '—'}`,
    `Negocio: ${orgName ?? '—'}`,
  ]
    .filter((line): line is string => line !== null)
    .join('\n');
}

export function PlansPage() {
  const { hasPermission, me, activeMembership } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [cycle, setCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [confirmPlan, setConfirmPlan] = useState<CatalogPlan | null>(null);
  const [saving, setSaving] = useState(false);
  const [startingFree, setStartingFree] = useState(false);

  const subscriptionQuery = useQuery({
    queryKey: ['subscription'],
    queryFn: () => api.get<{ subscription: SubscriptionSummary }>('/api/subscriptions/current'),
  });

  const catalogQuery = useQuery({
    queryKey: ['subscription-catalog'],
    queryFn: () => api.get<SubscriptionCatalog>('/api/subscriptions/catalog'),
  });

  const requestsQuery = useQuery({
    queryKey: ['subscription-requests'],
    queryFn: () =>
      api.get<{ freePlanUsed: boolean; pending: SubscriptionRequestSummary | null }>('/api/subscriptions/requests'),
  });

  const subscription = subscriptionQuery.data?.subscription;
  const pendingRequest = requestsQuery.data?.pending ?? null;
  const freePlanUsed = subscription?.freePlanUsed ?? requestsQuery.data?.freePlanUsed ?? false;
  const canManage = hasPermission(PERMISSIONS.billingManage);

  const planMessageFor = (plan: CatalogPlan) =>
    planRequestMessage({
      plan,
      cycle,
      currentPlanName: subscription?.plan.name ?? '',
      userName: me?.user.fullName ?? null,
      userEmail: me?.user.email ?? null,
      orgName: activeMembership?.orgName ?? null,
    });

  /**
   * Registra la solicitud stock y abre WhatsApp con el mensaje prellenado para
   * el administrador (plan, monto y datos del usuario solicitante).
   */
  const sendPlanRequest = async () => {
    if (!confirmPlan) return;
    const waWindow = window.open('', '_blank');
    setSaving(true);
    try {
      await api.post('/api/subscriptions/request', { planKey: confirmPlan.key, billingCycle: cycle });
      const waUrl = paymentWhatsAppUrl(planMessageFor(confirmPlan));
      try {
        if (waWindow && !waWindow.closed) {
          waWindow.location.href = waUrl;
        } else {
          window.location.href = waUrl;
        }
      } catch {
        window.location.href = waUrl;
      }
      toast.success('Solicitud enviada. Abrimos WhatsApp para coordinar el pago.');
      setConfirmPlan(null);
      await queryClient.invalidateQueries({ queryKey: ['subscription-requests'] });
    } catch (error) {
      waWindow?.close();
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  /** Activa el plan gratuito (una sola vez por negocio). */
  const startFree = async () => {
    setStartingFree(true);
    try {
      await api.post('/api/subscriptions/start-free');
      toast.success('Plan gratuito activado.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['subscription'] }),
        queryClient.invalidateQueries({ queryKey: ['subscription-requests'] }),
        queryClient.invalidateQueries({ queryKey: ['me'] }),
      ]);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setStartingFree(false);
    }
  };

  if (subscriptionQuery.isLoading || catalogQuery.isLoading) return <LoadingBlock label="Cargando planes…" />;
  if (subscriptionQuery.isError || catalogQuery.isError || !subscription) {
    return (
      <div className="alert alert-danger">
        <span>{errorMessage(subscriptionQuery.error ?? catalogQuery.error)}</span>
      </div>
    );
  }

  const confirmPriceCents = confirmPlan
    ? cycle === 'yearly'
      ? confirmPlan.priceYearlyCents
      : confirmPlan.priceMonthlyCents
    : 0;
  const planMessage = confirmPlan ? planMessageFor(confirmPlan) : '';

  return (
    <>
      <div className="plans-page">
        <section className="card subscription-card">
          <FieldHint
            label="Cómo solicitar un plan"
            text="Elige un plan tal como está publicado y envía la solicitud por WhatsApp con tus datos; el administrador activa el plan cuando confirme el pago."
          />
          <div className="card-header plan-header">
            <div className="card-title">Elige tu plan</div>
            <div className="field plan-cycle">
              <span className="field-label">Periodicidad</span>
              <div className="segmented" role="group" aria-label="Periodicidad">
                <button
                  type="button"
                  className="tab"
                  aria-pressed={cycle === 'monthly'}
                  onClick={() => setCycle('monthly')}
                >
                  Mensual
                </button>
                <button
                  type="button"
                  className="tab"
                  aria-pressed={cycle === 'yearly'}
                  onClick={() => setCycle('yearly')}
                >
                  Anual (−17%)
                </button>
              </div>
            </div>
          </div>

          {pendingRequest && (
            <div className="alert alert-warning" style={{ marginBottom: 'var(--space-3)' }}>
              <div>
                <span className="alert-title">Solicitud pendiente</span>
                <p className="field-hint">
                  {pendingRequest.planName} · {pendingRequest.billingCycle === 'yearly' ? 'anual' : 'mensual'}
                  {pendingRequest.moduleKeys.length > 0 ? (
                    <> · {plural(pendingRequest.moduleKeys.length, 'módulo')}</>
                  ) : null}
                  {pendingRequest.addons.length > 0 ? (
                    <> · {plural(pendingRequest.addons.length, 'complemento')}</>
                  ) : null}
                  {pendingRequest.amountCents > 0 ? (
                    <> · {money(pendingRequest.amountCents, asPlanCurrency(pendingRequest.currency))}</>
                  ) : null}
                  . El administrador verificará tu pago antes de activarlo.
                </p>
              </div>
            </div>
          )}

          {catalogQuery.data && (
            <PlanChoices
              plans={catalogQuery.data.plans}
              cycle={cycle}
              currentPlanKey={subscription.plan.key}
              freePlanUsed={freePlanUsed}
              pending={Boolean(pendingRequest)}
              canManage={canManage}
              startingFree={startingFree}
              onChoose={setConfirmPlan}
              onStartFree={startFree}
            />
          )}

          <p className="field-hint" style={{ marginTop: 'var(--space-3)' }}>
            La solicitud se envía por WhatsApp y el plan se activa cuando el administrador confirma el pago. No se
            realiza ningún cobro automático.
          </p>
        </section>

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

      <Modal
        open={Boolean(confirmPlan)}
        onClose={() => setConfirmPlan(null)}
        title="Solicitar plan"
        subtitle={confirmPlan ? `${confirmPlan.name} · ${cycle === 'yearly' ? 'anual' : 'mensual'}` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmPlan(null)}>
              Cancelar
            </Button>
            <Button variant="primary" icon={<MessageCircle size={14} />} onClick={sendPlanRequest} loading={saving}>
              Enviar por WhatsApp
            </Button>
          </>
        }
      >
        <p className="text-muted" style={{ fontSize: 'var(--text-sm)' }}>
          Revisa el plan y el mensaje. Al enviar se abre WhatsApp con tu solicitud para el administrador; el plan se
          activa cuando confirme el pago.
        </p>

        {confirmPlan && (
          <>
            <div className="detail-meta" style={{ marginTop: 'var(--space-4)' }}>
              <div className="meta-row">
                <span>Plan</span>
                <strong>{confirmPlan.name}</strong>
              </div>
              <div className="meta-row">
                <span>Ciclo</span>
                <strong>{cycle === 'yearly' ? 'Anual' : 'Mensual'}</strong>
              </div>
              <div className="meta-row">
                <span>Monto</span>
                <strong className="numeric">{money(confirmPriceCents, asPlanCurrency(confirmPlan.currency))}</strong>
              </div>
            </div>

            <div style={{ marginTop: 'var(--space-4)' }}>
              <div className="field-label">Mensaje que se enviará por WhatsApp ({PAYMENT_WHATSAPP_DISPLAY})</div>
              <p className="plan-message">{planMessage}</p>
            </div>

            <div className="plan-pay">
              <div className="field-label">Paga por billetera móvil o LAFISE</div>

              <div className="plan-pay-block">
                <strong>Billetera móvil</strong>
                <div className="meta-row">
                  <span>Número</span>
                  <strong className="numeric">{BILLETERA_MOVIL.number}</strong>
                </div>
                <div className="plan-pay-actions">
                  <a
                    className="btn btn-secondary btn-sm"
                    href={billeteraMovilUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Abrir Billetera Móvil
                  </a>
                </div>
              </div>

              <div className="plan-pay-block">
                <strong>LAFISE</strong>
                <div className="meta-row">
                  <span>Titular</span>
                  <strong>{LAFISE.holder}</strong>
                </div>
                <div className="meta-row">
                  <span>LAFISE · Amigo Córdobas</span>
                  <strong className="numeric">{LAFISE.amigoCordobas}</strong>
                </div>
                <div className="meta-row">
                  <span>LAFISE · IBAN</span>
                  <strong className="mono">{LAFISE.iban}</strong>
                </div>
                <div className="meta-row">
                  <span>Banpro · Billetera móvil</span>
                  <strong className="numeric">{LAFISE.banproWallet}</strong>
                </div>
                <div className="plan-pay-actions">
                  <a
                    className="btn btn-secondary btn-sm"
                    href={LAFISE.appUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Abrir LAFISE Digital
                  </a>
                </div>
              </div>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}

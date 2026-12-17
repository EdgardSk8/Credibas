import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/Badge';
import { LoadingBlock } from '../../components/ui/EmptyState';
import { FieldHint } from '../../components/ui/Field';
import { Pagination } from '../../components/ui/Pagination';
import { usePagination } from '../../hooks/usePagination';
import { api, errorMessage } from '../../lib/api';
import { dateShort, daysUntil, formatNumber, money, plural } from '../../lib/format';
import { formatPlanLimitValue } from '@shared/plans/metrics';
import { invoiceStatus, subscriptionStatus } from '../../lib/status';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../components/ui/Toasts';
import { CustomPlanBuilder } from './CustomPlanBuilder';
import { paymentWhatsAppUrl } from './payment-info';
import type { SubscriptionCatalog } from './plan-catalog';
import { PERMISSIONS } from '@shared/rbac';
import type { SubscriptionRequestSummary, SubscriptionSummary, UsageSummary } from '@shared/types';

interface InvoiceItem {
  id: string;
  number: string;
  amountCents: number;
  currency: string;
  status: string;
  issuedAt: string;
  dueAt: string;
  paidAt: string | null;
  notes: string | null;
}

interface UpcomingCharge {
  nextChargeAt: string;
  graceEndsAt: string | null;
  status: string;
  billingCycle: 'monthly' | 'yearly';
  amountCents: number;
  currency: 'USD' | 'NIO';
  autoCharge: boolean;
  provider: string;
}

interface PaymentMethodItem {
  id: string;
  provider: string;
  brand: string | null;
  last4: string | null;
  expMonth: number | null;
  expYear: number | null;
  holderName: string | null;
  status: string;
  isDefault: boolean;
  authorizedAt: string | null;
}

interface AdvancePaymentResponse {
  ok: boolean;
  id: string;
  reference: string | null;
  amountCents: number;
  currency: string;
  alreadyPending: boolean;
}

type DaysTone = 'ok' | 'soon' | 'late' | 'muted';

/**
 * Estado de los días restantes del período: etiqueta legible, tono visual y
 * aviso de tolerancia. `daysUntil` devuelve un número negativo si ya venció.
 *
 * La tolerancia sale del servidor: `graceEndsAt` es el fin real del período de
 * gracia y `graceDays` sus días totales (los del plan). Si el servidor aún no
 * responde, la ventana se calcula con `graceDays + days`.
 */
function billingDays(
  end: string,
  graceEndsAt: string | null,
  graceDays: number,
): { tone: DaysTone; label: string; hint: string | null } {
  const days = daysUntil(end);
  if (days === null) return { tone: 'muted', label: '—', hint: null };

  const tone: DaysTone = days > 5 ? 'ok' : days > 1 ? 'soon' : 'late';
  const label =
    days > 1
      ? `${days} días`
      : days === 1
        ? '1 día'
        : days === 0
          ? 'Vence hoy'
          : `Vencido hace ${Math.abs(days)} ${Math.abs(days) === 1 ? 'día' : 'días'}`;

  const toleranceDays = Math.max(0, graceDays);
  const toleranceLeft =
    toleranceDays > 0 ? (daysUntil(graceEndsAt) ?? Math.max(0, toleranceDays + days)) : 0;

  const hint =
    toleranceDays === 0
      ? null
      : days < 0
        ? toleranceLeft > 0
          ? `Tolerancia: ${toleranceLeft === 1 ? 'queda' : 'quedan'} ${toleranceLeft} de ${toleranceDays} días`
          : `Período de tolerancia finalizado (${toleranceDays} días)`
        : tone === 'late'
          ? `Incluye ${toleranceDays} días de tolerancia.`
          : null;

  return { tone, label, hint };
}

function UsageRow({ usage }: { usage: UsageSummary }) {
  const exceeded = usage.limit >= 0 && usage.used > usage.limit;
  const warning = !exceeded && usage.percent >= 85;
  return (
    <div className="usage-row">
      <div className="usage-label">
        <strong>{usage.label}</strong>
        <span>
          {formatNumber(usage.used)} / {formatPlanLimitValue(usage.limit)}
        </span>
      </div>
      <div className={`progress ${exceeded ? 'progress-danger' : warning ? 'progress-warning' : ''}`}>
        <span style={{ width: `${usage.percent}%` }} />
      </div>
    </div>
  );
}

export function SubscriptionPage() {
  const { hasPermission, activeMembership } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [cycle, setCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [saving, setSaving] = useState(false);
  const [advanceSaving, setAdvanceSaving] = useState(false);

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

  const invoicesQuery = useQuery({
    queryKey: ['invoices'],
    queryFn: () => api.get<{ items: InvoiceItem[] }>('/api/subscriptions/invoices'),
  });

  const upcomingQuery = useQuery({
    queryKey: ['subscription-upcoming'],
    queryFn: () => api.get<UpcomingCharge>('/api/subscriptions/upcoming'),
  });

  const methodQuery = useQuery({
    queryKey: ['subscription-payment-method'],
    queryFn: () =>
      api.get<{ items: PaymentMethodItem[]; provider: string; autoChargeAvailable: boolean }>(
        '/api/subscriptions/payment-method',
      ),
  });

  const invoicesPage = usePagination(invoicesQuery.data?.items ?? []);

  const subscription = subscriptionQuery.data?.subscription;
  const pendingRequest = requestsQuery.data?.pending ?? null;

  const requestAdvancePayment = async () => {
    if (!subscription) return;
    const waWindow = window.open('', '_blank');
    setAdvanceSaving(true);
    try {
      const result = await api.post<AdvancePaymentResponse>('/api/subscriptions/advance-payment');
      const cycleLabel = subscription.billingCycle === 'yearly' ? 'anual' : 'mensual';
      const message = [
        'Hola, quiero adelantar el pago de mi suscripción en Credibas.',
        activeMembership?.orgName ? `Negocio: ${activeMembership.orgName}` : null,
        `Plan: ${subscription.plan.name} · ciclo ${cycleLabel}`,
        `Monto: ${money(result.amountCents, result.currency as 'NIO' | 'USD')}`,
        result.reference ? `Referencia: ${result.reference}` : null,
      ]
        .filter(Boolean)
        .join('\n');
      const waUrl = paymentWhatsAppUrl(message);
      try {
        if (waWindow && !waWindow.closed) {
          waWindow.location.href = waUrl;
        } else {
          window.location.href = waUrl;
        }
      } catch {
        window.location.href = waUrl;
      }
      toast.success(
        result.alreadyPending
          ? 'Ya tenías una solicitud de adelanto pendiente. Abrimos WhatsApp.'
          : 'Solicitud de adelanto creada. Abrimos WhatsApp para coordinar el pago.',
      );
    } catch (error) {
      waWindow?.close();
      toast.error(errorMessage(error));
    } finally {
      setAdvanceSaving(false);
    }
  };

  const cancel = async () => {
    setSaving(true);
    try {
      await api.post('/api/subscriptions/cancel');
      toast.success('La suscripción no se renovará al final del período.');
      await queryClient.invalidateQueries({ queryKey: ['subscription'] });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const resume = async () => {
    setSaving(true);
    try {
      await api.post('/api/subscriptions/resume');
      toast.success('Suscripción reactivada.');
      await queryClient.invalidateQueries({ queryKey: ['subscription'] });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const revokeMethod = async (id: string) => {
    setSaving(true);
    try {
      await api.delete(`/api/subscriptions/payment-method/${id}`);
      toast.success('Método de pago eliminado.');
      await queryClient.invalidateQueries({ queryKey: ['subscription-payment-method'] });
      await queryClient.invalidateQueries({ queryKey: ['subscription-upcoming'] });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  if (subscriptionQuery.isLoading) return <LoadingBlock label="Cargando suscripción…" />;
  if (subscriptionQuery.isError || !subscription) {
    return (
      <div className="alert alert-danger">
        <span>{errorMessage(subscriptionQuery.error)}</span>
      </div>
    );
  }

  const billing = billingDays(
    subscription.currentPeriodEnd,
    upcomingQuery.data?.graceEndsAt ?? null,
    subscription.plan.graceDays,
  );
  const usageRows = subscription.usage.filter(
    (usage) => usage.metric !== 'history_days' && (usage.metric !== 'collectors' || usage.limit > 0),
  );

  return (
    <>
      <div className="subscription-page">
        <div className="subscription-overview">
          <section className="card subscription-card is-current-plan">
            {subscription.plan.description && (
              <FieldHint label="Plan actual" text={subscription.plan.description} />
            )}
            <div className="plan-summary">
              <div className="plan-summary-head">
                <div className="row plan-summary-status">
                  <span className="eyebrow">Plan actual</span>
                  <StatusBadge map={subscriptionStatus} value={subscription.status} />
                </div>
                <div className="plan-summary-title-row">
                  <h2 className="plan-summary-title">{subscription.plan.name}</h2>
                  <div className="plan-summary-price">
                    <div className="stat-value">
                      {money(
                        subscription.billingCycle === 'yearly'
                          ? subscription.plan.priceYearlyCents
                          : subscription.plan.priceMonthlyCents,
                        'USD',
                      )}
                    </div>
                    <span className="field-hint">por {subscription.billingCycle === 'yearly' ? 'año' : 'mes'}</span>
                  </div>
                </div>
              </div>

              <div className="detail-meta">
                <div className="meta-row">
                  <span>Período actual</span>
                  <strong>
                    {dateShort(subscription.currentPeriodStart)} — {dateShort(subscription.currentPeriodEnd)}
                  </strong>
                </div>
                <div className="meta-row">
                  <span>Días restantes</span>
                  <strong className={`days-left days-left--${billing.tone}`}>{billing.label}</strong>
                </div>
                {billing.hint && <p className="days-left-hint">{billing.hint}</p>}
                {subscription.trialEndsAt && (
                  <div className="meta-row">
                    <span>Prueba termina</span>
                    <strong>{dateShort(subscription.trialEndsAt)}</strong>
                  </div>
                )}
                {upcomingQuery.data && (
                  <div className="meta-row">
                    <span>Próximo cobro</span>
                    <strong>{dateShort(upcomingQuery.data.nextChargeAt)}</strong>
                  </div>
                )}
                <div className="meta-row">
                  <span>Días de gracia</span>
                  <strong>
                    {subscription.plan.graceDays > 0
                      ? plural(subscription.plan.graceDays, 'día')
                      : 'Sin días de gracia'}
                  </strong>
                </div>
              </div>

              <div className="row plan-summary-actions">
                {hasPermission(PERMISSIONS.billingManage) && (
                  <>
                    {subscription.cancelAtPeriodEnd ? (
                      <Button variant="secondary" size="sm" onClick={resume} loading={saving}>
                        Reactivar renovación
                      </Button>
                    ) : (
                      <Button variant="danger" size="sm" onClick={cancel} loading={saving}>
                        Cancelar renovación
                      </Button>
                    )}
                    {(subscription.plan.priceMonthlyCents > 0 || subscription.plan.priceYearlyCents > 0) && (
                      <Button variant="primary" size="sm" onClick={requestAdvancePayment} loading={advanceSaving}>
                        Adelantar pago
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>
          </section>

          <section className="card subscription-card">
            <FieldHint label="Uso del plan" text="Cuánto llevas usado de los límites incluidos en tu plan." />
            <div className="card-header">
              <div className="card-title">Uso del plan</div>
            </div>
            <div className="usage-grid">
              {usageRows.map((usage) => (
                <UsageRow key={usage.metric} usage={usage} />
              ))}
            </div>
          </section>
        </div>

        {catalogQuery.data && (
            <CustomPlanBuilder
              catalog={catalogQuery.data}
              currentPlanKey={subscription.plan.key}
              cycle={cycle}
              onCycleChange={setCycle}
              canManage={hasPermission(PERMISSIONS.billingManage)}
              pending={Boolean(pendingRequest)}
              onSubmitted={async () => {
                await queryClient.invalidateQueries({ queryKey: ['subscription-requests'] });
                await queryClient.invalidateQueries({ queryKey: ['subscription'] });
                await queryClient.invalidateQueries({ queryKey: ['me'] });
              }}
            />
        )}

        <div className="detail-grid">
          <section className="card card-table subscription-card card-invoices">
            <FieldHint
              label="Historial de facturación"
              text="Facturas de tu suscripción: número, fecha de emisión, monto, estado y fecha de pago. Se emiten al confirmar cada cobro."
            />
            <div className="card-header">
              <div className="card-title">Historial de facturación</div>
            </div>
            {(invoicesQuery.data?.items.length ?? 0) === 0 ? (
              <p className="field-hint">Aún no hay facturas generadas.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Factura</th>
                      <th>Emitida</th>
                      <th>Monto</th>
                      <th>Estado</th>
                      <th>Pagada</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoicesPage.pageItems.map((invoice) => (
                      <tr key={invoice.id}>
                        <td className="mono">{invoice.number}</td>
                        <td>{dateShort(invoice.issuedAt)}</td>
                        <td className="numeric">{money(invoice.amountCents, invoice.currency as 'NIO' | 'USD')}</td>
                        <td>{invoiceStatus[invoice.status]?.label ?? invoice.status}</td>
                        <td>{invoice.paidAt ? dateShort(invoice.paidAt) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Pagination
                  page={invoicesPage.page}
                  totalPages={invoicesPage.totalPages}
                  total={invoicesPage.total}
                  pageSize={invoicesPage.pageSize}
                  onPageChange={invoicesPage.setPage}
                  onPageSizeChange={invoicesPage.setPageSize}
                  itemLabel="facturas"
                />
              </div>
            )}
          </section>

          <section className="card subscription-card">
            {methodQuery.data && (
              <FieldHint
                label="Método de pago"
                text={
                  methodQuery.data.autoChargeAvailable
                    ? 'Cobro automático con tarjeta habilitado por el banco.'
                    : 'Cobro automático con tarjeta no disponible todavía: pagas por transferencia y el administrador confirma el pago.'
                }
              />
            )}
            <div className="card-header">
              <div className="card-title">Método de pago</div>
            </div>

            {(methodQuery.data?.items.length ?? 0) === 0 ? (
              <p className="field-hint">Sin tarjeta registrada.</p>
            ) : (
              <div className="detail-meta">
                {methodQuery.data?.items.map((method) => (
                  <div key={method.id} className="meta-row">
                    <span>
                      {method.brand ? method.brand.toUpperCase() : 'Tarjeta'} ···· {method.last4 ?? '····'}
                      {method.expMonth && method.expYear
                        ? ` · vence ${String(method.expMonth).padStart(2, '0')}/${method.expYear}`
                        : ''}
                    </span>
                    <strong>
                      {method.status === 'active' ? 'Activa' : method.status === 'revoked' ? 'Revocada' : method.status}
                      {method.status === 'active' && hasPermission(PERMISSIONS.billingManage) && (
                        <Button variant="ghost" onClick={() => revokeMethod(method.id)} loading={saving}>
                          Quitar
                        </Button>
                      )}
                    </strong>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

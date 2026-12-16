import { createContext, useContext, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowRightLeft, Ban, Eye, Receipt, RefreshCcw, User, Wallet } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { EmptyState, LoadingBlock } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { usePagination } from '../../hooks/usePagination';
import { Input, Textarea } from '../../components/ui/Field';
import { ScheduleTable } from '../../components/tables/ScheduleTable';
import { PaymentModal } from '../payments/PaymentModal';
import { useClientDetailModal } from '../clients/ClientDetailModal';
import { api, errorMessage } from '../../lib/api';
import { dateShort, money, percentFromBps, plural } from '../../lib/format';
import { installmentStatus, loanStatus, methodLabel, frequencyLabel, paymentMethod, paymentStatus } from '../../lib/status';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../components/ui/Toasts';
import { PERMISSIONS } from '@shared/rbac';
import type { InstallmentSummary, LoanSummary, PaymentSummary } from '@shared/types';

interface LoanDetailResponse {
  loan: LoanSummary;
  installments: InstallmentSummary[];
  payments: PaymentSummary[];
}

interface LoanDetailModalProps {
  loanId: string | null;
  onClose: () => void;
}

export const LoanDetailContext = createContext<{ openLoanDetail: (loanId: string) => void } | null>(null);

export function useLoanDetailModal(): { openLoanDetail: (loanId: string) => void } {
  const context = useContext(LoanDetailContext);
  if (!context) throw new Error('useLoanDetailModal debe usarse dentro de LoanDetailProvider');
  return context;
}

export function LoanDetailModal({ loanId, onClose }: LoanDetailModalProps) {
  const { hasPermission } = useAuth();
  const { openClientDetail } = useClientDetailModal();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [paymentOpen, setPaymentOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reversePaymentId, setReversePaymentId] = useState<string | null>(null);
  const [detailPayment, setDetailPayment] = useState<PaymentSummary | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const [adjustForm, setAdjustForm] = useState({ installmentCount: '', ratePercent: '', firstDueDate: '', reason: '' });

  const query = useQuery({
    queryKey: ['loan', loanId],
    queryFn: () => api.get<LoanDetailResponse>(`/api/loans/${loanId}`),
    enabled: Boolean(loanId),
  });

  const close = () => {
    setPaymentOpen(false);
    setAdjustOpen(false);
    setCancelOpen(false);
    setReversePaymentId(null);
    setDetailPayment(null);
    setReason('');
    onClose();
  };

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['loan', loanId] });
    void queryClient.invalidateQueries({ queryKey: ['loans'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    void queryClient.invalidateQueries({ queryKey: ['client'] });
    void queryClient.invalidateQueries({ queryKey: ['clients'] });
  };

  const reversePayment = async () => {
    if (!reversePaymentId) return;
    if (reason.trim().length < 10) {
      toast.error('Describe el motivo de la reversión (mínimo 10 caracteres).');
      return;
    }
    setSaving(true);
    try {
      await api.post(`/api/payments/${reversePaymentId}/reverse`, { reason: reason.trim() });
      toast.success('Pago revertido y registrado en auditoría.');
      setReversePaymentId(null);
      setReason('');
      refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const submitAdjust = async () => {
    if (adjustForm.reason.trim().length < 5) {
      toast.error('Explica el motivo de la reestructuración.');
      return;
    }
    setSaving(true);
    try {
      await api.post(`/api/loans/${loanId}/adjust`, {
        reason: adjustForm.reason.trim(),
        installmentCount: adjustForm.installmentCount ? Number(adjustForm.installmentCount) : undefined,
        interestRateBps: adjustForm.ratePercent
          ? Math.round(Number.parseFloat(adjustForm.ratePercent.replace(',', '.')) * 100)
          : undefined,
        firstDueDate: adjustForm.firstDueDate || undefined,
      });
      toast.success('Calendario reestructurado. El historial se conserva.');
      setAdjustOpen(false);
      setAdjustForm({ installmentCount: '', ratePercent: '', firstDueDate: '', reason: '' });
      refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const submitCancel = async () => {
    if (reason.trim().length < 5) {
      toast.error('Explica el motivo de la cancelación.');
      return;
    }
    setSaving(true);
    try {
      await api.post(`/api/loans/${loanId}/cancel`, { reason: reason.trim() });
      toast.success('Préstamo cancelado.');
      setCancelOpen(false);
      setReason('');
      refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const paymentsPage = usePagination(query.data?.payments ?? []);
  const allocationsPage = usePagination(detailPayment?.allocations ?? []);

  if (!loanId) return null;

  const loan = query.data?.loan;
  const installments = query.data?.installments ?? [];
  const payments = query.data?.payments ?? [];
  const isActive = loan?.status === 'active';
  const nextInstallment = installments.find((item) => ['pending', 'partial', 'overdue'].includes(item.status));

  return (
    <>
      <Modal
        open={Boolean(loanId)}
        onClose={close}
        size="xl"
        title="Detalles del préstamo"
        headerActions={
          loan ? (
            <Button
              variant="secondary"
              size="sm"
              className="btn-view"
              icon={<User size={14} />}
              aria-label="Ver cliente"
              onClick={() => {
                const clientId = loan.clientId;
                close();
                openClientDetail(clientId);
              }}
            >
              Ver cliente
            </Button>
          ) : undefined
        }
        footer={
          <>
            {loan && (
              <Badge tone="neutral" className="modal-footer-badge">
                <Wallet size={12} /> {installmentStatus['paid']?.label}:{' '}
                {installments.filter((item) => item.status === 'paid').length}/{installments.length}
              </Badge>
            )}
            <Button variant="danger" onClick={close}>
              Cerrar
            </Button>
            {loan && isActive && hasPermission(PERMISSIONS.paymentsWrite) && (
              <Button variant="primary" onClick={() => setPaymentOpen(true)}>
                Registrar pago
              </Button>
            )}
          </>
        }
      >
        {query.isLoading && <LoadingBlock label="Cargando préstamo…" />}
        {query.isError && (
          <div className="alert alert-danger">
            <span>{errorMessage(query.error)}</span>
          </div>
        )}

        {loan && (
          <>
      <div className="loan-detail-head">
        <span className="loan-detail-client">
          <span className="loan-detail-label">Cliente:</span>
          <strong className="loan-detail-name">{loan.clientName}</strong>
        </span>
        <span className="loan-detail-code">{loan.code}</span>
      </div>
      <div className="summary-strip">
        <div className="stat">
          <span className="stat-label">Capital</span>
          <span className="stat-value">{money(loan.principalCents, loan.currency)}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Total a pagar</span>
          <span className="stat-value">{money(loan.totalToPayCents, loan.currency)}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Pagado</span>
          <span className="stat-value">{money(loan.metrics.paidCents, loan.currency)}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Pendiente</span>
          <span className="stat-value" style={{ color: 'var(--accent-ink)' }}>
            {money(loan.metrics.outstandingCents, loan.currency)}
          </span>
        </div>
        <div className="stat">
          <span className="stat-label">Vencido</span>
          <span className="stat-value" style={{ color: loan.metrics.overdueCents > 0 ? 'var(--danger)' : undefined }}>
            {money(loan.metrics.overdueCents, loan.currency)}
          </span>
        </div>
      </div>

      <div className="detail-grid detail-grid--loan">
        <div className="dashboard-stack">
          <section className="card card-table">
            <div className="card-header">
              <div>
                <div className="card-title">
                  Calendario de cuotas
                  <span className="card-subtitle">
                    {loan.installmentCount} cuotas {frequencyLabel[loan.frequency]?.toLowerCase() ?? ''} · Progreso{' '}
                    {loan.metrics.progressPercent}% ·{' '}
                    {plural(
                      installments.filter((item) => item.status === 'paid').length,
                      'cuota pagada',
                      'cuotas pagadas',
                    )}
                  </span>
                </div>
              </div>
              <StatusBadge map={loanStatus} value={loan.status} />
            </div>

            <div className="progress" style={{ marginBottom: 'var(--space-4)' }}>
              <span style={{ width: `${loan.metrics.progressPercent}%` }} />
            </div>

            <ScheduleTable currency={loan.currency} installments={installments} />
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <div className="card-title">
                  Pagos registrados
                  <span className="card-subtitle">{plural(payments.length, 'pago')} · trazabilidad completa</span>
                </div>
              </div>
            </div>

            {payments.length === 0 ? (
              <EmptyState
                icon={<Receipt size={20} />}
                title="Sin pagos"
                description="Aún no se ha registrado ningún pago para este préstamo."
              />
            ) : (
              <div className="table-wrap" style={{ border: 0 }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Monto</th>
                      <th>Método</th>
                      <th>Registró</th>
                      <th>Estado</th>
                      <th>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paymentsPage.pageItems.map((payment) => (
                      <tr key={payment.id}>
                        <td>{dateShort(payment.paidAt)}</td>
                        <td className="numeric cell-strong">{money(payment.amountCents, payment.currency)}</td>
                        <td>{paymentMethod[payment.method] ?? payment.method}</td>
                        <td className="text-xs">{payment.createdByName ?? '—'}</td>
                        <td>
                          <StatusBadge map={paymentStatus} value={payment.status} />
                        </td>
                        <td className="cell-actions">
                          <div className="row" style={{ gap: '0.45rem', justifyContent: 'center' }}>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="btn-info-text"
                              icon={<Eye size={14} />}
                              onClick={() => setDetailPayment(payment)}
                            >
                              Detalle
                            </Button>
                            {payment.status === 'confirmed' && hasPermission(PERMISSIONS.paymentsReverse) && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="btn-danger-text"
                                icon={<RefreshCcw size={14} />}
                                onClick={() => setReversePaymentId(payment.id)}
                              >
                                Revertir
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Pagination
                  page={paymentsPage.page}
                  totalPages={paymentsPage.totalPages}
                  total={paymentsPage.total}
                  pageSize={paymentsPage.pageSize}
                  onPageChange={paymentsPage.setPage}
                  onPageSizeChange={paymentsPage.setPageSize}
                  itemLabel="pagos"
                />
              </div>
            )}
          </section>
        </div>

        <div className="dashboard-stack">
          <div className="loan-detail-pair">
            <section className="card">
              <div className="card-header">
                <div className="card-title">Condiciones</div>
              </div>
              <div className="detail-meta">
                <div className="meta-row">
                  <span>Moneda</span>
                  <strong>{loan.currency}</strong>
                </div>
                <div className="meta-row">
                  <span>Tasa por período</span>
                  <strong>{percentFromBps(loan.interestRateBps)}</strong>
                </div>
                <div className="meta-row">
                  <span>Método</span>
                  <strong>{methodLabel[loan.amortizationMethod]}</strong>
                </div>
                <div className="meta-row">
                  <span>Frecuencia</span>
                  <strong>
                    {frequencyLabel[loan.frequency]}
                    {loan.frequency === 'custom' && loan.customDays ? ` (${loan.customDays} días)` : ''}
                  </strong>
                </div>
                <div className="meta-row">
                  <span>Intereses</span>
                  <strong>{money(loan.totalInterestCents, loan.currency)}</strong>
                </div>
                <div className="meta-row">
                  <span>Comisión</span>
                  <strong>{money(loan.totalFeeCents, loan.currency)}</strong>
                </div>
                <div className="meta-row">
                  <span>Mora diaria</span>
                  <strong>{percentFromBps(loan.lateFeeDailyBps)}</strong>
                </div>
                <div className="meta-row">
                  <span>Días de gracia</span>
                  <strong>{loan.graceDays}</strong>
                </div>
                <div className="meta-row">
                  <span>Próximo vencimiento</span>
                  <strong>{nextInstallment ? dateShort(nextInstallment.dueDate) : '—'}</strong>
                </div>
              </div>
            </section>

            <div className="dashboard-stack">
              {isActive && (
                <section className="card">
                  <div className="card-header">
                    <div className="card-title">Acciones</div>
                  </div>
                  <div className="stack" style={{ gap: '0.5rem' }}>
                    {hasPermission(PERMISSIONS.loansAdjust) && (
                      <Button
                        variant="secondary"
                        block
                        icon={<ArrowRightLeft size={15} />}
                        onClick={() => {
                          setAdjustForm({
                            installmentCount: String(loan.installmentCount),
                            ratePercent: (loan.interestRateBps / 100).toFixed(2),
                            firstDueDate: nextInstallment?.dueDate ?? loan.firstDueDate,
                            reason: '',
                          });
                          setAdjustOpen(true);
                        }}
                      >
                        Reestructurar saldo
                      </Button>
                    )}
                    {hasPermission(PERMISSIONS.loansCancel) && (
                      <Button variant="danger" block icon={<Ban size={15} />} onClick={() => setCancelOpen(true)}>
                        Cancelar préstamo
                      </Button>
                    )}
                  </div>
                  <p className="field-hint">
                    La reestructuración genera una nueva versión del calendario sobre el saldo insoluto y conserva el
                    historial de pagos.
                  </p>
                </section>
              )}

              {loan.notes && (
                <section className="card">
                  <div className="card-header">
                    <div className="card-title">Notas</div>
                  </div>
                  <p className="text-muted text-sm" style={{ whiteSpace: 'pre-wrap' }}>
                    {loan.notes}
                  </p>
                </section>
              )}

              {loan.metrics.overdueCount > 0 && (
                <div className="alert alert-danger">
                  <AlertTriangle size={17} />
                  <span>
                    {plural(loan.metrics.overdueCount, 'cuota vencida', 'cuotas vencidas')} por{' '}
                    {money(loan.metrics.overdueCents, loan.currency)}. Revisa la
                    agenda de cobros.
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

          {installments.some((item) => item.status === 'overdue') && (
            <p className="field-hint" style={{ marginTop: 'var(--space-3)' }}>
              Las cuotas vencidas acumulan mora diaria según las condiciones del préstamo.
            </p>
          )}

          </>
        )}
      </Modal>

      {loan && (
        <>
      <PaymentModal
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        onSaved={refresh}
        loanId={loan.id}
        loanLabel={loan.code}
        suggestedAmountCents={nextInstallment?.outstandingCents}
      />

      <Modal
        open={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        title="Reestructurar saldo insoluto"
        subtitle={`Préstamo ${loan.code} · pendiente ${money(loan.metrics.outstandingCents, loan.currency)}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAdjustOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={submitAdjust} loading={saving}>
              Generar nueva versión
            </Button>
          </>
        }
      >
        <div className="stack">
          <div className="alert alert-warning">
            <AlertTriangle size={16} />
            <span>
              Se crearán nuevas cuotas para el saldo pendiente. Las cuotas impagas anteriores quedarán como
              reestructuradas; los pagos se conservan.
            </span>
          </div>
          <div className="field-grid-3">
            <Input
              label="Nuevas cuotas"
              type="number"
              min={1}
              value={adjustForm.installmentCount}
              onChange={(event) => setAdjustForm({ ...adjustForm, installmentCount: event.target.value })}
            />
            <Input
              label="Tasa por período"
              inputMode="decimal"
              suffix="%"
              value={adjustForm.ratePercent}
              onChange={(event) => setAdjustForm({ ...adjustForm, ratePercent: event.target.value })}
            />
            <Input
              label="Primer vencimiento"
              type="date"
              value={adjustForm.firstDueDate}
              onChange={(event) => setAdjustForm({ ...adjustForm, firstDueDate: event.target.value })}
            />
          </div>
          <Textarea
            label="Motivo"
            required
            value={adjustForm.reason}
            onChange={(event) => setAdjustForm({ ...adjustForm, reason: event.target.value })}
            placeholder="Cliente solicitó ampliar plazo por dificultades temporales…"
          />
        </div>
      </Modal>

      <Modal
        open={Boolean(reversePaymentId)}
        onClose={() => {
          setReversePaymentId(null);
          setReason('');
        }}
        title="Revertir pago"
        subtitle="La reversión queda auditada con motivo y responsable."
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setReversePaymentId(null);
                setReason('');
              }}
            >
              Cerrar
            </Button>
            <Button variant="danger" onClick={reversePayment} loading={saving}>
              Revertir pago
            </Button>
          </>
        }
      >
        <div className="stack">
          <div className="alert alert-danger">
            <AlertTriangle size={16} />
            <span>
              Se restarán los montos aplicados de las cuotas y el préstamo volverá a estado activo si estaba liquidado.
            </span>
          </div>
          <Textarea
            label="Motivo de la reversión"
            required
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Pago registrado por error / cheque sin fondos…"
          />
        </div>
      </Modal>

      <Modal
        open={cancelOpen}
        onClose={() => {
          setCancelOpen(false);
          setReason('');
        }}
        title="Cancelar préstamo"
        subtitle="Solo se permite si no tiene pagos confirmados."
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setCancelOpen(false);
                setReason('');
              }}
            >
              Cerrar
            </Button>
            <Button variant="danger" onClick={submitCancel} loading={saving}>
              Cancelar préstamo
            </Button>
          </>
        }
      >
        <div className="stack">
          <Textarea
            label="Motivo"
            required
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Préstamo otorgado por duplicado…"
          />
        </div>
      </Modal>

      <Modal
        open={Boolean(detailPayment)}
        onClose={() => setDetailPayment(null)}
        title="Detalle del pago"
        subtitle={detailPayment ? `${detailPayment.loanCode} · ${detailPayment.clientName}` : undefined}
      >
        {detailPayment && (
          <div className="stack">
            <div className="detail-meta">
              <div className="meta-row">
                <span>Fecha</span>
                <strong>{dateShort(detailPayment.paidAt)}</strong>
              </div>
              <div className="meta-row">
                <span>Monto</span>
                <strong>{money(detailPayment.amountCents, detailPayment.currency)}</strong>
              </div>
              <div className="meta-row">
                <span>Método</span>
                <strong>{paymentMethod[detailPayment.method]}</strong>
              </div>
              <div className="meta-row">
                <span>Referencia</span>
                <strong>{detailPayment.reference ?? '—'}</strong>
              </div>
              <div className="meta-row">
                <span>Estado</span>
                <strong>
                  <StatusBadge map={paymentStatus} value={detailPayment.status} />
                </strong>
              </div>
            </div>

            {detailPayment.allocations.length === 0 ? (
              <p className="field-hint">
                Abre el pago desde la lista de Pagos para ver la distribución completa por cuota.
              </p>
            ) : (
              <div className="table-wrap" style={{ border: 0 }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Cuota</th>
                      <th>Mora</th>
                      <th>Interés</th>
                      <th>Capital</th>
                      <th>Comisión</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allocationsPage.pageItems.map((allocation, index) => (
                      <tr key={`${allocation.installmentId}-${index}`}>
                        <td>#{allocation.installmentNumber || '—'}</td>
                        <td className="numeric">{money(allocation.lateFeeCents, detailPayment.currency)}</td>
                        <td className="numeric">{money(allocation.interestCents, detailPayment.currency)}</td>
                        <td className="numeric">{money(allocation.principalCents, detailPayment.currency)}</td>
                        <td className="numeric">{money(allocation.feeCents, detailPayment.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Pagination
                  page={allocationsPage.page}
                  totalPages={allocationsPage.totalPages}
                  total={allocationsPage.total}
                  pageSize={allocationsPage.pageSize}
                  onPageChange={allocationsPage.setPage}
                  onPageSizeChange={allocationsPage.setPageSize}
                  itemLabel="cuotas"
                />
              </div>
            )}
          </div>
        )}
      </Modal>

        </>
      )}
    </>
  );
}

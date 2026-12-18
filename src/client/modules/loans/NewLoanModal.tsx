import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Calculator, Check, Wallet } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Field';
import { LoadingBlock } from '../../components/ui/EmptyState';
import { ScheduleTable } from '../../components/tables/ScheduleTable';
import { LoanFormFields } from './LoanFormFields';
import { buildLoanPayload, defaultLoanForm, previewLoan, type LoanFormValues } from './loan-form';
import { api, buildQuery, errorMessage } from '../../lib/api';
import { money, currencyLabel } from '../../lib/format';
import { createUuid } from '../../lib/ids';
import { useLoanDetailModal } from './LoanDetailModal';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../components/ui/Toasts';
import type { ClientSummary, Paginated } from '@shared/types';

export const NewLoanModalContext = createContext<{ openNewLoan: (clientId?: string) => void } | null>(null);

export function useNewLoanModal(): { openNewLoan: (clientId?: string) => void } {
  const context = useContext(NewLoanModalContext);
  if (!context) throw new Error('useNewLoanModal debe usarse dentro de NewLoanModalProvider');
  return context;
}

interface NewLoanModalProps {
  open: boolean;
  clientId?: string;
  onClose: () => void;
}

/** Crear préstamo en modal: datos + vista previa del calendario con el diseño de tarjetas. */
export function NewLoanModal({ open, clientId: preselectedClient, onClose }: NewLoanModalProps) {
  const { activeMembership } = useAuth();
  const currency = activeMembership?.currency ?? 'NIO';
  const toast = useToast();
  const queryClient = useQueryClient();
  const { openLoanDetail } = useLoanDetailModal();
  const [values, setValues] = useState<LoanFormValues>(() => defaultLoanForm(currency));
  const [clientId, setClientId] = useState(preselectedClient ?? '');
  const [idempotencyKey, setIdempotencyKey] = useState(() => createUuid());
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const clientsQuery = useQuery({
    queryKey: ['clients-select'],
    queryFn: () => api.get<Paginated<ClientSummary>>(`/api/clients${buildQuery({ page: 1, pageSize: 100, eligible: '1' })}`),
    enabled: open,
  });

  const orgPreferencesQuery = useQuery({
    queryKey: ['org-current'],
    queryFn: () =>
      api.get<{ preferences?: { defaultLateFeeDailyBps?: number; defaultGraceDays?: number } }>(
        '/api/organizations/current',
      ),
    enabled: open,
    staleTime: 60_000,
  });
  const orgLoanDefaults = useMemo(
    () => ({
      lateFeeDailyBps: orgPreferencesQuery.data?.preferences?.defaultLateFeeDailyBps,
      graceDays: orgPreferencesQuery.data?.preferences?.defaultGraceDays,
    }),
    [orgPreferencesQuery.data],
  );

  useEffect(() => {
    if (!open) return;
    setValues(defaultLoanForm(currency, orgLoanDefaults));
    setClientId(preselectedClient ?? '');
    setIdempotencyKey(createUuid());
    setErrors({});
    setSubmitting(false);
  }, [open, preselectedClient, currency, orgLoanDefaults]);

  useEffect(() => {
    if (!open || preselectedClient) return;
    const items = clientsQuery.data?.items;
    if (items?.length === 1) setClientId(items[0]?.id ?? '');
  }, [open, preselectedClient, clientsQuery.data]);

  const preview = useMemo(() => previewLoan(values), [values]);

  const submit = async () => {
    const nextErrors: Record<string, string> = {};
    if (!clientId) nextErrors.clientId = 'Selecciona el cliente';
    if (!preview.schedule) nextErrors.principal = preview.error ?? 'Revisa los datos del préstamo';
    if (values.firstDueDate < values.disbursementDate) nextErrors.firstDueDate = 'No puede vencer antes del desembolso';

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const payload = { ...buildLoanPayload(values, clientId, currency), idempotencyKey };
      const response = await api.post<{ loanId: string }>('/api/loans', payload);
      toast.success('Préstamo creado con su calendario de cuotas.');
      void queryClient.invalidateQueries();
      onClose();
      openLoanDetail(response.loanId);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const clients = clientsQuery.data?.items ?? [];
  const selectedClient = clients.find((client) => client.id === clientId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nuevo préstamo"
      size="xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            onClick={() => void submit()}
            loading={submitting}
            disabled={!preview.schedule || clients.length === 0}
            icon={<Check size={16} />}
          >
            Crear préstamo y generar calendario
          </Button>
        </>
      }
    >
      {clientsQuery.isLoading ? (
        <LoadingBlock label="Cargando clientes…" />
      ) : clientsQuery.isError ? (
        <div className="alert alert-danger">{errorMessage(clientsQuery.error)}</div>
      ) : clients.length === 0 ? (
        <div className="alert alert-warning">
          <AlertTriangle size={17} />
          <span>
            Necesitas registrar al menos un cliente disponible para crear un préstamo.{' '}
            <Link to="/app/clientes?action=new" className="link" onClick={onClose}>
              Registrar cliente
            </Link>
          </span>
        </div>
      ) : (
        <form
          className="stack client-form client-form--dense"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          noValidate
        >
          <section className="client-detail-card">
            <div className="client-detail-card-head">
              <h3 className="client-detail-title">
                <Wallet size={14} /> Datos del préstamo
              </h3>
              <span className="card-heading-meta">Moneda: {currencyLabel(currency)}</span>
            </div>
            <div className="stack loan-form-grid">
              <Select
                label="Cliente"
                required
                value={clientId}
                error={errors.clientId}
                onChange={(event) => setClientId(event.target.value)}
                options={[
                  { value: '', label: 'Selecciona un cliente…' },
                  ...clients.map((client) => ({
                    value: client.id,
                    label: `${client.fullName} · ${client.code}`,
                  })),
                ]}
                hint={
                  selectedClient
                    ? `Saldo actual: ${money(selectedClient.stats?.outstandingCents ?? 0, currency)}`
                    : undefined
                }
              />

              <LoanFormFields values={values} onChange={setValues} errors={errors} dense />

              <Input
                label="Notas del préstamo"
                value={values.notes}
                onChange={(event) => setValues({ ...values, notes: event.target.value })}
                placeholder="Destino del crédito, acuerdos especiales…"
              />
            </div>
          </section>

          <section className="client-detail-card">
            <h3 className="client-detail-title">
              <Calculator size={14} /> Vista previa del calendario
            </h3>

            {preview.error ? (
              <div className="alert alert-warning">
                <AlertTriangle size={16} />
                <span>{preview.error}</span>
              </div>
            ) : preview.schedule ? (
              <>
                <div className="totals-panel">
                  <div className="totals-grid">
                    <div className="stat total-tile total-tile--accent">
                      <span className="stat-label">Capital</span>
                      <span className="stat-value text-lg">
                        {money(preview.schedule.totalPrincipalCents, currency)}
                      </span>
                    </div>
                    <div className="stat total-tile total-tile--info">
                      <span className="stat-label">Intereses</span>
                      <span className="stat-value text-lg">
                        {money(preview.schedule.totalInterestCents, currency)}
                      </span>
                    </div>
                    <div className="stat total-tile total-tile--success">
                      <span className="stat-label">Total a pagar</span>
                      <span className="stat-value text-lg">
                        {money(preview.schedule.totalToPayCents, currency)}
                      </span>
                    </div>
                  </div>
                </div>

                <ScheduleTable
                  currency={currency}
                  installments={preview.schedule.installments.map((installment) => ({
                    id: String(installment.number),
                    number: installment.number,
                    dueDate: installment.dueDate,
                    principalCents: installment.principalCents,
                    interestCents: installment.interestCents,
                    feeCents: installment.feeCents,
                    totalCents: installment.totalCents,
                    status: 'pending' as const,
                    outstandingCents: installment.totalCents,
                    paidLateFeeCents: 0,
                  }))}
                />
              </>
            ) : (
              <p className="field-hint">Completa los datos para ver el calendario.</p>
            )}
          </section>

          <button type="submit" className="visually-hidden" tabIndex={-1} aria-hidden="true" />
        </form>
      )}
    </Modal>
  );
}

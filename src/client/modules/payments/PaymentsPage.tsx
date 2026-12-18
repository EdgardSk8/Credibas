import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeDollarSign, Download, Eye, Layers, RefreshCcw, Search, StickyNote, User } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { ColumnSelector } from '../../components/ui/ColumnSelector';
import { Input, Textarea } from '../../components/ui/Field';
import { StatusBadge } from '../../components/ui/Badge';
import { EmptyState, TableSkeleton } from '../../components/ui/EmptyState';
import { Pagination } from '../../components/ui/Pagination';
import { TABLE_PAGE_SIZE, usePagination } from '../../hooks/usePagination';
import { Modal } from '../../components/ui/Modal';
import { PaymentModal } from './PaymentModal';
import { useClientDetailModal } from '../clients/ClientDetailModal';
import { api, buildQuery, errorMessage } from '../../lib/api';
import { dateShort, money } from '../../lib/format';
import { paymentMethod, paymentStatus } from '../../lib/status';
import { useAuth } from '../../hooks/useAuth';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useHiddenColumns } from '../../hooks/useHiddenColumns';
import { useToast } from '../../components/ui/Toasts';
import { PERMISSIONS } from '@shared/rbac';
import type { Paginated, PaymentSummary } from '@shared/types';

interface PaymentDetailResponse {
  payment: PaymentSummary;
}

const PAYMENT_COLUMNS = [
  { key: 'paidAt', label: 'Fecha' },
  { key: 'clientName', label: 'Cliente' },
  { key: 'loanCode', label: 'Préstamo' },
  { key: 'amount', label: 'Monto' },
  { key: 'method', label: 'Método' },
  { key: 'createdByName', label: 'Registró' },
  { key: 'status', label: 'Estado' },
] as const;

const HIDDEN_COLUMNS_KEY = 'credibas.payments.hiddenColumns';

/** Tarjeta reutilizable con la información del usuario y del pago. */
function PaymentUserInfoCard({
  payment,
  onOpenUser,
}: {
  payment: PaymentSummary;
  onOpenUser: () => void;
}) {
  return (
    <section className="client-detail-card">
      <div className="client-detail-card-head">
        <h3 className="client-detail-title">
          <User size={14} /> Información del usuario
        </h3>
        <Button
          variant="ghost"
          size="sm"
          className="btn-badge"
          icon={<User size={14} />}
          onClick={onOpenUser}
        >
          Ver usuario
        </Button>
      </div>
      <dl className="client-detail-meta">
        <div>
          <dt>Préstamo</dt>
          <dd>{payment.loanCode}</dd>
        </div>
        <div>
          <dt>Usuario</dt>
          <dd>{payment.clientName}</dd>
        </div>
        <div>
          <dt>Dirección</dt>
          <dd>{payment.clientAddress || '—'}</dd>
        </div>
        <div>
          <dt>Cobrado por</dt>
          <dd>{payment.createdByName || '—'}</dd>
        </div>
      </dl>
    </section>
  );
}

/** Filas de la distribución del pago (cuotas afectadas). */
function PaymentAllocationRows({
  payment,
  allocations,
}: {
  payment: PaymentSummary;
  allocations: PaymentSummary['allocations'];
}) {
  return (
    <>
      {allocations.map((allocation, index) => (
        <tr key={`${allocation.installmentId}-${index}`}>
          <td>#{allocation.installmentNumber || '—'}</td>
          <td className="numeric">{money(allocation.lateFeeCents, payment.currency)}</td>
          <td className="numeric">{money(allocation.interestCents, payment.currency)}</td>
          <td className="numeric">{money(allocation.principalCents, payment.currency)}</td>
          <td className="numeric">{money(allocation.feeCents, payment.currency)}</td>
        </tr>
      ))}
    </>
  );
}

export function PaymentsPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { openClientDetail } = useClientDetailModal();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState('');
  const [method, setMethod] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(TABLE_PAGE_SIZE);
  const [newOpen, setNewOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [reverseId, setReverseId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const { hidden: hiddenColumns, isVisible: showColumn, toggle: toggleColumn, reset: resetColumns } =
    useHiddenColumns(HIDDEN_COLUMNS_KEY, PAYMENT_COLUMNS);
  const debouncedSearch = useDebouncedValue(search);

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setNewOpen(true);
      searchParams.delete('action');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const query = useQuery({
    queryKey: ['payments', debouncedSearch, method, status, from, to, page, pageSize],
    queryFn: () =>
      api.get<Paginated<PaymentSummary>>(
        `/api/payments${buildQuery({
          search: debouncedSearch,
          method: method || undefined,
          status: status || undefined,
          from: from || undefined,
          to: to || undefined,
          page,
          pageSize,
        })}`,
      ),
  });

  const detailQuery = useQuery({
    queryKey: ['payment', detailId],
    queryFn: () => api.get<PaymentDetailResponse>(`/api/payments/${detailId}`),
    enabled: Boolean(detailId),
  });

  const reverseQuery = useQuery({
    queryKey: ['payment', reverseId],
    queryFn: () => api.get<PaymentDetailResponse>(`/api/payments/${reverseId}`),
    enabled: Boolean(reverseId),
  });

  const reversePayment = reverseQuery.data?.payment;

  const allocationsPage = usePagination(detailQuery.data?.payment?.allocations ?? []);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['payments'] });
    void queryClient.invalidateQueries({ queryKey: ['loan'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const reverse = async () => {
    if (!reverseId) return;
    if (reason.trim().length < 10) {
      toast.error('Describe el motivo (mínimo 10 caracteres).');
      return;
    }
    setSaving(true);
    try {
      await api.post(`/api/payments/${reverseId}/reverse`, { reason: reason.trim() });
      toast.success('Pago revertido y auditado.');
      setReverseId(null);
      setReason('');
      refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const detailPayment = detailQuery.data?.payment;

  return (
    <>
      <div className="toolbar toolbar--records toolbar--payments">
        <div className="search">
          <Search size={15} />
          <Input
            placeholder="Buscar por cliente, préstamo o referencia"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            aria-label="Buscar pagos"
          />
        </div>
        <select className="select" value={method} onChange={(event) => { setMethod(event.target.value); setPage(1); }} aria-label="Método">
          <option value="">Todos los métodos</option>
          <option value="cash">Efectivo</option>
          <option value="transfer">Transferencia</option>
          <option value="card">Tarjeta</option>
          <option value="other">Otro</option>
        </select>
        <select className="select" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} aria-label="Estado">
          <option value="">Todos los estados</option>
          <option value="confirmed">Pagados</option>
          <option value="reversed">Anulados</option>
        </select>
        <Input
          type="date"
          value={from}
          onChange={(event) => { setFrom(event.target.value); setPage(1); }}
          placeholder="día/mes/año"
          title="Día/Mes/Año"
          aria-label="Fecha de inicio"
        />
        <Input
          type="date"
          value={to}
          onChange={(event) => { setTo(event.target.value); setPage(1); }}
          placeholder="día/mes/año"
          title="Día/Mes/Año"
          aria-label="Fecha de fin"
        />
        <div className="toolbar-end">
          <ColumnSelector
            columns={PAYMENT_COLUMNS}
            hidden={hiddenColumns}
            onToggle={toggleColumn}
            onReset={resetColumns}
          />
          {hasPermission(PERMISSIONS.reportsExport) && (
            <Button
              variant="secondary"
              icon={<Download size={16} />}
              onClick={() => {
                window.location.href = '/api/payments/export.xlsx';
              }}
            >
              Exportar a Excel
            </Button>
          )}
          {hasPermission(PERMISSIONS.paymentsWrite) && (
            <Button variant="primary" icon={<BadgeDollarSign size={16} />} onClick={() => setNewOpen(true)}>
              Registrar pago
            </Button>
          )}
        </div>
      </div>

      <div className="table-wrap">
        {query.isLoading ? (
          <TableSkeleton />
        ) : query.isError ? (
          <div className="alert alert-danger" style={{ margin: '1rem' }}>
            <span>{errorMessage(query.error)}</span>
          </div>
        ) : query.data && query.data.items.length > 0 ? (
          <>
            <table className="table">
              <thead>
                <tr>
                  {showColumn('paidAt') && <th className="cell-center">Fecha</th>}
                  {showColumn('clientName') && <th>Cliente</th>}
                  {showColumn('loanCode') && <th>Préstamo</th>}
                  {showColumn('amount') && <th>Monto</th>}
                  {showColumn('method') && <th>Método</th>}
                  {showColumn('createdByName') && <th>Registró</th>}
                  {showColumn('status') && <th className="cell-center">Estado</th>}
                  <th className="cell-center">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((payment) => (
                  <tr key={payment.id}>
                    {showColumn('paidAt') && <td className="cell-center numeric">{dateShort(payment.paidAt)}</td>}
                    {showColumn('clientName') && <td className="cell-strong">{payment.clientName}</td>}
                    {showColumn('loanCode') && (
                      <td className="mono text-xs">
                        {payment.loanCode}
                      </td>
                    )}
                    {showColumn('amount') && (
                      <td className="numeric cell-strong">{money(payment.amountCents, payment.currency)}</td>
                    )}
                    {showColumn('method') && <td>{paymentMethod[payment.method]}</td>}
                    {showColumn('createdByName') && (
                      <td className="text-xs">{payment.createdByName ?? '—'}</td>
                    )}
                    {showColumn('status') && (
                      <td className="cell-center">
                        <StatusBadge map={paymentStatus} value={payment.status} />
                      </td>
                    )}
                    <td className="cell-actions cell-center">
                      <div className="row" style={{ gap: '0.3rem', justifyContent: 'center' }}>
                        <button
                          type="button"
                          className="icon-button"
                          aria-label="Detalle"
                          title="Detalle"
                          onClick={() => setDetailId(payment.id)}
                        >
                          <Eye size={15} />
                        </button>
                        {payment.status === 'confirmed' && hasPermission(PERMISSIONS.paymentsReverse) && (
                          <button
                            type="button"
                            className="icon-button icon-button-danger"
                            aria-label="Revertir"
                            title="Revertir"
                            onClick={() => setReverseId(payment.id)}
                          >
                            <RefreshCcw size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination
              page={query.data.page}
              totalPages={query.data.totalPages}
              total={query.data.total}
              pageSize={query.data.pageSize}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
              itemLabel="pagos"
            />
          </>
        ) : (
          <EmptyState
            icon={<BadgeDollarSign size={20} />}
            title="Sin pagos con estos filtros"
            description="Registra un pago o ajusta el rango de fechas."
            action={
              hasPermission(PERMISSIONS.paymentsWrite) ? (
                <Button variant="primary" onClick={() => setNewOpen(true)}>
                  Registrar pago
                </Button>
              ) : undefined
            }
          />
        )}
      </div>

      <PaymentModal open={newOpen} onClose={() => setNewOpen(false)} onSaved={refresh} />

      <Modal open={Boolean(detailId)} onClose={() => setDetailId(null)} title="Detalle del pago" size="xl">
        {detailQuery.isLoading || !detailPayment ? (
          <p className="field-hint">Cargando detalle…</p>
        ) : (
          <div className="client-detail">
            <PaymentUserInfoCard
              payment={detailPayment}
              onOpenUser={() => {
                setDetailId(null);
                openClientDetail(detailPayment.clientId);
              }}
            />

            <section className="client-detail-card">
              <h3 className="client-detail-title">
                <BadgeDollarSign size={14} /> Resumen del pago
              </h3>
              <div className="totals-grid">
                <div className="stat total-tile total-tile--accent">
                  <span className="stat-label">Monto</span>
                  <span className="stat-value text-lg">
                    {money(detailPayment.amountCents, detailPayment.currency)}
                  </span>
                </div>
                <div className="stat total-tile total-tile--info">
                  <span className="stat-label">Método</span>
                  <span className="stat-value text-lg">
                    {paymentMethod[detailPayment.method]}
                  </span>
                </div>
                <div className="stat total-tile total-tile--neutral">
                  <span className="stat-label">Fecha</span>
                  <span className="stat-value text-lg">
                    {dateShort(detailPayment.paidAt)}
                  </span>
                </div>
                <div
                  className={`stat total-tile total-tile--${
                    detailPayment.status === 'confirmed' ? 'success' : 'danger'
                  }`}
                >
                  <span className="stat-label">Estado</span>
                  <span className="stat-value text-lg">
                    <StatusBadge map={paymentStatus} value={detailPayment.status} />
                  </span>
                </div>
              </div>
            </section>

            <section className="client-detail-card">
              <h3 className="client-detail-title">
                <Layers size={14} /> Distribución del pago
              </h3>
              <div className="table-wrap table-wrap--plain">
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
                    <PaymentAllocationRows payment={detailPayment} allocations={allocationsPage.pageItems} />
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
            </section>

            <section className="client-detail-card">
              <h3 className="client-detail-title">
                <StickyNote size={14} /> Notas y referencia
              </h3>
              {detailPayment.notes || detailPayment.reference || detailPayment.referenceImageUrl ? (
                <dl className="client-detail-meta">
                  {detailPayment.notes && (
                    <div>
                      <dt>Notas</dt>
                      <dd>{detailPayment.notes}</dd>
                    </div>
                  )}
                  {detailPayment.reference && (
                    <div>
                      <dt>Referencia</dt>
                      <dd>{detailPayment.reference}</dd>
                    </div>
                  )}
                  {detailPayment.referenceImageUrl && (
                    <div>
                      <dt>Comprobante</dt>
                      <dd>
                        <a
                          className="payment-receipt-link"
                          href={detailPayment.referenceImageUrl}
                          target="_blank"
                          rel="noreferrer"
                          title="Abrir imagen del comprobante"
                        >
                          <img
                            className="payment-receipt-thumb"
                            src={detailPayment.referenceImageUrl}
                            alt="Comprobante del pago"
                            loading="lazy"
                          />
                        </a>
                      </dd>
                    </div>
                  )}
                </dl>
              ) : (
                <p className="field-hint">Sin notas ni referencia.</p>
              )}
            </section>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(reverseId)}
        onClose={() => {
          setReverseId(null);
          setReason('');
        }}
        title="Revertir pago"
        subtitle="Se restará de las cuotas y quedará registrado en auditoría."
        size="xl"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setReverseId(null);
                setReason('');
              }}
            >
              Cerrar
            </Button>
            <Button variant="danger" onClick={reverse} loading={saving} disabled={!reversePayment}>
              Revertir
            </Button>
          </>
        }
      >
        {reverseQuery.isLoading || !reversePayment ? (
          <p className="field-hint">Cargando pago…</p>
        ) : (
          <div className="client-detail">
            <PaymentUserInfoCard
              payment={reversePayment}
              onOpenUser={() => {
                setReverseId(null);
                setReason('');
                openClientDetail(reversePayment.clientId);
              }}
            />

            <section className="client-detail-card">
              <div className="client-detail-card-head">
                <h3 className="client-detail-title">
                  <Layers size={14} /> Cuotas a revertir
                </h3>
                <span className="card-heading-meta">
                  {reversePayment.allocations.length}{' '}
                  {reversePayment.allocations.length === 1 ? 'cuota' : 'cuotas'} ·{' '}
                  {money(reversePayment.amountCents, reversePayment.currency)}
                </span>
              </div>
              {reversePayment.allocations.length === 0 ? (
                <p className="field-hint">Este pago no tiene cuotas asignadas.</p>
              ) : (
                <div className="table-wrap table-wrap--plain">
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
                      <PaymentAllocationRows
                        payment={reversePayment}
                        allocations={reversePayment.allocations}
                      />
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="client-detail-card">
              <h3 className="client-detail-title">
                <StickyNote size={14} /> Motivo de la reversión
              </h3>
              <Textarea
                aria-label="Motivo"
                required
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Pago duplicado, cheque sin fondos…"
              />
            </section>
          </div>
        )}
      </Modal>
    </>
  );
}

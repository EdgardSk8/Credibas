import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeDollarSign, Download, Eye, RefreshCcw, Search } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { ColumnSelector } from '../../components/ui/ColumnSelector';
import { Input, Textarea } from '../../components/ui/Field';
import { StatusBadge } from '../../components/ui/Badge';
import { EmptyState, TableSkeleton } from '../../components/ui/EmptyState';
import { Pagination } from '../../components/ui/Pagination';
import { TABLE_PAGE_SIZE, usePagination } from '../../hooks/usePagination';
import { Modal } from '../../components/ui/Modal';
import { PaymentModal } from './PaymentModal';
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

export function PaymentsPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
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
      <div className="toolbar toolbar--payments">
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
                  {showColumn('paidAt') && <th>Fecha</th>}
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
                    {showColumn('paidAt') && <td>{dateShort(payment.paidAt)}</td>}
                    {showColumn('clientName') && <td className="cell-strong">{payment.clientName}</td>}
                    {showColumn('loanCode') && (
                      <td className="mono" style={{ fontSize: 12 }}>
                        {payment.loanCode}
                      </td>
                    )}
                    {showColumn('amount') && (
                      <td className="numeric cell-strong">{money(payment.amountCents, payment.currency)}</td>
                    )}
                    {showColumn('method') && <td>{paymentMethod[payment.method]}</td>}
                    {showColumn('createdByName') && (
                      <td style={{ fontSize: 12 }}>{payment.createdByName ?? '—'}</td>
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

      <Modal
        open={Boolean(detailId)}
        onClose={() => setDetailId(null)}
        title="Detalle del pago"
        subtitle={detailPayment ? `${detailPayment.loanCode} · ${detailPayment.clientName}` : undefined}
        size="lg"
      >
        {detailQuery.isLoading || !detailPayment ? (
          <p className="field-hint">Cargando detalle…</p>
        ) : (
          <div className="stack">
            <div className="summary-strip" style={{ marginBottom: 0 }}>
              <div className="stat">
                <span className="stat-label">Monto</span>
                <span className="stat-value" style={{ fontSize: '1.1rem' }}>
                  {money(detailPayment.amountCents, detailPayment.currency)}
                </span>
              </div>
              <div className="stat">
                <span className="stat-label">Método</span>
                <span className="stat-value" style={{ fontSize: '1.1rem' }}>
                  {paymentMethod[detailPayment.method]}
                </span>
              </div>
              <div className="stat">
                <span className="stat-label">Fecha</span>
                <span className="stat-value" style={{ fontSize: '1.1rem' }}>
                  {dateShort(detailPayment.paidAt)}
                </span>
              </div>
              <div className="stat">
                <span className="stat-label">Estado</span>
                <span className="stat-value" style={{ fontSize: '1.1rem' }}>
                  <StatusBadge map={paymentStatus} value={detailPayment.status} />
                </span>
              </div>
            </div>

            <div className="table-wrap" style={{ border: 0 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Cuota</th>
                    <th className="text-right">Mora</th>
                    <th className="text-right">Interés</th>
                    <th className="text-right">Capital</th>
                    <th className="text-right">Comisión</th>
                  </tr>
                </thead>
                <tbody>
                  {allocationsPage.pageItems.map((allocation, index) => (
                    <tr key={`${allocation.installmentId}-${index}`}>
                      <td>#{allocation.installmentNumber || '—'}</td>
                      <td className="text-right numeric">{money(allocation.lateFeeCents, detailPayment.currency)}</td>
                      <td className="text-right numeric">{money(allocation.interestCents, detailPayment.currency)}</td>
                      <td className="text-right numeric">{money(allocation.principalCents, detailPayment.currency)}</td>
                      <td className="text-right numeric">{money(allocation.feeCents, detailPayment.currency)}</td>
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

            {detailPayment.notes && <p className="field-hint">Notas: {detailPayment.notes}</p>}
            {detailPayment.reference && <p className="field-hint">Referencia: {detailPayment.reference}</p>}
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
            <Button variant="danger" onClick={reverse} loading={saving}>
              Revertir
            </Button>
          </>
        }
      >
        <Textarea
          label="Motivo"
          required
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Pago duplicado, cheque sin fondos…"
        />
      </Modal>
    </>
  );
}

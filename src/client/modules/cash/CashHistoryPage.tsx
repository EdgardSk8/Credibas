import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownLeft, Eye, Landmark, List } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { ColumnSelector } from '../../components/ui/ColumnSelector';
import { EmptyState, LoadingBlock } from '../../components/ui/EmptyState';
import { Pagination } from '../../components/ui/Pagination';
import { usePagination } from '../../hooks/usePagination';
import { useHiddenColumns } from '../../hooks/useHiddenColumns';
import { useAuth } from '../../hooks/useAuth';
import { api } from '../../lib/api';
import { cashCategory, paymentMethod } from '../../lib/status';
import { dateTime, money } from '../../lib/format';
import type { CashMovementSummary, CashRegisterSummary } from '@shared/types';
import { CashDetailModal } from './CashDetailModal';

const HISTORY_COLUMNS = [
  { key: 'openedBy', label: 'Cobrador' },
  { key: 'openedAt', label: 'Apertura' },
  { key: 'closedAt', label: 'Caja cerrada' },
  { key: 'closedBy', label: 'Cerró' },
  { key: 'arquedAt', label: 'Arqueo' },
  { key: 'arquedBy', label: 'Arqueó' },
  { key: 'openingBalance', label: 'Saldo de apertura' },
  { key: 'expectedBalance', label: 'Esperado' },
  { key: 'countedBalance', label: 'Contado' },
  { key: 'difference', label: 'Diferencia' },
  { key: 'status', label: 'Estado' },
] as const;

const MOVEMENT_COLUMNS = [
  { key: 'time', label: 'Hora' },
  { key: 'type', label: 'Tipo' },
  { key: 'category', label: 'Categoría' },
  { key: 'client', label: 'Cliente' },
  { key: 'loan', label: 'Préstamo' },
  { key: 'method', label: 'Método' },
  { key: 'description', label: 'Descripción' },
  { key: 'reference', label: 'Referencia' },
  { key: 'amount', label: 'Monto' },
  { key: 'createdBy', label: 'Registró' },
] as const;

const HISTORY_HIDDEN_COLUMNS_KEY = 'credibas.cash.historyHiddenColumns';
const MOVEMENT_HIDDEN_COLUMNS_KEY = 'credibas.cash.historyMovementHiddenColumns';

export function CashHistoryPage() {
  const { activeMembership } = useAuth();
  const currency = activeMembership?.currency ?? 'NIO';
  const {
    hidden: hiddenHistoryColumns,
    isVisible: showHistoryColumn,
    toggle: toggleHistoryColumn,
    reset: resetHistoryColumns,
  } = useHiddenColumns(HISTORY_HIDDEN_COLUMNS_KEY, HISTORY_COLUMNS);
  const {
    hidden: hiddenMovementColumns,
    isVisible: showMovementColumn,
    toggle: toggleMovementColumn,
    reset: resetMovementColumns,
  } = useHiddenColumns(MOVEMENT_HIDDEN_COLUMNS_KEY, MOVEMENT_COLUMNS);

  const [selectedRegisterId, setSelectedRegisterId] = useState<string | null>(null);
  const [detailRegisterId, setDetailRegisterId] = useState<string | null>(null);

  const historyQuery = useQuery({
    queryKey: ['cash-registers'],
    queryFn: () => api.get<{ items: CashRegisterSummary[] }>('/api/cash/registers?limit=200'),
  });

  const registers = historyQuery.data?.items ?? [];
  const selectedRegister =
    registers.find((item) => item.id === selectedRegisterId) ?? registers[0] ?? null;
  const historyPage = usePagination(registers);

  const movementsQuery = useQuery({
    queryKey: ['cash-movements', selectedRegister?.id],
    queryFn: () =>
      api.get<{ items: CashMovementSummary[] }>(`/api/cash/registers/${selectedRegister?.id}/movements`),
    enabled: Boolean(selectedRegister?.id),
  });
  const movementsPage = usePagination(movementsQuery.data?.items ?? []);

  if (historyQuery.isLoading) return <LoadingBlock label="Cargando historial de cajas…" />;

  return (
    <>
      <div className="cash-history-grid">
        <section className="card card-table">
          <div className="card-header">
            <div>
              <div className="card-title">Historial de cajas</div>
              <div className="card-subtitle">Aperturas, cierres y diferencias de arqueo por cobrador.</div>
            </div>
            <ColumnSelector
              columns={HISTORY_COLUMNS}
              hidden={hiddenHistoryColumns}
              onToggle={toggleHistoryColumn}
              onReset={resetHistoryColumns}
            />
          </div>

          <div className="table-wrap">
            {registers.length === 0 ? (
              <EmptyState
                icon={<Landmark size={20} />}
                title="Aún no hay cajas registradas"
                description="El historial de aperturas y cierres aparecerá aquí."
              />
            ) : (
              <>
                <table className="table">
                  <thead>
                    <tr>
                      {showHistoryColumn('openedBy') && <th>Cobrador</th>}
                      {showHistoryColumn('openedAt') && <th>Apertura</th>}
                      {showHistoryColumn('closedAt') && <th>Caja cerrada</th>}
                      {showHistoryColumn('closedBy') && <th>Cerró</th>}
                      {showHistoryColumn('arquedAt') && <th>Arqueo</th>}
                      {showHistoryColumn('arquedBy') && <th>Arqueó</th>}
                      {showHistoryColumn('openingBalance') && <th>Saldo inicial</th>}
                      {showHistoryColumn('expectedBalance') && <th>Esperado</th>}
                      {showHistoryColumn('countedBalance') && <th>Contado</th>}
                      {showHistoryColumn('difference') && <th>Diferencia</th>}
                      {showHistoryColumn('status') && <th>Estado</th>}
                      <th>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyPage.pageItems.map((item) => {
                      const statusLabel = item.status === 'open' ? 'Abierta' : item.arquedAt ? 'Arqueada' : 'Cerrada';
                      const statusTone = item.status === 'open' ? 'accent' : item.arquedAt ? 'success' : 'warning';
                      return (
                        <tr key={item.id}>
                          {showHistoryColumn('openedBy') && <td className="cell-strong">{item.openedByName}</td>}
                          {showHistoryColumn('openedAt') && <td>{dateTime(item.openedAt)}</td>}
                          {showHistoryColumn('closedAt') && <td>{item.closedAt ? dateTime(item.closedAt) : '—'}</td>}
                          {showHistoryColumn('closedBy') && <td>{item.closedByName ?? '—'}</td>}
                          {showHistoryColumn('arquedAt') && <td>{item.arquedAt ? dateTime(item.arquedAt) : '—'}</td>}
                          {showHistoryColumn('arquedBy') && <td>{item.arquedByName ?? '—'}</td>}
                          {showHistoryColumn('openingBalance') && (
                            <td className="numeric">{money(item.openingBalanceCents, currency)}</td>
                          )}
                          {showHistoryColumn('expectedBalance') && (
                            <td
                              className={`numeric${
                                item.expectedBalanceCents !== null &&
                                (item.differenceCents === null || item.differenceCents === 0)
                                  ? ' text-success'
                                  : ''
                              }`}
                            >
                              {item.expectedBalanceCents !== null ? money(item.expectedBalanceCents, currency) : '—'}
                            </td>
                          )}
                          {showHistoryColumn('countedBalance') && (
                            <td className="numeric">
                              {item.countedBalanceCents !== null ? money(item.countedBalanceCents, currency) : '—'}
                            </td>
                          )}
                          {showHistoryColumn('difference') && (
                            <td
                              className={`numeric${
                                item.differenceCents !== null && item.differenceCents < 0 ? ' text-danger' : ''
                              }`}
                            >
                              {item.differenceCents !== null ? money(item.differenceCents, currency) : '—'}
                            </td>
                          )}
                          {showHistoryColumn('status') && (
                            <td>
                              <Badge tone={statusTone}>{statusLabel}</Badge>
                            </td>
                          )}
                          <td>
                            <div className="table-actions-row">
                              <button
                                type="button"
                                className="icon-button"
                                aria-label={`Ver detalle de la caja de ${item.openedByName}`}
                                title="Ver detalle"
                                onClick={() => setDetailRegisterId(item.id)}
                              >
                                <Eye size={15} />
                              </button>
                              <button
                                type="button"
                                className={`icon-button${selectedRegister?.id === item.id ? ' is-active' : ''}`}
                                aria-label={`Ver movimientos de la caja de ${item.openedByName}`}
                                aria-pressed={selectedRegister?.id === item.id}
                                title="Ver movimientos"
                                onClick={() => setSelectedRegisterId(item.id)}
                              >
                                <List size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <Pagination
                  page={historyPage.page}
                  totalPages={historyPage.totalPages}
                  total={historyPage.total}
                  pageSize={historyPage.pageSize}
                  onPageChange={historyPage.setPage}
                  onPageSizeChange={historyPage.setPageSize}
                  itemLabel="cajas"
                />
              </>
            )}
          </div>
        </section>

        {selectedRegister && (
          <section className="card card-table">
            <div className="card-header">
              <div>
                <div className="card-title">Movimientos de la caja</div>
                <div className="card-subtitle">
                  {selectedRegister.openedByName} · {dateTime(selectedRegister.openedAt)}
                </div>
              </div>
              <ColumnSelector
                columns={MOVEMENT_COLUMNS}
                hidden={hiddenMovementColumns}
                onToggle={toggleMovementColumn}
                onReset={resetMovementColumns}
              />
            </div>

            <div className="table-wrap">
              {movementsQuery.isLoading ? (
                <LoadingBlock />
              ) : (movementsQuery.data?.items.length ?? 0) === 0 ? (
                <EmptyState
                  icon={<ArrowDownLeft size={20} />}
                  title="Sin movimientos"
                  description="Esta caja no tiene movimientos registrados."
                />
              ) : (
                <>
                  <table className="table">
                    <thead>
                      <tr>
                        {showMovementColumn('time') && <th>Hora</th>}
                        {showMovementColumn('type') && <th>Tipo</th>}
                        {showMovementColumn('category') && <th>Categoría</th>}
                        {showMovementColumn('client') && <th>Cliente</th>}
                        {showMovementColumn('loan') && <th>Préstamo</th>}
                        {showMovementColumn('method') && <th>Método</th>}
                        {showMovementColumn('description') && <th>Descripción</th>}
                        {showMovementColumn('reference') && <th>Referencia</th>}
                        {showMovementColumn('amount') && <th>Monto</th>}
                        {showMovementColumn('createdBy') && <th>Registró</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {movementsPage.pageItems.map((movement) => (
                        <tr key={movement.id}>
                          {showMovementColumn('time') && <td>{dateTime(movement.createdAt)}</td>}
                          {showMovementColumn('type') && (
                            <td>
                              <Badge tone={movement.direction === 'in' ? 'success' : 'danger'}>
                                {movement.direction === 'in' ? 'Ingreso' : 'Egreso'}
                              </Badge>
                            </td>
                          )}
                          {showMovementColumn('category') && (
                            <td>{cashCategory[movement.category] ?? movement.category}</td>
                          )}
                          {showMovementColumn('client') && <td className="cell-strong">{movement.clientName ?? '—'}</td>}
                          {showMovementColumn('loan') && <td>{movement.loanCode ?? '—'}</td>}
                          {showMovementColumn('method') && (
                            <td>
                              {movement.paymentMethod
                                ? paymentMethod[movement.paymentMethod] ?? movement.paymentMethod
                                : '—'}
                            </td>
                          )}
                          {showMovementColumn('description') && (
                            <td className="text-xs">{movement.description ?? '—'}</td>
                          )}
                          {showMovementColumn('reference') && (
                            <td className="text-xs">{movement.paymentReference ?? '—'}</td>
                          )}
                          {showMovementColumn('amount') && (
                            <td
                              className={`numeric cell-strong ${
                                movement.direction === 'in' ? 'text-accent' : 'text-danger'
                              }`}
                            >
                              {movement.direction === 'in' ? '+' : '−'} {money(movement.amountCents, movement.currency)}
                            </td>
                          )}
                          {showMovementColumn('createdBy') && (
                            <td className="text-xs">{movement.createdByName ?? '—'}</td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <Pagination
                    page={movementsPage.page}
                    totalPages={movementsPage.totalPages}
                    total={movementsPage.total}
                    pageSize={movementsPage.pageSize}
                    onPageChange={movementsPage.setPage}
                    onPageSizeChange={movementsPage.setPageSize}
                    itemLabel="movimientos"
                  />
                </>
              )}
            </div>
          </section>
        )}
      </div>
      <CashDetailModal registerId={detailRegisterId} onClose={() => setDetailRegisterId(null)} />
    </>
  );
}

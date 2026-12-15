import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, Search } from 'lucide-react';
import { Input } from '../../components/ui/Field';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ColumnSelector } from '../../components/ui/ColumnSelector';
import { EmptyState, TableSkeleton } from '../../components/ui/EmptyState';
import { Pagination } from '../../components/ui/Pagination';
import { api, buildQuery, errorMessage } from '../../lib/api';
import { dateShort, money, todayDateOnly } from '../../lib/format';
import { installmentStatus } from '../../lib/status';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useHiddenColumns } from '../../hooks/useHiddenColumns';
import { TABLE_PAGE_SIZE } from '../../hooks/usePagination';
import { useLoanDetailModal } from '../loans/LoanDetailModal';
import { useClientDetailModal } from '../clients/ClientDetailModal';
import type { InstallmentSummary, Paginated } from '@shared/types';

interface InstallmentRow extends InstallmentSummary {
  loanId: string;
  loanCode: string;
  clientId: string;
  clientName: string;
  currency: 'NIO' | 'USD';
}

const INSTALLMENT_COLUMNS = [
  { key: 'client', label: 'Cliente' },
  { key: 'loan', label: 'Préstamo' },
  { key: 'number', label: 'Cuota' },
  { key: 'dueDate', label: 'Vence' },
  { key: 'total', label: 'Total' },
  { key: 'outstanding', label: 'Pendiente' },
  { key: 'lateFee', label: 'Mora' },
  { key: 'status', label: 'Estado' },
] as const;

const HIDDEN_COLUMNS_KEY = 'credibas.installments.hiddenColumns';

export function InstallmentsPage() {
  const { openLoanDetail } = useLoanDetailModal();
  const { openClientDetail } = useClientDetailModal();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(TABLE_PAGE_SIZE);
  const { hidden: hiddenColumns, isVisible: showColumn, toggle: toggleColumn, reset: resetColumns } =
    useHiddenColumns(HIDDEN_COLUMNS_KEY, INSTALLMENT_COLUMNS);
  const debouncedSearch = useDebouncedValue(search);
  const dueToday = todayDateOnly();
  const isDueTodayActive = from === dueToday && to === dueToday;

  const query = useQuery({
    queryKey: ['installments', debouncedSearch, status, from, to, page, pageSize],
    queryFn: () =>
      api.get<Paginated<InstallmentRow>>(
        `/api/installments${buildQuery({
          search: debouncedSearch,
          status: status === 'all' ? undefined : status,
          from: from || undefined,
          to: to || undefined,
          page,
          pageSize,
        })}`,
      ),
  });

  const filters = [
    { value: 'all', label: 'Todas' },
    { value: 'overdue', label: 'Vencidas' },
    { value: 'pending', label: 'Pendientes' },
    { value: 'partial', label: 'Parciales' },
    { value: 'paid', label: 'Pagadas' },
  ];

  return (
    <>
      <div className="toolbar toolbar--records toolbar--installments">
        <div className="search">
          <Search size={15} />
          <Input
            placeholder="Buscar por cliente o préstamo"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            aria-label="Buscar cuotas"
          />
        </div>
        <Input type="date" fieldClassName="toolbar-date-field" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} aria-label="Desde" />
        <Input type="date" fieldClassName="toolbar-date-field" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} aria-label="Hasta" />
        <div className="segmented segmented-status" role="group" aria-label="Filtrar cuotas por estado">
          {filters.map((filter) => (
            <button
              key={filter.value}
              type="button"
              className="tab"
              aria-pressed={status === filter.value}
              onClick={() => {
                setStatus(filter.value);
                setPage(1);
              }}
            >
              {filter.label}
            </button>
          ))}
        </div>
        <div className="toolbar-end">
          <ColumnSelector
            columns={INSTALLMENT_COLUMNS}
            hidden={hiddenColumns}
            onToggle={toggleColumn}
            onReset={resetColumns}
          />
          <Button
            variant={isDueTodayActive ? 'primary' : 'secondary'}
            aria-pressed={isDueTodayActive}
            onClick={() => {
              if (isDueTodayActive) {
                setFrom('');
                setTo('');
              } else {
                setFrom(dueToday);
                setTo(dueToday);
                setStatus('all');
              }
              setPage(1);
            }}
          >
            Vencen hoy
          </Button>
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
                  {showColumn('client') && <th>Cliente</th>}
                  {showColumn('loan') && <th>Préstamo</th>}
                  {showColumn('number') && <th>Cuota</th>}
                  {showColumn('dueDate') && <th>Vence</th>}
                  {showColumn('total') && <th className="text-right">Total</th>}
                  {showColumn('outstanding') && <th className="text-right">Pendiente</th>}
                  {showColumn('lateFee') && <th className="text-right">Mora</th>}
                  {showColumn('status') && <th>Estado</th>}
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((installment) => (
                  <tr key={installment.id}>
                    {showColumn('client') && (
                      <td>
                        <button
                          type="button"
                          className="cell-strong cell-button"
                          onClick={() => openClientDetail(installment.clientId)}
                        >
                          {installment.clientName}
                        </button>
                      </td>
                    )}
                    {showColumn('loan') && (
                      <td>
                        <button
                          type="button"
                          className="mono cell-button"
                          style={{ fontSize: 12 }}
                          onClick={() => openLoanDetail(installment.loanId)}
                        >
                          {installment.loanCode}
                        </button>
                      </td>
                    )}
                    {showColumn('number') && (
                      <td className="numeric">#{String(installment.number).padStart(2, '0')}</td>
                    )}
                    {showColumn('dueDate') && <td>{dateShort(installment.dueDate)}</td>}
                    {showColumn('total') && (
                      <td className="text-right numeric">{money(installment.totalCents, installment.currency)}</td>
                    )}
                    {showColumn('outstanding') && (
                      <td className="text-right numeric cell-strong">
                        {money(installment.outstandingCents, installment.currency)}
                      </td>
                    )}
                    {showColumn('lateFee') && (
                      <td
                        className="text-right numeric"
                        style={{ color: installment.lateFeeAccruedCents > 0 ? 'var(--danger)' : undefined }}
                      >
                        {money(installment.lateFeeAccruedCents, installment.currency)}
                      </td>
                    )}
                    {showColumn('status') && (
                      <td>
                        <StatusBadge map={installmentStatus} value={installment.status} />
                      </td>
                    )}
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
              itemLabel="cuotas"
            />
          </>
        ) : (
          <EmptyState
            icon={<CalendarClock size={20} />}
            title="No hay cuotas con estos filtros"
            description="Ajusta las fechas o el estado para ver otros resultados."
          />
        )}
      </div>
    </>
  );
}

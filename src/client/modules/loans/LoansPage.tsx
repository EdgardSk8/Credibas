import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download, Eye, Plus, Search, Wallet } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { ColumnSelector } from '../../components/ui/ColumnSelector';
import { Input } from '../../components/ui/Field';
import { StatusBadge } from '../../components/ui/Badge';
import { EmptyState, TableSkeleton } from '../../components/ui/EmptyState';
import { Pagination } from '../../components/ui/Pagination';
import { api, buildQuery, errorMessage } from '../../lib/api';
import { money, dateShort } from '../../lib/format';
import { useLoanDetailModal } from './LoanDetailModal';
import { loanStatus } from '../../lib/status';
import { useAuth } from '../../hooks/useAuth';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useHiddenColumns } from '../../hooks/useHiddenColumns';
import { TABLE_PAGE_SIZE } from '../../hooks/usePagination';
import { PERMISSIONS } from '@shared/rbac';
import type { LoanSummary, Paginated } from '@shared/types';

const LOAN_COLUMNS = [
  { key: 'loan', label: 'Préstamo' },
  { key: 'date', label: 'Fecha' },
  { key: 'installments', label: 'Cuotas' },
  { key: 'client', label: 'Cliente' },
  { key: 'capital', label: 'Capital' },
  { key: 'total', label: 'Total' },
  { key: 'increase', label: '% Aumento' },
  { key: 'outstanding', label: 'Pendiente' },
  { key: 'overdue', label: 'Vencido' },
  // Oculta temporalmente la columna "Progreso".
  { key: 'status', label: 'Estado' },
] as const;

const HIDDEN_COLUMNS_KEY = 'credibas.loans.hiddenColumns';

function increasePercent(principalCents: number, totalCents: number): string {
  if (principalCents <= 0) return '—';
  const percent = ((totalCents - principalCents) / principalCents) * 100;
  return `${percent.toLocaleString('es-NI', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

export function LoansPage() {
  const { hasPermission } = useAuth();
  const { openLoanDetail } = useLoanDetailModal();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(TABLE_PAGE_SIZE);
  const { hidden: hiddenColumns, isVisible: showColumn, toggle: toggleColumn, reset: resetColumns } =
    useHiddenColumns(HIDDEN_COLUMNS_KEY, LOAN_COLUMNS);
  const debouncedSearch = useDebouncedValue(search);

  const query = useQuery({
    queryKey: ['loans', debouncedSearch, status, page, pageSize],
    queryFn: () =>
      api.get<Paginated<LoanSummary>>(
        `/api/loans${buildQuery({ search: debouncedSearch, status: status === 'all' ? undefined : status, page, pageSize })}`,
      ),
  });

  const filters = [
    { value: 'all', label: 'Todos' },
    { value: 'active', label: 'Activos' },
    { value: 'overdue', label: 'Con mora' },
    { value: 'settled', label: 'Liquidados' },
    { value: 'cancelled', label: 'Cancelados' },
  ];

  return (
    <>
      <div className="toolbar toolbar--records toolbar--loans">
        <div className="search">
          <Search size={15} />
          <Input
            placeholder="Buscar por cliente o código de préstamo"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            aria-label="Buscar préstamos"
          />
        </div>
        <div className="segmented segmented-status" role="group" aria-label="Filtrar préstamos por estado">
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
            columns={LOAN_COLUMNS}
            hidden={hiddenColumns}
            onToggle={toggleColumn}
            onReset={resetColumns}
          />
          {hasPermission(PERMISSIONS.reportsExport) && (
            <Button
              variant="secondary"
              icon={<Download size={16} />}
              onClick={() => {
                window.location.href = '/api/loans/export.xlsx';
              }}
            >
              Exportar a Excel
            </Button>
          )}
          {hasPermission(PERMISSIONS.loansWrite) && (
            <Link to="/app/prestamos/nuevo">
              <Button variant="primary" icon={<Plus size={16} />}>
                Nuevo préstamo
              </Button>
            </Link>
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
                  {showColumn('loan') && <th>Préstamo</th>}
                  {showColumn('date') && <th>Fecha</th>}
                  {showColumn('installments') && <th>Cuotas</th>}
                  {showColumn('client') && <th>Cliente</th>}
                  {showColumn('capital') && <th>Capital</th>}
                  {showColumn('total') && <th>Total</th>}
                  {showColumn('increase') && <th>% Aumento</th>}
                  {showColumn('outstanding') && <th>Pendiente</th>}
                  {showColumn('overdue') && <th>Vencido</th>}
                  {showColumn('status') && <th>Estado</th>}
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((loan) => (
                  <tr key={loan.id}>
                    {showColumn('loan') && (
                      <td>
                        <div className="cell-main">
                          <button
                            type="button"
                            className="cell-strong cell-button"
                            onClick={() => openLoanDetail(loan.id)}
                          >
                            {loan.code}
                          </button>
                        </div>
                      </td>
                    )}
                    {showColumn('date') && <td className="numeric">{dateShort(loan.disbursementDate)}</td>}
                    {showColumn('installments') && <td className="numeric">{loan.installmentCount}</td>}
                    {showColumn('client') && <td className="cell-strong">{loan.clientName}</td>}
                    {showColumn('capital') && (
                      <td className="numeric">{money(loan.principalCents, loan.currency)}</td>
                    )}
                    {showColumn('total') && (
                      <td className="numeric">{money(loan.totalToPayCents, loan.currency)}</td>
                    )}
                    {showColumn('increase') && (
                      <td className="numeric">{increasePercent(loan.principalCents, loan.totalToPayCents)}</td>
                    )}
                    {showColumn('outstanding') && (
                      <td className="numeric cell-strong">
                        {money(loan.metrics.outstandingCents, loan.currency)}
                      </td>
                    )}
                    {showColumn('overdue') && (
                      <td
                        className="numeric"
                        style={{ color: loan.metrics.overdueCents > 0 ? 'var(--danger)' : undefined }}
                      >
                        {money(loan.metrics.overdueCents, loan.currency)}
                      </td>
                    )}
                    {showColumn('status') && (
                      <td>
                        <StatusBadge map={loanStatus} value={loan.status} />
                      </td>
                    )}
                    <td className="cell-actions">
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Ver préstamo ${loan.code}`}
                        title="Ver préstamo"
                        onClick={() => openLoanDetail(loan.id)}
                      >
                        <Eye size={15} />
                      </button>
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
              itemLabel="préstamos"
            />
          </>
        ) : (
          <EmptyState
            icon={<Wallet size={20} />}
            title="Sin préstamos registrados"
            description="Crea tu primer préstamo y Credibas generará el calendario de cuotas automáticamente."
            action={
              hasPermission(PERMISSIONS.loansWrite) ? (
                <Link to="/app/prestamos/nuevo">
                  <Button variant="primary" icon={<Plus size={16} />}>
                    Nuevo préstamo
                  </Button>
                </Link>
              ) : undefined
            }
          />
        )}
      </div>
    </>
  );
}

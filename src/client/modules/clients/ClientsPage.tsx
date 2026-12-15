import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Eye, Plus, Search, SlidersHorizontal, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { ColumnSelector } from '../../components/ui/ColumnSelector';
import { Input, Select } from '../../components/ui/Field';
import { Badge } from '../../components/ui/Badge';
import { ClientStatusBadge } from '../../components/ui/ClientStatusBadge';
import { EmptyState, TableSkeleton } from '../../components/ui/EmptyState';
import { Pagination } from '../../components/ui/Pagination';
import { ClientFormModal } from './ClientFormModal';
import { useClientDetailModal } from './ClientDetailModal';
import { api, buildQuery, errorMessage } from '../../lib/api';
import { money, currencyLabel, plural } from '../../lib/format';
import { useAuth } from '../../hooks/useAuth';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useHiddenColumns } from '../../hooks/useHiddenColumns';
import { TABLE_PAGE_SIZE } from '../../hooks/usePagination';
import { PERMISSIONS } from '@shared/rbac';
import type { ClientSummary, Paginated } from '@shared/types';

const STATUS_FILTERS = [
  { value: 'all', label: 'Todos' },
  { value: 'active', label: 'Activos' },
  { value: 'inactive', label: 'Inactivos' },
  { value: 'blocked', label: 'Bloqueados' },
];

const CLIENT_COLUMNS = [
  { key: 'client', label: 'Cliente' },
  { key: 'contact', label: 'Contacto' },
  { key: 'loansStatus', label: 'Préstamos / estado' },
  { key: 'outstanding', label: 'Pendiente' },
  { key: 'overdue', label: 'Vencido' },
] as const;

const HIDDEN_COLUMNS_KEY = 'credibas.clients.hiddenColumns.v2';

export function ClientsPage() {
  const { activeMembership, hasPermission } = useAuth();
  const currency = activeMembership?.currency ?? 'NIO';
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('active');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(TABLE_PAGE_SIZE);
  const [modalOpen, setModalOpen] = useState(false);
  const { openClientDetail } = useClientDetailModal();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [overdue, setOverdue] = useState(false);
  const [activeLoans, setActiveLoans] = useState<'all' | 'yes' | 'no'>('all');
  const [dueFrom, setDueFrom] = useState('');
  const [dueTo, setDueTo] = useState('');
  const [minBalance, setMinBalance] = useState('');
  const [maxBalance, setMaxBalance] = useState('');
  const [minActiveLoans, setMinActiveLoans] = useState('');
  const [maxActiveLoans, setMaxActiveLoans] = useState('');
  const filtersRef = useRef<HTMLDivElement>(null);
  const filtersPanelRef = useRef<HTMLDivElement>(null);
  const [filtersPos, setFiltersPos] = useState<{ top: number; left: number } | null>(null);
  const { hidden: hiddenColumns, isVisible: showColumn, toggle: toggleColumn, reset: resetColumns } =
    useHiddenColumns(HIDDEN_COLUMNS_KEY, CLIENT_COLUMNS, ['contact']);
  const isContactColumnVisible = showColumn('contact');
  const debouncedSearch = useDebouncedValue(search);
  const debouncedMinBalance = useDebouncedValue(minBalance, 400);
  const debouncedMaxBalance = useDebouncedValue(maxBalance, 400);
  const debouncedMinActiveLoans = useDebouncedValue(minActiveLoans, 400);
  const debouncedMaxActiveLoans = useDebouncedValue(maxActiveLoans, 400);

  const activeFilterCount = [
    overdue,
    activeLoans !== 'all',
    Boolean(dueFrom),
    Boolean(dueTo),
    Boolean(minBalance),
    Boolean(maxBalance),
    Boolean(minActiveLoans),
    Boolean(maxActiveLoans),
  ].filter(Boolean).length;

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setModalOpen(true);
      searchParams.delete('action');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Los avisos enlazan aquí con filtros en la URL (vencidas, vencimientos, cliente).
  useEffect(() => {
    const searchParam = searchParams.get('search');
    const overdueParam = searchParams.get('overdue');
    const activeLoansParam = searchParams.get('activeLoans');
    if (searchParam !== null) setSearch(searchParam);
    setOverdue(overdueParam === '1');
    setActiveLoans(activeLoansParam === '1' ? 'yes' : activeLoansParam === '0' ? 'no' : 'all');
    setDueFrom(searchParams.get('dueFrom') ?? '');
    setDueTo(searchParams.get('dueTo') ?? '');
    setMinBalance(searchParams.get('minBalance') ?? '');
    setMaxBalance(searchParams.get('maxBalance') ?? '');
    setMinActiveLoans(searchParams.get('minActiveLoans') ?? '');
    setMaxActiveLoans(searchParams.get('maxActiveLoans') ?? '');
    setPage(1);
  }, [searchParams]);

  useEffect(() => {
    if (!filtersOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (filtersRef.current && !filtersRef.current.contains(event.target as Node)) setFiltersOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [filtersOpen]);

  // El panel se ancla al botón de filtros, pero se mantiene dentro de la pantalla
  // sin importar dónde caiga el botón (fila, fila partida o móvil).
  useLayoutEffect(() => {
    if (!filtersOpen) {
      setFiltersPos(null);
      return;
    }
    const place = () => {
      const anchor = filtersRef.current;
      const panel = filtersPanelRef.current;
      if (!anchor || !panel) return;
      const triggers = Array.from(anchor.querySelectorAll<HTMLElement>('.filters-toggle-desktop, .filters-toggle-mobile'));
      const trigger = triggers.find((el) => el.getBoundingClientRect().width > 0) ?? anchor;
      const rect = trigger.getBoundingClientRect();
      const margin = 12;
      const width = panel.offsetWidth || Math.min(330, window.innerWidth - margin * 2);
      const maxLeft = Math.max(margin, window.innerWidth - width - margin);
      const left = Math.min(Math.max(margin, rect.left), maxLeft);
      const maxTop = Math.max(margin, window.innerHeight - panel.offsetHeight - margin);
      const top = Math.min(Math.max(margin, rect.bottom + 6), maxTop);
      setFiltersPos({ top, left });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [filtersOpen]);

  const clearFilters = () => {
    setOverdue(false);
    setActiveLoans('all');
    setDueFrom('');
    setDueTo('');
    setMinBalance('');
    setMaxBalance('');
    setMinActiveLoans('');
    setMaxActiveLoans('');
    setPage(1);
  };

  const query = useQuery({
    queryKey: [
      'clients',
      debouncedSearch,
      status,
      page,
      pageSize,
      overdue,
      activeLoans,
      dueFrom,
      dueTo,
      debouncedMinBalance,
      debouncedMaxBalance,
      debouncedMinActiveLoans,
      debouncedMaxActiveLoans,
    ],
    queryFn: () =>
      api.get<Paginated<ClientSummary>>(
        `/api/clients${buildQuery({
          search: debouncedSearch,
          status: status === 'all' ? undefined : status,
          page,
          pageSize,
          overdue: overdue ? '1' : undefined,
          activeLoans: activeLoans === 'all' ? undefined : activeLoans === 'yes' ? '1' : '0',
          dueFrom: dueFrom || undefined,
          dueTo: dueTo || undefined,
          minBalance: debouncedMinBalance.trim() || undefined,
          maxBalance: debouncedMaxBalance.trim() || undefined,
          minActiveLoans: debouncedMinActiveLoans || undefined,
          maxActiveLoans: debouncedMaxActiveLoans || undefined,
        })}`,
      ),
  });

  const refresh = () => {
    setModalOpen(false);
    void queryClient.invalidateQueries({ queryKey: ['clients'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  return (
    <>
      <div className="toolbar toolbar--records toolbar--clients">
        <div className="search">
          <Search size={15} />
          <Input
            className="input"
            placeholder="Buscar por nombre, código o identificación"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            aria-label="Buscar clientes"
          />
        </div>

        <div className="segmented segmented-4" role="group" aria-label="Filtrar clientes por estado">
          {STATUS_FILTERS.map((option) => (
            <button
              key={option.value}
              type="button"
              className="tab"
              aria-pressed={status === option.value}
              onClick={() => {
                setStatus(option.value);
                setPage(1);
              }}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="toolbar-end">
          <div className="dropdown filters-dropdown" ref={filtersRef}>
            <Button
              variant="secondary"
              className="filters-toggle-desktop"
              icon={<SlidersHorizontal size={15} />}
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((open) => !open)}
            >
              {`Filtros${activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}`}
            </Button>
            <button
              type="button"
              className="icon-button filters-toggle-mobile"
              aria-label={`Filtros${activeFilterCount > 0 ? ` (${activeFilterCount} activos)` : ''}`}
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((open) => !open)}
            >
              <SlidersHorizontal size={17} />
              {activeFilterCount > 0 && <span className="count">{activeFilterCount}</span>}
            </button>

            {filtersOpen && (
              <div
                className="filters-panel"
                ref={filtersPanelRef}
                style={filtersPos ? { position: 'fixed', top: filtersPos.top, left: filtersPos.left, right: 'auto' } : undefined}
              >
                <div className="filter-group">
                  <span className="filter-label">Vence entre</span>
                  <div className="filter-pair">
                    <Input
                      type="date"
                      aria-label="Vence desde"
                      value={dueFrom}
                      onChange={(event) => {
                        setDueFrom(event.target.value);
                        setPage(1);
                      }}
                    />
                    <Input
                      type="date"
                      aria-label="Vence hasta"
                      value={dueTo}
                      onChange={(event) => {
                        setDueTo(event.target.value);
                        setPage(1);
                      }}
                    />
                  </div>
                </div>

                <div className="filter-group">
                  <span className="filter-label">Saldo pendiente ({currencyLabel(currency)})</span>
                  <div className="filter-pair">
                    <Input
                      inputMode="decimal"
                      placeholder="Mínimo"
                      aria-label="Saldo mínimo"
                      value={minBalance}
                      onChange={(event) => {
                        setMinBalance(event.target.value.replace(/[^\d.]/g, ''));
                        setPage(1);
                      }}
                    />
                    <Input
                      inputMode="decimal"
                      placeholder="Máximo"
                      aria-label="Saldo máximo"
                      value={maxBalance}
                      onChange={(event) => {
                        setMaxBalance(event.target.value.replace(/[^\d.]/g, ''));
                        setPage(1);
                      }}
                    />
                  </div>
                </div>

                <div className="filter-group">
                  <span className="filter-label">Préstamos activos</span>
                  <div className="filter-pair filter-pair--three">
                    <Select
                      aria-label="Filtrar por préstamos activos"
                      value={activeLoans}
                      onChange={(event) => {
                        setActiveLoans(event.target.value as 'all' | 'yes' | 'no');
                        setPage(1);
                      }}
                      options={[
                        { value: 'all', label: 'Todos' },
                        { value: 'yes', label: 'Con activos' },
                        { value: 'no', label: 'Sin activos' },
                      ]}
                    />
                    <Input
                      inputMode="numeric"
                      placeholder="Mín."
                      aria-label="Cantidad mínima de préstamos activos"
                      value={minActiveLoans}
                      onChange={(event) => {
                        setMinActiveLoans(event.target.value.replace(/\D/g, ''));
                        setPage(1);
                      }}
                    />
                    <Input
                      inputMode="numeric"
                      placeholder="Máx."
                      aria-label="Cantidad máxima de préstamos activos"
                      value={maxActiveLoans}
                      onChange={(event) => {
                        setMaxActiveLoans(event.target.value.replace(/\D/g, ''));
                        setPage(1);
                      }}
                    />
                  </div>
                </div>

                <label className="filter-check">
                  <input
                    type="checkbox"
                    checked={overdue}
                    onChange={(event) => {
                      setOverdue(event.target.checked);
                      setPage(1);
                    }}
                  />
                  Solo con saldo vencido
                </label>

                <div className="filter-actions">
                  <span className="filter-count">
                    {activeFilterCount > 0 ? plural(activeFilterCount, 'filtro activo', 'filtros activos') : 'Sin filtros'}
                  </span>
                  <button type="button" className="link" onClick={clearFilters} disabled={activeFilterCount === 0}>
                    Limpiar
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="page-actions">
            <ColumnSelector
              columns={CLIENT_COLUMNS}
              hidden={hiddenColumns}
              onToggle={toggleColumn}
              onReset={resetColumns}
            />
            {hasPermission(PERMISSIONS.reportsExport) && (
              <Button
                variant="secondary"
                icon={<Download size={16} />}
                onClick={() => {
                  window.location.href = '/api/clients/export.xlsx';
                }}
              >
                Exportar a Excel
              </Button>
            )}
            {hasPermission(PERMISSIONS.clientsWrite) && (
              <Button variant="primary" icon={<Plus size={16} />} onClick={() => setModalOpen(true)}>
                Nuevo cliente
              </Button>
            )}
          </div>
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
                    {isContactColumnVisible && <th className="cell-contact">Contacto</th>}
                    {showColumn('loansStatus') && <th>Préstamos / estado</th>}
                    {showColumn('outstanding') && <th>Pendiente</th>}
                    {showColumn('overdue') && <th>Vencido</th>}
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.items.map((client) => (
                    <tr key={client.id}>
                      {showColumn('client') && (
                        <td>
                          <button
                            type="button"
                            className="cell-strong cell-button"
                            title={client.fullName}
                            onClick={() => openClientDetail(client.id)}
                          >
                            {client.fullName}
                          </button>
                        </td>
                      )}
                      {isContactColumnVisible && (
                        <td className="cell-contact">
                          <div className="cell-contact-value">{client.phone ?? '—'}</div>
                        </td>
                      )}
                      {showColumn('loansStatus') && (
                        <td>
                          <div className="client-table-summary">
                            <Badge tone={client.stats?.activeLoans ? 'accent' : 'neutral'}>
                              {plural(client.stats?.activeLoans ?? 0, 'activo', 'activos')}
                            </Badge>
                            <ClientStatusBadge status={client.status} stats={client.stats} />
                          </div>
                        </td>
                      )}
                      {showColumn('outstanding') && (
                        <td className="numeric">{money(client.stats?.outstandingCents ?? 0, currency)}</td>
                      )}
                      {showColumn('overdue') && (
                        <td
                          className="numeric"
                          style={{ color: (client.stats?.overdueCents ?? 0) > 0 ? 'var(--danger)' : undefined }}
                        >
                          {money(client.stats?.overdueCents ?? 0, currency)}
                        </td>
                      )}
                      <td className="cell-actions">
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`Ver ficha de ${client.fullName}`}
                          onClick={() => openClientDetail(client.id)}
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
              itemLabel="clientes"
            />
          </>
        ) : (
          <EmptyState
            icon={<Users size={20} />}
            title="Aún no tienes clientes"
            description="Registra a tu primer cliente para empezar a crear préstamos y llevar su historial."
            action={
              hasPermission(PERMISSIONS.clientsWrite) ? (
                <Button variant="primary" icon={<Plus size={16} />} onClick={() => setModalOpen(true)}>
                  Registrar cliente
                </Button>
              ) : undefined
            }
          />
        )}
      </div>

      <ClientFormModal open={modalOpen} onClose={() => setModalOpen(false)} onSaved={refresh} />
    </>
  );
}

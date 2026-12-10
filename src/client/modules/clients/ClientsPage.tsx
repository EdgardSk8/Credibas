import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Eye, Phone, Plus, Search, SlidersHorizontal, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Field';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { EmptyState, TableSkeleton } from '../../components/ui/EmptyState';
import { Pagination } from '../../components/ui/Pagination';
import { ClientFormModal } from './ClientFormModal';
import { api, buildQuery, errorMessage } from '../../lib/api';
import { money, dateShort } from '../../lib/format';
import { clientStatus } from '../../lib/status';
import { useAuth } from '../../hooks/useAuth';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { PERMISSIONS } from '@shared/rbac';
import type { ClientSummary, Paginated } from '@shared/types';

const STATUS_FILTERS = [
  { value: 'all', label: 'Todos' },
  { value: 'active', label: 'Activos' },
  { value: 'inactive', label: 'Inactivos' },
  { value: 'blocked', label: 'Bloqueados' },
];

export function ClientsPage() {
  const { activeMembership, hasPermission } = useAuth();
  const currency = activeMembership?.currency ?? 'NIO';
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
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
          pageSize: 20,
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
      <div className="toolbar">
        <div className="search">
          <Search size={15} />
          <Input
            className="input"
            placeholder="Buscar por nombre, código, identificación o teléfono"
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
              <div className="filters-panel">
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
                  <span className="filter-label">Saldo pendiente ({currency})</span>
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
                    {activeFilterCount > 0 ? `${activeFilterCount} filtro(s) activo(s)` : 'Sin filtros'}
                  </span>
                  <button type="button" className="link" onClick={clearFilters} disabled={activeFilterCount === 0}>
                    Limpiar
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="page-actions">
            {hasPermission(PERMISSIONS.reportsExport) && (
              <Button
                variant="secondary"
                icon={<Download size={16} />}
                onClick={() => {
                  window.location.href = '/api/clients/export.xlsx';
                }}
              >
                Exportar Excel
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
            <table className="table client-table">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Contacto</th>
                  <th>Préstamos</th>
                  <th className="text-right">Pendiente</th>
                  <th className="text-right">Vencido</th>
                  <th>Estado</th>
                  <th className="text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((client) => (
                  <tr key={client.id}>
                    <td>
                      <div style={{ display: 'grid' }}>
                        <Link to={`/app/clientes/${client.id}`} className="cell-strong">
                          {client.fullName}
                        </Link>
                        <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>
                          {client.code} {client.identification ? `· ${client.identification}` : ''}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'grid', fontSize: 12 }}>
                        {client.phone ?? '—'}
                        {client.email && <span style={{ color: 'var(--text-faint)' }}>{client.email}</span>}
                      </div>
                    </td>
                    <td>
                      <Badge tone={client.stats?.activeLoans ? 'accent' : 'neutral'}>
                        {client.stats?.activeLoans ?? 0} activo(s)
                      </Badge>
                    </td>
                    <td className="text-right numeric">{money(client.stats?.outstandingCents ?? 0, currency)}</td>
                    <td className="text-right numeric" style={{ color: (client.stats?.overdueCents ?? 0) > 0 ? 'var(--danger)' : undefined }}>
                      {money(client.stats?.overdueCents ?? 0, currency)}
                    </td>
                    <td>
                      <StatusBadge map={clientStatus} value={client.status} />
                    </td>
                    <td className="cell-actions">
                      <Link
                        to={`/app/clientes/${client.id}`}
                        className="btn btn-sm"
                        aria-label={`Ver ficha de ${client.fullName}`}
                      >
                        <Eye size={13} />
                        Acciones
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="client-cards">
              {query.data.items.map((client) => (
                <Link key={client.id} to={`/app/clientes/${client.id}`} className="client-card">
                  <div className="client-card-head">
                    <div className="client-card-id">
                      <strong>{client.fullName}</strong>
                      <span className="client-card-code">
                        {client.code}
                        {client.identification ? ` · ${client.identification}` : ''}
                      </span>
                    </div>
                    <div className="client-card-side">
                      <StatusBadge map={clientStatus} value={client.status} />
                      <span className="client-card-cta">
                        <Eye size={13} /> Acciones
                      </span>
                    </div>
                  </div>

                  <div className="client-card-meta">
                    <span className="client-card-phone">
                      <Phone size={12} /> {client.phone ?? 'Sin teléfono'}
                    </span>
                    <Badge tone={client.stats?.activeLoans ? 'accent' : 'neutral'}>
                      {client.stats?.activeLoans ?? 0} activo(s)
                    </Badge>
                  </div>

                  <div className="client-card-money">
                    <div>
                      <span>Pendiente</span>
                      <strong>{money(client.stats?.outstandingCents ?? 0, currency)}</strong>
                    </div>
                    <div>
                      <span>Vencido</span>
                      <strong className={(client.stats?.overdueCents ?? 0) > 0 ? 'is-danger' : undefined}>
                        {money(client.stats?.overdueCents ?? 0, currency)}
                      </strong>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
            <Pagination
              page={query.data.page}
              totalPages={query.data.totalPages}
              total={query.data.total}
              pageSize={query.data.pageSize}
              onPageChange={setPage}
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

      <p className="field-hint" style={{ marginTop: '0.75rem' }}>
        Última actualización de la lista: {query.dataUpdatedAt ? dateShort(new Date(query.dataUpdatedAt).toISOString()) : '—'}
      </p>

      <ClientFormModal open={modalOpen} onClose={() => setModalOpen(false)} onSaved={refresh} />
    </>
  );
}

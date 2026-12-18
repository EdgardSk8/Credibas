import { useId, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, ClipboardList, Info, UserCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/Field';
import { SearchSelect, type SearchSelectOption } from '../../components/ui/SearchSelect';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, LoadingBlock } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { slicePage, TABLE_PAGE_SIZE } from '../../hooks/usePagination';
import { api, errorMessage } from '../../lib/api';
import { dateShort, money } from '../../lib/format';
import { collectionType } from '../../lib/status';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../components/ui/Toasts';
import { PERMISSIONS } from '@shared/rbac';
import type { ClientSummary, CollectionAssignmentSummary, CollectionActivitySummary, LoanSummary, Paginated } from '@shared/types';

interface AgendaItem {
  clientId: string;
  clientName: string;
  clientPhone: string | null;
  loanId: string;
  loanCode: string;
  installmentId: string;
  dueDate: string;
  number: number;
  outstandingCents: number;
  currency: 'NIO' | 'USD';
  collectorName: string | null;
  overdue: boolean;
}

interface MemberItem {
  memberId: string;
  fullName: string;
  email: string;
  role: string;
  roleName: string;
  status: string;
}

type Tab = 'agenda' | 'assignments' | 'activities';

export function CollectionsPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [tab, setTab] = useState<Tab>('agenda');
  const [days, setDays] = useState(15);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(TABLE_PAGE_SIZE);
  const [assignmentOpen, setAssignmentOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const assignmentClientFieldId = useId();
  const activityClientFieldId = useId();

  const [assignmentForm, setAssignmentForm] = useState({ clientId: '', loanId: '', collectorMemberId: '', nextContactAt: '', notes: '' });
  const [assignmentErrors, setAssignmentErrors] = useState<{ clientId?: string; collectorMemberId?: string }>({});
  const [activityForm, setActivityForm] = useState({
    clientId: '',
    loanId: '',
    type: 'call',
    outcome: '',
    notes: '',
    promiseAmount: '',
    promiseDate: '',
  });
  const [activityErrors, setActivityErrors] = useState<{ clientId?: string }>({});

  const agendaQuery = useQuery({
    queryKey: ['collection-agenda', days],
    queryFn: () => api.get<{ today: string; items: AgendaItem[] }>(`/api/collections/agenda?days=${days}`),
    enabled: tab === 'agenda',
  });

  const assignmentsQuery = useQuery({
    queryKey: ['collection-assignments'],
    queryFn: () => api.get<{ items: CollectionAssignmentSummary[] }>('/api/collections/assignments'),
    enabled: tab === 'assignments',
  });

  const activitiesQuery = useQuery({
    queryKey: ['collection-activities'],
    queryFn: () => api.get<{ items: CollectionActivitySummary[] }>('/api/collections/activities?limit=100'),
    enabled: tab === 'activities',
  });

  const clientsQuery = useQuery({
    queryKey: ['clients-select-collections'],
    queryFn: () => api.get<Paginated<ClientSummary>>('/api/clients?page=1&pageSize=100&status=active'),
    enabled: assignmentOpen || activityOpen,
  });

  const loansQuery = useQuery({
    queryKey: ['loans-select-collections'],
    queryFn: () => api.get<Paginated<LoanSummary>>('/api/loans?page=1&pageSize=100&status=active'),
    enabled: assignmentOpen || activityOpen,
  });

  const membersQuery = useQuery({
    queryKey: ['members-select'],
    queryFn: () => api.get<{ items: MemberItem[] }>('/api/organizations/members'),
    enabled: assignmentOpen,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['collection-agenda'] });
    void queryClient.invalidateQueries({ queryKey: ['collection-assignments'] });
    void queryClient.invalidateQueries({ queryKey: ['collection-activities'] });
  };

  const assignmentClients = useMemo(() => clientsQuery.data?.items ?? [], [clientsQuery.data]);
  const selectedAssignmentClient = assignmentClients.find((client) => client.id === assignmentForm.clientId) ?? null;
  const assignmentLoans = useMemo(
    () => (loansQuery.data?.items ?? []).filter((loan) => loan.clientId === assignmentForm.clientId),
    [loansQuery.data, assignmentForm.clientId],
  );
  const clientSelectOptions = useMemo<SearchSelectOption[]>(
    () =>
      assignmentClients.map((client) => ({
        value: client.id,
        label: client.fullName,
        description: `${client.code}${client.phone ? ` · ${client.phone}` : ''}`,
        searchText: `${client.fullName} ${client.code} ${client.phone ?? ''}`,
      })),
    [assignmentClients],
  );
  const collectorOptions = useMemo(
    () =>
      (membersQuery.data?.items ?? [])
        .filter((member) => member.status === 'active')
        .map((member) => ({ value: member.memberId, label: `${member.fullName} · ${member.roleName}` })),
    [membersQuery.data],
  );

  const openAssignment = () => {
    setAssignmentForm({ clientId: '', loanId: '', collectorMemberId: '', nextContactAt: '', notes: '' });
    setAssignmentErrors({});
    setAssignmentOpen(true);
  };

  const handleAssignmentClientChange = (nextClientId: string) => {
    setAssignmentForm((current) => ({ ...current, clientId: nextClientId, loanId: '' }));
    setAssignmentErrors((current) => ({ ...current, clientId: undefined }));
  };

  const createAssignment = async () => {
    const nextErrors: { clientId?: string; collectorMemberId?: string } = {};
    if (!assignmentForm.clientId) nextErrors.clientId = 'Selecciona el cliente.';
    if (!assignmentForm.collectorMemberId) nextErrors.collectorMemberId = 'Selecciona el cobrador.';
    setAssignmentErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      await api.post('/api/collections/assignments', {
        clientId: assignmentForm.clientId,
        loanId: assignmentForm.loanId || null,
        collectorMemberId: assignmentForm.collectorMemberId,
        nextContactAt: assignmentForm.nextContactAt || null,
        notes: assignmentForm.notes.trim() || null,
      });
      toast.success('Asignación creada.');
      setAssignmentOpen(false);
      setAssignmentForm({ clientId: '', loanId: '', collectorMemberId: '', nextContactAt: '', notes: '' });
      setAssignmentErrors({});
      refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const updatePromiseStatus = async (activityId: string, status: 'pending' | 'kept' | 'broken') => {
    try {
      await api.patch(`/api/collections/activities/${activityId}/promise`, { status });
      toast.success('Estado de la promesa actualizado.');
      refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const agendaPage = slicePage(agendaQuery.data?.items ?? [], page, pageSize);
  const assignmentsPage = slicePage(assignmentsQuery.data?.items ?? [], page, pageSize);
  const activitiesPage = slicePage(activitiesQuery.data?.items ?? [], page, pageSize);

  const selectedActivityClient = assignmentClients.find((client) => client.id === activityForm.clientId) ?? null;

  const openActivity = () => {
    setActivityForm({ clientId: '', loanId: '', type: 'call', outcome: '', notes: '', promiseAmount: '', promiseDate: '' });
    setActivityErrors({});
    setActivityOpen(true);
  };

  const handleActivityClientChange = (nextClientId: string) => {
    setActivityForm((current) => ({ ...current, clientId: nextClientId }));
    setActivityErrors((current) => ({ ...current, clientId: undefined }));
  };

  const createActivity = async () => {
    if (!activityForm.clientId) {
      setActivityErrors({ clientId: 'Selecciona el cliente.' });
      return;
    }

    setSaving(true);
    try {
      await api.post('/api/collections/activities', {
        clientId: activityForm.clientId,
        loanId: activityForm.loanId || null,
        type: activityForm.type,
        outcome: activityForm.outcome.trim() || null,
        notes: activityForm.notes.trim() || null,
        promiseAmountCents: activityForm.promiseAmount
          ? Math.round(Number.parseFloat(activityForm.promiseAmount.replace(',', '.')) * 100)
          : null,
        promiseDate: activityForm.promiseDate || null,
      });
      toast.success('Gestión registrada.');
      setActivityOpen(false);
      setActivityForm({ clientId: '', loanId: '', type: 'call', outcome: '', notes: '', promiseAmount: '', promiseDate: '' });
      setActivityErrors({});
      refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="toolbar toolbar--records toolbar--collections">
        <div className="tabs" role="tablist">
          {[
            { key: 'agenda', label: 'Agenda', icon: CalendarClock },
            { key: 'assignments', label: 'Asignaciones', icon: UserCheck },
            { key: 'activities', label: 'Gestiones', icon: ClipboardList },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              className="tab"
              aria-selected={tab === item.key}
              onClick={() => {
                setTab(item.key as Tab);
                setPage(1);
              }}
            >
              <item.icon size={13} />
              <span className="tab-label">{item.label}</span>
            </button>
          ))}
        </div>
        {tab === 'agenda' && (
          <select
            className="select"
            value={days}
            onChange={(event) => {
              setDays(Number(event.target.value));
              setPage(1);
            }}
            aria-label="Días"
          >
            <option value={7}>Próximos 7 días</option>
            <option value={15}>Próximos 15 días</option>
            <option value={30}>Próximos 30 días</option>
          </select>
        )}
        <div className="toolbar-end">
          {hasPermission(PERMISSIONS.collectionsWrite) && (
            <Button variant="secondary" icon={<ClipboardList size={16} />} onClick={openActivity}>
              Registrar gestión
            </Button>
          )}
          {hasPermission(PERMISSIONS.collectionsWrite) && (
            <Button variant="primary" icon={<UserCheck size={16} />} onClick={openAssignment}>
              Asignar cobrador
            </Button>
          )}
        </div>
      </div>

      {tab === 'agenda' && (
        <div className="table-wrap">
          {agendaQuery.isLoading ? (
            <LoadingBlock />
          ) : agendaPage.total === 0 ? (
            <EmptyState
              icon={<CalendarClock size={20} />}
              title="Agenda limpia"
              description="No hay cuotas vencidas ni próximas en el rango seleccionado."
            />
          ) : (
            <>
              <table className="table">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th>Préstamo</th>
                    <th>Cuota</th>
                    <th>Vence</th>
                    <th>Pendiente</th>
                    <th>Cobrador</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {agendaPage.items.map((item) => (
                    <tr key={item.installmentId}>
                      <td className="cell-strong">{item.clientName}</td>
                      <td className="mono text-xs">{item.loanCode}</td>
                      <td className="numeric">#{String(item.number).padStart(2, '0')}</td>
                      <td>{dateShort(item.dueDate)}</td>
                      <td className="numeric">{money(item.outstandingCents, item.currency)}</td>
                      <td className="text-xs">{item.collectorName ?? 'Sin asignar'}</td>
                      <td>
                        {item.overdue ? <Badge tone="danger" dot>Vencida</Badge> : <Badge tone="neutral" dot>Próxima</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pagination
                page={agendaPage.page}
                totalPages={agendaPage.totalPages}
                total={agendaPage.total}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setPage(1);
                }}
                itemLabel="cuotas"
              />
            </>
          )}
        </div>
      )}

      {tab === 'assignments' && (
        <div className="table-wrap">
          {assignmentsQuery.isLoading ? (
            <LoadingBlock />
          ) : assignmentsPage.total === 0 ? (
            <EmptyState
              icon={<UserCheck size={20} />}
              title="Sin asignaciones activas"
              description="Asigna clientes a un cobrador para dar seguimiento a su cartera."
              action={
                hasPermission(PERMISSIONS.collectionsWrite) ? (
                  <Button variant="primary" onClick={openAssignment}>
                    Asignar cobrador
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <table className="table">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th>Préstamo</th>
                    <th>Cobrador</th>
                    <th>Vencido</th>
                    <th>Próximo contacto</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {assignmentsPage.items.map((assignment) => (
                    <tr key={assignment.id}>
                      <td className="cell-strong">{assignment.clientName}</td>
                      <td className="mono text-xs">{assignment.loanCode ?? 'Sin préstamo'}</td>
                      <td>{assignment.collectorName}</td>
                      <td className="numeric" style={{ color: assignment.overdueCents > 0 ? 'var(--danger)' : undefined }}>
                        {money(assignment.overdueCents)}
                      </td>
                      <td>{assignment.nextContactAt ? dateShort(assignment.nextContactAt) : '—'}</td>
                      <td>
                        <Badge tone={assignment.status === 'active' ? 'success' : 'neutral'}>{assignment.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pagination
                page={assignmentsPage.page}
                totalPages={assignmentsPage.totalPages}
                total={assignmentsPage.total}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setPage(1);
                }}
                itemLabel="asignaciones"
              />
            </>
          )}
        </div>
      )}

      {tab === 'activities' && (
        <div className="table-wrap">
          {activitiesQuery.isLoading ? (
            <LoadingBlock />
          ) : activitiesPage.total === 0 ? (
            <EmptyState
              icon={<ClipboardList size={20} />}
              title="Sin gestiones registradas"
              description="Registra llamadas, visitas y promesas de pago para tener trazabilidad del cobro."
              action={
                hasPermission(PERMISSIONS.collectionsWrite) ? (
                  <Button variant="primary" onClick={openActivity}>
                    Registrar gestión
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <table className="table">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th>Tipo</th>
                    <th>Fecha</th>
                    <th>Resultado</th>
                    <th>Promesa</th>
                    <th>Registró</th>
                    <th>Notas</th>
                  </tr>
                </thead>
                <tbody>
                  {activitiesPage.items.map((activity) => (
                    <tr key={activity.id}>
                      <td className="cell-strong">{activity.clientName}</td>
                      <td>{collectionType[activity.type] ?? activity.type}</td>
                      <td>{dateShort(activity.createdAt)}</td>
                      <td>{activity.outcome ?? '—'}</td>
                      <td className="numeric">
                        {activity.promiseAmountCents !== null ? money(activity.promiseAmountCents) : '—'}
                        {activity.promiseDate ? ` · ${dateShort(activity.promiseDate)}` : ''}
                        {activity.type === 'promise' ? (
                          <div className="table-actions-row">
                            <Badge
                              tone={
                                activity.promiseStatus === 'kept'
                                  ? 'success'
                                  : activity.promiseStatus === 'broken'
                                    ? 'danger'
                                    : 'warning'
                              }
                            >
                              {activity.promiseStatus === 'kept'
                                ? 'Cumplida'
                                : activity.promiseStatus === 'broken'
                                  ? 'Incumplida'
                                  : 'Pendiente'}
                            </Badge>
                            {hasPermission(PERMISSIONS.collectionsWrite) ? (
                              <select
                                className="select"
                                aria-label={`Estado de la promesa de ${activity.clientName}`}
                                value={activity.promiseStatus ?? 'pending'}
                                onChange={(event) =>
                                  void updatePromiseStatus(
                                    activity.id,
                                    event.target.value as 'pending' | 'kept' | 'broken',
                                  )
                                }
                              >
                                <option value="pending">Pendiente</option>
                                <option value="kept">Cumplida</option>
                                <option value="broken">Incumplida</option>
                              </select>
                            ) : null}
                          </div>
                        ) : null}
                      </td>
                      <td>{activity.createdByName ?? '—'}</td>
                      <td className="text-xs">{activity.notes ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pagination
                page={activitiesPage.page}
                totalPages={activitiesPage.totalPages}
                total={activitiesPage.total}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setPage(1);
                }}
                itemLabel="gestiones"
              />
            </>
          )}
        </div>
      )}

      <Modal
        open={assignmentOpen}
        onClose={() => setAssignmentOpen(false)}
        title="Asignar cobrador"
        subtitle="El cobrador verá este cliente en su agenda."
        size="xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAssignmentOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={() => void createAssignment()} loading={saving} icon={<UserCheck size={16} />}>
              Asignar
            </Button>
          </>
        }
      >
        {clientsQuery.isLoading ? (
          <LoadingBlock label="Cargando clientes…" />
        ) : clientsQuery.isError ? (
          <div className="alert alert-danger">{errorMessage(clientsQuery.error)}</div>
        ) : (
          <form
            className="stack client-form client-form--dense"
            onSubmit={(event) => {
              event.preventDefault();
              void createAssignment();
            }}
            noValidate
          >
            <section className="client-detail-card">
              <div className="client-detail-card-head">
                <h3 className="client-detail-title">
                  <UserCheck size={14} /> Datos de la asignación
                </h3>
                <span className="card-heading-meta">
                  {selectedAssignmentClient ? selectedAssignmentClient.code : 'Sin cliente'}
                </span>
              </div>

              <div className="payment-form-grid">
                <div className="field field-half">
                  <span className="field-label-row">
                    <label className="field-label" htmlFor={assignmentClientFieldId}>
                      Cliente <span className="req">*</span>
                    </label>
                  </span>
                  <SearchSelect
                    id={assignmentClientFieldId}
                    className="search-select--lg"
                    value={assignmentForm.clientId}
                    onChange={handleAssignmentClientChange}
                    options={clientSelectOptions}
                    ariaLabel="Cliente"
                    placeholder="Busca o selecciona un cliente…"
                    searchPlaceholder="Buscar por nombre o código…"
                  />
                  {assignmentErrors.clientId && <span className="field-error">{assignmentErrors.clientId}</span>}
                </div>

                <Select
                  label="Cobrador"
                  required
                  fieldClassName="field-half"
                  value={assignmentForm.collectorMemberId}
                  error={assignmentErrors.collectorMemberId}
                  onChange={(event) => {
                    setAssignmentForm({ ...assignmentForm, collectorMemberId: event.target.value });
                    setAssignmentErrors((current) => ({ ...current, collectorMemberId: undefined }));
                  }}
                  options={[{ value: '', label: 'Selecciona un cobrador…' }, ...collectorOptions]}
                />

                <Select
                  label="Préstamo (opcional)"
                  fieldClassName="field-half"
                  hint="Si lo dejas vacío, la asignación cubre toda la cartera del cliente."
                  disabled={!assignmentForm.clientId}
                  value={assignmentForm.loanId}
                  onChange={(event) => setAssignmentForm({ ...assignmentForm, loanId: event.target.value })}
                  options={[
                    {
                      value: '',
                      label: !assignmentForm.clientId ? 'Selecciona primero un cliente…' : 'Cartera completa del cliente',
                    },
                    ...assignmentLoans.map((loan) => ({
                      value: loan.id,
                      label: `${loan.code} · pendiente ${money(loan.metrics.outstandingCents, loan.currency)}`,
                    })),
                  ]}
                />

                <Input
                  label="Próximo contacto"
                  type="date"
                  fieldClassName="field-half"
                  value={assignmentForm.nextContactAt}
                  onChange={(event) => setAssignmentForm({ ...assignmentForm, nextContactAt: event.target.value })}
                />

                <Textarea
                  label="Notas"
                  fieldClassName="field-span-4"
                  rows={2}
                  value={assignmentForm.notes}
                  onChange={(event) => setAssignmentForm({ ...assignmentForm, notes: event.target.value })}
                  placeholder="Indicaciones para el cobrador (opcional)"
                />
              </div>
            </section>

            <section className="client-detail-card">
              <h3 className="client-detail-title">
                <Info size={14} /> Seguimiento
              </h3>
              <p className="field-hint">
                El cobrador verá este cliente en su agenda y podrá registrar gestiones. Si dejas el préstamo vacío,
                la asignación cubre toda la cartera del cliente.
              </p>
            </section>

            <button type="submit" className="visually-hidden" tabIndex={-1} aria-hidden="true" />
          </form>
        )}
      </Modal>

      <Modal
        open={activityOpen}
        onClose={() => setActivityOpen(false)}
        title="Registrar gestión de cobro"
        subtitle="Llamada, visita, mensaje o promesa de pago."
        size="xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setActivityOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={() => void createActivity()} loading={saving} icon={<ClipboardList size={16} />}>
              Guardar gestión
            </Button>
          </>
        }
      >
        {clientsQuery.isLoading ? (
          <LoadingBlock label="Cargando clientes…" />
        ) : clientsQuery.isError ? (
          <div className="alert alert-danger">{errorMessage(clientsQuery.error)}</div>
        ) : (
          <form
            className="stack client-form client-form--dense"
            onSubmit={(event) => {
              event.preventDefault();
              void createActivity();
            }}
            noValidate
          >
            <section className="client-detail-card">
              <div className="client-detail-card-head">
                <h3 className="client-detail-title">
                  <ClipboardList size={14} /> Datos de la gestión
                </h3>
                <span className="card-heading-meta">
                  {selectedActivityClient ? selectedActivityClient.code : 'Sin cliente'}
                </span>
              </div>

              <div className="payment-form-grid">
                <div className="field field-span-4">
                  <span className="field-label-row">
                    <label className="field-label" htmlFor={activityClientFieldId}>
                      Cliente <span className="req">*</span>
                    </label>
                  </span>
                  <SearchSelect
                    id={activityClientFieldId}
                    className="search-select--lg"
                    value={activityForm.clientId}
                    onChange={handleActivityClientChange}
                    options={clientSelectOptions}
                    ariaLabel="Cliente"
                    placeholder="Busca o selecciona un cliente…"
                    searchPlaceholder="Buscar por nombre o código…"
                  />
                  {activityErrors.clientId && <span className="field-error">{activityErrors.clientId}</span>}
                </div>

                <Select
                  label="Tipo"
                  fieldClassName="field-half"
                  value={activityForm.type}
                  onChange={(event) => setActivityForm({ ...activityForm, type: event.target.value })}
                  options={[
                    { value: 'call', label: 'Llamada' },
                    { value: 'visit', label: 'Visita' },
                    { value: 'message', label: 'Mensaje' },
                    { value: 'promise', label: 'Promesa de pago' },
                    { value: 'note', label: 'Nota' },
                  ]}
                />

                <Input
                  label="Resultado"
                  fieldClassName="field-half"
                  value={activityForm.outcome}
                  onChange={(event) => setActivityForm({ ...activityForm, outcome: event.target.value })}
                  placeholder="No contesta / prometió pagar…"
                />

                {activityForm.type === 'promise' && (
                  <>
                    <Input
                      label="Monto prometido"
                      inputMode="decimal"
                      fieldClassName="field-half"
                      value={activityForm.promiseAmount}
                      onChange={(event) => setActivityForm({ ...activityForm, promiseAmount: event.target.value })}
                      placeholder="0.00"
                    />
                    <Input
                      label="Fecha prometida"
                      type="date"
                      fieldClassName="field-half"
                      value={activityForm.promiseDate}
                      onChange={(event) => setActivityForm({ ...activityForm, promiseDate: event.target.value })}
                    />
                  </>
                )}

                <Textarea
                  label="Notas"
                  fieldClassName="field-span-4"
                  rows={2}
                  value={activityForm.notes}
                  onChange={(event) => setActivityForm({ ...activityForm, notes: event.target.value })}
                  placeholder="Detalle de la llamada, visita o acuerdo (opcional)"
                />
              </div>
            </section>

            <section className="client-detail-card">
              <h3 className="client-detail-title">
                <Info size={14} /> Seguimiento
              </h3>
              <p className="field-hint">La gestión queda asociada al cliente y visible para tu equipo.</p>
            </section>

            <button type="submit" className="visually-hidden" tabIndex={-1} aria-hidden="true" />
          </form>
        )}
      </Modal>

    </>
  );
}


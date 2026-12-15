import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, ClipboardList, Phone, UserCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/Field';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, LoadingBlock } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { TABLE_PAGE_SIZE } from '../../hooks/usePagination';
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

function paginate<T>(items: T[], page: number, pageSize: number) {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(Math.max(1, page), totalPages);
  return {
    items: items.slice((current - 1) * pageSize, current * pageSize),
    page: current,
    totalPages,
    total: items.length,
    pageSize,
  };
}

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

  const [assignmentForm, setAssignmentForm] = useState({ clientId: '', loanId: '', collectorMemberId: '', nextContactAt: '', notes: '' });
  const [activityForm, setActivityForm] = useState({
    clientId: '',
    loanId: '',
    type: 'call',
    outcome: '',
    notes: '',
    promiseAmount: '',
    promiseDate: '',
  });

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

  const createAssignment = async () => {
    if (!assignmentForm.clientId || !assignmentForm.collectorMemberId) {
      toast.error('Selecciona cliente y cobrador.');
      return;
    }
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
      refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const agendaPage = paginate(agendaQuery.data?.items ?? [], page, pageSize);
  const assignmentsPage = paginate(assignmentsQuery.data?.items ?? [], page, pageSize);
  const activitiesPage = paginate(activitiesQuery.data?.items ?? [], page, pageSize);

  const createActivity = async () => {
    if (!activityForm.clientId) {
      toast.error('Selecciona el cliente.');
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
              {item.label}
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
            <Button variant="secondary" icon={<ClipboardList size={16} />} onClick={() => setActivityOpen(true)}>
              Registrar gestión
            </Button>
          )}
          {hasPermission(PERMISSIONS.collectionsWrite) && (
            <Button variant="primary" icon={<UserCheck size={16} />} onClick={() => setAssignmentOpen(true)}>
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
                    <th className="text-right">Pendiente</th>
                    <th>Cobrador</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {agendaPage.items.map((item) => (
                    <tr key={item.installmentId}>
                      <td className="cell-strong">{item.clientName}</td>
                      <td className="mono" style={{ fontSize: 12 }}>{item.loanCode}</td>
                      <td className="numeric">#{String(item.number).padStart(2, '0')}</td>
                      <td>{dateShort(item.dueDate)}</td>
                      <td className="text-right numeric">{money(item.outstandingCents, item.currency)}</td>
                      <td style={{ fontSize: 12 }}>{item.collectorName ?? 'Sin asignar'}</td>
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
                  <Button variant="primary" onClick={() => setAssignmentOpen(true)}>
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
                    <th className="text-right">Vencido</th>
                    <th>Próximo contacto</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {assignmentsPage.items.map((assignment) => (
                    <tr key={assignment.id}>
                      <td className="cell-strong">{assignment.clientName}</td>
                      <td className="mono" style={{ fontSize: 12 }}>{assignment.loanCode ?? 'Sin préstamo'}</td>
                      <td>{assignment.collectorName}</td>
                      <td className="text-right numeric" style={{ color: assignment.overdueCents > 0 ? 'var(--danger)' : undefined }}>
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
                  <Button variant="primary" onClick={() => setActivityOpen(true)}>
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
                    <th className="text-right">Promesa</th>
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
                      <td className="text-right numeric">
                        {activity.promiseAmountCents !== null ? money(activity.promiseAmountCents) : '—'}
                        {activity.promiseDate ? ` · ${dateShort(activity.promiseDate)}` : ''}
                      </td>
                      <td>{activity.createdByName ?? '—'}</td>
                      <td style={{ fontSize: 12 }}>{activity.notes ?? '—'}</td>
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
        footer={
          <>
            <Button variant="ghost" onClick={() => setAssignmentOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={createAssignment} loading={saving}>
              Asignar
            </Button>
          </>
        }
      >
        <div className="stack">
          <Select
            label="Cliente"
            required
            value={assignmentForm.clientId}
            onChange={(event) => setAssignmentForm({ ...assignmentForm, clientId: event.target.value })}
            options={[
              { value: '', label: 'Selecciona…' },
              ...(clientsQuery.data?.items ?? []).map((client) => ({ value: client.id, label: `${client.fullName} · ${client.code}` })),
            ]}
          />
          <Select
            label="Préstamo (opcional)"
            value={assignmentForm.loanId}
            onChange={(event) => setAssignmentForm({ ...assignmentForm, loanId: event.target.value })}
            options={[
              { value: '', label: 'Cartera completa del cliente' },
              ...(loansQuery.data?.items ?? []).map((loan) => ({
                value: loan.id,
                label: `${loan.code} · ${loan.clientName}`,
              })),
            ]}
          />
          <Select
            label="Cobrador"
            required
            value={assignmentForm.collectorMemberId}
            onChange={(event) => setAssignmentForm({ ...assignmentForm, collectorMemberId: event.target.value })}
            options={[
              { value: '', label: 'Selecciona…' },
              ...(membersQuery.data?.items ?? [])
                .filter((member) => member.status === 'active')
                .map((member) => ({ value: member.memberId, label: `${member.fullName} · ${member.roleName}` })),
            ]}
          />
          <Input
            label="Próximo contacto"
            type="date"
            value={assignmentForm.nextContactAt}
            onChange={(event) => setAssignmentForm({ ...assignmentForm, nextContactAt: event.target.value })}
          />
          <Textarea
            label="Notas"
            value={assignmentForm.notes}
            onChange={(event) => setAssignmentForm({ ...assignmentForm, notes: event.target.value })}
          />
        </div>
      </Modal>

      <Modal
        open={activityOpen}
        onClose={() => setActivityOpen(false)}
        title="Registrar gestión de cobro"
        subtitle="Llamada, visita, mensaje o promesa de pago."
        footer={
          <>
            <Button variant="ghost" onClick={() => setActivityOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={createActivity} loading={saving}>
              Guardar gestión
            </Button>
          </>
        }
      >
        <div className="stack">
          <Select
            label="Cliente"
            required
            value={activityForm.clientId}
            onChange={(event) => setActivityForm({ ...activityForm, clientId: event.target.value })}
            options={[
              { value: '', label: 'Selecciona…' },
              ...(clientsQuery.data?.items ?? []).map((client) => ({ value: client.id, label: `${client.fullName} · ${client.code}` })),
            ]}
          />
          <div className="field-grid">
            <Select
              label="Tipo"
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
              value={activityForm.outcome}
              onChange={(event) => setActivityForm({ ...activityForm, outcome: event.target.value })}
              placeholder="No contesta / prometió pagar…"
            />
          </div>
          <Textarea
            label="Notas"
            value={activityForm.notes}
            onChange={(event) => setActivityForm({ ...activityForm, notes: event.target.value })}
          />
          {activityForm.type === 'promise' && (
            <div className="field-grid">
              <Input
                label="Monto prometido"
                inputMode="decimal"
                value={activityForm.promiseAmount}
                onChange={(event) => setActivityForm({ ...activityForm, promiseAmount: event.target.value })}
              />
              <Input
                label="Fecha prometida"
                type="date"
                value={activityForm.promiseDate}
                onChange={(event) => setActivityForm({ ...activityForm, promiseDate: event.target.value })}
              />
            </div>
          )}
          <div className="alert">
            <Phone size={15} />
            <span>La gestión queda asociada al cliente y visible para tu equipo.</span>
          </div>
        </div>
      </Modal>

    </>
  );
}


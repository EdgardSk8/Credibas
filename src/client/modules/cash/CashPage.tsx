import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, HandCoins, History, Landmark, Lock, Plus } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { FieldHint, Input, Select, Textarea } from '../../components/ui/Field';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, LoadingBlock } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { usePagination } from '../../hooks/usePagination';
import { api, errorMessage } from '../../lib/api';
import { dateShort, dateTime, money, currencyLabel } from '../../lib/format';
import { paymentMethod } from '../../lib/status';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../components/ui/Toasts';
import { PERMISSIONS } from '@shared/rbac';
import type { CashMovementSummary, CashRegisterSummary } from '@shared/types';

export function CashPage() {
  const { me, activeMembership, hasPermission } = useAuth();
  const currency = activeMembership?.currency ?? 'NIO';
  const queryClient = useQueryClient();
  const toast = useToast();

  const [openModal, setOpenModal] = useState(false);
  const [closeModal, setCloseModal] = useState(false);
  const [arqueoModal, setArqueoModal] = useState(false);
  const [movementModal, setMovementModal] = useState(false);
  const [selectedRegisterId, setSelectedRegisterId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [openingForm, setOpeningForm] = useState({ openingBalance: '0.00', notes: '' });
  const [closingForm, setClosingForm] = useState({ notes: '' });
  const [arqueoForm, setArqueoForm] = useState({ countedBalance: '', notes: '' });
  const [movementForm, setMovementForm] = useState({ direction: 'in', category: 'otro', amount: '', description: '' });

  const currentQuery = useQuery({
    queryKey: ['cash-current'],
    queryFn: () =>
      api.get<{ register: CashRegisterSummary | null; activeRegisters: CashRegisterSummary[] }>(
        '/api/cash/registers/current',
      ),
  });

  const ownRegister = currentQuery.data?.register ?? null;
  const activeRegisters = currentQuery.data?.activeRegisters ?? [];
  const isCollector = activeMembership?.role === 'collector';
  const register =
    activeRegisters.find((item) => item.id === selectedRegisterId) ?? ownRegister ?? activeRegisters[0] ?? null;
  const isOwnRegister = Boolean(register && me?.user.id === register.openedById);
  const isClosedPending = Boolean(register && register.status === 'closed' && !register.arquedAt);
  const canMove = Boolean(register && register.status === 'open' && isOwnRegister && hasPermission(PERMISSIONS.cashWrite));
  const canClose = Boolean(register && register.status === 'open' && isOwnRegister && hasPermission(PERMISSIONS.cashWrite));
  const canArq = isClosedPending && hasPermission(PERMISSIONS.cashClose) && !isCollector;

  const movementsQuery = useQuery({
    queryKey: ['cash-movements', register?.id],
    queryFn: () => api.get<{ items: CashMovementSummary[] }>(`/api/cash/registers/${register?.id}/movements`),
    enabled: Boolean(register?.id),
  });
  const clientPayments = (movementsQuery.data?.items ?? []).filter(
    (item) => item.direction === 'in' && item.sourceType === 'payment' && item.clientName,
  );
  const paymentsPage = usePagination(clientPayments);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['cash-current'] });
    void queryClient.invalidateQueries({ queryKey: ['cash-registers'] });
    void queryClient.invalidateQueries({ queryKey: ['cash-movements'] });
  };

  const openRegister = async () => {
    setSaving(true);
    try {
      await api.post('/api/cash/registers/open', {
        openingBalanceCents: Math.round(Number.parseFloat(openingForm.openingBalance.replace(',', '.')) * 100) || 0,
        notes: openingForm.notes.trim() || null,
      });
      toast.success('Caja abierta.');
      setOpenModal(false);
      setSelectedRegisterId(null);
      refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const closeRegister = async () => {
    if (!register) return;
    setSaving(true);
    try {
      await api.post(`/api/cash/registers/${register.id}/close`, {
        notes: closingForm.notes.trim() || null,
      });
      toast.success('Caja cerrada. Queda pendiente de arqueo del propietario.');
      setCloseModal(false);
      setClosingForm({ notes: '' });
      setSelectedRegisterId(register.id);
      refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const arquearRegister = async () => {
    if (!register) return;
    const counted = Math.round(Number.parseFloat(arqueoForm.countedBalance.replace(',', '.')) * 100);
    if (!Number.isFinite(counted) || counted < 0) {
      toast.error('Ingresa el efectivo contado.');
      return;
    }
    setSaving(true);
    try {
      const response = await api.post<{ differenceCents: number }>(`/api/cash/registers/${register.id}/arqueo`, {
        countedBalanceCents: counted,
        notes: arqueoForm.notes.trim() || null,
      });
      toast.success(
        response.differenceCents === 0
          ? 'Caja arqueada sin diferencias.'
          : `Caja arqueada con diferencia de ${money(response.differenceCents, currency)}.`,
      );
      setArqueoModal(false);
      setArqueoForm({ countedBalance: '', notes: '' });
      setSelectedRegisterId(null);
      refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const addMovement = async () => {
    if (!register) return;
    const cents = Math.round(Number.parseFloat(movementForm.amount.replace(',', '.')) * 100);
    if (!Number.isFinite(cents) || cents <= 0) {
      toast.error('Ingresa un monto válido.');
      return;
    }
    setSaving(true);
    try {
      await api.post(`/api/cash/registers/${register.id}/movements`, {
        direction: movementForm.direction,
        category: movementForm.category,
        amountCents: cents,
        description: movementForm.description.trim() || null,
      });
      toast.success('Movimiento registrado.');
      setMovementModal(false);
      setMovementForm({ direction: 'in', category: 'otro', amount: '', description: '' });
      refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  if (currentQuery.isLoading) return <LoadingBlock label="Cargando caja…" />;

  return (
    <>
      <div className="stack">
        {register && (
          <section className="card">
            <div className="summary-strip summary-strip--plain summary-strip--compact">
              <div className="stat stat-accent">
                <span className="stat-label">{register.status === 'open' ? 'Saldo en caja' : 'Saldo esperado'}</span>
                <strong className="stat-value">{money(register.balanceCents, currency)}</strong>
                <span className="stat-meta">Apertura: {money(register.openingBalanceCents, currency)}</span>
              </div>
              <div className="stat">
                <span className="stat-label">Ingresos</span>
                <strong className="stat-value text-accent">{money(register.incomeCents, currency)}</strong>
                <span className="stat-meta">Cobros y abonos</span>
              </div>
              <div className="stat">
                <span className="stat-label">Egresos</span>
                <strong className="stat-value text-danger">{money(register.expenseCents, currency)}</strong>
                <span className="stat-meta">Desembolsos y gastos</span>
              </div>
              <div className="stat">
                <span className="stat-label">{register.status === 'open' ? 'Abierta desde' : 'Caja cerrada'}</span>
                <strong className="stat-value">
                  {register.status === 'open'
                    ? dateShort(register.openedAt)
                    : register.closedAt
                      ? dateShort(register.closedAt)
                      : '—'}
                </strong>
                <span className="stat-meta">
                  {register.status === 'open' ? register.openedByName : register.closedByName ?? register.openedByName}
                </span>
              </div>
            </div>
          </section>
        )}

        <section className="card card-table">
          <div className="card-header">
            <div>
              <div className="card-title">
                Cajas abiertas
                <FieldHint
                  label="Cajas abiertas"
                  text="Una caja por cobrador. El cobrador la cierra y el propietario la arquea para confirmar el cierre."
                />
              </div>
            </div>
            <div className="card-header-actions">
              <Link to="/app/caja/historial" className="btn btn-secondary btn-sm">
                <History size={15} />
                <span>Historial</span>
              </Link>
              {!ownRegister && hasPermission(PERMISSIONS.cashWrite) && (
                <Button size="sm" variant="primary" icon={<Landmark size={15} />} onClick={() => setOpenModal(true)}>
                  Abrir caja
                </Button>
              )}
              {canMove && (
                <Button size="sm" variant="primary" icon={<Plus size={15} />} onClick={() => setMovementModal(true)}>
                  Movimiento manual
                </Button>
              )}
              {canClose && (
                <Button size="sm" variant="secondary" icon={<Lock size={15} />} onClick={() => setCloseModal(true)}>
                  Cerrar caja
                </Button>
              )}
              {canArq && (
                <Button size="sm" variant="primary" icon={<CheckCircle2 size={15} />} onClick={() => setArqueoModal(true)}>
                  Arquear caja
                </Button>
              )}
            </div>
          </div>
          <div className="table-wrap">
            {activeRegisters.length === 0 ? (
              <EmptyState
                icon={<Landmark size={20} />}
                title="No hay caja abierta"
                description="Abre tu caja al iniciar el día para registrar cobros en efectivo y egresos."
              />
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Cobrador</th>
                    <th>Abierta</th>
                    <th>Caja cerrada</th>
                    <th>Saldo</th>
                    <th>Ingresos</th>
                    <th>Egresos</th>
                    <th aria-label="Acción" />
                  </tr>
                </thead>
                <tbody>
                  {activeRegisters.map((item) => {
                    const pendingArqueo = item.status === 'closed' && !item.arquedAt;
                    return (
                      <tr key={item.id}>
                        <td className="cell-strong">{item.openedByName}</td>
                        <td>{dateTime(item.openedAt)}</td>
                        <td>{item.closedAt ? dateTime(item.closedAt) : 'No'}</td>
                        <td className="numeric cell-strong">{money(item.balanceCents, currency)}</td>
                        <td className="numeric text-accent">{money(item.incomeCents, currency)}</td>
                        <td className="numeric text-danger">{money(item.expenseCents, currency)}</td>
                        <td>
                          {register?.id === item.id ? (
                            <Badge tone={pendingArqueo ? 'warning' : 'accent'}>
                              {pendingArqueo ? 'Por arquear' : 'Abierta'}
                            </Badge>
                          ) : (
                            <Button
                              size="sm"
                              variant="secondary"
                              aria-label={`Ver caja de ${item.openedByName}`}
                              onClick={() => setSelectedRegisterId(item.id)}
                            >
                              Ver
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>

        {register && (
          <section className="card card-table">
            <div className="card-header">
              <div>
                <div className="card-title">Clientes que le pagaron a {register.openedByName}</div>
                <div className="card-subtitle">Cobros en efectivo de clientes registrados en esta caja.</div>
              </div>
            </div>
            <div className="table-wrap">
              {movementsQuery.isLoading ? (
                <LoadingBlock />
              ) : clientPayments.length === 0 ? (
                <EmptyState
                  icon={<HandCoins size={20} />}
                  title="Sin cobros de clientes"
                  description="Los pagos en efectivo de clientes aparecerán aquí con su hora, préstamo y monto."
                />
              ) : (
                <>
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Cliente</th>
                        <th>Préstamo</th>
                        <th>Hora</th>
                        <th>Método</th>
                        <th>Referencia</th>
                        <th>Monto</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paymentsPage.pageItems.map((payment) => (
                        <tr key={payment.id}>
                          <td className="cell-strong">{payment.clientName ?? '—'}</td>
                          <td>{payment.loanCode ?? '—'}</td>
                          <td>{dateTime(payment.createdAt)}</td>
                          <td>
                            {payment.paymentMethod
                              ? paymentMethod[payment.paymentMethod] ?? payment.paymentMethod
                              : '—'}
                          </td>
                          <td className="text-xs">{payment.paymentReference ?? '—'}</td>
                          <td className="numeric cell-strong text-accent">
                            + {money(payment.amountCents, payment.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <Pagination
                    page={paymentsPage.page}
                    totalPages={paymentsPage.totalPages}
                    total={paymentsPage.total}
                    pageSize={paymentsPage.pageSize}
                    onPageChange={paymentsPage.setPage}
                    onPageSizeChange={paymentsPage.setPageSize}
                    itemLabel="cobros"
                  />
                </>
              )}
            </div>
          </section>
        )}
      </div>
      <Modal
        open={openModal}
        onClose={() => setOpenModal(false)}
        title="Abrir caja"
        subtitle="Registra el efectivo inicial con el que empiezas el día."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpenModal(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={openRegister} loading={saving}>
              Abrir caja
            </Button>
          </>
        }
      >
        <div className="stack">
          <Input
            label="Saldo inicial"
            inputMode="decimal"
            value={openingForm.openingBalance}
            onChange={(event) => setOpeningForm({ ...openingForm, openingBalance: event.target.value })}
            suffix={currencyLabel(currency)}
          />
          <Textarea
            label="Notas"
            value={openingForm.notes}
            onChange={(event) => setOpeningForm({ ...openingForm, notes: event.target.value })}
          />
        </div>
      </Modal>

      <Modal
        open={closeModal}
        onClose={() => setCloseModal(false)}
        title="Cerrar caja"
        subtitle={register ? `${register.openedByName} · Saldo esperado: ${money(register.balanceCents, currency)}` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCloseModal(false)}>
              Cancelar
            </Button>
            <Button variant="secondary" onClick={closeRegister} loading={saving}>
              Cerrar caja
            </Button>
          </>
        }
      >
        <div className="stack">
          <p className="field-hint">
            Al cerrar, la caja queda pendiente de arqueo. El propietario o un administrador confirmará el efectivo
            contado.
          </p>
          <Textarea
            label="Notas del cierre"
            value={closingForm.notes}
            onChange={(event) => setClosingForm({ notes: event.target.value })}
            placeholder="Novedades del turno, comprobantes entregados…"
          />
        </div>
      </Modal>

      <Modal
        open={arqueoModal}
        onClose={() => setArqueoModal(false)}
        title="Arquear caja"
        subtitle={
          register
            ? `${register.openedByName} · Esperado: ${money(register.expectedBalanceCents ?? register.balanceCents, currency)}`
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setArqueoModal(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={arquearRegister} loading={saving}>
              Confirmar arqueo
            </Button>
          </>
        }
      >
        <div className="stack">
          <Input
            label="Efectivo contado"
            inputMode="decimal"
            value={arqueoForm.countedBalance}
            onChange={(event) => setArqueoForm({ ...arqueoForm, countedBalance: event.target.value })}
            suffix={currencyLabel(currency)}
            hint="Cuenta el efectivo físico recibido antes de confirmar."
          />
          <Textarea
            label="Notas del arqueo"
            value={arqueoForm.notes}
            onChange={(event) => setArqueoForm({ ...arqueoForm, notes: event.target.value })}
            placeholder="Diferencias, faltantes o sobrantes…"
          />
        </div>
      </Modal>

      <Modal
        open={movementModal}
        onClose={() => setMovementModal(false)}
        title="Movimiento manual"
        subtitle="Para gastos o ajustes que no provienen de un pago."
        footer={
          <>
            <Button variant="ghost" onClick={() => setMovementModal(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={addMovement} loading={saving}>
              Registrar
            </Button>
          </>
        }
      >
        <div className="stack">
          <div className="field-grid-2">
            <Select
              label="Tipo"
              value={movementForm.direction}
              onChange={(event) => setMovementForm({ ...movementForm, direction: event.target.value })}
              options={[
                { value: 'in', label: 'Ingreso' },
                { value: 'out', label: 'Egreso' },
              ]}
            />
            <Select
              label="Categoría"
              value={movementForm.category}
              onChange={(event) => setMovementForm({ ...movementForm, category: event.target.value })}
              options={[
                { value: 'gasto', label: 'Gasto' },
                { value: 'ajuste', label: 'Ajuste' },
                { value: 'otro', label: 'Otro' },
                { value: 'capital', label: 'Capital' },
                { value: 'interes', label: 'Interés' },
                { value: 'mora', label: 'Mora' },
              ]}
            />
          </div>
          <Input
            label="Monto"
            inputMode="decimal"
            value={movementForm.amount}
            onChange={(event) => setMovementForm({ ...movementForm, amount: event.target.value })}
            suffix={currencyLabel(currency)}
          />
          <Textarea
            label="Descripción"
            value={movementForm.description}
            onChange={(event) => setMovementForm({ ...movementForm, description: event.target.value })}
          />
        </div>
      </Modal>
    </>
  );
}

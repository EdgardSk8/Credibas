import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, CheckCircle2, Eye, HandCoins, History, Info, Landmark, Lock, Plus, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { FieldHint, Input, Select, Textarea } from '../../components/ui/Field';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, LoadingBlock } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { api, errorMessage } from '../../lib/api';
import { dateShort, dateTime, money, currencyLabel } from '../../lib/format';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../components/ui/Toasts';
import { PERMISSIONS } from '@shared/rbac';
import type { CashRegisterSummary } from '@shared/types';
import { CashDetailModal } from './CashDetailModal';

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
  const [detailRegisterId, setDetailRegisterId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [openingForm, setOpeningForm] = useState({ openingBalance: '0.00', notes: '' });
  const [closingForm, setClosingForm] = useState({ notes: '' });
  const [arqueoForm, setArqueoForm] = useState({ countedBalance: '', notes: '' });
  const [movementForm, setMovementForm] = useState({ direction: 'in', category: 'otro', amount: '', description: '' });
  const [arqueoError, setArqueoError] = useState<string | undefined>();
  const [movementError, setMovementError] = useState<string | undefined>();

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
      setOpeningForm({ openingBalance: '0.00', notes: '' });
      setSelectedRegisterId(null);
      refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const openOpenModal = () => {
    setOpeningForm({ openingBalance: '0.00', notes: '' });
    setOpenModal(true);
  };

  const openCloseModal = () => {
    setClosingForm({ notes: '' });
    setCloseModal(true);
  };

  const openArqueoModal = () => {
    setArqueoForm({ countedBalance: '', notes: '' });
    setArqueoError(undefined);
    setArqueoModal(true);
  };

  const openMovementModal = () => {
    setMovementForm({ direction: 'in', category: 'otro', amount: '', description: '' });
    setMovementError(undefined);
    setMovementModal(true);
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
      setArqueoError('Ingresa el efectivo contado.');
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
      setArqueoError(undefined);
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
      setMovementError('Ingresa un monto válido.');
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
      setMovementError(undefined);
      refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const expectedArqueo = register ? (register.expectedBalanceCents ?? register.balanceCents) : 0;
  const parsedCounted = arqueoForm.countedBalance.trim()
    ? Number.parseFloat(arqueoForm.countedBalance.replace(',', '.'))
    : Number.NaN;
  const countedArqueo = Number.isFinite(parsedCounted) && parsedCounted >= 0 ? Math.round(parsedCounted * 100) : null;
  const arqueoDifference = countedArqueo === null ? null : countedArqueo - expectedArqueo;
  const registerStatusLabel =
    register?.status === 'open' ? 'Abierta' : register?.arquedAt ? 'Arqueada' : 'Por arquear';

  if (currentQuery.isLoading) return <LoadingBlock label="Cargando caja…" />;

  return (
    <>
      <div className="stack">
        {register && (
          <section className="cash-summary">
            <div className="cash-summary-head">
              <h3 className="client-detail-title">
                <Landmark size={14} /> Resumen de caja
              </h3>
              <div className="card-head-actions">
                <span className="card-heading-meta">
                  {register.openedByName} · {registerStatusLabel}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<HandCoins size={14} />}
                  onClick={() => setDetailRegisterId(register.id)}
                >
                  Ver detalle
                </Button>
              </div>
            </div>
            <div className="kpi-grid">
              <div className="kpi is-accent">
                <span className="kpi-label">{register.status === 'open' ? 'Saldo en caja' : 'Saldo esperado'}</span>
                <span className="kpi-value">{money(register.balanceCents, currency)}</span>
                <span className="kpi-meta">
                  <Wallet size={13} />
                  <span>Apertura: {money(register.openingBalanceCents, currency)}</span>
                </span>
              </div>
              <div className="kpi">
                <span className="kpi-label">Ingresos</span>
                <span className="kpi-value" style={{ color: 'var(--success)' }}>
                  {money(register.incomeCents, currency)}
                </span>
                <span className="kpi-meta">
                  <TrendingUp size={13} style={{ color: 'var(--success)' }} />
                  <span>Cobros y abonos</span>
                </span>
              </div>
              <div className="kpi">
                <span className="kpi-label">Egresos</span>
                <span className="kpi-value" style={{ color: 'var(--danger)' }}>
                  {money(register.expenseCents, currency)}
                </span>
                <span className="kpi-meta">
                  <TrendingDown size={13} style={{ color: 'var(--danger)' }} />
                  <span>Desembolsos y gastos</span>
                </span>
              </div>
              <div className="kpi">
                <span className="kpi-label">{register.status === 'open' ? 'Abierta desde' : 'Caja cerrada'}</span>
                <span className="kpi-value">
                  {register.status === 'open'
                    ? dateShort(register.openedAt)
                    : register.closedAt
                      ? dateShort(register.closedAt)
                      : '—'}
                </span>
                <span className="kpi-meta">
                  <CalendarClock size={13} />
                  <span>
                    {register.status === 'open' ? register.openedByName : register.closedByName ?? register.openedByName}
                  </span>
                </span>
              </div>
            </div>
          </section>
        )}

        <section className="client-detail-card">
          <div className="client-detail-card-head">
            <h3 className="client-detail-title">
              <Landmark size={14} /> Cajas abiertas
              <FieldHint
                label="Cajas abiertas"
                text="Una caja por cobrador. El cobrador la cierra y el propietario la arquea para confirmar el cierre."
              />
            </h3>
            <div className="card-head-actions">
              <Link to="/app/caja/historial" className="btn btn-secondary btn-sm">
                <History size={15} />
                <span>Historial</span>
              </Link>
              {!ownRegister && hasPermission(PERMISSIONS.cashWrite) && (
                <Button size="sm" variant="primary" icon={<Landmark size={15} />} onClick={openOpenModal}>
                  Abrir caja
                </Button>
              )}
              {canMove && (
                <Button size="sm" variant="primary" icon={<Plus size={15} />} onClick={openMovementModal}>
                  Movimiento manual
                </Button>
              )}
              {canClose && (
                <Button size="sm" variant="danger" icon={<Lock size={15} />} onClick={openCloseModal}>
                  Cerrar caja
                </Button>
              )}
              {canArq && (
                <Button size="sm" variant="primary" icon={<CheckCircle2 size={15} />} onClick={openArqueoModal}>
                  Arquear caja
                </Button>
              )}
            </div>
          </div>
          <div className="table-wrap table-wrap--plain">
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
                    <th>Estado</th>
                    <th className="cell-center">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {activeRegisters.map((item) => {
                    const isOpen = item.status === 'open';
                    const isArqued = Boolean(item.arquedAt);
                    return (
                      <tr key={item.id}>
                        <td className="cell-strong">{item.openedByName}</td>
                        <td>{dateTime(item.openedAt)}</td>
                        <td>{item.closedAt ? dateTime(item.closedAt) : 'No'}</td>
                        <td className="numeric cell-strong">{money(item.balanceCents, currency)}</td>
                        <td className="numeric text-accent">{money(item.incomeCents, currency)}</td>
                        <td className="numeric text-danger">{money(item.expenseCents, currency)}</td>
                        <td>
                          <Badge tone={isOpen ? 'accent' : isArqued ? 'success' : 'danger'}>
                            {isOpen ? 'Abierta' : isArqued ? 'Arqueada' : 'Por arquear'}
                          </Badge>
                        </td>
                        <td className="cell-actions cell-center">
                          <div className="row" style={{ justifyContent: 'center' }}>
                            <button
                              type="button"
                              className="icon-button"
                              aria-label={`Ver caja de ${item.openedByName}`}
                              title="Ver detalle"
                              onClick={() => {
                                setSelectedRegisterId(item.id);
                                setDetailRegisterId(item.id);
                              }}
                            >
                              <Eye size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>

      </div>
      <CashDetailModal registerId={detailRegisterId} onClose={() => setDetailRegisterId(null)} />
      <Modal
        open={openModal}
        onClose={() => setOpenModal(false)}
        title="Abrir caja"
        subtitle="Registra el efectivo inicial con el que empiezas el día."
        size="xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpenModal(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={() => void openRegister()} loading={saving} icon={<Landmark size={16} />}>
              Abrir caja
            </Button>
          </>
        }
      >
        <form
          className="stack client-form client-form--dense"
          onSubmit={(event) => {
            event.preventDefault();
            void openRegister();
          }}
          noValidate
        >
          <section className="client-detail-card">
            <div className="client-detail-card-head">
              <h3 className="client-detail-title">
                <Landmark size={14} /> Apertura de caja
              </h3>
              <span className="card-heading-meta">Moneda: {currencyLabel(currency)}</span>
            </div>
            <div className="payment-form-grid">
              <Input
                label="Saldo inicial"
                inputMode="decimal"
                fieldClassName="field-span-4"
                value={openingForm.openingBalance}
                onChange={(event) => setOpeningForm({ ...openingForm, openingBalance: event.target.value })}
                suffix={currencyLabel(currency)}
                hint="Efectivo físico con el que inicia el turno."
              />
              <Textarea
                label="Notas"
                fieldClassName="field-span-4"
                rows={2}
                value={openingForm.notes}
                onChange={(event) => setOpeningForm({ ...openingForm, notes: event.target.value })}
                placeholder="Detalle del turno o entrega de efectivo (opcional)"
              />
            </div>
          </section>

          <section className="client-detail-card">
            <h3 className="client-detail-title">
              <Info size={14} /> Seguimiento
            </h3>
            <p className="field-hint">
              La caja se abre a tu nombre. Los cobros en efectivo que registres se suman a esta caja hasta que la
              cierres.
            </p>
          </section>

          <button type="submit" className="visually-hidden" tabIndex={-1} aria-hidden="true" />
        </form>
      </Modal>

      <Modal
        open={closeModal}
        onClose={() => setCloseModal(false)}
        title="Cerrar caja"
        subtitle={register ? `${register.openedByName} · Saldo esperado: ${money(register.balanceCents, currency)}` : undefined}
        size="xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCloseModal(false)}>
              Cancelar
            </Button>
            <Button variant="danger" onClick={() => void closeRegister()} loading={saving} icon={<Lock size={16} />}>
              Cerrar caja
            </Button>
          </>
        }
      >
        <form
          className="stack client-form client-form--dense"
          onSubmit={(event) => {
            event.preventDefault();
            void closeRegister();
          }}
          noValidate
        >
          <section className="client-detail-card">
            <div className="client-detail-card-head">
              <h3 className="client-detail-title">
                <Lock size={14} /> Cierre de caja
              </h3>
              <span className="card-heading-meta">
                {register ? `${register.openedByName}` : 'Sin caja'}
              </span>
            </div>
            <div className="payment-form-grid">
              <Textarea
                label="Notas del cierre"
                fieldClassName="field-span-4"
                rows={2}
                value={closingForm.notes}
                onChange={(event) => setClosingForm({ notes: event.target.value })}
                placeholder="Novedades del turno, comprobantes entregados…"
              />
            </div>
          </section>

          <section className="client-detail-card">
            <h3 className="client-detail-title">
              <Info size={14} /> Seguimiento
            </h3>
            <p className="field-hint">
              Al cerrar, la caja queda pendiente de arqueo. El propietario o un administrador confirmará el efectivo
              contado.
            </p>
          </section>

          <button type="submit" className="visually-hidden" tabIndex={-1} aria-hidden="true" />
        </form>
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
        size="xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setArqueoModal(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={() => void arquearRegister()} loading={saving} icon={<CheckCircle2 size={16} />}>
              Confirmar arqueo
            </Button>
          </>
        }
      >
        <form
          className="stack client-form client-form--dense"
          onSubmit={(event) => {
            event.preventDefault();
            void arquearRegister();
          }}
          noValidate
        >
          <section className="client-detail-card">
            <div className="client-detail-card-head">
              <h3 className="client-detail-title">
                <CheckCircle2 size={14} /> Arqueo de caja
              </h3>
              <span className="card-heading-meta">
                Esperado: {money(expectedArqueo, currency)}
              </span>
            </div>
            <div className="payment-form-grid">
              <Input
                label="Efectivo contado"
                required
                inputMode="decimal"
                fieldClassName="field-span-4"
                value={arqueoForm.countedBalance}
                error={arqueoError}
                onChange={(event) => {
                  setArqueoForm({ ...arqueoForm, countedBalance: event.target.value });
                  setArqueoError(undefined);
                }}
                suffix={currencyLabel(currency)}
                hint="Cuenta el efectivo físico recibido antes de confirmar."
              />
            </div>

            <div className="totals-panel">
              <div className="totals-grid">
                <div className="stat total-tile">
                  <span className="stat-label">Esperado</span>
                  <strong className="stat-value text-lg">{money(expectedArqueo, currency)}</strong>
                  <span className="stat-meta">Según movimientos</span>
                </div>
                <div className={`stat total-tile${countedArqueo !== null ? ' total-tile--accent' : ''}`}>
                  <span className="stat-label">Contado</span>
                  <strong className="stat-value text-lg">
                    {countedArqueo !== null ? money(countedArqueo, currency) : '—'}
                  </strong>
                  <span className="stat-meta">Efectivo físico</span>
                </div>
                <div
                  className={`stat total-tile${
                    arqueoDifference === null ? '' : arqueoDifference === 0 ? ' total-tile--success' : ' total-tile--danger'
                  }`}
                >
                  <span className="stat-label">Diferencia</span>
                  <strong className="stat-value text-lg">
                    {arqueoDifference !== null ? money(arqueoDifference, currency) : '—'}
                  </strong>
                  <span className="stat-meta">
                    {arqueoDifference === null
                      ? 'Ingresa el efectivo contado'
                      : arqueoDifference === 0
                        ? 'Sin diferencias'
                        : arqueoDifference < 0
                          ? 'Faltante'
                          : 'Sobrante'}
                  </span>
                </div>
              </div>
            </div>

            <div className="payment-form-grid">
              <Textarea
                label="Notas del arqueo"
                fieldClassName="field-span-4"
                rows={2}
                value={arqueoForm.notes}
                onChange={(event) => setArqueoForm({ ...arqueoForm, notes: event.target.value })}
                placeholder="Diferencias, faltantes o sobrantes…"
              />
            </div>
          </section>

          <section className="client-detail-card">
            <h3 className="client-detail-title">
              <Info size={14} /> Seguimiento
            </h3>
            <p className="field-hint">
              Al confirmar, la caja queda arqueada con el efectivo contado y la diferencia calculada.
            </p>
          </section>

          <button type="submit" className="visually-hidden" tabIndex={-1} aria-hidden="true" />
        </form>
      </Modal>

      <Modal
        open={movementModal}
        onClose={() => setMovementModal(false)}
        title="Movimiento manual"
        subtitle="Para gastos o ajustes que no provienen de un pago."
        size="xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setMovementModal(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={() => void addMovement()} loading={saving} icon={<Plus size={16} />}>
              Registrar
            </Button>
          </>
        }
      >
        <form
          className="stack client-form client-form--dense"
          onSubmit={(event) => {
            event.preventDefault();
            void addMovement();
          }}
          noValidate
        >
          <section className="client-detail-card">
            <div className="client-detail-card-head">
              <h3 className="client-detail-title">
                <Plus size={14} /> Datos del movimiento
              </h3>
              <span className="card-heading-meta">
                {register ? `Caja de ${register.openedByName}` : 'Sin caja'}
              </span>
            </div>
            <div className="payment-form-grid">
              <div className="field field-half">
                <span className="field-label-row">
                  <span className="field-label">Tipo</span>
                </span>
                <div className="segmented" role="group" aria-label="Tipo de movimiento">
                  <button
                    type="button"
                    className="tab"
                    aria-pressed={movementForm.direction === 'in'}
                    onClick={() => setMovementForm({ ...movementForm, direction: 'in' })}
                  >
                    Ingreso
                  </button>
                  <button
                    type="button"
                    className="tab"
                    aria-pressed={movementForm.direction === 'out'}
                    onClick={() => setMovementForm({ ...movementForm, direction: 'out' })}
                  >
                    Egreso
                  </button>
                </div>
              </div>

              <Select
                label="Categoría"
                fieldClassName="field-half"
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

              <Input
                label="Monto"
                required
                inputMode="decimal"
                fieldClassName="field-span-4"
                value={movementForm.amount}
                error={movementError}
                onChange={(event) => {
                  setMovementForm({ ...movementForm, amount: event.target.value });
                  setMovementError(undefined);
                }}
                suffix={currencyLabel(currency)}
                placeholder="0.00"
              />

              <Textarea
                label="Descripción"
                fieldClassName="field-span-4"
                rows={2}
                value={movementForm.description}
                onChange={(event) => setMovementForm({ ...movementForm, description: event.target.value })}
                placeholder="Motivo del ingreso o egreso (opcional)"
              />
            </div>
          </section>

          <section className="client-detail-card">
            <h3 className="client-detail-title">
              <Info size={14} /> Seguimiento
            </h3>
            <p className="field-hint">
              Los movimientos manuales se suman o restan al saldo de la caja y quedan registrados en su historial.
            </p>
          </section>

          <button type="submit" className="visually-hidden" tabIndex={-1} aria-hidden="true" />
        </form>
      </Modal>
    </>
  );
}

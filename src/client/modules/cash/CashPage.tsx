import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownLeft, Landmark, Lock, Plus } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { ColumnSelector } from '../../components/ui/ColumnSelector';
import { FieldHint, Input, Select, Textarea } from '../../components/ui/Field';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, LoadingBlock } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { usePagination } from '../../hooks/usePagination';
import { api, errorMessage } from '../../lib/api';
import { dateShort, dateTime, money, currencyLabel } from '../../lib/format';
import { cashCategory } from '../../lib/status';
import { useAuth } from '../../hooks/useAuth';
import { useHiddenColumns } from '../../hooks/useHiddenColumns';
import { useToast } from '../../components/ui/Toasts';
import { PERMISSIONS } from '@shared/rbac';
import type { CashMovementSummary, CashRegisterSummary } from '@shared/types';

const MOVEMENT_COLUMNS = [
  { key: 'time', label: 'Hora' },
  { key: 'type', label: 'Tipo' },
  { key: 'category', label: 'Categoría' },
  { key: 'description', label: 'Descripción' },
  { key: 'amount', label: 'Monto' },
  { key: 'createdBy', label: 'Registró' },
] as const;

const HISTORY_COLUMNS = [
  { key: 'openedBy', label: 'Cobrador' },
  { key: 'openedAt', label: 'Fecha de apertura' },
  { key: 'closedAt', label: 'Fecha de cierre' },
  { key: 'closedBy', label: 'Cerró' },
  { key: 'openingBalance', label: 'Saldo de apertura' },
  { key: 'expectedBalance', label: 'Esperado' },
  { key: 'countedBalance', label: 'Contado' },
  { key: 'difference', label: 'Diferencia' },
  { key: 'status', label: 'Estado' },
] as const;

const HIDDEN_COLUMNS_KEY = 'credibas.cash.hiddenColumns';
const HISTORY_HIDDEN_COLUMNS_KEY = 'credibas.cash.historyHiddenColumns';

export function CashPage() {
  const { activeMembership, hasPermission } = useAuth();
  const currency = activeMembership?.currency ?? 'NIO';
  const queryClient = useQueryClient();
  const toast = useToast();
  const { hidden: hiddenColumns, isVisible: showColumn, toggle: toggleColumn, reset: resetColumns } =
    useHiddenColumns(HIDDEN_COLUMNS_KEY, MOVEMENT_COLUMNS);
  const {
    hidden: hiddenHistoryColumns,
    isVisible: showHistoryColumn,
    toggle: toggleHistoryColumn,
    reset: resetHistoryColumns,
  } = useHiddenColumns(HISTORY_HIDDEN_COLUMNS_KEY, HISTORY_COLUMNS);

  const [openModal, setOpenModal] = useState(false);
  const [closeModal, setCloseModal] = useState(false);
  const [movementModal, setMovementModal] = useState(false);
  const [selectedRegisterId, setSelectedRegisterId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [openingForm, setOpeningForm] = useState({ openingBalance: '0.00', notes: '' });
  const [closingForm, setClosingForm] = useState({ countedBalance: '', notes: '' });
  const [movementForm, setMovementForm] = useState({ direction: 'in', category: 'otro', amount: '', description: '' });

  const currentQuery = useQuery({
    queryKey: ['cash-current'],
    queryFn: () =>
      api.get<{ register: CashRegisterSummary | null; openRegisters: CashRegisterSummary[] }>(
        '/api/cash/registers/current',
      ),
  });

  const historyQuery = useQuery({
    queryKey: ['cash-registers'],
    queryFn: () => api.get<{ items: CashRegisterSummary[] }>('/api/cash/registers'),
  });

  const ownRegister = currentQuery.data?.register ?? null;
  const openRegisters = currentQuery.data?.openRegisters ?? [];
  const isCollector = activeMembership?.role === 'collector';
  const register =
    openRegisters.find((item) => item.id === selectedRegisterId) ?? ownRegister ?? openRegisters[0] ?? null;
  const canOperateSelected = Boolean(register) && (!isCollector || register?.id === ownRegister?.id);

  const movementsQuery = useQuery({
    queryKey: ['cash-movements', register?.id],
    queryFn: () => api.get<{ items: CashMovementSummary[] }>(`/api/cash/registers/${register?.id}/movements`),
    enabled: Boolean(register?.id),
  });

  const movementsPage = usePagination(movementsQuery.data?.items ?? []);
  const historyPage = usePagination(historyQuery.data?.items ?? []);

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
    const counted = Math.round(Number.parseFloat(closingForm.countedBalance.replace(',', '.')) * 100);
    if (!Number.isFinite(counted) || counted < 0) {
      toast.error('Ingresa el efectivo contado.');
      return;
    }
    setSaving(true);
    try {
      const response = await api.post<{ differenceCents: number }>(`/api/cash/registers/${register.id}/close`, {
        countedBalanceCents: counted,
        notes: closingForm.notes.trim() || null,
      });
      toast.success(
        response.differenceCents === 0
          ? 'Caja cerrada sin diferencias.'
          : `Caja cerrada con diferencia de ${money(response.differenceCents, currency)}.`,
      );
      setCloseModal(false);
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
      <div className="toolbar toolbar--records toolbar--cash">
        <div className="toolbar-end">
          {!ownRegister && hasPermission(PERMISSIONS.cashClose) && (
            <Button variant="primary" icon={<Landmark size={16} />} onClick={() => setOpenModal(true)}>
              Abrir caja
            </Button>
          )}
          {register && canOperateSelected && hasPermission(PERMISSIONS.cashWrite) && (
            <Button variant="primary" icon={<Plus size={16} />} onClick={() => setMovementModal(true)}>
              Movimiento manual
            </Button>
          )}
          {register && canOperateSelected && hasPermission(PERMISSIONS.cashClose) && (
            <Button variant="secondary" icon={<Lock size={16} />} onClick={() => setCloseModal(true)}>
              Cerrar caja
            </Button>
          )}
        </div>
      </div>

      <div className="stack">
        {!isCollector && openRegisters.length > 0 && (
          <section className="card card-table">
            <div className="card-header">
              <div>
                <div className="card-title">Cajas abiertas</div>
                <div className="card-subtitle">
                  Una caja por cobrador. Selecciona una para ver sus movimientos y arquearla.
                </div>
              </div>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Cobrador</th>
                    <th>Abierta</th>
                    <th>Saldo</th>
                    <th>Ingresos</th>
                    <th>Egresos</th>
                    <th aria-label="Acción" />
                  </tr>
                </thead>
                <tbody>
                  {openRegisters.map((item) => (
                    <tr key={item.id}>
                      <td className="cell-strong">{item.openedByName}</td>
                      <td>{dateTime(item.openedAt)}</td>
                      <td className="numeric cell-strong">{money(item.balanceCents, currency)}</td>
                      <td className="numeric text-accent">{money(item.incomeCents, currency)}</td>
                      <td className="numeric text-danger">{money(item.expenseCents, currency)}</td>
                      <td>
                        {register?.id === item.id ? (
                          <Badge tone="accent">Viendo</Badge>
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
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {!register ? (
          <div className="table-wrap">
            <EmptyState
              icon={<Landmark size={20} />}
              title="No hay caja abierta"
              description="Abre la caja al iniciar el día para registrar cobros en efectivo y egresos."
              action={
                hasPermission(PERMISSIONS.cashClose) ? (
                  <Button variant="primary" icon={<Landmark size={16} />} onClick={() => setOpenModal(true)}>
                    Abrir caja
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            <section className="card">
              <div className="summary-strip summary-strip--plain summary-strip--compact">
                <div className="stat stat-accent">
                  <span className="stat-label">Saldo en caja</span>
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
                  <span className="stat-label">Abierta desde</span>
                  <strong className="stat-value">{dateShort(register.openedAt)}</strong>
                  <span className="stat-meta">{register.openedByName}</span>
                </div>
              </div>
            </section>

            <section className="card card-table">
              <div className="card-header">
                <div>
                  <div className="card-title">
                    Movimientos de la caja
                    <FieldHint
                      label="Movimientos de la caja"
                      text="Cada cobro y desembolso queda vinculado a su operación."
                    />
                  </div>
                  <div className="card-subtitle">Cobros, egresos y ajustes de la caja abierta.</div>
                </div>
                <ColumnSelector
                  columns={MOVEMENT_COLUMNS}
                  hidden={hiddenColumns}
                  onToggle={toggleColumn}
                  onReset={resetColumns}
                />
              </div>

              <div className="table-wrap">
                {movementsQuery.isLoading ? (
                  <LoadingBlock />
                ) : (movementsQuery.data?.items.length ?? 0) === 0 ? (
                  <EmptyState
                    icon={<ArrowDownLeft size={20} />}
                    title="Sin movimientos todavía"
                    description="Los cobros y egresos de esta caja aparecerán aquí."
                  />
                ) : (
                  <>
                    <table className="table">
                      <thead>
                        <tr>
                          {showColumn('time') && <th>Hora</th>}
                          {showColumn('type') && <th>Tipo</th>}
                          {showColumn('category') && <th>Categoría</th>}
                          {showColumn('description') && <th>Descripción</th>}
                          {showColumn('amount') && <th>Monto</th>}
                          {showColumn('createdBy') && <th>Registró</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {movementsPage.pageItems.map((movement) => (
                          <tr key={movement.id}>
                            {showColumn('time') && <td>{dateTime(movement.createdAt)}</td>}
                            {showColumn('type') && (
                              <td>
                                <Badge tone={movement.direction === 'in' ? 'success' : 'danger'}>
                                  {movement.direction === 'in' ? 'Ingreso' : 'Egreso'}
                                </Badge>
                              </td>
                            )}
                            {showColumn('category') && <td>{cashCategory[movement.category] ?? movement.category}</td>}
                            {showColumn('description') && (
                              <td className="text-xs">{movement.description ?? '—'}</td>
                            )}
                            {showColumn('amount') && (
                              <td
                                className={`numeric cell-strong ${
                                  movement.direction === 'in' ? 'text-accent' : 'text-danger'
                                }`}
                              >
                                {movement.direction === 'in' ? '+' : '−'} {money(movement.amountCents, movement.currency)}
                              </td>
                            )}
                            {showColumn('createdBy') && (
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
          </>
        )}

        <section className="card card-table">
          <div className="card-header">
            <div>
              <div className="card-title">Historial de cajas</div>
              <div className="card-subtitle">Aperturas, cierres y diferencias de arqueo.</div>
            </div>
            <ColumnSelector
              columns={HISTORY_COLUMNS}
              hidden={hiddenHistoryColumns}
              onToggle={toggleHistoryColumn}
              onReset={resetHistoryColumns}
            />
          </div>

          <div className="table-wrap">
            {(historyQuery.data?.items.length ?? 0) === 0 ? (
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
                      {showHistoryColumn('closedAt') && <th>Cierre</th>}
                      {showHistoryColumn('closedBy') && <th>Cerró</th>}
                      {showHistoryColumn('openingBalance') && <th>Saldo inicial</th>}
                      {showHistoryColumn('expectedBalance') && <th>Esperado</th>}
                      {showHistoryColumn('countedBalance') && <th>Contado</th>}
                      {showHistoryColumn('difference') && <th>Diferencia</th>}
                      {showHistoryColumn('status') && <th>Estado</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {historyPage.pageItems.map((item) => (
                      <tr key={item.id}>
                        {showHistoryColumn('openedBy') && <td className="cell-strong">{item.openedByName}</td>}
                        {showHistoryColumn('openedAt') && <td>{dateTime(item.openedAt)}</td>}
                        {showHistoryColumn('closedAt') && <td>{item.closedAt ? dateTime(item.closedAt) : '—'}</td>}
                        {showHistoryColumn('closedBy') && <td>{item.closedByName ?? '—'}</td>}
                        {showHistoryColumn('openingBalance') && (
                          <td className="numeric">{money(item.openingBalanceCents, currency)}</td>
                        )}
                        {showHistoryColumn('expectedBalance') && (
                          <td className="numeric">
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
                              item.differenceCents !== null && item.differenceCents !== 0 ? ' text-danger' : ''
                            }`}
                          >
                            {item.differenceCents !== null ? money(item.differenceCents, currency) : '—'}
                          </td>
                        )}
                        {showHistoryColumn('status') && (
                          <td>
                            <Badge tone={item.status === 'open' ? 'accent' : 'neutral'}>
                              {item.status === 'open' ? 'Abierta' : 'Cerrada'}
                            </Badge>
                          </td>
                        )}
                      </tr>
                    ))}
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
        title="Cerrar caja y arquear"
        subtitle={register ? `Saldo esperado: ${money(register.balanceCents, currency)}` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCloseModal(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={closeRegister} loading={saving}>
              Cerrar caja
            </Button>
          </>
        }
      >
        <div className="stack">
          <Input
            label="Efectivo contado"
            inputMode="decimal"
            value={closingForm.countedBalance}
            onChange={(event) => setClosingForm({ ...closingForm, countedBalance: event.target.value })}
            suffix={currencyLabel(currency)}
            hint="Cuenta el efectivo físico antes de cerrar."
          />
          <Textarea
            label="Notas del arqueo"
            value={closingForm.notes}
            onChange={(event) => setClosingForm({ ...closingForm, notes: event.target.value })}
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

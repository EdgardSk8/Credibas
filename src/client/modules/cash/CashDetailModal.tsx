import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, CheckCircle2, HandCoins, Landmark, Lock, RotateCcw } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input, Textarea } from '../../components/ui/Field';
import { EmptyState, LoadingBlock } from '../../components/ui/EmptyState';
import { Pagination } from '../../components/ui/Pagination';
import { usePagination } from '../../hooks/usePagination';
import { api, errorMessage } from '../../lib/api';
import { dateTime, money, currencyLabel, todayDateOnly } from '../../lib/format';
import { paymentMethod } from '../../lib/status';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../components/ui/Toasts';
import { PERMISSIONS } from '@shared/rbac';
import type { CashMovementSummary, CashRegisterSummary } from '@shared/types';

interface CashDetailModalProps {
  registerId: string | null;
  onClose: () => void;
}

function dayKey(iso: string, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date(iso));
    const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
    return `${value('year')}-${value('month')}-${value('day')}`;
  } catch {
    return iso.slice(0, 10);
  }
}

/**
 * Detalle de una caja: compara el monto teórico con el real, permite arquear o
 * revertir el arqueo y revisar los cobros de clientes filtrados por fecha.
 */
export function CashDetailModal({ registerId, onClose }: CashDetailModalProps) {
  const { activeMembership, hasPermission } = useAuth();
  const currency = activeMembership?.currency ?? 'NIO';
  const timeZone = activeMembership?.timezone ?? 'America/Managua';
  const queryClient = useQueryClient();
  const toast = useToast();

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [counted, setCounted] = useState('');
  const [countedError, setCountedError] = useState<string | undefined>();
  const [arqueoNotes, setArqueoNotes] = useState('');
  const [confirmRevert, setConfirmRevert] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFrom('');
    setTo('');
    setCounted('');
    setCountedError(undefined);
    setArqueoNotes('');
    setConfirmRevert(false);
    setConfirmClose(false);
    setSaving(false);
  }, [registerId]);

  const registersQuery = useQuery({
    queryKey: ['cash-registers', 'detail-list'],
    queryFn: () => api.get<{ items: CashRegisterSummary[] }>('/api/cash/registers?limit=200'),
    enabled: Boolean(registerId),
  });

  const register = registersQuery.data?.items.find((item) => item.id === registerId) ?? null;

  const movementsQuery = useQuery({
    queryKey: ['cash-movements', registerId],
    queryFn: () => api.get<{ items: CashMovementSummary[] }>(`/api/cash/registers/${registerId}/movements`),
    enabled: Boolean(registerId),
  });

  const clientPayments = useMemo(
    () =>
      (movementsQuery.data?.items ?? []).filter(
        (item) => item.direction === 'in' && item.sourceType === 'payment' && item.clientName,
      ),
    [movementsQuery.data],
  );

  const filteredPayments = useMemo(
    () =>
      clientPayments.filter((item) => {
        const day = dayKey(item.createdAt, timeZone);
        if (from && day < from) return false;
        if (to && day > to) return false;
        return true;
      }),
    [clientPayments, from, to, timeZone],
  );
  const paymentsPage = usePagination(filteredPayments);
  const filteredTotal = filteredPayments.reduce((total, item) => total + item.amountCents, 0);

  const isCollector = activeMembership?.role === 'collector';
  const isManager = activeMembership?.role === 'owner' || activeMembership?.role === 'admin';
  const canClosePermission = hasPermission(PERMISSIONS.cashClose) && !isCollector;

  const statusLabel = !register
    ? ''
    : register.status === 'open'
      ? 'Abierta'
      : register.arquedAt
        ? 'Arqueada'
        : 'Por arquear';

  const expectedCents = register ? (register.expectedBalanceCents ?? register.balanceCents) : 0;

  const parsedCounted = counted.trim() ? Number.parseFloat(counted.replace(',', '.')) : Number.NaN;
  const typedCountedCents =
    Number.isFinite(parsedCounted) && parsedCounted >= 0 ? Math.round(parsedCounted * 100) : null;

  const countedCents = register
    ? register.arquedAt
      ? register.countedBalanceCents
      : register.status === 'closed'
        ? typedCountedCents
        : null
    : null;
  const differenceCents = countedCents !== null ? countedCents - expectedCents : null;

  const canArq = Boolean(
    register && register.status === 'closed' && !register.arquedAt && canClosePermission,
  );
  const canRevert = Boolean(register && register.arquedAt && canClosePermission);
  const canCloseOpen = Boolean(
    register && register.status === 'open' && isManager && hasPermission(PERMISSIONS.cashWrite),
  );

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['cash-current'] });
    await queryClient.invalidateQueries({ queryKey: ['cash-registers'] });
    await queryClient.invalidateQueries({ queryKey: ['cash-movements'] });
  };

  const arquear = async () => {
    if (!register || !canArq) return;
    const cents = Math.round(Number.parseFloat(counted.replace(',', '.')) * 100);
    if (!Number.isFinite(cents) || cents < 0) {
      setCountedError('Ingresa el efectivo contado.');
      return;
    }
    setSaving(true);
    try {
      const response = await api.post<{ ok: true; differenceCents: number }>(
        `/api/cash/registers/${register.id}/arqueo`,
        { countedBalanceCents: cents, notes: arqueoNotes.trim() || null },
      );
      toast.success(
        response.differenceCents === 0
          ? 'Caja arqueada sin diferencias.'
          : `Caja arqueada con diferencia de ${money(response.differenceCents, currency)}.`,
      );
      setCounted('');
      setCountedError(undefined);
      setArqueoNotes('');
      await refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const cerrarCaja = async () => {
    if (!register || !canCloseOpen) return;
    setSaving(true);
    try {
      await api.post(`/api/cash/registers/${register.id}/close`, { notes: null });
      toast.success('Caja cerrada. Ya puedes arquearla.');
      setConfirmClose(false);
      await refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const revertirArqueo = async () => {
    if (!register || !canRevert) return;
    setSaving(true);
    try {
      await api.delete(`/api/cash/registers/${register.id}/arqueo`);
      toast.success('Arqueo revertido. La caja queda por arquear.');
      setConfirmRevert(false);
      await refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const today = todayDateOnly();

  const description = register
    ? `${register.openedByName} · Abierta ${dateTime(register.openedAt)}`
    : undefined;

  return (
    <Modal
      open={Boolean(registerId)}
      onClose={onClose}
      title="Detalle de caja"
      size="xl"
      footer={
        <>
          <Button variant="danger" onClick={onClose}>
            Cerrar
          </Button>
          {canCloseOpen &&
            (confirmClose ? (
              <>
                <Button variant="ghost" onClick={() => setConfirmClose(false)} disabled={saving}>
                  Cancelar
                </Button>
                <Button
                  variant="danger"
                  icon={<Lock size={16} />}
                  loading={saving}
                  onClick={() => void cerrarCaja()}
                >
                  Confirmar cierre
                </Button>
              </>
            ) : (
              <Button variant="danger" icon={<Lock size={16} />} onClick={() => setConfirmClose(true)}>
                Cerrar caja
              </Button>
            ))}
          {canRevert &&
            (confirmRevert ? (
              <>
                <Button variant="ghost" onClick={() => setConfirmRevert(false)} disabled={saving}>
                  Cancelar
                </Button>
                <Button
                  variant="danger"
                  icon={<RotateCcw size={16} />}
                  loading={saving}
                  onClick={() => void revertirArqueo()}
                >
                  Confirmar reversión
                </Button>
              </>
            ) : (
              <Button variant="secondary" icon={<RotateCcw size={16} />} onClick={() => setConfirmRevert(true)}>
                Revertir arqueo
              </Button>
            ))}
          {canArq && (
            <Button
              variant="primary"
              icon={<CheckCircle2 size={16} />}
              loading={saving}
              onClick={() => void arquear()}
            >
              Arquear caja
            </Button>
          )}
        </>
      }
    >
      {registersQuery.isLoading || !register ? (
        registersQuery.isError ? (
          <div className="alert alert-danger">{errorMessage(registersQuery.error)}</div>
        ) : (
          <LoadingBlock label="Cargando caja…" />
        )
      ) : (
        <div className="stack client-form client-form--dense">
          <section className="client-detail-card">
            <div className="client-detail-card-head">
              <h3 className="client-detail-title">
                <Landmark size={14} /> Arqueo y diferencia
              </h3>
              <Badge
                tone={register.status === 'open' ? 'accent' : register.arquedAt ? 'success' : 'danger'}
                className="card-heading-meta"
              >
                {statusLabel}
              </Badge>
            </div>
            {description && <p className="field-hint cash-arqueo-desc">{description}</p>}

            <div className="cash-arqueo-grid">
              <Input
                label="Teórico"
                readOnly
                fieldClassName="cash-readonly"
                value={money(expectedCents, currency)}
                tabIndex={-1}
              />
              <Input
                label="Real (contado)"
                readOnly
                fieldClassName={`cash-readonly${countedCents !== null ? ' cash-readonly--accent' : ''}`}
                value={countedCents !== null ? money(countedCents, currency) : '—'}
                tabIndex={-1}
              />
              <Input
                label="Diferencia"
                readOnly
                fieldClassName={`cash-readonly${
                  differenceCents === null
                    ? ''
                    : differenceCents === 0
                      ? ' cash-readonly--success'
                      : ' cash-readonly--danger'
                }`}
                value={differenceCents !== null ? money(differenceCents, currency) : '—'}
                tabIndex={-1}
              />
            </div>

            {register.arquedAt ? (
              <p className="field-hint cash-arqueo-note">
                Arqueada por {register.arquedByName ?? '—'} · {dateTime(register.arquedAt)}
              </p>
            ) : register.status === 'open' ? (
              <p className="field-hint cash-arqueo-note">
                {canCloseOpen
                  ? 'La caja sigue abierta. Usa «Cerrar caja» para cerrarla y después arquearla.'
                  : 'La caja sigue abierta. Ciérrala desde Caja para poder arquearla.'}
              </p>
            ) : canArq ? (
              <div className="payment-form-grid cash-arqueo-edit">
                <Input
                  label="Efectivo contado"
                  inputMode="decimal"
                  fieldClassName="field-half"
                  value={counted}
                  error={countedError}
                  onChange={(event) => {
                    setCounted(event.target.value);
                    setCountedError(undefined);
                  }}
                  suffix={currencyLabel(currency)}
                  placeholder="0.00"
                />
                <Textarea
                  label="Notas del arqueo"
                  fieldClassName="field-half"
                  rows={1}
                  value={arqueoNotes}
                  onChange={(event) => setArqueoNotes(event.target.value)}
                  placeholder="Diferencias, faltantes o sobrantes…"
                />
              </div>
            ) : (
              <p className="field-hint cash-arqueo-note">
                El arqueo lo confirma el propietario o un administrador.
              </p>
            )}
          </section>

          <section className="client-detail-card">
            <div className="client-detail-card-head">
              <h3 className="client-detail-title">
                <HandCoins size={14} /> Clientes que le pagaron a {register.openedByName}
              </h3>
              <span className="card-heading-meta">
                {filteredPayments.length} {filteredPayments.length === 1 ? 'cobro' : 'cobros'} ·{' '}
                {money(filteredTotal, currency)}
              </span>
            </div>

            <div className="cash-filters">
              <Input
                label="Desde"
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
              />
              <Input
                label="Hasta"
                type="date"
                value={to}
                onChange={(event) => setTo(event.target.value)}
              />
              <div className="cash-filters-actions">
                <Button
                  size="sm"
                  variant={from === today && to === today ? 'primary' : 'secondary'}
                  icon={<CalendarClock size={14} />}
                  onClick={() => {
                    setFrom(today);
                    setTo(today);
                  }}
                >
                  Hoy
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!from && !to}
                  onClick={() => {
                    setFrom('');
                    setTo('');
                  }}
                >
                  Limpiar
                </Button>
              </div>
            </div>

            <div className="table-wrap table-wrap--plain">
              {movementsQuery.isLoading ? (
                <LoadingBlock />
              ) : filteredPayments.length === 0 ? (
                <EmptyState
                  icon={<HandCoins size={20} />}
                  title="Sin cobros en el periodo"
                  description="Ajusta las fechas o pulsa Limpiar para ver todos los cobros de la caja."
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
        </div>
      )}
    </Modal>
  );
}

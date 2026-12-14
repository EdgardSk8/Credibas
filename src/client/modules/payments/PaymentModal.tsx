import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Banknote, Info } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Input, Select, FieldHint } from '../../components/ui/Field';
import { api, buildQuery, errorMessage } from '../../lib/api';
import { money, todayDateOnly, currencyLabel } from '../../lib/format';
import { createUuid } from '../../lib/ids';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../components/ui/Toasts';
import { useQueryClient } from '@tanstack/react-query';
import type { LoanSummary, Paginated } from '@shared/types';

interface PaymentModalProps {
  open: boolean;
  onClose: () => void;
  onSaved?: () => void;
  loanId?: string;
  loanLabel?: string;
  suggestedAmountCents?: number;
  /** Limita el selector de préstamos a los de un cliente. */
  clientId?: string;
}

export function PaymentModal({
  open,
  onClose,
  onSaved,
  loanId,
  loanLabel,
  suggestedAmountCents,
  clientId,
}: PaymentModalProps) {
  const { activeMembership } = useAuth();
  const currency = activeMembership?.currency ?? 'NIO';
  const toast = useToast();
  const queryClient = useQueryClient();

  const [selectedLoanId, setSelectedLoanId] = useState(loanId ?? '');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'cash' | 'transfer' | 'card' | 'other'>('cash');
  const [paidAt, setPaidAt] = useState(todayDateOnly());
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [mode, setMode] = useState<'regular' | 'capital'>('regular');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setIdempotencyKey(createUuid());
    setSelectedLoanId(loanId ?? '');
    setAmount(suggestedAmountCents && suggestedAmountCents > 0 ? (suggestedAmountCents / 100).toFixed(2) : '');
    setMethod('cash');
    setPaidAt(todayDateOnly());
    setReference('');
    setNotes('');
    setMode('regular');
  }, [open, loanId, suggestedAmountCents]);

  const loansQuery = useQuery({
    queryKey: ['loans-payment-select', clientId ?? 'all'],
    queryFn: () =>
      api.get<Paginated<LoanSummary>>(
        `/api/loans${buildQuery({ page: 1, pageSize: 100, status: 'active', clientId })}`,
      ),
    enabled: open && !loanId,
  });

  const loans = loansQuery.data?.items ?? [];
  const activeLoan = loanId ? loanId : selectedLoanId;

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    const cents = Math.round(Number.parseFloat(amount.replace(',', '.')) * 100);
    if (!activeLoan) {
      toast.error('Selecciona el préstamo que recibe el pago.');
      return;
    }
    if (!Number.isFinite(cents) || cents <= 0) {
      toast.error('Ingresa un monto válido.');
      return;
    }

    setSaving(true);
    try {
      await api.post('/api/payments', {
        loanId: activeLoan,
        amountCents: cents,
        method,
        paidAt,
        reference: reference.trim() || null,
        notes: notes.trim() || null,
        mode,
        idempotencyKey,
      });
      toast.success(mode === 'capital' ? 'Abono a capital registrado.' : 'Pago registrado y aplicado.');
      await queryClient.invalidateQueries();
      onSaved?.();
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Registrar pago"
      subtitle={loanLabel ? `Préstamo ${loanLabel}` : 'Selecciona el préstamo y registra el cobro.'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={onSubmit} loading={saving} icon={<Banknote size={16} />}>
            Registrar pago
          </Button>
        </>
      }
    >
      <form className="stack" onSubmit={onSubmit} noValidate>
        {!loanId && (
          <Select
            label="Préstamo"
            required
            value={selectedLoanId}
            onChange={(event) => setSelectedLoanId(event.target.value)}
            options={[
              { value: '', label: 'Selecciona un préstamo…' },
              ...loans.map((loan) => ({
                value: loan.id,
                label: `${loan.code} · ${loan.clientName} · pendiente ${money(loan.metrics.outstandingCents, loan.currency)}`,
              })),
            ]}
            hint={loansQuery.isLoading ? 'Cargando préstamos…' : undefined}
          />
        )}

        <div className="field-grid">
          <Input
            label="Monto recibido"
            required
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="0.00"
            suffix={currencyLabel(currency)}
            hint="Si el pago excede el saldo, se rechazará."
          />
          <Input label="Fecha de pago" type="date" required value={paidAt} onChange={(event) => setPaidAt(event.target.value)} />
        </div>

        <div className="field-grid">
          <Select
            label="Método"
            value={method}
            onChange={(event) => setMethod(event.target.value as typeof method)}
            options={[
              { value: 'cash', label: 'Efectivo' },
              { value: 'transfer', label: 'Transferencia' },
              { value: 'card', label: 'Tarjeta' },
              { value: 'other', label: 'Otro' },
            ]}
          />
          <div className="field">
            <span className="field-label-row">
              <span className="field-label">Tipo de pago</span>
              <FieldHint
                text={
                  mode === 'regular'
                    ? 'Mora → interés → capital → comisión'
                    : 'Reduce capital y reamortiza el saldo'
                }
                label="Tipo de pago"
              />
            </span>
            <div className="segmented" role="group" aria-label="Tipo de pago">
              <button
                type="button"
                className="tab"
                aria-pressed={mode === 'regular'}
                onClick={() => setMode('regular')}
              >
                Pago de cuota
              </button>
              <button
                type="button"
                className="tab"
                aria-pressed={mode === 'capital'}
                onClick={() => setMode('capital')}
              >
                Abono a capital
              </button>
            </div>
          </div>
        </div>

        <Input
          label="Referencia"
          value={reference}
          onChange={(event) => setReference(event.target.value)}
          placeholder="Número de comprobante o transferencia"
        />

        <Input label="Notas" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Opcional" />

        <div className="alert">
          <Info size={15} />
          <span>
            Cada pago queda auditado. Si necesitas corregirlo, se revierte con motivo; nunca se elimina.
          </span>
        </div>

        <button type="submit" className="visually-hidden" tabIndex={-1} aria-hidden="true" />
      </form>
    </Modal>
  );
}

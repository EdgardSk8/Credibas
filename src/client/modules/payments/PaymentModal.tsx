import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Banknote, ImagePlus, Info, X } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Field, Input, Select, FieldHint } from '../../components/ui/Field';
import { SearchSelect, type SearchSelectOption } from '../../components/ui/SearchSelect';
import { api, buildQuery, errorMessage } from '../../lib/api';
import { prepareReferenceImage } from '../../lib/images';
import { money, todayDateOnly, currencyLabel } from '../../lib/format';
import { createUuid } from '../../lib/ids';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../components/ui/Toasts';
import { useQueryClient } from '@tanstack/react-query';
import type { LoanSummary, Paginated } from '@shared/types';

const NO_LOANS: LoanSummary[] = [];

const PAYMENT_METHOD_OPTIONS = [
  { value: 'cash' as const, label: 'Efectivo' },
  { value: 'transfer' as const, label: 'Transferencia' },
  { value: 'card' as const, label: 'Tarjeta' },
  { value: 'other' as const, label: 'Otro' },
];
type PaymentMethodValue = (typeof PAYMENT_METHOD_OPTIONS)[number]['value'];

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
  const clientFieldId = useId();

  const [selectedClientId, setSelectedClientId] = useState(clientId ?? '');
  const [selectedLoanId, setSelectedLoanId] = useState(loanId ?? '');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethodValue>('cash');
  const [paidAt, setPaidAt] = useState(todayDateOnly());
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [mode, setMode] = useState<'regular' | 'capital'>('regular');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [referenceImage, setReferenceImage] = useState<File | null>(null);
  const [referencePreview, setReferencePreview] = useState<string | null>(null);
  const [preparingImage, setPreparingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const orgPreferencesQuery = useQuery({
    queryKey: ['org-current'],
    queryFn: () =>
      api.get<{ preferences?: { paymentMethods?: PaymentMethodValue[] } }>('/api/organizations/current'),
    enabled: open,
    staleTime: 60_000,
  });
  const allowedMethodOptions = useMemo(() => {
    const allowed = orgPreferencesQuery.data?.preferences?.paymentMethods ?? [];
    if (allowed.length === 0) return PAYMENT_METHOD_OPTIONS;
    return PAYMENT_METHOD_OPTIONS.filter((option) => allowed.includes(option.value));
  }, [orgPreferencesQuery.data]);

  useEffect(() => {
    if (!open) return;
    const allowed = allowedMethodOptions.map((option) => option.value);
    if (allowed.length > 0 && !allowed.includes(method)) {
      setMethod(allowed[0] as PaymentMethodValue);
    }
  }, [open, allowedMethodOptions, method]);

  useEffect(() => {
    if (!open) return;
    setIdempotencyKey(createUuid());
    setSelectedClientId(clientId ?? '');
    setSelectedLoanId(loanId ?? '');
    setAmount(suggestedAmountCents && suggestedAmountCents > 0 ? (suggestedAmountCents / 100).toFixed(2) : '');
    setMethod('cash');
    setPaidAt(todayDateOnly());
    setReference('');
    setNotes('');
    setMode('regular');
    setReferenceImage(null);
  }, [open, loanId, suggestedAmountCents, clientId]);

  useEffect(() => {
    if (!referenceImage) {
      setReferencePreview(null);
      return;
    }
    const url = URL.createObjectURL(referenceImage);
    setReferencePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [referenceImage]);

  const pickReferenceImage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Usa una imagen JPG, PNG o WEBP.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error('La imagen no puede superar 8 MB.');
      return;
    }
    setPreparingImage(true);
    try {
      const prepared = await prepareReferenceImage(file);
      if (prepared.size > 512 * 1024) {
        toast.error('No se pudo comprimir la imagen por debajo de 512 KB. Prueba con otra.');
        return;
      }
      setReferenceImage(prepared);
    } finally {
      setPreparingImage(false);
    }
  };

  const loansQuery = useQuery({
    queryKey: ['loans-payment-select', clientId ?? 'all'],
    queryFn: () =>
      api.get<Paginated<LoanSummary>>(
        `/api/loans${buildQuery({ page: 1, pageSize: 100, status: 'active', clientId })}`,
      ),
    enabled: open && !loanId,
  });

  const loans = loansQuery.data?.items ?? NO_LOANS;
  const clientLoans = useMemo(
    () => (selectedClientId ? loans.filter((loan) => loan.clientId === selectedClientId) : []),
    [loans, selectedClientId],
  );
  const singleClientLoan = clientLoans.length === 1 ? (clientLoans[0] ?? null) : null;

  const clientOptions = useMemo<SearchSelectOption[]>(() => {
    const byClient = new Map<string, { name: string; count: number }>();
    for (const loan of loans) {
      const current = byClient.get(loan.clientId);
      if (current) current.count += 1;
      else byClient.set(loan.clientId, { name: loan.clientName, count: 1 });
    }
    return Array.from(byClient.entries())
      .map(([id, info]) => ({
        value: id,
        label: info.name,
        description: `${info.count} ${info.count === 1 ? 'préstamo activo' : 'préstamos activos'}`,
        searchText: info.name,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es'));
  }, [loans]);

  useEffect(() => {
    if (!open || loanId || !selectedClientId) return;
    if (singleClientLoan) {
      if (selectedLoanId !== singleClientLoan.id) setSelectedLoanId(singleClientLoan.id);
    } else if (!clientLoans.some((loan) => loan.id === selectedLoanId) && selectedLoanId) {
      setSelectedLoanId('');
    }
  }, [open, loanId, selectedClientId, clientLoans, singleClientLoan, selectedLoanId]);

  const handleClientChange = (nextClientId: string) => {
    setSelectedClientId(nextClientId);
    const nextLoans = loans.filter((loan) => loan.clientId === nextClientId);
    const onlyLoan = nextLoans.length === 1 ? nextLoans[0] : undefined;
    setSelectedLoanId(onlyLoan ? onlyLoan.id : '');
  };

  const activeLoan = loanId ? loanId : selectedLoanId;

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    const cents = Math.round(Number.parseFloat(amount.replace(',', '.')) * 100);
    if (!activeLoan) {
      const message = !selectedClientId
        ? 'Selecciona el usuario que recibe el pago.'
        : clientLoans.length === 0
          ? 'El usuario seleccionado no tiene préstamos activos.'
          : 'Selecciona el préstamo que recibe el pago.';
      toast.error(message);
      return;
    }
    if (!Number.isFinite(cents) || cents <= 0) {
      toast.error('Ingresa un monto válido.');
      return;
    }

    setSaving(true);
    try {
      const result = await api.post<{ ok: true; paymentId: string }>('/api/payments', {
        loanId: activeLoan,
        amountCents: cents,
        method,
        paidAt,
        reference: reference.trim() || null,
        notes: notes.trim() || null,
        mode,
        idempotencyKey,
      });

      if (referenceImage) {
        const form = new FormData();
        form.append('image', referenceImage);
        try {
          await api.upload(`/api/payments/${result.paymentId}/reference-image`, form);
        } catch (error) {
          // El pago ya quedó registrado (idempotencia evita duplicarlo al reintentar).
          toast.error(`El pago quedó registrado, pero no se pudo adjuntar la imagen: ${errorMessage(error)}`);
          await queryClient.invalidateQueries();
          onSaved?.();
          return;
        }
      }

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
      size="xl"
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
      <form className="stack client-form client-form--dense" onSubmit={onSubmit} noValidate>
        <section className="client-detail-card">
          <div className="client-detail-card-head">
            <h3 className="client-detail-title">
              <Banknote size={14} /> Datos del cobro
            </h3>
            <span className="card-heading-meta">
              {loanLabel ? `Préstamo ${loanLabel}` : `Moneda: ${currencyLabel(currency)}`}
            </span>
          </div>

          <div className="payment-form-grid">
            {!loanId && (
              <>
                <div className="field field-half">
                  <span className="field-label-row">
                    <label className="field-label" htmlFor={clientFieldId}>
                      Usuario <span className="req">*</span>
                    </label>
                  </span>
                  <SearchSelect
                    id={clientFieldId}
                    className="search-select--lg"
                    value={selectedClientId}
                    onChange={handleClientChange}
                    options={clientOptions}
                    ariaLabel="Usuario"
                    placeholder={loansQuery.isLoading ? 'Cargando usuarios…' : 'Selecciona un usuario…'}
                    searchPlaceholder="Buscar usuario…"
                    disabled={loansQuery.isLoading}
                  />
                </div>

                <Select
                  label="Préstamo"
                  required
                  fieldClassName="field-half"
                  disabled={!selectedClientId || clientLoans.length === 0 || loansQuery.isLoading}
                  value={selectedLoanId}
                  onChange={(event) => setSelectedLoanId(event.target.value)}
                  options={[
                    {
                      value: '',
                      label: !selectedClientId
                        ? 'Selecciona primero un usuario…'
                        : clientLoans.length === 0
                          ? 'Sin préstamos activos'
                          : 'Selecciona un préstamo…',
                    },
                    ...clientLoans.map((loan) => ({
                      value: loan.id,
                      label: `${loan.code} · pendiente ${money(
                        loan.metrics.outstandingCents,
                        loan.currency,
                      )}`,
                    })),
                  ]}
                />

                {selectedClientId && clientLoans.length === 0 && (
                  <p className="field-hint field-span-4">Este usuario no tiene préstamos activos.</p>
                )}
                {!loansQuery.isLoading && clientOptions.length === 0 && (
                  <p className="field-hint field-span-4">No hay préstamos activos para registrar pagos.</p>
                )}
              </>
            )}

            <div className="payment-row-3">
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
              <Input
                label="Fecha de pago"
                type="date"
                required
                value={paidAt}
                onChange={(event) => setPaidAt(event.target.value)}
              />
              <Select
                label="Método"
                value={method}
                onChange={(event) => setMethod(event.target.value as PaymentMethodValue)}
                options={allowedMethodOptions}
              />
            </div>

            <div className="field field-span-2">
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

            <Field
              label="Referencia"
              className="field-span-2"
              hint="Puedes adjuntar una foto o captura del comprobante; se comprime automáticamente (JPG, PNG o WEBP, hasta 512 KB)."
            >
              {(id) => (
                <>
                  <div className="input-group">
                    <input
                      id={id}
                      className="input"
                      value={reference}
                      onChange={(event) => setReference(event.target.value)}
                      placeholder="Número de comprobante o transferencia"
                    />
                    <button
                      type="button"
                      className="input-toggle"
                      aria-label="Adjuntar imagen del comprobante"
                      title="Adjuntar imagen (JPG, PNG o WEBP)"
                      disabled={preparingImage}
                      onClick={() => imageInputRef.current?.click()}
                    >
                      <ImagePlus size={15} aria-hidden="true" />
                    </button>
                  </div>
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="visually-hidden"
                    tabIndex={-1}
                    aria-hidden="true"
                    onChange={pickReferenceImage}
                  />
                  {referenceImage && (
                    <span className="reference-image-chip">
                      {referencePreview && (
                        <img src={referencePreview} alt="Vista previa del comprobante" className="reference-image-thumb" />
                      )}
                      <span className="reference-image-name" title={referenceImage.name}>
                        {referenceImage.name}
                      </span>
                      <span className="reference-image-size">
                        {Math.max(1, Math.round(referenceImage.size / 1024))} KB
                      </span>
                      <button
                        type="button"
                        className="reference-image-remove"
                        aria-label="Quitar imagen del comprobante"
                        onClick={() => setReferenceImage(null)}
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    </span>
                  )}
                </>
              )}
            </Field>

            <Input
              label="Notas"
              fieldClassName="field-span-4"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Opcional"
            />
          </div>
        </section>

        <section className="client-detail-card client-detail-card--danger">
          <h3 className="client-detail-title">
            <Info size={14} /> Auditoría
          </h3>
          <p className="field-hint">
            Cada pago queda auditado. Si necesitas corregirlo, se revierte con motivo; nunca se elimina.
          </p>
        </section>

        <button type="submit" className="visually-hidden" tabIndex={-1} aria-hidden="true" />
      </form>
    </Modal>
  );
}

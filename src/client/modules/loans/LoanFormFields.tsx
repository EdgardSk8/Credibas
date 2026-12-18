import { Input, Select } from '../../components/ui/Field';
import type { LoanFormValues } from './loan-form';

interface LoanFormFieldsProps {
  values: LoanFormValues;
  onChange: (values: LoanFormValues) => void;
  errors?: Record<string, string>;
  /** Devuelve los campos sueltos para que el contenedor los coloque en su propia rejilla. */
  dense?: boolean;
}

const methods = [
  { value: 'flat_interest', label: 'Interés plano' },
  { value: 'fixed_installment', label: 'Cuota fija (saldo insoluto)' },
  { value: 'declining_principal', label: 'Capital constante (saldo insoluto)' },
];

const frequencies = [
  { value: 'daily', label: 'Diaria' },
  { value: 'weekly', label: 'Semanal' },
  { value: 'biweekly', label: 'Quincenal' },
  { value: 'monthly', label: 'Mensual' },
  { value: 'bimonthly', label: 'Bimestral' },
  { value: 'quarterly', label: 'Trimestral' },
  { value: 'semiannual', label: 'Semestral' },
  { value: 'yearly', label: 'Anual' },
  { value: 'custom', label: 'Personalizada' },
];

const FEE_HINT = 'Cargo opcional que se reparte entre las cuotas del préstamo.';

export function LoanFormFields({ values, onChange, errors = {}, dense = false }: LoanFormFieldsProps) {
  const patch = (partial: Partial<LoanFormValues>) => onChange({ ...values, ...partial });

  return (
    <div className={dense ? 'stack loan-fields-dense' : 'stack'}>
      <div className="field-grid simulator-compact-grid">
        <Input
          label="Capital a prestar"
          required
          inputMode="decimal"
          value={values.principal}
          error={errors.principal}
          onChange={(event) => patch({ principal: event.target.value })}
          placeholder="50,000.00"
          hint="Monto principal que se entrega al cliente y se recupera con las cuotas."
        />
        <Input
          label="Tasa de interés por período"
          required
          inputMode="decimal"
          value={values.ratePercent}
          error={errors.ratePercent}
          onChange={(event) => patch({ ratePercent: event.target.value })}
          suffix="%"
          hint="Porcentaje de interés que se cobra en cada período de pago; por ejemplo, 5% mensual."
        />
      </div>

      <div className="field-grid simulator-compact-grid">
        <Select
          label="Método de amortización"
          value={values.method}
          onChange={(event) => patch({ method: event.target.value as LoanFormValues['method'] })}
          options={methods}
          hint="Forma de calcular cada cuota: cuota fija, interés plano o capital constante."
        />
        <Select
          label="Frecuencia de pago"
          value={values.frequency}
          onChange={(event) => patch({ frequency: event.target.value as LoanFormValues['frequency'] })}
          options={frequencies}
          hint="Cada cuánto paga el cliente: diario, semanal, quincenal, mensual, bimestral, trimestral, semestral, anual o personalizado."
        />
      </div>

      <div className="field-grid-3">
        <Input
          label="Número de cuotas"
          type="number"
          min={1}
          max={520}
          required
          value={values.installmentCount}
          error={errors.installmentCount}
          onChange={(event) => patch({ installmentCount: Number(event.target.value) || 1 })}
          hint="Cantidad total de pagos en que se divide el préstamo."
        />
        {values.frequency === 'custom' ? (
          <Input
            label="Cada cuántos días"
            type="number"
            min={1}
            max={365}
            required
            value={values.customDays}
            error={errors.customDays}
            onChange={(event) => patch({ customDays: Number(event.target.value) || 1 })}
            hint="Intervalo en días entre cada cuota cuando la frecuencia es personalizada."
          />
        ) : (
          <Input
            label="Comisión total"
            inputMode="decimal"
            value={values.fee}
            onChange={(event) => patch({ fee: event.target.value })}
            hint={FEE_HINT}
          />
        )}
        <Input
          label="Mora diaria"
          inputMode="decimal"
          value={(values.lateFeeDailyBps / 100).toFixed(2)}
          onChange={(event) =>
            patch({ lateFeeDailyBps: Math.round((Number.parseFloat(event.target.value.replace(',', '.')) || 0) * 100) })
          }
          suffix="%"
          hint="Interés diario adicional que se aplica sobre el saldo vencido."
        />
      </div>

      <div className="field-grid-3">
        <Input
          label="Fecha de desembolso"
          type="date"
          required
          value={values.disbursementDate}
          error={errors.disbursementDate}
          onChange={(event) => patch({ disbursementDate: event.target.value })}
          hint="Fecha en que se entrega el dinero al cliente; inicia el calendario del préstamo."
        />
        <Input
          label="Primer vencimiento"
          type="date"
          required
          value={values.firstDueDate}
          error={errors.firstDueDate}
          onChange={(event) => patch({ firstDueDate: event.target.value })}
          hint="Fecha en que vence la primera cuota; desde aquí se programan las siguientes."
        />
        <Input
          label="Días de gracia"
          type="number"
          min={0}
          max={120}
          value={values.graceDays}
          onChange={(event) => patch({ graceDays: Number(event.target.value) || 0 })}
          hint="Días de espera después del vencimiento antes de aplicar la mora."
        />
      </div>

      {values.frequency === 'custom' && (
        <Input
          label="Comisión total"
          inputMode="decimal"
          value={values.fee}
          onChange={(event) => patch({ fee: event.target.value })}
          hint={FEE_HINT}
        />
      )}
    </div>
  );
}

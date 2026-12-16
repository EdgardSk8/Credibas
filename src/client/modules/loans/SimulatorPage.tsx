import { useMemo, useState } from 'react';
import { ScheduleTable } from '../../components/tables/ScheduleTable';
import { LoanFormFields } from './LoanFormFields';
import { defaultLoanForm, previewLoan, type LoanFormValues } from './loan-form';
import { money } from '../../lib/format';
import { useAuth } from '../../hooks/useAuth';
import { formatMoney } from '@shared/finance/money';

export function SimulatorPage() {
  const { activeMembership } = useAuth();
  const currency = activeMembership?.currency ?? 'NIO';
  const [values, setValues] = useState<LoanFormValues>(() => defaultLoanForm(currency));
  const preview = useMemo(() => previewLoan(values), [values]);

  return (
    <div className="dashboard-grid simulator simulator--stack">
      <section className="card simulator-parameters">
        <div className="card-header">
          <div>
            <div className="card-title">Parámetros</div>
            <div className="card-subtitle">Ajusta y observa el resultado al instante.</div>
          </div>
        </div>
        <LoanFormFields values={values} onChange={setValues} />
      </section>

      <section className="card card-table simulator-results">
        <div className="card-header">
          <div>
            <div className="card-title">
              Resultado
              <span className="card-title-hint">Cálculo local</span>
            </div>
            <div className="card-subtitle">
              {preview.schedule
                ? `${preview.schedule.installments.length} cuotas · tasa por período ${(preview.schedule.periodicRateBps / 100).toFixed(2)}%`
                : 'Ajusta los datos para calcular'}
            </div>
          </div>
        </div>

        {preview.schedule ? (
          <>
            <div className="kpi-grid simulator-kpis">
              <div className="kpi is-accent">
                <span className="kpi-label">Total a pagar</span>
                <span className="kpi-value">{money(preview.schedule.totalToPayCents, currency)}</span>
                <span className="kpi-meta">{preview.schedule.installments.length} cuotas</span>
              </div>
              <div className="kpi">
                <span className="kpi-label">Capital</span>
                <span className="kpi-value">{money(preview.schedule.totalPrincipalCents, currency)}</span>
                <span className="kpi-meta">Monto principal</span>
              </div>
              <div className="kpi">
                <span className="kpi-label">Intereses</span>
                <span className="kpi-value">{money(preview.schedule.totalInterestCents, currency)}</span>
                <span className="kpi-meta">Costo del crédito</span>
              </div>
            </div>

            <div className="detail-meta" style={{ marginBottom: 'var(--space-3)' }}>
              <div className="meta-row">
                <span>Cuota estimada</span>
                <strong className="numeric">{money(preview.schedule.installments[0]?.totalCents ?? 0, currency)}</strong>
              </div>
              <div className="meta-row">
                <span>Tasa anualizada aproximada</span>
                <strong className="numeric">{formatMoney(preview.schedule.annualizedRateBps / 100, 'USD', { withSymbol: false })}%</strong>
              </div>
              <div className="meta-row">
                <span>Comisión</span>
                <strong className="numeric">{money(preview.schedule.totalFeeCents, currency)}</strong>
              </div>
            </div>

            <ScheduleTable
              currency={currency}
              showStatus={false}
              installments={preview.schedule.installments.map((installment) => ({
                id: String(installment.number),
                number: installment.number,
                dueDate: installment.dueDate,
                principalCents: installment.principalCents,
                interestCents: installment.interestCents,
                feeCents: installment.feeCents,
                totalCents: installment.totalCents,
                status: 'pending' as const,
                outstandingCents: installment.totalCents,
                paidLateFeeCents: 0,
              }))}
            />
          </>
        ) : preview.error ? (
          <div className="alert alert-warning simulator-preview-warning">
            <span>{preview.error}</span>
          </div>
        ) : null}
      </section>
    </div>
  );
}

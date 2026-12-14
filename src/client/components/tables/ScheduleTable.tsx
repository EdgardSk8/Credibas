import type { InstallmentSummary } from '@shared/types';
import type { Currency } from '@shared/finance/types';
import { money, dateShort } from '../../lib/format';
import { StatusBadge } from '../ui/Badge';
import { installmentStatus } from '../../lib/status';

interface ScheduleTableProps {
  installments: Array<
    Pick<InstallmentSummary, 'id' | 'number' | 'dueDate' | 'principalCents' | 'interestCents' | 'feeCents' | 'totalCents' | 'status' | 'outstandingCents' | 'paidLateFeeCents'>
  >;
  currency: Currency;
  compact?: boolean;
  centered?: boolean;
}

export function ScheduleTable({ installments, currency, compact = false, centered = false }: ScheduleTableProps) {
  const align = centered ? '' : 'text-right';
  return (
    <div className="table-wrap" style={{ border: 0 }}>
      <table className={`table ${compact ? 'table-compact' : ''} ${centered ? 'table-centered' : ''}`}>
        <thead>
          <tr>
            <th>#</th>
            <th>Vence</th>
            <th className={align}>Capital</th>
            <th className={align}>Interés</th>
            <th className={align}>Comisión</th>
            <th className={align}>Cuota</th>
            <th className={align}>Pendiente</th>
            <th>Estado</th>
          </tr>
        </thead>
        <tbody>
          {installments.map((installment) => (
            <tr key={installment.id}>
              <td className="numeric">{String(installment.number).padStart(2, '0')}</td>
              <td>{dateShort(installment.dueDate)}</td>
              <td className={`${align} numeric`}>{money(installment.principalCents, currency)}</td>
              <td className={`${align} numeric`}>{money(installment.interestCents, currency)}</td>
              <td className={`${align} numeric`}>{money(installment.feeCents, currency)}</td>
              <td className={`${align} numeric cell-strong`}>{money(installment.totalCents, currency)}</td>
              <td className={`${align} numeric`}>{money(installment.outstandingCents, currency)}</td>
              <td>
                <StatusBadge map={installmentStatus} value={installment.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

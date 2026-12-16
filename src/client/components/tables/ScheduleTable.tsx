import type { InstallmentSummary } from '@shared/types';
import type { Currency } from '@shared/finance/types';
import { money, dateShort } from '../../lib/format';
import { StatusBadge } from '../ui/Badge';
import { Pagination } from '../ui/Pagination';
import { usePagination } from '../../hooks/usePagination';
import { installmentStatus } from '../../lib/status';

interface ScheduleTableProps {
  installments: Array<
    Pick<InstallmentSummary, 'id' | 'number' | 'dueDate' | 'principalCents' | 'interestCents' | 'feeCents' | 'totalCents' | 'status' | 'outstandingCents' | 'paidLateFeeCents'>
  >;
  currency: Currency;
  showStatus?: boolean;
}

export function ScheduleTable({ installments, currency, showStatus = true }: ScheduleTableProps) {
  const pageData = usePagination(installments);

  return (
    <div className="table-wrap" style={{ border: 0 }}>
      <table className="table">
        <thead>
          <tr>
            <th>#</th>
            <th>Vence</th>
            <th>Capital</th>
            <th>Interés</th>
            <th>Comisión</th>
            <th>Cuota</th>
            <th>Pendiente</th>
            {showStatus && <th>Estado</th>}
          </tr>
        </thead>
        <tbody>
          {pageData.pageItems.map((installment) => (
            <tr key={installment.id}>
              <td className="numeric">{String(installment.number).padStart(2, '0')}</td>
              <td>{dateShort(installment.dueDate)}</td>
              <td className="numeric">{money(installment.principalCents, currency)}</td>
              <td className="numeric">{money(installment.interestCents, currency)}</td>
              <td className="numeric">{money(installment.feeCents, currency)}</td>
              <td className="numeric cell-strong">{money(installment.totalCents, currency)}</td>
              <td className="numeric">{money(installment.outstandingCents, currency)}</td>
              {showStatus && (
                <td>
                  <StatusBadge map={installmentStatus} value={installment.status} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <Pagination
        page={pageData.page}
        totalPages={pageData.totalPages}
        total={pageData.total}
        pageSize={pageData.pageSize}
        onPageChange={pageData.setPage}
        onPageSizeChange={pageData.setPageSize}
        itemLabel="cuotas"
      />
    </div>
  );
}

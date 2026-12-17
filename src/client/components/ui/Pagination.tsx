import { ChevronLeft, ChevronRight } from 'lucide-react';
import { TABLE_PAGE_SIZES } from '../../hooks/usePagination';

interface PaginationProps {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: readonly number[];
  itemLabel?: string;
}

export function Pagination({
  page,
  totalPages,
  total,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = TABLE_PAGE_SIZES,
  itemLabel = 'registros',
}: PaginationProps) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  return (
    <div className="pagination">
      <div className="pagination-meta">
        {onPageSizeChange && (
          <label className="pagination-size">
            <span>Mostrar</span>
            <select
              value={pageSize}
              onChange={(event) => onPageSizeChange(Number(event.target.value))}
              aria-label="Registros por página"
            >
              {pageSizeOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            <span>por página</span>
          </label>
        )}
        <span className="pagination-summary" title={`Total: ${total.toLocaleString('es-NI')} ${itemLabel}`}>
          {total === 0 ? (
            <>
              0<span className="pagination-summary-label"> {itemLabel}</span>
            </>
          ) : (
            <>
              {from} - {to} de {total.toLocaleString('es-NI')}
              <span className="pagination-summary-label"> {itemLabel}</span>
            </>
          )}
        </span>
      </div>
      <div className="pagination-controls">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          aria-label="Página anterior"
        >
          <ChevronLeft size={14} />
          <span className="pagination-button-label">Anterior</span>
        </button>
        <span className="numeric">
          {page} / {Math.max(1, totalPages)}
        </span>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          aria-label="Página siguiente"
        >
          <span className="pagination-button-label">Siguiente</span>
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}

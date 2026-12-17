import { useEffect, useId, useRef, useState } from 'react';
import { Check, Columns3, RotateCcw } from 'lucide-react';
import { Button } from './Button';

export interface ColumnOption<T extends string> {
  key: T;
  label: string;
}

interface ColumnSelectorProps<T extends string> {
  columns: ReadonlyArray<ColumnOption<T>>;
  hidden: readonly T[];
  onToggle: (key: T) => void;
  onReset: () => void;
  /** Tamaño del botón; `sm` para cabeceras de tarjeta. */
  size?: 'sm' | 'md' | 'lg';
}

/** Menú para mostrar u ocultar columnas de una tabla. */
export function ColumnSelector<T extends string>({
  columns,
  hidden,
  onToggle,
  onReset,
  size = 'md',
}: ColumnSelectorProps<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="dropdown" ref={containerRef}>
      <Button
        variant="secondary"
        size={size}
        icon={<Columns3 size={15} />}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        Columnas
      </Button>

      {open && (
        <div className="menu" id={menuId} role="group" aria-label="Elegir columnas visibles">
          <div className="menu-caption">Mostrar columnas</div>
          {columns.map((column) => {
            const visible = !hidden.includes(column.key);
            return (
              <label key={column.key} className="menu-check">
                <input
                  type="checkbox"
                  className="visually-hidden"
                  checked={visible}
                  onChange={() => onToggle(column.key)}
                />
                <span className="menu-check-box" aria-hidden="true">
                  {visible && <Check size={11} />}
                </span>
                <span>{column.label}</span>
              </label>
            );
          })}
          {hidden.length > 0 && (
            <>
              <div className="menu-separator" />
              <button type="button" className="menu-item" onClick={onReset}>
                <RotateCcw size={14} />
                Mostrar todas
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

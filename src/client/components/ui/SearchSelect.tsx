import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface SearchSelectOption {
  value: string;
  label: string;
  description?: string;
  /** Texto adicional para la búsqueda (nombre, código, prefijo…). */
  searchText?: string;
}

interface SearchSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: SearchSelectOption[];
  ariaLabel: string;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  className?: string;
}

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Selector con búsqueda (estilo Select2) accesible con teclado y compatible con
 * el sistema visual: botón tipo input + menú con buscador y lista filtrable.
 */
export function SearchSelect({
  id,
  value,
  onChange,
  options,
  ariaLabel,
  placeholder = 'Seleccionar…',
  searchPlaceholder = 'Buscar…',
  disabled,
  className = '',
}: SearchSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selected = options.find((option) => option.value === value) ?? null;

  const filtered = useMemo(() => {
    const needle = normalizeText(query.trim());
    if (!needle) return options;
    return options.filter((option) =>
      normalizeText(`${option.label} ${option.description ?? ''} ${option.searchText ?? ''}`).includes(needle),
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // Solo cierra el menú: evita que un Modal padre también se cierre.
        event.stopPropagation();
        event.stopImmediatePropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(Math.max(0, options.findIndex((option) => option.value === value)));
    const timer = window.setTimeout(() => searchRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [open, options, value]);

  useEffect(() => {
    if (!open) return;
    const active = listRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    active?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  const choose = (option: SearchSelectOption) => {
    onChange(option.value);
    setOpen(false);
  };

  return (
    <div className={`search-select ${className}`.trim()} ref={rootRef}>
      <button
        id={id}
        type="button"
        className="input search-select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span className="search-select-value">{selected ? selected.label : placeholder}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>

      {open && (
        <div className="search-select-menu">
          <div className="search-select-search">
            <Search size={13} aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              className="input"
              value={query}
              placeholder={searchPlaceholder}
              aria-label={`${ariaLabel}: buscar`}
              autoComplete="off"
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setActiveIndex((index) => Math.min(index + 1, Math.max(filtered.length - 1, 0)));
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  setActiveIndex((index) => Math.max(index - 1, 0));
                } else if (event.key === 'Enter') {
                  event.preventDefault();
                  const option = filtered[activeIndex];
                  if (option) choose(option);
                }
              }}
            />
          </div>

          <div className="search-select-list" role="listbox" aria-label={ariaLabel} ref={listRef}>
            {filtered.length === 0 ? (
              <p className="search-select-empty">Sin resultados</p>
            ) : (
              filtered.map((option, index) => (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={option.value === value}
                  data-active={index === activeIndex ? 'true' : undefined}
                  className={`search-select-option${index === activeIndex ? ' is-active' : ''}${
                    option.value === value ? ' is-selected' : ''
                  }`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(option)}
                >
                  <span className="search-select-option-label">{option.label}</span>
                  {option.description && (
                    <span className="search-select-option-description">{option.description}</span>
                  )}
                  {option.value === value && <Check size={13} aria-hidden="true" />}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

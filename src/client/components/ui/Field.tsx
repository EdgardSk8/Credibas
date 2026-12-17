import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye, EyeOff, Info } from 'lucide-react';

export function FieldHint({ text, label, title }: { text: string; label?: string; title?: string }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number; below: boolean } | null>(null);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const tooltipId = useId();

  useEffect(() => {
    if (!open) return;

    const place = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;

      const width = Math.min(240, window.innerWidth - 24);
      const left = Math.min(
        Math.max(rect.left + rect.width / 2 - width / 2, 12),
        window.innerWidth - width - 12,
      );
      const below = rect.top < 96;
      setPosition({ top: below ? rect.bottom + 8 : rect.top - 8, left, below });
    };

    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);

    const onPointerDown = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <span className="field-hint-wrap" ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className="field-hint-button"
        aria-label={label ? `Más información sobre ${label}` : 'Más información'}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <Info size={14} aria-hidden="true" />
      </button>
      {open &&
        position &&
        createPortal(
          <span
            className={`field-hint-popover${position.below ? ' is-below' : ''}`}
            id={tooltipId}
            role="tooltip"
            style={{
              top: position.top,
              left: position.left,
              transform: position.below ? undefined : 'translateY(-100%)',
            }}
          >
            {title && <strong className="field-hint-popover-title">{title}</strong>}
            {text}
          </span>,
          document.body,
        )}
    </span>
  );
}

interface FieldProps {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: (id: string) => ReactNode;
  className?: string;
}

export function Field({ label, hint, error, required, children, className = '' }: FieldProps) {
  const id = useId();
  return (
    <div className={`field ${className}`}>
      {(label || (hint && !error)) && (
        <span className="field-label-row">
          {label && (
            <label className="field-label" htmlFor={id}>
              {label} {required && <span className="req">*</span>}
            </label>
          )}
          {hint && !error && <FieldHint text={hint} label={label} />}
        </span>
      )}
      {children(id)}
      {error && (
        <span className="field-error" id={`${id}-error`}>
          {error}
        </span>
      )}
    </div>
  );
}

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  suffix?: string;
  fieldClassName?: string;
}

export function Input({ label, hint, error, suffix, fieldClassName, onClick, onKeyDown, onBlur, ...rest }: InputProps) {
  const isDate = rest.type === 'date';
  const datePlaceholder = isDate ? (rest.placeholder ?? 'día/mes/año') : null;
  // Los campos de fecha controlados reciben el valor en formato ISO (yyyy-mm-dd).
  const hasValue = rest.value !== undefined && rest.value !== null && String(rest.value).length > 0;
  // Mientras se teclea en un campo vacío se revela el editor nativo (ver components.css).
  const [dateEditing, setDateEditing] = useState(false);

  return (
    <Field label={label} hint={hint} error={error} required={rest.required} className={fieldClassName}>
      {(id) => {
        const control = (
          <input
            id={id}
            className="input"
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            {...rest}
            {...(isDate ? { placeholder: datePlaceholder ?? undefined, title: rest.title ?? 'Día/Mes/Año' } : {})}
            onClick={(event) => {
              onClick?.(event);
              // Fecha vacía: el clic abre el calendario nativo en lugar de mostrar
              // la máscara del navegador («dd/mm/aaaa»).
              if (!isDate || hasValue) return;
              const input = event.currentTarget as HTMLInputElement & { showPicker?: () => void };
              if (typeof input.showPicker !== 'function') return;
              try {
                input.showPicker();
              } catch {
                /* Sin gesto de usuario el navegador no permite abrir el calendario. */
              }
            }}
            onKeyDown={(event) => {
              onKeyDown?.(event);
              if (isDate && !hasValue && /^\d$/.test(event.key)) setDateEditing(true);
            }}
            onBlur={(event) => {
              onBlur?.(event);
              if (isDate) setDateEditing(false);
            }}
          />
        );

        return (
          <div className={suffix ? 'input-group' : 'field-control'}>
            {datePlaceholder ? (
              <div className={`date-input-wrap ${hasValue ? 'has-value' : 'is-empty'}${!hasValue && dateEditing ? ' is-editing' : ''}`}>
                {control}
                {!hasValue && (
                  <span className="date-placeholder" aria-hidden="true">
                    {datePlaceholder}
                  </span>
                )}
              </div>
            ) : (
              control
            )}
            {suffix && <span className="input-suffix">{suffix}</span>}
          </div>
        );
      }}
    </Field>
  );
}

type PasswordInputProps = Omit<InputProps, 'type' | 'suffix'>;

export function PasswordInput({ label, hint, error, fieldClassName, ...rest }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const toggleLabel = visible ? 'Ocultar contraseña' : 'Mostrar contraseña';
  return (
    <Field label={label} hint={hint} error={error} required={rest.required} className={fieldClassName}>
      {(id) => (
        <div className="input-group">
          <input
            id={id}
            className="input"
            type={visible ? 'text' : 'password'}
            aria-invalid={error ? 'true' : undefined}
            {...rest}
          />
          <button
            type="button"
            className="input-toggle"
            onClick={() => setVisible((value) => !value)}
            aria-label={toggleLabel}
            aria-pressed={visible}
            title={toggleLabel}
          >
            {visible ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      )}
    </Field>
  );
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
  options: Array<{ value: string; label: string }>;
  fieldClassName?: string;
}

export function Select({ label, hint, error, options, fieldClassName, ...rest }: SelectProps) {
  return (
    <Field label={label} hint={hint} error={error} required={rest.required} className={fieldClassName}>
      {(id) => (
        <select id={id} className="select" aria-invalid={error ? 'true' : undefined} {...rest}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  fieldClassName?: string;
}

export function Textarea({ label, hint, error, fieldClassName, ...rest }: TextareaProps) {
  return (
    <Field label={label} hint={hint} error={error} required={rest.required} className={fieldClassName}>
      {(id) => <textarea id={id} className="textarea" aria-invalid={error ? 'true' : undefined} {...rest} />}
    </Field>
  );
}

interface CheckboxProps extends InputHTMLAttributes<HTMLInputElement> {
  label: ReactNode;
}

export function Checkbox({ label, ...rest }: CheckboxProps) {
  return (
    <label className="checkbox">
      <input type="checkbox" {...rest} />
      <span>{label}</span>
    </label>
  );
}

import {
  Children,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { Loader2 } from 'lucide-react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'info';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
  block?: boolean;
  /** Fuerza el modo icono (con etiqueta accesible) aunque el texto quepa. */
  forceIconOnly?: boolean;
}

const variantClass: Record<Variant, string> = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  ghost: 'btn-ghost',
  danger: 'btn-danger',
  info: 'btn-info',
};

const sizeClass: Record<Size, string> = {
  sm: 'btn-sm',
  md: '',
  lg: 'btn-lg',
};

/** Envuelve los textos para poder ocultarlos cuando el botón no tiene espacio. */
function renderChildren(children: ReactNode): { content: ReactNode[]; label: string } {
  const labelParts: string[] = [];

  const content = Children.toArray(children)
    .map((child, index) => {
      if (typeof child === 'string' || typeof child === 'number') {
        const text = String(child).trim();
        if (!text) return null;
        labelParts.push(text);
        return (
          <span className="btn-text" key={`text-${index}`}>
            {text}
          </span>
        );
      }
      return child;
    })
    .filter(Boolean) as ReactNode[];

  return { content, label: labelParts.join(' ') };
}

/**
 * Botón con degradado a solo-icono: si la etiqueta no cabe en el ancho
 * disponible (por ejemplo, acciones de cabecera en móvil), se oculta el texto
 * y queda el icono con `aria-label` y tooltip.
 */
export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon,
  block = false,
  forceIconOnly = false,
  className = '',
  children,
  disabled,
  type = 'button',
  'aria-label': ariaLabel,
  ...rest
}: ButtonProps) {
  const classes = ['btn', variantClass[variant], sizeClass[size], block ? 'btn-block' : '', className]
    .filter(Boolean)
    .join(' ');

  const buttonRef = useRef<HTMLButtonElement>(null);
  const [iconOnly, setIconOnly] = useState(false);
  const { content, label } = renderChildren(children);
  const forced = Boolean(forceIconOnly && icon);
  const effectiveIconOnly = forced || iconOnly;

  useLayoutEffect(() => {
    const button = buttonRef.current;
    if (!label || !button || forced) return;

    /**
     * Se mide la etiqueta real: si el texto queda recortado dentro del botón
     * (contenedor estrecho) y hay icono delante, se muestra solo el icono.
     */
    const update = () => {
      if (!button.isConnected || button.clientWidth === 0) return;

      const first = button.firstElementChild;
      // Solo se degrada si el primer elemento es un icono (no un icono final).
      if (!first || first.tagName.toLowerCase() !== 'svg') {
        button.classList.remove('is-icon-only');
        setIconOnly(false);
        return;
      }

      // Con el texto oculto no se puede medir: se muestra antes de leer.
      const wasIconOnly = button.classList.contains('is-icon-only');
      if (wasIconOnly) button.classList.remove('is-icon-only');

      const clipped = Array.from(button.querySelectorAll('.btn-text')).some(
        (span) => span.scrollWidth > span.clientWidth + 1,
      );

      button.classList.toggle('is-icon-only', clipped);
      setIconOnly(clipped);
    };

    update();

    const observer = new ResizeObserver(update);
    observer.observe(button);
    if (button.parentElement) observer.observe(button.parentElement);
    document.fonts?.ready.then(update).catch(() => undefined);

    return () => observer.disconnect();
  }, [label, loading, forced]);

  return (
    <button
      ref={buttonRef}
      type={type}
      className={effectiveIconOnly ? `${classes} is-icon-only` : classes}
      disabled={disabled || loading}
      aria-label={effectiveIconOnly && label ? label : ariaLabel}
      title={effectiveIconOnly ? label || ariaLabel : undefined}
      {...rest}
    >
      {loading ? <Loader2 size={16} className="spin-icon" /> : icon}
      {content}
    </button>
  );
}

import type { ReactNode } from 'react';

interface PageHeaderProps {
  /** @deprecated El topbar de la aplicación ya muestra el título de la página. */
  title?: string;
  /** @deprecated El encabezado ya no muestra descripciones. */
  description?: string;
  actions?: ReactNode;
  /** @deprecated El encabezado ya no muestra etiquetas. */
  eyebrow?: ReactNode;
  /** @deprecated */
  eyebrowPosition?: 'above' | 'below';
  /** @deprecated El topbar ya identifica la página con su icono. */
  icon?: ReactNode;
}

/**
 * Barra de acciones de la página. El título, la descripción y el icono los
 * muestra el topbar; aquí solo quedan las acciones alineadas a la derecha.
 */
export function PageHeader({ actions }: PageHeaderProps) {
  if (!actions) return null;

  return (
    <div className="page-header page-header-actions-only">
      <div className="page-actions">{actions}</div>
    </div>
  );
}

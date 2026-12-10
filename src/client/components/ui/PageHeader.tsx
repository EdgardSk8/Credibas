import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  eyebrow?: ReactNode;
  /** El identificador puede mostrarse arriba o debajo del nombre. */
  eyebrowPosition?: 'above' | 'below';
  icon?: ReactNode;
}

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  eyebrowPosition = 'above',
  icon,
}: PageHeaderProps) {
  const eyebrowNode = eyebrow ? <span className="eyebrow">{eyebrow}</span> : null;

  return (
    <div className="page-header">
      <div style={{ minWidth: 0 }}>
        {eyebrowPosition === 'above' && eyebrowNode}
        <div className="page-heading">
          {icon && <span className="page-icon">{icon}</span>}
          <div style={{ minWidth: 0 }}>
            <h1>{title}</h1>
            {description && <p>{description}</p>}
          </div>
        </div>
        {eyebrowPosition === 'below' && eyebrowNode}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Layers, Lock } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

const MODULE_LABELS: Record<string, string> = {
  reports: 'Reportes y auditoría',
  collections: 'Cobranza',
  cash: 'Control de caja',
};

/**
 * Si el plan activo no incluye el módulo, muestra una tarjeta de mejora en
 * lugar de dejar la vista vacía o con el error del backend.
 */
export function ModuleGate({ moduleKey, children }: { moduleKey: string; children: ReactNode }) {
  const { activeMembership } = useAuth();
  const modules = activeMembership?.modules ?? [];

  if (modules.includes(moduleKey)) return <>{children}</>;

  return (
    <section className="card module-locked">
      <div className="card-header">
        <div>
          <div className="card-title">
            <Lock size={16} aria-hidden="true" /> {MODULE_LABELS[moduleKey] ?? 'Módulo'} no incluido en tu plan
          </div>
          <div className="card-subtitle">
            Tu plan actual no incluye este módulo. Mejora tu plan para desbloquearlo sin perder tus datos.
          </div>
        </div>
      </div>
      <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
        <Link to="/app/planes" className="btn btn-primary">
          <Layers size={15} aria-hidden="true" /> Ver planes
        </Link>
        <Link to="/app/suscripcion" className="btn btn-secondary">
          Ver suscripción
        </Link>
      </div>
    </section>
  );
}

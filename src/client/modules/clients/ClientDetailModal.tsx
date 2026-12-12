import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, MapPin, Pencil, Phone, Plus, Wallet } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/Badge';
import { ClientStatusBadge } from '../../components/ui/ClientStatusBadge';
import { ClientFormModal } from './ClientFormModal';
import { api, errorMessage } from '../../lib/api';
import { money } from '../../lib/format';
import { loanStatus } from '../../lib/status';
import { useAuth } from '../../hooks/useAuth';
import { PERMISSIONS } from '@shared/rbac';
import type { ClientSummary, LoanSummary } from '@shared/types';

interface ClientDetailResponse {
  client: ClientSummary;
  loans: LoanSummary[];
}

interface ClientDetailModalProps {
  clientId: string | null;
  onClose: () => void;
  onChanged?: () => void;
}

/** Ficha resumida del cliente dentro del listado, sin salir de la vista. */
export function ClientDetailModal({ clientId, onClose, onChanged }: ClientDetailModalProps) {
  const { activeMembership, hasPermission } = useAuth();
  const currency = activeMembership?.currency ?? 'NIO';
  const queryClient = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);

  const query = useQuery({
    queryKey: ['client', clientId],
    queryFn: () => api.get<ClientDetailResponse>(`/api/clients/${clientId}`),
    enabled: Boolean(clientId),
  });

  const client = query.data?.client;
  const loans = query.data?.loans ?? [];
  const stats = client?.stats;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['client', clientId] });
    void queryClient.invalidateQueries({ queryKey: ['clients'] });
    onChanged?.();
  };

  return (
    <>
      <Modal
        open={Boolean(clientId)}
        onClose={onClose}
        title={client?.fullName ?? 'Ficha del cliente'}
        subtitle={client ? `${client.code}${client.identification ? ` · ${client.identification}` : ''}` : undefined}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>
              Cerrar
            </Button>
            {client && hasPermission(PERMISSIONS.clientsWrite) && (
              <Button variant="secondary" icon={<Pencil size={15} />} onClick={() => setEditOpen(true)}>
                Editar
              </Button>
            )}
            {client && hasPermission(PERMISSIONS.loansWrite) && (
              <Link to={`/app/prestamos/nuevo?clientId=${client.id}`} onClick={onClose}>
                <Button variant="primary" icon={<Plus size={16} />}>
                  Nuevo préstamo
                </Button>
              </Link>
            )}
          </>
        }
      >
        {query.isLoading && <p className="field-hint">Cargando ficha del cliente…</p>}

        {query.isError && <div className="alert alert-danger">{errorMessage(query.error)}</div>}

        {client && (
          <div className="client-detail">
            <div className="client-detail-head">
              <div className="client-detail-tags">
                <ClientStatusBadge status={client.status} stats={client.stats} />
                <span className="badge badge-neutral">
                  {loans.filter((loan) => loan.status === 'active').length} préstamo(s) activo(s)
                </span>
              </div>
            </div>

            <div className="summary-strip summary-strip--plain client-detail-stats">
              <div className="stat">
                <span className="stat-label">Pendiente</span>
                <span className="stat-value">{money(stats?.outstandingCents ?? 0, currency)}</span>
              </div>
              <div className="stat">
                <span className="stat-label">Vencido</span>
                <span
                  className="stat-value"
                  style={{ color: (stats?.overdueCents ?? 0) > 0 ? 'var(--danger)' : undefined }}
                >
                  {money(stats?.overdueCents ?? 0, currency)}
                </span>
              </div>
              <div className="stat">
                <span className="stat-label">Total pagado</span>
                <span className="stat-value">{money(stats?.totalPaidCents ?? 0, currency)}</span>
              </div>
            </div>

            <dl className="client-detail-meta">
              <div>
                <dt>
                  <Phone size={13} /> Teléfono
                </dt>
                <dd>{client.phone ?? '—'}</dd>
              </div>
              <div>
                <dt>
                  <Mail size={13} /> Correo
                </dt>
                <dd>{client.email ?? '—'}</dd>
              </div>
              {client.address && (
                <div>
                  <dt>
                    <MapPin size={13} /> Dirección
                  </dt>
                  <dd>{client.address}</dd>
                </div>
              )}
            </dl>

            <div className="client-detail-loans">
              <h3 className="client-detail-title">
                <Wallet size={14} /> Préstamos
              </h3>
              {loans.length === 0 ? (
                <p className="field-hint">Este cliente todavía no tiene créditos registrados.</p>
              ) : (
                <div className="table-wrap" style={{ border: 0 }}>
                  <table className="table table-compact table-centered">
                    <thead>
                      <tr>
                        <th>Préstamo</th>
                        <th>Pendiente</th>
                        <th>Estado</th>
                        <th>Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loans.map((loan) => (
                        <tr key={loan.id}>
                          <td className="cell-strong">{loan.code}</td>
                          <td className="numeric">{money(loan.metrics.outstandingCents, loan.currency)}</td>
                          <td>
                            <StatusBadge map={loanStatus} value={loan.status} />
                          </td>
                          <td className="cell-actions">
                            <Link
                              to={`/app/prestamos/${loan.id}`}
                              className="icon-button"
                              aria-label={`Ver préstamo ${loan.code}`}
                              onClick={onClose}
                            >
                              <Wallet size={15} />
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {client.notes && (
              <div className="client-detail-notes">
                <h3 className="client-detail-title">Notas internas</h3>
                <p>{client.notes}</p>
              </div>
            )}
          </div>
        )}
      </Modal>

      {client && (
        <ClientFormModal
          open={editOpen}
          onClose={() => setEditOpen(false)}
          onSaved={() => {
            setEditOpen(false);
            refresh();
          }}
          client={client}
        />
      )}
    </>
  );
}

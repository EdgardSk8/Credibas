import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Banknote,
  Eye,
  FileText,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  StickyNote,
  Trash2,
  Upload,
  User,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { ClientStatusBadge } from '../../components/ui/ClientStatusBadge';
import { EmptyState, LoadingBlock } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { ClientFormModal } from './ClientFormModal';
import { PaymentModal } from '../payments/PaymentModal';
import { Input } from '../../components/ui/Field';
import { api, errorMessage } from '../../lib/api';
import { prepareUpload } from '../../lib/images';
import { dateShort, money } from '../../lib/format';
import { loanStatus } from '../../lib/status';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../components/ui/Toasts';
import { PERMISSIONS } from '@shared/rbac';
import type { ClientSummary, LoanSummary } from '@shared/types';

interface ClientDetailResponse {
  client: ClientSummary;
  loans: LoanSummary[];
}

interface DocumentItem {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
  downloadUrl: string;
}

export function ClientDetailPage() {
  const { clientId } = useParams();
  const { activeMembership, hasPermission } = useAuth();
  const currency = activeMembership?.currency ?? 'NIO';
  const queryClient = useQueryClient();
  const toast = useToast();

  const [editOpen, setEditOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [documentToDelete, setDocumentToDelete] = useState<DocumentItem | null>(null);
  const [documentPreview, setDocumentPreview] = useState<DocumentItem | null>(null);
  const [documentToRename, setDocumentToRename] = useState<DocumentItem | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const query = useQuery({
    queryKey: ['client', clientId],
    queryFn: () => api.get<ClientDetailResponse>(`/api/clients/${clientId}`),
    enabled: Boolean(clientId),
  });

  const documentsQuery = useQuery({
    queryKey: ['client-documents', clientId],
    queryFn: () => api.get<{ items: DocumentItem[] }>(`/api/clients/${clientId}/documents`),
    enabled: Boolean(clientId),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['client', clientId] });
    void queryClient.invalidateQueries({ queryKey: ['clients'] });
  };

  const onUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      // Las fotos se reducen y recomprimen antes de enviarse.
      const prepared = await prepareUpload(file);
      const form = new FormData();
      form.append('file', prepared);
      await api.upload(`/api/clients/${clientId}/documents`, form);
      toast.success('Documento adjuntado.');
      await queryClient.invalidateQueries({ queryKey: ['client-documents', clientId] });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const deleteDocument = async () => {
    if (!documentToDelete) return;
    try {
      await api.delete(`/api/clients/documents/${documentToDelete.id}`);
      toast.success('Documento eliminado.');
      setDocumentToDelete(null);
      await queryClient.invalidateQueries({ queryKey: ['client-documents', clientId] });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const startRename = (document: DocumentItem) => {
    setDocumentToRename(document);
    setRenameValue(document.filename);
  };

  const renameDocument = async () => {
    if (!documentToRename) return;
    const filename = renameValue.trim();
    if (!filename) {
      toast.error('Escribe un nombre para el documento.');
      return;
    }
    setRenaming(true);
    try {
      await api.patch(`/api/clients/documents/${documentToRename.id}`, { filename });
      toast.success('Nombre del documento actualizado.');
      setDocumentToRename(null);
      await queryClient.invalidateQueries({ queryKey: ['client-documents', clientId] });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setRenaming(false);
    }
  };

  const isImage = (document: DocumentItem) => document.contentType.startsWith('image/');
  const isPdf = (document: DocumentItem) => document.contentType === 'application/pdf';

  if (query.isLoading) return <LoadingBlock label="Cargando ficha del cliente…" />;
  if (query.isError || !query.data) {
    return (
      <div className="alert alert-danger">
        <span>{errorMessage(query.error)}</span>
      </div>
    );
  }

  const { client, loans } = query.data;
  const stats = client.stats;
  const activeLoans = loans.filter((loan) => loan.status === 'active');

  return (
    <>
      <div className="detail-actions">
        <Link to="/app/clientes" className="btn btn-ghost detail-actions-back">
          <ArrowLeft size={16} />
          Volver
        </Link>
        <div className="detail-actions-main">
          {hasPermission(PERMISSIONS.clientsWrite) && (
            <Button variant="secondary" icon={<Pencil size={15} />} onClick={() => setEditOpen(true)}>
              Editar
            </Button>
          )}
          {hasPermission(PERMISSIONS.paymentsWrite) && activeLoans.length > 0 && (
            <Button variant="primary" icon={<Banknote size={16} />} onClick={() => setPaymentOpen(true)}>
              Registrar pago
            </Button>
          )}
          {hasPermission(PERMISSIONS.loansWrite) && (
            <Link to={`/app/prestamos/nuevo?clientId=${client.id}`}>
              <Button variant={activeLoans.length > 0 ? 'secondary' : 'primary'} icon={<Plus size={16} />}>
                Nuevo préstamo
              </Button>
            </Link>
          )}
        </div>
      </div>

      <div className="client-profile-grid">
        <section className="card client-profile-card client-profile-identity">
          <h2 className="client-profile-section-title">
            <User size={15} />
            Cliente
          </h2>
          <div className="client-profile-name-row">
            <h1>{client.fullName}</h1>
            <ClientStatusBadge status={client.status} stats={client.stats} />
          </div>
          <p className="client-profile-meta">
            {client.identification ? (
              <>
                Identificación: <strong>{client.identification}</strong>
              </>
            ) : (
              'Sin identificación registrada'
            )}
          </p>
          <div className="client-profile-quick">
            {client.phone && (
              <>
                <a href={`tel:${client.phone}`} className="btn btn-sm">
                  <Phone size={13} /> Llamar
                </a>
                <a
                  href={`https://wa.me/${client.phone.replace(/[^\d]/g, '')}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm"
                >
                  <MessageCircle size={13} /> WhatsApp
                </a>
              </>
            )}
          </div>
        </section>

        <section className="card client-profile-card">
          <h2 className="client-profile-section-title">
            <UserRound size={14} />
            Contacto del usuario
          </h2>
          <div className="detail-meta client-profile-meta-grid">
            <div className="meta-row">
              <span>
                <Phone size={13} /> Teléfono
              </span>
              <strong>{client.phone ?? '—'}</strong>
            </div>
            <div className="meta-row">
              <span>
                <Mail size={13} /> Correo
              </span>
              <strong>{client.email ?? '—'}</strong>
            </div>
            <div className="meta-row client-profile-address">
              <span>Dirección</span>
              <strong>{client.address ?? '—'}</strong>
            </div>
          </div>
        </section>
      </div>

      <div className="summary-strip summary-strip--plain">
        <div className="stat">
          <span className="stat-label">Préstamos activos</span>
          <span className="stat-value">{stats?.activeLoans ?? 0}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Saldo pendiente</span>
          <span className="stat-value">{money(stats?.outstandingCents ?? 0, currency)}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Saldo vencido</span>
          <span className="stat-value" style={{ color: (stats?.overdueCents ?? 0) > 0 ? 'var(--danger)' : undefined }}>
            {money(stats?.overdueCents ?? 0, currency)}
          </span>
        </div>
        <div className="stat">
          <span className="stat-label">Total pagado</span>
          <span className="stat-value">{money(stats?.totalPaidCents ?? 0, currency)}</span>
        </div>
        <div className="stat stat--positive">
          <span className="stat-label">Utilidad</span>
          <span className="stat-value">{money(stats?.utilityCents ?? 0, currency)}</span>
        </div>
      </div>

      <div className="dashboard-stack">
          <section className="card card--tight">
            <div className="card-header">
              <div>
                <div className="card-title">
                  <span className="icon-chip">
                    <Wallet size={13} />
                  </span>
                  Préstamos del cliente
                </div>
                <div className="card-subtitle">{loans.length} préstamo(s) registrado(s)</div>
              </div>
            </div>

            {loans.length === 0 ? (
              <EmptyState
                icon={<Wallet size={20} />}
                title="Sin préstamos"
                description="Este cliente todavía no tiene créditos registrados."
                action={
                  hasPermission(PERMISSIONS.loansWrite) ? (
                    <Link to={`/app/prestamos/nuevo?clientId=${client.id}`}>
                      <Button variant="primary" icon={<Plus size={16} />}>
                        Crear préstamo
                      </Button>
                    </Link>
                  ) : undefined
                }
              />
            ) : (
              <div className="table-wrap" style={{ border: 0 }}>
                <table className="table table-compact table-centered">
                  <thead>
                    <tr>
                      <th>Préstamo</th>
                      <th>Desembolso</th>
                      <th>Capital</th>
                      <th>Pendiente</th>
                      <th>Estado</th>
                      <th>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loans.map((loan) => (
                      <tr key={loan.id}>
                        <td className="cell-strong">{loan.code}</td>
                        <td>{dateShort(loan.disbursementDate)}</td>
                        <td className="numeric">{money(loan.principalCents, loan.currency)}</td>
                        <td className="numeric">{money(loan.metrics.outstandingCents, loan.currency)}</td>
                        <td>
                          <StatusBadge map={loanStatus} value={loan.status} />
                        </td>
                        <td className="cell-actions">
                          <Link
                            to={`/app/prestamos/${loan.id}`}
                            className="icon-button"
                            aria-label={`Ver préstamo ${loan.code}`}
                          >
                            <Eye size={15} />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <div className="card-title">
                  <span className="icon-chip">
                    <FileText size={13} />
                  </span>
                  Documentos
                </div>
                <div className="card-subtitle">
                  Cédula, comprobantes y soportes (máx. 10 MB). Las imágenes se optimizan al subirlas.
                </div>
              </div>
              {hasPermission(PERMISSIONS.clientsDocuments) && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
                    onChange={onUpload}
                    style={{ display: 'none' }}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<Upload size={14} />}
                    loading={uploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Adjuntar
                  </Button>
                </>
              )}
            </div>

            {(documentsQuery.data?.items.length ?? 0) === 0 ? (
              <p className="field-hint">Sin documentos adjuntos.</p>
            ) : (
              <div className="document-list">
                {documentsQuery.data?.items.map((document) => (
                  <div key={document.id} className="document-item">
                    <button
                      type="button"
                      className="document-thumb"
                      onClick={() => setDocumentPreview(document)}
                      aria-label={`Vista previa de ${document.filename}`}
                    >
                      {isImage(document) ? (
                        <img src={document.downloadUrl} alt="" loading="lazy" />
                      ) : (
                        <FileText size={20} />
                      )}
                    </button>
                    <div className="document-info">
                      <strong title={document.filename}>{document.filename}</strong>
                      <span>
                        {(document.sizeBytes / 1024).toFixed(0)} KB · {dateShort(document.createdAt)}
                      </span>
                    </div>
                    <div className="document-actions">
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => setDocumentPreview(document)}
                        aria-label={`Vista previa de ${document.filename}`}
                      >
                        <Eye size={15} />
                      </button>
                      {hasPermission(PERMISSIONS.clientsDocuments) && (
                        <button
                          type="button"
                          className="icon-button"
                          onClick={() => startRename(document)}
                          aria-label={`Editar nombre de ${document.filename}`}
                        >
                          <Pencil size={15} />
                        </button>
                      )}
                      <a href={document.downloadUrl} className="icon-button" aria-label={`Descargar ${document.filename}`}>
                        <FileText size={15} />
                      </a>
                      {hasPermission(PERMISSIONS.clientsDocuments) && (
                        <button
                          type="button"
                          className="icon-button"
                          onClick={() => setDocumentToDelete(document)}
                          aria-label={`Eliminar ${document.filename}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
      </div>

      <div className="client-secondary-grid">
        <section className="card">
          <div className="card-header">
            <div className="card-title">
              <span className="icon-chip">
                <Users size={13} />
              </span>
              Referencias
            </div>
            {hasPermission(PERMISSIONS.clientsWrite) && (
              <Button
                variant="ghost"
                size="sm"
                icon={<Plus size={14} />}
                forceIconOnly
                aria-label="Agregar referencia"
                onClick={() => setEditOpen(true)}
              />
            )}
          </div>
          {client.references.length === 0 ? (
            <p className="field-hint">Sin referencias registradas.</p>
          ) : (
            <div className="detail-meta">
              {client.references.map((reference, index) => (
                <div key={`${reference.name}-${index}`} className="meta-row">
                  <span>
                    {reference.name}
                    {reference.relationship ? ` · ${reference.relationship}` : ''}
                  </span>
                  <strong>{reference.phone ?? '—'}</strong>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <div className="card-title">
              <span className="icon-chip">
                <StickyNote size={13} />
              </span>
              Notas internas
            </div>
            {hasPermission(PERMISSIONS.clientsWrite) && (
              <Button
                variant="ghost"
                size="sm"
                icon={<Plus size={14} />}
                forceIconOnly
                aria-label="Agregar nota"
                onClick={() => setEditOpen(true)}
              />
            )}
          </div>
          <p className="text-muted" style={{ fontSize: 'var(--text-sm)', whiteSpace: 'pre-wrap' }}>
            {client.notes || 'Sin notas.'}
          </p>
          <Badge tone="neutral" className="no-print" style={{ marginTop: 'var(--space-3)' }}>
            Visible solo para tu equipo
          </Badge>
        </section>
      </div>

      <ClientFormModal open={editOpen} onClose={() => setEditOpen(false)} onSaved={refresh} client={client} />

      <Modal
        open={Boolean(documentToDelete)}
        onClose={() => setDocumentToDelete(null)}
        title="Eliminar documento"
        subtitle={documentToDelete?.filename}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDocumentToDelete(null)}>
              Cancelar
            </Button>
            <Button variant="danger" onClick={deleteDocument}>
              Eliminar
            </Button>
          </>
        }
      >
        <p className="text-muted" style={{ fontSize: 'var(--text-sm)' }}>
          El archivo se eliminará del almacenamiento. Esta acción no se puede deshacer.
        </p>
      </Modal>

      <Modal
        open={Boolean(documentPreview)}
        onClose={() => setDocumentPreview(null)}
        title={documentPreview?.filename ?? 'Documento'}
        subtitle={
          documentPreview
            ? `${(documentPreview.sizeBytes / 1024).toFixed(0)} KB · ${dateShort(documentPreview.createdAt)}`
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setDocumentPreview(null)}>
              Cerrar
            </Button>
            {documentPreview && (
              <a href={documentPreview.downloadUrl} className="btn btn-secondary">
                <FileText size={15} />
                Abrir
              </a>
            )}
          </>
        }
      >
        {documentPreview && isImage(documentPreview) && (
          <img
            className="document-preview-image"
            src={documentPreview.downloadUrl}
            alt={documentPreview.filename}
          />
        )}
        {documentPreview && isPdf(documentPreview) && (
          <iframe
            className="document-preview-frame"
            src={`${documentPreview.downloadUrl}?inline=1`}
            title={documentPreview.filename}
          />
        )}
        {documentPreview && !isImage(documentPreview) && !isPdf(documentPreview) && (
          <p className="text-muted" style={{ fontSize: 'var(--text-sm)' }}>
            Este formato no tiene vista previa. Ábrelo para revisarlo.
          </p>
        )}
      </Modal>

      <Modal
        open={Boolean(documentToRename)}
        onClose={() => setDocumentToRename(null)}
        title="Renombrar documento"
        subtitle={documentToRename?.filename}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDocumentToRename(null)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={renameDocument} loading={renaming}>
              Guardar
            </Button>
          </>
        }
      >
        <Input
          label="Nombre del archivo"
          value={renameValue}
          maxLength={160}
          onChange={(event) => setRenameValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void renameDocument();
          }}
          autoFocus
        />
      </Modal>

      <PaymentModal
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        onSaved={refresh}
        clientId={client.id}
        loanId={activeLoans.length === 1 ? activeLoans[0]?.id : undefined}
        loanLabel={activeLoans.length === 1 ? activeLoans[0]?.code : undefined}
      />
    </>
  );
}

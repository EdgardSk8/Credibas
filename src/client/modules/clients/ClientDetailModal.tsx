import { createContext, useContext, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Eye,
  FileText,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  StickyNote,
  Trash2,
  Upload,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Field';
import { StatusBadge } from '../../components/ui/Badge';
import { ClientStatusBadge } from '../../components/ui/ClientStatusBadge';
import { Pagination } from '../../components/ui/Pagination';
import { usePagination } from '../../hooks/usePagination';
import { useToast } from '../../components/ui/Toasts';
import { useLoanDetailModal } from '../loans/LoanDetailModal';
import { useNewLoanModal } from '../loans/NewLoanModal';
import { ClientFormModal } from './ClientFormModal';
import { api, errorMessage } from '../../lib/api';
import { prepareUpload } from '../../lib/images';
import { dateShort, money } from '../../lib/format';
import { loanStatus } from '../../lib/status';
import { useAuth } from '../../hooks/useAuth';
import { PERMISSIONS } from '@shared/rbac';
import { periodsPerYear } from '@shared/finance/dates';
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

/** Monto que el cliente paga al mes: cuota del período × períodos por mes. */
function monthlyInstallmentCents(loan: LoanSummary): number {
  if (loan.installmentCount <= 0) return 0;
  const perInstallment = loan.totalToPayCents / loan.installmentCount;
  const perMonth = periodsPerYear(loan.frequency, loan.customDays) / 12;
  return Math.round(perInstallment * perMonth);
}

interface ClientDetailModalProps {
  clientId: string | null;
  onClose: () => void;
  onChanged?: () => void;
}

export const ClientDetailContext = createContext<{ openClientDetail: (clientId: string) => void } | null>(null);

export function useClientDetailModal(): { openClientDetail: (clientId: string) => void } {
  const context = useContext(ClientDetailContext);
  if (!context) throw new Error('useClientDetailModal debe usarse dentro de ClientDetailProvider');
  return context;
}

/** Ficha completa del cliente en modal: datos, préstamos, documentos, referencias y notas. */
export function ClientDetailModal({ clientId, onClose, onChanged }: ClientDetailModalProps) {
  const { activeMembership, hasPermission } = useAuth();
  const { openLoanDetail } = useLoanDetailModal();
  const { openNewLoan } = useNewLoanModal();
  const currency = activeMembership?.currency ?? 'NIO';
  const queryClient = useQueryClient();
  const toast = useToast();
  const [editOpen, setEditOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  const [documentToDelete, setDocumentToDelete] = useState<DocumentItem | null>(null);
  const [documentPreview, setDocumentPreview] = useState<DocumentItem | null>(null);
  const [documentToRename, setDocumentToRename] = useState<DocumentItem | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);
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

  const client = query.data?.client;
  const loans = query.data?.loans ?? [];
  const loansPage = usePagination(loans);
  const stats = client?.stats;
  const totalProfitCents = loans
    .filter((loan) => loan.status !== 'cancelled' && loan.status !== 'draft')
    .reduce((sum, loan) => sum + loan.totalInterestCents + loan.totalFeeCents, 0);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['client', clientId] });
    void queryClient.invalidateQueries({ queryKey: ['clients'] });
    onChanged?.();
  };

  const refreshDocuments = () => queryClient.invalidateQueries({ queryKey: ['client-documents', clientId] });

  const changeStatus = async (nextStatus: string) => {
    if (!client || nextStatus === client.status) return;
    if (!['active', 'inactive', 'blocked'].includes(nextStatus)) return;
    setStatusSaving(true);
    try {
      await api.patch(`/api/clients/${client.id}`, { status: nextStatus });
      toast.success('Estado del cliente actualizado.');
      refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setStatusSaving(false);
    }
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
      await refreshDocuments();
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
      await refreshDocuments();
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
      await refreshDocuments();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setRenaming(false);
    }
  };

  const isImage = (document: DocumentItem) => document.contentType.startsWith('image/');
  const isPdf = (document: DocumentItem) => document.contentType === 'application/pdf';

  return (
    <>
      <Modal
        open={Boolean(clientId)}
        onClose={onClose}
        title="Detalles del usuario"
        size="lg"
        headerActions={
          client && hasPermission(PERMISSIONS.clientsWrite) ? (
            <>
              <select
                className="select status-select"
                aria-label="Estado del cliente"
                value={client.status}
                disabled={statusSaving || query.isFetching}
                onChange={(event) => void changeStatus(event.target.value)}
              >
                <option value="active">Activo</option>
                <option value="inactive">Inactivo</option>
                <option value="blocked">Bloqueado</option>
              </select>
              <Button
                variant="info"
                size="sm"
                icon={<Pencil size={14} />}
                aria-label="Editar"
                onClick={() => setEditOpen(true)}
              >
                Editar
              </Button>
            </>
          ) : undefined
        }
        footer={
          <>
            <Button variant="danger" onClick={onClose}>
              Cerrar
            </Button>
            {client && hasPermission(PERMISSIONS.loansWrite) && (
              <Button
                variant="primary"
                icon={<Plus size={16} />}
                onClick={() => {
                  onClose();
                  openNewLoan(client.id);
                }}
              >
                Nuevo préstamo
              </Button>
            )}
          </>
        }
      >
        {query.isLoading && <p className="field-hint">Cargando ficha del cliente…</p>}

        {query.isError && <div className="alert alert-danger">{errorMessage(query.error)}</div>}

        {client && (
          <div className="client-detail">
            <div className="summary-strip summary-strip--plain client-detail-stats">
              <div className="stat client-detail-stat-pending">
                <span className="stat-label">Pendiente</span>
                <span className="stat-value">{money(stats?.outstandingCents ?? 0, currency)}</span>
              </div>
              <div className="stat client-detail-stat-overdue">
                <span className="stat-label">Vencido</span>
                <span
                  className="stat-value"
                  style={{ color: (stats?.overdueCents ?? 0) > 0 ? 'var(--danger)' : undefined }}
                >
                  {money(stats?.overdueCents ?? 0, currency)}
                </span>
              </div>
              <div className="stat client-detail-stat-paid">
                <span className="stat-label">Total pagado</span>
                <span className="stat-value">{money(stats?.totalPaidCents ?? 0, currency)}</span>
              </div>
              <div className="stat client-detail-stat-profit">
                <span className="stat-label">Ganancia total</span>
                <span className="stat-value">{money(totalProfitCents, currency)}</span>
              </div>
            </div>

            <section className="client-detail-card">
              <h3 className="client-detail-title">
                <User size={14} /> Información del usuario
              </h3>
              <dl className="client-detail-meta">
                <div>
                  <dt>Nombre</dt>
                  <dd>{client.fullName}</dd>
                </div>
                <div>
                  <dt>Cédula</dt>
                  <dd>{client.identification ?? '—'}</dd>
                </div>
                <div>
                  <dt>Teléfono</dt>
                  <dd>{client.phone ?? '—'}</dd>
                </div>
                <div>
                  <dt>Correo</dt>
                  <dd>{client.email ?? '—'}</dd>
                </div>
                {client.address && (
                  <div>
                    <dt>Dirección</dt>
                    <dd>{client.address}</dd>
                  </div>
                )}
                <div>
                  <dt>ID</dt>
                  <dd>{client.code}</dd>
                </div>
                <div>
                  <dt>Estado</dt>
                  <dd>
                    <ClientStatusBadge status={client.status} stats={client.stats} />
                  </dd>
                </div>
                <div>
                  <dt>Préstamos activos</dt>
                  <dd>{loans.filter((loan) => loan.status === 'active').length}</dd>
                </div>
              </dl>
              {client.phone && (
                <div className="client-profile-quick">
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
                </div>
              )}
            </section>

            <div className="client-detail-loans">
              <h3 className="client-detail-title">Préstamos</h3>
              {loans.length === 0 ? (
                <p className="field-hint">Este cliente todavía no tiene créditos registrados.</p>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Préstamo</th>
                        <th>Cuota mensual</th>
                        <th>Pendiente</th>
                        <th>Cuotas restantes</th>
                        <th>Estado</th>
                        <th>Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loansPage.pageItems.map((loan) => (
                        <tr key={loan.id}>
                          <td className="cell-strong">{loan.code}</td>
                          <td className="numeric">{money(monthlyInstallmentCents(loan), loan.currency)}</td>
                          <td className="numeric">{money(loan.metrics.outstandingCents, loan.currency)}</td>
                          <td className="numeric">{loan.metrics.remainingInstallments}</td>
                          <td>
                            <StatusBadge map={loanStatus} value={loan.status} />
                          </td>
                          <td className="cell-actions">
                            <button
                              type="button"
                              className="icon-button"
                              aria-label={`Ver préstamo ${loan.code}`}
                              onClick={() => {
                                onClose();
                                openLoanDetail(loan.id);
                              }}
                            >
                              <Wallet size={15} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <Pagination
                    page={loansPage.page}
                    totalPages={loansPage.totalPages}
                    total={loansPage.total}
                    pageSize={loansPage.pageSize}
                    onPageChange={loansPage.setPage}
                    onPageSizeChange={loansPage.setPageSize}
                    itemLabel="préstamos"
                  />
                </div>
              )}
            </div>

            <section className="client-detail-card">
              <div className="client-detail-card-head">
                <h3 className="client-detail-title">
                  <FileText size={14} /> Documentos
                </h3>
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
                        className="icon-button"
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
                        <a
                          href={document.downloadUrl}
                          className="icon-button"
                          aria-label={`Descargar ${document.filename}`}
                        >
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

            <section className="client-detail-card">
              <div className="client-detail-card-head">
                <h3 className="client-detail-title">
                  <Users size={14} /> Referencias
                </h3>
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
                <dl className="client-detail-meta">
                  {client.references.map((reference, index) => (
                    <div key={`${reference.name}-${index}`}>
                      <dt>
                        {reference.name}
                        {reference.relationship ? ` · ${reference.relationship}` : ''}
                      </dt>
                      <dd>{reference.phone ?? '—'}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>

            <section className="client-detail-card">
              <div className="client-detail-card-head">
                <h3 className="client-detail-title">
                  <StickyNote size={14} /> Notas internas
                </h3>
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
              <div className="client-detail-notes">
                <p>{client.notes || 'Sin notas.'}</p>
              </div>
              <p className="field-hint" style={{ marginTop: 'var(--space-2)' }}>
                Visible solo para tu equipo.
              </p>
            </section>
          </div>
        )}
      </Modal>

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
        <p className="text-muted text-sm">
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
          <p className="text-muted text-sm">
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

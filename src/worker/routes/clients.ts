import { Hono } from 'hono';
import { dbFrom } from '../db';
import { AppError } from '../lib/errors';
import { newId } from '../lib/crypto';
import { paginated, parseBody, parseQuery } from '../middleware/core';
import { requireAuth, requireOrg, requirePermission } from '../middleware/guards';
import { PERMISSIONS } from '../../shared/rbac';
import { clientDocumentRenameSchema, clientInputSchema, clientListQuerySchema } from '../../shared/validation';
import { assertCanAdd, assertSubscriptionWritable, consumeExportQuota, getLimitState } from '../services/limits';
import { sniffFileType } from '../lib/file-type';
import {
  countClients,
  createClient,
  createClientDocument,
  deleteClientDocument,
  getClient,
  getClientDocument,
  getClientStats,
  getClientStatsBulk,
  listClientDocuments,
  listClients,
  renameClientDocument,
  softDeleteClient,
  updateClient,
} from '../repositories/clients';
import { listLoansByClient } from '../repositories/loans';
import { getSubscription } from '../repositories/subscriptions';
import { writeAudit } from '../repositories/audit';
import { mapClient, mapLoan } from './mappers';
import { todayInTimezone } from '../../shared/finance/dates';
import { buildXlsx, safeFileName, type XlsxCell } from '../lib/xlsx';
import type { AppEnv } from '../types';

export const clientRoutes = new Hono<AppEnv>();

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_CONTENT_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

clientRoutes.use('*', requireAuth, requireOrg);

clientRoutes.get('/', requirePermission(PERMISSIONS.clientsRead), async (c) => {
  const db = dbFrom(c.env.DB);
  const query = parseQuery(c, clientListQuerySchema);
  const orgId = c.get('orgId') as string;
  const today = todayInTimezone(c.get('orgTimezone'));

  const { items, total } = await listClients(db, orgId, {
    search: query.search,
    status: query.status,
    overdue: query.overdue === '1',
    activeLoans: query.activeLoans === undefined ? undefined : query.activeLoans === '1',
    eligible: query.eligible === '1',
    minActiveLoans: query.minActiveLoans,
    maxActiveLoans: query.maxActiveLoans,
    dueFrom: query.dueFrom,
    dueTo: query.dueTo,
    minBalanceCents: query.minBalance === undefined ? undefined : Math.round(query.minBalance * 100),
    maxBalanceCents: query.maxBalance === undefined ? undefined : Math.round(query.maxBalance * 100),
    today,
    page: query.page,
    pageSize: query.pageSize,
    sort: query.sort,
    direction: query.direction,
  });

  const statsByClient = await getClientStatsBulk(db, orgId, items.map((row) => row.id), today);
  const enriched = items.map((row) => ({
    ...mapClient(row),
    stats: statsByClient.get(row.id) ?? {
      activeLoans: 0,
      totalLoans: 0,
      outstandingCents: 0,
      overdueCents: 0,
      totalPaidCents: 0,
      utilityCents: 0,
      lastPaymentAt: null,
    },
  }));

  return c.json(paginated(enriched, query.page, query.pageSize, total));
});

clientRoutes.post('/', requirePermission(PERMISSIONS.clientsWrite), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const input = await parseBody(c, clientInputSchema);
  const now = Date.now();

  const subscription = await getSubscription(db, orgId);
  assertSubscriptionWritable(subscription?.status ?? 'expired');
  await assertCanAdd(db, orgId, 'clients');

  const existing = input.identification
    ? await db.first<{ id: string }>(`SELECT id FROM clients WHERE org_id = ? AND identification = ? AND deleted_at IS NULL`, [
        orgId,
        input.identification,
      ])
    : null;
  if (existing) throw AppError.conflict('Ya existe un cliente con esa identificación');

  const clientId = await createClient(db, orgId, input, c.get('userId') as string, now);

  await writeAudit(
    db,
    {
      orgId,
      actorUserId: c.get('userId'),
      action: 'client.created',
      entityType: 'client',
      entityId: clientId,
      after: { fullName: input.fullName, identification: input.identification },
      ip: c.get('clientIp'),
      userAgent: c.req.header('user-agent') ?? null,
    },
    now,
  );

  return c.json({ ok: true, clientId }, 201);
});

clientRoutes.get('/export.xlsx', requirePermission(PERMISSIONS.reportsExport), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const orgName = (c.get('orgName') as string | null) ?? 'Credibas';
  const currency: 'NIO' | 'USD' = c.get('orgCurrency') === 'USD' ? 'USD' : 'NIO';
  const today = todayInTimezone(c.get('orgTimezone'));
  const now = Date.now();

  await consumeExportQuota(db, orgId, c.get('orgTimezone'));

  const { items } = await listClients(db, orgId, {
    today,
    page: 1,
    pageSize: 5_000,
    direction: 'asc',
    sort: 'name',
  });

  const statsByClient = await getClientStatsBulk(db, orgId, items.map((row) => row.id), today);

  const moneyCell = (cents: number): XlsxCell => ({
    value: cents / 100,
    format: 'money',
    align: 'right',
    border: true,
  });
  const numberCell = (value: number): XlsxCell => ({
    value,
    format: 'integer',
    align: 'right',
    border: true,
  });
  const statusLabel = (status: string) =>
    status === 'active' ? 'Activo' : status === 'inactive' ? 'Inactivo' : status === 'blocked' ? 'Bloqueado' : status;

  const labels = ['Código', 'Nombre', 'Identificación', 'Teléfono', 'Correo', 'Estado', 'Préstamos activos', 'Saldo pendiente', 'Saldo vencido'];
  const rows: XlsxCell[][] = [
    [{ value: orgName, bold: true, size: 16, color: '17211F' }],
    [{ value: 'Listado de clientes', bold: true, size: 12, color: '4A5A55' }],
    [
      {
        value: `Al ${today.slice(8, 10)}/${today.slice(5, 7)}/${today.slice(0, 4)} · ${items.length} cliente(s) · ${currency === 'USD' ? 'Dólares' : 'Córdobas'}`,
        color: '6C7B76',
      },
    ],
    [],
    labels.map((label, index) => ({
      value: label,
      bold: true,
      color: '3B2E00',
      fill: 'F1E0A6',
      border: true,
      align: index >= 6 ? ('right' as const) : ('left' as const),
    })),
  ];

  let totalActiveLoans = 0;
  let totalOutstanding = 0;
  let totalOverdue = 0;

  for (const row of items) {
    const stats = statsByClient.get(row.id) ?? {
      activeLoans: 0,
      totalLoans: 0,
      outstandingCents: 0,
      overdueCents: 0,
      totalPaidCents: 0,
      utilityCents: 0,
      lastPaymentAt: null,
    };
    totalActiveLoans += stats.activeLoans;
    totalOutstanding += stats.outstandingCents;
    totalOverdue += stats.overdueCents;
    rows.push([
      { value: row.code, border: true },
      { value: row.full_name, border: true },
      { value: row.identification, border: true },
      { value: row.phone, border: true },
      { value: row.email, border: true },
      { value: statusLabel(row.status), border: true },
      numberCell(stats.activeLoans),
      moneyCell(stats.outstandingCents),
      { ...moneyCell(stats.overdueCents), color: stats.overdueCents > 0 ? 'B42318' : undefined },
    ]);
  }

  const totalRow = rows.length + 1;
  rows.push([
    { value: 'Total', bold: true, fill: 'F7F1DE', border: true },
    ...Array.from({ length: 5 }, () => ({ value: null, fill: 'F7F1DE', border: true }) as XlsxCell),
    { ...numberCell(totalActiveLoans), bold: true, fill: 'F7F1DE' },
    { ...moneyCell(totalOutstanding), bold: true, fill: 'F7F1DE' },
    { ...moneyCell(totalOverdue), bold: true, fill: 'F7F1DE' },
  ]);

  const workbook = buildXlsx(
    {
      name: 'Clientes',
      columns: [
        { width: 13 },
        { width: 32 },
        { width: 20 },
        { width: 16 },
        { width: 30 },
        { width: 12 },
        { width: 16 },
        { width: 18 },
        { width: 18 },
      ],
      rows,
      heights: [26, 18, 16, 6],
      merges: ['A1:I1', 'A2:I2', 'A3:I3', `A${totalRow}:F${totalRow}`],
      freezeRows: 5,
    },
    { currency, creator: orgName },
  );

  await writeAudit(
    db,
    { orgId, actorUserId: c.get('userId'), action: 'client.exported', entityType: 'client', entityId: null, after: { format: 'xlsx', count: items.length }, ip: c.get('clientIp') },
    now,
  );

  const fileName = `Clientes - ${safeFileName(orgName)} - ${today}.xlsx`;

  return new Response(workbook as unknown as BodyInit, {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      'content-length': String(workbook.byteLength),
    },
  });
});

clientRoutes.get('/:id', requirePermission(PERMISSIONS.clientsRead), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const today = todayInTimezone(c.get('orgTimezone'));

  const client = await getClient(db, orgId, c.req.param('id'));
  if (!client) throw AppError.notFound('Cliente no encontrado');

  const stats = await getClientStats(db, orgId, client.id, today);
  const loans = await listLoansByClient(db, orgId, client.id, today);

  return c.json({
    client: { ...mapClient(client), stats },
    loans: loans.map(mapLoan),
  });
});

clientRoutes.patch('/:id', requirePermission(PERMISSIONS.clientsWrite), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const clientId = c.req.param('id');
  const input = await parseBody(c, clientInputSchema.partial());
  const now = Date.now();

  const client = await getClient(db, orgId, clientId);
  if (!client) throw AppError.notFound('Cliente no encontrado');

  if (input.identification) {
    const duplicate = await db.first<{ id: string }>(
      `SELECT id FROM clients WHERE org_id = ? AND identification = ? AND id <> ? AND deleted_at IS NULL`,
      [orgId, input.identification, clientId],
    );
    if (duplicate) throw AppError.conflict('Ya existe otro cliente con esa identificación');
  }

  await updateClient(db, orgId, clientId, input, now);

  await writeAudit(
    db,
    {
      orgId,
      actorUserId: c.get('userId'),
      action: 'client.updated',
      entityType: 'client',
      entityId: clientId,
      before: { fullName: client.full_name, status: client.status },
      after: input,
      ip: c.get('clientIp'),
      userAgent: c.req.header('user-agent') ?? null,
    },
    now,
  );

  return c.json({ ok: true });
});

clientRoutes.delete('/:id', requirePermission(PERMISSIONS.clientsDelete), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const clientId = c.req.param('id');

  const client = await getClient(db, orgId, clientId);
  if (!client) throw AppError.notFound('Cliente no encontrado');

  const openLoans = await db.count(
    `SELECT COUNT(*) AS total FROM loans
      WHERE org_id = ? AND client_id = ? AND deleted_at IS NULL
        AND status NOT IN ('settled', 'cancelled')`,
    [orgId, clientId],
  );
  if (openLoans > 0) {
    throw AppError.conflict(
      'El cliente tiene préstamos sin liquidar. Liquídalos o cancélalos antes de eliminarlo.',
    );
  }

  await softDeleteClient(db, orgId, clientId, Date.now());
  await writeAudit(
    db,
    { orgId, actorUserId: c.get('userId'), action: 'client.deleted', entityType: 'client', entityId: clientId, ip: c.get('clientIp') },
    Date.now(),
  );

  return c.json({ ok: true });
});

clientRoutes.get('/:id/documents', requirePermission(PERMISSIONS.clientsRead), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const documents = await listClientDocuments(db, orgId, c.req.param('id'));

  return c.json({
    items: documents.map((doc) => ({
      id: doc.id,
      filename: doc.filename,
      contentType: doc.content_type,
      sizeBytes: doc.size_bytes,
      createdAt: new Date(doc.created_at).toISOString(),
      downloadUrl: `/api/clients/documents/${doc.id}`,
    })),
  });
});

clientRoutes.post('/:id/documents', requirePermission(PERMISSIONS.clientsDocuments), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const clientId = c.req.param('id');

  const client = await getClient(db, orgId, clientId);
  if (!client) throw AppError.notFound('Cliente no encontrado');

  const form = await c.req.formData();
  const file = form.get('file');
  if (!(file instanceof File)) throw AppError.badRequest('Adjunta un archivo válido');
  if (file.size === 0) throw AppError.badRequest('El archivo está vacío');
  if (file.size > MAX_FILE_BYTES) throw AppError.badRequest('El archivo supera el máximo de 10 MB');
  if (!ALLOWED_CONTENT_TYPES.has(file.type)) {
    throw AppError.badRequest('Formato no permitido. Usa PDF, JPG, PNG, WEBP o DOCX.');
  }

  const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (sniffFileType(header) !== file.type) {
    throw AppError.badRequest('El contenido del archivo no corresponde al formato declarado');
  }

  const limits = await getLimitState(db, orgId);
  const storageLimit = limits.limits.storage_mb;
  if (storageLimit !== undefined && storageLimit >= 0) {
    const usedMb = limits.usage.storage_mb ?? 0;
    const incomingMb = Math.ceil(file.size / (1024 * 1024));
    if (usedMb + incomingMb > storageLimit) {
      throw AppError.limitExceeded(`Tu plan permite ${storageLimit} MB de almacenamiento.`, { metric: 'storage_mb', limit: storageLimit });
    }
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const key = `org/${orgId}/clients/${clientId}/${newId('file')}-${safeName}`;
  await c.env.FILES.put(key, await file.arrayBuffer(), {
    httpMetadata: { contentType: file.type },
    customMetadata: { orgId, clientId, originalName: safeName },
  });

  const documentId = await createClientDocument(
    db,
    {
      orgId,
      clientId,
      r2Key: key,
      filename: safeName,
      contentType: file.type,
      sizeBytes: file.size,
      uploadedBy: c.get('userId') as string,
    },
    Date.now(),
  );

  await writeAudit(
    db,
    { orgId, actorUserId: c.get('userId'), action: 'client.document_uploaded', entityType: 'client_document', entityId: documentId, after: { clientId, filename: safeName } },
    Date.now(),
  );

  return c.json({ ok: true, documentId }, 201);
});

clientRoutes.get('/documents/:documentId', requirePermission(PERMISSIONS.clientsRead), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;

  const document = await getClientDocument(db, orgId, c.req.param('documentId'));
  if (!document) throw AppError.notFound('Documento no encontrado');

  const object = await c.env.FILES.get(document.r2_key);
  if (!object) throw AppError.notFound('El archivo ya no está disponible');

  const inline = c.req.query('inline') === '1';

  return new Response(object.body, {
    headers: {
      'content-type': document.content_type,
      'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${document.filename}"`,
      'cache-control': 'private, max-age=0, must-revalidate',
    },
  });
});

clientRoutes.patch('/documents/:documentId', requirePermission(PERMISSIONS.clientsDocuments), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;

  const document = await getClientDocument(db, orgId, c.req.param('documentId'));
  if (!document) throw AppError.notFound('Documento no encontrado');

  const input = await parseBody(c, clientDocumentRenameSchema);
  const filename = input.filename.replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_').slice(0, 160);

  await renameClientDocument(db, orgId, document.id, filename);

  await writeAudit(
    db,
    {
      orgId,
      actorUserId: c.get('userId'),
      action: 'client.document_renamed',
      entityType: 'client_document',
      entityId: document.id,
      before: { filename: document.filename },
      after: { filename },
    },
    Date.now(),
  );

  return c.json({ ok: true, filename });
});

clientRoutes.delete('/documents/:documentId', requirePermission(PERMISSIONS.clientsDocuments), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;

  const document = await getClientDocument(db, orgId, c.req.param('documentId'));
  if (!document) throw AppError.notFound('Documento no encontrado');

  await c.env.FILES.delete(document.r2_key);
  await deleteClientDocument(db, orgId, document.id);

  await writeAudit(
    db,
    { orgId, actorUserId: c.get('userId'), action: 'client.document_deleted', entityType: 'client_document', entityId: document.id },
    Date.now(),
  );

  return c.json({ ok: true });
});

clientRoutes.get('/meta/limits', requirePermission(PERMISSIONS.clientsRead), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const total = await countClients(db, orgId);
  const limits = await getLimitState(db, orgId);
  return c.json({ clients: total, limits });
});

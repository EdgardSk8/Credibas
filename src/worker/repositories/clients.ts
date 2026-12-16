import type { Db } from '../db';
import { placeholders } from '../db';
import { newId } from '../lib/crypto';
import { nextSequence } from './sequences';
import type { ClientReference } from '../../shared/types';

export interface ClientRow {
  id: string;
  org_id: string;
  code: string;
  full_name: string;
  identification: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  references_json: string;
  notes: string | null;
  status: 'active' | 'inactive' | 'blocked';
  created_by: string | null;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

export interface ClientListFilters {
  search?: string;
  status?: string;
  /** Solo clientes con cuotas vencidas a la fecha de hoy. */
  overdue?: boolean;
  /** `true` = con préstamos activos, `false` = sin préstamos activos. */
  activeLoans?: boolean;
  /** `true` = clientes que pueden recibir un préstamo nuevo. */
  eligible?: boolean;
  minActiveLoans?: number;
  maxActiveLoans?: number;
  dueFrom?: string;
  dueTo?: string;
  minBalanceCents?: number;
  maxBalanceCents?: number;
  today: string;
  page: number;
  pageSize: number;
  sort?: string;
  direction: 'asc' | 'desc';
}

const SORTABLE: Record<string, string> = {
  name: 'c.full_name',
  code: 'c.code',
  createdAt: 'c.created_at',
  status: 'c.status',
};

export async function listClients(
  db: Db,
  orgId: string,
  filters: ClientListFilters,
): Promise<{ items: ClientRow[]; total: number }> {
  const where: string[] = ['c.org_id = ?', 'c.deleted_at IS NULL'];
  const params: Array<string | number> = [orgId];

  const withActiveLoans = `EXISTS (
      SELECT 1 FROM loans l
       WHERE l.org_id = c.org_id AND l.client_id = c.id AND l.deleted_at IS NULL AND l.status = 'active')`;

  /**
   * El estado se deduce de los préstamos: Activo = tiene préstamos activos,
   * Inactivo = no tiene préstamos activos y Bloqueado = bloqueo manual (manda
   * sobre los préstamos).
   */
  if (filters.status && ['active', 'inactive', 'blocked'].includes(filters.status)) {
    if (filters.status === 'blocked') {
      where.push(`c.status = 'blocked'`);
    } else if (filters.status === 'active') {
      where.push(`c.status <> 'blocked' AND ${withActiveLoans}`);
    } else {
      where.push(`c.status <> 'blocked' AND NOT ${withActiveLoans}`);
    }
  }
  if (filters.search) {
    where.push(`(c.full_name LIKE ? OR c.code LIKE ? OR c.identification LIKE ? OR c.phone LIKE ?)`);
    const term = `%${filters.search}%`;
    params.push(term, term, term, term);
  }

  if (filters.overdue) {
    where.push(`EXISTS (
      SELECT 1 FROM loans l
        JOIN installments i ON i.loan_id = l.id AND i.version = l.schedule_version
       WHERE l.org_id = c.org_id AND l.client_id = c.id AND l.deleted_at IS NULL AND l.status = 'active'
         AND i.status IN ('pending', 'partial', 'overdue') AND i.due_date < ?)`);
    params.push(filters.today);
  }

  if (filters.activeLoans !== undefined) {
    where.push(filters.activeLoans ? withActiveLoans : `NOT ${withActiveLoans}`);
  }

  if (filters.eligible) {
    const openBalance = `(SELECT COALESCE(SUM(i.principal_cents + i.interest_cents + i.fee_cents + i.late_fee_accrued_cents
        - i.paid_principal_cents - i.paid_interest_cents - i.paid_fee_cents - i.paid_late_fee_cents), 0)
       FROM loans l
       JOIN installments i ON i.loan_id = l.id AND i.version = l.schedule_version
      WHERE l.org_id = c.org_id AND l.client_id = c.id AND l.deleted_at IS NULL
        AND l.status NOT IN ('settled', 'cancelled', 'draft'))`;
    where.push(`c.status <> 'blocked' AND (${withActiveLoans} OR ${openBalance} <= 0)`);
  }

  if (filters.minActiveLoans !== undefined || filters.maxActiveLoans !== undefined) {
    const activeLoanCount = `(SELECT COUNT(*) FROM loans l
       WHERE l.org_id = c.org_id AND l.client_id = c.id AND l.deleted_at IS NULL AND l.status = 'active')`;
    if (filters.minActiveLoans !== undefined) {
      where.push(`${activeLoanCount} >= ?`);
      params.push(filters.minActiveLoans);
    }
    if (filters.maxActiveLoans !== undefined) {
      where.push(`${activeLoanCount} <= ?`);
      params.push(filters.maxActiveLoans);
    }
  }

  if (filters.dueFrom || filters.dueTo) {
    const conditions = [
      `l.org_id = c.org_id AND l.client_id = c.id AND l.deleted_at IS NULL AND l.status = 'active'`,
      `i.status IN ('pending', 'partial', 'overdue')`,
    ];
    if (filters.dueFrom) {
      conditions.push('i.due_date >= ?');
      params.push(filters.dueFrom);
    }
    if (filters.dueTo) {
      conditions.push('i.due_date <= ?');
      params.push(filters.dueTo);
    }
    where.push(`EXISTS (
      SELECT 1 FROM loans l
        JOIN installments i ON i.loan_id = l.id AND i.version = l.schedule_version
       WHERE ${conditions.join(' AND ')})`);
  }

  if (filters.minBalanceCents !== undefined || filters.maxBalanceCents !== undefined) {
    const balanceSql = `(SELECT COALESCE(SUM(i.principal_cents + i.interest_cents + i.fee_cents + i.late_fee_accrued_cents
        - i.paid_principal_cents - i.paid_interest_cents - i.paid_fee_cents - i.paid_late_fee_cents), 0)
       FROM loans l
       JOIN installments i ON i.loan_id = l.id AND i.version = l.schedule_version
      WHERE l.org_id = c.org_id AND l.client_id = c.id AND l.deleted_at IS NULL AND l.status = 'active')`;
    if (filters.minBalanceCents !== undefined) {
      where.push(`${balanceSql} >= ?`);
      params.push(filters.minBalanceCents);
    }
    if (filters.maxBalanceCents !== undefined) {
      where.push(`${balanceSql} <= ?`);
      params.push(filters.maxBalanceCents);
    }
  }

  const orderColumn = SORTABLE[filters.sort ?? ''] ?? 'c.created_at';
  const direction = filters.direction === 'asc' ? 'ASC' : 'DESC';
  const whereSql = where.join(' AND ');

  const total = await db.count(`SELECT COUNT(*) AS total FROM clients c WHERE ${whereSql}`, params);
  const items = await db.all<ClientRow>(
    `SELECT c.id, c.org_id, c.code, c.full_name, c.identification, c.phone, c.email, c.address,
            c.references_json, c.notes, c.status, c.created_by, c.created_at, c.updated_at, c.deleted_at
       FROM clients c
      WHERE ${whereSql}
      ORDER BY ${orderColumn} ${direction}
      LIMIT ? OFFSET ?`,
    [...params, filters.pageSize, (filters.page - 1) * filters.pageSize],
  );

  return { items, total };
}

export async function getClient(db: Db, orgId: string, clientId: string): Promise<ClientRow | null> {
  return db.first<ClientRow>(
    `SELECT id, org_id, code, full_name, identification, phone, email, address, references_json, notes,
            status, created_by, created_at, updated_at, deleted_at
       FROM clients WHERE org_id = ? AND id = ? AND deleted_at IS NULL`,
    [orgId, clientId],
  );
}

export interface CreateClientInput {
  fullName: string;
  identification: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  references: ClientReference[];
  notes: string | null;
  status: 'active' | 'inactive' | 'blocked';
}

export async function createClient(db: Db, orgId: string, input: CreateClientInput, userId: string, now: number): Promise<string> {
  const id = newId('cli');
  const code = await nextSequence(db, orgId, 'client', 'CLI');
  await db.run(
    `INSERT INTO clients (id, org_id, code, full_name, identification, phone, email, address, references_json,
                          notes, status, created_by, created_at, updated_at, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    [
      id,
      orgId,
      code,
      input.fullName,
      input.identification,
      input.phone,
      input.email,
      input.address,
      JSON.stringify(input.references ?? []),
      input.notes,
      input.status,
      userId,
      now,
      now,
    ],
  );
  return id;
}

export async function updateClient(
  db: Db,
  orgId: string,
  clientId: string,
  input: Partial<CreateClientInput>,
  now: number,
): Promise<void> {
  const fields: string[] = [];
  const params: Array<string | number | null> = [];

  const map: Array<[keyof CreateClientInput, string]> = [
    ['fullName', 'full_name'],
    ['identification', 'identification'],
    ['phone', 'phone'],
    ['email', 'email'],
    ['address', 'address'],
    ['notes', 'notes'],
    ['status', 'status'],
  ];

  for (const [key, column] of map) {
    const value = input[key];
    if (value !== undefined) {
      fields.push(`${column} = ?`);
      params.push(value as string | null);
    }
  }
  if (input.references !== undefined) {
    fields.push('references_json = ?');
    params.push(JSON.stringify(input.references));
  }
  if (fields.length === 0) return;

  fields.push('updated_at = ?');
  params.push(now, orgId, clientId);
  await db.run(`UPDATE clients SET ${fields.join(', ')} WHERE org_id = ? AND id = ? AND deleted_at IS NULL`, params);
}

export async function softDeleteClient(db: Db, orgId: string, clientId: string, now: number): Promise<void> {
  await db.run(`UPDATE clients SET deleted_at = ?, updated_at = ? WHERE org_id = ? AND id = ?`, [now, now, orgId, clientId]);
}

export interface ClientStatsRow {
  activeLoans: number;
  totalLoans: number;
  outstandingCents: number;
  overdueCents: number;
  totalPaidCents: number;
  utilityCents: number;
  lastPaymentAt: string | null;
}

export async function getClientOpenBalanceCents(db: Db, orgId: string, clientId: string): Promise<number> {
  const row = await db.first<{ total: number }>(
    `SELECT COALESCE(SUM(i.principal_cents + i.interest_cents + i.fee_cents + i.late_fee_accrued_cents
        - i.paid_principal_cents - i.paid_interest_cents - i.paid_fee_cents - i.paid_late_fee_cents), 0) AS total
       FROM loans l
       JOIN installments i ON i.loan_id = l.id AND i.version = l.schedule_version
      WHERE l.org_id = ? AND l.client_id = ? AND l.deleted_at IS NULL
        AND l.status NOT IN ('settled', 'cancelled', 'draft')`,
    [orgId, clientId],
  );
  return Number(row?.total ?? 0);
}

export async function getClientStats(db: Db, orgId: string, clientId: string, today: string): Promise<ClientStatsRow> {
  const stats = await getClientStatsBulk(db, orgId, [clientId], today);
  return stats.get(clientId) ?? emptyClientStats();
}

function emptyClientStats(): ClientStatsRow {
  return {
    activeLoans: 0,
    totalLoans: 0,
    outstandingCents: 0,
    overdueCents: 0,
    totalPaidCents: 0,
    utilityCents: 0,
    lastPaymentAt: null,
  };
}

/**
 * Estadísticas de varios clientes en dos consultas agregadas (evita N+1 en
 * listados y exportaciones). D1 admite como máximo 100 parámetros por consulta.
 */
export async function getClientStatsBulk(
  db: Db,
  orgId: string,
  clientIds: string[],
  today: string,
): Promise<Map<string, ClientStatsRow>> {
  const result = new Map<string, ClientStatsRow>();
  if (clientIds.length === 0) return result;

  for (const id of clientIds) result.set(id, emptyClientStats());

  for (let index = 0; index < clientIds.length; index += 90) {
    const chunk = clientIds.slice(index, index + 90);

    const loanRows = await db.all<{
      client_id: string;
      activeLoans: number;
      totalLoans: number;
      outstandingCents: number;
      overdueCents: number;
      utilityCents: number;
    }>(
      `SELECT l.client_id,
         COUNT(DISTINCT CASE WHEN l.status = 'active' THEN l.id END) AS activeLoans,
         COUNT(DISTINCT l.id) AS totalLoans,
         COALESCE(SUM(CASE WHEN l.status = 'active' THEN
           i.principal_cents + i.interest_cents + i.fee_cents + i.late_fee_accrued_cents
             - i.paid_principal_cents - i.paid_interest_cents - i.paid_fee_cents - i.paid_late_fee_cents
         ELSE 0 END), 0) AS outstandingCents,
         COALESCE(SUM(CASE WHEN l.status = 'active' AND i.due_date < ? AND i.status IN ('pending', 'partial', 'overdue') THEN
           i.principal_cents + i.interest_cents + i.fee_cents + i.late_fee_accrued_cents
             - i.paid_principal_cents - i.paid_interest_cents - i.paid_fee_cents - i.paid_late_fee_cents
         ELSE 0 END), 0) AS overdueCents,
         COALESCE(SUM(i.paid_interest_cents + i.paid_late_fee_cents), 0) AS utilityCents
       FROM loans l
       LEFT JOIN installments i ON i.loan_id = l.id AND i.version = l.schedule_version
       WHERE l.org_id = ? AND l.client_id IN (${placeholders(chunk.length)})
         AND l.deleted_at IS NULL AND l.status <> 'cancelled'
       GROUP BY l.client_id`,
      [today, orgId, ...chunk],
    );

    for (const row of loanRows) {
      const stats = result.get(row.client_id);
      if (!stats) continue;
      stats.activeLoans = Number(row.activeLoans);
      stats.totalLoans = Number(row.totalLoans);
      stats.outstandingCents = Number(row.outstandingCents);
      stats.overdueCents = Number(row.overdueCents);
      stats.utilityCents = Number(row.utilityCents);
    }

    const paymentRows = await db.all<{ client_id: string; totalPaidCents: number; lastPaymentAt: string | null }>(
      `SELECT client_id, COALESCE(SUM(amount_cents), 0) AS totalPaidCents, MAX(paid_at) AS lastPaymentAt
         FROM payments
        WHERE org_id = ? AND client_id IN (${placeholders(chunk.length)}) AND status = 'confirmed'
        GROUP BY client_id`,
      [orgId, ...chunk],
    );

    for (const row of paymentRows) {
      const stats = result.get(row.client_id);
      if (!stats) continue;
      stats.totalPaidCents = Number(row.totalPaidCents);
      stats.lastPaymentAt = row.lastPaymentAt ?? null;
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// Documentos
// ---------------------------------------------------------------------------
export interface ClientDocumentRow {
  id: string;
  org_id: string;
  client_id: string;
  r2_key: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  uploaded_by: string | null;
  created_at: number;
}

export async function createClientDocument(
  db: Db,
  input: { orgId: string; clientId: string; r2Key: string; filename: string; contentType: string; sizeBytes: number; uploadedBy: string },
  now: number,
): Promise<string> {
  const id = newId('doc');
  await db.run(
    `INSERT INTO client_documents (id, org_id, client_id, r2_key, filename, content_type, size_bytes, uploaded_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, input.orgId, input.clientId, input.r2Key, input.filename, input.contentType, input.sizeBytes, input.uploadedBy, now],
  );
  return id;
}

export async function listClientDocuments(db: Db, orgId: string, clientId: string): Promise<ClientDocumentRow[]> {
  return db.all<ClientDocumentRow>(
    `SELECT id, org_id, client_id, r2_key, filename, content_type, size_bytes, uploaded_by, created_at
       FROM client_documents WHERE org_id = ? AND client_id = ? ORDER BY created_at DESC`,
    [orgId, clientId],
  );
}

export async function getClientDocument(db: Db, orgId: string, documentId: string): Promise<ClientDocumentRow | null> {
  return db.first<ClientDocumentRow>(
    `SELECT id, org_id, client_id, r2_key, filename, content_type, size_bytes, uploaded_by, created_at
       FROM client_documents WHERE org_id = ? AND id = ?`,
    [orgId, documentId],
  );
}

export async function deleteClientDocument(db: Db, orgId: string, documentId: string): Promise<void> {
  await db.run(`DELETE FROM client_documents WHERE org_id = ? AND id = ?`, [orgId, documentId]);
}

export async function renameClientDocument(db: Db, orgId: string, documentId: string, filename: string): Promise<void> {
  await db.run(`UPDATE client_documents SET filename = ? WHERE org_id = ? AND id = ?`, [filename, orgId, documentId]);
}

export async function countClients(db: Db, orgId: string): Promise<number> {
  return db.count(`SELECT COUNT(*) AS total FROM clients WHERE org_id = ? AND deleted_at IS NULL`, [orgId]);
}

export async function sumClientStorageBytes(db: Db, orgId: string): Promise<number> {
  return db.sum(`SELECT COALESCE(SUM(size_bytes), 0) AS total FROM client_documents WHERE org_id = ?`, [orgId]);
}

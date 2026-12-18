import type { Db } from '../db';
import { newId } from '../lib/crypto';

export interface CashRegisterRow {
  id: string;
  org_id: string;
  opened_by: string;
  opened_at: number;
  closed_by: string | null;
  closed_at: number | null;
  arqued_by: string | null;
  arqued_at: number | null;
  opening_balance_cents: number;
  expected_balance_cents: number | null;
  counted_balance_cents: number | null;
  difference_cents: number | null;
  status: 'open' | 'closed';
  notes: string | null;
}

export interface CashMovementRow {
  id: string;
  org_id: string;
  register_id: string;
  direction: 'in' | 'out';
  category: string;
  amount_cents: number;
  currency: 'NIO' | 'USD';
  source_type: string;
  source_id: string | null;
  description: string | null;
  created_by: string | null;
  created_at: number;
}

export async function getOpenRegister(db: Db, orgId: string, userId?: string): Promise<CashRegisterRow | null> {
  const params: (string | number | null)[] = [orgId];
  let userFilter = '';
  if (userId) {
    userFilter = ' AND opened_by = ?';
    params.push(userId);
  }
  return db.first<CashRegisterRow>(
    `SELECT id, org_id, opened_by, opened_at, closed_by, closed_at, arqued_by, arqued_at, opening_balance_cents,
            expected_balance_cents, counted_balance_cents, difference_cents, status, notes
       FROM cash_registers WHERE org_id = ? AND status = 'open'${userFilter} ORDER BY opened_at DESC LIMIT 1`,
    params,
  );
}

export async function openRegister(
  db: Db,
  input: { orgId: string; userId: string; openingBalanceCents: number; notes: string | null },
  now: number,
): Promise<string> {
  const id = newId('csh');
  await db.run(
    `INSERT INTO cash_registers (id, org_id, opened_by, opened_at, closed_by, closed_at, opening_balance_cents,
       expected_balance_cents, counted_balance_cents, difference_cents, status, notes)
     VALUES (?, ?, ?, ?, NULL, NULL, ?, NULL, NULL, NULL, 'open', ?)`,
    [id, input.orgId, input.userId, now, input.openingBalanceCents, input.notes],
  );
  return id;
}

export async function computeRegisterBalance(db: Db, orgId: string, registerId: string): Promise<number> {
  const row = await db.first<{ balance: number }>(
    `SELECT r.opening_balance_cents
       + COALESCE(SUM(CASE WHEN m.direction = 'in' THEN m.amount_cents ELSE -m.amount_cents END), 0) AS balance
       FROM cash_registers r
       LEFT JOIN cash_movements m ON m.register_id = r.id AND m.org_id = r.org_id
      WHERE r.org_id = ? AND r.id = ?
      GROUP BY r.id`,
    [orgId, registerId],
  );
  return Number(row?.balance ?? 0);
}

export async function closeRegister(
  db: Db,
  input: { orgId: string; registerId: string; userId: string; notes: string | null },
  now: number,
): Promise<{ expectedBalanceCents: number } | null> {
  const balanceSql = `(SELECT r.opening_balance_cents
      + COALESCE(SUM(CASE WHEN m.direction = 'in' THEN m.amount_cents ELSE -m.amount_cents END), 0)
      FROM cash_registers r
      LEFT JOIN cash_movements m ON m.register_id = r.id AND m.org_id = r.org_id
     WHERE r.org_id = ? AND r.id = ?
     GROUP BY r.id)`;

  const row = await db.first<{ expected_balance_cents: number }>(
    `UPDATE cash_registers
        SET status = 'closed', closed_by = ?, closed_at = ?, expected_balance_cents = ${balanceSql},
            notes = COALESCE(?, notes)
      WHERE org_id = ? AND id = ? AND status = 'open'
      RETURNING expected_balance_cents`,
    [
      input.userId,
      now,
      input.orgId,
      input.registerId,
      input.notes,
      input.orgId,
      input.registerId,
    ],
  );

  if (!row) return null;
  return { expectedBalanceCents: Number(row.expected_balance_cents) };
}

/**
 * Arqueo: confirma el efectivo contado de una caja ya cerrada. Solo se puede
 * arquear una vez y únicamente si la caja está cerrada.
 */
export async function arquearRegister(
  db: Db,
  input: {
    orgId: string;
    registerId: string;
    userId: string;
    expectedBalanceCents: number;
    countedBalanceCents: number;
    notes: string | null;
  },
  now: number,
): Promise<{ expectedBalanceCents: number; differenceCents: number } | null> {
  const row = await db.first<{ expected_balance_cents: number; difference_cents: number }>(
    `UPDATE cash_registers
        SET counted_balance_cents = ?,
            expected_balance_cents = ?,
            difference_cents = ? - ?,
            arqued_by = ?,
            arqued_at = ?,
            notes = COALESCE(?, notes)
      WHERE org_id = ? AND id = ? AND status = 'closed' AND arqued_at IS NULL
      RETURNING expected_balance_cents, difference_cents`,
    [
      input.countedBalanceCents,
      input.expectedBalanceCents,
      input.countedBalanceCents,
      input.expectedBalanceCents,
      input.userId,
      now,
      input.notes,
      input.orgId,
      input.registerId,
    ],
  );

  if (!row) return null;
  return {
    expectedBalanceCents: Number(row.expected_balance_cents),
    differenceCents: Number(row.difference_cents),
  };
}

export async function revertArqueo(
  db: Db,
  input: { orgId: string; registerId: string },
): Promise<boolean> {
  const result = await db.run(
    `UPDATE cash_registers
        SET arqued_by = NULL,
            arqued_at = NULL,
            counted_balance_cents = NULL,
            difference_cents = NULL
      WHERE org_id = ? AND id = ? AND status = 'closed' AND arqued_at IS NOT NULL`,
    [input.orgId, input.registerId],
  );
  return Number((result.meta as { changes?: number } | undefined)?.changes ?? 0) > 0;
}

export async function addMovement(
  db: Db,
  input: {
    orgId: string;
    registerId: string;
    direction: 'in' | 'out';
    category: string;
    amountCents: number;
    currency: 'NIO' | 'USD';
    sourceType: 'payment' | 'loan_disbursement' | 'manual' | 'adjustment' | 'expense';
    sourceId: string | null;
    description: string | null;
    userId: string;
  },
  now: number,
): Promise<string | null> {
  const id = newId('mov');
  const result = await db.run(
    `INSERT INTO cash_movements (id, org_id, register_id, direction, category, amount_cents, currency, source_type,
       source_id, description, created_by, created_at)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE EXISTS (
        SELECT 1 FROM cash_registers
         WHERE id = ? AND org_id = ? AND status = 'open'
      )`,
    [
      id,
      input.orgId,
      input.registerId,
      input.direction,
      input.category,
      input.amountCents,
      input.currency,
      input.sourceType,
      input.sourceId,
      input.description,
      input.userId,
      now,
      input.registerId,
      input.orgId,
    ],
  );
  return (result.meta.changes ?? 0) > 0 ? id : null;
}

export interface RegisterSummaryRow extends CashRegisterRow {
  opened_by_name: string;
  closed_by_name: string | null;
  arqued_by_name: string | null;
  income_cents: number;
  expense_cents: number;
  balance_cents: number;
}

export async function listRegisters(db: Db, orgId: string, limit = 20, userId?: string): Promise<RegisterSummaryRow[]> {
  const params: (string | number | null)[] = [orgId];
  let userFilter = '';
  if (userId) {
    userFilter = ' AND r.opened_by = ?';
    params.push(userId);
  }
  params.push(limit);
  return db.all<RegisterSummaryRow>(
    `SELECT r.id, r.org_id, r.opened_by, r.opened_at, r.closed_by, r.closed_at, r.arqued_by, r.arqued_at,
            r.opening_balance_cents, r.expected_balance_cents, r.counted_balance_cents, r.difference_cents,
            r.status, r.notes,
            uo.full_name AS opened_by_name, uc.full_name AS closed_by_name, ua.full_name AS arqued_by_name,
            COALESCE(SUM(CASE WHEN m.direction = 'in' THEN m.amount_cents ELSE 0 END), 0) AS income_cents,
            COALESCE(SUM(CASE WHEN m.direction = 'out' THEN m.amount_cents ELSE 0 END), 0) AS expense_cents,
            r.opening_balance_cents
              + COALESCE(SUM(CASE WHEN m.direction = 'in' THEN m.amount_cents ELSE -m.amount_cents END), 0) AS balance_cents
       FROM cash_registers r
       JOIN users uo ON uo.id = r.opened_by
       LEFT JOIN users uc ON uc.id = r.closed_by
       LEFT JOIN users ua ON ua.id = r.arqued_by
       LEFT JOIN cash_movements m ON m.register_id = r.id
      WHERE r.org_id = ?${userFilter}
      GROUP BY r.id
      ORDER BY r.opened_at DESC
      LIMIT ?`,
    params,
  );
}

/** Cajas activas (abiertas o cerradas pendientes de arqueo) visibles para el usuario. */
export async function listActiveRegisters(db: Db, orgId: string, userId?: string): Promise<RegisterSummaryRow[]> {
  const params: (string | number | null)[] = [orgId];
  let userFilter = '';
  if (userId) {
    userFilter = ' AND r.opened_by = ?';
    params.push(userId);
  }
  return db.all<RegisterSummaryRow>(
    `SELECT r.id, r.org_id, r.opened_by, r.opened_at, r.closed_by, r.closed_at, r.arqued_by, r.arqued_at,
            r.opening_balance_cents, r.expected_balance_cents, r.counted_balance_cents, r.difference_cents,
            r.status, r.notes,
            uo.full_name AS opened_by_name, uc.full_name AS closed_by_name, ua.full_name AS arqued_by_name,
            COALESCE(SUM(CASE WHEN m.direction = 'in' THEN m.amount_cents ELSE 0 END), 0) AS income_cents,
            COALESCE(SUM(CASE WHEN m.direction = 'out' THEN m.amount_cents ELSE 0 END), 0) AS expense_cents,
            r.opening_balance_cents
              + COALESCE(SUM(CASE WHEN m.direction = 'in' THEN m.amount_cents ELSE -m.amount_cents END), 0) AS balance_cents
       FROM cash_registers r
       JOIN users uo ON uo.id = r.opened_by
       LEFT JOIN users uc ON uc.id = r.closed_by
       LEFT JOIN users ua ON ua.id = r.arqued_by
       LEFT JOIN cash_movements m ON m.register_id = r.id
      WHERE r.org_id = ?
        AND (r.status = 'open' OR (r.status = 'closed' AND r.arqued_at IS NULL))${userFilter}
      GROUP BY r.id
      ORDER BY CASE WHEN r.status = 'open' THEN 0 ELSE 1 END, r.opened_at ASC`,
    params,
  );
}

/** Caja que recibió un movimiento originado por una operación (p. ej. un pago). */
export async function findRegisterIdBySource(
  db: Db,
  orgId: string,
  sourceType: string,
  sourceId: string,
): Promise<string | null> {
  const row = await db.first<{ register_id: string }>(
    `SELECT register_id FROM cash_movements
      WHERE org_id = ? AND source_type = ? AND source_id = ?
      ORDER BY created_at DESC LIMIT 1`,
    [orgId, sourceType, sourceId],
  );
  return row?.register_id ?? null;
}

export interface CashMovementDetailRow extends CashMovementRow {
  created_by_name: string | null;
  client_name: string | null;
  loan_code: string | null;
  payment_method: string | null;
  payment_reference: string | null;
}

export async function listMovements(
  db: Db,
  orgId: string,
  registerId: string,
  limit = 200,
): Promise<CashMovementDetailRow[]> {
  return db.all<CashMovementDetailRow>(
    `SELECT m.id, m.org_id, m.register_id, m.direction, m.category, m.amount_cents, m.currency, m.source_type,
            m.source_id, m.description, m.created_by, m.created_at, u.full_name AS created_by_name,
            COALESCE(pc.full_name, lc.full_name) AS client_name,
            COALESCE(pl.code, ll.code) AS loan_code,
            p.method AS payment_method,
            p.reference AS payment_reference
       FROM cash_movements m
       LEFT JOIN users u ON u.id = m.created_by
       LEFT JOIN payments p ON p.id = m.source_id AND m.source_type = 'payment' AND p.org_id = m.org_id
       LEFT JOIN clients pc ON pc.id = p.client_id
       LEFT JOIN loans pl ON pl.id = p.loan_id
       LEFT JOIN loans ll ON ll.id = m.source_id AND m.source_type = 'loan_disbursement' AND ll.org_id = m.org_id
       LEFT JOIN clients lc ON lc.id = ll.client_id
      WHERE m.org_id = ? AND m.register_id = ?
      ORDER BY m.created_at DESC
      LIMIT ?`,
    [orgId, registerId, limit],
  );
}

export async function getRegister(db: Db, orgId: string, registerId: string): Promise<CashRegisterRow | null> {
  return db.first<CashRegisterRow>(
    `SELECT id, org_id, opened_by, opened_at, closed_by, closed_at, arqued_by, arqued_at, opening_balance_cents,
            expected_balance_cents, counted_balance_cents, difference_cents, status, notes
       FROM cash_registers WHERE org_id = ? AND id = ?`,
    [orgId, registerId],
  );
}

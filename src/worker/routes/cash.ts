import { Hono } from 'hono';
import { dbFrom } from '../db';
import { AppError } from '../lib/errors';
import { parseBody } from '../middleware/core';
import { requireAuth, requireModule, requireOrg, requirePermission } from '../middleware/guards';
import { PERMISSIONS } from '../../shared/rbac';
import {
  arqueoCashRegisterSchema,
  cashMovementSchema,
  closeCashRegisterSchema,
  openCashRegisterSchema,
} from '../../shared/validation';
import {
  arquearRegister,
  addMovement,
  closeRegister,
  computeRegisterBalance,
  getOpenRegister,
  getRegister,
  listActiveRegisters,
  listMovements,
  listRegisters,
  openRegister,
  revertArqueo,
} from '../repositories/cash';
import { assertSubscriptionWritable } from '../services/limits';
import { getSubscription } from '../repositories/subscriptions';
import { writeAudit } from '../repositories/audit';
import { mapMovement, mapRegister } from './mappers';
import type { AppEnv } from '../types';

export const cashRoutes = new Hono<AppEnv>();

cashRoutes.use('*', requireAuth, requireOrg, requireModule('cash'));

cashRoutes.get('/registers', requirePermission(PERMISSIONS.cashRead), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const userId = c.get('userId') as string;
  // El cobrador solo ve su propio historial de cajas; los mandos ven todas.
  const requested = Number(c.req.query('limit') ?? 50);
  const limit = Number.isFinite(requested) ? Math.min(Math.max(Math.floor(requested), 1), 200) : 50;
  const registers =
    c.get('roleKey') === 'collector'
      ? await listRegisters(db, orgId, limit, userId)
      : await listRegisters(db, orgId, limit);
  return c.json({ items: registers.map(mapRegister) });
});

cashRoutes.get('/registers/current', requirePermission(PERMISSIONS.cashRead), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const userId = c.get('userId') as string;
  const isCollector = c.get('roleKey') === 'collector';

  const own = await getOpenRegister(db, orgId, userId);
  const activeRegisters = await listActiveRegisters(db, orgId, isCollector ? userId : undefined);
  const ownSummary = own ? activeRegisters.find((item) => item.id === own.id) ?? null : null;

  return c.json({
    register: ownSummary ? mapRegister(ownSummary) : null,
    activeRegisters: activeRegisters.map(mapRegister),
  });
});

cashRoutes.post('/registers/open', requirePermission(PERMISSIONS.cashWrite), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const userId = c.get('userId') as string;
  const input = await parseBody(c, openCashRegisterSchema);

  const subscription = await getSubscription(db, orgId);
  assertSubscriptionWritable(subscription?.status ?? 'expired');

  const existing = await getOpenRegister(db, orgId, userId);
  if (existing) throw AppError.conflict('Ya tienes una caja abierta. Ciérrala antes de abrir otra.');

  let registerId: string;
  try {
    registerId = await openRegister(
      db,
      {
        orgId,
        userId,
        openingBalanceCents: input.openingBalanceCents,
        notes: input.notes,
      },
      Date.now(),
    );
  } catch (error) {
    if (String(error).includes('UNIQUE constraint failed')) {
      throw AppError.conflict('Ya tienes una caja abierta. Ciérrala antes de abrir otra.');
    }
    throw error;
  }

  await writeAudit(
    db,
    { orgId, actorUserId: c.get('userId'), action: 'cash.register_opened', entityType: 'cash_register', entityId: registerId, after: { openingBalanceCents: input.openingBalanceCents } },
    Date.now(),
  );

  return c.json({ ok: true, registerId }, 201);
});

cashRoutes.post('/registers/:id/close', requirePermission(PERMISSIONS.cashWrite), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const userId = c.get('userId') as string;
  const input = await parseBody(c, closeCashRegisterSchema);
  const registerId = c.req.param('id');

  const register = await getRegister(db, orgId, registerId);
  if (!register) throw AppError.notFound('Caja no encontrada');
  // Cada cobrador cierra su propia caja; el propietario o un administrador
  // pueden cerrar una caja abierta que el cobrador olvidó cerrar.
  const roleKey = c.get('roleKey');
  const canCloseOthers = roleKey === 'owner' || roleKey === 'admin';
  if (register.opened_by !== userId && !canCloseOthers) throw AppError.notFound('Caja no encontrada');
  if (register.status === 'closed') throw AppError.conflict('Esta caja ya está cerrada');

  const result = await closeRegister(
    db,
    {
      orgId,
      registerId,
      userId,
      notes: input.notes,
    },
    Date.now(),
  );
  if (!result) throw AppError.conflict('Esta caja ya está cerrada');

  await writeAudit(
    db,
    {
      orgId,
      actorUserId: c.get('userId'),
      action: 'cash.register_closed',
      entityType: 'cash_register',
      entityId: registerId,
      after: {
        expectedBalanceCents: result.expectedBalanceCents,
        openedByUserId: register.opened_by,
        closedByUserId: userId,
      },
    },
    Date.now(),
  );

  return c.json({ ok: true, expectedBalanceCents: result.expectedBalanceCents });
});

cashRoutes.post('/registers/:id/arqueo', requirePermission(PERMISSIONS.cashClose), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const userId = c.get('userId') as string;
  const input = await parseBody(c, arqueoCashRegisterSchema);
  const registerId = c.req.param('id');

  const register = await getRegister(db, orgId, registerId);
  if (!register) throw AppError.notFound('Caja no encontrada');
  if (c.get('roleKey') === 'collector') {
    throw AppError.forbidden('El arqueo de la caja lo confirma el propietario o un administrador.');
  }
  if (register.status !== 'closed') {
    throw AppError.conflict('Primero el cobrador debe cerrar la caja para poder arquearla.');
  }
  if (register.arqued_at !== null) throw AppError.conflict('Esta caja ya fue arqueada');

  const expectedBalanceCents =
    register.expected_balance_cents ?? (await computeRegisterBalance(db, orgId, registerId));

  const result = await arquearRegister(
    db,
    {
      orgId,
      registerId,
      userId,
      expectedBalanceCents,
      countedBalanceCents: input.countedBalanceCents,
      notes: input.notes,
    },
    Date.now(),
  );
  if (!result) throw AppError.conflict('Esta caja ya fue arqueada');

  await writeAudit(
    db,
    {
      orgId,
      actorUserId: c.get('userId'),
      action: 'cash.register_arqued',
      entityType: 'cash_register',
      entityId: registerId,
      before: { expectedBalanceCents: result.expectedBalanceCents },
      after: { countedBalanceCents: input.countedBalanceCents, differenceCents: result.differenceCents },
    },
    Date.now(),
  );

  return c.json({
    ok: true,
    expectedBalanceCents: result.expectedBalanceCents,
    differenceCents: result.differenceCents,
  });
});

cashRoutes.delete('/registers/:id/arqueo', requirePermission(PERMISSIONS.cashClose), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const registerId = c.req.param('id');

  if (c.get('roleKey') === 'collector') {
    throw AppError.forbidden('El arqueo de la caja lo confirma el propietario o un administrador.');
  }

  const register = await getRegister(db, orgId, registerId);
  if (!register) throw AppError.notFound('Caja no encontrada');
  if (register.status !== 'closed' || register.arqued_at === null) {
    throw AppError.conflict('Esta caja no está arqueda');
  }

  const reverted = await revertArqueo(db, { orgId, registerId });
  if (!reverted) throw AppError.conflict('Esta caja no está arqueda');

  await writeAudit(
    db,
    {
      orgId,
      actorUserId: c.get('userId'),
      action: 'cash.register_arqueo_reverted',
      entityType: 'cash_register',
      entityId: registerId,
      before: {
        countedBalanceCents: register.counted_balance_cents,
        differenceCents: register.difference_cents,
        arquedAt: register.arqued_at,
      },
      after: { arquedAt: null, countedBalanceCents: null },
      ip: c.get('clientIp'),
      userAgent: c.req.header('user-agent') ?? null,
    },
    Date.now(),
  );

  return c.json({ ok: true });
});

cashRoutes.get('/registers/:id/movements', requirePermission(PERMISSIONS.cashRead), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const registerId = c.req.param('id');
  const register = await getRegister(db, orgId, registerId);
  if (!register) throw AppError.notFound('Caja no encontrada');
  if (c.get('roleKey') === 'collector' && register.opened_by !== (c.get('userId') as string)) {
    throw AppError.notFound('Caja no encontrada');
  }
  const movements = await listMovements(db, orgId, registerId);
  return c.json({ items: movements.map(mapMovement) });
});

cashRoutes.post('/registers/:id/movements', requirePermission(PERMISSIONS.cashWrite), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const registerId = c.req.param('id');
  const input = await parseBody(c, cashMovementSchema);

  const register = await getRegister(db, orgId, registerId);
  if (!register) throw AppError.notFound('Caja no encontrada');
  if (c.get('roleKey') === 'collector' && register.opened_by !== (c.get('userId') as string)) {
    throw AppError.notFound('Caja no encontrada');
  }
  if (register.status !== 'open') throw AppError.conflict('La caja está cerrada');

  const movementId = await addMovement(
    db,
    {
      orgId,
      registerId,
      direction: input.direction,
      category: input.category,
      amountCents: input.amountCents,
      currency: c.get('orgCurrency') ?? 'NIO',
      sourceType: 'manual',
      sourceId: null,
      description: input.description,
      userId: c.get('userId') as string,
    },
    Date.now(),
  );
  if (!movementId) throw AppError.conflict('La caja está cerrada');

  await writeAudit(
    db,
    { orgId, actorUserId: c.get('userId'), action: 'cash.movement_created', entityType: 'cash_movement', entityId: movementId, after: input },
    Date.now(),
  );

  return c.json({ ok: true, movementId }, 201);
});

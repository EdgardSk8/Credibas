import { Hono } from 'hono';
import { dbFrom } from '../db';
import { AppError } from '../lib/errors';
import { hashToken, newId, randomToken } from '../lib/crypto';
import { sniffFileType } from '../lib/file-type';
import { parseBody } from '../middleware/core';
import { requireAuth, requireOrg, requirePermission, requireVerifiedEmail } from '../middleware/guards';
import { PERMISSIONS, ROLE_LABELS, effectivePermissions, roleTemplate, type Permission } from '../../shared/rbac';
import {
  createMemberSchema,
  createOrganizationSchema,
  inviteMemberSchema,
  organizationSettingsSchema,
  updateMemberSchema,
  updateRolePermissionsSchema,
} from '../../shared/validation';
import { hashPassword, resolvePasswordIterations } from '../lib/passwords';
import { createUserOrganization, sendInvitationEmail } from '../services/auth-service';
import { assertCanAdd, getActiveModuleKeys, getLimitState } from '../services/limits';
import { generateMemberEmail, generateTemporaryPassword } from '../services/member-service';
import { createUser, findUserByEmail, updateUserPassword, updateUserProfile } from '../repositories/users';
import {
  getOrgSetting,
  getOrgById,
  listMembershipsForUser,
  setOrgSetting,
  updateOrganization,
} from '../repositories/organizations';
import {
  createActiveMember,
  createInvitation,
  findMemberById,
  findRoleByKey,
  listMembers,
  listPendingInvitations,
  listRoles,
  removeMember,
  updateMemberRole,
  updateMemberStatus,
  updateRolePermissions,
} from '../repositories/members';
import { getOrgUsage, getSubscription } from '../repositories/subscriptions';
import { revokeAllSessions } from '../repositories/sessions';
import { listAudit, writeAudit } from '../repositories/audit';
import type { AppEnv } from '../types';

export const organizationRoutes = new Hono<AppEnv>();

const MAX_LOGO_BYTES = 512 * 1024;
const ALLOWED_LOGO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

organizationRoutes.post('/', requireAuth, requireVerifiedEmail, async (c) => {
  const db = dbFrom(c.env.DB);
  const input = await parseBody(c, createOrganizationSchema);
  const sessionId = c.get('sessionId') as string;
  const userId = c.get('userId') as string;

  const orgId = await createUserOrganization(
    c.env,
    db,
    userId,
    sessionId,
    input,
    { ip: c.get('clientIp'), userAgent: c.req.header('user-agent') ?? 'unknown' },
    Date.now(),
  );

  return c.json({ ok: true, orgId }, 201);
});

organizationRoutes.get('/', requireAuth, async (c) => {
  const db = dbFrom(c.env.DB);
  const memberships = await listMembershipsForUser(db, c.get('userId') as string);
  return c.json({ items: memberships, activeOrgId: c.get('orgId') });
});

organizationRoutes.get('/current', requireAuth, async (c) => {
  const db = dbFrom(c.env.DB);

  // Sin organización provisional: permite saber si falta crear el negocio.
  const orgId = c.get('orgId');
  if (!orgId) {
    return c.json({ organization: null, needsOnboarding: true, memberships: await listMembershipsForUser(db, c.get('userId') as string) });
  }

  const org = await getOrgById(db, orgId);
  if (!org) throw AppError.notFound('Organización no encontrada');

  const preferences = await getOrgSetting<Record<string, unknown>>(db, orgId, 'org.preferences');
  const limits = await getLimitState(db, orgId);
  const subscription = await getSubscription(db, orgId);

  return c.json({
    organization: {
      id: org.id,
      name: org.name,
      slug: org.slug,
      currency: org.currency,
      timezone: org.timezone,
      dateFormat: org.date_format,
      locale: org.locale,
      status: org.status,
      logoUrl: org.logo_r2_key ? `/api/files/logo/${org.id}` : null,
      createdAt: new Date(org.created_at).toISOString(),
    },
    preferences,
    role: c.get('roleKey'),
    permissions: c.get('permissions'),
    limits,
    plan: subscription
      ? { key: subscription.plan.key, name: subscription.plan.name, status: subscription.status }
      : null,
  });
});

organizationRoutes.patch('/current', requireAuth, requireOrg, requirePermission(PERMISSIONS.orgSettings), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const input = await parseBody(c, organizationSettingsSchema);
  const now = Date.now();

  const before = await getOrgById(db, orgId);

  await updateOrganization(
    db,
    orgId,
    {
      name: input.name,
      currency: input.currency,
      timezone: input.timezone,
      dateFormat: input.dateFormat,
    },
    now,
  );

  if (
    input.defaultLateFeeDailyBps !== undefined ||
    input.defaultGraceDays !== undefined ||
    input.allocationOrder !== undefined ||
    input.paymentMethods !== undefined
  ) {
    const current = (await getOrgSetting<Record<string, unknown>>(db, orgId, 'org.preferences')) ?? {};
    await setOrgSetting(
      db,
      orgId,
      'org.preferences',
      {
        ...current,
        ...(input.defaultLateFeeDailyBps !== undefined ? { defaultLateFeeDailyBps: input.defaultLateFeeDailyBps } : {}),
        ...(input.defaultGraceDays !== undefined ? { defaultGraceDays: input.defaultGraceDays } : {}),
        ...(input.allocationOrder !== undefined ? { allocationOrder: input.allocationOrder } : {}),
        ...(input.paymentMethods !== undefined ? { paymentMethods: input.paymentMethods } : {}),
        ...(input.reminderDaysBeforeDue !== undefined ? { reminderDaysBeforeDue: input.reminderDaysBeforeDue } : {}),
      },
      c.get('userId'),
      now,
    );
  }

  await writeAudit(
    db,
    {
      orgId,
      actorUserId: c.get('userId'),
      action: 'organization.updated',
      entityType: 'organization',
      entityId: orgId,
      before: before ? { name: before.name, currency: before.currency, timezone: before.timezone } : undefined,
      after: input,
      ip: c.get('clientIp'),
      userAgent: c.req.header('user-agent') ?? null,
    },
    now,
  );

  return c.json({ ok: true });
});

organizationRoutes.post('/current/logo', requireAuth, requireOrg, requirePermission(PERMISSIONS.orgSettings), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const org = await getOrgById(db, orgId);
  if (!org) throw AppError.notFound('Organización no encontrada');

  const form = await c.req.formData();
  const file = form.get('logo');
  if (!(file instanceof File)) throw AppError.badRequest('Adjunta una imagen válida');
  if (file.size === 0) throw AppError.badRequest('La imagen está vacía');
  if (file.size > MAX_LOGO_BYTES) throw AppError.badRequest('El logo no puede superar 512 KB después de comprimirlo');
  if (!ALLOWED_LOGO_TYPES.has(file.type)) {
    throw AppError.badRequest('Formato no permitido. Usa JPG, PNG o WEBP.');
  }

  const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (sniffFileType(header) !== file.type) {
    throw AppError.badRequest('El contenido de la imagen no corresponde al formato declarado');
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

  const now = Date.now();
  const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const key = `org/${orgId}/branding/${newId('fil')}.${extension}`;

  await c.env.FILES.put(key, await file.arrayBuffer(), {
    httpMetadata: { contentType: file.type },
    customMetadata: { orgId, originalName: file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) },
  });
  await updateOrganization(db, orgId, { logoR2Key: key, logoSizeBytes: file.size }, now);
  if (org.logo_r2_key) await c.env.FILES.delete(org.logo_r2_key);

  await writeAudit(
    db,
    {
      orgId,
      actorUserId: c.get('userId'),
      action: 'organization.logo_updated',
      entityType: 'organization',
      entityId: orgId,
      before: { logoR2Key: org.logo_r2_key },
      after: { logoR2Key: key, sizeBytes: file.size, contentType: file.type },
      ip: c.get('clientIp'),
      userAgent: c.req.header('user-agent') ?? null,
    },
    now,
  );

  return c.json({ ok: true, logoUrl: `/api/files/logo/${orgId}` });
});

organizationRoutes.delete('/current/logo', requireAuth, requireOrg, requirePermission(PERMISSIONS.orgSettings), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const org = await getOrgById(db, orgId);
  if (!org) throw AppError.notFound('Organización no encontrada');

  const now = Date.now();
  if (org.logo_r2_key) await c.env.FILES.delete(org.logo_r2_key);
  await updateOrganization(db, orgId, { logoR2Key: null, logoSizeBytes: 0 }, now);

  await writeAudit(
    db,
    {
      orgId,
      actorUserId: c.get('userId'),
      action: 'organization.logo_removed',
      entityType: 'organization',
      entityId: orgId,
      before: { logoR2Key: org.logo_r2_key },
      ip: c.get('clientIp'),
      userAgent: c.req.header('user-agent') ?? null,
    },
    now,
  );

  return c.json({ ok: true });
});

organizationRoutes.get('/members', requireAuth, requireOrg, requirePermission(PERMISSIONS.membersRead), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const members = await listMembers(db, orgId);
  const invitations = await listPendingInvitations(db, orgId, Date.now());
  const roles = await listRoles(db, orgId);
  const usage = await getOrgUsage(db, orgId);
  const subscription = await getSubscription(db, orgId);
  const modules = [...(await getActiveModuleKeys(db, orgId))];

  return c.json({
    items: members.map((member) => ({
      memberId: member.memberId,
      userId: member.userId,
      fullName: member.fullName,
      email: member.email,
      role: member.roleKey,
      roleName: member.roleName,
      status: member.status,
      lastLoginAt: member.lastLoginAt ? new Date(member.lastLoginAt).toISOString() : null,
      createdAt: new Date(member.createdAt).toISOString(),
    })),
    invitations: invitations.map((item) => ({
      id: item.id,
      email: item.email,
      roleName: item.roleName,
      createdAt: new Date(item.createdAt).toISOString(),
      expiresAt: new Date(item.expiresAt).toISOString(),
    })),
    roles,
    usage,
    modules,
    plan: subscription
      ? { key: subscription.plan.key, name: subscription.plan.name, status: subscription.status }
      : null,
  });
});

organizationRoutes.post('/members', requireAuth, requireOrg, requirePermission(PERMISSIONS.membersInvite), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const input = await parseBody(c, createMemberSchema);
  const now = Date.now();
  const actorPermissions = (c.get('permissions') ?? []) as Permission[];

  // Nadie puede crear un usuario con más permisos que los propios.
  const targetTemplate = roleTemplate(input.roleKey);
  if (!targetTemplate.permissions.every((permission) => actorPermissions.includes(permission))) {
    throw AppError.forbidden('No puedes crear un usuario con más permisos que los tuyos');
  }

  const state = await getLimitState(db, orgId);
  const userLimit = state.limits.users;
  if (userLimit !== undefined && userLimit >= 0 && (state.usage.users ?? 0) + 1 > userLimit) {
    throw AppError.limitExceeded(`Tu plan permite ${userLimit} usuario(s). Actualiza tu plan para crear más.`, {
      metric: 'users',
      limit: userLimit,
    });
  }
  if (input.roleKey === 'collector') await assertCanAdd(db, orgId, 'collectors');

  const role = await findRoleByKey(db, orgId, input.roleKey);
  if (!role) throw AppError.badRequest('Rol inválido');

  const email = input.email ?? (await generateMemberEmail(db, c.env, input.fullName, input.roleKey));
  const existingUser = await findUserByEmail(db, email);
  if (existingUser) {
    throw AppError.conflict(
      input.email
        ? 'Ese correo ya tiene una cuenta. Usa «Invitar» para agregarla a tu equipo.'
        : 'No se pudo generar un correo único. Intenta de nuevo.',
    );
  }

  const temporaryPassword = generateTemporaryPassword();
  const password = await hashPassword(temporaryPassword, resolvePasswordIterations(c.env.PASSWORD_ITERATIONS));
  const userId = await createUser(
    db,
    {
      email,
      fullName: input.fullName,
      passwordHash: password.hash,
      passwordSalt: password.salt,
      passwordIterations: password.iterations,
      emailVerifiedAt: now,
    },
    now,
  );
  const memberId = await createActiveMember(
    db,
    { orgId, userId, roleId: role.id, invitedBy: c.get('userId') as string },
    now,
  );

  await writeAudit(
    db,
    {
      orgId,
      actorUserId: c.get('userId'),
      action: 'member.created',
      entityType: 'organization_member',
      entityId: memberId,
      after: { email, role: input.roleKey, generatedEmail: input.email === undefined },
      ip: c.get('clientIp'),
      userAgent: c.req.header('user-agent') ?? null,
    },
    now,
  );

  return c.json(
    {
      ok: true,
      member: {
        memberId,
        userId,
        fullName: input.fullName,
        email,
        roleKey: input.roleKey,
        roleName: targetTemplate.name,
        generatedEmail: input.email === undefined,
        temporaryPassword,
      },
    },
    201,
  );
});

organizationRoutes.post('/members/invite', requireAuth, requireOrg, requirePermission(PERMISSIONS.membersInvite), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const input = await parseBody(c, inviteMemberSchema);
  const now = Date.now();

  const state = await getLimitState(db, orgId);
  const userLimit = state.limits.users;
  if (userLimit !== undefined && userLimit >= 0 && (state.usage.users ?? 0) + 1 > userLimit) {
    throw AppError.limitExceeded(`Tu plan permite ${userLimit} usuario(s). Actualiza tu plan para invitar más.`, {
      metric: 'users',
      limit: userLimit,
    });
  }

  const role = await findRoleByKey(db, orgId, input.roleKey);
  if (!role) throw AppError.badRequest('Rol inválido');
  if (input.roleKey === 'collector') await assertCanAdd(db, orgId, 'collectors');

  const existing = await db.first<{ id: string }>(
    `SELECT m.id FROM organization_members m JOIN users u ON u.id = m.user_id
      WHERE m.org_id = ? AND u.email = ? AND m.status <> 'removed'`,
    [orgId, input.email],
  );
  if (existing) throw AppError.conflict('Ese correo ya pertenece a un miembro del negocio');

  const token = randomToken();
  await createInvitation(db, {
    orgId,
    email: input.email,
    roleId: role.id,
    tokenHash: await hashToken(token),
    invitedBy: c.get('userId') as string,
  }, now);

  const org = await getOrgById(db, orgId);
  await sendInvitationEmail(c.env, {
    orgName: org?.name ?? 'Credibas',
    email: input.email,
    roleName: ROLE_LABELS[input.roleKey],
    token,
    invitedByName: c.get('userFullName') ?? 'Tu equipo',
  });

  await writeAudit(
    db,
    {
      orgId,
      actorUserId: c.get('userId'),
      action: 'member.invited',
      entityType: 'organization_member',
      entityId: input.email,
      after: { email: input.email, role: input.roleKey },
      ip: c.get('clientIp'),
      userAgent: c.req.header('user-agent') ?? null,
    },
    now,
  );

  return c.json({ ok: true, message: 'Invitación enviada.' }, 201);
});

organizationRoutes.patch('/members/:id', requireAuth, requireOrg, requirePermission(PERMISSIONS.membersUpdate), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const memberId = c.req.param('id');
  const input = await parseBody(c, updateMemberSchema);
  const now = Date.now();

  const member = await findMemberById(db, orgId, memberId);
  if (!member) throw AppError.notFound('Miembro no encontrado');

  const org = await getOrgById(db, orgId);
  const isOwner = org?.owner_user_id === member.user_id;

  if (input.roleKey !== undefined) {
    if (isOwner && input.roleKey !== 'owner') throw AppError.conflict('No puedes cambiar el rol del propietario');
    if (!isOwner && input.roleKey === 'owner') {
      throw AppError.forbidden('La propiedad del negocio no se transfiere desde aquí');
    }
  }

  if (input.status !== undefined && isOwner && input.status === 'suspended') {
    throw AppError.conflict('No puedes suspender al propietario');
  }

  // Se valida todo antes de escribir para no dejar cambios a medias si algo falla.
  const nextRole =
    input.roleKey !== undefined && !isOwner ? await findRoleByKey(db, orgId, input.roleKey) : null;
  if (input.roleKey !== undefined && !isOwner && !nextRole) throw AppError.badRequest('Rol inválido');

  if (input.email !== undefined) {
    const existing = await findUserByEmail(db, input.email);
    if (existing && existing.id !== member.user_id) throw AppError.conflict('Ese correo ya pertenece a otro usuario');
  }

  if (nextRole) await updateMemberRole(db, orgId, memberId, nextRole.id, now);
  if (input.status !== undefined) await updateMemberStatus(db, orgId, memberId, input.status, now);

  if (input.fullName !== undefined || input.email !== undefined) {
    await updateUserProfile(db, member.user_id, { fullName: input.fullName, email: input.email }, now);
  }

  if (input.password !== undefined) {
    const password = await hashPassword(input.password, resolvePasswordIterations(c.env.PASSWORD_ITERATIONS));
    await updateUserPassword(db, member.user_id, password, now);
    // Cierra las sesiones del miembro para que use la contraseña nueva; si el
    // actor cambia su propia contraseña, su sesión actual se conserva.
    if (member.user_id !== c.get('userId')) await revokeAllSessions(db, member.user_id, now);
  }

  await writeAudit(
    db,
    {
      orgId,
      actorUserId: c.get('userId'),
      action: 'member.updated',
      entityType: 'organization_member',
      entityId: memberId,
      before: { roleId: member.role_id, status: member.status },
      // La contraseña nunca se guarda en la auditoría: solo se indica si cambió.
      after: {
        fullName: input.fullName,
        email: input.email,
        roleKey: input.roleKey,
        status: input.status,
        passwordChanged: input.password !== undefined,
      },
      ip: c.get('clientIp'),
      userAgent: c.req.header('user-agent') ?? null,
    },
    now,
  );

  return c.json({ ok: true });
});

organizationRoutes.patch('/roles/:key/permissions', requireAuth, requireOrg, requirePermission(PERMISSIONS.membersUpdate), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const input = await parseBody(c, updateRolePermissionsSchema);
  const now = Date.now();

  const role = await findRoleByKey(db, orgId, c.req.param('key'));
  if (!role) throw AppError.notFound('Rol no encontrado');
  if (role.key === 'owner') throw AppError.conflict('El propietario siempre tiene todos los permisos');

  const org = await getOrgById(db, orgId);
  const isOwner = org?.owner_user_id === c.get('userId');
  if (!isOwner) {
    // Un administrador no edita su propio rol (evita bloquearse) ni concede
    // permisos que él mismo no tiene.
    if (c.get('roleKey') === role.key) throw AppError.forbidden('No puedes cambiar los permisos de tu propio rol');
    const actorPermissions = c.get('permissions') ?? [];
    if (input.permissions.some((permission) => !actorPermissions.includes(permission))) {
      throw AppError.forbidden('No puedes otorgar permisos que no tienes');
    }
  }

  const before = await db.all<{ permission_key: string }>(
    `SELECT permission_key FROM role_permissions WHERE role_id = ? ORDER BY permission_key ASC`,
    [role.id],
  );
  // Se guarda solo lo coherente: toda acción necesita la vista de su módulo.
  const permissions = effectivePermissions(input.permissions).sort();

  await updateRolePermissions(db, role.id, permissions);

  await writeAudit(
    db,
    {
      orgId,
      actorUserId: c.get('userId'),
      action: 'role.permissions_updated',
      entityType: 'role',
      entityId: role.id,
      before: { permissions: before.map((item) => item.permission_key) },
      after: { roleKey: role.key, permissions },
      ip: c.get('clientIp'),
      userAgent: c.req.header('user-agent') ?? null,
    },
    now,
  );

  return c.json({ ok: true, permissions });
});

organizationRoutes.delete('/members/:id', requireAuth, requireOrg, requirePermission(PERMISSIONS.membersRemove), async (c) => {
  const db = dbFrom(c.env.DB);
  const orgId = c.get('orgId') as string;
  const memberId = c.req.param('id');
  const now = Date.now();

  const member = await findMemberById(db, orgId, memberId);
  if (!member) throw AppError.notFound('Miembro no encontrado');

  const org = await getOrgById(db, orgId);
  if (org?.owner_user_id === member.user_id) throw AppError.conflict('No puedes remover al propietario');

  await removeMember(db, orgId, memberId, now);

  await writeAudit(
    db,
    {
      orgId,
      actorUserId: c.get('userId'),
      action: 'member.removed',
      entityType: 'organization_member',
      entityId: memberId,
      ip: c.get('clientIp'),
      userAgent: c.req.header('user-agent') ?? null,
    },
    now,
  );

  return c.json({ ok: true });
});

organizationRoutes.get('/audit', requireAuth, requireOrg, requirePermission(PERMISSIONS.auditRead), async (c) => {
  const db = dbFrom(c.env.DB);
  const query = new URL(c.req.url).searchParams;
  const page = Math.max(1, Number(query.get('page') ?? 1));
  const pageSize = Math.min(100, Math.max(1, Number(query.get('pageSize') ?? 30)));
  const result = await listAudit(db, c.get('orgId') as string, {
    page,
    pageSize,
    action: query.get('action') ?? undefined,
    entityType: query.get('entityType') ?? undefined,
  });

  return c.json({
    items: result.items.map((item) => ({
      id: item.id,
      action: item.action,
      entityType: item.entity_type,
      entityId: item.entity_id,
      actorName: item.actor_name,
      createdAt: new Date(item.created_at).toISOString(),
    })),
    page,
    pageSize,
    total: result.total,
    totalPages: Math.max(1, Math.ceil(result.total / pageSize)),
  });
});

export const PERMISSIONS = {
  orgRead: 'org.read',
  orgUpdate: 'org.update',
  orgSettings: 'org.settings',
  membersRead: 'members.read',
  membersInvite: 'members.invite',
  membersUpdate: 'members.update',
  membersRemove: 'members.remove',
  clientsRead: 'clients.read',
  clientsWrite: 'clients.write',
  clientsDelete: 'clients.delete',
  clientsDocuments: 'clients.documents',
  loansRead: 'loans.read',
  loansWrite: 'loans.write',
  loansAdjust: 'loans.adjust',
  loansCancel: 'loans.cancel',
  paymentsRead: 'payments.read',
  paymentsWrite: 'payments.write',
  paymentsReverse: 'payments.reverse',
  collectionsRead: 'collections.read',
  collectionsWrite: 'collections.write',
  cashRead: 'cash.read',
  cashWrite: 'cash.write',
  cashClose: 'cash.close',
  reportsRead: 'reports.read',
  reportsExport: 'reports.export',
  billingRead: 'billing.read',
  billingManage: 'billing.manage',
  auditRead: 'audit.read',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export type RoleKey = 'owner' | 'admin' | 'supervisor' | 'collector' | 'viewer';

export interface RoleTemplate {
  key: RoleKey;
  name: string;
  description: string;
  permissions: Permission[];
}

const ALL_PERMISSIONS = Object.values(PERMISSIONS) as Permission[];

const ADMIN_PERMISSIONS = ALL_PERMISSIONS.filter((permission) => permission !== PERMISSIONS.billingManage);

const SUPERVISOR_PERMISSIONS: Permission[] = [
  PERMISSIONS.orgRead,
  PERMISSIONS.membersRead,
  PERMISSIONS.clientsRead,
  PERMISSIONS.clientsWrite,
  PERMISSIONS.clientsDocuments,
  PERMISSIONS.loansRead,
  PERMISSIONS.loansWrite,
  PERMISSIONS.loansAdjust,
  PERMISSIONS.paymentsRead,
  PERMISSIONS.paymentsWrite,
  PERMISSIONS.collectionsRead,
  PERMISSIONS.collectionsWrite,
  PERMISSIONS.cashRead,
  PERMISSIONS.cashWrite,
  PERMISSIONS.reportsRead,
  PERMISSIONS.reportsExport,
  PERMISSIONS.billingRead,
];

const COLLECTOR_PERMISSIONS: Permission[] = [
  PERMISSIONS.orgRead,
  PERMISSIONS.clientsRead,
  PERMISSIONS.loansRead,
  PERMISSIONS.paymentsRead,
  PERMISSIONS.paymentsWrite,
  PERMISSIONS.collectionsRead,
  PERMISSIONS.collectionsWrite,
  PERMISSIONS.cashRead,
];

const VIEWER_PERMISSIONS: Permission[] = [
  PERMISSIONS.orgRead,
  PERMISSIONS.clientsRead,
  PERMISSIONS.loansRead,
  PERMISSIONS.paymentsRead,
  PERMISSIONS.collectionsRead,
  PERMISSIONS.cashRead,
  PERMISSIONS.reportsRead,
  PERMISSIONS.billingRead,
];

export const ROLE_TEMPLATES: RoleTemplate[] = [
  {
    key: 'owner',
    name: 'Propietario',
    description: 'Control total del negocio, incluida la facturación.',
    permissions: ALL_PERMISSIONS,
  },
  {
    key: 'admin',
    name: 'Administrador',
    description: 'Administra la operación diaria sin gestionar la facturación.',
    permissions: ADMIN_PERMISSIONS,
  },
  {
    key: 'supervisor',
    name: 'Supervisor',
    description: 'Supervisa cartera, cobros y caja.',
    permissions: SUPERVISOR_PERMISSIONS,
  },
  {
    key: 'collector',
    name: 'Cobrador',
    description: 'Gestiona visitas, cobros y registra pagos.',
    permissions: COLLECTOR_PERMISSIONS,
  },
  {
    key: 'viewer',
    name: 'Consulta',
    description: 'Acceso de solo lectura a la información.',
    permissions: VIEWER_PERMISSIONS,
  },
];

export const ROLE_LABELS: Record<RoleKey, string> = {
  owner: 'Propietario',
  admin: 'Administrador',
  supervisor: 'Supervisor',
  collector: 'Cobrador',
  viewer: 'Consulta',
};

/** Roles que un administrador puede asignar al crear o invitar usuarios. */
export const ASSIGNABLE_ROLE_KEYS: RoleKey[] = ['admin', 'supervisor', 'collector', 'viewer'];

export const PERMISSION_LABELS: Record<Permission, string> = {
  'org.read': 'Ver el negocio',
  'org.update': 'Editar datos del negocio',
  'org.settings': 'Configurar políticas de cobro',
  'members.read': 'Ver equipo y roles',
  'members.invite': 'Crear e invitar usuarios',
  'members.update': 'Cambiar roles y estado',
  'members.remove': 'Remover miembros',
  'clients.read': 'Ver clientes',
  'clients.write': 'Crear y editar clientes',
  'clients.delete': 'Desactivar clientes',
  'clients.documents': 'Gestionar documentos',
  'loans.read': 'Ver préstamos y cuotas',
  'loans.write': 'Crear préstamos',
  'loans.adjust': 'Ajustar o reestructurar',
  'loans.cancel': 'Cancelar préstamos',
  'payments.read': 'Ver pagos',
  'payments.write': 'Registrar pagos',
  'payments.reverse': 'Revertir pagos',
  'collections.read': 'Ver agenda de cobros',
  'collections.write': 'Registrar gestiones de cobro',
  'cash.read': 'Ver caja',
  'cash.write': 'Registrar movimientos de caja',
  'cash.close': 'Abrir y cerrar caja',
  'reports.read': 'Ver reportes',
  'reports.export': 'Exportar reportes',
  'billing.read': 'Ver suscripción',
  'billing.manage': 'Gestionar facturación',
  'audit.read': 'Ver auditoría',
};

export const PERMISSION_GROUP_LABELS: Record<string, string> = {
  organization: 'Negocio',
  members: 'Equipo',
  clients: 'Clientes',
  loans: 'Préstamos',
  payments: 'Pagos',
  collections: 'Cobros',
  cash: 'Caja',
  reports: 'Reportes',
  billing: 'Suscripción',
  audit: 'Auditoría',
};

export const MODULE_LABELS: Record<string, string> = {
  core: 'Operación financiera',
  clients: 'Clientes',
  reports: 'Reportes',
  collections: 'Cobranza',
  cash: 'Caja',
  team: 'Equipo y roles',
};

/** Grupo visible de un permiso (`clients.read` → `clients`). */
export function permissionGroup(permission: Permission): string {
  return permission.split('.')[0] ?? permission;
}

/** Módulos del producto a los que un rol puede entrar según sus permisos. */
export function roleModuleKeys(roleKey: RoleKey): string[] {
  const permissions = new Set(roleTemplate(roleKey).permissions);
  const modules = ['core'];
  if (permissions.has(PERMISSIONS.clientsRead)) modules.push('clients');
  if (permissions.has(PERMISSIONS.reportsRead)) modules.push('reports');
  if (permissions.has(PERMISSIONS.collectionsRead)) modules.push('collections');
  if (permissions.has(PERMISSIONS.cashRead)) modules.push('cash');
  if (permissions.has(PERMISSIONS.membersRead)) modules.push('team');
  return modules;
}

export function roleTemplate(key: RoleKey): RoleTemplate {
  const template = ROLE_TEMPLATES.find((item) => item.key === key);
  if (!template) throw new Error(`Rol desconocido: ${key}`);
  return template;
}

export function hasPermission(granted: readonly string[], required: Permission): boolean {
  return granted.includes(required);
}

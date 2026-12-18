import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Copy,
  History,
  KeyRound,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { ColumnSelector } from '../../components/ui/ColumnSelector';
import { Checkbox, FieldHint, Input, PasswordInput, Select } from '../../components/ui/Field';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { EmptyState, LoadingBlock } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { useHiddenColumns } from '../../hooks/useHiddenColumns';
import { usePagination } from '../../hooks/usePagination';
import { auditActionLabel, auditEntityLabel } from '../../lib/audit';
import { api, errorMessage } from '../../lib/api';
import { dateTime, initials, relativeTime, plural } from '../../lib/format';
import { formatPlanLimit } from '@shared/plans/metrics';
import { prepareLogo } from '../../lib/images';
import { memberStatus, roleLabel, subscriptionStatus } from '../../lib/status';
import { useAuth } from '../../hooks/useAuth';
import { useTheme, type ThemeMode } from '../../hooks/useTheme';
import { useToast } from '../../components/ui/Toasts';
import {
  ASSIGNABLE_ROLE_KEYS,
  MODULE_LABELS,
  PERMISSIONS,
  PERMISSION_GROUPS,
  ROLE_TEMPLATES,
  roleModuleKeys,
  togglePermission,
  type Permission,
} from '@shared/rbac';

interface PlanInfo {
  key: string;
  name: string;
  status: string;
}

interface OrgResponse {
  organization: {
    id: string;
    name: string;
    slug: string;
    currency: 'NIO' | 'USD';
    timezone: string;
    dateFormat: string;
    status: string;
    logoUrl: string | null;
  } | null;
  preferences: {
    defaultLateFeeDailyBps?: number;
    defaultGraceDays?: number;
    allocationOrder?: string[];
    paymentMethods?: string[];
    reminderDaysBeforeDue?: number;
  } | null;
  role: string;
  permissions: string[];
  limits: { planKey: string; limits: Record<string, number>; usage: Record<string, number> };
  plan: PlanInfo | null;
}

interface MemberItem {
  memberId: string;
  userId: string;
  fullName: string;
  email: string;
  role: string;
  roleName: string;
  status: string;
  lastLoginAt: string | null;
  createdAt: string;
}

interface MembersResponse {
  items: MemberItem[];
  invitations: Array<{ id: string; email: string; roleName: string; createdAt: string; expiresAt: string }>;
  roles: RoleItem[];
  usage: { members: number; clients: number; activeLoans: number; collectors: number; storageBytes: number };
  modules: string[];
  plan: PlanInfo | null;
}

interface RoleItem {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: number;
  permissions: string[];
}

interface CreatedAccount {
  fullName: string;
  email: string;
  roleName: string;
  generatedEmail: boolean;
  temporaryPassword: string;
}

interface AuditResponse {
  items: Array<{ id: string; action: string; entityType: string; entityId: string | null; actorName: string | null; createdAt: string }>;
  page: number;
  totalPages: number;
  total: number;
}

type Tab = 'business' | 'team' | 'roles' | 'audit' | 'appearance';

/** Columnas de la tabla de equipo (Configuración → Equipo); «Acciones» va fija. */
const MEMBER_COLUMNS = [
  { key: 'member', label: 'Miembro' },
  { key: 'email', label: 'Correo' },
  { key: 'role', label: 'Rol' },
  { key: 'status', label: 'Estado' },
  { key: 'lastLogin', label: 'Último acceso' },
] as const;

const MEMBER_HIDDEN_COLUMNS_KEY = 'credibas.settings.members.hiddenColumns';

/** Roles que se pueden asignar desde el modal de edición (el propietario no cambia). */
const EDITABLE_ROLES = ['admin', 'supervisor', 'collector', 'viewer'] as const;

/** Filas por página del registro de auditoría (paginación del servidor). */
const AUDIT_PAGE_SIZE = 15;

/** Orden de presentación de los roles (el propietario primero). */
const ROLE_ORDER: string[] = ROLE_TEMPLATES.map((role) => role.key);

const PLAN_DISPLAY_NAMES: Record<string, string> = {
  trial: 'Prueba',
  starter: 'Simple (Starter)',
  professional: 'Profesional (Professional)',
  business: 'Business',
};

function planDisplayName(plan: PlanInfo | null | undefined): string {
  if (!plan) return 'Sin plan';
  return PLAN_DISPLAY_NAMES[plan.key] ?? 'Personalizado';
}

const timezones = [
  'America/Managua',
  'America/Guatemala',
  'America/Tegucigalpa',
  'America/El_Salvador',
  'America/Costa_Rica',
  'America/Panama',
  'America/Mexico_City',
  'America/Bogota',
  'America/Lima',
  'America/Santiago',
  'America/Argentina/Buenos_Aires',
];

const timezoneLabels: Record<string, string> = {
  'America/Managua': 'Managua (GMT-6)',
  'America/Guatemala': 'Guatemala (GMT-6)',
  'America/Tegucigalpa': 'Tegucigalpa (GMT-6)',
  'America/El_Salvador': 'San Salvador (GMT-6)',
  'America/Costa_Rica': 'San José (GMT-6)',
  'America/Panama': 'Panamá (GMT-5)',
  'America/Mexico_City': 'Ciudad de México (GMT-6)',
  'America/Bogota': 'Bogotá (GMT-5)',
  'America/Lima': 'Lima (GMT-5)',
  'America/Santiago': 'Santiago (GMT-3/-4)',
  'America/Argentina/Buenos_Aires': 'Buenos Aires (GMT-3)',
};

const allocationPresets = [
  { value: 'late_fee,interest,principal,fee', label: 'Mora → Interés → Capital → Comisión' },
  { value: 'interest,principal,fee,late_fee', label: 'Interés → Capital → Comisión → Mora' },
  { value: 'principal,interest,fee,late_fee', label: 'Capital → Interés → Comisión → Mora' },
];

interface ThemeOption {
  mode: ThemeMode;
  label: string;
  colors: string[];
  palette: string;
  note: string;
}

/** Tema predeterminado (también respaldo si el modo guardado no existe). */
const GOLD_THEME_OPTION: ThemeOption = {
  mode: 'gold',
  label: 'Claro (predeterminado)',
  colors: ['#D4AF37', '#17211F', '#F2F6EF'],
  palette: '#D4AF37 · #17211F · fondo #F2F6EF',
  note: 'El modo Claro usa la paleta dorada de la marca sobre un fondo claro verdoso. Se guarda solo en este navegador y no cambia datos del negocio.',
};

/** Temas disponibles en Apariencia (el orden es el de los botones). */
const THEME_OPTIONS: ThemeOption[] = [
  GOLD_THEME_OPTION,
  {
    mode: 'green',
    label: 'Verde',
    colors: ['#35D6A0', '#16211F', '#1B2725'],
    palette: '#35D6A0 · #16211F · superficie #1B2725',
    note: 'El modo Verde usa el tono verde de Credibas (#35D6A0) sobre fondo #16211F y superficies #1B2725. Se guarda solo en este navegador y no cambia datos del negocio.',
  },
  {
    mode: 'gray',
    label: 'Oscuro (gris)',
    colors: ['#D4AF37', '#18181B', '#27272A'],
    palette: '#D4AF37 · #18181B · superficie #27272A',
    note: 'El modo Oscuro (gris) usa superficies grises neutras (#18181B / #27272A) con el acento dorado base de Credibas (#D4AF37). Se guarda solo en este navegador y no cambia datos del negocio.',
  },
  {
    mode: 'ocean',
    label: 'Océano',
    colors: ['#4EA8FF', '#0C1A2B', '#12233A'],
    palette: '#4EA8FF · #0C1A2B · superficie #12233A',
    note: 'El modo Océano usa un azul cielo (#4EA8FF) sobre superficies azul marino (#0C1A2B / #12233A). Se guarda solo en este navegador y no cambia datos del negocio.',
  },
  {
    mode: 'sunset',
    label: 'Atardecer',
    colors: ['#E0763A', '#2E201A', '#FFFDFB'],
    palette: '#E0763A · #2E201A · superficie #FFFDFB',
    note: 'El modo Atardecer usa terracota (#E0763A) y marrón cálido (#2E201A) sobre un fondo crema. Se guarda solo en este navegador y no cambia datos del negocio.',
  },
];

export function SettingsPage() {
  const { hasPermission, refresh, activeMembership } = useAuth();
  const { mode, setMode, sidebarMode, setSidebarMode } = useTheme();
  const themePreview = THEME_OPTIONS.find((option) => option.mode === mode) ?? GOLD_THEME_OPTION;
  const queryClient = useQueryClient();
  const toast = useToast();

  const [tab, setTab] = useState<Tab>('business');
  const [auditPage, setAuditPage] = useState(1);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ fullName: '', email: '', roleKey: 'collector' });
  const [createdAccount, setCreatedAccount] = useState<CreatedAccount | null>(null);
  const [copied, setCopied] = useState<'email' | 'password' | 'all' | null>(null);
  const [saving, setSaving] = useState(false);
  const [roleSaving, setRoleSaving] = useState<string | null>(null);
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoRemoveOpen, setLogoRemoveOpen] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const [businessForm, setBusinessForm] = useState({
    name: '',
    currency: 'NIO',
    timezone: 'America/Managua',
    dateFormat: 'dd/MM/yyyy',
    defaultLateFeeDailyBps: 50,
    defaultGraceDays: 0,
    allocationOrder: 'late_fee,interest,principal,fee',
    paymentMethods: ['cash', 'transfer'] as string[],
    reminderDaysBeforeDue: 2,
  });

  const [inviteForm, setInviteForm] = useState({ email: '', roleKey: 'collector' });
  const [memberToRemove, setMemberToRemove] = useState<MemberItem | null>(null);
  const [editMember, setEditMember] = useState<MemberItem | null>(null);
  const [memberForm, setMemberForm] = useState({
    fullName: '',
    email: '',
    password: '',
    roleKey: 'collector',
    status: 'active',
  });

  const orgQuery = useQuery({
    queryKey: ['org-current'],
    queryFn: () => api.get<OrgResponse>('/api/organizations/current'),
  });

  const membersQuery = useQuery({
    queryKey: ['org-members'],
    queryFn: () => api.get<MembersResponse>('/api/organizations/members'),
    enabled: (tab === 'team' || tab === 'roles') && hasPermission(PERMISSIONS.membersRead),
  });

  const auditQuery = useQuery({
    queryKey: ['org-audit', auditPage],
    queryFn: () =>
      api.get<AuditResponse>(`/api/organizations/audit?page=${auditPage}&pageSize=${AUDIT_PAGE_SIZE}`),
    enabled: tab === 'audit' && hasPermission(PERMISSIONS.auditRead),
  });

  const membersPage = usePagination(membersQuery.data?.items ?? []);
  const {
    hidden: hiddenMemberColumns,
    isVisible: showMemberColumn,
    toggle: toggleMemberColumn,
    reset: resetMemberColumns,
  } = useHiddenColumns(MEMBER_HIDDEN_COLUMNS_KEY, MEMBER_COLUMNS);

  useEffect(() => {
    const data = orgQuery.data;
    if (!data?.organization) return;
    setBusinessForm({
      name: data.organization.name,
      currency: data.organization.currency,
      timezone: data.organization.timezone,
      dateFormat: data.organization.dateFormat,
      defaultLateFeeDailyBps: data.preferences?.defaultLateFeeDailyBps ?? 50,
      defaultGraceDays: data.preferences?.defaultGraceDays ?? 0,
      allocationOrder: (data.preferences?.allocationOrder ?? ['late_fee', 'interest', 'principal', 'fee']).join(','),
      paymentMethods: data.preferences?.paymentMethods ?? ['cash', 'transfer'],
      reminderDaysBeforeDue: data.preferences?.reminderDaysBeforeDue ?? 2,
    });
  }, [orgQuery.data]);

  const saveBusiness = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.patch('/api/organizations/current', {
        name: businessForm.name.trim(),
        currency: businessForm.currency,
        timezone: businessForm.timezone,
        dateFormat: businessForm.dateFormat,
        defaultLateFeeDailyBps: Math.round(businessForm.defaultLateFeeDailyBps),
        defaultGraceDays: businessForm.defaultGraceDays,
        allocationOrder: businessForm.allocationOrder.split(','),
        paymentMethods: businessForm.paymentMethods,
        reminderDaysBeforeDue: businessForm.reminderDaysBeforeDue,
      });
      toast.success('Configuración guardada.');
      await queryClient.invalidateQueries({ queryKey: ['org-current'] });
      await refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const uploadLogo = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Usa una imagen JPG, PNG o WEBP.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error('La imagen no puede superar 8 MB.');
      return;
    }

    setLogoUploading(true);
    try {
      const prepared = await prepareLogo(file);
      if (prepared.size > 512 * 1024) {
        toast.error('No se pudo comprimir el logo por debajo de 512 KB. Prueba con otra imagen.');
        return;
      }
      const form = new FormData();
      form.append('logo', prepared);
      await api.upload('/api/organizations/current/logo', form);
      toast.success('Logo actualizado.');
      await queryClient.invalidateQueries({ queryKey: ['org-current'] });
      await refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setLogoUploading(false);
    }
  };

  const removeLogo = async () => {
    setLogoUploading(true);
    try {
      await api.delete('/api/organizations/current/logo');
      toast.success('Logo eliminado.');
      setLogoRemoveOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['org-current'] });
      await refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setLogoUploading(false);
    }
  };

  const invite = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteForm.email)) {
      toast.error('Ingresa un correo válido.');
      return;
    }
    setSaving(true);
    try {
      await api.post('/api/organizations/members/invite', {
        email: inviteForm.email.trim().toLowerCase(),
        roleKey: inviteForm.roleKey,
      });
      toast.success('Invitación enviada.');
      setInviteOpen(false);
      setInviteForm({ email: '', roleKey: 'collector' });
      await queryClient.invalidateQueries({ queryKey: ['org-members'] });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const openCreate = () => {
    setCreateForm({ fullName: '', email: '', roleKey: 'collector' });
    setCreatedAccount(null);
    setCopied(null);
    setCreateOpen(true);
  };

  const closeCreate = () => {
    setCreateOpen(false);
    setCreatedAccount(null);
    setCopied(null);
  };

  const createMember = async () => {
    if (createForm.fullName.trim().length < 2) {
      toast.error('Ingresa el nombre completo del usuario.');
      return;
    }
    setSaving(true);
    try {
      const result = await api.post<{ member: CreatedAccount }>('/api/organizations/members', {
        fullName: createForm.fullName.trim(),
        email: createForm.email.trim() || undefined,
        roleKey: createForm.roleKey,
      });
      setCreatedAccount(result.member);
      await queryClient.invalidateQueries({ queryKey: ['org-members'] });
      await queryClient.invalidateQueries({ queryKey: ['org-current'] });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const copyCredential = async (value: string, field: 'email' | 'password' | 'all') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(field);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      toast.error('No se pudo copiar. Selecciona el texto y cópialo manualmente.');
    }
  };

  const openEditMember = (member: MemberItem) => {
    setEditMember(member);
    setMemberForm({
      fullName: member.fullName,
      email: member.email,
      password: '',
      roleKey: member.role,
      status: member.status === 'suspended' ? 'suspended' : 'active',
    });
  };

  const saveMember = async () => {
    if (!editMember) return;
    if (memberForm.fullName.trim().length < 2) {
      toast.error('Ingresa el nombre completo del usuario.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(memberForm.email.trim())) {
      toast.error('Ingresa un correo válido.');
      return;
    }
    const payload: { fullName: string; email: string; password?: string; roleKey?: string; status?: string } = {
      fullName: memberForm.fullName.trim(),
      email: memberForm.email.trim(),
    };
    // El propietario conserva su rol y estado; solo se editan sus datos.
    if (editMember.role !== 'owner') {
      payload.roleKey = memberForm.roleKey;
      payload.status = memberForm.status;
    }
    if (memberForm.password.trim()) payload.password = memberForm.password;

    setSaving(true);
    try {
      await api.patch(`/api/organizations/members/${editMember.memberId}`, payload);
      toast.success('Miembro actualizado.');
      setEditMember(null);
      await queryClient.invalidateQueries({ queryKey: ['org-members'] });
      await refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const removeMember = async () => {
    if (!memberToRemove) return;
    setSaving(true);
    try {
      await api.delete(`/api/organizations/members/${memberToRemove.memberId}`);
      toast.success('Miembro removido.');
      setMemberToRemove(null);
      await queryClient.invalidateQueries({ queryKey: ['org-members'] });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  /**
   * Activa o desactiva un permiso en un rol (Configuración → Roles y permisos).
   * La caché se actualiza al instante (optimista) para que la etiqueta cambie
   * sin parpadeo; si la API falla se revierte y se muestra el error. Se envía
   * la lista completa del rol para conservar los permisos de módulos fuera del plan.
   */
  const toggleRolePermission = async (role: RoleItem, permission: Permission) => {
    if (roleSaving) return;
    const current = role.permissions ?? [];
    // Mantiene la coherencia vista → acciones (ver `togglePermission`).
    const permissions = togglePermission(current, permission);

    const applyPermissions = (list: string[]) =>
      queryClient.setQueryData<MembersResponse>(['org-members'], (previous) =>
        previous
          ? {
              ...previous,
              roles: previous.roles.map((item) =>
                item.key === role.key ? { ...item, permissions: list } : item,
              ),
            }
          : previous,
      );

    applyPermissions(permissions);
    setRoleSaving(role.key);
    try {
      const result = await api.patch<{ ok: boolean; permissions: string[] }>(
        `/api/organizations/roles/${role.key}/permissions`,
        { permissions },
      );
      applyPermissions(result.permissions ?? permissions);
    } catch (error) {
      applyPermissions(current);
      toast.error(errorMessage(error));
    } finally {
      setRoleSaving(null);
    }
  };

  if (orgQuery.isLoading) return <LoadingBlock label="Cargando configuración…" />;
  if (orgQuery.isError || !orgQuery.data?.organization) {
    return (
      <div className="alert alert-danger">
        <span>{errorMessage(orgQuery.error)}</span>
      </div>
    );
  }

  const org = orgQuery.data.organization;
  const plan = orgQuery.data.plan;
  const activeModules = membersQuery.data?.modules ?? [];
  const canEditRoles = hasPermission(PERMISSIONS.membersUpdate);
  // Solo se muestran los permisos de módulos incluidos en el plan activo.
  const planPermissionGroups = PERMISSION_GROUPS.filter((group) => activeModules.includes(group.moduleKey));
  const planPermissionKeys: string[] = planPermissionGroups.flatMap((group) =>
    group.permissions.map((permission) => permission.key),
  );
  const orderedRoles = [...(membersQuery.data?.roles ?? [])].sort(
    (a, b) => ROLE_ORDER.indexOf(a.key) - ROLE_ORDER.indexOf(b.key),
  );
  // Cuántos miembros hay en cada rol (para mostrarlo en la cabecera de la tarjeta).
  const roleUserCounts = new Map<string, number>();
  for (const member of membersQuery.data?.items ?? []) {
    roleUserCounts.set(member.role, (roleUserCounts.get(member.role) ?? 0) + 1);
  }
  const selectedTemplate = ROLE_TEMPLATES.find((role) => role.key === createForm.roleKey) ?? ROLE_TEMPLATES[0];

  return (
    <>
      <div className="toolbar">
        <div className="tabs" role="tablist">
          <button type="button" role="tab" className="tab" aria-selected={tab === 'business'} onClick={() => setTab('business')}>
            Negocio
          </button>
          {hasPermission(PERMISSIONS.membersRead) && (
            <button type="button" role="tab" className="tab" aria-selected={tab === 'team'} onClick={() => setTab('team')}>
              Equipo
            </button>
          )}
          {hasPermission(PERMISSIONS.membersRead) && (
            <button type="button" role="tab" className="tab" aria-selected={tab === 'roles'} onClick={() => setTab('roles')}>
              Roles y permisos
            </button>
          )}
          {hasPermission(PERMISSIONS.auditRead) && (
            <button type="button" role="tab" className="tab" aria-selected={tab === 'audit'} onClick={() => setTab('audit')}>
              Auditoría
            </button>
          )}
          <button type="button" role="tab" className="tab" aria-selected={tab === 'appearance'} onClick={() => setTab('appearance')}>
            Apariencia
          </button>
        </div>
      </div>

      {tab === 'business' && (
        <form className="detail-grid" onSubmit={saveBusiness}>
          <section className="card">
            <div className="card-header">
              <div>
                <div className="card-title">Datos del negocio</div>
                <div className="card-subtitle">Identificador: {org.slug}</div>
              </div>
              <Badge tone="accent">
                Plan {orgQuery.data.plan ? planDisplayName(orgQuery.data.plan) : orgQuery.data.limits.planKey}
              </Badge>
            </div>

            <div className="stack">
              <div className="org-logo-field">
                <span className={`avatar avatar-lg org-logo-preview${org.logoUrl ? ' has-logo' : ''}`}>
                  {org.logoUrl ? <img src={org.logoUrl} alt="Logo del negocio" /> : initials(org.name)}
                </span>
                <div className="org-logo-copy">
                  <span className="org-logo-title">
                    <strong>Logo del negocio</strong>
                    <FieldHint
                      label="Logo del negocio"
                      text="JPG, PNG o WEBP. Se comprime automáticamente antes de guardar."
                    />
                  </span>
                </div>
                <div className="org-logo-actions">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    onChange={uploadLogo}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon={<Upload size={14} />}
                    loading={logoUploading}
                    disabled={!hasPermission(PERMISSIONS.orgSettings)}
                    onClick={() => logoInputRef.current?.click()}
                  >
                    {org.logoUrl ? 'Cambiar logo' : 'Subir logo'}
                  </Button>
                  {org.logoUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      icon={<Trash2 size={14} />}
                      disabled={logoUploading || !hasPermission(PERMISSIONS.orgSettings)}
                      onClick={() => setLogoRemoveOpen(true)}
                    >
                      Quitar
                    </Button>
                  )}
                </div>
              </div>

              <div className="field-grid-2">
                <Input
                  label="Nombre del negocio"
                  value={businessForm.name}
                  onChange={(event) => setBusinessForm({ ...businessForm, name: event.target.value })}
                  required
                />
                <Select
                  label="Moneda principal"
                  value={businessForm.currency}
                  onChange={(event) => setBusinessForm({ ...businessForm, currency: event.target.value })}
                  options={[
                    { value: 'NIO', label: 'Córdobas' },
                    { value: 'USD', label: 'Dólares' },
                  ]}
                  hint="Los reportes nunca suman monedas distintas."
                />
                <Select
                  label="Zona horaria"
                  value={businessForm.timezone}
                  onChange={(event) => setBusinessForm({ ...businessForm, timezone: event.target.value })}
                  options={timezones.map((zone) => ({ value: zone, label: timezoneLabels[zone] ?? zone }))}
                />
                <Select
                  label="Formato de fecha"
                  value={businessForm.dateFormat}
                  onChange={(event) => setBusinessForm({ ...businessForm, dateFormat: event.target.value })}
                  options={[
                    { value: 'dd/MM/yyyy', label: 'Día/Mes/Año (31/12/2026)' },
                    { value: 'MM/dd/yyyy', label: 'Mes/Día/Año (12/31/2026)' },
                    { value: 'yyyy-MM-dd', label: 'Año-Mes-Día (2026-12-31)' },
                  ]}
                  hint="Se aplica a las fechas que se muestran en toda la aplicación."
                />
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <div className="card-title">Políticas de cobro</div>
                <div className="card-subtitle">Valores por defecto para nuevos préstamos.</div>
              </div>
            </div>

            <div className="stack">
              <div className="field-grid-2">
                <Input
                  label="Mora diaria por defecto"
                  inputMode="decimal"
                  suffix="%"
                  value={(businessForm.defaultLateFeeDailyBps / 100).toFixed(2)}
                  onChange={(event) =>
                    setBusinessForm({
                      ...businessForm,
                      defaultLateFeeDailyBps: Math.round((Number.parseFloat(event.target.value.replace(',', '.')) || 0) * 100),
                    })
                  }
                />
                <Input
                  label="Días de gracia"
                  type="number"
                  min={0}
                  max={120}
                  value={businessForm.defaultGraceDays}
                  onChange={(event) => setBusinessForm({ ...businessForm, defaultGraceDays: Number(event.target.value) || 0 })}
                />
                <Input
                  label="Recordatorios (días antes)"
                  type="number"
                  min={0}
                  max={30}
                  value={businessForm.reminderDaysBeforeDue}
                  onChange={(event) =>
                    setBusinessForm({ ...businessForm, reminderDaysBeforeDue: Number(event.target.value) || 0 })
                  }
                  hint="Avisa al equipo con estos días de anticipación al vencimiento (0 = el mismo día)."
                />
                <Select
                  label="Orden de aplicación de pagos"
                  value={businessForm.allocationOrder}
                  onChange={(event) => setBusinessForm({ ...businessForm, allocationOrder: event.target.value })}
                  options={allocationPresets}
                  hint="Afecta cómo se distribuye cada pago entre los componentes de la cuota."
                />
                <div className="field">
                  <span className="field-label">Métodos de pago habilitados</span>
                  <div className="row" style={{ gap: '0.85rem', flexWrap: 'wrap' }}>
                    {[
                      { value: 'cash', label: 'Efectivo' },
                      { value: 'transfer', label: 'Transferencia' },
                      { value: 'card', label: 'Tarjeta' },
                      { value: 'other', label: 'Otro' },
                    ].map((method) => (
                      <Checkbox
                        key={method.value}
                        label={method.label}
                        checked={businessForm.paymentMethods.includes(method.value)}
                        onChange={(event) =>
                          setBusinessForm({
                            ...businessForm,
                            paymentMethods: event.target.checked
                              ? [...businessForm.paymentMethods, method.value]
                              : businessForm.paymentMethods.filter((item) => item !== method.value),
                          })
                        }
                      />
                    ))}
                  </div>
                </div>
              </div>

              <Button type="submit" variant="primary" loading={saving} disabled={!hasPermission(PERMISSIONS.orgSettings)}>
                Guardar configuración
              </Button>
            </div>
          </section>
        </form>
      )}

      {tab === 'appearance' && (
        <div className="stack">
          <section className="card">
            <div className="card-header">
              <div>
                <div className="card-title">Tema visual</div>
                <div className="card-subtitle">
                  Elige el aspecto de Credibas; se guarda solo en este navegador.
                </div>
              </div>
            </div>

            <div className="stack">
              <div className="badge-row appearance-options">
                {THEME_OPTIONS.map((option) => (
                  <Button
                    key={option.mode}
                    variant={mode === option.mode ? 'primary' : 'secondary'}
                    icon={option.mode === 'gold' ? <Sparkles size={15} /> : undefined}
                    onClick={() => setMode(option.mode)}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>

              <div className="panel appearance-preview">
                <div className="theme-swatches">
                  {themePreview.colors.map((color) => (
                    <span key={color} className="theme-swatch" style={{ background: color }} />
                  ))}
                  <span className="text-xs text-muted">{themePreview.palette}</span>
                </div>
                <p className="field-hint">{themePreview.note}</p>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <div className="card-title">Barra lateral</div>
                <div className="card-subtitle">
                  En escritorio puedes mantenerla fija (como ahora) o usarla como menú hamburguesa para ganar ancho.
                </div>
              </div>
            </div>

            <div className="stack">
              <div className="badge-row appearance-options">
                <Button
                  variant={sidebarMode === 'fixed' ? 'primary' : 'secondary'}
                  onClick={() => setSidebarMode('fixed')}
                >
                  Fija en escritorio
                </Button>
                <Button
                  variant={sidebarMode === 'hamburger' ? 'primary' : 'secondary'}
                  onClick={() => setSidebarMode('hamburger')}
                >
                  Menú hamburguesa
                </Button>
              </div>
              <p className="field-hint">
                Con «Menú hamburguesa» la navegación se abre desde el botón ☰ de la barra superior. En pantallas
                pequeñas siempre funciona así. La preferencia se guarda solo en este navegador.
              </p>
            </div>
          </section>
        </div>
      )}

      {tab === 'team' && (
        <section className="card card-table card-table--fill">
          <div className="card-header">
            <div>
              <div className="card-title">Equipo</div>
              <div className="card-subtitle">
                {plural(membersQuery.data?.usage.members ?? 0, 'miembro')} · límite del plan{' '}
                {orgQuery.data.limits.limits.users ?? '—'}
              </div>
            </div>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              {hasPermission(PERMISSIONS.membersInvite) && (
                <>
                  <Button variant="primary" size="sm" icon={<UserPlus size={14} />} onClick={openCreate}>
                    Crear usuario
                  </Button>
                  <Button variant="secondary" size="sm" icon={<Plus size={14} />} onClick={() => setInviteOpen(true)}>
                    Invitar por correo
                  </Button>
                </>
              )}
              {/* Último en la fila: el menú se alinea a la derecha y no sale de la tarjeta. */}
              <ColumnSelector
                size="sm"
                columns={MEMBER_COLUMNS}
                hidden={hiddenMemberColumns}
                onToggle={toggleMemberColumn}
                onReset={resetMemberColumns}
              />
            </div>
          </div>

          {membersQuery.isLoading ? (
            <LoadingBlock />
          ) : (membersQuery.data?.items.length ?? 0) === 0 ? (
            <EmptyState icon={<Users size={20} />} title="Sin miembros" description="Invita a tu equipo para colaborar." />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    {showMemberColumn('member') && <th>Miembro</th>}
                    {showMemberColumn('email') && <th>Correo</th>}
                    {showMemberColumn('role') && <th>Rol</th>}
                    {showMemberColumn('status') && <th className="cell-center">Estado</th>}
                    {showMemberColumn('lastLogin') && <th>Último acceso</th>}
                    <th className="cell-center">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {membersPage.pageItems.map((member) => (
                    <tr key={member.memberId}>
                      {showMemberColumn('member') && <td className="cell-strong">{member.fullName}</td>}
                      {showMemberColumn('email') && <td>{member.email}</td>}
                      {showMemberColumn('role') && (
                        <td>
                          <Badge tone={member.role === 'owner' ? 'accent' : 'neutral'}>{member.roleName}</Badge>
                        </td>
                      )}
                      {showMemberColumn('status') && (
                        <td className="cell-center">
                          <StatusBadge map={memberStatus} value={member.status} />
                        </td>
                      )}
                      {showMemberColumn('lastLogin') && (
                        <td className="text-xs">{member.lastLoginAt ? relativeTime(member.lastLoginAt) : 'Nunca'}</td>
                      )}
                      <td className="cell-actions">
                        <div className="row" style={{ gap: '0.45rem', justifyContent: 'center' }}>
                          {hasPermission(PERMISSIONS.membersUpdate) && (
                            <button
                              type="button"
                              className="icon-button"
                              onClick={() => openEditMember(member)}
                              aria-label={`Editar ${member.fullName}`}
                              title="Editar"
                            >
                              <Pencil size={15} />
                            </button>
                          )}
                          {hasPermission(PERMISSIONS.membersRemove) && member.role !== 'owner' && (
                            <button
                              type="button"
                              className="icon-button icon-button-danger"
                              onClick={() => setMemberToRemove(member)}
                              aria-label={`Remover ${member.fullName}`}
                              title="Remover"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pagination
                page={membersPage.page}
                totalPages={membersPage.totalPages}
                total={membersPage.total}
                pageSize={membersPage.pageSize}
                onPageChange={membersPage.setPage}
                onPageSizeChange={membersPage.setPageSize}
                itemLabel="miembros"
              />
            </div>
          )}

          {(membersQuery.data?.invitations.length ?? 0) > 0 && (
            <div style={{ marginTop: 'var(--space-4)' }}>
              <div className="sidebar-section" style={{ padding: 0 }}>
                Invitaciones pendientes
              </div>
              <div className="dash-list">
                {membersQuery.data?.invitations.map((invitation) => (
                  <div key={invitation.id} className="dash-row">
                    <div className="dash-row-main">
                      <strong>{invitation.email}</strong>
                      <span>
                        {invitation.roleName} · expira {dateTime(invitation.expiresAt)}
                      </span>
                    </div>
                    <Badge tone="warning">Pendiente</Badge>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {tab === 'roles' &&
        (membersQuery.isLoading ? (
          <LoadingBlock label="Cargando roles y permisos…" />
        ) : (
          <div className="stack">
            <section className="card">
              <div className="card-header">
                <div className="card-title">
                  Plan del negocio
                  <FieldHint
                    label="Plan del negocio"
                    text={`El plan decide qué módulos se abren; el rol decide qué puede hacer cada usuario dentro de ellos.${
                      plan && planDisplayName(plan) === 'Personalizado'
                        ? ` Plan personalizado del catálogo: ${plan.name}.`
                        : ''
                    }`}
                  />
                </div>
                <Badge tone="accent">Plan {planDisplayName(plan)}</Badge>
              </div>

              <div className="summary-strip summary-strip--plain summary-strip--compact">
                <div className="stat">
                  <span className="stat-label">Estado del plan</span>
                  <Badge tone={subscriptionStatus[plan?.status ?? '']?.tone ?? 'neutral'} dot>
                    {subscriptionStatus[plan?.status ?? '']?.label ?? 'Sin plan'}
                  </Badge>
                </div>
                <div className="stat">
                  <span className="stat-label">Usuarios</span>
                  <strong className="stat-value">
                    {membersQuery.data?.usage.members ?? 0} de {formatPlanLimit('users', orgQuery.data.limits.limits.users)}
                  </strong>
                </div>
                <div className="stat">
                  <span className="stat-label">Cobradores</span>
                  <strong className="stat-value">
                    {membersQuery.data?.usage.collectors ?? 0} de{' '}
                    {formatPlanLimit('collectors', orgQuery.data.limits.limits.collectors)}
                  </strong>
                </div>
                <div className="stat">
                  <span className="stat-label">Clientes</span>
                  <strong className="stat-value">
                    {membersQuery.data?.usage.clients ?? 0} de {formatPlanLimit('clients', orgQuery.data.limits.limits.clients)}
                  </strong>
                </div>
                <div className="stat stat--wide">
                  <span className="stat-label">Módulos</span>
                  <div className="badge-row">
                    {activeModules.length === 0 ? (
                      <Badge tone="warning">Sin módulos activos</Badge>
                    ) : (
                      activeModules.map((moduleKey) => (
                        <Badge key={moduleKey} tone="success">
                          {MODULE_LABELS[moduleKey] ?? moduleKey}
                        </Badge>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <div>
                  <div className="card-title">Roles y permisos</div>
                  <div className="card-subtitle">
                    Haz clic en un permiso para activarlo o desactivarlo en el rol. El propietario siempre conserva
                    todos.
                    {!canEditRoles && ' Solo lectura: tu rol no puede editar permisos.'}
                  </div>
                </div>
              </div>

              <div className="roles-grid">
                {orderedRoles.map((role) => {
                  const rolePermissions = role.permissions ?? [];
                  const userCount = roleUserCounts.get(role.key) ?? 0;
                  const locked = !canEditRoles || role.key === 'owner' || role.key === activeMembership?.role;
                  return (
                    <article key={role.key} className="card card-table role-card">
                      <div className="role-card-head">
                        <div className="role-card-title">
                          <span className="role-card-name">{role.name}</span>
                          {role.description && <span className="role-card-desc">{role.description}</span>}
                        </div>
                        <div className="badge-row">
                          <Badge tone="neutral">{userCount === 1 ? '1 usuario' : `${userCount} usuarios`}</Badge>
                          <Badge tone={role.key === 'owner' ? 'accent' : 'neutral'}>
                            {rolePermissions.filter((key) => planPermissionKeys.includes(key)).length} de{' '}
                            {planPermissionKeys.length}
                          </Badge>
                        </div>
                      </div>

                      <div className="table-wrap">
                        <table className="table permission-table">
                          <thead>
                            <tr>
                              <th scope="col">Módulo</th>
                              <th scope="col">Permisos</th>
                            </tr>
                          </thead>
                          <tbody>
                            {planPermissionGroups.map((group) => (
                              <tr key={group.key}>
                                <th scope="row">{group.label}</th>
                                <td>
                                  <div className="permission-list">
                                    {group.permissions.map((permission) => {
                                      const checked = rolePermissions.includes(permission.key);
                                      return (
                                        <label key={permission.key} className="check-item">
                                          <input
                                            type="checkbox"
                                            className="visually-hidden"
                                            checked={checked}
                                            disabled={locked}
                                            onChange={() => toggleRolePermission(role, permission.key)}
                                          />
                                          <span>{permission.label}</span>
                                        </label>
                                      );
                                    })}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          </div>
        ))}

      {tab === 'audit' && (
        <section className="card card-table card-table--fill">
          <div className="card-header">
            <div>
              <div className="card-title">Registro de auditoría</div>
              <div className="card-subtitle">Quién hizo qué y cuándo.</div>
            </div>
          </div>

          {auditQuery.isLoading ? (
            <LoadingBlock />
          ) : (auditQuery.data?.items.length ?? 0) === 0 ? (
            <EmptyState icon={<History size={20} />} title="Sin registros" description="Las acciones importantes aparecerán aquí." />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Acción</th>
                    <th>Elemento</th>
                    <th>Realizado por</th>
                    <th>Fecha</th>
                  </tr>
                </thead>
                <tbody>
                  {auditQuery.data?.items.map((entry) => (
                    <tr key={entry.id}>
                      <td className="cell-strong">{auditActionLabel(entry.action)}</td>
                      <td>{auditEntityLabel(entry.entityType)}</td>
                      <td>{entry.actorName ?? 'Sistema'}</td>
                      <td className="text-xs">{dateTime(entry.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pagination
                page={auditQuery.data?.page ?? 1}
                totalPages={auditQuery.data?.totalPages ?? 1}
                total={auditQuery.data?.total ?? 0}
                pageSize={AUDIT_PAGE_SIZE}
                onPageChange={setAuditPage}
                itemLabel="registros"
              />
            </div>
          )}
        </section>
      )}

      <Modal
        open={createOpen}
        onClose={closeCreate}
        title={createdAccount ? 'Cuenta creada' : 'Crear usuario'}
        subtitle={
          createdAccount
            ? 'Comparte estas credenciales con la persona; la contraseña no se volverá a mostrar.'
            : 'El rol define los módulos y permisos. Si no indicas correo, Credibas lo genera con el nombre.'
        }
        footer={
          createdAccount ? (
            <>
              <Button variant="ghost" onClick={closeCreate}>
                Listo
              </Button>
              <Button
                variant="primary"
                icon={copied === 'all' ? <Check size={15} /> : <Copy size={15} />}
                aria-label="Copiar credenciales"
                onClick={() =>
                  copyCredential(
                    `${createdAccount.fullName}\nCorreo: ${createdAccount.email}\nContraseña temporal: ${createdAccount.temporaryPassword}\nRol: ${createdAccount.roleName}`,
                    'all',
                  )
                }
              >
                Copiar todo
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={closeCreate}>
                Cancelar
              </Button>
              <Button variant="primary" onClick={createMember} loading={saving} icon={<UserPlus size={15} />}>
                Crear usuario
              </Button>
            </>
          )
        }
      >
        {createdAccount ? (
          <div className="stack">
            <div className="alert alert-accent">
              <ShieldCheck size={16} />
              <span>
                {createdAccount.fullName} ya tiene acceso como {createdAccount.roleName}. Puede iniciar sesión de
                inmediato.
              </span>
            </div>

            <div className="panel" style={{ display: 'grid', gap: '0.75rem' }}>
              <div className="row" style={{ justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                <div style={{ display: 'grid', minWidth: 0 }}>
                  <span className="field-label">Correo para iniciar sesión</span>
                  <strong className="text-sm" style={{ overflowWrap: 'anywhere' }}>{createdAccount.email}</strong>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={copied === 'email' ? <Check size={14} /> : <Copy size={14} />}
                  aria-label="Copiar correo"
                  onClick={() => copyCredential(createdAccount.email, 'email')}
                >
                  Copiar
                </Button>
              </div>

              <div className="row" style={{ justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                <div style={{ display: 'grid', minWidth: 0 }}>
                  <span className="field-label">Contraseña temporal</span>
                  <strong className="text-sm" style={{ fontFamily: 'var(--font-mono, monospace)' }}>
                    {createdAccount.temporaryPassword}
                  </strong>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={copied === 'password' ? <Check size={14} /> : <KeyRound size={14} />}
                  aria-label="Copiar contraseña"
                  onClick={() => copyCredential(createdAccount.temporaryPassword, 'password')}
                >
                  Copiar
                </Button>
              </div>
            </div>

            <p className="field-hint">
              {createdAccount.generatedEmail
                ? 'El correo es interno de Credibas (@credibas.nic): sirve para iniciar sesión y no recibe mensajes.'
                : 'La contraseña se muestra una sola vez. Guárdala antes de cerrar este cuadro.'}
            </p>
          </div>
        ) : (
          <div className="stack">
            <Input
              label="Nombre completo"
              value={createForm.fullName}
              onChange={(event) => setCreateForm({ ...createForm, fullName: event.target.value })}
              placeholder="Edgard Téllez"
              required
            />
            <Select
              label="Rol"
              value={createForm.roleKey}
              onChange={(event) => setCreateForm({ ...createForm, roleKey: event.target.value })}
              options={ROLE_TEMPLATES.filter((role) => ASSIGNABLE_ROLE_KEYS.includes(role.key)).map((role) => ({
                value: role.key,
                label: role.name,
              }))}
              hint={selectedTemplate?.description}
            />
            <div className="badge-row">
              {selectedTemplate &&
                roleModuleKeys(selectedTemplate.key).map((moduleKey) => (
                  <Badge key={moduleKey} tone={activeModules.includes(moduleKey) ? 'success' : 'neutral'}>
                    {MODULE_LABELS[moduleKey] ?? moduleKey}
                    {activeModules.includes(moduleKey) ? '' : ' · no incluido en el plan'}
                  </Badge>
                ))}
            </div>
            <Input
              label="Correo (opcional)"
              type="email"
              value={createForm.email}
              onChange={(event) => setCreateForm({ ...createForm, email: event.target.value })}
              placeholder="edgardtellez@credibas.nic"
              hint="Si lo dejas vacío, se genera con el nombre del usuario. Si escribes uno real, comparte la contraseña por un medio seguro."
            />
            <div className="alert">
              <ShieldCheck size={15} />
              <span>Solo puedes crear roles con permisos iguales o menores a los tuyos.</span>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invitar colaborador"
        subtitle="Recibirá un correo con un enlace de un solo uso."
        footer={
          <>
            <Button variant="ghost" onClick={() => setInviteOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={invite} loading={saving} icon={<Plus size={15} />}>
              Enviar invitación
            </Button>
          </>
        }
      >
        <div className="stack">
          <Input
            label="Correo"
            type="email"
            required
            value={inviteForm.email}
            onChange={(event) => setInviteForm({ ...inviteForm, email: event.target.value })}
            placeholder="colaborador@correo.com"
          />
          <Select
            label="Rol"
            value={inviteForm.roleKey}
            onChange={(event) => setInviteForm({ ...inviteForm, roleKey: event.target.value })}
            options={[
              { value: 'admin', label: 'Administrador' },
              { value: 'supervisor', label: 'Supervisor' },
              { value: 'collector', label: 'Cobrador' },
              { value: 'viewer', label: 'Consulta' },
            ]}
          />
          <div className="alert">
            <ShieldCheck size={15} />
            <span>El rol define exactamente qué puede ver y hacer dentro del negocio.</span>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(memberToRemove)}
        onClose={() => setMemberToRemove(null)}
        title="Remover miembro"
        subtitle={memberToRemove?.fullName}
        footer={
          <>
            <Button variant="ghost" onClick={() => setMemberToRemove(null)}>
              Cancelar
            </Button>
            <Button variant="danger" onClick={removeMember} loading={saving}>
              Remover
            </Button>
          </>
        }
      >
        <p className="text-muted text-sm">
          El miembro perderá acceso a este negocio. Sus registros históricos se conservan.
        </p>
      </Modal>

      <Modal
        open={logoRemoveOpen}
        onClose={() => setLogoRemoveOpen(false)}
        title="Quitar logo"
        subtitle={org.name}
        footer={
          <>
            <Button variant="ghost" onClick={() => setLogoRemoveOpen(false)}>
              Cancelar
            </Button>
            <Button variant="danger" icon={<Trash2 size={14} />} onClick={removeLogo} loading={logoUploading}>
              Quitar logo
            </Button>
          </>
        }
      >
        <p className="text-muted text-sm">
          El logo se quitará de este negocio y en su lugar se mostrarán las iniciales. Puedes subir otro cuando
          quieras.
        </p>
      </Modal>

      <Modal
        open={Boolean(editMember)}
        onClose={() => setEditMember(null)}
        title="Editar miembro"
        subtitle={editMember?.fullName}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditMember(null)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={saveMember} loading={saving}>
              Guardar cambios
            </Button>
          </>
        }
      >
        {editMember && (
          <div className="stack">
            <div className="field-grid-2">
              <Input
                label="Nombre completo"
                value={memberForm.fullName}
                onChange={(event) => setMemberForm({ ...memberForm, fullName: event.target.value })}
                required
              />
              <Input
                label="Correo electrónico"
                type="email"
                value={memberForm.email}
                onChange={(event) => setMemberForm({ ...memberForm, email: event.target.value })}
                required
                hint="Con este correo inicia sesión el miembro."
              />
              <Select
                label="Rol"
                value={memberForm.roleKey}
                onChange={(event) => setMemberForm({ ...memberForm, roleKey: event.target.value })}
                disabled={editMember.role === 'owner'}
                options={[
                  ...(editMember.role === 'owner' ? [{ value: 'owner', label: roleLabel.owner ?? 'owner' }] : []),
                  ...EDITABLE_ROLES.map((role) => ({ value: role, label: roleLabel[role] ?? role })),
                ]}
                hint={
                  editMember.role === 'owner'
                    ? 'El propietario conserva su rol.'
                    : 'El rol define los permisos dentro del negocio.'
                }
              />
              <Select
                label="Estado"
                value={memberForm.status}
                onChange={(event) => setMemberForm({ ...memberForm, status: event.target.value })}
                disabled={editMember.role === 'owner'}
                options={[
                  { value: 'active', label: 'Activo' },
                  { value: 'suspended', label: 'Suspendido' },
                ]}
                hint={
                  editMember.role === 'owner'
                    ? 'El propietario no se puede suspender.'
                    : 'Un miembro suspendido no puede iniciar sesión.'
                }
              />
            </div>
            <PasswordInput
              label="Nueva contraseña"
              value={memberForm.password}
              onChange={(event) => setMemberForm({ ...memberForm, password: event.target.value })}
              placeholder="Dejar vacío para no cambiarla"
              autoComplete="new-password"
              hint="Opcional: mínimo 8 caracteres, con al menos una letra y un número."
            />
          </div>
        )}
      </Modal>
    </>
  );
}

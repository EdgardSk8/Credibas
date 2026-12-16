import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Copy,
  CreditCard,
  History,
  KeyRound,
  Palette,
  Plus,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Checkbox, Input, Select } from '../../components/ui/Field';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, LoadingBlock } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { usePagination } from '../../hooks/usePagination';
import { api, errorMessage } from '../../lib/api';
import { dateTime, initials, relativeTime, plural } from '../../lib/format';
import { prepareLogo } from '../../lib/images';
import { roleLabel, subscriptionStatus } from '../../lib/status';
import { useAuth } from '../../hooks/useAuth';
import { useTheme, type ThemeMode } from '../../hooks/useTheme';
import { useToast } from '../../components/ui/Toasts';
import {
  ASSIGNABLE_ROLE_KEYS,
  MODULE_LABELS,
  PERMISSIONS,
  PERMISSION_GROUP_LABELS,
  PERMISSION_LABELS,
  ROLE_TEMPLATES,
  permissionGroup,
  roleModuleKeys,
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
  roles: Array<{ id: string; key: string; name: string; description: string | null; isSystem: number }>;
  usage: { members: number; clients: number; activeLoans: number; collectors: number; storageBytes: number };
  modules: string[];
  plan: PlanInfo | null;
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

function formatLimit(metric: string, value: number | undefined): string {
  if (value === undefined) return '—';
  if (value < 0) return 'Ilimitado';
  if (metric === 'storage_mb') return value >= 1024 ? `${Math.round(value / 1024)} GB` : `${value} MB`;
  return value.toLocaleString('es-NI');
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

const themePreviews: Record<ThemeMode, { colors: string[]; palette: string; note: string }> = {
  gold: {
    colors: ['#D4AF37', '#17211F', '#F2F6EF'],
    palette: '#D4AF37 · #17211F · fondo #F2F6EF',
    note: 'El modo Claro usa la paleta dorada de la marca sobre un fondo claro verdoso. Se guarda solo en este navegador y no cambia datos del negocio.',
  },
  green: {
    colors: ['#35D6A0', '#16211F', '#1B2725'],
    palette: '#35D6A0 · #16211F · superficie #1B2725',
    note: 'El modo Verde usa el tono verde de Credibas (#35D6A0) sobre fondo #16211F y superficies #1B2725. Se guarda solo en este navegador y no cambia datos del negocio.',
  },
  gray: {
    colors: ['#D4AF37', '#18181B', '#27272A'],
    palette: '#D4AF37 · #18181B · superficie #27272A',
    note: 'El modo Oscuro (gris) usa superficies grises neutras (#18181B / #27272A) con el acento dorado base de Credibas (#D4AF37). Se guarda solo en este navegador y no cambia datos del negocio.',
  },
};

export function SettingsPage() {
  const { hasPermission, refresh } = useAuth();
  const { mode, setMode } = useTheme();
  const themePreview = themePreviews[mode];
  const queryClient = useQueryClient();
  const toast = useToast();

  const [tab, setTab] = useState<Tab>('business');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ fullName: '', email: '', roleKey: 'collector' });
  const [createdAccount, setCreatedAccount] = useState<CreatedAccount | null>(null);
  const [copied, setCopied] = useState<'email' | 'password' | 'all' | null>(null);
  const [saving, setSaving] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);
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
    queryKey: ['org-audit'],
    queryFn: () => api.get<AuditResponse>('/api/organizations/audit?page=1&pageSize=40'),
    enabled: tab === 'audit' && hasPermission(PERMISSIONS.auditRead),
  });

  const membersPage = usePagination(membersQuery.data?.items ?? []);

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

  const changeRole = async (member: MemberItem, roleKey: string) => {
    try {
      await api.patch(`/api/organizations/members/${member.memberId}`, { roleKey });
      toast.success('Rol actualizado.');
      await queryClient.invalidateQueries({ queryKey: ['org-members'] });
      await refresh();
    } catch (error) {
      toast.error(errorMessage(error));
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
              <ShieldCheck size={13} />
              Roles y permisos
            </button>
          )}
          {hasPermission(PERMISSIONS.auditRead) && (
            <button type="button" role="tab" className="tab" aria-selected={tab === 'audit'} onClick={() => setTab('audit')}>
              Auditoría
            </button>
          )}
          <button type="button" role="tab" className="tab" aria-selected={tab === 'appearance'} onClick={() => setTab('appearance')}>
            <Palette size={13} />
            Apariencia
          </button>
        </div>
        <Badge tone="accent">
          <ShieldCheck size={13} />
          Plan {orgQuery.data.plan ? planDisplayName(orgQuery.data.plan) : orgQuery.data.limits.planKey}
        </Badge>
      </div>

      {tab === 'business' && (
        <form className="detail-grid" onSubmit={saveBusiness}>
          <section className="card">
            <div className="card-header">
              <div>
                <div className="card-title">
                  <span className="icon-chip">
                    <Settings2 size={13} />
                  </span>
                  Datos del negocio
                </div>
                <div className="card-subtitle">Identificador: {org.slug}</div>
              </div>
            </div>

            <div className="stack">
              <div className="org-logo-field">
                <span className={`avatar avatar-lg org-logo-preview${org.logoUrl ? ' has-logo' : ''}`}>
                  {org.logoUrl ? <img src={org.logoUrl} alt="Logo del negocio" /> : initials(org.name)}
                </span>
                <div className="org-logo-copy">
                  <strong>Logo del negocio</strong>
                  <p className="field-hint">JPG, PNG o WEBP. Se comprime automáticamente antes de guardar.</p>
                  <div className="row" style={{ gap: '0.4rem', flexWrap: 'wrap' }}>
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
                        onClick={removeLogo}
                      >
                        Quitar
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              <Input
                label="Nombre del negocio"
                value={businessForm.name}
                onChange={(event) => setBusinessForm({ ...businessForm, name: event.target.value })}
                required
              />
              <div className="field-grid">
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
              </div>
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
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <div className="card-title">
                  <span className="icon-chip">
                    <SlidersHorizontal size={13} />
                  </span>
                  Políticas de cobro
                </div>
                <div className="card-subtitle">Valores por defecto para nuevos préstamos.</div>
              </div>
            </div>

            <div className="stack">
              <div className="field-grid">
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
              </div>

              <Select
                label="Orden de aplicación de pagos"
                value={businessForm.allocationOrder}
                onChange={(event) => setBusinessForm({ ...businessForm, allocationOrder: event.target.value })}
                options={allocationPresets}
                hint="Afecta cómo se distribuye cada pago entre los componentes de la cuota."
              />

              <div className="field">
                <span className="field-label">Métodos de pago habilitados</span>
                <div className="row" style={{ gap: '1rem', flexWrap: 'wrap' }}>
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

              <Button type="submit" variant="primary" loading={saving} disabled={!hasPermission(PERMISSIONS.orgSettings)}>
                Guardar configuración
              </Button>
            </div>
          </section>
        </form>
      )}

      {tab === 'appearance' && (
        <section className="card">
          <div className="card-header">
            <div>
              <div className="card-title">
                <span className="icon-chip">
                  <Palette size={13} />
                </span>
                Apariencia
              </div>
              <div className="card-subtitle">
                El tema claro con dorado es el predeterminado; Verde y Oscuro (gris) son opcionales.
              </div>
            </div>
          </div>

          <div className="stack">
            <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`btn ${mode === 'gold' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setMode('gold')}
              >
                <Sparkles size={15} />
                Claro (predeterminado)
              </button>
              <button
                type="button"
                className={`btn ${mode === 'green' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setMode('green')}
              >
                Verde
              </button>
              <button
                type="button"
                className={`btn ${mode === 'gray' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setMode('gray')}
              >
                Oscuro (gris)
              </button>
            </div>

            <div className="panel" style={{ display: 'grid', gap: '0.5rem' }}>
              <div className="row" style={{ gap: '0.6rem', flexWrap: 'wrap' }}>
                {themePreview.colors.map((color) => (
                  <span
                    key={color}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      background: color,
                      border: '1px solid var(--border-strong)',
                    }}
                  />
                ))}
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {themePreview.palette}
                </span>
              </div>
              <p className="field-hint">{themePreview.note}</p>
            </div>
          </div>
        </section>
      )}

      {tab === 'team' && (
        <section className="card">
          <div className="card-header">
            <div>
              <div className="card-title">
                <span className="icon-chip">
                  <Users size={13} />
                </span>
                Equipo
              </div>
              <div className="card-subtitle">
                {plural(membersQuery.data?.usage.members ?? 0, 'miembro')} · límite del plan{' '}
                {orgQuery.data.limits.limits.users ?? '—'}
              </div>
            </div>
            {hasPermission(PERMISSIONS.membersInvite) && (
              <div className="row" style={{ gap: 8 }}>
                <Button variant="primary" size="sm" icon={<UserPlus size={14} />} onClick={openCreate}>
                  Crear usuario
                </Button>
                <Button variant="secondary" size="sm" icon={<Plus size={14} />} onClick={() => setInviteOpen(true)}>
                  Invitar por correo
                </Button>
              </div>
            )}
          </div>

          {membersQuery.isLoading ? (
            <LoadingBlock />
          ) : (membersQuery.data?.items.length ?? 0) === 0 ? (
            <EmptyState icon={<Users size={20} />} title="Sin miembros" description="Invita a tu equipo para colaborar." />
          ) : (
            <div className="table-wrap" style={{ border: 0 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Miembro</th>
                    <th>Rol</th>
                    <th>Último acceso</th>
                    <th>Estado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {membersPage.pageItems.map((member) => (
                    <tr key={member.memberId}>
                      <td>
                        <div style={{ display: 'grid' }}>
                          <strong className="text-sm">{member.fullName}</strong>
                          <span className="text-2xs" style={{ color: 'var(--text-faint)' }}>{member.email}</span>
                        </div>
                      </td>
                      <td>
                        {hasPermission(PERMISSIONS.membersUpdate) && member.role !== 'owner' ? (
                          <select
                            className="select"
                            value={member.role}
                            onChange={(event) => changeRole(member, event.target.value)}
                            style={{ minHeight: 30, padding: '0.2rem 0.5rem', width: 150 }}
                          >
                            {['admin', 'supervisor', 'collector', 'viewer'].map((role) => (
                              <option key={role} value={role}>
                                {roleLabel[role]}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <Badge tone={member.role === 'owner' ? 'accent' : 'neutral'}>{member.roleName}</Badge>
                        )}
                      </td>
                      <td className="text-xs">{member.lastLoginAt ? relativeTime(member.lastLoginAt) : 'Nunca'}</td>
                      <td>
                        <Badge tone={member.status === 'active' ? 'success' : 'neutral'}>{member.status}</Badge>
                      </td>
                      <td className="cell-actions">
                        {hasPermission(PERMISSIONS.membersRemove) && member.role !== 'owner' && (
                          <button
                            type="button"
                            className="icon-button icon-button-danger"
                            onClick={() => setMemberToRemove(member)}
                            aria-label="Remover"
                            title="Remover"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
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
          <div className="detail-grid">
            <section className="card">
              <div className="card-header">
                <div>
                  <div className="card-title">
                    <span className="icon-chip">
                      <CreditCard size={13} />
                    </span>
                    Plan del negocio
                  </div>
                  <div className="card-subtitle">
                    El plan decide qué módulos se abren; el rol decide qué puede hacer cada usuario dentro de ellos.
                  </div>
                </div>
                <Badge tone="accent">Plan {planDisplayName(plan)}</Badge>
              </div>

              <div className="stack">
                <div className="field-grid">
                  <div className="panel" style={{ padding: '0.75rem' }}>
                    <span className="field-label">Estado del plan</span>
                    <Badge tone={subscriptionStatus[plan?.status ?? '']?.tone ?? 'neutral'} dot>
                      {subscriptionStatus[plan?.status ?? '']?.label ?? 'Sin plan'}
                    </Badge>
                  </div>
                  <div className="panel" style={{ padding: '0.75rem' }}>
                    <span className="field-label">Usuarios</span>
                    <strong className="text-sm">
                      {membersQuery.data?.usage.members ?? 0} de {formatLimit('users', orgQuery.data.limits.limits.users)}
                    </strong>
                  </div>
                  <div className="panel" style={{ padding: '0.75rem' }}>
                    <span className="field-label">Cobradores</span>
                    <strong className="text-sm">
                      {membersQuery.data?.usage.collectors ?? 0} de{' '}
                      {formatLimit('collectors', orgQuery.data.limits.limits.collectors)}
                    </strong>
                  </div>
                  <div className="panel" style={{ padding: '0.75rem' }}>
                    <span className="field-label">Clientes</span>
                    <strong className="text-sm">
                      {membersQuery.data?.usage.clients ?? 0} de {formatLimit('clients', orgQuery.data.limits.limits.clients)}
                    </strong>
                  </div>
                </div>

                <div className="field">
                  <span className="field-label">Módulos incluidos en el plan</span>
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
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

                {plan && planDisplayName(plan) === 'Personalizado' && (
                  <p className="field-hint">Plan personalizado del catálogo: {plan.name}.</p>
                )}
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <div>
                  <div className="card-title">
                    <span className="icon-chip">
                      <ShieldCheck size={13} />
                    </span>
                    Roles y permisos
                  </div>
                  <div className="card-subtitle">
                    Cada rol muestra solo los módulos y permisos que otorga; el plan puede dejar un módulo fuera.
                  </div>
                </div>
              </div>

              <div className="stack">
                {ROLE_TEMPLATES.map((role) => {
                  const groups = new Map<string, Permission[]>();
                  for (const permission of role.permissions) {
                    const group = permissionGroup(permission);
                    groups.set(group, [...(groups.get(group) ?? []), permission]);
                  }

                  return (
                    <div key={role.key} className="panel" style={{ display: 'grid', gap: '0.65rem' }}>
                      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                        <div>
                          <strong className="text-sm">{role.name}</strong>
                          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>{role.description}</div>
                        </div>
                        <div className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          {role.key === 'owner' && <Badge tone="accent">Propietario</Badge>}
                          <Badge tone="neutral">{role.permissions.length} permisos</Badge>
                        </div>
                      </div>

                      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        {roleModuleKeys(role.key).map((moduleKey) => {
                          const included = activeModules.includes(moduleKey);
                          return (
                            <Badge key={moduleKey} tone={included ? 'success' : 'neutral'}>
                              {MODULE_LABELS[moduleKey] ?? moduleKey}
                              {included ? '' : ' · no incluido en el plan'}
                            </Badge>
                          );
                        })}
                      </div>

                      <div style={{ display: 'grid', gap: 5 }}>
                        {[...groups.entries()].map(([group, permissions]) => (
                          <div key={group} className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                            <span className="text-2xs" style={{ fontWeight: 700, color: 'var(--text-faint)', minWidth: 78 }}>
                              {PERMISSION_GROUP_LABELS[group] ?? group}
                            </span>
                            {permissions.map((permission) => (
                              <Badge className="text-2xs" key={permission} tone="neutral">
                                {PERMISSION_LABELS[permission]}
                              </Badge>
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        ))}

      {tab === 'audit' && (
        <section className="card">
          <div className="card-header">
            <div>
              <div className="card-title">
                <span className="icon-chip">
                  <History size={13} />
                </span>
                Registro de auditoría
              </div>
              <div className="card-subtitle">Quién hizo qué y cuándo.</div>
            </div>
          </div>

          {auditQuery.isLoading ? (
            <LoadingBlock />
          ) : (auditQuery.data?.items.length ?? 0) === 0 ? (
            <EmptyState icon={<History size={20} />} title="Sin registros" description="Las acciones importantes aparecerán aquí." />
          ) : (
            <div className="dash-list">
              {auditQuery.data?.items.map((entry) => (
                <div key={entry.id} className="dash-row">
                  <div className="dash-row-main">
                    <strong>{entry.action}</strong>
                    <span>
                      {entry.entityType}
                      {entry.entityId ? ` · ${entry.entityId.slice(0, 12)}…` : ''}
                      {entry.actorName ? ` · ${entry.actorName}` : ''}
                    </span>
                  </div>
                  <span className="text-2xs" style={{ color: 'var(--text-faint)' }}>{dateTime(entry.createdAt)}</span>
                </div>
              ))}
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
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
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
    </>
  );
}

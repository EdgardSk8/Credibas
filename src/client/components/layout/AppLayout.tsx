import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LoanDetailContext, LoanDetailModal } from '../../modules/loans/LoanDetailModal';
import { NewLoanModal, NewLoanModalContext } from '../../modules/loans/NewLoanModal';
import { ClientDetailContext, ClientDetailModal } from '../../modules/clients/ClientDetailModal';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Users,
  Wallet,
  CalendarClock,
  BadgeDollarSign,
  ListChecks,
  Landmark,
  BarChart3,
  Settings,
  CreditCard,
  Calculator,
  Bell,
  LogOut,
  ChevronsUpDown,
  Menu,
  Shield,
  Check,
  KeyRound,
  Moon,
  Sparkles,
  Layers,
  History,
} from 'lucide-react';
import { Logo, LogoMark } from '../brand/Logo';
import { Button } from '../ui/Button';
import { Input } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { useToast } from '../ui/Toasts';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../hooks/useTheme';
import { api, errorMessage } from '../../lib/api';
import { initials, money, relativeTime } from '../../lib/format';
import { PERMISSIONS } from '@shared/rbac';

interface NotificationClientRef {
  id?: string;
  name: string;
  loan?: string;
  amountCents?: number;
  days?: number;
  oldestDue?: string;
}

interface NotificationData {
  date?: string;
  count?: number;
  clientCount?: number;
  amountCents?: number;
  asOfDate?: string;
  clients?: NotificationClientRef[];
  topClients?: NotificationClientRef[];
  clientId?: string;
  clientName?: string;
  clientIds?: string[];
}

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string | null;
  data: NotificationData | null;
  createdAt: string;
  readAt: string | null;
}

/** Al hacer clic en un aviso se abre el listado con el filtro correspondiente. */
function notificationTarget(item: NotificationItem): string {
  const data = item.data;
  if (item.type === 'overdue_digest') return '/app/clientes?overdue=1&search=';
  if (item.type === 'installment_reminder') {
    return data?.date ? `/app/clientes?dueFrom=${data.date}&dueTo=${data.date}&search=` : '/app/clientes';
  }
  if (item.type === 'billing_payment_approved') return '/app/suscripcion';
  const clientName = data?.clientName ?? data?.topClients?.[0]?.name ?? data?.clients?.[0]?.name;
  if (clientName) return `/app/clientes?search=${encodeURIComponent(clientName)}`;
  return '/app/clientes';
}

interface NotificationResponse {
  unread: number;
  items: NotificationItem[];
}

const pageTitles: Array<{ match: RegExp; title: string }> = [
  { match: /^\/app$/, title: 'Panel general' },
  { match: /^\/app\/clientes$/, title: 'Clientes' },
  { match: /^\/app\/prestamos\/nuevo$/, title: 'Nuevo préstamo' },
  { match: /^\/app\/prestamos$/, title: 'Préstamos' },
  { match: /^\/app\/simulador$/, title: 'Simulador de crédito' },
  { match: /^\/app\/cuotas$/, title: 'Cuotas' },
  { match: /^\/app\/pagos$/, title: 'Pagos' },
  { match: /^\/app\/cobros$/, title: 'Gestión de cobros' },
  { match: /^\/app\/caja\/historial$/, title: 'Historial de cajas' },
  { match: /^\/app\/caja$/, title: 'Caja' },
  { match: /^\/app\/reportes$/, title: 'Reportes' },
  { match: /^\/app\/configuracion$/, title: 'Configuración' },
  { match: /^\/app\/suscripcion$/, title: 'Suscripción' },
  { match: /^\/app\/planes$/, title: 'Planes' },
];

export function AppLayout() {
  const { me, activeMembership, hasPermission, logout, switchOrganization } = useAuth();
  const { isGold, toggle: toggleTheme, sidebarMode } = useTheme();
  const toast = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [orgMenuOpen, setOrgMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [passwordSaving, setPasswordSaving] = useState(false);
  const orgMenuRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSidebarOpen(false);
    setOrgMenuOpen(false);
    setUserMenuOpen(false);
    setNotificationsOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (orgMenuRef.current && !orgMenuRef.current.contains(target)) setOrgMenuOpen(false);
      if (userMenuRef.current && !userMenuRef.current.contains(target)) setUserMenuOpen(false);
      if (notificationsRef.current && !notificationsRef.current.contains(target)) setNotificationsOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const pageInfo = useMemo(() => {
    const found = pageTitles.find((item) => item.match.test(location.pathname));
    return found ?? { title: 'Credibas' };
  }, [location.pathname]);

  const fillLayout =
    /^\/app\/?$/.test(location.pathname) ||
    /^\/app\/(clientes|prestamos|cuotas|pagos|cobros)\/?$/.test(location.pathname);

  const notificationsQuery = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.get<NotificationResponse>('/api/notifications'),
    refetchInterval: 60_000,
  });

  const navSections = useMemo(
    () => [
      {
        label: 'Operación',
        items: [
          { to: '/app', label: 'Panel', icon: LayoutDashboard, permission: null, module: null, end: true },
          { to: '/app/clientes', label: 'Clientes', icon: Users, permission: PERMISSIONS.clientsRead, module: null },
          { to: '/app/prestamos', label: 'Préstamos', icon: Wallet, permission: PERMISSIONS.loansRead, module: null },
          { to: '/app/pagos', label: 'Pagos', icon: BadgeDollarSign, permission: PERMISSIONS.paymentsRead, module: null },
          { to: '/app/cobros', label: 'Cobros', icon: ListChecks, permission: PERMISSIONS.collectionsRead, module: 'collections' },
          { to: '/app/caja', label: 'Caja', icon: Landmark, permission: PERMISSIONS.cashRead, module: 'cash', end: true },
          { to: '/app/simulador', label: 'Simulador', icon: Calculator, permission: PERMISSIONS.loansRead, module: null },
          { to: '/app/reportes', label: 'Reportes', icon: BarChart3, permission: PERMISSIONS.reportsRead, module: 'reports' },
          { to: '/app/cuotas', label: 'Cuotas', icon: CalendarClock, permission: PERMISSIONS.loansRead, module: null },
          {
            to: '/app/caja/historial',
            label: 'Historial de cajas',
            icon: History,
            permission: PERMISSIONS.cashRead,
            module: 'cash',
          },
        ],
      },
      {
        label: 'Negocio',
        items: [
          { to: '/app/configuracion', label: 'Configuración', icon: Settings, permission: PERMISSIONS.orgRead, module: null },
          { to: '/app/suscripcion', label: 'Suscripción', icon: CreditCard, permission: PERMISSIONS.billingRead, module: null },
          { to: '/app/planes', label: 'Planes', icon: Layers, permission: PERMISSIONS.billingRead, module: null },
        ],
      },
    ],
    [],
  );

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handleSwitchOrg = async (orgId: string) => {
    await switchOrganization(orgId);
    setOrgMenuOpen(false);
    queryClient.clear();
  };

  const openPassword = () => {
    setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    setUserMenuOpen(false);
    setPasswordOpen(true);
  };

  const changePassword = async () => {
    if (
      passwordForm.newPassword.length < 8 ||
      !/[A-Za-z]/.test(passwordForm.newPassword) ||
      !/\d/.test(passwordForm.newPassword)
    ) {
      toast.error('La nueva contraseña debe tener al menos 8 caracteres, con una letra y un número.');
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      toast.error('Las contraseñas nuevas no coinciden.');
      return;
    }
    setPasswordSaving(true);
    try {
      await api.post('/api/auth/change-password', {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      toast.success('Contraseña actualizada. Las demás sesiones se cerraron.');
      setPasswordOpen(false);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setPasswordSaving(false);
    }
  };

  const unread = notificationsQuery.data?.unread ?? 0;
  const currency = activeMembership?.currency ?? 'NIO';

  const markAllRead = async () => {
    await api.post('/api/notifications/read-all');
    await queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  const markRead = async (item: NotificationItem) => {
    if (item.readAt) return;
    try {
      await api.post(`/api/notifications/${item.id}/read`);
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    } catch {
      // Si falla el marcado, el aviso sigue visible y la navegación continúa.
    }
  };

  return (
    <DetailModalsProvider>
    <div className="app-shell" data-sidebar={sidebarMode}>
      <aside className="app-sidebar" data-open={sidebarOpen}>
        <div className="sidebar-brand">
          <Link to="/app" aria-label="Credibas" className="sidebar-logo-link">
            <Logo className="sidebar-logo" size={32} wordmarkSize={23} showDot={false} />
          </Link>
        </div>

        <div className="org-switcher" ref={orgMenuRef}>
          <button
            type="button"
            className="org-switcher-button"
            onClick={() => setOrgMenuOpen((open) => !open)}
            aria-expanded={orgMenuOpen}
          >
            {activeMembership?.logoUrl ? (
              <span className="avatar has-logo">
                <img src={activeMembership.logoUrl} alt="" />
              </span>
            ) : (
              <span className="avatar">{initials(activeMembership?.orgName ?? 'C')}</span>
            )}
            <span className="org-switcher-meta">
              <strong>{activeMembership?.orgName ?? 'Mi negocio'}</strong>
              <span>{activeMembership?.roleName ?? 'Propietario'}</span>
            </span>
            <ChevronsUpDown size={15} style={{ marginLeft: 'auto', opacity: 0.5 }} />
          </button>

          {orgMenuOpen && (
            <div className="menu" style={{ left: 0, right: 0 }}>
              {me?.memberships.map((membership) => (
                <button
                  key={membership.orgId}
                  type="button"
                  className="menu-item"
                  onClick={() => handleSwitchOrg(membership.orgId)}
                >
                  <span className="grow" style={{ textAlign: 'left' }}>
                    {membership.orgName}
                  </span>
                  {membership.orgId === me.activeOrgId && <Check size={14} color="var(--accent)" />}
                </button>
              ))}
              {me?.user.isPlatformAdmin && (
                <>
                  <div className="menu-separator" />
                  <Link to="/admin" className="menu-item">
                    <Shield size={14} />
                    Panel de plataforma
                  </Link>
                </>
              )}
            </div>
          )}
        </div>

        <nav className="sidebar-nav" aria-label="Navegación de la aplicación">
          {navSections.map((section) => (
            <div key={section.label}>
              <div className="sidebar-section">{section.label}</div>
              {section.items
                .filter((item) => (!item.permission || hasPermission(item.permission))
                  && (!item.module || (activeMembership?.modules ?? []).includes(item.module)))
                .map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={'end' in item ? Boolean(item.end) : false}
                    className={({ isActive }) => `sidebar-link ${isActive ? 'is-active' : ''}`}
                  >
                    <item.icon size={17} />
                    {item.label}
                  </NavLink>
                ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <button type="button" className="sidebar-link sidebar-logout" onClick={handleLogout}>
            <LogOut size={17} />
            Cerrar sesión
          </button>
        </div>
      </aside>

      <div className="sidebar-backdrop" data-open={sidebarOpen} onClick={() => setSidebarOpen(false)} />

      <div className="app-main" data-fill={fillLayout ? 'true' : undefined}>
        <header className="app-topbar">
          <button
            type="button"
            className="icon-button sidebar-toggle"
            onClick={() => setSidebarOpen((open) => !open)}
            aria-label="Abrir navegación"
            aria-expanded={sidebarOpen}
          >
            <Menu size={20} />
          </button>

          <div className="app-topbar-title">
            <h1>{pageInfo.title}</h1>
          </div>

          <div className="app-topbar-actions">
            <div className="dropdown" ref={notificationsRef}>
              <button
                type="button"
                className="icon-button"
                onClick={() => setNotificationsOpen((open) => !open)}
                aria-label="Notificaciones"
                aria-expanded={notificationsOpen}
              >
                <Bell size={19} />
                {unread > 0 && <span className="count">{unread > 9 ? '9+' : unread}</span>}
              </button>

              {notificationsOpen && (
                <div className="menu notifications-menu">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.35rem 0.5rem 0.5rem',
                    }}
                  >
                    <strong className="text-sm">Notificaciones</strong>
                    <button type="button" className="link text-2xs" onClick={markAllRead}>
                      Marcar leídas
                    </button>
                  </div>
                  {notificationsQuery.data?.items.length === 0 && (
                    <p className="text-xs" style={{ padding: '0.75rem 0.5rem', color: 'var(--text-faint)' }}>
                      Sin notificaciones por ahora.
                    </p>
                  )}
                  {notificationsQuery.data?.items.map((item) => {
                    const data = item.data;
                    const clients = data?.topClients ?? data?.clients ?? [];
                    const isOverdue = item.type === 'overdue_digest';
                    const isReminder = item.type === 'installment_reminder';
                    const total = isOverdue ? data?.clientCount : data?.count;
                    const hidden = typeof total === 'number' ? Math.max(0, total - clients.length) : 0;
                    const className = [
                      'notification',
                      item.readAt ? 'is-read' : '',
                      isOverdue ? 'is-danger' : '',
                      isReminder ? 'is-warning' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');

                    return (
                      <Link
                        key={item.id}
                        to={notificationTarget(item)}
                        className={className}
                        onClick={() => {
                          void markRead(item);
                          setNotificationsOpen(false);
                        }}
                      >
                        <span className="notification-title">
                          {!item.readAt && <span className="notification-dot" aria-hidden="true" />}
                          <span>{item.title}</span>
                        </span>
                        {clients.length > 0 ? (
                          <span className="notification-clients">
                            {clients.map((client, index) => (
                              <span className="notification-client" key={`${client.id ?? client.name}-${index}`}>
                                <strong>{client.name}</strong>
                                <span className={isOverdue ? 'is-danger' : undefined}>
                                  {typeof client.amountCents === 'number' ? money(client.amountCents, currency) : ''}
                                  {typeof client.days === 'number' && client.days > 0 ? ` · ${client.days} d` : ''}
                                </span>
                              </span>
                            ))}
                            {hidden > 0 && <span className="notification-more">y {hidden} más</span>}
                          </span>
                        ) : item.body ? (
                          <span className="notification-text">{item.body}</span>
                        ) : null}
                        <span className="notification-time">{relativeTime(item.createdAt)}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="dropdown" ref={userMenuRef}>
              <button
                type="button"
                className="topbar-user"
                onClick={() => setUserMenuOpen((open) => !open)}
                aria-label={`Cuenta de ${me?.user.fullName ?? 'usuario'}`}
                aria-expanded={userMenuOpen}
              >
                {activeMembership?.logoUrl ? (
                  <span className="avatar has-logo">
                    <img src={activeMembership.logoUrl} alt="" />
                  </span>
                ) : (
                  <span className="avatar">{initials(me?.user.fullName ?? 'U')}</span>
                )}
                <span className="topbar-user-meta">
                  <strong>{me?.user.fullName}</strong>
                  <span>{activeMembership?.roleName ?? 'Propietario'}</span>
                </span>
                <ChevronsUpDown size={14} aria-hidden="true" />
              </button>

              {userMenuOpen && (
                <div className="menu" style={{ width: 230 }}>
                  <div style={{ padding: '0.45rem 0.6rem', borderBottom: '1px solid var(--border)' }}>
                    <strong className="text-xs d-block">{me?.user.fullName}</strong>
                    <span className="text-2xs text-faint">{me?.user.email}</span>
                  </div>
                  <Link to="/app/configuracion" className="menu-item">
                    <Settings size={14} />
                    Mi cuenta y negocio
                  </Link>
                  {me?.user.isPlatformAdmin && (
                    <Link to="/admin" className="menu-item">
                      <Shield size={14} />
                      Panel de plataforma
                    </Link>
                  )}
                  <button type="button" className="menu-item" onClick={openPassword}>
                    <KeyRound size={14} />
                    Cambiar contraseña
                  </button>
                  <button type="button" className="menu-item" onClick={toggleTheme}>
                    {isGold ? <Moon size={14} /> : <Sparkles size={14} />}
                    {isGold ? 'Volver al modo Verde' : 'Probar modo oro'}
                  </button>
                  <div className="menu-separator" />
                  <button type="button" className="menu-item menu-item-danger" onClick={handleLogout}>
                    <LogOut size={14} />
                    Cerrar sesión
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {me?.isDemo && (
          <div className="demo-banner" role="status">
            <span>
              Demo de <strong>Financiera Credibas</strong> · Solo lectura
            </span>
            <Link to="/registro" className="demo-banner-link">
              Crear mi cuenta
            </Link>
          </div>
        )}

        <main className="app-content">
          <Outlet />
        </main>

        <Modal
          open={passwordOpen}
          onClose={() => setPasswordOpen(false)}
          title="Cambiar contraseña"
          subtitle="Usa una contraseña distinta a la temporal que te compartieron; las demás sesiones se cerrarán."
          footer={
            <>
              <Button variant="ghost" onClick={() => setPasswordOpen(false)}>
                Cancelar
              </Button>
              <Button variant="primary" onClick={changePassword} loading={passwordSaving}>
                Actualizar contraseña
              </Button>
            </>
          }
        >
          <div className="stack">
            <Input
              label="Contraseña actual"
              type="password"
              value={passwordForm.currentPassword}
              onChange={(event) => setPasswordForm({ ...passwordForm, currentPassword: event.target.value })}
              autoComplete="current-password"
              required
            />
            <Input
              label="Nueva contraseña"
              type="password"
              value={passwordForm.newPassword}
              onChange={(event) => setPasswordForm({ ...passwordForm, newPassword: event.target.value })}
              hint="Mínimo 8 caracteres, con al menos una letra y un número."
              autoComplete="new-password"
              required
            />
            <Input
              label="Confirmar nueva contraseña"
              type="password"
              value={passwordForm.confirmPassword}
              onChange={(event) => setPasswordForm({ ...passwordForm, confirmPassword: event.target.value })}
              autoComplete="new-password"
              required
            />
          </div>
        </Modal>
      </div>
    </div>
    </DetailModalsProvider>
  );
}

export function BrandOnly() {
  return <LogoMark size={22} />;
}

/** Ficha de cliente, detalle de préstamo y nuevo préstamo: modales que se abren entre sí. */
function DetailModalsProvider({ children }: { children: ReactNode }) {
  const [loanId, setLoanId] = useState<string | null>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [newLoan, setNewLoan] = useState<{ clientId?: string } | null>(null);

  const loanValue = useMemo(() => ({ openLoanDetail: (id: string) => setLoanId(id) }), []);
  const clientValue = useMemo(() => ({ openClientDetail: (id: string) => setClientId(id) }), []);
  const newLoanValue = useMemo(() => ({ openNewLoan: (clientId?: string) => setNewLoan({ clientId }) }), []);

  return (
    <NewLoanModalContext.Provider value={newLoanValue}>
      <LoanDetailContext.Provider value={loanValue}>
        <ClientDetailContext.Provider value={clientValue}>
          {children}
          <NewLoanModal open={Boolean(newLoan)} clientId={newLoan?.clientId} onClose={() => setNewLoan(null)} />
          <LoanDetailModal loanId={loanId} onClose={() => setLoanId(null)} />
          <ClientDetailModal clientId={clientId} onClose={() => setClientId(null)} />
        </ClientDetailContext.Provider>
      </LoanDetailContext.Provider>
    </NewLoanModalContext.Provider>
  );
}

import type { BadgeTone } from '../components/ui/Badge';

export const loanStatus: Record<string, { label: string; tone: BadgeTone }> = {
  draft: { label: 'Borrador', tone: 'neutral' },
  active: { label: 'Activo', tone: 'success' },
  settled: { label: 'Liquidado', tone: 'accent' },
  defaulted: { label: 'En mora', tone: 'danger' },
  cancelled: { label: 'Cancelado', tone: 'neutral' },
  restructured: { label: 'Reestructurado', tone: 'warning' },
};

export const installmentStatus: Record<string, { label: string; tone: BadgeTone }> = {
  pending: { label: 'Pendiente', tone: 'neutral' },
  partial: { label: 'Parcial', tone: 'warning' },
  paid: { label: 'Pagada', tone: 'success' },
  overdue: { label: 'Vencida', tone: 'danger' },
  restructured: { label: 'Reestructurada', tone: 'neutral' },
  cancelled: { label: 'Cancelada', tone: 'neutral' },
};

export const paymentStatus: Record<string, { label: string; tone: BadgeTone }> = {
  confirmed: { label: 'Pagado', tone: 'success' },
  reversed: { label: 'Anulado', tone: 'danger' },
};

export const paymentMethod: Record<string, string> = {
  cash: 'Efectivo',
  transfer: 'Transferencia',
  card: 'Tarjeta',
  other: 'Otro',
};

export const frequencyLabel: Record<string, string> = {
  daily: 'Diaria',
  weekly: 'Semanal',
  biweekly: 'Quincenal',
  monthly: 'Mensual',
  bimonthly: 'Bimestral',
  quarterly: 'Trimestral',
  semiannual: 'Semestral',
  yearly: 'Anual',
  custom: 'Personalizada',
};

export const methodLabel: Record<string, string> = {
  flat_interest: 'Interés plano',
  fixed_installment: 'Cuota fija',
  declining_principal: 'Saldo insoluto',
};

export const clientStatus = {
  active: { label: 'Activo', tone: 'success' },
  inactive: { label: 'Inactivo', tone: 'neutral' },
  blocked: { label: 'Bloqueado', tone: 'danger' },
} as const satisfies Record<string, { label: string; tone: BadgeTone }>;

/**
 * Estado visible del cliente: se deduce de sus préstamos. El bloqueo manual
 * manda sobre todo lo demás.
 */
export function clientDisplayStatus(
  status: string,
  stats?: { activeLoans?: number; totalLoans?: number },
): { label: string; tone: BadgeTone } {
  if (status === 'blocked') return clientStatus.blocked;
  if (status === 'inactive') return clientStatus.inactive;
  if ((stats?.activeLoans ?? 0) > 0) return clientStatus.active;
  if ((stats?.totalLoans ?? 0) > 0) return clientStatus.inactive;
  return { label: 'Sin préstamos', tone: 'neutral' };
}

export const subscriptionStatus: Record<string, { label: string; tone: BadgeTone }> = {
  trialing: { label: 'En prueba', tone: 'accent' },
  active: { label: 'Activa', tone: 'success' },
  past_due: { label: 'Pago pendiente', tone: 'warning' },
  canceled: { label: 'Cancelada', tone: 'neutral' },
  expired: { label: 'Expirada', tone: 'danger' },
};

export const invoiceStatus: Record<string, { label: string; tone: BadgeTone }> = {
  draft: { label: 'Borrador', tone: 'neutral' },
  open: { label: 'Pendiente', tone: 'warning' },
  paid: { label: 'Pagada', tone: 'success' },
  overdue: { label: 'Vencida', tone: 'danger' },
  void: { label: 'Anulada', tone: 'neutral' },
};

export const collectionType: Record<string, string> = {
  call: 'Llamada',
  visit: 'Visita',
  message: 'Mensaje',
  promise: 'Promesa de pago',
  note: 'Nota',
};

export const cashCategory: Record<string, string> = {
  capital: 'Capital',
  interes: 'Interés',
  mora: 'Mora',
  comision: 'Comisión',
  gasto: 'Gasto',
  ajuste: 'Ajuste',
  otro: 'Otro',
  cuota: 'Cuota',
};

export const roleLabel: Record<string, string> = {
  owner: 'Propietario',
  admin: 'Administrador',
  supervisor: 'Supervisor',
  collector: 'Cobrador',
  viewer: 'Consulta',
};

/** Estado de un miembro del equipo (Configuración → Equipo). */
export const memberStatus: Record<string, { label: string; tone: BadgeTone }> = {
  active: { label: 'Activo', tone: 'success' },
  suspended: { label: 'Suspendido', tone: 'warning' },
  invited: { label: 'Invitado', tone: 'neutral' },
};

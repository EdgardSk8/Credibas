/**
 * Etiquetas legibles del registro de auditoría (Configuración → Auditoría).
 * En `audit_logs` las acciones y entidades se guardan como claves técnicas
 * (`member.updated`, `organization_member`); aquí se traducen para la vista.
 */
export const AUDIT_ACTION_LABELS: Record<string, string> = {
  'admin.addon_created': 'Complemento creado',
  'admin.addon_updated': 'Complemento actualizado',
  'admin.billing_payment_confirmed': 'Pago de facturación confirmado',
  'admin.billing_retry_scheduled': 'Reintento de cobro programado',
  'admin.invoice_created': 'Factura emitida',
  'admin.module_created': 'Módulo creado',
  'admin.module_updated': 'Módulo actualizado',
  'admin.organization_updated': 'Negocio actualizado por administración',
  'admin.plan_upserted': 'Plan actualizado',
  'admin.settings_updated': 'Configuración de suscripciones actualizada',
  'admin.subscription_config_updated': 'Configuración de suscripción actualizada',
  'admin.subscription_request_approved': 'Solicitud de plan aprobada',
  'admin.subscription_request_rejected': 'Solicitud de plan rechazada',
  'auth.email_verified': 'Correo verificado',
  'auth.password_changed': 'Contraseña cambiada',
  'auth.password_reset': 'Contraseña restablecida',
  'auth.registered': 'Cuenta registrada',
  'billing.advance_payment_requested': 'Pago anticipado solicitado',
  'billing.charge_confirmed': 'Cargo confirmado',
  'billing.payment_method_revoked': 'Método de pago eliminado',
  'billing.webhook_confirmed': 'Pago confirmado por la pasarela',
  'cash.movement_created': 'Movimiento de caja registrado',
  'cash.register_closed': 'Caja cerrada',
  'cash.register_opened': 'Caja abierta',
  'client.created': 'Cliente creado',
  'client.deleted': 'Cliente eliminado',
  'client.document_deleted': 'Documento eliminado',
  'client.document_renamed': 'Documento renombrado',
  'client.document_uploaded': 'Documento subido',
  'client.exported': 'Clientes exportados',
  'client.updated': 'Cliente actualizado',
  'collection.activity_created': 'Gestión de cobro registrada',
  'collection.assignment_created': 'Cobro asignado',
  'loan.cancelled': 'Préstamo cancelado',
  'loan.created': 'Préstamo creado',
  'loan.exported': 'Préstamos exportados',
  'loan.restructured': 'Préstamo reestructurado',
  'member.created': 'Usuario creado',
  'member.invitation_accepted': 'Invitación aceptada',
  'member.invited': 'Invitación enviada',
  'member.removed': 'Miembro removido',
  'member.updated': 'Miembro actualizado',
  'organization.created': 'Negocio creado',
  'organization.logo_removed': 'Logo del negocio eliminado',
  'organization.logo_updated': 'Logo del negocio actualizado',
  'organization.updated': 'Datos del negocio actualizados',
  'payment.exported': 'Pagos exportados',
  'payment.reversed': 'Pago revertido',
  'report.exported': 'Reporte exportado',
  'role.permissions_updated': 'Permisos del rol actualizados',
  'subscription.free_plan_started': 'Plan gratuito iniciado',
  'subscription.plan_requested': 'Solicitud de plan enviada',
};

export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  addon: 'Complemento',
  billing_payment: 'Pago de facturación',
  cash_movement: 'Movimiento de caja',
  cash_register: 'Caja',
  client: 'Cliente',
  client_document: 'Documento',
  collection_activity: 'Gestión de cobro',
  collection_assignment: 'Asignación de cobro',
  invoice: 'Factura',
  loan: 'Préstamo',
  module: 'Módulo',
  organization: 'Negocio',
  organization_member: 'Miembro',
  payment: 'Pago',
  payment_method: 'Método de pago',
  plan: 'Plan',
  report: 'Reporte',
  role: 'Rol',
  settings: 'Configuración',
  subscription: 'Suscripción',
  subscription_request: 'Solicitud de plan',
  user: 'Usuario',
};

export function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action;
}

export function auditEntityLabel(entityType: string): string {
  return AUDIT_ENTITY_LABELS[entityType] ?? entityType;
}

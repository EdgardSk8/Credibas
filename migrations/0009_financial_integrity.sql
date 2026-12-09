-- Integridad financiera: idempotencia, una caja abierta y una factura por período.

ALTER TABLE payments ADD COLUMN idempotency_key TEXT;
ALTER TABLE loans ADD COLUMN idempotency_key TEXT;

CREATE UNIQUE INDEX ux_payments_org_idempotency
  ON payments (org_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX ux_loans_org_idempotency
  ON loans (org_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX ux_cash_registers_one_open
  ON cash_registers (org_id)
  WHERE status = 'open';

CREATE UNIQUE INDEX ux_invoices_subscription_period_unique
  ON invoices (subscription_id, period_start)
  WHERE subscription_id IS NOT NULL AND status <> 'void';

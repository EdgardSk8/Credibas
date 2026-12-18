-- Cierre y arqueo en dos pasos:
-- 1) El cobrador cierra su caja (sin contar efectivo).
-- 2) El propietario/administrador/supervisor la arquea y confirma el efectivo contado.

ALTER TABLE cash_registers ADD COLUMN arqued_by TEXT REFERENCES users (id) ON DELETE SET NULL;
ALTER TABLE cash_registers ADD COLUMN arqued_at INTEGER;

CREATE INDEX IF NOT EXISTS ix_cash_registers_org_arqued
  ON cash_registers (org_id, status, arqued_at);

-- Las cajas ya cerradas con conteo previo quedan marcadas como arqueadas.
UPDATE cash_registers
   SET arqued_by = closed_by,
       arqued_at = closed_at
 WHERE status = 'closed'
   AND counted_balance_cents IS NOT NULL
   AND arqued_at IS NULL;

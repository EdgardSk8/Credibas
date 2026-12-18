-- Caja independiente por cobrador: cada usuario puede tener su propia caja abierta
-- y el arqueo se hace por cobrador.

DROP INDEX IF EXISTS ux_cash_registers_one_open;

CREATE UNIQUE INDEX ux_cash_registers_one_open
  ON cash_registers (org_id, opened_by)
  WHERE status = 'open';

CREATE INDEX IF NOT EXISTS ix_cash_registers_org_user
  ON cash_registers (org_id, opened_by, status, opened_at);

-- El cobrador abre, registra movimientos y cierra su propia caja.
INSERT OR IGNORE INTO role_permissions (role_id, permission_key)
  SELECT id, 'cash.write' FROM roles WHERE key = 'collector';

INSERT OR IGNORE INTO role_permissions (role_id, permission_key)
  SELECT id, 'cash.close' FROM roles WHERE key = 'collector';

-- El supervisor puede cerrar y arquear la caja de cualquier cobrador.
INSERT OR IGNORE INTO role_permissions (role_id, permission_key)
  SELECT id, 'cash.close' FROM roles WHERE key = 'supervisor';

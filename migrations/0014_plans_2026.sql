-- Escalera de 5 planes (Gratis, Solo, Starter, Professional, Business) y
-- catálogo de módulos por plan. No toca los complementos de capacidad
-- existentes (por ejemplo el add-on "+1 usuario"): solo agrega sus topes al
-- plan nuevo.

-- 1) Catálogo de módulos funcionales
UPDATE modules
   SET name = 'Cobranza básica',
       description = 'Agenda, asignaciones, gestiones y promesas de pago.',
       price_monthly_cents = 0,
       price_yearly_cents = 0,
       features_json = '["Agenda","Asignaciones","Gestiones","Promesas"]'
 WHERE key = 'collections';

UPDATE modules
   SET name = 'Control de caja',
       description = 'Apertura, movimientos, arqueo y cierre de caja.',
       price_monthly_cents = 700,
       price_yearly_cents = 7000,
       features_json = '["Apertura","Movimientos","Arqueo","Cierre"]'
 WHERE key = 'cash';

UPDATE modules
   SET name = 'Reportes y auditoría',
       description = 'Analítica de cartera, mora, flujo de caja, exportaciones y auditoría.',
       price_monthly_cents = 600,
       price_yearly_cents = 6000,
       features_json = '["Cartera","Morosidad","Aging","Flujo de caja","Exportaciones","Auditoría"]'
 WHERE key = 'reports';

INSERT OR IGNORE INTO modules (id, key, name, description, price_monthly_cents, price_yearly_cents, currency,
                               is_core, is_active, sort_order, features_json, created_at, updated_at)
VALUES ('mod_cobranza_avanzada', 'cobranza_avanzada', 'Cobranza avanzada',
        'Rutas de cobro, tracking GPS y recordatorios por WhatsApp.',
        500, 5000, 'USD', 0, 1, 45,
        '["Rutas de cobro","Tracking GPS","Recordatorios por WhatsApp"]',
        CAST(strftime('%s', 'now') AS INTEGER) * 1000,
        CAST(strftime('%s', 'now') AS INTEGER) * 1000);

INSERT OR IGNORE INTO module_dependencies (module_id, depends_on_module_id)
VALUES ('mod_cobranza_avanzada', 'mod_core');

-- 2) Planes y precios
UPDATE plans
   SET name = 'Gratis',
       description = 'Para probar Credibas con tu cartera inicial.',
       price_monthly_cents = 0,
       price_yearly_cents = 0,
       is_public = 1,
       sort_order = 0,
       features_json = '["30 clientes","15 préstamos activos","1 usuario","50 MB de almacenamiento","2 exportaciones al mes","30 días de historial"]',
       updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
 WHERE key = 'trial';

INSERT OR IGNORE INTO plans (id, key, name, description, price_monthly_cents, price_yearly_cents, currency,
                             trial_days, grace_days, is_active, is_public, sort_order, features_json,
                             created_at, updated_at)
VALUES ('plan_solo', 'solo', 'Solo',
        'Para prestamistas individuales que quieren ordenar su cartera.',
        1000, 10000, 'USD', 14, 7, 1, 1, 5,
        '["100 clientes","50 préstamos activos","1 usuario","100 MB de almacenamiento","5 exportaciones al mes","90 días de historial"]',
        CAST(strftime('%s', 'now') AS INTEGER) * 1000,
        CAST(strftime('%s', 'now') AS INTEGER) * 1000);

UPDATE plans
   SET price_monthly_cents = 1490,
       price_yearly_cents = 14900,
       description = 'Para negocios que empiezan a delegar cobros.',
       features_json = '["200 clientes","100 préstamos activos","2 usuarios: 1 admin + 1 cobrador","Cobranza básica","250 MB de almacenamiento","10 exportaciones al mes","180 días de historial"]',
       updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
 WHERE key = 'starter';

UPDATE plans
   SET price_monthly_cents = 3990,
       price_yearly_cents = 39900,
       description = 'Para negocios con equipo de cobranza y caja.',
       features_json = '["1,000 clientes","500 préstamos activos","8 usuarios: 3 admins + 5 cobradores","Cobranza avanzada y control de caja incluidos","2 GB de almacenamiento","50 exportaciones al mes","730 días de historial"]',
       updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
 WHERE key = 'professional';

UPDATE plans
   SET price_monthly_cents = 7990,
       price_yearly_cents = 79900,
       description = 'Para financieras con cartera alta y equipos completos.',
       features_json = '["Clientes y préstamos ilimitados","Usuarios y cobradores ilimitados","Todos los módulos incluidos","10 GB de almacenamiento","Exportaciones e historial ilimitados"]',
       updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
 WHERE key = 'business';

-- 3) Límites por plan (-1 = ilimitado)
DELETE FROM plan_limits
 WHERE plan_id IN ('plan_trial', 'plan_solo', 'plan_starter', 'plan_professional', 'plan_business');

INSERT INTO plan_limits (plan_id, limit_key, limit_value) VALUES
  ('plan_trial', 'users', 1),
  ('plan_trial', 'collectors', 0),
  ('plan_trial', 'clients', 30),
  ('plan_trial', 'active_loans', 15),
  ('plan_trial', 'branches', 1),
  ('plan_trial', 'storage_mb', 50),
  ('plan_trial', 'exports_per_month', 2),
  ('plan_trial', 'history_days', 30),

  ('plan_solo', 'users', 1),
  ('plan_solo', 'collectors', 0),
  ('plan_solo', 'clients', 100),
  ('plan_solo', 'active_loans', 50),
  ('plan_solo', 'branches', 1),
  ('plan_solo', 'storage_mb', 100),
  ('plan_solo', 'exports_per_month', 5),
  ('plan_solo', 'history_days', 90),

  ('plan_starter', 'users', 2),
  ('plan_starter', 'collectors', 1),
  ('plan_starter', 'clients', 200),
  ('plan_starter', 'active_loans', 100),
  ('plan_starter', 'branches', 1),
  ('plan_starter', 'storage_mb', 250),
  ('plan_starter', 'exports_per_month', 10),
  ('plan_starter', 'history_days', 180),

  ('plan_professional', 'users', 8),
  ('plan_professional', 'collectors', 5),
  ('plan_professional', 'clients', 1000),
  ('plan_professional', 'active_loans', 500),
  ('plan_professional', 'branches', 2),
  ('plan_professional', 'storage_mb', 2048),
  ('plan_professional', 'exports_per_month', 50),
  ('plan_professional', 'history_days', 730),

  ('plan_business', 'users', -1),
  ('plan_business', 'collectors', -1),
  ('plan_business', 'clients', -1),
  ('plan_business', 'active_loans', -1),
  ('plan_business', 'branches', -1),
  ('plan_business', 'storage_mb', 10240),
  ('plan_business', 'exports_per_month', -1),
  ('plan_business', 'history_days', -1);

-- 4) Módulos incluidos por plan
DELETE FROM plan_modules
 WHERE plan_id IN ('plan_trial', 'plan_solo', 'plan_starter', 'plan_professional', 'plan_business');

INSERT INTO plan_modules (plan_id, module_id, included) VALUES
  ('plan_trial', 'mod_core', 1),
  ('plan_trial', 'mod_clients', 1),

  ('plan_solo', 'mod_core', 1),
  ('plan_solo', 'mod_clients', 1),

  ('plan_starter', 'mod_core', 1),
  ('plan_starter', 'mod_clients', 1),
  ('plan_starter', 'mod_team', 1),
  ('plan_starter', 'mod_collections', 1),

  ('plan_professional', 'mod_core', 1),
  ('plan_professional', 'mod_clients', 1),
  ('plan_professional', 'mod_team', 1),
  ('plan_professional', 'mod_collections', 1),
  ('plan_professional', 'mod_cobranza_avanzada', 1),
  ('plan_professional', 'mod_cash', 1),

  ('plan_business', 'mod_core', 1),
  ('plan_business', 'mod_clients', 1),
  ('plan_business', 'mod_team', 1),
  ('plan_business', 'mod_collections', 1),
  ('plan_business', 'mod_cobranza_avanzada', 1),
  ('plan_business', 'mod_cash', 1),
  ('plan_business', 'mod_reports', 1);

-- 5) Complementos de capacidad disponibles en el plan Solo (los existentes quedan intactos)
INSERT OR IGNORE INTO plan_addons (plan_id, addon_id, max_quantity) VALUES
  ('plan_solo', 'add_clients_500', 1),
  ('plan_solo', 'add_loans_500', 1),
  ('plan_solo', 'add_user_1', 1),
  ('plan_solo', 'add_storage_5gb', 1);

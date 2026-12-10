-- Plan personalizado: la solicitud guarda módulos, complementos y el monto cotizado.

ALTER TABLE subscription_requests ADD COLUMN module_keys_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE subscription_requests ADD COLUMN addons_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE subscription_requests ADD COLUMN amount_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE subscription_requests ADD COLUMN currency TEXT;

-- El plan Gratis puede ampliarse con usuarios adicionales (modelo freemium).
INSERT OR IGNORE INTO plan_addons (plan_id, addon_id, max_quantity)
SELECT p.id, a.id, 4
  FROM plans p
  JOIN addons a ON a.key = 'user_1'
 WHERE p.key = 'trial';

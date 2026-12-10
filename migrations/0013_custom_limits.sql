-- Límites personalizados por suscripción y topes amplios para ampliar por objetivo.

ALTER TABLE subscriptions ADD COLUMN custom_limits_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE subscription_requests ADD COLUMN limits_json TEXT NOT NULL DEFAULT '{}';

-- Los complementos de capacidad dejan de limitarse a pocas unidades: el
-- precio se prorratea por usuario/cliente/préstamo/MB dentro de estos topes.
UPDATE plan_addons
   SET max_quantity = 500
 WHERE plan_id IN (SELECT id FROM plans WHERE key IN ('starter', 'professional', 'business'))
   AND addon_id IN (SELECT id FROM addons WHERE key IN ('user_1', 'clients_500', 'loans_500', 'storage_5gb'));

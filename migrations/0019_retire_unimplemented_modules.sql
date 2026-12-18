-- Retira de la venta y de los planes los módulos/límites no implementados.
-- 1) `cobranza_avanzada` (rutas, GPS, WhatsApp) permanece en el catálogo como
--    roadmap, pero INACTIVA y sin planes asignados: no se puede contratar ni
--    se anuncia como incluida. Su fila puede reactivarse cuando existan rutas.
-- 2) `branches` (sucursales) no tiene módulo ni funcionalidad implementada:
--    se eliminan sus límites por plan para que no aparezcan en la comparativa
--    ni en el uso del plan.
-- No elimina datos operativos de ninguna organización.

UPDATE modules
   SET is_active = 0,
       updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
 WHERE key = 'cobranza_avanzada';

DELETE FROM plan_modules
 WHERE module_id = (SELECT id FROM modules WHERE key = 'cobranza_avanzada');

DELETE FROM subscription_modules
 WHERE module_id = (SELECT id FROM modules WHERE key = 'cobranza_avanzada');

-- Professional ya no incluye "Cobranza avanzada"; conserva el control de caja
-- (implementado). Business mantiene "Todos los módulos incluidos" referido a
-- los módulos realmente disponibles.
UPDATE plans
   SET features_json = '["1,000 clientes","500 préstamos activos","8 usuarios: 3 admins + 5 cobradores","Control de caja incluido","2 GB de almacenamiento","50 exportaciones al mes","730 días de historial"]',
       updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
 WHERE key = 'professional';

DELETE FROM plan_limits
 WHERE limit_key = 'branches';

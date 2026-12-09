-- Alinea la copia pública con lo que realmente está implementado.
UPDATE plans
   SET features_json = '["Todo lo de Starter","Hasta 5 usuarios","Gestion de cobradores","Caja y arqueos","Reportes de cartera","Exportaciones"]'
 WHERE key = 'professional';

UPDATE plans
   SET features_json = '["Todo lo de Professional","Hasta 15 usuarios","Hasta 25 cobradores","Mayor almacenamiento","Soporte prioritario"]'
 WHERE key = 'business';

UPDATE plans
   SET description = 'Evaluacion completa por 14 dias con limites reducidos.'
 WHERE key = 'trial';

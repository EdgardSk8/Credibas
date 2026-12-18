-- El arqueo (cierre de caja) lo confirma el propietario o un mando; el cobrador
-- solo abre su caja y registra movimientos/cobros.

DELETE FROM role_permissions
 WHERE permission_key = 'cash.close'
   AND role_id IN (SELECT id FROM roles WHERE key = 'collector');

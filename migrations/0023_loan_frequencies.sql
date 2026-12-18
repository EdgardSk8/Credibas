-- Frecuencias ampliadas del calendario: bimonthly (cada 2 meses), quarterly (3),
-- semiannual (6) y yearly (12). SQLite/D1 no permite cambiar el CHECK de la
-- columna original sin reconstruir la tabla; se agrega una columna extendida y
-- el código guarda la frecuencia original en `frequency` cuando es compatible.
ALTER TABLE loans
  ADD COLUMN frequency_ext TEXT
  CHECK (frequency_ext IS NULL OR frequency_ext IN ('bimonthly', 'quarterly', 'semiannual', 'yearly'));

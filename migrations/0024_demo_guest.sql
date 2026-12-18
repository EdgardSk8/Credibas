-- Marca explícita del usuario invitado que usa la demo pública. Evita que la
-- sesión de demo pueda iniciar con una cuenta real (por ejemplo, un miembro
-- agregado a la organización de demostración).
ALTER TABLE users
  ADD COLUMN is_demo_guest INTEGER NOT NULL DEFAULT 0 CHECK (is_demo_guest IN (0, 1));

UPDATE users
   SET is_demo_guest = 1
 WHERE email = 'demo.invitado@credibas.app';

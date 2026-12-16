-- El logo del negocio forma parte del almacenamiento consumido del plan.
ALTER TABLE organizations ADD COLUMN logo_size_bytes INTEGER NOT NULL DEFAULT 0;

-- Imagen de referencia (comprobante) adjunta al pago. El archivo vive en R2 y
-- se sirve autenticado desde /api/payments/:id/reference-image.
ALTER TABLE payments ADD COLUMN reference_image_key TEXT;
ALTER TABLE payments ADD COLUMN reference_image_type TEXT;
ALTER TABLE payments ADD COLUMN reference_image_size_bytes INTEGER NOT NULL DEFAULT 0;

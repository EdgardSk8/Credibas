-- Contadores de uso por período (límites de plan) y normalización comercial.

CREATE TABLE IF NOT EXISTS usage_counters (
  org_id     TEXT NOT NULL,
  metric     TEXT NOT NULL,
  period     TEXT NOT NULL,
  amount     INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (org_id, metric, period)
);
CREATE INDEX IF NOT EXISTS ix_usage_counters_period ON usage_counters (period);

-- La prueba gratuita es de 14 días en todo el producto (0004 la había dejado en 15).
UPDATE plans
   SET trial_days = 14,
       updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
 WHERE key = 'trial' AND trial_days = 15;

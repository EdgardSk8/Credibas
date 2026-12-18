-- Condonaciones de mora o interés por cuota, con motivo y responsable.
CREATE TABLE loan_waivers (
  id             TEXT PRIMARY KEY,
  org_id         TEXT NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  loan_id        TEXT NOT NULL REFERENCES loans (id) ON DELETE CASCADE,
  installment_id TEXT NOT NULL REFERENCES installments (id) ON DELETE CASCADE,
  component      TEXT NOT NULL CHECK (component IN ('late_fee', 'interest')),
  amount_cents   INTEGER NOT NULL CHECK (amount_cents > 0),
  reason         TEXT NOT NULL,
  created_by     TEXT REFERENCES users (id) ON DELETE SET NULL,
  created_at     INTEGER NOT NULL
);

CREATE INDEX ix_loan_waivers_loan ON loan_waivers (org_id, loan_id, created_at);
CREATE INDEX ix_loan_waivers_installment ON loan_waivers (org_id, installment_id);

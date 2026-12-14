CREATE TABLE IF NOT EXISTS mutpro_job_payments (
  id UUID PRIMARY KEY,
  proposal_id TEXT NOT NULL,
  payment_date DATE NOT NULL,
  recipient TEXT NOT NULL,
  method TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  note TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS mutpro_job_payments_proposal_idx
  ON mutpro_job_payments (proposal_id, payment_date);

ALTER TABLE mutpro_job_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON mutpro_job_payments FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON mutpro_job_payments TO service_role;

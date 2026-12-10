-- v0.5 schema. Idempotent: safe to run repeatedly (`npm run db:migrate`).

-- One row per property, keyed on the dedup fingerprint (normalized street + town).
-- Columns follow the PRD "Extraction schema" (+ town, id, dedup_fingerprint).
CREATE TABLE IF NOT EXISTS leads (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  address           text        NOT NULL,
  town              text        NOT NULL,
  sale_date         date,
  sale_time         text,
  lead_type         text        NOT NULL,
  property_type     text,
  deposit_usd       numeric(14, 2),
  registry_ref      text,
  status            text        NOT NULL
    CHECK (status IN ('Upcoming', 'Postponed', 'Cancelled', 'Closed', 'Listed', 'Unverified')),
  source_name       text        NOT NULL,
  source_url        text        NOT NULL,
  confidence        text        NOT NULL CHECK (confidence IN ('High', 'Medium', 'Low')),
  dedup_fingerprint text        NOT NULL UNIQUE,
  first_seen        timestamptz NOT NULL DEFAULT now(),
  last_checked      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS leads_town_idx ON leads (town);
CREATE INDEX IF NOT EXISTS leads_status_idx ON leads (status);

-- Append-only status log. The pipeline only ever INSERTs here; the trigger below rejects
-- UPDATE/DELETE so "what changed" is always a diff of recorded facts, never a rewrite.
-- old_status is NULL for the row recorded when a lead is first seen. Rows where
-- old_status = new_status record a sale-date change (see note).
CREATE TABLE IF NOT EXISTS lead_status_history (
  id         bigserial PRIMARY KEY,
  lead_id    uuid        NOT NULL REFERENCES leads (id),
  old_status text,
  new_status text        NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  note       text
);

CREATE INDEX IF NOT EXISTS lead_status_history_changed_at_idx
  ON lead_status_history (changed_at DESC);

CREATE OR REPLACE FUNCTION lead_status_history_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'lead_status_history is append-only (% not allowed)', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS lead_status_history_no_mutation ON lead_status_history;
CREATE TRIGGER lead_status_history_no_mutation
  BEFORE UPDATE OR DELETE ON lead_status_history
  FOR EACH ROW EXECUTE FUNCTION lead_status_history_append_only();

-- One row per pipeline run; the weekly digest uses this to define "since last run".
CREATE TABLE IF NOT EXISTS pipeline_runs (
  id          bigserial PRIMARY KEY,
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  summary     jsonb
);

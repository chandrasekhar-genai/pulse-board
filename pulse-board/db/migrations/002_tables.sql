-- 002_tables.sql

-- ── Tenants ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tenants (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  slug         TEXT        UNIQUE NOT NULL,
  name         TEXT        NOT NULL,
  plan         TEXT        NOT NULL DEFAULT 'free'
                           CHECK (plan IN ('free', 'pro', 'enterprise')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_active    BOOLEAN     NOT NULL DEFAULT TRUE
);

CREATE INDEX IF NOT EXISTS idx_tenants_slug ON tenants(slug);
CREATE INDEX IF NOT EXISTS idx_tenants_active ON tenants(is_active) WHERE is_active = TRUE;

-- ── Raw metrics (converted to hypertable in 003) ───────────────────────────
CREATE TABLE IF NOT EXISTS metrics (
  time         TIMESTAMPTZ      NOT NULL,
  tenant_id    UUID             NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  metric_name  TEXT             NOT NULL,
  value        DOUBLE PRECISION NOT NULL,
  unit         TEXT             NOT NULL DEFAULT 'count',
  tags         JSONB            NOT NULL DEFAULT '{}',
  event_id     UUID             NOT NULL DEFAULT gen_random_uuid(),
  cluster_id   TEXT,
  source       TEXT             NOT NULL DEFAULT 'sdk'
);

-- ── Alerts ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS alerts (
  id               UUID             PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID             NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  metric_name      TEXT             NOT NULL,
  triggered_at     TIMESTAMPTZ      NOT NULL DEFAULT NOW(),
  value            DOUBLE PRECISION NOT NULL,
  baseline_avg     DOUBLE PRECISION,
  z_score          DOUBLE PRECISION,
  severity         TEXT             NOT NULL DEFAULT 'warning'
                                   CHECK (severity IN ('info', 'warning', 'critical')),
  tags             JSONB            NOT NULL DEFAULT '{}',
  cluster_id       TEXT,
  acknowledged     BOOLEAN          NOT NULL DEFAULT FALSE,
  acknowledged_by  TEXT,
  acknowledged_at  TIMESTAMPTZ,
  resolved_at      TIMESTAMPTZ,
  notes            TEXT
);

-- ── Alert rules ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS alert_rules (
  id             UUID             PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID             NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  metric_name    TEXT             NOT NULL,
  condition      TEXT             NOT NULL CHECK (condition IN ('>', '<', '>=', '<=')),
  threshold      DOUBLE PRECISION NOT NULL,
  severity       TEXT             NOT NULL DEFAULT 'warning'
                                  CHECK (severity IN ('info', 'warning', 'critical')),
  notify_email   TEXT[]           DEFAULT '{}',
  notify_slack   TEXT,
  is_active      BOOLEAN          NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ      NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ      NOT NULL DEFAULT NOW()
);

-- ── Dead letter log ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS dead_letter_events (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  received_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  topic        TEXT        NOT NULL,
  partition    INT,
  offset_val   BIGINT,
  raw_payload  TEXT,
  error_reason TEXT        NOT NULL
);

-- ── updated_at trigger ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_tenants_updated_at
  BEFORE UPDATE ON tenants
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_alert_rules_updated_at
  BEFORE UPDATE ON alert_rules
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 005_indexes.sql

-- metrics table indexes
CREATE INDEX IF NOT EXISTS idx_metrics_tenant_name_time
  ON metrics (tenant_id, metric_name, time DESC);

CREATE INDEX IF NOT EXISTS idx_metrics_cluster
  ON metrics (cluster_id, time DESC)
  WHERE cluster_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_metrics_tags
  ON metrics USING GIN (tags);

CREATE INDEX IF NOT EXISTS idx_metrics_source
  ON metrics (source, time DESC);

-- alerts indexes
CREATE INDEX IF NOT EXISTS idx_alerts_tenant_time
  ON alerts (tenant_id, triggered_at DESC);

CREATE INDEX IF NOT EXISTS idx_alerts_unacked
  ON alerts (tenant_id, severity, triggered_at DESC)
  WHERE acknowledged = FALSE;

CREATE INDEX IF NOT EXISTS idx_alerts_metric
  ON alerts (tenant_id, metric_name, triggered_at DESC);

-- alert_rules indexes
CREATE INDEX IF NOT EXISTS idx_alert_rules_tenant_metric
  ON alert_rules (tenant_id, metric_name)
  WHERE is_active = TRUE;

-- dead_letter indexes
CREATE INDEX IF NOT EXISTS idx_dead_letter_received
  ON dead_letter_events (received_at DESC);

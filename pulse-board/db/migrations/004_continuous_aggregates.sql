-- 004_continuous_aggregates.sql

-- ── 1-minute rollup ───────────────────────────────────────────────────────
CREATE MATERIALIZED VIEW IF NOT EXISTS metrics_1m
WITH (timescaledb.continuous) AS
SELECT
  time_bucket('1 minute', time)                              AS bucket,
  tenant_id,
  metric_name,
  cluster_id,
  AVG(value)                                                 AS avg_val,
  MAX(value)                                                 AS max_val,
  MIN(value)                                                 AS min_val,
  COUNT(*)                                                   AS sample_count,
  percentile_cont(0.50) WITHIN GROUP (ORDER BY value)        AS p50,
  percentile_cont(0.95) WITHIN GROUP (ORDER BY value)        AS p95,
  percentile_cont(0.99) WITHIN GROUP (ORDER BY value)        AS p99,
  SUM(value)                                                 AS sum_val
FROM metrics
GROUP BY bucket, tenant_id, metric_name, cluster_id
WITH NO DATA;

SELECT add_continuous_aggregate_policy(
  'metrics_1m',
  start_offset      => INTERVAL '10 minutes',
  end_offset        => INTERVAL '1 minute',
  schedule_interval => INTERVAL '1 minute',
  if_not_exists     => TRUE
);

-- ── 1-hour rollup ─────────────────────────────────────────────────────────
CREATE MATERIALIZED VIEW IF NOT EXISTS metrics_1h
WITH (timescaledb.continuous) AS
SELECT
  time_bucket('1 hour', time)                                AS bucket,
  tenant_id,
  metric_name,
  cluster_id,
  AVG(value)                                                 AS avg_val,
  MAX(value)                                                 AS max_val,
  MIN(value)                                                 AS min_val,
  COUNT(*)                                                   AS sample_count,
  percentile_cont(0.50) WITHIN GROUP (ORDER BY value)        AS p50,
  percentile_cont(0.95) WITHIN GROUP (ORDER BY value)        AS p95,
  percentile_cont(0.99) WITHIN GROUP (ORDER BY value)        AS p99,
  SUM(value)                                                 AS sum_val
FROM metrics
GROUP BY bucket, tenant_id, metric_name, cluster_id
WITH NO DATA;

SELECT add_continuous_aggregate_policy(
  'metrics_1h',
  start_offset      => INTERVAL '2 hours',
  end_offset        => INTERVAL '1 hour',
  schedule_interval => INTERVAL '30 minutes',
  if_not_exists     => TRUE
);

-- ── 1-day rollup ──────────────────────────────────────────────────────────
CREATE MATERIALIZED VIEW IF NOT EXISTS metrics_1d
WITH (timescaledb.continuous) AS
SELECT
  time_bucket('1 day', time)                                 AS bucket,
  tenant_id,
  metric_name,
  AVG(value)                                                 AS avg_val,
  MAX(value)                                                 AS max_val,
  MIN(value)                                                 AS min_val,
  COUNT(*)                                                   AS sample_count,
  percentile_cont(0.95) WITHIN GROUP (ORDER BY value)        AS p95
FROM metrics
GROUP BY bucket, tenant_id, metric_name
WITH NO DATA;

SELECT add_continuous_aggregate_policy(
  'metrics_1d',
  start_offset      => INTERVAL '2 days',
  end_offset        => INTERVAL '1 day',
  schedule_interval => INTERVAL '1 hour',
  if_not_exists     => TRUE
);

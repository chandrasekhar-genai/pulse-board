-- 003_hypertable.sql
-- Convert metrics table to TimescaleDB hypertable

SELECT create_hypertable(
  'metrics',
  'time',
  chunk_time_interval => INTERVAL '1 day',
  if_not_exists       => TRUE
);

-- Enable compression on chunks older than 7 days
ALTER TABLE metrics SET (
  timescaledb.compress,
  timescaledb.compress_segmentby = 'tenant_id, metric_name',
  timescaledb.compress_orderby   = 'time DESC'
);

-- Space partitioning by tenant_id (optional — improves multi-tenant queries)
-- SELECT add_dimension('metrics', 'tenant_id', number_partitions => 4);

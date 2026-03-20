-- 006_policies.sql

-- Compression: compress chunks older than 7 days
SELECT add_compression_policy(
  'metrics',
  compress_after  => INTERVAL '7 days',
  if_not_exists   => TRUE
);

-- Retention: drop raw chunks older than 90 days
SELECT add_retention_policy(
  'metrics',
  drop_after    => INTERVAL '90 days',
  if_not_exists => TRUE
);

-- Retention: drop 1-minute aggregates older than 30 days
SELECT add_retention_policy(
  'metrics_1m',
  drop_after    => INTERVAL '30 days',
  if_not_exists => TRUE
);

-- Retention: drop 1-hour aggregates older than 1 year
SELECT add_retention_policy(
  'metrics_1h',
  drop_after    => INTERVAL '365 days',
  if_not_exists => TRUE
);

-- Retention: keep daily aggregates for 5 years
SELECT add_retention_policy(
  'metrics_1d',
  drop_after    => INTERVAL '1825 days',
  if_not_exists => TRUE
);

-- Retention: drop old dead letter events after 30 days
CREATE OR REPLACE FUNCTION cleanup_dead_letter() RETURNS void AS $$
BEGIN
  DELETE FROM dead_letter_events WHERE received_at < NOW() - INTERVAL '30 days';
END;
$$ LANGUAGE plpgsql;

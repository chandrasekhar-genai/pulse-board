-- 001_extensions.sql
-- Run as superuser once before any other migrations

CREATE EXTENSION IF NOT EXISTS timescaledb;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;

-- Verify TimescaleDB loaded
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_extension WHERE extname = 'timescaledb'
  ) THEN
    RAISE EXCEPTION 'TimescaleDB extension is required but not installed';
  END IF;
END $$;

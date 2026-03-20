-- seeds/001_tenants.sql
-- Sample tenants for local development

INSERT INTO tenants (id, slug, name, plan) VALUES
  ('00000000-0000-0000-0000-000000000001', 'org-koreai',   'Kore.AI',        'enterprise'),
  ('00000000-0000-0000-0000-000000000002', 'org-demo',     'Demo Org',       'pro'),
  ('00000000-0000-0000-0000-000000000003', 'org-dev',      'Dev Tenant',     'free')
ON CONFLICT (slug) DO NOTHING;

-- Sample alert rules
INSERT INTO alert_rules (tenant_id, metric_name, condition, threshold, severity, notify_email) VALUES
  ('00000000-0000-0000-0000-000000000001', 'http.response_time', '>',  500,  'warning',  ARRAY['ops@koreai.com']),
  ('00000000-0000-0000-0000-000000000001', 'http.response_time', '>',  2000, 'critical', ARRAY['ops@koreai.com']),
  ('00000000-0000-0000-0000-000000000001', 'http.error_rate',    '>',  5,    'warning',  ARRAY['ops@koreai.com']),
  ('00000000-0000-0000-0000-000000000001', 'pod.cpu_usage',      '>',  80,   'warning',  ARRAY['infra@koreai.com']),
  ('00000000-0000-0000-0000-000000000001', 'pod.memory_usage',   '>',  90,   'critical', ARRAY['infra@koreai.com'])
ON CONFLICT DO NOTHING;

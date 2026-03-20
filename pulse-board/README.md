# PulseBoard

Real-time metrics pipeline: Kafka → Stream Processor → PostgreSQL + TimescaleDB.

## Repository structure

```
pulse-board/
├── services/
│   ├── kafka-forwarder/     # Prometheus remote_write → Kafka producer
│   ├── stream-processor/    # Window aggregation + anomaly detection
│   ├── metrics-sink/        # Kafka consumer → TimescaleDB bulk writer
│   └── alert-sink/          # Kafka consumer → alerts table writer
├── helm/
│   ├── kafka-forwarder/     # Helm chart — deploy per AKS cluster
│   ├── stream-processor/    # Helm chart — deploy in platform cluster
│   ├── metrics-sink/        # Helm chart
│   ├── alert-sink/          # Helm chart
│   └── pulseboard/          # Umbrella chart (installs all components)
├── db/
│   ├── migrations/          # Ordered SQL migration files
│   └── seeds/               # Reference / test data
├── k8s/                     # Raw Kubernetes manifests (non-Helm)
└── .github/workflows/       # CI/CD pipelines
```

## Quick start (local)

```bash
# 1. Start Kafka + Postgres
docker compose up -d

# 2. Run DB migrations
psql $DATABASE_URL -f db/migrations/001_extensions.sql
psql $DATABASE_URL -f db/migrations/002_tables.sql
psql $DATABASE_URL -f db/migrations/003_hypertable.sql
psql $DATABASE_URL -f db/migrations/004_continuous_aggregates.sql
psql $DATABASE_URL -f db/migrations/005_indexes.sql
psql $DATABASE_URL -f db/migrations/006_policies.sql

# 3. Start services
cd services/metrics-sink   && npm install && npm start &
cd services/alert-sink     && npm install && npm start &
cd services/stream-processor && npm install && npm start &
cd services/kafka-forwarder  && npm install && npm start &
```

## Helm install (Kubernetes)

```bash
# Install umbrella chart
helm upgrade --install pulseboard ./helm/pulseboard \
  --namespace pulseboard --create-namespace \
  -f helm/pulseboard/values.yaml \
  --set global.kafka.brokers="kafka-broker:9092" \
  --set global.postgres.host="postgres-host" \
  --set global.postgres.password="changeme"

# Install forwarder in each workload cluster
helm upgrade --install kafka-forwarder ./helm/kafka-forwarder \
  --namespace monitoring --create-namespace \
  --set clusterId="prod-uae-north" \
  --set tenantId="org-koreai" \
  --set kafka.brokers="kafka-broker:9092"
```

## Environment variables

| Variable | Description | Default |
|---|---|---|
| `KAFKA_BROKERS` | Kafka bootstrap servers | `localhost:9092` |
| `KAFKA_GROUP_ID` | Consumer group ID | service-specific |
| `DATABASE_URL` | Postgres connection string | — |
| `TENANT_ID` | Tenant identifier | — |
| `CLUSTER_ID` | AKS cluster identifier | — |
| `LOG_LEVEL` | `debug` / `info` / `warn` | `info` |

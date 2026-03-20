'use strict';

const { Kafka } = require('kafkajs');
const { Pool }  = require('pg');
const pino      = require('pino');

const log = pino({ level: process.env.LOG_LEVEL || 'info' });

// ── Config ────────────────────────────────────────────────────────────────
const CONFIG = {
  kafka: {
    brokers:  (process.env.KAFKA_BROKERS  || 'localhost:9092').split(','),
    groupId:  process.env.KAFKA_GROUP_ID  || 'pulseboard-metrics-sink',
    topic:    process.env.KAFKA_TOPIC     || 'metrics.raw',
    dlqTopic: process.env.DLQ_TOPIC       || 'metrics.dead-letter',
  },
  db: {
    connectionString: process.env.DATABASE_URL ||
      'postgresql://pulseboard_app:changeme@localhost:5432/pulseboard',
    max:             parseInt(process.env.DB_POOL_MAX  || '20'),
    idleTimeoutMs:   parseInt(process.env.DB_IDLE_MS   || '30000'),
    connectTimeoutMs:parseInt(process.env.DB_CONN_MS   || '5000'),
  },
  batch: {
    size:    parseInt(process.env.BATCH_SIZE  || '500'),
    flushMs: parseInt(process.env.FLUSH_MS    || '2000'),
  },
};

// ── Postgres pool ─────────────────────────────────────────────────────────
const pool = new Pool({
  connectionString: CONFIG.db.connectionString,
  max:              CONFIG.db.max,
  idleTimeoutMillis:    CONFIG.db.idleTimeoutMs,
  connectionTimeoutMillis: CONFIG.db.connectTimeoutMs,
});

pool.on('error', (err) => log.error({ err }, 'Postgres pool error'));

async function waitForDb(retries = 10) {
  for (let i = 0; i < retries; i++) {
    try {
      await pool.query('SELECT 1');
      log.info('Postgres connected');
      return;
    } catch (err) {
      log.warn({ attempt: i + 1, err: err.message }, 'Waiting for Postgres...');
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  throw new Error('Could not connect to Postgres after retries');
}

// ── Bulk INSERT builder ───────────────────────────────────────────────────
// Returns { sql, params } for a single multi-row INSERT
function buildBulkInsert(rows) {
  const placeholders = [];
  const params       = [];
  let   i            = 1;

  for (const r of rows) {
    placeholders.push(`($${i++},$${i++},$${i++},$${i++},$${i++},$${i++},$${i++},$${i++})`);
    params.push(
      r.timestamp   || new Date().toISOString(),
      r.tenant_id,
      r.metric_name,
      r.value,
      r.unit        || 'count',
      JSON.stringify(r.tags || {}),
      r.cluster_id  || null,
      r.source      || 'sdk',
    );
  }

  const sql = `
    INSERT INTO metrics
      (time, tenant_id, metric_name, value, unit, tags, cluster_id, source)
    VALUES ${placeholders.join(',')}
    ON CONFLICT DO NOTHING
  `;
  return { sql, params };
}

// ── Flush buffer to Postgres ──────────────────────────────────────────────
async function flushBatch(buffer, producer) {
  if (buffer.length === 0) return;

  const rows    = buffer.splice(0, buffer.length);
  const client  = await pool.connect();

  try {
    await client.query('BEGIN');
    const { sql, params } = buildBulkInsert(rows);
    await client.query(sql, params);
    await client.query('COMMIT');
    log.debug({ count: rows.length }, 'Flushed metrics to Postgres');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    log.error({ err, count: rows.length }, 'Bulk insert failed — sending to DLQ');

    // Send failed rows to dead-letter topic
    try {
      await producer.send({
        topic: CONFIG.kafka.dlqTopic,
        messages: rows.map(r => ({
          key:   r.tenant_id || 'unknown',
          value: JSON.stringify({ payload: r, error: err.message }),
        })),
      });
    } catch (dlqErr) {
      log.error({ dlqErr }, 'Failed to send to DLQ');
    }
  } finally {
    client.release();
  }
}

// ── Main ──────────────────────────────────────────────────────────────────
async function start() {
  await waitForDb();

  const kafka    = new Kafka({ clientId: 'metrics-sink', brokers: CONFIG.kafka.brokers });
  const consumer = kafka.consumer({ groupId: CONFIG.kafka.groupId });
  const producer = kafka.producer();

  await consumer.connect();
  await producer.connect();
  await consumer.subscribe({ topic: CONFIG.kafka.topic, fromBeginning: false });

  const buffer = [];

  // Periodic flush
  const flushTimer = setInterval(async () => {
    if (buffer.length > 0) {
      await flushBatch(buffer, producer).catch(err =>
        log.error({ err }, 'Periodic flush error')
      );
    }
  }, CONFIG.batch.flushMs);

  log.info({ topic: CONFIG.kafka.topic, groupId: CONFIG.kafka.groupId }, 'Metrics sink started');

  await consumer.run({
    eachMessage: async ({ message }) => {
      let event;
      try {
        event = JSON.parse(message.value.toString());
      } catch (err) {
        log.warn({ err }, 'Could not parse message — skipping');
        return;
      }

      if (!event.tenant_id || !event.metric_name || event.value === undefined) {
        log.warn({ event }, 'Invalid event schema — skipping');
        return;
      }

      buffer.push(event);

      if (buffer.length >= CONFIG.batch.size) {
        await flushBatch(buffer, producer).catch(err =>
          log.error({ err }, 'Batch-size flush error')
        );
      }
    },
  });

  process.on('SIGTERM', async () => {
    log.info('SIGTERM — flushing final batch');
    clearInterval(flushTimer);
    await flushBatch(buffer, producer);
    await consumer.disconnect();
    await producer.disconnect();
    await pool.end();
    process.exit(0);
  });
}

start().catch(err => {
  log.error({ err }, 'Fatal metrics-sink error');
  process.exit(1);
});

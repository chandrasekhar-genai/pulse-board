'use strict';

const { Kafka }  = require('kafkajs');
const crypto     = require('crypto');
const pino       = require('pino');

const log = pino({ level: process.env.LOG_LEVEL || 'info' });

// ── Config ────────────────────────────────────────────────────────────────
const CONFIG = {
  kafka: {
    brokers:   (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
    groupId:   process.env.KAFKA_GROUP_ID || 'pulseboard-stream-processor',
    inputTopic:  process.env.INPUT_TOPIC  || 'metrics.raw',
    aggTopic:    process.env.AGG_TOPIC    || 'metrics.aggregated',
    alertTopic:  process.env.ALERT_TOPIC  || 'alerts.triggered',
    dlqTopic:    process.env.DLQ_TOPIC    || 'metrics.dead-letter',
  },
  window: {
    sizeMs:     parseInt(process.env.WINDOW_SIZE_MS   || String(60 * 1000)),  // 1 minute
    flushMs:    parseInt(process.env.WINDOW_FLUSH_MS  || String(10 * 1000)),  // check every 10s
    closeAfter: 2,  // flush window that is N * windowSize old
  },
  anomaly: {
    historySize:   parseInt(process.env.ANOMALY_HISTORY  || '30'),
    zThreshold:    parseFloat(process.env.ANOMALY_Z      || '3.0'),
    minSamples:    parseInt(process.env.ANOMALY_MIN      || '5'),
  },
};

// ── In-memory state ───────────────────────────────────────────────────────
const windows   = new Map();   // key → window accumulator
const baselines = new Map();   // key → rolling value history

// ── Window helpers ────────────────────────────────────────────────────────
function windowKey(tenantId, metricName, clusterId, windowStart) {
  return `${tenantId}|${metricName}|${clusterId || ''}|${windowStart}`;
}

function windowStart(ts) {
  const t = new Date(ts).getTime();
  return Math.floor(t / CONFIG.window.sizeMs) * CONFIG.window.sizeMs;
}

function updateWindow(key, value, tenantId, metricName, clusterId, ws) {
  if (!windows.has(key)) {
    windows.set(key, {
      tenantId, metricName, clusterId,
      windowStart: ws,
      values: [],
      count: 0, sum: 0, min: Infinity, max: -Infinity,
    });
  }
  const w = windows.get(key);
  w.values.push(value);
  w.count++;
  w.sum   += value;
  w.min    = Math.min(w.min, value);
  w.max    = Math.max(w.max, value);
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.max(0, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

function windowToAggEvent(w) {
  const sorted = [...w.values].sort((a, b) => a - b);
  return {
    event_id:     crypto.randomUUID(),
    tenant_id:    w.tenantId,
    metric_name:  w.metricName,
    cluster_id:   w.clusterId,
    window_start: new Date(w.windowStart).toISOString(),
    window_end:   new Date(w.windowStart + CONFIG.window.sizeMs).toISOString(),
    avg_val:      w.sum / w.count,
    max_val:      w.max,
    min_val:      w.min,
    sum_val:      w.sum,
    p50:          percentile(sorted, 50),
    p95:          percentile(sorted, 95),
    p99:          percentile(sorted, 99),
    sample_count: w.count,
  };
}

// ── Anomaly detection ─────────────────────────────────────────────────────
function baselineKey(tenantId, metricName) {
  return `${tenantId}|${metricName}`;
}

function updateBaseline(key, value) {
  if (!baselines.has(key)) baselines.set(key, []);
  const hist = baselines.get(key);
  hist.push(value);
  if (hist.length > CONFIG.anomaly.historySize) hist.shift();
  return hist;
}

function zScore(value, history) {
  if (history.length < CONFIG.anomaly.minSamples) return 0;
  const mean     = history.reduce((a, b) => a + b, 0) / history.length;
  const variance = history.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / history.length;
  const std      = Math.sqrt(variance);
  return std === 0 ? 0 : (value - mean) / std;
}

function buildAlert(event, z, history) {
  const mean = history.reduce((a, b) => a + b, 0) / history.length;
  return {
    event_id:     crypto.randomUUID(),
    tenant_id:    event.tenant_id,
    metric_name:  event.metric_name,
    triggered_at: event.timestamp,
    value:        event.value,
    baseline_avg: mean,
    z_score:      z,
    severity:     Math.abs(z) > 5 ? 'critical' : 'warning',
    tags:         event.tags || {},
    cluster_id:   event.cluster_id,
  };
}

// ── Main processor ────────────────────────────────────────────────────────
async function start() {
  const kafka    = new Kafka({ clientId: 'stream-processor', brokers: CONFIG.kafka.brokers });
  const consumer = kafka.consumer({ groupId: CONFIG.kafka.groupId });
  const producer = kafka.producer({ idempotent: true });

  await consumer.connect();
  await producer.connect();
  await consumer.subscribe({ topic: CONFIG.kafka.inputTopic, fromBeginning: false });

  log.info('Stream processor started');

  // Periodic window flush
  const flushInterval = setInterval(async () => {
    const now        = Date.now();
    const cutoff     = now - (CONFIG.window.sizeMs * CONFIG.window.closeAfter);
    const aggMessages = [];

    for (const [key, w] of windows.entries()) {
      if (w.windowStart <= cutoff) {
        aggMessages.push({
          key:   w.tenantId,
          value: JSON.stringify(windowToAggEvent(w)),
        });
        windows.delete(key);
      }
    }

    if (aggMessages.length > 0) {
      await producer.send({ topic: CONFIG.kafka.aggTopic, messages: aggMessages });
      log.debug({ count: aggMessages.length }, 'Flushed aggregated windows');
    }
  }, CONFIG.window.flushMs);

  // Consume metrics.raw
  await consumer.run({
    eachBatch: async ({ batch: kafkaBatch, resolveOffset, heartbeat }) => {
      const alertMessages = [];

      for (const message of kafkaBatch.messages) {
        let event;
        try {
          event = JSON.parse(message.value.toString());
        } catch (err) {
          await producer.send({
            topic:    CONFIG.kafka.dlqTopic,
            messages: [{ key: 'parse-error', value: message.value }],
          });
          resolveOffset(message.offset);
          continue;
        }

        if (!event.metric_name || event.value === undefined || !event.tenant_id) {
          resolveOffset(message.offset);
          continue;
        }

        // 1. Update window accumulator
        const ws  = windowStart(event.timestamp || Date.now());
        const wk  = windowKey(event.tenant_id, event.metric_name, event.cluster_id, ws);
        updateWindow(wk, event.value, event.tenant_id, event.metric_name, event.cluster_id, ws);

        // 2. Check for anomaly
        const bk   = baselineKey(event.tenant_id, event.metric_name);
        const hist = updateBaseline(bk, event.value);
        const z    = zScore(event.value, hist);

        if (Math.abs(z) > CONFIG.anomaly.zThreshold) {
          alertMessages.push({
            key:   event.tenant_id,
            value: JSON.stringify(buildAlert(event, z, hist)),
          });
          log.info({ metric: event.metric_name, z, tenant: event.tenant_id }, 'Anomaly detected');
        }

        resolveOffset(message.offset);
        await heartbeat();
      }

      if (alertMessages.length > 0) {
        await producer.send({ topic: CONFIG.kafka.alertTopic, messages: alertMessages });
      }
    },
  });

  process.on('SIGTERM', async () => {
    log.info('SIGTERM — shutting down stream processor');
    clearInterval(flushInterval);
    await consumer.disconnect();
    await producer.disconnect();
    process.exit(0);
  });
}

start().catch(err => {
  log.error({ err }, 'Fatal error in stream processor');
  process.exit(1);
});

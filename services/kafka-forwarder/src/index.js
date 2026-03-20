'use strict';

const express   = require('express');
const { Kafka } = require('kafkajs');
const protobuf  = require('protobufjs');
const path      = require('path');
const crypto    = require('crypto');
const pino      = require('pino');

const log = pino({ level: process.env.LOG_LEVEL || 'info' });

// ── Config ────────────────────────────────────────────────────────────────
const CONFIG = {
  port:       parseInt(process.env.PORT || '9201'),
  clusterId:  process.env.CLUSTER_ID  || 'unknown-cluster',
  tenantId:   process.env.TENANT_ID   || 'default',
  kafka: {
    brokers:  (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
    topic:    process.env.KAFKA_TOPIC   || 'metrics.raw',
    clientId: `kafka-forwarder-${process.env.CLUSTER_ID || 'local'}`,
  },
  batchSize:  parseInt(process.env.BATCH_SIZE  || '200'),
  flushMs:    parseInt(process.env.FLUSH_MS    || '1000'),
};

// ── Kafka producer ────────────────────────────────────────────────────────
const kafka    = new Kafka({ clientId: CONFIG.kafka.clientId, brokers: CONFIG.kafka.brokers });
const producer = kafka.producer({ idempotent: true, maxInFlightRequests: 5 });

let batch       = [];
let flushTimer  = null;
let connected   = false;

async function connectProducer() {
  await producer.connect();
  connected = true;
  log.info({ brokers: CONFIG.kafka.brokers }, 'Kafka producer connected');
}

async function flushBatch() {
  if (!connected || batch.length === 0) return;
  const toSend = batch.splice(0, batch.length);
  try {
    await producer.send({
      topic:    CONFIG.kafka.topic,
      messages: toSend.map(evt => ({
        key:   evt.tenant_id,
        value: JSON.stringify(evt),
      })),
    });
    log.debug({ count: toSend.length }, 'Flushed batch to Kafka');
  } catch (err) {
    log.error({ err, count: toSend.length }, 'Failed to flush batch — re-queuing');
    batch = toSend.concat(batch);
  }
}

function queueEvent(evt) {
  batch.push(evt);
  if (batch.length >= CONFIG.batchSize) {
    flushBatch().catch(err => log.error({ err }, 'Flush error'));
  }
}

// ── Prometheus remote_write decoder ──────────────────────────────────────
// Minimal protobuf schema for Prometheus WriteRequest
// Full schema: https://github.com/prometheus/prometheus/blob/main/prompb/types.proto
const PROTO_SCHEMA = `
  syntax = "proto3";
  message Label   { string name = 1; string value = 2; }
  message Sample  { double value = 1; int64 timestamp = 2; }
  message TimeSeries { repeated Label labels = 1; repeated Sample samples = 2; }
  message WriteRequest { repeated TimeSeries timeseries = 1; }
`;

let WriteRequest;
(async () => {
  const root = protobuf.parse(PROTO_SCHEMA).root;
  WriteRequest = root.lookupType('WriteRequest');
})();

function decodeWriteRequest(buf) {
  let decompressed;
  try {
    const snappy = require('snappyjs');
    decompressed  = snappy.uncompress(buf);
  } catch {
    // Some clients send uncompressed
    decompressed = buf;
  }
  return WriteRequest.decode(decompressed);
}

function normaliseMetricName(name) {
  return name.toLowerCase().replace(/_/g, '.').replace(/[^a-z0-9.]/g, '');
}

// ── HTTP server ───────────────────────────────────────────────────────────
const app = express();

// Health check
app.get('/healthz', (_req, res) => {
  res.json({ status: 'ok', cluster: CONFIG.clusterId, connected });
});

// Prometheus remote_write endpoint
app.post('/write', express.raw({ type: '*/*', limit: '16mb' }), async (req, res) => {
  try {
    const wr = decodeWriteRequest(req.body);
    for (const ts of wr.timeseries || []) {
      const labels     = Object.fromEntries((ts.labels || []).map(l => [l.name, l.value]));
      const metricName = normaliseMetricName(labels.__name__ || 'unknown');
      const tags       = Object.fromEntries(
        Object.entries(labels).filter(([k]) => k !== '__name__')
      );
      tags.cluster_id = CONFIG.clusterId;
      tags.source     = 'prometheus';

      for (const sample of ts.samples || []) {
        if (isNaN(sample.value) || !isFinite(sample.value)) continue;
        queueEvent({
          event_id:    crypto.randomUUID(),
          tenant_id:   CONFIG.tenantId,
          metric_name: metricName,
          value:       sample.value,
          unit:        'count',
          timestamp:   new Date(Number(sample.timestamp)).toISOString(),
          tags,
          cluster_id:  CONFIG.clusterId,
          source:      'prometheus',
        });
      }
    }
    res.sendStatus(204);
  } catch (err) {
    log.error({ err }, 'Failed to decode remote_write payload');
    res.status(400).json({ error: err.message });
  }
});

// Direct JSON push (for SDK / application-level metrics)
app.post('/emit', express.json({ limit: '1mb' }), async (req, res) => {
  const events = Array.isArray(req.body) ? req.body : [req.body];
  for (const e of events) {
    if (!e.metric_name || e.value === undefined) continue;
    queueEvent({
      event_id:    e.event_id    || crypto.randomUUID(),
      tenant_id:   e.tenant_id  || CONFIG.tenantId,
      metric_name: e.metric_name,
      value:       Number(e.value),
      unit:        e.unit        || 'count',
      timestamp:   e.timestamp  || new Date().toISOString(),
      tags:        { ...(e.tags || {}), cluster_id: CONFIG.clusterId, source: 'sdk' },
      cluster_id:  CONFIG.clusterId,
      source:      'sdk',
    });
  }
  res.json({ queued: events.length });
});

// ── Start ─────────────────────────────────────────────────────────────────
async function start() {
  await connectProducer();
  flushTimer = setInterval(() => {
    flushBatch().catch(err => log.error({ err }, 'Periodic flush error'));
  }, CONFIG.flushMs);

  app.listen(CONFIG.port, () => {
    log.info({ port: CONFIG.port, cluster: CONFIG.clusterId }, 'Kafka forwarder listening');
  });
}

process.on('SIGTERM', async () => {
  log.info('SIGTERM received — flushing and shutting down');
  clearInterval(flushTimer);
  await flushBatch();
  await producer.disconnect();
  process.exit(0);
});

start().catch(err => {
  log.error({ err }, 'Fatal startup error');
  process.exit(1);
});

'use strict';

const { Kafka }    = require('kafkajs');
const { Pool }     = require('pg');
const nodemailer   = require('nodemailer');
const fetch        = require('node-fetch');
const pino         = require('pino');

const log = pino({ level: process.env.LOG_LEVEL || 'info' });

// ── Config ────────────────────────────────────────────────────────────────
const CONFIG = {
  kafka: {
    brokers:  (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
    groupId:  process.env.KAFKA_GROUP_ID || 'pulseboard-alert-sink',
    topic:    process.env.KAFKA_TOPIC    || 'alerts.triggered',
  },
  db: {
    connectionString: process.env.DATABASE_URL ||
      'postgresql://pulseboard_app:changeme@localhost:5432/pulseboard',
    max: parseInt(process.env.DB_POOL_MAX || '10'),
  },
  email: {
    enabled: process.env.SMTP_HOST ? true : false,
    host:    process.env.SMTP_HOST    || '',
    port:    parseInt(process.env.SMTP_PORT   || '587'),
    user:    process.env.SMTP_USER    || '',
    pass:    process.env.SMTP_PASS    || '',
    from:    process.env.SMTP_FROM    || 'alerts@pulseboard.io',
  },
  slack: {
    enabled:    process.env.SLACK_WEBHOOK ? true : false,
    webhookUrl: process.env.SLACK_WEBHOOK || '',
  },
  dedup: {
    windowMs: parseInt(process.env.DEDUP_WINDOW_MS || String(5 * 60 * 1000)), // 5 min
  },
};

// ── Postgres pool ─────────────────────────────────────────────────────────
const pool = new Pool({
  connectionString: CONFIG.db.connectionString,
  max:              CONFIG.db.max,
});

pool.on('error', (err) => log.error({ err }, 'DB pool error'));

async function waitForDb(retries = 10) {
  for (let i = 0; i < retries; i++) {
    try {
      await pool.query('SELECT 1');
      log.info('Postgres connected');
      return;
    } catch {
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  throw new Error('Cannot connect to Postgres');
}

// ── Email transporter ─────────────────────────────────────────────────────
const transporter = CONFIG.email.enabled
  ? nodemailer.createTransport({
      host:   CONFIG.email.host,
      port:   CONFIG.email.port,
      secure: CONFIG.email.port === 465,
      auth:   { user: CONFIG.email.user, pass: CONFIG.email.pass },
    })
  : null;

// ── Deduplication cache ───────────────────────────────────────────────────
// Prevent re-notifying the same alert within the dedup window
const dedupCache = new Map(); // key → last notified timestamp

function isDuplicate(tenantId, metricName, severity) {
  const key = `${tenantId}|${metricName}|${severity}`;
  const last = dedupCache.get(key);
  if (last && Date.now() - last < CONFIG.dedup.windowMs) return true;
  dedupCache.set(key, Date.now());
  return false;
}

// Periodically clean the dedup cache
setInterval(() => {
  const cutoff = Date.now() - CONFIG.dedup.windowMs * 2;
  for (const [k, ts] of dedupCache.entries()) {
    if (ts < cutoff) dedupCache.delete(k);
  }
}, 60000);

// ── Alert persistence ─────────────────────────────────────────────────────
async function persistAlert(alert) {
  const { rows } = await pool.query(
    `INSERT INTO alerts
       (tenant_id, metric_name, triggered_at, value, baseline_avg, z_score,
        severity, tags, cluster_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     RETURNING id`,
    [
      alert.tenant_id,
      alert.metric_name,
      alert.triggered_at || new Date().toISOString(),
      alert.value,
      alert.baseline_avg  ?? null,
      alert.z_score       ?? null,
      alert.severity      || 'warning',
      JSON.stringify(alert.tags || {}),
      alert.cluster_id    || null,
    ]
  );
  return rows[0].id;
}

// ── Look up notification rules for this tenant + metric ───────────────────
async function getAlertRules(tenantId, metricName) {
  const { rows } = await pool.query(
    `SELECT notify_email, notify_slack
     FROM   alert_rules
     WHERE  tenant_id   = $1
       AND  metric_name = $2
       AND  is_active   = TRUE
     LIMIT 10`,
    [tenantId, metricName]
  );
  return rows;
}

// ── Notification dispatchers ──────────────────────────────────────────────
async function sendEmail(recipients, alert, alertId) {
  if (!transporter || !recipients?.length) return;
  try {
    const severityEmoji = alert.severity === 'critical' ? '🔴' : '🟡';
    await transporter.sendMail({
      from:    CONFIG.email.from,
      to:      recipients.join(','),
      subject: `${severityEmoji} [PulseBoard] ${alert.severity.toUpperCase()} — ${alert.metric_name}`,
      text: [
        `Alert ID:   ${alertId}`,
        `Metric:     ${alert.metric_name}`,
        `Severity:   ${alert.severity}`,
        `Value:      ${alert.value}`,
        `Baseline:   ${alert.baseline_avg?.toFixed(2) ?? 'N/A'}`,
        `Z-score:    ${alert.z_score?.toFixed(2) ?? 'N/A'}`,
        `Cluster:    ${alert.cluster_id || 'N/A'}`,
        `Time:       ${alert.triggered_at}`,
        `Tags:       ${JSON.stringify(alert.tags || {})}`,
      ].join('\n'),
    });
    log.info({ alertId, recipients }, 'Email notification sent');
  } catch (err) {
    log.error({ err, alertId }, 'Email send failed');
  }
}

async function sendSlack(webhookUrl, alert, alertId) {
  if (!webhookUrl) return;
  const color = alert.severity === 'critical' ? '#E24B4A' : '#EF9F27';
  try {
    await fetch(webhookUrl, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attachments: [{
          color,
          title:  `[PulseBoard] ${alert.severity.toUpperCase()} — ${alert.metric_name}`,
          fields: [
            { title: 'Value',    value: String(alert.value),                        short: true },
            { title: 'Baseline', value: alert.baseline_avg?.toFixed(2) ?? 'N/A',   short: true },
            { title: 'Z-score',  value: alert.z_score?.toFixed(2)      ?? 'N/A',   short: true },
            { title: 'Cluster',  value: alert.cluster_id || 'N/A',                 short: true },
            { title: 'Alert ID', value: alertId,                                   short: false },
          ],
          footer: 'PulseBoard Alerts',
          ts:     Math.floor(new Date(alert.triggered_at).getTime() / 1000),
        }],
      }),
    });
    log.info({ alertId }, 'Slack notification sent');
  } catch (err) {
    log.error({ err, alertId }, 'Slack send failed');
  }
}

// ── Process a single alert event ──────────────────────────────────────────
async function processAlert(alert) {
  // 1. Persist to Postgres
  const alertId = await persistAlert(alert);
  log.info({ alertId, metric: alert.metric_name, severity: alert.severity }, 'Alert persisted');

  // 2. Deduplication check before notifying
  if (isDuplicate(alert.tenant_id, alert.metric_name, alert.severity)) {
    log.debug({ alertId }, 'Duplicate — skip notification');
    return;
  }

  // 3. Look up tenant notification rules
  const rules = await getAlertRules(alert.tenant_id, alert.metric_name);

  // Collect all unique email / slack targets
  const emails = [...new Set(rules.flatMap(r => r.notify_email || []))];
  const slackUrls = [...new Set(rules.map(r => r.notify_slack).filter(Boolean))];

  // 4. Dispatch notifications
  await sendEmail(emails, alert, alertId);
  for (const url of slackUrls) {
    await sendSlack(url, alert, alertId);
  }

  // 5. Also notify default channels from env if configured
  if (CONFIG.slack.enabled && slackUrls.length === 0) {
    await sendSlack(CONFIG.slack.webhookUrl, alert, alertId);
  }
}

// ── Main ──────────────────────────────────────────────────────────────────
async function start() {
  await waitForDb();

  const kafka    = new Kafka({ clientId: 'alert-sink', brokers: CONFIG.kafka.brokers });
  const consumer = kafka.consumer({ groupId: CONFIG.kafka.groupId });

  await consumer.connect();
  await consumer.subscribe({ topic: CONFIG.kafka.topic, fromBeginning: false });

  log.info({ topic: CONFIG.kafka.topic }, 'Alert sink started');

  await consumer.run({
    eachMessage: async ({ message }) => {
      let alert;
      try {
        alert = JSON.parse(message.value.toString());
      } catch (err) {
        log.warn({ err }, 'Could not parse alert message');
        return;
      }

      if (!alert.tenant_id || !alert.metric_name) {
        log.warn({ alert }, 'Invalid alert schema');
        return;
      }

      await processAlert(alert).catch(err =>
        log.error({ err, alert }, 'Alert processing failed')
      );
    },
  });

  process.on('SIGTERM', async () => {
    log.info('SIGTERM — shutting down alert sink');
    await consumer.disconnect();
    await pool.end();
    process.exit(0);
  });
}

start().catch(err => {
  log.error({ err }, 'Fatal alert-sink error');
  process.exit(1);
});

// src/components/Alerts.js
import React from 'react';
import { formatDistanceToNow } from 'date-fns';
import { useAlerts } from '../hooks/useMetrics';

const SEVERITY_STYLE = {
  critical: { background: '#2d0a0a', color: '#f87171', border: '#7f1d1d' },
  warning:  { background: '#1c1208', color: '#fbbf24', border: '#78350f' },
  info:     { background: '#0c1a2e', color: '#60a5fa', border: '#1e3a5f' },
};

export default function Alerts({ tenantId }) {
  const { alerts, loading, acknowledge } = useAlerts(tenantId);

  if (loading) return <div style={styles.empty}>Loading alerts...</div>;

  return (
    <div>
      <div style={styles.header}>
        <h1 style={styles.h1}>Active alerts</h1>
        <span style={styles.count}>{alerts.length} unacknowledged</span>
      </div>

      {alerts.length === 0
        ? <div style={styles.empty}>No active alerts. All clear.</div>
        : alerts.map(alert => {
          const sev = SEVERITY_STYLE[alert.severity] || SEVERITY_STYLE.info;
          return (
            <div key={alert.id} style={{ ...styles.alertCard, background: sev.background, borderColor: sev.border }}>
              <div style={styles.alertTop}>
                <span style={{ ...styles.sevBadge, color: sev.color, borderColor: sev.border }}>
                  {alert.severity.toUpperCase()}
                </span>
                <span style={styles.metricName}>{alert.metric_name}</span>
                <span style={styles.timeAgo}>
                  {formatDistanceToNow(new Date(alert.triggered_at), { addSuffix: true })}
                </span>
                <button style={styles.ackBtn} onClick={() => acknowledge(alert.id)}>
                  Acknowledge
                </button>
              </div>
              <div style={styles.alertBody}>
                <span style={styles.detail}>Value: <strong>{Number(alert.value).toFixed(2)}</strong></span>
                <span style={styles.detail}>Baseline avg: <strong>{alert.baseline_avg?.toFixed(2) || '—'}</strong></span>
                <span style={styles.detail}>Z-score: <strong>{alert.z_score?.toFixed(1) || '—'}</strong></span>
                {alert.cluster_id && <span style={styles.detail}>Cluster: <strong>{alert.cluster_id}</strong></span>}
                {alert.tags && Object.entries(alert.tags).slice(0,3).map(([k,v]) => (
                  <span key={k} style={styles.tag}>{k}={v}</span>
                ))}
              </div>
            </div>
          );
        })}
    </div>
  );
}

const styles = {
  header:     { display:'flex', alignItems:'center', gap:'12px', marginBottom:'24px' },
  h1:         { margin:0, fontSize:'22px', fontWeight:'500', color:'#F1F5F9' },
  count:      { padding:'3px 10px', borderRadius:'20px', fontSize:'12px', background:'#1E293B', color:'#94A3B8', border:'1px solid #334155' },
  empty:      { color:'#475569', padding:'40px 0', textAlign:'center', fontSize:'14px' },
  alertCard:  { border:'1px solid', borderRadius:'10px', padding:'14px 16px', marginBottom:'10px' },
  alertTop:   { display:'flex', alignItems:'center', gap:'10px', marginBottom:'8px', flexWrap:'wrap' },
  sevBadge:   { fontSize:'11px', fontWeight:'700', padding:'2px 8px', border:'1px solid', borderRadius:'4px', letterSpacing:'.06em' },
  metricName: { fontSize:'14px', fontWeight:'500', color:'#E2E8F0', flex:1 },
  timeAgo:    { fontSize:'12px', color:'#64748B' },
  ackBtn:     { padding:'4px 12px', fontSize:'12px', borderRadius:'6px', border:'1px solid #334155',
                background:'transparent', color:'#94A3B8', cursor:'pointer' },
  alertBody:  { display:'flex', gap:'16px', flexWrap:'wrap' },
  detail:     { fontSize:'12px', color:'#94A3B8' },
  tag:        { fontSize:'11px', padding:'2px 6px', background:'#1E293B', borderRadius:'4px', color:'#64748B' },
};

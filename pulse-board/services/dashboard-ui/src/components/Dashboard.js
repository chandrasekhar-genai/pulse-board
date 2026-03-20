// src/components/Dashboard.js
import React from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, AreaChart, Area,
} from 'recharts';
import { format } from 'date-fns';
import { useLiveMetrics, useTimeSeries, useTopMetrics } from '../hooks/useMetrics';

export default function Dashboard({ tenantId }) {
  const { events, connected } = useLiveMetrics(tenantId, ['http.response_time', 'pod.cpu_usage']);
  const { data: rtData }      = useTimeSeries(tenantId, 'http.response_time', 60);
  const { data: cpuData }     = useTimeSeries(tenantId, 'pod.cpu_usage',      60);
  const { metrics: topMetrics } = useTopMetrics(tenantId);

  const fmtTime = (t) => {
    try { return format(new Date(t), 'HH:mm'); } catch { return t; }
  };

  return (
    <div>
      {/* ── Header ── */}
      <div style={styles.header}>
        <h1 style={styles.h1}>Live dashboard</h1>
        <span style={{ ...styles.badge, background: connected ? '#052e16' : '#1c0a00',
          color: connected ? '#4ade80' : '#fb923c' }}>
          {connected ? '● Live' : '○ Connecting'}
        </span>
      </div>

      {/* ── Stat cards ── */}
      <div style={styles.cardGrid}>
        {topMetrics.slice(0, 4).map(m => (
          <div key={m.metric_name} style={styles.statCard}>
            <div style={styles.statLabel}>{m.metric_name}</div>
            <div style={styles.statValue}>{m.overall_avg?.toFixed(1)}</div>
            <div style={styles.statSub}>{m.total_events?.toLocaleString()} events / 24h</div>
          </div>
        ))}
      </div>

      {/* ── Charts ── */}
      <div style={styles.chartGrid}>
        <div style={styles.chartCard}>
          <div style={styles.chartTitle}>HTTP response time — p95 (ms)</div>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={rtData} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="rtGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor="#3B82F6" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
              <XAxis dataKey="bucket" tickFormatter={fmtTime} tick={{ fill: '#64748B', fontSize: 11 }} />
              <YAxis tick={{ fill: '#64748B', fontSize: 11 }} />
              <Tooltip
                contentStyle={{ background: '#1E293B', border: '1px solid #334155', borderRadius: '6px' }}
                labelStyle={{ color: '#94A3B8' }}
                itemStyle={{ color: '#60A5FA' }}
                labelFormatter={fmtTime}
              />
              <Area type="monotone" dataKey="p95" stroke="#3B82F6" fill="url(#rtGrad)" strokeWidth={2} dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div style={styles.chartCard}>
          <div style={styles.chartTitle}>Pod CPU usage — avg %</div>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={cpuData} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
              <XAxis dataKey="bucket" tickFormatter={fmtTime} tick={{ fill: '#64748B', fontSize: 11 }} />
              <YAxis domain={[0, 100]} tick={{ fill: '#64748B', fontSize: 11 }} />
              <Tooltip
                contentStyle={{ background: '#1E293B', border: '1px solid #334155', borderRadius: '6px' }}
                labelFormatter={fmtTime}
                itemStyle={{ color: '#34D399' }}
              />
              <Line type="monotone" dataKey="avg_val" stroke="#10B981" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ── Live event feed ── */}
      <div style={styles.chartCard}>
        <div style={styles.chartTitle}>Live event feed</div>
        <div style={styles.feed}>
          {events.length === 0
            ? <div style={styles.empty}>Waiting for events...</div>
            : events.slice(0, 30).map((e, i) => (
              <div key={i} style={styles.feedRow}>
                <span style={styles.feedTime}>{fmtTime(e.timestamp)}</span>
                <span style={styles.feedMetric}>{e.metric_name}</span>
                <span style={styles.feedVal}>{Number(e.value).toFixed(2)}</span>
                <span style={styles.feedTag}>{e.tags?.cluster_id || e.tags?.service || ''}</span>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}

const styles = {
  header:      { display:'flex', alignItems:'center', gap:'12px', marginBottom:'24px' },
  h1:          { margin:0, fontSize:'22px', fontWeight:'500', color:'#F1F5F9' },
  badge:       { padding:'4px 10px', borderRadius:'20px', fontSize:'12px', fontWeight:'500' },
  cardGrid:    { display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(180px, 1fr))', gap:'12px', marginBottom:'20px' },
  statCard:    { background:'#1E293B', border:'1px solid #334155', borderRadius:'10px', padding:'16px' },
  statLabel:   { fontSize:'11px', color:'#64748B', marginBottom:'6px', textTransform:'uppercase', letterSpacing:'.04em' },
  statValue:   { fontSize:'28px', fontWeight:'500', color:'#F1F5F9', marginBottom:'4px' },
  statSub:     { fontSize:'11px', color:'#475569' },
  chartGrid:   { display:'grid', gridTemplateColumns:'1fr 1fr', gap:'16px', marginBottom:'20px' },
  chartCard:   { background:'#1E293B', border:'1px solid #334155', borderRadius:'10px', padding:'16px' },
  chartTitle:  { fontSize:'13px', color:'#94A3B8', marginBottom:'12px', fontWeight:'500' },
  feed:        { maxHeight:'240px', overflowY:'auto' },
  feedRow:     { display:'flex', gap:'12px', padding:'6px 0', borderBottom:'1px solid #1E293B', fontSize:'12px' },
  feedTime:    { color:'#475569', minWidth:'40px' },
  feedMetric:  { color:'#60A5FA', flex:1 },
  feedVal:     { color:'#F1F5F9', minWidth:'70px', textAlign:'right' },
  feedTag:     { color:'#475569', minWidth:'100px' },
  empty:       { color:'#475569', padding:'20px 0', textAlign:'center', fontSize:'13px' },
};

// src/components/Explorer.js
import React, { useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { format } from 'date-fns';
import { useTimeSeries } from '../hooks/useMetrics';

const WINDOWS = [
  { label: '30 min', value: 30 },
  { label: '1 hr',  value: 60 },
  { label: '6 hr',  value: 360 },
  { label: '24 hr', value: 1440 },
];

const SERIES_COLORS = ['#3B82F6','#10B981','#F59E0B','#EF4444','#8B5CF6'];

export default function Explorer({ tenantId }) {
  const [metric,  setMetric]  = useState('http.response_time');
  const [window_, setWindow]  = useState(60);
  const [field,   setField]   = useState('p95');
  const { data, loading, error } = useTimeSeries(tenantId, metric, window_);

  const fmtTime = t => { try { return format(new Date(t), window_ <= 60 ? 'HH:mm' : 'MM/dd HH:mm'); } catch { return t; } };

  return (
    <div>
      <div style={styles.header}>
        <h1 style={styles.h1}>Metric explorer</h1>
      </div>

      {/* ── Controls ── */}
      <div style={styles.controls}>
        <div style={styles.controlGroup}>
          <label style={styles.label}>Metric name</label>
          <input
            style={styles.input}
            value={metric}
            onChange={e => setMetric(e.target.value)}
            placeholder="e.g. http.response_time"
          />
        </div>
        <div style={styles.controlGroup}>
          <label style={styles.label}>Time window</label>
          <div style={styles.btnGroup}>
            {WINDOWS.map(w => (
              <button key={w.value}
                style={{ ...styles.btn, ...(window_ === w.value ? styles.btnActive : {}) }}
                onClick={() => setWindow(w.value)}>
                {w.label}
              </button>
            ))}
          </div>
        </div>
        <div style={styles.controlGroup}>
          <label style={styles.label}>Series</label>
          <div style={styles.btnGroup}>
            {['avg_val','max_val','p95','p99'].map(f => (
              <button key={f}
                style={{ ...styles.btn, ...(field === f ? styles.btnActive : {}) }}
                onClick={() => setField(f)}>
                {f}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Chart ── */}
      <div style={styles.chartCard}>
        <div style={styles.chartTitle}>
          {metric} — {field}
          {loading && <span style={styles.loadingDot}> ···</span>}
          {error   && <span style={{ color:'#f87171', marginLeft:'8px', fontSize:'12px' }}>{error}</span>}
        </div>
        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={data} margin={{ top:5, right:20, left:0, bottom:0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
            <XAxis dataKey="bucket" tickFormatter={fmtTime} tick={{ fill:'#64748B', fontSize:11 }} />
            <YAxis tick={{ fill:'#64748B', fontSize:11 }} />
            <Tooltip
              contentStyle={{ background:'#1E293B', border:'1px solid #334155', borderRadius:'6px' }}
              labelFormatter={fmtTime}
              itemStyle={{ color: SERIES_COLORS[0] }}
            />
            <Legend wrapperStyle={{ fontSize:'12px', color:'#94A3B8' }} />
            <Line type="monotone" dataKey={field} name={field}
              stroke={SERIES_COLORS[0]} strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* ── Raw data table ── */}
      {data.length > 0 && (
        <div style={styles.chartCard}>
          <div style={styles.chartTitle}>Raw data — last {Math.min(data.length, 20)} buckets</div>
          <div style={{ overflowX:'auto' }}>
            <table style={styles.table}>
              <thead>
                <tr>
                  {['bucket','avg_val','max_val','min_val','p95','p99','sample_count'].map(col => (
                    <th key={col} style={styles.th}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.slice(-20).reverse().map((row, i) => (
                  <tr key={i}>
                    <td style={styles.td}>{fmtTime(row.bucket)}</td>
                    <td style={styles.td}>{row.avg_val?.toFixed(2)}</td>
                    <td style={styles.td}>{row.max_val?.toFixed(2)}</td>
                    <td style={styles.td}>{row.min_val?.toFixed(2)}</td>
                    <td style={styles.td}>{row.p95?.toFixed(2)}</td>
                    <td style={styles.td}>{row.p99?.toFixed(2)}</td>
                    <td style={styles.td}>{row.sample_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  header:       { display:'flex', alignItems:'center', marginBottom:'24px' },
  h1:           { margin:0, fontSize:'22px', fontWeight:'500', color:'#F1F5F9' },
  controls:     { display:'flex', gap:'20px', flexWrap:'wrap', marginBottom:'20px',
                  background:'#1E293B', border:'1px solid #334155', borderRadius:'10px', padding:'16px' },
  controlGroup: { display:'flex', flexDirection:'column', gap:'6px' },
  label:        { fontSize:'11px', color:'#64748B', textTransform:'uppercase', letterSpacing:'.05em' },
  input:        { background:'#0F172A', border:'1px solid #334155', borderRadius:'6px',
                  color:'#E2E8F0', padding:'6px 10px', fontSize:'13px', width:'220px' },
  btnGroup:     { display:'flex', gap:'4px' },
  btn:          { padding:'5px 12px', fontSize:'12px', borderRadius:'6px', border:'1px solid #334155',
                  background:'transparent', color:'#94A3B8', cursor:'pointer' },
  btnActive:    { background:'#1D4ED8', borderColor:'#3B82F6', color:'#DBEAFE' },
  chartCard:    { background:'#1E293B', border:'1px solid #334155', borderRadius:'10px',
                  padding:'16px', marginBottom:'16px' },
  chartTitle:   { fontSize:'13px', color:'#94A3B8', marginBottom:'12px', fontWeight:'500' },
  loadingDot:   { color:'#3B82F6' },
  table:        { width:'100%', borderCollapse:'collapse', fontSize:'12px' },
  th:           { padding:'8px 10px', textAlign:'left', color:'#64748B', borderBottom:'1px solid #334155',
                  fontWeight:'500', textTransform:'uppercase', letterSpacing:'.04em', fontSize:'11px' },
  td:           { padding:'7px 10px', color:'#CBD5E1', borderBottom:'1px solid #1E293B' },
};

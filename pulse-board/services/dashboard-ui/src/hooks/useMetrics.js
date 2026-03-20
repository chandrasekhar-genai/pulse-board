// src/hooks/useMetrics.js
import { useState, useEffect, useRef, useCallback } from 'react';
import config from '../config';

// ── REST fetch helper ─────────────────────────────────────────────────────
export async function apiFetch(path, options = {}) {
  const res = await fetch(`${config.apiUrl}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  });
  if (!res.ok) throw new Error(`API error ${res.status}: ${await res.text()}`);
  return res.json();
}

// ── Live metrics via WebSocket ────────────────────────────────────────────
export function useLiveMetrics(tenantId, metricNames = []) {
  const [events, setEvents]     = useState([]);
  const [connected, setConn]    = useState(false);
  const wsRef                   = useRef(null);
  const MAX_EVENTS               = 200;

  useEffect(() => {
    if (!tenantId) return;

    const url = `${config.wsUrl}/ws/metrics?tenant=${tenantId}&metrics=${metricNames.join(',')}`;
    const ws  = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen  = () => setConn(true);
    ws.onclose = () => setConn(false);
    ws.onerror = (e) => console.error('WS error', e);
    ws.onmessage = (e) => {
      try {
        const evt = JSON.parse(e.data);
        setEvents(prev => [evt, ...prev].slice(0, MAX_EVENTS));
      } catch { /* ignore malformed */ }
    };

    return () => ws.close();
  }, [tenantId, metricNames.join(',')]);

  return { events, connected };
}

// ── Time-series data for charts ───────────────────────────────────────────
export function useTimeSeries(tenantId, metricName, windowMinutes = 60) {
  const [data,    setData]    = useState([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(null);

  const fetchData = useCallback(async () => {
    if (!tenantId || !metricName) return;
    try {
      setLoading(true);
      const result = await apiFetch(
        `/api/metrics/timeseries?tenant=${tenantId}&metric=${metricName}&window=${windowMinutes}m`
      );
      setData(result.data || []);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [tenantId, metricName, windowMinutes]);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30000); // refresh every 30s
    return () => clearInterval(interval);
  }, [fetchData]);

  return { data, loading, error, refresh: fetchData };
}

// ── Unacknowledged alerts ─────────────────────────────────────────────────
export function useAlerts(tenantId) {
  const [alerts,  setAlerts]  = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchAlerts = useCallback(async () => {
    if (!tenantId) return;
    try {
      const result = await apiFetch(`/api/alerts?tenant=${tenantId}&acked=false`);
      setAlerts(result.alerts || []);
    } catch (err) {
      console.error('Failed to fetch alerts', err);
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  const acknowledge = useCallback(async (alertId) => {
    await apiFetch(`/api/alerts/${alertId}/acknowledge`, { method: 'POST' });
    setAlerts(prev => prev.filter(a => a.id !== alertId));
  }, []);

  useEffect(() => {
    fetchAlerts();
    const interval = setInterval(fetchAlerts, 15000);
    return () => clearInterval(interval);
  }, [fetchAlerts]);

  return { alerts, loading, acknowledge, refresh: fetchAlerts };
}

// ── Top metrics summary ───────────────────────────────────────────────────
export function useTopMetrics(tenantId) {
  const [metrics, setMetrics] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!tenantId) return;
    apiFetch(`/api/metrics/top?tenant=${tenantId}&hours=24`)
      .then(r => setMetrics(r.metrics || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [tenantId]);

  return { metrics, loading };
}

// src/App.js
import React, { useState } from 'react';
import { BrowserRouter, Routes, Route, NavLink } from 'react-router-dom';
import Dashboard  from './components/Dashboard';
import Alerts     from './components/Alerts';
import Explorer   from './components/Explorer';

const TENANT_ID = 'org-koreai'; // In production, derive from auth token

export default function App() {
  const [tenant] = useState(TENANT_ID);

  return (
    <BrowserRouter>
      <div style={styles.shell}>
        {/* ── Sidebar ── */}
        <nav style={styles.sidebar}>
          <div style={styles.logo}>PulseBoard</div>
          <NavLink to="/"         style={navStyle} end>Dashboard</NavLink>
          <NavLink to="/alerts"   style={navStyle}>Alerts</NavLink>
          <NavLink to="/explorer" style={navStyle}>Explorer</NavLink>
        </nav>

        {/* ── Main content ── */}
        <main style={styles.main}>
          <Routes>
            <Route path="/"         element={<Dashboard  tenantId={tenant} />} />
            <Route path="/alerts"   element={<Alerts     tenantId={tenant} />} />
            <Route path="/explorer" element={<Explorer   tenantId={tenant} />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}

const navStyle = ({ isActive }) => ({
  display:      'block',
  padding:      '10px 20px',
  color:        isActive ? '#60A5FA' : '#94A3B8',
  textDecoration: 'none',
  borderLeft:   isActive ? '3px solid #60A5FA' : '3px solid transparent',
  fontSize:     '14px',
  fontWeight:   isActive ? '500' : '400',
});

const styles = {
  shell: {
    display:        'flex',
    height:         '100vh',
    background:     '#0F172A',
    color:          '#E2E8F0',
    fontFamily:     '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  sidebar: {
    width:          '200px',
    background:     '#1E293B',
    borderRight:    '1px solid #334155',
    display:        'flex',
    flexDirection:  'column',
    padding:        '0 0 20px',
    flexShrink:     0,
  },
  logo: {
    padding:        '20px',
    fontSize:       '18px',
    fontWeight:     '700',
    color:          '#F1F5F9',
    borderBottom:   '1px solid #334155',
    marginBottom:   '12px',
  },
  main: {
    flex:           1,
    overflow:       'auto',
    padding:        '24px',
  },
};

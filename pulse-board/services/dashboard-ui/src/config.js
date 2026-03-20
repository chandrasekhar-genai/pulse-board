// src/config.js
// Reads runtime env vars injected by Kubernetes init container
// Falls back to process.env for local development

const _env = window._env_ || {};

const config = {
  apiUrl:  _env.REACT_APP_API_URL  || process.env.REACT_APP_API_URL  || 'http://localhost:3001',
  wsUrl:   _env.REACT_APP_WS_URL   || process.env.REACT_APP_WS_URL   || 'ws://localhost:3001',
  version: _env.REACT_APP_VERSION  || process.env.REACT_APP_VERSION  || 'dev',
};

export default config;

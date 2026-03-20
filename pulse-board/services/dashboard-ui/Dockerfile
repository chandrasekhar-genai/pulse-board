# ── Stage 1: Build React app ──────────────────────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app

# Install dependencies first (layer cache)
COPY package*.json ./
RUN npm ci

# Copy source and build
COPY . .
RUN npm run build

# ── Stage 2: Serve with Nginx (non-root) ──────────────────────────────────
FROM nginx:1.25-alpine AS final

# Remove default nginx config — we mount ours via ConfigMap
RUN rm /etc/nginx/conf.d/default.conf \
    && rm -f /etc/nginx/nginx.conf

# Copy built assets
COPY --from=builder /app/build /usr/share/nginx/html

# Placeholder env-config.js — overwritten by init container at runtime
RUN echo 'window._env_ = {};' > /usr/share/nginx/html/env-config.js

# Nginx runs on port 8080 (non-root)
EXPOSE 8080

# The nginx.conf is mounted via Kubernetes ConfigMap volume
# so we just need the binary to start — config injected at runtime
CMD ["nginx", "-g", "daemon off;"]

#!/bin/sh
set -e

NGINX_CONF=/etc/nginx/conf.d/default.conf
CONFIG_JS=/usr/share/nginx/html/config.js

# ── 1. Generate runtime config.js ─────────────────────────────────────────────
# Frontend calls the backend directly via apiBaseUrl (no Nginx reverse proxy).
# Prefer API_BASE_URL; fall back to BACKEND_URL for compatibility.
RESOLVED_API_BASE_URL="${API_BASE_URL:-${BACKEND_URL:-}}"
cat > "$CONFIG_JS" <<EOF
window.__APP_CONFIG__ = {
  apiBaseUrl: "${RESOLVED_API_BASE_URL}",
  appName: "${APP_NAME:-Temperate}"
};
EOF

# ── 2. Install static SPA Nginx config ────────────────────────────────────────
cp /etc/nginx/nginx.conf.template "$NGINX_CONF"

# ── 3. Validate and start Nginx ────────────────────────────────────────────────
nginx -t
exec nginx -g 'daemon off;'

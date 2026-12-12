declare global {
  interface Window {
    __APP_CONFIG__?: {
      apiBaseUrl?: string
      appName?: string
    }
  }
}

const config = {
  // Runtime config (injected by docker/entrypoint.sh via /config.js) takes
  // precedence; build-time VITE_* vars are the fallback for local dev.
  apiBaseUrl: (window.__APP_CONFIG__?.apiBaseUrl || import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, ''),
  appName: window.__APP_CONFIG__?.appName || import.meta.env.VITE_APP_NAME || 'Temperate',
  defaultPageSize: 20,
  optionPageSize: 100,
} as const

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return config.apiBaseUrl ? `${config.apiBaseUrl}${normalizedPath}` : normalizedPath
}

export function apiOrigin(): string {
  if (!config.apiBaseUrl) return window.location.origin
  return new URL(config.apiBaseUrl, window.location.origin).origin
}

export default config

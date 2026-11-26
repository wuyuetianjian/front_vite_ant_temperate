import { useEffect, useRef } from 'react'
import config from '../config'
import client from '../api/client'

const POLL_INTERVAL = 30_000
const INITIAL_RECONNECT_MS = 3_000
const MAX_RECONNECT_MS = 30_000

type Options = {
  token: string | null
  onKicked: () => void
  onExpired?: () => void
}

function buildWSUrl(token: string): string {
  const base = config.apiBaseUrl
  if (base) {
    const wsBase = base.replace(/^http(s?)/, (_match: string, s: string) => `ws${s}`)
    return `${wsBase}/v1/ws?token=${encodeURIComponent(token)}`
  }
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
  return `${proto}://${window.location.host}/v1/ws?token=${encodeURIComponent(token)}`
}

export function useSessionWS({ token, onKicked, onExpired }: Options) {
  const onKickedRef = useRef(onKicked)
  const onExpiredRef = useRef(onExpired)
  const wsConnectedRef = useRef(false)

  useEffect(() => {
    onKickedRef.current = onKicked
    onExpiredRef.current = onExpired
  }, [onKicked, onExpired])

  // WebSocket: real-time kicked/expired notification from backend
  useEffect(() => {
    if (!token) return

    let stopped = false
    let terminated = false
    let ws: WebSocket | null = null
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null
    let backoffMs = INITIAL_RECONNECT_MS

    function connect() {
      if (stopped || terminated) return

      ws = new WebSocket(buildWSUrl(token!))

      ws.onopen = () => {
        wsConnectedRef.current = true
        backoffMs = INITIAL_RECONNECT_MS
      }

      ws.onmessage = (e: MessageEvent) => {
        try {
          const msg = JSON.parse(e.data as string) as { type: string }
          if (msg.type === 'kicked') {
            terminated = true
            onKickedRef.current()
          } else if (msg.type === 'expired') {
            terminated = true
            onExpiredRef.current?.()
          }
        } catch {
          // ignore malformed messages
        }
      }

      ws.onclose = () => {
        wsConnectedRef.current = false
        ws = null
        if (!stopped && !terminated) {
          reconnectTimer = setTimeout(connect, backoffMs)
          backoffMs = Math.min(backoffMs * 2, MAX_RECONNECT_MS)
        }
      }

      ws.onerror = () => {
        ws?.close()
      }
    }

    connect()

    return () => {
      stopped = true
      wsConnectedRef.current = false
      if (reconnectTimer) clearTimeout(reconnectTimer)
      ws?.close()
    }
  }, [token])

  // Fallback polling: only when WS is disconnected and tab is visible
  useEffect(() => {
    if (!token) return
    const checkMe = () => {
      if (!wsConnectedRef.current && !document.hidden) {
        client.get('/v1/auth/me').catch(() => {/* interceptor handles 401 */})
      }
    }
    const id = setInterval(checkMe, POLL_INTERVAL)
    const onVisibility = () => {
      if (!document.hidden && !wsConnectedRef.current) {
        checkMe()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [token])
}

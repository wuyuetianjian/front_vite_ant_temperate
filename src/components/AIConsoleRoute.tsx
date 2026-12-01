import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuthStore } from '../store/auth'
import { consolePages, type ConsolePage } from '../pages/admin/aiConsoleNavigation'

export default function AIConsoleRoute({ page, children }: { page: ConsolePage; children: ReactNode }) {
  const allowed = useAuthStore(state => consolePages[page].allowed(state.hasPermission))
  return allowed ? <>{children}</> : <Navigate to="/403" replace />
}

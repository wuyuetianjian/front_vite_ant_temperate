import { Navigate } from 'react-router-dom'
import { useAuthStore } from '../store/auth'

interface Props {
  operation: string | readonly string[]
  children: React.ReactNode
}

export default function PermissionRoute({ operation, children }: Props) {
  useAuthStore((s) => s.user)
  const hasPermission = useAuthStore((s) => s.hasPermission)
  const allowed = typeof operation === 'string' ? hasPermission(operation) : operation.some(hasPermission)
  return allowed ? <>{children}</> : <Navigate to="/403" replace />
}

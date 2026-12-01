import { lazy, Suspense, useEffect, useState } from 'react'
import { Button } from 'antd'
import { CommentOutlined } from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { useAuthStore } from '../../store/auth'
import client from '../../api/client'
import type { Availability } from './api'
import { canOpenWorkspace } from './permissions'
import './agent.css'

const AgentDrawer = lazy(() => import('./AgentDrawer'))

export default function AgentLauncher() {
  const { t } = useTranslation()
  const token = useAuthStore((state) => state.token)
  const user = useAuthStore((state) => state.user)
  const hasPermission = useAuthStore((state) => state.hasPermission)
  const available = !!user && !!token && canOpenWorkspace(hasPermission)
  const [status, setStatus] = useState<{ token: string; info: Availability }>()
  const [session, setSession] = useState<{ token: string; open: boolean }>()

  useEffect(() => {
    if (!available || !token) return
    const controller = new AbortController()
    client.get<Availability>('/v1/ai/chat/status', {
      signal: controller.signal,
      skipForbiddenRedirect: true,
    }).then(({ data }) => {
      if (!controller.signal.aborted) setStatus({ token, info: data })
    }).catch(() => {})
    return () => controller.abort()
  }, [available, token])

  if (!available || !token || status?.token !== token || !status.info.enabled) return null

  const open = session?.token === token && session.open
  return (
    <>
      {!open && <Button
        className="agent-launcher" type="primary" size="large" shape="circle"
        icon={<CommentOutlined />} aria-label={t('agent.open')} title={t('agent.open')}
        onClick={() => setSession({ token, open: true })}
      />}
      {session?.token === token && (
        <Suspense fallback={null}>
          <AgentDrawer
            key={user.id} token={token} open={open} maxBytes={status.info.message_max_bytes ?? 0}
            onClose={() => setSession({ token, open: false })}
          />
        </Suspense>
      )}
    </>
  )
}

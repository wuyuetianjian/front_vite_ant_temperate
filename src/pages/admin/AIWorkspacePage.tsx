import { useEffect, useState } from 'react'
import { Alert, Button, Card, Spin, Typography } from 'antd'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import client, { apiError } from '../../api/client'
import { AgentThread } from '../../features/agent/AgentDrawer'
import type { Availability } from '../../features/agent/api'
import { businessPages } from '../../features/agent/pageContext'
import { canOpenWorkspace } from '../../features/agent/permissions'
import { useAuthStore } from '../../store/auth'
import '../../features/agent/agent.css'

export default function AIWorkspacePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const token = useAuthStore(state => state.token)
  const allowed = useAuthStore(state => canOpenWorkspace(state.hasPermission))
  const [search, setSearch] = useSearchParams()
  const page = businessPages.find(candidate => candidate.id === search.get('context'))
  const [state, setState] = useState<{ token: string; info?: Availability; error?: string }>()

  useEffect(() => {
    if (!token || !allowed) return
    const controller = new AbortController()
    client.get<Availability>('/v1/ai/chat/status', { signal: controller.signal, skipForbiddenRedirect: true })
      .then(({ data }) => { if (!controller.signal.aborted) setState({ token, info: data }) })
      .catch((error: unknown) => { if (!controller.signal.aborted) setState({ token, error: apiError(error) }) })
    return () => controller.abort()
  }, [allowed, token])

  if (!allowed || !token) return <Alert type="warning" showIcon title={t('aiConsole.workspaceForbidden')} />
  if (state?.token !== token) return <Spin />
  if (state.error) return <Alert type="error" showIcon title={state.error} />
  if (!state.info?.enabled) return <Alert type="info" showIcon title={t('aiConsole.workspaceDisabled')} />

  return (
    <div className="admin-page">
      <div className="admin-page-header">
        <Typography.Title level={4} className="admin-page-title">{t('aiConsole.workspace')}</Typography.Title>
        {page && <Button type="link" onClick={() => navigate(page.path)}>{t('aiConsole.returnTo', { page: t(page.label) })}</Button>}
      </div>
      <Card className="agent-workspace" styles={{ body: { padding: 0 } }}>
        <AgentThread key={token} token={token} maxBytes={state.info.message_max_bytes ?? 0} page={page}
          clearPage={() => setSearch(params => { params.delete('context'); return params }, { replace: true })} />
      </Card>
    </div>
  )
}

import { Button, Space, Typography } from 'antd'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AI_SETTINGS_SERVICE, AUTHORIZATION_SERVICE } from '../../api/aiSettings'
import { CONNECTOR_SERVICE } from '../../api/connectors'
import { useAuthStore } from '../../store/auth'
import AgentProfiles from './AgentProfiles'
import ConnectorStatus from './ConnectorStatus'
import ExternalIdentity from './ExternalIdentity'
import { SourcePolicyEditor } from './AISettingsPage'
import './aiConsole.css'

export function AIAgentsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const canEditPolicy = useAuthStore(state => state.hasPermission(`${AUTHORIZATION_SERVICE}/GetSourcePolicy`))

  return (
    <div className="ai-console-stack">
      <div className="admin-page-header">
        <Typography.Title level={4} className="admin-page-title">{t('aiConsole.agents')}</Typography.Title>
        {canEditPolicy && <Button onClick={() => navigate('/admin/ai-sources')}>{t('aiConsole.toolAuthorization')}</Button>}
      </div>
      <AgentProfiles autoLoad />
    </div>
  )
}

export function AISourcesPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const has = useAuthStore(state => state.hasPermission)
  return (
    <div className="ai-console-stack">
      <div className="admin-page-header">
        <Typography.Title level={4} className="admin-page-title">{t('aiConsole.sources')}</Typography.Title>
        {has(`${AI_SETTINGS_SERVICE}/GetAIRuntimeSettings`) && (
          <Space wrap>
            <Button onClick={() => navigate('/admin/ai-settings?tab=authorization')}>{t('aiConsole.authorizationProviders')}</Button>
            <Button type="primary" onClick={() => navigate('/admin/ai-settings?tab=connectors')}>{t('aiConsole.connectorSettings')}</Button>
          </Space>
        )}
      </div>
      {has(`${AUTHORIZATION_SERVICE}/GetSourcePolicy`) && <SourcePolicyEditor />}
      {has(`${AUTHORIZATION_SERVICE}/GetIdentity`) && <ExternalIdentity />}
      {has(`${CONNECTOR_SERVICE}/ListConnectors`) && <ConnectorStatus />}
    </div>
  )
}

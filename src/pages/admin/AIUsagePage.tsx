import { useCallback, useEffect, useState } from 'react'
import { Alert, Button, Card, Col, Row, Select, Space, Statistic, Typography } from 'antd'
import { FilterOutlined, ReloadOutlined, UndoOutlined } from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { agentRegistryApi } from '../../api/agentRegistry'
import { auditLogsApi } from '../../api/auditLogs'
import { apiError } from '../../api/client'
import config from '../../config'
import { useAuthStore } from '../../store/auth'
import { useListPagination, type ListPageRequest } from '../../hooks/useListPagination'
import ListTable from '../../components/ListTable'
import './aiConsole.css'

import { AI_USAGE_OPERATION, AUDIT_OPERATION } from './aiConsoleNavigation'

const resourceTypes = ['ai_run', 'ai_tool_execution', 'ai_approval', 'ai_model', 'ai_agent',
  'ai_authorization', 'knowledge_gateway', 'ai_runtime_settings'] as const

export default function AIUsagePage() {
  const { t } = useTranslation()
  const canUsage = useAuthStore(state => state.hasPermission(AI_USAGE_OPERATION))
  const canAudit = useAuthStore(state => state.hasPermission(AUDIT_OPERATION))
  const [revision, setRevision] = useState(0)

  return (
    <div className="ai-console-stack">
      <div className="admin-page-header">
        <Typography.Title level={4} className="admin-page-title">{t('aiConsole.usageAudit')}</Typography.Title>
        <Button icon={<ReloadOutlined />} onClick={() => setRevision(value => value + 1)}>{t('common.refresh')}</Button>
      </div>
      {canUsage && <UsageSummary revision={revision} />}
      {canAudit && <AIAudit revision={revision} />}
    </div>
  )
}

function UsageSummary({ revision }: { revision: number }) {
  const { t } = useTranslation()
  const [state, setState] = useState<{
    revision: number; usage?: Awaited<ReturnType<typeof agentRegistryApi.usage>>; error?: string
  }>()
  useEffect(() => {
    const controller = new AbortController()
    agentRegistryApi.usage(controller.signal)
      .then(usage => { if (!controller.signal.aborted) setState({ revision, usage }) })
      .catch((error: unknown) => { if (!controller.signal.aborted) setState({ revision, error: apiError(error) }) })
    return () => controller.abort()
  }, [revision])

  const usage = state?.usage
  const reported = Number(usage?.runs_reporting_usage ?? 0)
  return (
    <Card title={t('aiConsole.todayUsage')} extra={usage && <Typography.Text type="secondary">{usage.day} UTC</Typography.Text>}
      loading={state?.revision !== revision}>
      {state?.error && <Alert type="error" showIcon title={state.error} />}
      {usage && <>
        <Row gutter={[20, 20]}>
          {([
            ['inputTokens', usage.reported_input_tokens], ['outputTokens', usage.reported_output_tokens], ['totalTokens', usage.reported_total_tokens],
          ] as const).map(([name, value]) => (
            <Col xs={24} sm={8} key={name}>
              <Statistic title={t(`aiConsole.${name}`)} value={reported ? value ?? '0' : '—'} />
            </Col>
          ))}
        </Row>
        <Space wrap className="ai-console-feedback">
          <Typography.Text type="secondary">{t('aiConsole.reportingRuns', { reported, total: usage.finished_runs ?? 0 })}</Typography.Text>
          <Typography.Text type="secondary">{t('aiConsole.reserved', { used: usage.reserved_tokens ?? 0, limit: usage.daily_limit ?? 0 })}</Typography.Text>
          <Typography.Text type="secondary">{t('aiConsole.concurrent', { active: usage.active_runs ?? 0, limit: usage.concurrency_limit ?? 0 })}</Typography.Text>
        </Space>
      </>}
    </Card>
  )
}

function AIAudit({ revision }: { revision: number }) {
  const { t, i18n } = useTranslation()
  const [type, setType] = useState<(typeof resourceTypes)[number]>(resourceTypes[0])
  const pageSize = config.defaultPageSize
  const fetchPage = useCallback(async ({ page_size, page_token, signal }: ListPageRequest) => {
    const data = await auditLogsApi.list({ resource_type: type, category: 'admin', page_size, page_token }, signal)
    return { items: data.logs ?? [], total: data.total ?? 0 }
  }, [type])
  const list = useListPagination(fetchPage, pageSize)
  const { items: logs, total, page, setPage, loading, error, reload } = list
  useEffect(() => { reload() }, [revision, reload])
  return (
    <Card title={t('aiConsole.audit')}>
      <div className="admin-toolbar ai-audit-filter">
        <Select
          prefix={<FilterOutlined />}
          showSearch={{ optionFilterProp: 'label' }}
          aria-label={t('auditLogs.resourceType')}
          value={type}
          onChange={value => { setType(value); setPage(1) }}
          options={resourceTypes.map(value => ({ value, label: t(`aiConsole.auditTypes.${value}`) }))}
        />
        <Button disabled={type === resourceTypes[0] && page === 1} icon={<UndoOutlined />}
          onClick={() => { setType(resourceTypes[0]); setPage(1) }}>{t('common.reset')}</Button>
      </div>
      {error !== undefined && <Alert type="error" showIcon title={apiError(error)} className="ai-console-feedback" />}
      <ListTable rowKey="id" size="small" loading={loading} dataSource={logs} scroll={{ x: 'max-content' }}
        page={page} pageSize={pageSize} total={total} onPageChange={setPage}
        columns={[
          { title: t('aiConsole.eventTime'), dataIndex: 'created_at',
            render: (value: string) => value ? new Date(value).toLocaleString(i18n.language) : '—' },
          { title: t('aiConsole.operator'), dataIndex: 'username' },
          { title: t('aiConsole.auditAction'), dataIndex: 'action',
            render: (value: string) => t(`auditLogs.actions.${value}`, { defaultValue: value }) },
          { title: t('aiConsole.auditTarget'), dataIndex: 'resource_name' },
        ]} />
    </Card>
  )
}

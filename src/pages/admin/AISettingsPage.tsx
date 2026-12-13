import { useEffect, useState } from 'react'
import { Alert, App, Button, Card, Col, Collapse, Form, Input, InputNumber, Row, Select, Space, Spin, Switch, Table, Tabs, Tag, Typography, type FormItemProps } from 'antd'
import { DeleteOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { Trans, useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { apiError } from '../../api/client'
import { AGENT_REGISTRY_SERVICE } from '../../api/agentRegistry'
import AgentProfiles from './AgentProfiles'
import ConnectorStatus from './ConnectorStatus'
import ExternalIdentity from './ExternalIdentity'
import SourceDatasetFields from './SourceDatasetFields'
import SourcePolicyFields from './SourcePolicyFields'
import SourcePicker from './SourcePicker'
import useSourceCatalog from './useSourceCatalog'
import './aiConsole.css'
import { CONNECTOR_SERVICE, type ConnectorKind } from '../../api/connectors'
import {
  AI_SETTINGS_SERVICE, AUTHORIZATION_SERVICE, KNOWLEDGE_INDEX_SERVICE, aiSettingsApi,
  type KnowledgeIndex, type SavedAISettings, type Settings, type SourcePolicy,
} from '../../api/aiSettings'
import { useAuthStore } from '../../store/auth'

type Field = readonly [string, 'switch' | 'number' | 'text' | 'duration' | 'list' | 'json' | 'connector_kind']
type InputValues = Settings & {
  credentials?: Record<string, { value?: string; clear?: boolean }>
}

const webSearchCredential = 'web_search_api_key'
const genericConnectorFields = [['authorization_url', 'text'], ['authorization_cidrs', 'list']] as const satisfies readonly Field[]
const confluenceConnectorFields = [['native_url', 'text'], ['native_cidrs', 'list'], ['space_id', 'text'],
  ['broker_url', 'text'], ['broker_cidrs', 'list']] as const satisfies readonly Field[]

function connectorSlots(kind?: ConnectorKind) {
  const common = ['feed', 'content_account', 'acl_account', 'webhook']
  if (kind === 'generic_rest') return [...common, 'authorization']
  if (kind === 'confluence_cloud') return [...common, 'native', 'broker', 'delegation']
  return common
}

const tabs = [
  { key: 'model_center', fields: [['max_timeout_seconds', 'number'], ['max_response_bytes', 'number']],
    rows: { key: 'endpoints', fields: [['base_url', 'text'], ['cidrs', 'list'], ['zone', 'text'], ['region', 'text'], ['retention_policy', 'text'], ['allow_insecure_http', 'switch']] } },
  { key: 'chat', fields: [['enabled', 'switch'], ['message_max_bytes', 'number'], ['response_max_bytes', 'number'], ['context_turns', 'number'],
    ['run_timeout', 'duration'], ['storage_timeout', 'duration'], ['cancel_poll', 'duration'], ['heartbeat', 'duration']] },
  { key: 'authorization', fields: [['enabled', 'switch'], ['enable_simulated', 'switch'], ['max_batch', 'number'],
    ['max_policy_bytes', 'number'], ['max_provider_response_bytes', 'number'], ['provider_timeout', 'duration'],
    ['permit_ttl', 'duration'], ['identity_ttl', 'duration']],
    rows: { key: 'providers', fields: [['id', 'text'], ['url', 'text'], ['cidrs', 'list']] } },
  { key: 'knowledge', fields: [['enabled', 'switch'], ['max_inline_bytes', 'number'], ['max_request_bytes', 'number'],
    ['max_batch', 'number'], ['max_sync_items', 'number'], ['max_attempts', 'number'], ['poll_interval', 'duration'],
    ['lease', 'duration'], ['operation_timeout', 'duration'], ['retry_delay', 'duration'], ['object_endpoint', 'text'],
    ['bucket', 'text'], ['region', 'text'], ['object_tls', 'switch'], ['object_cidrs', 'list']] },
  { key: 'retrieval', fields: [['enabled', 'switch'], ['vector_url', 'text'], ['vector_cidrs', 'list'],
    ['embedding_model_id', 'text'], ['embedding_model_version', 'number'], ['dimensions', 'number'],
    ['rerank_model_id', 'text'], ['rerank_model_version', 'number'], ['chunk_chars', 'number'], ['overlap_chars', 'number'],
    ['candidate_limit', 'number'], ['result_limit', 'number'], ['scope_limit', 'number'], ['rrf_constant', 'number'],
    ['request_timeout', 'duration'], ['worker_interval', 'duration']],
    rows: { key: 'scopes', fields: [['source_id', 'text'], ['dataset_id', 'text'], ['max_classification', 'text'], ['model_policy_id', 'text']] } },
  { key: 'runtime', fields: [['enabled', 'switch'], ['max_concurrent_runs', 'number'],
    ['daily_token_budget', 'number'], ['max_run_tokens', 'number'], ['tool_timeout', 'duration'], ['approval_ttl', 'duration'],
    ['tool_result_max_bytes', 'number']],
    rows: { key: 'mcp_tools', fields: [['name', 'text'], ['remote_name', 'text'], ['endpoint', 'text'], ['cidrs', 'list'],
      ['description', 'text'], ['source_id', 'text'], ['dataset_id', 'text'], ['resource_id', 'text'], ['classification', 'text'], ['input_schema', 'json']] } },
  { key: 'web_search', fields: [['enabled', 'switch'], ['endpoint', 'text'], ['cidrs', 'list'], ['max_results', 'number']] },
  { key: 'connectors', fields: [['enabled', 'switch'], ['poll_interval', 'duration'], ['request_timeout', 'duration'],
    ['lease', 'duration'], ['webhook_window', 'duration'], ['page_size', 'number'], ['response_max_bytes', 'number'], ['native_parallelism', 'number']],
    rows: { key: 'instances', fields: [['id', 'text'], ['kind', 'connector_kind'], ['source_id', 'text'], ['dataset_id', 'text'],
      ['identity_domain', 'text'], ['policy_version', 'text'], ['feed_url', 'text'], ['feed_cidrs', 'list'],
      ['classification', 'text'], ['model_policy_id', 'text']] } },
] as const satisfies readonly { key: keyof Settings; fields: readonly Field[]; rows?: { key: string; fields: readonly Field[] } }[]

function AIConfigurationGuide() {
  const { t } = useTranslation()
  return (
    <Collapse size="small" items={[{
      key: 'configuration',
      label: t('aiSettings.guide.title'),
      children: (
        <Row gutter={[24, 16]}>
          {(['save', 'deployment', 'monitoring', 'recovery'] as const).map(section => (
            <Col xs={24} md={12} key={section}>
              <Typography.Text strong>{t(`aiSettings.guide.${section}.title`)}</Typography.Text>
              <Typography.Paragraph type="secondary" style={{ marginBlock: '6px 0' }}>
                <Trans i18nKey={`aiSettings.guide.${section}.body`} components={{ code: <Typography.Text code /> }} />
              </Typography.Paragraph>
            </Col>
          ))}
        </Row>
      ),
    }]} />
  )
}

export default function AISettingsPage() {
  const { t } = useTranslation()
  const { message } = App.useApp()
  const hasPermission = useAuthStore(state => state.hasPermission)
  const [form] = Form.useForm<InputValues>()
  const [search, setSearch] = useSearchParams()
  const openTab = tabs.find(tab => tab.key === search.get('tab'))?.key ?? tabs[0].key
  const selectTab = (key: string) => setSearch(params => {
    params.set('tab', key)
    return params
  }, { replace: true })
  const webSearchEnabled = Form.useWatch(['web_search', 'enabled'], { form, preserve: true }) === true
  const webSearchSource = Form.useWatch(['web_search', 'source_id'], { form, preserve: true }) as string | undefined
  const webSearchDataset = Form.useWatch(['web_search', 'dataset_id'], { form, preserve: true }) as string | undefined
  const providers = Form.useWatch(['authorization', 'providers'], { form, preserve: true }) as { id?: string }[] | undefined
  const mcpTools = Form.useWatch(['runtime', 'mcp_tools'], { form, preserve: true }) as { name?: string }[] | undefined
  const connectorInstances = Form.useWatch(['connectors', 'instances'], { form, preserve: true }) as
    { id?: string; kind?: ConnectorKind }[] | undefined
  const [settings, setSettings] = useState<SavedAISettings>()
  const [reload, setReload] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [verified, setVerified] = useState(false)
  const [error, setError] = useState('')
  const canEdit = hasPermission(`${AI_SETTINGS_SERVICE}/UpdateAIRuntimeSettings`)
  const canReadIndexes = hasPermission(`${KNOWLEDGE_INDEX_SERVICE}/ListIndexes`)
  const canReadIdentities = hasPermission(`${AUTHORIZATION_SERVICE}/GetIdentity`)
  const canReadConnectors = hasPermission(`${CONNECTOR_SERVICE}/ListConnectors`)
  const canManageAgents = hasPermission(`${AGENT_REGISTRY_SERVICE}/ListAgents`)
  const canManageSource = hasPermission(`${AUTHORIZATION_SERVICE}/GetSourcePolicy`)
  const webSearchOpen = !!settings && !loading && openTab === 'web_search'
  const webSearchCatalog = useSourceCatalog(webSearchOpen)

  useEffect(() => {
    const controller = new AbortController()
    aiSettingsApi.get(controller.signal).then((data) => {
      if (controller.signal.aborted) return
      form.resetFields()
      form.setFieldsValue(data.settings)
      setSettings(data)
      setLoading(false)
    }).catch((err: unknown) => {
      if (controller.signal.aborted) return
      setError(apiError(err))
      setLoading(false)
    })
    return () => controller.abort()
  }, [form, reload])

  const save = async (validateOnly: boolean) => {
    if (!settings || saving || (!validateOnly && !verified)) return
    const { credentials: inputs, ...values } = form.getFieldsValue(true)
    const credentialNames = ['storage_access_key', 'storage_secret_key', 'vector_api_key', webSearchCredential, ...(providers ?? []).flatMap(({ id }) => id ? [`provider:${id}`] : []),
      ...(mcpTools ?? []).flatMap(({ name }) => name ? [`mcp:${name}`] : []),
      ...(connectorInstances ?? []).flatMap(({ id, kind }) => id ? connectorSlots(kind).map(slot => `connector:${id}:${slot}`) : [])]
    const credentials: Record<string, string> = {}
    for (const name of credentialNames) {
      const input = inputs?.[name]
      if (input?.clear) credentials[name] = ''
      else if (input?.value) credentials[name] = input.value
    }
    for (const key of ['model_center', 'authorization', 'knowledge', 'retrieval', 'runtime', 'connectors', 'web_search'] as const) {
      const section = values[key]
      if (!section) continue
      values[key] = Object.fromEntries(Object.entries(section).filter(([name]) => key !== 'runtime' || name !== 'max_steps').map(([name, value]) => [
        name,
        Array.isArray(value) ? value.flatMap<string | Record<string, string | boolean | number | string[]>>(item => {
          if (typeof item === 'string') return item ? [item] : []
          return [Object.fromEntries(Object.entries(item as Record<string, string | number | boolean | string[]>).map(([key, field]) => [
            key, Array.isArray(field) ? field.filter(Boolean) : field,
          ]))]
        }) : value,
      ])) as typeof section
    }
    setSaving(true)
    setVerified(false)
    setError('')
    try {
      if (validateOnly) {
        await aiSettingsApi.verify(values, credentials)
        setVerified(true)
        return
      }
      const data = await aiSettingsApi.save(values, credentials)
      setSettings(data)
      form.resetFields()
      form.setFieldsValue(data.settings)
      message.success(t('aiSettings.saved'))
    } catch (err) {
      setError(apiError(err))
    } finally {
      setSaving(false)
    }
  }

  const showInvalidTab = ({ errorFields }: { errorFields?: { name: (string | number)[] }[] }) => {
    const [section, credentialKey] = errorFields?.[0]?.name ?? []
    if (section === 'credentials' && credentialKey === webSearchCredential) {
      selectTab('web_search')
    } else if (tabs.some(tab => tab.key === section)) {
      selectTab(String(section))
    }
  }

  const webSearchRules = (key: string): FormItemProps['rules'] => {
    if (!webSearchEnabled || key === 'enabled') return undefined
    if (key === 'endpoint') return [{
      validator: (_, value: string | undefined) => {
        try {
          const endpoint = new URL(value ?? '')
          if (endpoint.protocol === 'https:' && endpoint.pathname !== '/' &&
            !endpoint.username && !endpoint.password && !endpoint.search && !endpoint.hash) return Promise.resolve()
        } catch { /* The localized rule below handles malformed URLs. */ }
        return Promise.reject(new Error(t('aiSettings.webSearchHelp.https')))
      },
    }]
    if (key === 'cidrs') return [{
      validator: (_, value: string[] | undefined) => value?.some(Boolean)
        ? Promise.resolve()
        : Promise.reject(new Error(t('aiSettings.webSearchHelp.cidrs'))),
    }]
    if (key === 'max_results') return [{
      required: true, type: 'integer', min: 1, max: 20, message: t('aiSettings.webSearchHelp.count'),
    }]
    return [{ required: true, whitespace: true, message: t('aiSettings.webSearchHelp.required') }]
  }

  const field = ([key, type]: Field, path: (string | number)[]) => (
    <Col xs={24} md={12} xl={8} key={key}>
      <Form.Item
        name={[...path, key]}
        rules={path[0] === 'web_search' ? webSearchRules(key) : undefined}
        extra={path[0] === 'web_search' && key === 'endpoint' ? t('aiSettings.webSearchHelp.endpointExample') : undefined}
        label={t(path[0] === 'web_search' && key === 'endpoint' ? 'aiSettings.webSearchEndpoint' : `aiSettings.fields.${key}`)}
        valuePropName={type === 'switch' ? 'checked' : 'value'}
        getValueProps={type === 'list' ? (value?: string[]) => ({ value: value?.join(', ') }) : undefined}
        getValueFromEvent={type === 'list' ? (event: React.ChangeEvent<HTMLInputElement>) => event.target.value.split(',').map(item => item.trim()) : undefined}
        normalize={type === 'list' ? undefined : type === 'duration' ? (value?: string) => value || undefined : undefined}
      >
        {type === 'switch' ? <Switch /> : type === 'number'
          ? <InputNumber min={key === 'max_results' ? 1 : 0} max={key === 'max_results' ? 20 : 4294967295} precision={0} style={{ width: '100%' }} />
          : type === 'connector_kind' ? <Select options={(['generic_rest', 'confluence_cloud'] as const).map(value => ({
            value, label: t(`connectors.kinds.${value}`),
          }))} />
          : type === 'json' ? <Input.TextArea rows={4} spellCheck={false} /> : <Input placeholder={type === 'duration' ? t('aiSettings.duration') : type === 'list' ? t('aiSettings.commaSeparated') : undefined} />}
      </Form.Item>
    </Col>
  )

  const credential = (key: string, label: string) => {
    const configured = settings?.configured_credentials?.includes(key)
    const isActiveWebKey = key === webSearchCredential && webSearchEnabled
    return (
      <Col xs={24} md={12} key={key}>
        <Form.Item label={<Space>{label}<Tag color={configured ? 'green' : 'default'}>{t(configured ? 'aiSettings.configured' : 'aiSettings.unconfigured')}</Tag></Space>}
          name={['credentials', key, 'value']}
          rules={isActiveWebKey && !configured
            ? [{ required: true, whitespace: true, message: t('aiSettings.webSearchHelp.key') }]
            : undefined}>
          <Input.Password autoComplete="new-password" placeholder={t('aiSettings.credentialPlaceholder')} />
        </Form.Item>
        {configured && <Form.Item name={['credentials', key, 'clear']} label={t('aiSettings.clearCredential')} valuePropName="checked"
          rules={isActiveWebKey ? [{
            validator: (_, clear?: boolean) => clear
              ? Promise.reject(new Error(t('aiSettings.webSearchHelp.clear')))
              : Promise.resolve(),
          }] : undefined}><Switch /></Form.Item>}
      </Col>
    )
  }

  return (
    <div className="ai-console-stack">
      <div className="admin-page-header">
        <Typography.Title level={4} className="admin-page-title">{t('aiSettings.title')}</Typography.Title>
        <Button icon={<ReloadOutlined />} loading={loading} disabled={saving} onClick={() => {
          setLoading(true)
          setVerified(false)
          setError('')
          setReload(value => value + 1)
        }}>{t('aiSettings.reload')}</Button>
      </div>
      <AIConfigurationGuide />
      {error && <Alert type="error" showIcon message={error} />}
      {loading ? <Spin /> : settings && (
        <>
          <Alert
            type={settings.restart_required ? 'warning' : 'info'}
            showIcon
            message={t(settings.restart_required ? 'aiSettings.activationPending' : 'aiSettings.applied')}
            description={settings.restart_required ? t('aiSettings.activationPendingHelp') : undefined}
          />
          <Card>
            <Form<InputValues> form={form} layout="vertical" disabled={!canEdit || saving} onValuesChange={() => setVerified(false)} onFinish={() => void save(false)} onFinishFailed={showInvalidTab}>
              <Form.Item name="enabled" label={t('aiSettings.master')} valuePropName="checked"><Switch /></Form.Item>
              <Tabs activeKey={openTab} onChange={selectTab} items={tabs.map(tab => ({
                key: tab.key, label: t(`aiSettings.${tab.key}`), forceRender: true,
                children: (
                  <>
                    <Typography.Paragraph type="secondary">{t(`aiSettings.moduleHelp.${tab.key}`)}</Typography.Paragraph>
                    {tab.key === 'web_search' && (
                      <Space wrap style={{ marginBottom: 16 }}>
                        <Typography.Link href="https://api-dashboard.search.brave.com/app/keys" target="_blank" rel="noopener noreferrer">
                          {t('aiSettings.webSearchHelp.account')}
                        </Typography.Link>
                        {canManageSource && <Link to="/admin/ai-sources">{t('aiSettings.webSearchHelp.source')}</Link>}
                      </Space>
                    )}
                    <Row gutter={16}>
                      {tab.fields.map(item => field(item, [tab.key]))}
                      {tab.key === 'web_search' && <SourceDatasetFields
                        active={webSearchOpen} name={['web_search']} sourceId={webSearchSource} datasetId={webSearchDataset}
                        catalog={webSearchCatalog} required={webSearchEnabled} localOnly disabled={!canEdit || saving}
                        columns={{ xs: 24, md: 12, xl: 8 }} clearDataset={() => form.setFieldValue(['web_search', 'dataset_id'], undefined)} />}
                    </Row>
                    {'rows' in tab && (
                      <Form.List name={[tab.key, tab.rows.key]}>
                        {(rows, { add, remove }) => (
                          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                            {rows.map(row => (
                              <Card key={row.key} size="small" title={t(`aiSettings.${tab.rows.key}`)}
                                extra={canEdit && <Button type="text" danger disabled={saving} icon={<DeleteOutlined />}
                                  aria-label={t('aiSettings.remove')} onClick={() => remove(row.name)} />}>
                                <Row gutter={16}>
                                  {tab.rows.fields.map(item => field(item, [row.name]))}
                                  {tab.key === 'connectors' && (connectorInstances?.[row.name]?.kind === 'confluence_cloud'
                                    ? confluenceConnectorFields : genericConnectorFields).map(item => field(item, [row.name]))}
                                </Row>
                              </Card>
                            ))}
                            {canEdit && <Button icon={<PlusOutlined />} disabled={saving} onClick={() => add({})}>{t(`aiSettings.add_${tab.rows.key}`)}</Button>}
                          </Space>
                        )}
                      </Form.List>
                    )}
                    {tab.key === 'authorization' && (
                      <Row gutter={16} style={{ marginTop: 16 }}>
                        {[...new Set((providers ?? []).flatMap(({ id }) => id ? [id] : []))].map(id =>
                          credential(`provider:${id}`, t('aiSettings.providerToken', { id })))}
                      </Row>
                    )}
                    {tab.key === 'connectors' && (
                      <Row gutter={16} style={{ marginTop: 16 }}>
                        {(connectorInstances ?? []).flatMap(({ id, kind }, index, all) =>
                          id && all.findIndex(item => item.id === id) === index
                            ? connectorSlots(kind).map(slot =>
                              credential(`connector:${id}:${slot}`, t('connectors.credentialTitle', { id, credential: t(`connectors.credentials.${slot}`) })))
                            : [])}
                      </Row>
                    )}
                    {tab.key === 'runtime' && (
                      <Row gutter={16} style={{ marginTop: 16 }}>
                        {[...new Set((mcpTools ?? []).flatMap(({ name }) => name ? [name] : []))].map(name =>
                          credential(`mcp:${name}`, t('aiSettings.mcpToken', { name })))}
                      </Row>
                    )}
                    {tab.key === 'retrieval' && (
                      <Row gutter={16} style={{ marginTop: 16 }}>
                        {credential('vector_api_key', t('aiSettings.vectorAPIKey'))}
                      </Row>
                    )}
                    {tab.key === 'web_search' && <Row gutter={16}>
                      {credential(webSearchCredential, t('aiSettings.webSearchKey'))}
                    </Row>}
                    {tab.key === 'knowledge' && <Row gutter={16}>
                      {credential('storage_access_key', t('aiSettings.accessKey'))}
                      {credential('storage_secret_key', t('aiSettings.secretKey'))}
                    </Row>}
                  </>
                ),
              }))} />
              {canEdit && <Space wrap className="ai-verification">
                <Button disabled={saving} onClick={() => {
                  void form.validateFields().then(() => save(true), showInvalidTab)
                }}>{t('aiSettings.verification.run')}</Button>
                <Button type="primary" htmlType="submit" disabled={!verified || saving}>{t('aiSettings.verification.confirm')}</Button>
                {saving && <Spin size="small" />}
                <Typography.Text aria-live="polite" type={verified ? 'success' : 'secondary'}>
                  {t(verified ? 'aiSettings.verification.passed' : 'aiSettings.verification.required')}
                </Typography.Text>
              </Space>}
            </Form>
          </Card>
          {canManageSource && <SourcePolicyEditor />}
          {canManageAgents && settings.settings.runtime?.enabled === true && <AgentProfiles />}
          {canReadIdentities && settings.settings.connectors?.enabled === true && <ExternalIdentity />}
          {canReadConnectors && settings.settings.connectors?.enabled === true && <ConnectorStatus />}
          {canReadIndexes && settings.settings.retrieval?.enabled === true && <KnowledgeIndexes />}
        </>
      )}
    </div>
  )
}

export function SourcePolicyEditor() {
  const { t } = useTranslation()
  const { message } = App.useApp()
  const canEdit = useAuthStore(state => state.hasPermission(`${AUTHORIZATION_SERVICE}/PutSourcePolicy`))
  const [requestID, setRequestID] = useState('')
  const [source, setSource] = useState<{ id: string; epoch: number; text: string }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const setPolicy = (id: string, policy: SourcePolicy) => setSource({ id, epoch: policy.epoch ?? 0, text: JSON.stringify(policy, null, 2) })

  const load = async () => {
    const id = requestID.trim()
    setBusy(true)
    setError('')
    setSource(undefined)
    try {
      setPolicy(id, await aiSettingsApi.getSource(id))
    } catch (err) {
      setError(apiError(err))
    } finally {
      setBusy(false)
    }
  }

  const create = () => {
    const id = requestID.trim()
    setError('')
    setPolicy(id, { id, mode: 'local', inheritance: 'deny_overrides', enabled: false, datasets: [], accounts: [] })
  }

  const save = async () => {
    if (!source) return
    const policy = parseSourcePolicy(source.text)
    if (!policy) {
      setError(t('aiSettings.invalidPolicy'))
      return
    }
    setBusy(true)
    setError('')
    try {
      setPolicy(source.id, await aiSettingsApi.saveSource(source.id, source.epoch, { ...policy, id: source.id }))
      message.success(t('aiSettings.sourceSaved'))
    } catch (err) {
      setError(apiError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title={t('aiSettings.sourcePolicy')}>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Typography.Text type="secondary">{t('aiSettings.sourceHelp')}</Typography.Text>
        <Space wrap className="ai-source-picker">
          <SourcePicker value={requestID} disabled={busy} onChange={value => { setRequestID(value); setSource(undefined) }} />
          <Button disabled={!requestID.trim() || busy} onClick={load}>{t('aiSettings.loadSource')}</Button>
          {canEdit && <Button disabled={!requestID.trim() || busy} onClick={create}>{t('aiSettings.newSource')}</Button>}
        </Space>
        {error && <Alert type="error" showIcon message={error} />}
        {source && <>
          <Typography.Text type="secondary">{t('aiSettings.sourceEpoch', { epoch: source.epoch })}</Typography.Text>
          <Tabs key={source.id + '/' + source.epoch} destroyOnHidden items={[
            { key: 'fields', label: t('aiConsole.policyFields'), children: (() => {
              const policy = parseSourcePolicy(source.text)
              return policy
                ? <SourcePolicyFields policy={policy} existing={source.epoch > 0} disabled={busy || !canEdit}
                    onChange={value => setSource({ ...source, text: JSON.stringify(value, null, 2) })} />
                : <Alert type="warning" showIcon title={t('aiSettings.invalidPolicy')} />
            })() },
            { key: 'json', label: t('aiConsole.policyJSON'), children: (
              <Input.TextArea aria-label={t('aiSettings.sourcePolicy')} rows={12} value={source.text} readOnly={!canEdit} disabled={busy}
                spellCheck={false} style={{ fontFamily: 'monospace' }}
                onChange={event => setSource({ ...source, text: event.target.value })} />
            ) },
          ]} />
          {canEdit && <Button type="primary" loading={busy} onClick={save}>{t('aiSettings.save')}</Button>}
        </>}
      </Space>
    </Card>
  )
}


function parseSourcePolicy(text: string): SourcePolicy | undefined {
  try {
    const policy = JSON.parse(text) as SourcePolicy
    if (!policy || typeof policy !== 'object' || Array.isArray(policy) ||
      (policy.datasets !== undefined && (!Array.isArray(policy.datasets) || policy.datasets.some(row => !row || typeof row.id !== 'string')))) {
      return undefined
    }
    return policy
  } catch {
    return undefined
  }
}

export function KnowledgeIndexes() {
  const { t } = useTranslation()
  const { message } = App.useApp()
  const canRebuild = useAuthStore(state => state.hasPermission(`${KNOWLEDGE_INDEX_SERVICE}/Reindex`))
  const [rows, setRows] = useState<KnowledgeIndex[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = async () => {
    setBusy(true)
    setError('')
    try {
      setRows(await aiSettingsApi.indexes())
    } catch (err) {
      setError(apiError(err))
    } finally {
      setBusy(false)
    }
  }

  const update = async (index: KnowledgeIndex, action: 'rebuild' | 'rollback' | 'cancel') => {
    setBusy(true)
    setError('')
    try {
      const saved = await aiSettingsApi.rebuildIndex(index, action)
      setRows(current => current?.map(row => row.source_id === saved.source_id && row.dataset_id === saved.dataset_id ? saved : row))
      message.success(t('aiSettings.indexRequestAccepted'))
    } catch (err) {
      setError(apiError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title={t('aiSettings.indexes')} extra={<Button icon={<ReloadOutlined />} loading={busy} onClick={load}>{t('aiSettings.reload')}</Button>}>
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />}
      {rows === undefined ? <Typography.Text type="secondary">{t('aiSettings.indexLoadHelp')}</Typography.Text> : (
        <Table<KnowledgeIndex>
          size="small"
          scroll={{ x: 'max-content' }}
          loading={busy}
          rowKey={row => JSON.stringify([row.source_id, row.dataset_id])}
          dataSource={rows}
          columns={[
            { title: t('aiSettings.fields.source_id'), dataIndex: 'source_id' },
            { title: t('aiSettings.fields.dataset_id'), dataIndex: 'dataset_id' },
            { title: t('aiSettings.activeIndex'), render: (_, row) => row.active?.generation ?? '—' },
            { title: t('aiSettings.buildingIndex'), render: (_, row) => row.building?.generation ?? '—' },
            { title: t('aiSettings.previousIndex'), render: (_, row) => row.previous?.generation ?? '—' },
            ...canRebuild ? [{
              key: 'actions',
              render: (_: unknown, row: KnowledgeIndex) => row.building
                ? <Button disabled={busy} onClick={() => { void update(row, 'cancel') }}>{t('aiSettings.cancelBuild')}</Button>
                : <Space wrap>
                    <Button disabled={busy} onClick={() => { void update(row, 'rebuild') }}>{t('aiSettings.rebuildIndex')}</Button>
                    {row.previous && <Button disabled={busy} onClick={() => { void update(row, 'rollback') }}>{t('aiSettings.rollbackIndex')}</Button>}
                  </Space>,
            }] : [],
          ]}
        />
      )}
    </Card>
  )
}

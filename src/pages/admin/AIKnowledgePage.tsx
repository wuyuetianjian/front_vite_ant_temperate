import { useEffect, useState } from 'react'
import { Alert, App, Button, Card, Form, Input, Modal, Space, Switch, Table, Tabs, Tag, Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import { aiSettingsApi, AUTHORIZATION_SERVICE, KNOWLEDGE_INDEX_SERVICE, type SourcePolicy } from '../../api/aiSettings'
import { apiError } from '../../api/client'
import { knowledgeConsoleApi, KNOWLEDGE_INVENTORY_OPERATION, KNOWLEDGE_SCOPE_OPERATION,
  type FileRule, type FileSummary, type KnowledgeScope, type KnowledgeSection } from '../../api/knowledgeConsole'
import { useAuthStore } from '../../store/auth'
import { ACLRules } from './ACLRules'
import { KnowledgeIndexes, SourcePolicyEditor } from './AISettingsPage'
import SourcePicker from './SourcePicker'
import './aiConsole.css'

export default function AIKnowledgePage() {
  const { t } = useTranslation()
  const has = useAuthStore(state => state.hasPermission)
  const canInventory = has(KNOWLEDGE_INVENTORY_OPERATION) && has(KNOWLEDGE_SCOPE_OPERATION)
  const canPolicy = has(`${AUTHORIZATION_SERVICE}/GetSourcePolicy`)
  const canIndex = has(`${KNOWLEDGE_INDEX_SERVICE}/ListIndexes`)
  const tabs = [
    ...(canInventory ? [{ key: 'inventory', label: t('aiConsole.inventory'), children: <Inventory canPolicy={canPolicy} /> }] : []),
    ...(canPolicy ? [{ key: 'datasets', label: t('aiConsole.datasets'), children: <SourcePolicyEditor /> }] : []),
    ...(canIndex ? [{ key: 'indexes', label: t('aiSettings.indexes'), children: <KnowledgeIndexes /> }] : []),
  ]

  return (
    <div className="ai-console-stack">
      <div className="admin-page-header">
        <Typography.Title level={4} className="admin-page-title">{t('aiConsole.knowledge')}</Typography.Title>
      </div>
      {tabs.length ? <Tabs items={tabs} /> : <Alert type="warning" showIcon title={t('aiConsole.workspaceForbidden')} />}
    </div>
  )
}

function Inventory({ canPolicy }: { canPolicy: boolean }) {
  const { t } = useTranslation()
  const [scope, setScope] = useState<KnowledgeScope>()
  const [section, setSection] = useState<KnowledgeSection>('files')
  const [cursor, setCursor] = useState<string>()
  const [previous, setPrevious] = useState<(string | undefined)[]>([])
  const [refresh, setRefresh] = useState(0)
  const [page, setPage] = useState<Awaited<ReturnType<typeof knowledgeConsoleApi.list>>>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [file, setFile] = useState<FileSummary>()
  const label = (field: string) => t(`aiConsole.${field}`)

  useEffect(() => {
    if (!scope) return
    const controller = new AbortController()
    knowledgeConsoleApi.list(scope, section, controller.signal, cursor).then((data) => {
      if (controller.signal.aborted) return
      setPage(data)
      setLoading(false)
    }).catch((err: unknown) => {
      if (controller.signal.aborted) return
      setError(apiError(err))
      setLoading(false)
    })
    return () => controller.abort()
  }, [scope, section, cursor, refresh])

  const pending = () => {
    setPage(undefined)
    setError('')
    setLoading(true)
  }

  const choose = (values: KnowledgeScope) => {
    pending()
    setPrevious([])
    setCursor(undefined)
    setScope({ system_id: values.system_id.trim(), dataset_id: values.dataset_id.trim() })
  }

  const chooseSection = (value: string) => {
    if (!scope || value === section) return
    pending()
    setSection(value as KnowledgeSection)
    setCursor(undefined)
    setPrevious([])
  }

  const next = () => {
    if (!page?.next_cursor) return
    pending()
    setPrevious([...previous, cursor])
    setCursor(page.next_cursor)
  }

  const back = () => {
    if (!previous.length) return
    pending()
    setCursor(previous.at(-1))
    setPrevious(previous.slice(0, -1))
  }

  const reload = () => {
    pending()
    setRefresh(value => value + 1)
  }

  const statusTag = (value: string) => <Tag>{t(`aiConsole.statuses.${value}`, { defaultValue: value })}</Tag>
  const status = { title: label('status'), dataIndex: 'status', render: statusTag }

  return (
    <Card>
      <ScopeForm onSubmit={choose} canPolicy={canPolicy} loading={loading} />
      {scope && (
        <>
          <Tabs activeKey={section} onChange={chooseSection} items={(['files', 'tasks', 'sync'] as const).map(key => ({ key, label: label(key) }))} />
          {error && <Alert type="error" showIcon title={error} className="ai-console-feedback" />}
          {section === 'files' && <Table rowKey="resource_id" size="small" pagination={false} loading={loading} dataSource={page?.files ?? []}
            scroll={{ x: 'max-content' }} columns={[
              { title: label('resource'), dataIndex: 'resource_id' },
              { title: label('resourceType'), dataIndex: 'resource_type',
                render: (value: string) => t(`aiConsole.resourceTypes.${value}`, { defaultValue: value }) },
              { title: label('parent'), dataIndex: 'parent_id' }, status,
              { title: label('contentVersion'), dataIndex: 'content_version' },
              { title: label('aclVersion'), dataIndex: 'acl_version' },
              { key: 'acl', render: (_, row: FileSummary) => (row.editable || !!row.rules?.length) &&
                <Button onClick={() => setFile(row)}>{label('fileACL')}</Button> },
            ]} />}
          {section === 'tasks' && <Table rowKey="task_id" size="small" pagination={false} loading={loading} dataSource={page?.tasks ?? []}
            scroll={{ x: 'max-content' }} columns={[
              { title: label('task'), dataIndex: 'task_id' }, { title: label('resource'), dataIndex: 'resource_id' }, status,
              { title: label('aclVersion'), dataIndex: 'acl_version' }, { title: label('indexVersion'), dataIndex: 'index_version' },
              { title: label('attempts'), dataIndex: 'attempts', render: value => value ?? 0 },
              { title: label('errorCode'), dataIndex: 'error_code' },
            ]} />}
          {section === 'sync' && <Table rowKey="id" size="small" pagination={false} loading={loading} dataSource={page?.sync_runs ?? []}
            scroll={{ x: 'max-content' }} columns={[
              { title: label('syncRun'), dataIndex: 'id' }, status,
              ...(!page?.sync_details_hidden ? [
                { title: label('watermark'), dataIndex: 'watermark' },
                { title: label('page'), dataIndex: 'page', render: (value?: number) => value ?? 0 },
                { title: label('seen'), dataIndex: 'seen_count', render: (value?: number) => value ?? 0 },
                { title: label('removed'), dataIndex: 'removed_count', render: (value?: number) => value ?? 0 },
              ] : []),
            ]} />}
          <Space wrap className="ai-cursor-actions">
            <Button disabled={loading || !previous.length} onClick={back}>{label('previous')}</Button>
            <Button disabled={loading || !page?.next_cursor} onClick={next}>{label('next')}</Button>
            <Button loading={loading} onClick={reload}>{t('common.refresh')}</Button>
          </Space>
          {file && <FileACL scope={scope} file={file} close={() => setFile(undefined)} saved={() => { setFile(undefined); reload() }} />}
        </>
      )}
    </Card>
  )
}

function ScopeForm({ canPolicy, loading, onSubmit }: {
  canPolicy: boolean
  loading: boolean
  onSubmit: (scope: KnowledgeScope) => void
}) {
  const { t } = useTranslation()
  const [form] = Form.useForm<KnowledgeScope>()
  const id = Form.useWatch('system_id', form)
  const [catalog, setCatalog] = useState<{ id: string; datasets?: SourcePolicy['datasets']; error?: string }>()
  const [busy, setBusy] = useState(false)

  const load = async () => {
    if (!id?.trim()) return
    setBusy(true)
    try {
      setCatalog({ id, datasets: (await aiSettingsApi.getSource(id.trim())).datasets ?? [] })
    } catch (error) {
      setCatalog({ id, error: apiError(error) })
    } finally {
      setBusy(false)
    }
  }

  const current = catalog?.id === id ? catalog : undefined
  return (
    <Form form={form} layout="vertical" onFinish={onSubmit} className="ai-scope-form">
      <Form.Item name="system_id" label={t('aiSettings.sourceID')} rules={[{ required: true, whitespace: true, max: 128 }]}>
        <SourcePicker disabled={loading || busy} />
      </Form.Item>
      <Form.Item name="dataset_id" label={t('aiSettings.fields.dataset_id')} rules={[{ required: true, whitespace: true, max: 255 }]}>
        <Input disabled={loading || busy} list="ai-known-datasets" />
      </Form.Item>
      <datalist id="ai-known-datasets">{current?.datasets?.filter(dataset => dataset.enabled).map(dataset => <option value={dataset.id} key={dataset.id} />)}</datalist>
      <Space wrap>
        {canPolicy && <Button disabled={!id?.trim() || loading} loading={busy} onClick={() => void load()}>{t('aiConsole.loadDatasets')}</Button>}
        <Button type="primary" htmlType="submit" loading={loading} disabled={busy}>{t('aiConsole.openScope')}</Button>
      </Space>
      {current?.error && <Alert type="error" showIcon title={current.error} />}
    </Form>
  )
}

function FileACL({ scope, file, saved, close }: {
  scope: KnowledgeScope
  file: FileSummary
  saved: () => void
  close: () => void
}) {
  const { t } = useTranslation()
  const { message } = App.useApp()
  const [form] = Form.useForm<{ inherit_parent: boolean; rules: FileRule[] }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const save = async (values: { inherit_parent: boolean; rules: FileRule[] }) => {
    setBusy(true)
    setError('')
    try {
      await knowledgeConsoleApi.updateACL(scope, file, values.inherit_parent, values.rules ?? [])
      message.success(t('aiConsole.aclSaved'))
      saved()
    } catch (err) {
      setError(apiError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open width={840} title={t('aiConsole.fileACLTitle', { id: file.resource_id })} onCancel={close}
      footer={file.editable ? undefined : null} okText={t('common.save')} confirmLoading={busy} onOk={() => form.submit()}
      cancelButtonProps={{ disabled: busy }} closable={!busy} maskClosable={!busy}>
      <Alert type="info" showIcon className="ai-console-feedback"
        title={t(file.editable ? 'aiConsole.aclHelp' : 'aiConsole.externalACLHelp')} />
      {error && <Alert type="error" showIcon title={error} className="ai-console-feedback" />}
      <Form form={form} layout="vertical" initialValues={{ inherit_parent: !!file.inherit_parent, rules: file.rules ?? [] }}
        disabled={busy || !file.editable} onFinish={save}>
        <Form.Item name="inherit_parent" label={t('aiConsole.inheritParent')} valuePropName="checked"><Switch /></Form.Item>
        <ACLRules name="rules" external={!file.editable} disabled={!file.editable} />
      </Form>
    </Modal>
  )
}

import { useCallback, useEffect, useState } from 'react'
import { Alert, App, Button, Card, Col, Form, Input, Modal, Row, Select, Space, Switch, Table, Tag, Typography } from 'antd'
import { DeleteOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { agentRegistryApi, AGENT_REGISTRY_SERVICE, type AgentProfile, type RegisteredTool } from '../../api/agentRegistry'
import { apiError } from '../../api/client'
import { modelApi, MODEL_SERVICE, type Model } from '../../api/models'
import { useAuthStore } from '../../store/auth'
import SourceDatasetFields from './SourceDatasetFields'
import useSourceCatalog from './useSourceCatalog'

type ProfileValues = Omit<AgentProfile, 'id' | 'revision'>

function missingToolDatasets(entries: RegisteredTool[], selected?: string[], datasets?: AgentProfile['datasets']) {
  return entries.flatMap(({ name, required_dataset: target }) =>
    target && selected?.includes(name) && !datasets?.some(dataset =>
      dataset?.source_id === target.source_id && dataset?.dataset_id === target.dataset_id,
    ) ? [{ name, ...target }] : [],
  )
}

export default function AgentProfiles({ autoLoad = false }: { autoLoad?: boolean }) {
  const { t } = useTranslation()
  const { message } = App.useApp()
  const hasPermission = useAuthStore(state => state.hasPermission)
  const can = (operation: string) => hasPermission(`${AGENT_REGISTRY_SERVICE}/${operation}`)
  const [form] = Form.useForm<ProfileValues>()
  const [rows, setRows] = useState<AgentProfile[]>()
  const [next, setNext] = useState<string>()
  const [dialog, setDialog] = useState<{ current?: AgentProfile }>()
  const [tools, setTools] = useState<{ entries: Awaited<ReturnType<typeof agentRegistryApi.tools>>; error?: string }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [models, setModels] = useState<{ entries: Model[]; error?: string }>()
  const canListModels = hasPermission(`${MODEL_SERVICE}/ListModels`)
  const canListTools = can('ListRegisteredTools')
  const [editError, setEditError] = useState('')
  const editing = !!dialog
  const needModels = editing || rows !== undefined
  const catalog = useSourceCatalog(editing)
  const datasets = Form.useWatch('datasets', form)
  const selectedTools = Form.useWatch('tools', form)
  const modelID = Form.useWatch('model_id', form)
  const toolEntries = canListTools ? tools?.entries ?? [] : []
  const missingDatasets = missingToolDatasets(toolEntries, selectedTools, datasets)

  const load = useCallback(async (after?: string) => {
    setBusy(true)
    setError('')
    try {
      const page = await agentRegistryApi.list(after)
      setRows(current => after ? [...(current ?? []), ...(page.agents ?? [])] : page.agents ?? [])
      setNext(page.next_after_id)
    } catch (err) {
      setError(apiError(err))
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (!autoLoad) return
    const start = window.setTimeout(() => { void load() }, 0)
    return () => window.clearTimeout(start)
  }, [autoLoad, load])

  useEffect(() => {
    if (!needModels || !canListModels) return
    const controller = new AbortController()
    const read = async () => {
      const entries: Model[] = []
      let after: string | undefined
      do {
        const data = await modelApi.list({ kind: 'llm', after_id: after, page_size: 100 }, controller.signal)
        entries.push(...(data.models ?? []))
        after = data.next_after_id
      } while (after)
      if (!controller.signal.aborted) setModels({ entries })
    }
    void read().catch((err: unknown) => {
      if (!controller.signal.aborted) setModels({ entries: [], error: apiError(err) })
    })
    return () => controller.abort()
  }, [needModels, canListModels])

  useEffect(() => {
    if (!editing || !canListTools) return
    const controller = new AbortController()
    void agentRegistryApi.tools(controller.signal).then(entries => {
      if (!controller.signal.aborted) setTools({ entries })
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) setTools({ entries: [], error: apiError(err) })
    })
    return () => controller.abort()
  }, [editing, canListTools])

  const edit = (current?: AgentProfile) => {
    setEditError('')
    setTools(undefined)
    setDialog({ current })
    form.resetFields()
    form.setFieldsValue(current ? {
      name: current.name, model_id: current.model_id, enabled: current.enabled ?? false, system_prompt: current.system_prompt,
      datasets: current.datasets, tools: current.tools,
    } : { enabled: false })
  }

  const save = async (values: ProfileValues) => {
    setEditError('')
    if (missingToolDatasets(toolEntries, values.tools, values.datasets).length) return
    setBusy(true)
    try {
      await agentRegistryApi.save(values, dialog?.current)
      setDialog(undefined)
      message.success(t('agentRegistry.saved'))
      await load()
    } catch (err) {
      setEditError(apiError(err))
    } finally {
      setBusy(false)
    }
  }

  const disable = async (current: AgentProfile) => {
    setBusy(true)
    setError('')
    try {
      await agentRegistryApi.disable(current)
      await load()
    } catch (err) {
      setError(apiError(err))
    } finally {
      setBusy(false)
    }
  }

  const modelEntries = canListModels ? models?.entries ?? [] : []
  const modelNames = new Map(modelEntries.map(model => [model.id, model.definition.name]))
  const modelOptions = modelEntries.filter(model => model.definition.enabled && model.approved_classes?.includes('internal'))
    .map(model => ({ value: model.id, label: model.definition.name, disabled: false }))
  if (modelID && !modelOptions.some(model => model.value === modelID)) {
    modelOptions.push({ value: modelID, label: modelNames.get(modelID) ?? modelID, disabled: true })
  }
  const modelHint = !canListModels ? t('agentRegistry.modelPermission') : models?.error ||
    (models && !modelOptions.some(model => !model.disabled) ? t('agentRegistry.noModels') : undefined)
  const toolHint = !canListTools ? t('agentRegistry.toolsPermission') : tools?.error ||
    (tools && !toolEntries.some(tool => tool.name === 'web_search') ? t('agentRegistry.webSearchUnavailable') : undefined)

  return (
    <Card title={t('agentRegistry.title')} extra={
      <Space wrap>
        <Button icon={<ReloadOutlined />} loading={busy} onClick={() => { void load() }}>{t('common.refresh')}</Button>
        {can('CreateAgent') && <Button type="primary" icon={<PlusOutlined />} disabled={busy} onClick={() => edit()}>{t('agentRegistry.create')}</Button>}
      </Space>
    }>
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />}
      {rows === undefined ? <Typography.Text type="secondary">{t('agentRegistry.loadHelp')}</Typography.Text> : (
        <>
          <Table<AgentProfile> rowKey="id" size="small" loading={busy} dataSource={rows} pagination={false} scroll={{ x: 'max-content' }}
            columns={[
              { title: t('agentRegistry.name'), dataIndex: 'name' },
              { title: t('agentRegistry.id'), dataIndex: 'id' },
              { title: t('agentRegistry.model'), render: (_, row) => modelNames.get(row.model_id) ?? row.model_id },
              { title: t('agentRegistry.status'), render: (_, row) => <Tag color={row.enabled ? 'green' : 'default'}>{t(row.enabled ? 'agentRegistry.enabled' : 'agentRegistry.disabled')}</Tag> },
              { key: 'actions', render: (_, row) => (
                <Space wrap>
                  {can('UpdateAgent') && <Button disabled={busy} onClick={() => edit(row)}>{t('common.edit')}</Button>}
                  {row.enabled && can('DeleteAgent') && <Button danger disabled={busy} onClick={() => { void disable(row) }}>{t('agentRegistry.disable')}</Button>}
                </Space>
              ) },
            ]}
          />
          {next && <Button type="link" disabled={busy} onClick={() => { void load(next) }}>{t('agentRegistry.more')}</Button>}
        </>
      )}
      <Modal forceRender open={!!dialog} title={t(dialog?.current ? 'agentRegistry.edit' : 'agentRegistry.create')} onCancel={() => setDialog(undefined)}
        okText={t('common.save')} onOk={() => form.submit()} confirmLoading={busy} okButtonProps={{ disabled: missingDatasets.length > 0 }}>
        {editError && <Alert type="error" showIcon message={editError} style={{ marginBottom: 12 }} />}
        <Form<ProfileValues> form={form} layout="vertical" onFinish={save} disabled={busy}>
          <Form.Item name="name" label={t('agentRegistry.name')} rules={[{ required: true }]}><Input maxLength={128} /></Form.Item>
          <Form.Item name="model_id" label={t('agentRegistry.model')} rules={[{ required: true }]} extra={modelHint}>
            <Select showSearch loading={canListModels && !models} disabled={busy || !canListModels} options={modelOptions} filterOption={(input, option) =>
              `${option?.value ?? ''} ${option?.label ?? ''}`.toLowerCase().includes(input.toLowerCase())} />
          </Form.Item>
          <Form.Item name="system_prompt" label={t('agentRegistry.prompt')}><Input.TextArea rows={4} maxLength={8192} /></Form.Item>
          <Form.Item name="enabled" label={t('agentRegistry.enabled')} valuePropName="checked"><Switch /></Form.Item>
          <Form.Item name="tools" label={t('agentRegistry.tools')} extra={
            <Space direction="vertical" size={2}>
              {toolHint}
              {missingDatasets.map(({ name, source_id, dataset_id }) => (
                <Typography.Text type="danger" key={name}>
                  {t('agentRegistry.missingToolDataset', { name, source: source_id, dataset: dataset_id })}
                </Typography.Text>
              ))}
            </Space>
          }>
            <Select mode="multiple" loading={canListTools && !tools} disabled={busy || !canListTools || !tools || !!tools.error} options={toolEntries.map(tool => ({
              value: tool.name, label: tool.approval_required ? t('agentRegistry.approvedTool', { name: tool.name }) : tool.name,
            }))} />
          </Form.Item>
          <Form.List name="datasets">
            {(fields, { add, remove }) => (
              <Space direction="vertical" style={{ width: '100%' }}>
                {fields.map(({ key, name }) => (
                  <Row key={key} gutter={12}>
                    <SourceDatasetFields active={editing} name={[name]} sourceId={datasets?.[name]?.source_id} datasetId={datasets?.[name]?.dataset_id}
                      catalog={catalog} required disabled={busy} columns={{ xs: 24, sm: 10 }}
                      clearDataset={() => form.setFieldValue(['datasets', name, 'dataset_id'], undefined)} />
                    <Col xs={24} sm={4}>
                      <Button type="text" danger icon={<DeleteOutlined />} aria-label={t('aiSettings.remove')} onClick={() => remove(name)} />
                    </Col>
                  </Row>
                ))}
                <Button icon={<PlusOutlined />} disabled={busy || !catalog.permitted || catalog.failed} onClick={() => add({})}>{t('agentRegistry.addDataset')}</Button>
                {!fields.length && !catalog.permitted && <Typography.Text type="secondary">{t('aiSettings.datasetBinding.permission')}</Typography.Text>}
                {!fields.length && catalog.failed && <Typography.Text type="secondary">{t('aiSettings.datasetBinding.loadFailed')}</Typography.Text>}
              </Space>
            )}
          </Form.List>
        </Form>
      </Modal>
    </Card>
  )
}

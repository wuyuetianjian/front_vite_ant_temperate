import { useEffect, useState } from 'react'
import {
  Alert, App as AntdApp, Button, Descriptions, Dropdown, Form, Input, InputNumber, Modal,
  Select, Space, Switch, Table, Tag, Typography, type TableProps,
} from 'antd'
import { EllipsisOutlined, FilterOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { isAxiosError } from 'axios'
import {
  MODEL_SERVICE, dataClasses, modelApi, modelKinds, modelProviders,
  type DataClass, type Model, type ModelDefinition, type ModelKind,
} from '../../api/models'
import { apiError } from '../../api/client'
import config from '../../config'
import { useAuthStore } from '../../store/auth'
import './aiConsole.css'

type Dialog =
  | { kind: 'edit'; model?: Model }
  | { kind: 'rotate' | 'approve' | 'check'; model: Model }

type ModelForm = ModelDefinition & {
  api_key?: string
  data_classes?: DataClass[]
  capability?: string
}

export default function ModelsPage() {
  const { t } = useTranslation()
  const { message, modal } = AntdApp.useApp()
  const hasPermission = useAuthStore((state) => state.hasPermission)
  const [kind, setKind] = useState<ModelKind>()
  const [cursors, setCursors] = useState([''])
  const [reload, setReload] = useState(0)
  const [page, setPage] = useState<{ rows: Model[]; next?: string }>({ rows: [] })
  const [loadState, setLoadState] = useState<{ busy: boolean; error?: string; disabled?: boolean }>({ busy: true })
  const [dialog, setDialog] = useState<Dialog>()
  const cursor = cursors[cursors.length - 1]

  useEffect(() => {
    const controller = new AbortController()
    const load = async () => {
      setLoadState({ busy: true })
      try {
        const response = await modelApi.list({
          kind, after_id: cursor || undefined, page_size: config.defaultPageSize,
        }, controller.signal)
        if (!controller.signal.aborted) {
          setPage({ rows: response.models ?? [], next: response.next_after_id })
          setLoadState({ busy: false })
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          const disabled = isAxiosError(err) && err.response?.data?.reason === 'AI_DISABLED'
          setPage({ rows: [] })
          setLoadState({ busy: false, disabled, error: disabled ? t('models.disabledCenter') : apiError(err) })
        }
      }
    }
    void load()
    return () => controller.abort()
  }, [cursor, kind, reload, t])

  const can = (operation: string) => hasPermission(`${MODEL_SERVICE}/${operation}`)
  const refresh = () => setReload((value) => value + 1)

  const setDefault = async (model: Model) => {
    try {
      await modelApi.setDefault(model, !model.is_default)
      message.success(t('models.saved'))
    } catch (err) {
      message.error(apiError(err))
    } finally {
      refresh()
    }
  }

  const remove = (model: Model) => {
    modal.confirm({
      title: t('models.deleteTitle', { name: model.definition.name }),
      okText: t('common.delete'),
      okButtonProps: { danger: true },
      async onOk() {
        try {
          await modelApi.delete(model)
          message.success(t('models.saved'))
          setCursors([''])
        } catch (err) {
          message.error(apiError(err))
        } finally {
          refresh()
        }
      },
    })
  }

  const columns: TableProps<Model>['columns'] = [
    {
      title: t('models.name'), key: 'name',
      render: (_, m) => (
        <Space orientation="vertical" size={2}>
          <Typography.Text strong>{m.definition.name}</Typography.Text>
          <Typography.Text type="secondary" style={{ overflowWrap: 'anywhere' }}>{m.definition.model_id}</Typography.Text>
          <Typography.Text code copyable={{ text: m.id }} style={{ overflowWrap: 'anywhere' }}>{m.id}</Typography.Text>
        </Space>
      ),
    },
    {
      title: t('models.kindLabel'), key: 'kind',
      render: (_, m) => <Tag>{t(`models.kind.${m.definition.kind}`)}</Tag>,
    },
    {
      title: t('models.endpoint'), key: 'endpoint', width: 300,
      render: (_, m) => <Typography.Text ellipsis={{ tooltip: m.definition.base_url }} style={{ maxWidth: 290 }}>{m.definition.base_url}</Typography.Text>,
    },
    {
      title: t('models.status'), key: 'status',
      render: (_, m) => (
        <Space wrap size={[4, 4]}>
          <Tag color={m.definition.enabled ? 'success' : 'default'}>
            {t(m.definition.enabled ? 'models.enabled' : 'models.disabled')}
          </Tag>
          {m.is_default && <Tag color="processing">{t('models.default')}</Tag>}
          <Typography.Text type="secondary">{t(m.has_api_key ? 'models.keyPresent' : 'models.noKey')}</Typography.Text>
        </Space>
      ),
    },
    {
      title: t('models.classes'), key: 'classes',
      render: (_, m) => m.approved_classes?.length
        ? <Space wrap size={[2, 4]}>{m.approved_classes.map((item) => <Tag key={item}>{t(`models.class.${item}`)}</Tag>)}</Space>
        : <Typography.Text type="secondary">{t('models.noApproval')}</Typography.Text>,
    },
    {
      title: t('models.actions'), key: 'actions', align: 'right', fixed: 'right', width: 110,
      render: (_, m) => {
        const items = [
          can('UpdateModel') && { key: 'edit', label: t('models.edit'), onClick: () => setDialog({ kind: 'edit', model: m }) },
          can('RotateModelKey') && { key: 'rotate', label: t('models.rotate'), onClick: () => setDialog({ kind: 'rotate', model: m }) },
          can('SetModelApproval') && { key: 'approve', label: t('models.approve'), onClick: () => setDialog({ kind: 'approve', model: m }) },
          can('SetDefaultModel') && {
            key: 'default', label: t(m.is_default ? 'models.clearDefault' : 'models.setDefault'),
            disabled: !m.is_default && (!m.definition.enabled || !m.approved_classes?.length),
            onClick: () => void setDefault(m),
          },
          can('CheckModel') && { key: 'check', label: t('models.check'), onClick: () => setDialog({ kind: 'check', model: m }) },
          can('DeleteModel') && { key: 'delete', label: t('common.delete'), danger: true, onClick: () => remove(m) },
        ].filter((item) => item !== false)
        return items.length > 0 && (
          <Dropdown menu={{ items }} trigger={['click']}>
            <Button type="text" icon={<EllipsisOutlined />} aria-label={t('models.actionsFor', { name: m.definition.name })} />
          </Dropdown>
        )
      },
    },
  ]

  return (
    <section className="ai-console-stack" aria-label={t('models.title')}>
      <div className="admin-page-header">
        <Typography.Title level={4} className="admin-page-title">{t('models.title')}</Typography.Title>
        {can('CreateModel') && (
          <Button type="primary" disabled={loadState.disabled} icon={<PlusOutlined />} onClick={() => setDialog({ kind: 'edit' })}>
            {t('models.create')}
          </Button>
        )}
      </div>
      <div className="admin-toolbar ai-model-filter">
        <Select<ModelKind>
          allowClear value={kind} placeholder={t('models.allKinds')} aria-label={t('models.kindLabel')}
          prefix={<FilterOutlined />}
          options={modelKinds.map((value) => ({ value, label: t(`models.kind.${value}`) }))}
          onChange={(value) => { setKind(value); setCursors(['']) }}
        />
        <Button icon={<ReloadOutlined />} loading={loadState.busy} onClick={refresh}>{t('common.refresh')}</Button>
      </div>
      {loadState.error && <Alert title={loadState.error} type={loadState.disabled ? 'info' : 'error'} showIcon />}
      <Table
        rowKey="id" loading={loadState.busy} columns={columns} dataSource={page.rows}
        pagination={false} scroll={{ x: 1020 }}
      />
      <Space wrap className="ai-cursor-actions">
        <Button disabled={loadState.busy || cursors.length === 1} onClick={() => setCursors((items) => items.slice(0, -1))}>{t('models.previous')}</Button>
        <Button disabled={loadState.busy || !page.next} onClick={() => {
          const next = page.next
          if (next) setCursors((items) => [...items, next])
        }}>{t('models.next')}</Button>
      </Space>
      {dialog && (
        <ModelDialog dialog={dialog} onClose={() => setDialog(undefined)} onSaved={refresh} />
      )}
    </section>
  )
}

function ModelDialog({ dialog, onClose, onSaved }: {
  dialog: Dialog
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const { message } = AntdApp.useApp()
  const [form] = Form.useForm<ModelForm>()
  const [busy, setBusy] = useState(false)
  const [verified, setVerified] = useState(false)
  const canRotate = useAuthStore(state => state.hasPermission(`${MODEL_SERVICE}/RotateModelKey`))
  const needsVerification = dialog.kind === 'edit' || dialog.kind === 'rotate'
  const [check, setCheck] = useState<{ supported?: boolean; dimensions?: number }>()
  const model = dialog.model
  const selectedKind = Form.useWatch('kind', form) ?? model?.definition.kind
  const capabilities = model?.definition.kind === 'llm'
    ? ['connectivity', 'streaming', 'tools', 'structured']
    : model?.definition.kind === 'embedding' ? ['connectivity', 'dimensions'] : ['connectivity']
  const title = dialog.kind === 'edit' ? (model ? 'edit' : 'create') : dialog.kind

  const submit = async (values: ModelForm, validateOnly = false) => {
    if (busy || (needsVerification && !validateOnly && !verified)) return
    setBusy(true)
    setVerified(false)
    setCheck(undefined)
    try {
      switch (dialog.kind) {
        case 'edit': {
          const { api_key, temperature, max_tokens, dimensions, ...fields } = values
          const definition = {
            ...fields,
            temperature: fields.kind === 'llm' ? temperature ?? undefined : undefined,
            max_tokens: fields.kind === 'llm' ? max_tokens ?? undefined : undefined,
            dimensions: fields.kind === 'embedding' ? dimensions ?? undefined : undefined,
            report_stream_usage: fields.kind === 'llm' ? fields.report_stream_usage : undefined,
          }
          if (dialog.model) await modelApi.update(dialog.model, definition, api_key || undefined, validateOnly)
          else await modelApi.create(definition, api_key, validateOnly)
          break
        }
        case 'rotate':
          await modelApi.rotate(dialog.model, values.api_key, validateOnly)
          break
        case 'approve':
          await modelApi.approve(dialog.model, values.data_classes ?? [])
          break
        case 'check':
          setCheck(await modelApi.check(dialog.model, values.capability ?? 'connectivity'))
          return
      }
      if (validateOnly) {
        setVerified(true)
        return
      }
      message.success(t('models.saved'))
      onSaved()
      onClose()
    } catch (err) {
      message.error(apiError(err))
      if (isAxiosError(err) && err.response?.status === 409) onSaved()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open title={t(`models.${title}`)} onCancel={onClose} onOk={() => form.submit()}
      confirmLoading={busy} closable={!busy} maskClosable={!busy} keyboard={!busy}
      cancelButtonProps={{ disabled: busy }}
      okText={dialog.kind === 'check' ? t('models.runCheck') : t(needsVerification ? 'aiSettings.verification.confirm' : 'common.save')}
      okButtonProps={{ disabled: needsVerification && !verified }}
    >
      <Form<ModelForm>
        form={form} layout="vertical" disabled={busy} onValuesChange={() => setVerified(false)} onFinish={(values) => void submit(values)}
        initialValues={{
          provider: modelProviders[0], kind: 'llm', enabled: false, ...model?.definition,
          data_classes: model?.approved_classes ?? [], capability: 'connectivity',
        }}
      >
        {dialog.kind === 'edit' && (
          <>
            <Form.Item name="name" label={t('models.name')} rules={[{ required: true }]}>
              <Input maxLength={255} />
            </Form.Item>
            <Form.Item name="kind" label={t('models.kindLabel')} rules={[{ required: true }]}>
              <Select disabled={!!model} options={modelKinds.map((value) => ({ value, label: t(`models.kind.${value}`) }))} />
            </Form.Item>
            <Form.Item name="provider" label={t('models.provider')} rules={[{ required: true }]}>
              <Select options={modelProviders.map(value => ({
                value,
                label: t(`models.providers.${value}`),
              }))} />
            </Form.Item>
            <Form.Item name="base_url" label={t('models.endpoint')} extra={t('models.endpointHint')} rules={[{ required: true, type: 'url' }]}>
              <Input maxLength={2048} autoComplete="off" />
            </Form.Item>
            <Form.Item name="model_id" label={t('models.modelId')} rules={[{ required: true }]}>
              <Input maxLength={255} />
            </Form.Item>
            {(!model || canRotate) && <Form.Item name="api_key" label={t('models.apiKey')} extra={model ? t('models.editCredentialHint') : undefined}><Input.Password autoComplete="new-password" maxLength={4096} /></Form.Item>}
            <Form.Item name="timeout_seconds" label={t('models.timeout')} rules={[{ required: true, type: 'integer', min: 1 }]}>
              <InputNumber min={1} precision={0} style={{ width: '100%' }} />
            </Form.Item>
            {selectedKind === 'llm' && (
              <>
                <Form.Item name="temperature" label={t('models.temperature')}>
                  <InputNumber min={0} max={2} step={0.1} />
                </Form.Item>
                <Form.Item name="max_tokens" label={t('models.maxTokens')}>
                  <InputNumber min={1} precision={0} />
                </Form.Item>
                <Form.Item name="report_stream_usage" label={t('models.streamUsage')} valuePropName="checked">
                  <Switch />
                </Form.Item>
              </>
            )}
            {selectedKind === 'embedding' && (
              <Form.Item name="dimensions" label={t('models.dimensions')} rules={[{ required: true, type: 'integer', min: 1 }]}>
                <InputNumber min={1} precision={0} />
              </Form.Item>
            )}
            <Form.Item name="enabled" label={t('models.enabled')} valuePropName="checked"><Switch /></Form.Item>
            {model && <Typography.Text type="secondary">{t('models.changeApprovalHint')}</Typography.Text>}
          </>
        )}
        {dialog.kind === 'rotate' && (
          <Form.Item name="api_key" label={t('models.apiKey')} extra={t('models.rotateHint')}>
            <Input.Password autoComplete="new-password" maxLength={4096} />
          </Form.Item>
        )}
        {dialog.kind === 'approve' && (
          <>
            {dialog.model.endpoint_zone && (
              <Descriptions column={1} size="small" style={{ marginBottom: 16 }} items={[
                { key: 'zone', label: t('models.endpointZone'), children: t(`models.zone.${dialog.model.endpoint_zone}`) },
                { key: 'region', label: t('models.region'), children: dialog.model.deployment_region },
                { key: 'retention', label: t('models.retention'), children: dialog.model.retention_policy },
              ]} />
            )}
            <Form.Item name="data_classes" label={t('models.classes')} extra={t('models.approveHint')}>
              <Select mode="multiple" options={dataClasses.map((value) => ({ value, label: t(`models.class.${value}`) }))} />
            </Form.Item>
          </>
        )}
        {needsVerification && <Space wrap>
          <Button loading={busy} onClick={() => {
            void form.validateFields().then(values => submit(values, true)).catch(() => {})
          }}>{t('aiSettings.verification.run')}</Button>
          <Typography.Text aria-live="polite" type={verified ? 'success' : 'secondary'}>
            {t(verified ? 'aiSettings.verification.passed' : 'aiSettings.verification.required')}
          </Typography.Text>
        </Space>}
        {dialog.kind === 'check' && (
          <>
            <Form.Item name="capability" label={t('models.capability')} extra={t('models.checkHint')}>
              <Select options={capabilities.map((value) => ({ value, label: t(`models.capabilities.${value}`) }))} />
            </Form.Item>
            {check && <Alert showIcon type={check.supported ? 'success' : 'warning'} title={t(check.supported ? 'models.checkPassed' : 'models.checkUnsupported')} description={check.dimensions ? t('models.dimensionResult', { count: check.dimensions }) : undefined} />}
          </>
        )}
      </Form>
    </Modal>
  )
}

import { useState } from 'react'
import { Button, Card, Col, Form, Input, Row, Select, Space, Switch } from 'antd'
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import type { SourcePolicy } from '../../api/aiSettings'
import { ACLRules } from './ACLRules'

const toolActions = ['view', 'retrieve', 'read', 'download', 'tool']
const accountActions = ['ingest', 'publish_acl', 'delete', 'revoke', 'move', 'identity_sync', 'group_sync', 'task_read', 'sync']

export default function SourcePolicyFields({ policy, disabled, existing, onChange }: {
  policy: SourcePolicy
  disabled: boolean
  existing: boolean
  onChange: (policy: SourcePolicy) => void
}) {
  const { t } = useTranslation()
  const [form] = Form.useForm<SourcePolicy>()
  const [savedDatasetCount] = useState(() => existing ? policy.datasets?.length ?? 0 : 0)
  const mode = Form.useWatch('mode', form) ?? policy.mode
  const ingestion = Form.useWatch('ingestion', { form, preserve: true })
  const datasets = Form.useWatch('datasets', form) ?? policy.datasets ?? []
  const field = (name: string) => t(`aiSettings.fields.${name}`, { defaultValue: t(`aiConsole.${name}`, { defaultValue: name }) })
  const options = (key: string, values: string[]) => values.map(value => ({
    value, label: t(`aiConsole.${key}.${value}`, { defaultValue: value }),
  }))
  const datasetOptions = datasets.filter(dataset => !!dataset?.id).map(dataset => ({ value: dataset.id }))

  return (
    <Form form={form} layout="vertical" disabled={disabled} initialValues={policy}
      onValuesChange={() => onChange({ ...policy, ...form.getFieldsValue(true) })}>
      <Row gutter={12}>
        <Col xs={24} md={8}><Form.Item name="mode" label={t('aiConsole.sourceMode')}>
          <Select disabled={disabled || existing} options={options('modes', ['local', 'live', 'simulated'])} onChange={value => {
            if (value === 'local') {
              form.setFieldsValue({ identity_domain: '', policy_version: '', provider_id: '' })
              if (form.getFieldValue('inheritance') === 'provider') form.setFieldValue('inheritance', 'deny_overrides')
            }
            if (value === 'simulated') form.setFieldValue('provider_id', '')
            if (form.getFieldValue('ingestion')) form.setFieldValue(['ingestion', 'permission_mode'],
              value === 'local' ? 'platform_managed' : 'source_authoritative')
            onChange({ ...policy, ...form.getFieldsValue(true) })
          }} />
        </Form.Item></Col>
        <Col xs={24} md={8}><Form.Item name="inheritance" label={t('aiConsole.inheritance')}>
          <Select options={options('inheritances', mode === 'local' ? ['deny_overrides', 'nearest'] : ['deny_overrides', 'nearest', 'provider'])} />
        </Form.Item></Col>
        <Col xs={24} md={8}><Form.Item name="enabled" label={field('enabled')} valuePropName="checked"><Switch /></Form.Item></Col>
        {mode !== 'local' && <>
          <Col xs={24} md={8}><Form.Item name="identity_domain" label={field('identity_domain')}><Input disabled={disabled || existing} /></Form.Item></Col>
          {mode === 'live' && <Col xs={24} md={8}><Form.Item name="provider_id" label={t('aiConsole.providerID')}><Input disabled={disabled || existing} /></Form.Item></Col>}
          <Col xs={24} md={8}><Form.Item name="policy_version" label={field('policy_version')}><Input /></Form.Item></Col>
        </>}
      </Row>
      <Space orientation="vertical" className="ai-source-fields">
        <Card size="small" title={t('aiConsole.ingestionPolicy')} extra={!disabled &&
          <Switch aria-label={t('aiConsole.ingestionPolicy')} checked={!!ingestion} onChange={enabled => {
            form.setFieldValue('ingestion', enabled ? {
              permission_mode: mode === 'local' ? 'platform_managed' : 'source_authoritative',
            } : undefined)
            onChange({ ...policy, ...form.getFieldsValue(true) })
          }} />}>
          {!!ingestion && <Row gutter={12}>
            <Col xs={24} md={8}><Form.Item name={['ingestion', 'permission_mode']} label={t('aiConsole.permissionMode')}>
              <Select options={options('permissionModes', mode === 'local' ? ['platform_managed'] : ['source_authoritative', 'live_authorization'])} />
            </Form.Item></Col>
            <Col xs={24} md={8}><Form.Item name={['ingestion', 'min_classification']} label={t('aiConsole.minClassification')}>
              <Select options={options('classifications', ['public', 'internal', 'confidential', 'restricted'])} />
            </Form.Item></Col>
            {mode !== 'local' && <Col xs={24} md={8}>
              <Form.Item name={['ingestion', 'identity_dataset_id']} label={t('aiConsole.identityDataset')}><Select allowClear options={datasetOptions} /></Form.Item>
            </Col>}
            <Col xs={12} md={6}><Form.Item name={['ingestion', 'allow_recreate']} label={t('aiConsole.allowRecreate')} valuePropName="checked"><Switch /></Form.Item></Col>
            <Col xs={12} md={6}><Form.Item name={['ingestion', 'allow_full_sync']} label={t('aiConsole.allowFullSync')} valuePropName="checked"><Switch /></Form.Item></Col>
          </Row>}
        </Card>
        <Form.List name="datasets">
          {(fields, { add, remove }) => (
            <Card size="small" title={t('aiConsole.datasets')}>
              {!fields.length && disabled && <span>—</span>}
              {fields.map(({ key, name }) => {
                const saved = name < savedDatasetCount
                return <Card key={key} type="inner" size="small" className="ai-console-feedback" extra={!disabled && !saved &&
                  <Button type="text" danger icon={<DeleteOutlined />} aria-label={t('aiSettings.remove')} onClick={() => remove(name)} />}>
                  <Row gutter={12}>
                    <Col xs={16} md={10}><Form.Item name={[name, 'id']} label={field('dataset_id')}>
                      <Input disabled={disabled || saved} />
                    </Form.Item></Col>
                    <Col xs={8} md={6}><Form.Item name={[name, 'enabled']} label={field('enabled')} valuePropName="checked"><Switch /></Form.Item></Col>
                  </Row>
                  <ACLRules name={[name, 'rules']} dataset external={mode !== 'local'} disabled={disabled} />
                </Card>
              })}
              {!disabled && <Button icon={<PlusOutlined />} onClick={() => add({ id: '', enabled: false, rules: [] })}>{t('aiConsole.addDataset')}</Button>}
            </Card>
          )}
        </Form.List>
        <Card size="small" title={t('aiConsole.toolAuthorization')}>
          <ScopeRules name="agents" datasetOptions={datasetOptions} disabled={disabled} />
        </Card>
        <Card size="small" title={t('aiConsole.accountScopes')}>
          <ScopeRules name="accounts" datasetOptions={datasetOptions} disabled={disabled} />
        </Card>
      </Space>
    </Form>
  )
}

function ScopeRules({ name, datasetOptions, disabled }: {
  name: 'agents' | 'accounts'
  datasetOptions: { value: string }[]
  disabled: boolean
}) {
  const { t } = useTranslation()
  const agent = name === 'agents'
  return (
    <Form.List name={name}>
      {(fields, { add, remove }) => (
        <>
          {fields.map(field => (
            <Row key={field.key} gutter={[12, 0]} className="ai-rule-row">
              <Col xs={12} md={5}>
                <Form.Item name={[field.name, agent ? 'agent_id' : 'account_id']}
                  label={t(agent ? 'agentRegistry.id' : 'aiConsole.accountID')}><Input /></Form.Item>
              </Col>
              {agent && <Col xs={12} md={5}>
                <Form.Item name={[field.name, 'tool']} label={t('aiConsole.toolName')}><Input /></Form.Item>
              </Col>}
              <Col xs={12} md={5}>
                <Form.Item name={[field.name, 'dataset_id']} label={t('aiSettings.fields.dataset_id')}>
                  <Select options={datasetOptions} />
                </Form.Item>
              </Col>
              <Col xs={12} md={7}>
                <Form.Item name={[field.name, 'actions']} label={t('aiConsole.permission')}>
                  <Select mode="multiple" options={(agent ? toolActions : accountActions).map(value => ({
                    value, label: t(`aiConsole.actions.${value}`, { defaultValue: value }),
                  }))} />
                </Form.Item>
              </Col>
              <Col xs={5} md={2}>
                {!disabled && <Button type="text" danger icon={<DeleteOutlined />} className="ai-remove-rule"
                  aria-label={t('aiSettings.remove')} onClick={() => remove(field.name)} />}
              </Col>
            </Row>
          ))}
          {!disabled && <Button icon={<PlusOutlined />} onClick={() => add({})}>{t('aiConsole.addScope')}</Button>}
        </>
      )}
    </Form.List>
  )
}

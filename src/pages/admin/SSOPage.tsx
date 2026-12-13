import { useCallback, useEffect, useState } from 'react'
import {
  Alert, App as AntdApp, Button, Card, Col, Collapse, Divider, Form, Input, Modal,
  Popconfirm, Radio, Row, Select, Space, Switch, Table, Tag, Tooltip, Typography,
  type TableProps,
} from 'antd'
import {
  PlusOutlined, EditOutlined, DeleteOutlined,
  CheckCircleOutlined, StopOutlined, KeyOutlined, ReloadOutlined,
} from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import './account-lists.css'
import { ssoApi } from '../../api/sso'
import { apiError } from '../../api/client'
import { settingsApi } from '../../api/settings'
import { apiOrigin } from '../../config'
import { useAuthStore } from '../../store/auth'
import type { SSOProvider } from '../../types'

const SVC = '/temperate.v1.TemperateService'

const { Title, Text, Paragraph } = Typography
const { TextArea } = Input

type ProviderType = SSOProvider['type']
type TestStatus = 'idle' | 'testing' | 'passed' | 'failed'

const TYPE_LABELS: Record<ProviderType, { label: string; color: string }> = {
  oauth1:  { label: 'OAuth 1.0', color: 'geekblue' },
  oauth2:  { label: 'OAuth 2.0', color: 'blue' },
  oidc:    { label: 'OIDC',      color: 'blue' },
  saml1:   { label: 'SAML 1.0', color: 'orange' },
  saml2:   { label: 'SAML 2.0', color: 'volcano' },
  ldap:    { label: 'LDAP',     color: 'cyan' },
}

// ── Per-protocol field definitions ─────────────────────────────────────────
interface FieldDef { key: string; label: string; textarea?: boolean; password?: boolean; hint?: string; required?: boolean; radioOptions?: { value: string; label: string }[] }
const FORM_META_KEYS = new Set(['name', 'type', 'enabled', 'icon', 'sort_order', 'test_username', 'test_password'])

const FIELDS: Record<ProviderType, FieldDef[]> = {
  oauth1: [
    { key: 'consumer_key',       label: 'Consumer Key',       required: true },
    { key: 'consumer_secret',    label: 'Consumer Secret',    password: true, required: true },
    { key: 'request_token_url',  label: 'Request Token URL',  required: true },
    { key: 'access_token_url',   label: 'Access Token URL',   required: true },
    { key: 'authorize_url',      label: 'Authorize URL',      required: true },
    { key: 'user_info_url',      label: 'User Info URL',      required: true },
    { key: 'user_attr_username', label: 'Username Attribute', hint: 'default: login' },
    { key: 'user_attr_email',    label: 'Email Attribute',    hint: 'default: email' },
    { key: 'user_attr_name',     label: 'Name Attribute',     hint: 'default: name' },
  ],
  oauth2: [
    { key: 'client_id',          label: 'Client ID',          required: true },
    { key: 'client_secret',      label: 'Client Secret',      password: true, required: true },
    { key: 'authorize_url',      label: 'Authorization URL',  required: true },
    { key: 'token_url',          label: 'Token URL',          required: true },
    { key: 'user_info_url',      label: 'User Info URL',      required: true },
    { key: 'scopes',             label: 'Scopes',             hint: 'space-separated, e.g. openid profile email' },
    { key: 'pkce',               label: 'PKCE',               hint: 'true / false' },
    { key: 'user_attr_username', label: 'Username Attribute', hint: 'default: login' },
    { key: 'user_attr_email',    label: 'Email Attribute',    hint: 'default: email' },
    { key: 'user_attr_name',     label: 'Name Attribute',     hint: 'default: name' },
  ],
  oidc: [
    { key: 'client_id',          label: 'Client ID',       required: true, hint: 'Keycloak client → Settings → Client ID' },
    { key: 'client_secret',      label: 'Client Secret',   password: true, required: true, hint: 'Keycloak client → Credentials → Client secret' },
    { key: 'issuer',             label: 'Issuer URL',      required: true, hint: 'realm issuer, e.g. http://<host>/realms/<realm>' },
    { key: 'scopes',             label: 'Scopes',          hint: 'space-separated; must include openid' },
    { key: 'pkce',               label: 'PKCE Code Challenge Method', hint: 'S256 to enable; empty to disable' },
    { key: 'user_attr_username', label: 'Username Claim',  hint: 'default: preferred_username' },
    { key: 'user_attr_email',    label: 'Email Claim',     hint: 'default: email' },
    { key: 'user_attr_name',     label: 'Name Claim',      hint: 'default: name' },
  ],
  saml1: [
    { key: 'idp_entity_id',      label: 'IdP Entity ID',              required: true, hint: 'Keycloak realm entityID, e.g. http://127.0.0.1:8080/realms/test' },
    { key: 'sp_entity_id',       label: 'Client ID',                  required: true, hint: 'the SAML client’s Client ID (must be a SAML client, absolute URI)' },
    { key: 'idp_sso_url',        label: 'Single Sign-On Service URL', required: true, hint: '.../realms/<realm>/protocol/saml' },
    { key: 'slo_url',            label: 'Single Logout Service URL',  hint: 'optional' },
    { key: 'idp_certificate',    label: 'IdP Signing Certificate',    textarea: true, required: true, hint: 'realm cert from .../protocol/saml/descriptor — not the client cert' },
    { key: 'name_id_format',     label: 'Name ID Format',             hint: 'empty = IdP default (Keycloak: username); or email / persistent / transient' },
    { key: 'user_attr_username', label: 'Username Attribute',         hint: 'empty = use NameID (Keycloak username); or an assertion attribute name e.g. email' },
    { key: 'user_attr_email',    label: 'Email Attribute',            hint: 'assertion email attribute' },
    { key: 'user_attr_name',     label: 'Display Name Attribute',     hint: 'assertion display-name attribute' },
  ],
  saml2: [
    { key: 'idp_entity_id',      label: 'IdP Entity ID',              required: true, hint: 'Keycloak realm entityID, e.g. http://127.0.0.1:8080/realms/test' },
    { key: 'sp_entity_id',       label: 'Client ID',                  required: true, hint: 'the SAML client’s Client ID (must be a SAML client, absolute URI)' },
    { key: 'idp_sso_url',        label: 'Single Sign-On Service URL', required: true, hint: '.../realms/<realm>/protocol/saml' },
    { key: 'slo_url',            label: 'Single Logout Service URL',  hint: 'optional' },
    { key: 'idp_certificate',    label: 'IdP Signing Certificate',    textarea: true, required: true, hint: 'realm cert from .../protocol/saml/descriptor — not the client cert' },
    { key: 'sp_private_key',     label: 'SP Private Key',             textarea: true, hint: 'pairs with the certificate; use the Generate button below' },
    { key: 'sp_certificate',     label: 'Signing Keys Certificate',   textarea: true, hint: 'import into the Keycloak client’s Keys → Signing keys' },
    { key: 'name_id_format',     label: 'Name ID Format',             hint: 'empty = IdP default (Keycloak: username); or email / persistent / transient' },
    { key: 'sign_request',       label: 'Client signature required',  hint: 'true / false' },
    { key: 'user_attr_username', label: 'Username Attribute',         hint: 'empty = use NameID (Keycloak username); or an assertion attribute name e.g. email' },
    { key: 'user_attr_email',    label: 'Email Attribute',            hint: 'assertion email attribute' },
    { key: 'user_attr_name',     label: 'Display Name Attribute',     hint: 'assertion display-name attribute' },
  ],
  ldap: [
    { key: 'host',               label: 'Host',             required: true },
    { key: 'port',               label: 'Port',             hint: 'default: 389 (636 for LDAPS)' },
    { key: 'tls', label: 'TLS Mode', radioOptions: [
        { value: 'none',     label: 'None' },
        { value: 'starttls', label: 'StartTLS' },
        { value: 'tls',      label: 'TLS' },
      ]},
    { key: 'skip_tls_verify', label: 'Skip TLS Verify', radioOptions: [
        { value: 'false', label: 'No' },
        { value: 'true',  label: 'Yes' },
      ]},
    { key: 'bind_dn',            label: 'Bind DN',          required: true },
    { key: 'bind_password',      label: 'Bind Password',    password: true, required: true },
    { key: 'base_dn',            label: 'Base DN',          required: true },
    { key: 'user_filter',        label: 'User Filter',      hint: 'e.g. (uid={username})' },
    { key: 'group_base_dn',      label: 'Group Base DN' },
    { key: 'group_filter',       label: 'Group Filter' },
    { key: 'attr_username',      label: 'Username Attribute', hint: 'default: uid' },
    { key: 'attr_email',         label: 'Email Attribute',    hint: 'default: mail' },
    { key: 'attr_display_name',  label: 'Display Name Attribute', hint: 'default: cn' },
  ],
}

// ── Component ──────────────────────────────────────────────────────────────
export default function SSOPage() {
  const { t } = useTranslation()
  const { message } = AntdApp.useApp()
  const [providers, setProviders] = useState<SSOProvider[]>([])
  const [loading, setLoading] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<SSOProvider | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [testStatus, setTestStatus] = useState<TestStatus>('idle')
  const [testMessage, setTestMessage] = useState('')
  const [testedSignature, setTestedSignature] = useState('')
  const [selectedType, setSelectedType] = useState<ProviderType>('oauth2')
  const [generatingKey, setGeneratingKey] = useState(false)
  const [form] = Form.useForm()
  const [localAuthEnabled, setLocalAuthEnabled] = useState(true)
  const [savingLocalAuth, setSavingLocalAuth] = useState(false)
  const user = useAuthStore((s) => s.user)
  const hasPermission = useAuthStore((s) => s.hasPermission)
  const canEditLocalAuth = Boolean(user)
    && hasPermission(`${SVC}/GetSystemSettings`)
    && hasPermission(`${SVC}/UpdateSystemSettings`)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [list, publicOptions] = await Promise.all([ssoApi.list(true), ssoApi.listPublic()])
      setProviders(list)
      setLocalAuthEnabled(publicOptions.localAuthEnabled)
    }
    catch (err) { message.error(apiError(err)) }
    finally { setLoading(false) }
  }, [message])

  useEffect(() => { void load() }, [load])

  const handleLocalAuthChange = async (checked: boolean) => {
    if (!checked && !providers.some((p) => p.enabled)) {
      message.warning(t('sso.localAuthDisableWarning'))
      return
    }
    setSavingLocalAuth(true)
    try {
      // PATCH /v1/settings replaces every field, so send the current settings back unchanged.
      const current = await settingsApi.get()
      const updated = await settingsApi.update({ ...current, local_auth_enabled: checked })
      setLocalAuthEnabled(updated.local_auth_enabled ?? checked)
      message.success(t('common.success'))
    } catch (err) {
      message.error(apiError(err))
    } finally {
      setSavingLocalAuth(false)
    }
  }

  const openCreate = () => {
    setEditing(null)
    setSelectedType('oauth2')
    resetTestState()
    form.resetFields()
    form.setFieldsValue({ type: 'oauth2', enabled: false, sort_order: 0, icon: '' })
    setModalOpen(true)
  }

  const openEdit = (p: SSOProvider) => {
    setEditing(p)
    setSelectedType(p.type)
    resetTestState()
    form.resetFields()
    form.setFieldsValue({
      name: p.name,
      type: p.type,
      enabled: p.enabled,
      icon: p.icon,
      sort_order: p.sort_order,
      ...p.config,
    })
    setModalOpen(true)
  }

  const resetTestState = () => {
    setTestStatus('idle')
    setTestMessage('')
    setTestedSignature('')
  }

  const providerConfigFromValues = (values: Record<string, string | boolean | number>) => {
    const config: Record<string, string> = {}
    for (const [k, v] of Object.entries(values)) {
      if (FORM_META_KEYS.has(k)) continue
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        config[k] = String(v)
      }
    }
    // When editing, preserve existing values for fields left blank (e.g. password fields
    // that browsers refuse to visually pre-fill but whose values are in editing.config).
    if (editing) {
      for (const [k, v] of Object.entries(editing.config ?? {})) {
        if (!(k in config) && v) config[k] = v
      }
    }
    return config
  }

  const testSignatureFromValues = (values: Record<string, string | boolean | number>) => JSON.stringify({
    type: values.type,
    config: providerConfigFromValues(values),
    username: values.test_username,
    password: values.test_password,
  })

  const saveProvider = async (values: Record<string, string | boolean | number>, skipTest: boolean) => {
    const { name, type, enabled, icon, sort_order, ...configValues } = values
    void configValues
    if (enabled) {
      const enabledCount = providers.filter((x) => x.enabled && x.id !== (editing?.id ?? -1)).length
      if (enabledCount >= 1) {
        message.error(t('sso.tooManyEnabled'))
        return
      }
    }
    if (type === 'ldap' && !skipTest) {
      const signature = testSignatureFromValues(values)
      if (testStatus !== 'passed' || testedSignature !== signature) {
        message.error(t('sso.testRequired'))
        return
      }
    }
    const config = providerConfigFromValues(values)
    setSubmitting(true)
    try {
      const payload = {
        name: name as string,
        enabled: Boolean(enabled),
        icon: (icon as string) || '',
        sort_order: Number(sort_order) || 0,
        config,
      }
      if (editing) {
        await ssoApi.update(editing.id, payload)
      } else {
        await ssoApi.create({ ...payload, type: type as string })
      }
      message.success(t('common.success'))
      setModalOpen(false)
      load()
    } catch (err) {
      message.error(apiError(err))
    } finally {
      setSubmitting(false)
    }
  }

  const handleSubmit = async (values: Record<string, string | boolean | number>) => {
    await saveProvider(values, false)
  }

  const handleGenerateSamlKeyPair = async () => {
    setGeneratingKey(true)
    try {
      const cn = String(form.getFieldValue('sp_entity_id') || form.getFieldValue('name') || '')
      const { private_key, certificate } = await ssoApi.generateSamlKeyPair(cn)
      form.setFieldsValue({ sp_private_key: private_key, sp_certificate: certificate, sign_request: 'true' })
      message.success(t('sso.keyPairGenerated'))
    } catch (err) {
      message.error(apiError(err))
    } finally {
      setGeneratingKey(false)
    }
  }

  const handleSaveWithoutTest = async () => {
    const values = await form.validateFields()
    await saveProvider(values, true)
  }

  const handleTestProvider = async () => {
    const values = await form.validateFields()
    const config = providerConfigFromValues(values)
    const signature = testSignatureFromValues(values)
    setTestStatus('testing')
    setTestMessage('')
    try {
      const result = await ssoApi.test({
        type: values.type as string,
        config,
        username: values.test_username as string,
        password: values.test_password as string,
      })
      setTestStatus('passed')
      setTestedSignature(signature)
      setTestMessage(result.display_name ? t('sso.testPassedWithName', { name: result.display_name }) : t('sso.testPassed'))
    } catch (err) {
      setTestStatus('failed')
      setTestedSignature('')
      setTestMessage(apiError(err) || t('sso.testFailed'))
    }
  }

  const handleDelete = async (id: number) => {
    try {
      await ssoApi.delete(id)
      message.success(t('common.success'))
      load()
    } catch (err) { message.error(apiError(err)) }
  }

  const handleToggle = async (p: SSOProvider) => {
    if (!p.enabled) {
      const enabledCount = providers.filter((x) => x.enabled && x.id !== p.id).length
      if (enabledCount >= 1) {
        message.error(t('sso.tooManyEnabled'))
        return
      }
    }
    try {
      await ssoApi.update(p.id, {
        name: p.name, enabled: !p.enabled, icon: p.icon,
        sort_order: p.sort_order, config: p.config,
      })
      load()
    } catch (err) { message.error(apiError(err)) }
  }

  const columns: TableProps<SSOProvider>['columns'] = [
    {
      title: t('common.id'), dataIndex: 'id', width: 60,
    },
    {
      title: t('sso.provider'), dataIndex: 'name',
      render: (name: string, r) => (
        <Space>
          {r.icon && <span style={{ fontSize: 18 }}>{r.icon}</span>}
          <Text strong>{name}</Text>
        </Space>
      ),
    },
    {
      title: t('sso.protocol'), dataIndex: 'type',
      render: (type: ProviderType) => {
        const meta = TYPE_LABELS[type] ?? { label: type, color: 'default' }
        return <Tag color={meta.color}>{meta.label}</Tag>
      },
    },
    {
      title: t('users.status'), dataIndex: 'enabled', width: 90,
      render: (enabled: boolean, r) => (
        <Switch
          size="small"
          aria-label={r.name}
          checked={enabled}
          checkedChildren={<CheckCircleOutlined />}
          unCheckedChildren={<StopOutlined />}
          onChange={() => handleToggle(r)}
        />
      ),
    },
    {
      title: t('sso.sortOrder'), dataIndex: 'sort_order', width: 80,
    },
    {
      title: t('common.actions'), width: 100,
      render: (_, r) => (
        <Space size={4}>
          <Tooltip title={t('sso.edit')}>
            <Button type="text" size="small" aria-label={t('sso.edit')} icon={<EditOutlined />} onClick={() => openEdit(r)} />
          </Tooltip>
          <Popconfirm
            title={t('sso.deleteConfirm', { name: r.name })}
            onConfirm={() => handleDelete(r.id)}
          >
            <Tooltip title={t('common.delete')}>
              <Button type="text" size="small" danger aria-label={t('common.delete')} icon={<DeleteOutlined />} />
            </Tooltip>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  const fields = FIELDS[selectedType] ?? []

  return (
    <div className="admin-page account-list-page">
      <div className="admin-page-header">
        <Title level={4} className="admin-page-title">{t('sso.title')}</Title>
        <Space wrap>
          <Button loading={loading} icon={<ReloadOutlined />} onClick={() => void load()}>{t('common.refresh')}</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            {t('sso.create')}
          </Button>
        </Space>
      </div>

      <Card style={{ borderRadius: 12 }}>
        <Row align="middle" justify="space-between" gutter={[12, 12]}>
          <Col>
            <Space direction="vertical" size={2}>
              <Text strong>{t('sso.localAuth')}</Text>
              <Text type="secondary" style={{ fontSize: 12 }}>{t('sso.localAuthDesc')}</Text>
            </Space>
          </Col>
          <Col>
            <Switch
              aria-label={t('sso.localAuth')}
              checked={localAuthEnabled}
              loading={savingLocalAuth}
              disabled={!canEditLocalAuth}
              checkedChildren={t('common.enabled')}
              unCheckedChildren={t('common.disabled')}
              onChange={handleLocalAuthChange}
            />
          </Col>
        </Row>
      </Card>

      <Alert
        type="info"
        showIcon
        message={t('sso.callbackHint')}
        description={
          <Text code copyable className="sso-callback" style={{ fontSize: 13 }}>
            {`${apiOrigin()}/v1/sso/callback/{id}`}
          </Text>
        }
        style={{ borderRadius: 10 }}
      />

      <Divider style={{ margin: '4px 0' }}>
        <Text type="secondary" style={{ fontSize: 13 }}>{t('sso.externalProviders')}</Text>
      </Divider>

      <Table
        rowKey="id"
        columns={columns}
        dataSource={providers}
        loading={loading}
        pagination={false}
        bordered={false}
        scroll={{ x: 680 }}
        style={{ borderRadius: 12, overflow: 'hidden' }}
      />

      <Modal
        title={editing ? t('sso.edit') : t('sso.create')}
        open={modalOpen}
        onOk={() => form.submit()}
        onCancel={() => setModalOpen(false)}
        confirmLoading={submitting}
        footer={[
          <Button key="cancel" onClick={() => setModalOpen(false)}>{t('common.cancel')}</Button>,
          selectedType === 'ldap' && <Button key="skip" onClick={handleSaveWithoutTest} loading={submitting}>{t('sso.saveWithoutTest')}</Button>,
          <Button key="save" type="primary" onClick={() => form.submit()} loading={submitting}>{t('common.save')}</Button>,
        ].filter(Boolean)}
        width={640}
        destroyOnHidden
        styles={{ body: { maxHeight: '70vh', overflowY: 'auto', paddingRight: 4 } }}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleSubmit}
          onValuesChange={() => {
            if (selectedType === 'ldap') resetTestState()
          }}
          style={{ marginTop: 12 }}
        >
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item label={t('common.name')} name="name" rules={[{ required: true }]}>
                <Input placeholder={t('sso.namePlaceholder')} />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item label={t('sso.icon')} name="icon">
                <Input placeholder="🔐" maxLength={4} />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item label={t('sso.sortOrder')} name="sort_order">
                <Input type="number" placeholder="0" />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={12}>
            <Col span={12}>
              <Form.Item label={t('sso.protocol')} name="type" rules={[{ required: true }]}>
                <Select
                  disabled={Boolean(editing)}
                  onChange={(v) => { setSelectedType(v as ProviderType); resetTestState() }}
                  options={Object.entries(TYPE_LABELS).map(([v, m]) => ({ value: v, label: m.label }))}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label={t('users.status')} name="enabled" valuePropName="checked"
                getValueProps={(v) => ({ checked: Boolean(v) })}
                getValueFromEvent={(c: boolean) => c}>
                <Switch checkedChildren={t('common.enabled')} unCheckedChildren={t('common.disabled')} />
              </Form.Item>
            </Col>
          </Row>

          <Divider style={{ margin: '4px 0 16px' }}>
            <Tag color={TYPE_LABELS[selectedType]?.color}>{TYPE_LABELS[selectedType]?.label}</Tag>
            <Text type="secondary" style={{ fontSize: 12, marginLeft: 6 }}>{t('sso.configSection')}</Text>
          </Divider>

          {fields.map((f) => (
            <Form.Item
              key={f.key}
              label={f.label}
              name={f.key}
              rules={f.required ? [{ required: true, message: `${f.label} ${t('sso.required')}` }] : []}
              extra={f.hint ? <Text type="secondary" style={{ fontSize: 11 }}>{f.hint}</Text> : undefined}
            >
              {f.radioOptions ? (
                <Radio.Group options={f.radioOptions} />
              ) : f.textarea ? (
                <TextArea rows={4} style={{ fontFamily: 'monospace', fontSize: 12 }} />
              ) : f.password ? (
                <Input.Password autoComplete="new-password" />
              ) : (
                <Input />
              )}
            </Form.Item>
          ))}

          {(selectedType === 'saml1' || selectedType === 'saml2') && (
            <Form.Item extra={<Text type="secondary" style={{ fontSize: 11 }}>{t('sso.generateKeyPairHint')}</Text>}>
              <Button onClick={handleGenerateSamlKeyPair} loading={generatingKey} icon={<KeyOutlined />}>
                {t('sso.generateKeyPair')}
              </Button>
            </Form.Item>
          )}

          <Divider style={{ margin: '8px 0 16px' }}>{t('sso.testSection')}</Divider>
          {selectedType === 'ldap' ? (
            <>
              <Alert
                type={testStatus === 'passed' ? 'success' : testStatus === 'failed' ? 'error' : 'info'}
                showIcon
                message={testMessage || t('sso.testHint')}
                style={{ marginBottom: 16, borderRadius: 8 }}
              />
              <Row gutter={12}>
                <Col span={12}>
                  <Form.Item label={t('sso.testUsername')} name="test_username" rules={[{ required: true, message: t('sso.testUsernameRequired') }]}>
                    <Input autoComplete="username" />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item label={t('sso.testPassword')} name="test_password" rules={[{ required: true, message: t('sso.testPasswordRequired') }]}>
                    <Input.Password autoComplete="current-password" />
                  </Form.Item>
                </Col>
              </Row>
              <Button onClick={handleTestProvider} loading={testStatus === 'testing'} icon={<CheckCircleOutlined />}>
                {t('sso.testAccount')}
              </Button>
            </>
          ) : (
            <Alert type="info" showIcon message={t('sso.testUnsupported')} style={{ borderRadius: 8 }} />
          )}
        </Form>
      </Modal>

      {/* Protocol reference cards (collapsible so providers stay front-and-center) */}
      <Collapse
        items={[
          {
            key: 'reference',
            label: <Text strong>{t('sso.reference')}</Text>,
            children: (
              <Row gutter={[12, 12]}>
                {(Object.entries(FIELDS) as [ProviderType, FieldDef[]][]).map(([type, flds]) => (
                  <Col key={type} xs={24} sm={12} lg={8}>
                    <Card
                      size="small"
                      title={<Tag color={TYPE_LABELS[type].color}>{TYPE_LABELS[type].label}</Tag>}
                      style={{ borderRadius: 10 }}
                    >
                      <Paragraph style={{ margin: 0, fontSize: 12 }}>
                        {flds.filter((f) => f.required).map((f) => (
                          <div key={f.key}>
                            <Text type="secondary">• </Text>
                            <Text strong style={{ fontSize: 12 }}>{f.label}</Text>
                            {f.hint && <Text type="secondary" style={{ fontSize: 11 }}> ({f.hint})</Text>}
                          </div>
                        ))}
                      </Paragraph>
                    </Card>
                  </Col>
                ))}
              </Row>
            ),
          },
        ]}
      />
    </div>
  )
}

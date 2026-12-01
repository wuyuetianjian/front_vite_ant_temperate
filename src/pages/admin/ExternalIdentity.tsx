import { useState } from 'react'
import { Alert, Button, Card, Form, Input, Space, Tag, Typography } from 'antd'
import { isAxiosError } from 'axios'
import { useTranslation } from 'react-i18next'
import { AUTHORIZATION_SERVICE } from '../../api/aiSettings'
import client, { apiError } from '../../api/client'
import { useAuthStore } from '../../store/auth'

type Reference = { source: string; user: string }
type Identity = { version: number; status: string; verified_until?: string }
type Evidence = { subject: string; evidence_ref: string; groups?: string }
type Loaded = { ref: Reference; identity?: Identity; evidence?: Partial<Evidence> }
const options = { skipForbiddenRedirect: true }
const identityPath = ({ source, user }: Reference) =>
  `/v1/ai/authorization/sources/${encodeURIComponent(source)}/identities/${encodeURIComponent(user)}`

export default function ExternalIdentity() {
  const { t, i18n } = useTranslation()
  const hasPermission = useAuthStore(state => state.hasPermission)
  const canSubmit = hasPermission(`${AUTHORIZATION_SERVICE}/SubmitIdentity`)
  const canReview = hasPermission(`${AUTHORIZATION_SERVICE}/ReviewIdentity`)
  const [form] = Form.useForm<Evidence>()
  const [ref, setRef] = useState<Reference>({ source: '', user: '' })
  const [current, setCurrent] = useState<Loaded>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const load = async () => {
    const selected = { source: ref.source.trim(), user: ref.user.trim() }
    setBusy(true)
    setCurrent(undefined)
    setError('')
    setSuccess('')
    try {
      const { data } = await client.get<{ identity: Identity; subject?: string; evidence_ref?: string; groups?: string[] }>(identityPath(selected), options)
      setCurrent({ ref: selected, identity: data.identity, evidence: {
        subject: data.subject, evidence_ref: data.evidence_ref, groups: data.groups?.join(', '),
      } })
    } catch (err) {
      if (isAxiosError(err) && err.response?.status === 404) setCurrent({ ref: selected })
      else setError(apiError(err))
    } finally {
      setBusy(false)
    }
  }

  const update = async (evidence: Evidence | undefined, decision?: 'verified' | 'revoked') => {
    if (!current) return
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      const path = identityPath(current.ref)
      const version = current.identity?.version ?? 0
      const { data } = decision
        ? await client.post<Identity>(`${path}/review`, { version, decision }, options)
        : await client.put<Identity>(path, {
          version,
          subject: evidence?.subject.trim(),
          evidence_ref: evidence?.evidence_ref.trim(),
          groups: evidence?.groups?.split(',').map(group => group.trim()).filter(Boolean),
        }, options)
      setCurrent({ ...current, identity: data })
      setSuccess(t('connectors.identitySaved'))
    } catch (err) {
      setError(apiError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title={t('connectors.identityTitle')}>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Typography.Text type="secondary">{t('connectors.identityHelp')}</Typography.Text>
        <Space wrap>
          <Input aria-label={t('aiSettings.fields.source_id')} placeholder={t('aiSettings.fields.source_id')} disabled={busy}
            value={ref.source} onChange={event => { setRef({ ...ref, source: event.target.value }); setCurrent(undefined) }} />
          <Input aria-label={t('connectors.userId')} placeholder={t('connectors.userId')} inputMode="numeric" disabled={busy}
            value={ref.user} onChange={event => { setRef({ ...ref, user: event.target.value }); setCurrent(undefined) }} />
          <Button disabled={!ref.source.trim() || !/^[1-9][0-9]{0,18}$/.test(ref.user.trim())} loading={busy} onClick={() => { void load() }}>
            {t('connectors.loadIdentity')}
          </Button>
        </Space>
        {error && <Alert type="error" showIcon message={error} />}
        {success && <Alert type="success" showIcon message={success} />}
        {current && <>
          <Space wrap>
            <Tag color={current.identity?.status === 'verified' ? 'green' : 'default'}>
              {t(`connectors.identityStates.${current.identity?.status ?? 'missing'}`)}
            </Tag>
            {current.identity?.verified_until && (
              <Typography.Text type="secondary">
                {t('connectors.verifiedUntil', { date: new Date(current.identity.verified_until).toLocaleString(i18n.language) })}
              </Typography.Text>
            )}
          </Space>
          {current.identity || canSubmit ? (
            <Form<Evidence> form={form} initialValues={current.evidence} component="div" layout="vertical" disabled={!canSubmit || busy} onFinish={values => { void update(values) }}>
              <Form.Item name="subject" label={t('connectors.externalSubject')} rules={[{ required: true, whitespace: true }]}>
                <Input maxLength={255} />
              </Form.Item>
              <Form.Item name="evidence_ref" label={t('connectors.evidence')} rules={[{ required: true, whitespace: true }]}>
                <Input maxLength={255} />
              </Form.Item>
              <Form.Item name="groups" label={t('connectors.groups')}><Input placeholder={t('aiSettings.commaSeparated')} /></Form.Item>
            </Form>
          ) : null}
          <Space wrap>
            {canSubmit && <Button disabled={busy} onClick={() => form.submit()}>{t('connectors.submitIdentity')}</Button>}
            {canReview && current.identity?.status === 'pending' && (
              <Button type="primary" disabled={busy} onClick={() => { void update(undefined, 'verified') }}>{t('connectors.verifyIdentity')}</Button>
            )}
            {canReview && current.identity && current.identity.status !== 'revoked' && (
              <Button danger disabled={busy} onClick={() => { void update(undefined, 'revoked') }}>{t('connectors.revokeIdentity')}</Button>
            )}
          </Space>
        </>}
      </Space>
    </Card>
  )
}

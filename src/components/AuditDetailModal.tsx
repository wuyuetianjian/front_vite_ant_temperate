import { App as AntdApp, Button, Popover, Space, Tag, Typography } from 'antd'
import { CopyOutlined, FileSearchOutlined } from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import type { AuditLogEntry } from '../types'

const { Text } = Typography

const mutedText: React.CSSProperties = { color: 'var(--glass-text-secondary)' }
const emptyValue = <Text type="secondary">—</Text>

const FIELD_LABELS_ZH: Record<string, string> = {
  action: '动作',
  audit_log_retention_days: '审计日志保留天数',
  browser: '浏览器',
  config: '配置',
  description: '描述',
  expires_at: '过期时间',
  expires_in_days: '有效期天数',
  disabled: '禁用状态',
  display_name: '显示名称',
  enabled: '启用状态',
  icon: '图标',
  inherited_roles: '继承角色',
  ip: 'IP',
  kicked_by: '操作人',
  last_access_at: '最后访问时间',
  login_at: '登录时间',
  manager_user_id: '直属上级 ID',
  module: '模块',
  name: '名称',
  operation: '操作',
  organization_unit_id: '所属组织 ID',
  os: '系统',
  permissions: '权限',
  role_scopes: '组织授权',
  roles: '角色',
  service_account: '服务账号',
  session_id: '会话 ID',
  session_log_retention_days: '在线会话保留天数',
  sort_order: '排序',
  status: '状态',
  token_prefix: '令牌前缀',
  token_regenerated: '令牌已重置',
  totp_enabled: '2FA 状态',
  totp_verified: '2FA 验证通过',
  setup_pending: '等待绑定',
  type: '类型',
  user_id: '用户 ID',
  username: '用户',
}

const FIELD_LABELS_EN: Record<string, string> = {
  action: 'Action',
  audit_log_retention_days: 'Audit Log Retention (days)',
  browser: 'Browser',
  config: 'Config',
  description: 'Description',
  expires_at: 'Expires At',
  expires_in_days: 'Validity (days)',
  disabled: 'Disabled',
  display_name: 'Display Name',
  enabled: 'Enabled',
  icon: 'Icon',
  inherited_roles: 'Inherited Roles',
  ip: 'IP',
  kicked_by: 'Operator',
  last_access_at: 'Last Access',
  login_at: 'Login Time',
  manager_user_id: 'Direct Manager ID',
  module: 'Module',
  name: 'Name',
  operation: 'Operation',
  organization_unit_id: 'Organization ID',
  os: 'OS',
  permissions: 'Permissions',
  role_scopes: 'Role Scopes',
  roles: 'Roles',
  service_account: 'Service Account',
  session_id: 'Session ID',
  session_log_retention_days: 'Session Retention (days)',
  sort_order: 'Sort Order',
  status: 'Status',
  token_prefix: 'Token Prefix',
  token_regenerated: 'Token Regenerated',
  totp_enabled: '2FA Status',
  totp_verified: '2FA Verified',
  setup_pending: 'Pending Setup',
  type: 'Type',
  user_id: 'User ID',
  username: 'User',
}

function formatDateString(v: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T/.test(v)) return v
  const date = new Date(v)
  return Number.isNaN(date.getTime()) ? v : date.toLocaleString()
}

function ArrayDiff({ before, after }: { before: string[]; after: string[] }) {
  const bSet = new Set(before)
  const aSet = new Set(after)
  const all = Array.from(new Set([...before, ...after]))
  return (
    <Space wrap size={4}>
      {all.map((item) => {
        if (bSet.has(item) && aSet.has(item)) return <Tag key={item}>{item}</Tag>
        if (bSet.has(item)) return <Tag key={item} color="error" style={{ textDecoration: 'line-through' }}>- {item}</Tag>
        return <Tag key={item} color="success">+ {item}</Tag>
      })}
    </Space>
  )
}

type StructuredDetail = {
  summary?: string
  fields?: Record<string, unknown>
  before?: Record<string, unknown>
  after?: Record<string, unknown>
}

type ParsedDetail =
  | { kind: 'structured'; detail: StructuredDetail }
  | { kind: 'text'; content: string }

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}

function normalizeStructuredDetail(obj: Record<string, unknown>): StructuredDetail | null {
  const source = isRecord(obj.detail) ? obj.detail : obj
  const detail: StructuredDetail = {}
  if (typeof source.summary === 'string') detail.summary = source.summary
  if (isRecord(source.fields)) detail.fields = source.fields
  if (isRecord(source.before)) detail.before = source.before
  if (isRecord(source.after)) detail.after = source.after
  return detail.summary || detail.fields || detail.before || detail.after ? detail : null
}

function parseDetail(raw: string): ParsedDetail {
  try {
    const first = JSON.parse(raw)
    const obj = typeof first === 'string' ? JSON.parse(first) : first
    if (isRecord(obj)) {
      const detail = normalizeStructuredDetail(obj)
      if (detail) return { kind: 'structured', detail }
    }
  } catch {
    // Keep legacy plain-text audit details readable.
  }
  return { kind: 'text', content: raw }
}

function InfoRow({ label, value }: { label: string; value?: React.ReactNode }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '84px minmax(0, 1fr)', gap: 10, alignItems: 'start' }}>
      <Text style={{ ...mutedText, fontSize: 12 }}>{label}</Text>
      <div style={{ minWidth: 0, wordBreak: 'break-word', fontSize: 13 }}>{value || emptyValue}</div>
    </div>
  )
}

function entryUser(entry: AuditLogEntry): string {
  if (entry.username) return entry.username
  if ((entry.action === 'login' || entry.action === 'logout') && entry.resource_name) return entry.resource_name
  return ''
}

function DetailContent({ entry }: { entry: AuditLogEntry }) {
  const { t, i18n } = useTranslation()
  const isZh = (i18n.resolvedLanguage ?? i18n.language ?? 'zh').startsWith('zh')
  const fieldLabels = isZh ? FIELD_LABELS_ZH : FIELD_LABELS_EN

  const translateResource = (type: string) => {
    if (!type) return ''
    const key = `auditLogs.resources.${type}`
    const translated = t(key)
    return translated === key ? type : translated
  }

  const renderObject = (v: Record<string, unknown>): React.ReactNode => {
    const entries = Object.entries(v)
    if (entries.length === 0) return emptyValue
    return (
      <div style={{ display: 'grid', gap: 4 }}>
        {entries.map(([key, value]) => (
          <div key={key} style={{ display: 'grid', gridTemplateColumns: '104px minmax(0, 1fr)', gap: 8 }}>
            <Text type="secondary" style={{ fontSize: 12 }}>{fieldLabels[key] ?? key}</Text>
            <div style={{ minWidth: 0 }}>{renderScalar(value)}</div>
          </div>
        ))}
      </div>
    )
  }

  const renderScalar = (v: unknown): React.ReactNode => {
    if (v === null || v === undefined || v === '') return emptyValue
    if (typeof v === 'boolean') {
      return <Tag color={v ? 'success' : 'default'}>{v ? t('common.yes') : t('common.no')}</Tag>
    }
    if (Array.isArray(v)) {
      if (v.length === 0) return emptyValue
      return <Space wrap size={4}>{v.map((item, index) => <Tag key={`${String(item)}-${index}`}>{String(item)}</Tag>)}</Space>
    }
    if (typeof v === 'object') return renderObject(v as Record<string, unknown>)
    if (typeof v === 'string') return <Text>{formatDateString(v)}</Text>
    return <Text>{String(v)}</Text>
  }

  const renderDiffCell = (v: unknown, other: unknown, side: 'before' | 'after'): React.ReactNode => {
    if (Array.isArray(v) && Array.isArray(other)) {
      const before = side === 'before' ? v.map(String) : (other as unknown[]).map(String)
      const after = side === 'after' ? v.map(String) : (other as unknown[]).map(String)
      return <ArrayDiff before={before} after={after} />
    }
    return renderScalar(v)
  }

  const fallbackDetail = () => {
    const parts: string[] = []
    if (entry.action) parts.push(entry.action)
    if (entry.resource_type) parts.push(translateResource(entry.resource_type))
    if (entry.resource_name) parts.push(entry.resource_name)
    if (entry.ip) parts.push(`ip=${entry.ip}`)
    return parts.join(' · ') || t('auditLogs.noDetail')
  }

  const raw = entry.detail ?? ''
  const parsed: ParsedDetail = raw ? parseDetail(raw) : { kind: 'text', content: fallbackDetail() }
  const time = entry.created_at ? new Date(entry.created_at).toLocaleString() : ''
  const resourceType = entry.resource_type ? translateResource(entry.resource_type) : ''
  const username = entryUser(entry)

  const renderBody = () => {
    if (parsed.kind === 'text' && entry.action === 'update') {
      return (
        <div style={{ display: 'grid', gap: 8 }}>
          <Text type="secondary">{t('auditLogs.legacyUpdateHint')}</Text>
          {parsed.content && parsed.content !== fallbackDetail() && (
            <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 13, lineHeight: 1.7, maxHeight: 240, overflowY: 'auto' }}>
              {parsed.content}
            </div>
          )}
        </div>
      )
    }

    if (parsed.kind === 'text') {
      return (
        <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 13, lineHeight: 1.7, maxHeight: 320, overflowY: 'auto' }}>
          {parsed.content}
        </div>
      )
    }

    const { summary, fields, before, after } = parsed.detail
    const fieldKeys = fields ? Object.keys(fields) : []
    const diffKeys = (before || after)
      ? Array.from(new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])).filter(
          (k) => JSON.stringify(before?.[k]) !== JSON.stringify(after?.[k]),
        )
      : []

    return (
      <div style={{ display: 'grid', gap: 12 }}>
        {summary && <Text strong>{summary}</Text>}
        {fields && (
          fieldKeys.length === 0 ? (
            <Text type="secondary">{t('auditLogs.noDetail')}</Text>
          ) : (
            <table className="audit-detail-table">
              <tbody>
                {fieldKeys.map((key) => (
                  <tr key={key}>
                    <td className="audit-cell-label" style={{ width: 150 }}>{fieldLabels[key] ?? key}</td>
                    <td>{renderScalar(fields[key])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}
        {(before || after) && (
          diffKeys.length === 0 ? (
            <Text type="secondary">{t('auditLogs.noChanges')}</Text>
          ) : (
            <table className="audit-detail-table">
              <thead>
                <tr>
                  <th className="audit-cell-label" style={{ width: '24%' }}>{t('auditLogs.field')}</th>
                  <th className="audit-th-before" style={{ width: '38%' }}>{t('auditLogs.before')}</th>
                  <th className="audit-th-after" style={{ width: '38%' }}>{t('auditLogs.after')}</th>
                </tr>
              </thead>
              <tbody>
                {diffKeys.map((key) => (
                  <tr key={key}>
                    <td className="audit-cell-label">{fieldLabels[key] ?? key}</td>
                    <td className="audit-td-before">{renderDiffCell(before?.[key], after?.[key], 'before')}</td>
                    <td className="audit-td-after">{renderDiffCell(after?.[key], before?.[key], 'after')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}
        {!summary && !fields && !before && !after && <Text type="secondary">{t('auditLogs.noDetail')}</Text>}
      </div>
    )
  }

  return (
    <div style={{ width: 620, maxWidth: 'min(620px, 86vw)' }}>
      <div style={{ display: 'grid', gap: 6, marginBottom: 12 }}>
        <InfoRow label={t('auditLogs.user')} value={username} />
        <InfoRow label={t('auditLogs.resourceName')} value={resourceType ? `${resourceType}${entry.resource_name ? ` / ${entry.resource_name}` : ''}` : entry.resource_name} />
        <InfoRow label={t('auditLogs.ip')} value={entry.ip} />
        <InfoRow label={t('auditLogs.time')} value={time} />
      </div>
      <div style={{ borderTop: '1px solid var(--glass-border)', paddingTop: 12 }}>
        {renderBody()}
      </div>
    </div>
  )
}

interface Props {
  entry: AuditLogEntry
}

export default function AuditDetailPopover({ entry }: Props) {
  const { t } = useTranslation()
  const { message } = AntdApp.useApp()
  const raw = entry.detail ?? ''
  const parsed = raw ? parseDetail(raw) : null
  const isDiff = parsed?.kind === 'structured' && Boolean(parsed.detail.before || parsed.detail.after)
  const isWide = isDiff || entry.action === 'update'
  const triggerLabel = entry.action === 'update' ? t('auditLogs.viewDiff') : t('auditLogs.viewDetail')

  const actionKey = `auditLogs.actions.${entry.action}`
  const translatedAction = t(actionKey)
  const tagText = entry.action === 'update'
    ? t('auditLogs.diffTitle')
    : (translatedAction === actionKey ? (entry.action || 'audit') : translatedAction)

  const handleCopy = () => {
    const payload = raw || JSON.stringify(entry, null, 2)
    navigator.clipboard.writeText(payload)
      .then(() => message.success(t('common.copied')))
      .catch(() => {})
  }

  return (
    <Popover
      trigger="click"
      placement="left"
      styles={{ root: { maxWidth: isWide ? 680 : 640 } }}
      title={
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <Space size={6}>
            <Tag color={entry.action === 'update' ? 'blue' : 'default'} style={{ margin: 0 }}>{tagText}</Tag>
            <Text style={{ fontSize: 13 }}>{entry.resource_name || entryUser(entry) || '—'}</Text>
          </Space>
          <Button type="text" size="small" icon={<CopyOutlined />} onClick={handleCopy}>
            {t('common.copy')}
          </Button>
        </div>
      }
      content={<DetailContent entry={entry} />}
    >
      <Button type="link" size="small" icon={<FileSearchOutlined />} style={{ padding: 0 }}>
        {triggerLabel}
      </Button>
    </Popover>
  )
}

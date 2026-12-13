import { useCallback, useEffect, useState } from 'react'
import {
  App as AntdApp, Button, DatePicker, Input, Select, Tabs, Tag, Typography, type TableProps,
} from 'antd'
import { ReloadOutlined } from '@ant-design/icons'
import dayjs, { type Dayjs } from 'dayjs'
import { useTranslation } from 'react-i18next'
import './account-lists.css'
import { auditLogsApi } from '../../api/auditLogs'
import { apiError } from '../../api/client'
import AuditDetailPopover from '../../components/AuditDetailModal'
import config from '../../config'
import type { AuditLogEntry } from '../../types'
import { useListPagination, type ListPageRequest } from '../../hooks/useListPagination'
import ListTable from '../../components/ListTable'

const ADMIN_ACTIONS = [
  'create',
  'update',
  'delete',
  'kick',
  'setup_2fa',
  'enable_2fa',
  'disable_2fa',
  'admin_reset_2fa',
  'admin_reset_password',
  'regenerate_token',
]
const RESOURCE_TYPES = ['user', 'role', 'permission', 'organization', 'session', 'service_account', 'sso_provider', 'settings']

const ACTION_COLORS: Record<string, string> = {
  create: 'green',
  update: 'blue',
  delete: 'red',
  kick: 'orange',
  login: 'cyan',
  logout: 'default',
  setup_2fa: 'geekblue',
  enable_2fa: 'green',
  disable_2fa: 'volcano',
  admin_reset_2fa: 'magenta',
  admin_reset_password: 'purple',
  regenerate_token: 'purple',
}

type TabKey = 'admin' | 'login'
type TimeRange = [Dayjs, Dayjs] | null
type AuditColumn = NonNullable<TableProps<AuditLogEntry>['columns']>[number]

interface Filters {
  user: string
  action: string | undefined
  resourceType: string | undefined
  timeRange: TimeRange
}

const DEFAULT_FILTERS: Filters = { user: '', action: undefined, resourceType: undefined, timeRange: null }

export default function AuditLogsPage() {
  const { t } = useTranslation()
  const { message } = AntdApp.useApp()
  const [tab, setTab] = useState<TabKey>('admin')
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS)
  const [appliedFilters, setAppliedFilters] = useState<Filters>(DEFAULT_FILTERS)

  const pageSize = config.defaultPageSize

  const translateAction = (action: string) => {
    const key = `auditLogs.actions.${action}`
    const label = t(key)
    return label === key ? (action || '—') : label
  }

  const translateResource = (type: string) => {
    if (!type) return ''
    const key = `auditLogs.resources.${type}`
    const label = t(key)
    return label === key ? type : label
  }

  const actionLabel = (action: string): React.ReactNode => (
    <Tag color={ACTION_COLORS[action] ?? 'default'} style={{ margin: 0 }}>
      {translateAction(action)}
    </Tag>
  )

  const resourceTypeLabel = (type: string): React.ReactNode => {
    if (!type) return <Typography.Text type="secondary">—</Typography.Text>
    return <Tag style={{ margin: 0 }}>{translateResource(type)}</Tag>
  }

  const resolveUser = (r: AuditLogEntry, fallbackToResourceName = false): React.ReactNode => {
    const name = r.username || (fallbackToResourceName ? r.resource_name : '')
    return name
      ? <Typography.Text strong>{name}</Typography.Text>
      : <Typography.Text type="secondary">—</Typography.Text>
  }

  const formatResourceName = (entry: AuditLogEntry): React.ReactNode => {
    const name = entry.resource_name
    if (!name) return <Typography.Text type="secondary">—</Typography.Text>
    if (/^\d+$/.test(name) && entry.resource_type) {
      return `${translateResource(entry.resource_type)} #${name}`
    }
    return name
  }

  const fetchPage = useCallback(async ({ page_size, page_token, signal }: ListPageRequest) => {
    const res = await auditLogsApi.list({
      page_size, page_token,
      category: tab,
      ...(appliedFilters.user ? { username: appliedFilters.user } : {}),
      ...(tab === 'admin' && appliedFilters.action ? { action: appliedFilters.action } : {}),
      ...(tab === 'admin' && appliedFilters.resourceType ? { resource_type: appliedFilters.resourceType } : {}),
      ...(appliedFilters.timeRange ? {
        start_time: appliedFilters.timeRange[0].startOf('day').toISOString(),
        end_time: appliedFilters.timeRange[1].endOf('day').toISOString(),
      } : {}),
    }, signal)
    return { items: res.logs ?? [], total: res.total ?? 0 }
  }, [appliedFilters, tab])
  const list = useListPagination(fetchPage, pageSize)
  const { items: logs, total, page, setPage, loading, error, reload } = list
  useEffect(() => { if (error) message.error(apiError(error)) }, [error, message])
  useEffect(() => { setPage(1) }, [appliedFilters, tab, setPage])

  const handleSearch = (overrides?: Partial<Filters>) => {
    const f = { ...filters, ...overrides }
    setFilters(f)
    setAppliedFilters(f)
    setPage(1)
  }

  const handleReset = () => {
    setFilters(DEFAULT_FILTERS)
    setAppliedFilters(DEFAULT_FILTERS)
    setPage(1)
  }

  const handleTabChange = (key: string) => {
    const next = key as TabKey
    setTab(next)
    setFilters(DEFAULT_FILTERS)
    setAppliedFilters(DEFAULT_FILTERS)
    setPage(1)
  }

  const rangePresets = [
    { label: t('auditLogs.today'), value: [dayjs().startOf('day'), dayjs()] as [Dayjs, Dayjs] },
    { label: t('auditLogs.last7Days'), value: [dayjs().subtract(6, 'day').startOf('day'), dayjs()] as [Dayjs, Dayjs] },
    { label: t('auditLogs.last30Days'), value: [dayjs().subtract(29, 'day').startOf('day'), dayjs()] as [Dayjs, Dayjs] },
  ]

  const timeCol: AuditColumn = {
    title: t('auditLogs.time'),
    dataIndex: 'created_at',
    width: 170,
    render: (v: string) => v ? new Date(v).toLocaleString() : '—',
  }

  const detailCol: AuditColumn = {
    title: t('auditLogs.detail'),
    width: 105,
    render: (_: unknown, r: AuditLogEntry) => <AuditDetailPopover entry={r} />,
  }

  const adminColumns: TableProps<AuditLogEntry>['columns'] = [
    { title: t('common.id'), dataIndex: 'id', width: 70 },
    {
      title: t('auditLogs.user'),
      dataIndex: 'username',
      ellipsis: true,
      render: (_, r) => resolveUser(r),
    },
    { title: t('auditLogs.action'), dataIndex: 'action', width: 115, render: (v: string) => actionLabel(v) },
    {
      title: t('auditLogs.resourceType'),
      dataIndex: 'resource_type',
      width: 130,
      render: (v) => resourceTypeLabel(String(v || '')),
    },
    {
      title: t('auditLogs.resourceName'),
      dataIndex: 'resource_name',
      ellipsis: true,
      render: (_, r) => formatResourceName(r),
    },
    {
      title: t('auditLogs.ip'),
      dataIndex: 'ip',
      ellipsis: true,
      render: (v) => v ? <Typography.Text code>{v}</Typography.Text> : <Typography.Text type="secondary">—</Typography.Text>,
    },
    detailCol,
    timeCol,
  ]

  const loginColumns: TableProps<AuditLogEntry>['columns'] = [
    { title: t('common.id'), dataIndex: 'id', width: 70 },
    {
      title: t('auditLogs.user'),
      dataIndex: 'username',
      ellipsis: true,
      render: (_, r) => resolveUser(r, true),
    },
    { title: t('auditLogs.action'), dataIndex: 'action', width: 100, render: (v: string) => actionLabel(v) },
    {
      title: t('auditLogs.ip'),
      dataIndex: 'ip',
      ellipsis: true,
      render: (v) => v ? <Typography.Text code>{v}</Typography.Text> : <Typography.Text type="secondary">—</Typography.Text>,
    },
    detailCol,
    timeCol,
  ]

  const filterBar = (
    <div className="admin-toolbar account-filters audit-filters" role="search" aria-label={t('auditLogs.title')}>
      <Input.Search
        allowClear
        placeholder={t('auditLogs.filterUser')}
        aria-label={t('auditLogs.filterUser')}
        value={filters.user}
        onChange={(e) => setFilters((f) => ({ ...f, user: e.target.value }))}
        onSearch={(val) => handleSearch({ user: val.trim() })}
      />
      {tab === 'admin' && (
        <>
          <Select
            showSearch={{ optionFilterProp: 'label' }}
            allowClear
            placeholder={t('auditLogs.filterAction')}
            aria-label={t('auditLogs.filterAction')}
            value={filters.action}
            onChange={(v) => handleSearch({ action: v })}
            options={ADMIN_ACTIONS.map((a) => ({ value: a, label: translateAction(a) }))}
          />
          <Select
            showSearch={{ optionFilterProp: 'label' }}
            allowClear
            placeholder={t('auditLogs.filterResourceType')}
            aria-label={t('auditLogs.filterResourceType')}
            value={filters.resourceType}
            onChange={(v) => handleSearch({ resourceType: v })}
            options={RESOURCE_TYPES.map((r) => ({ value: r, label: translateResource(r) }))}
          />
        </>
      )}
      <DatePicker.RangePicker
        value={filters.timeRange}
        onChange={(range) => handleSearch({ timeRange: range ? [range[0]!, range[1]!] : null })}
        presets={rangePresets}
        className="audit-date-range"
      />
      <Button type="primary" onClick={() => handleSearch()}>{t('common.search')}</Button>
      <Button onClick={handleReset}>{t('common.reset')}</Button>
    </div>
  )

  const tableNode = (columns: TableProps<AuditLogEntry>['columns']) => (
    <ListTable<AuditLogEntry>
      rowKey="id"
      columns={columns}
      dataSource={logs}
      loading={loading}
      page={page} pageSize={pageSize} total={total} onPageChange={setPage}
      totalLabel={(n) => t('common.total', { count: n })}
      bordered={false}
      style={{ borderRadius: 12, overflow: 'hidden' }}
      scroll={{ x: 920 }}
    />
  )

  return (
    <div className="admin-page account-list-page">
      <div className="admin-page-header">
        <Typography.Title level={4} className="admin-page-title">{t('auditLogs.title')}</Typography.Title>
        <Button loading={loading} icon={<ReloadOutlined />} onClick={reload}>
          {t('common.refresh')}
        </Button>
      </div>
      <Tabs
        activeKey={tab}
        onChange={handleTabChange}
        items={[
          {
            key: 'admin',
            label: t('auditLogs.operationLogs'),
            children: <>{filterBar}{tableNode(adminColumns)}</>,
          },
          {
            key: 'login',
            label: t('auditLogs.loginLogs'),
            children: <>{filterBar}{tableNode(loginColumns)}</>,
          },
        ]}
      />
    </div>
  )
}

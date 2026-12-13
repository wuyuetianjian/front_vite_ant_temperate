import { useCallback, useEffect, useState } from 'react'
import {
  App as AntdApp, Button, Descriptions, Grid, Input, Popconfirm, Select, Space, Tag, Tooltip, Typography, type TableProps,
} from 'antd'
import { StopOutlined, ReloadOutlined, PauseCircleOutlined, PlayCircleOutlined, UndoOutlined } from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import './account-lists.css'
import { sessionsApi } from '../../api/sessions'
import { apiError } from '../../api/client'
import { useAuthStore } from '../../store/auth'
import config from '../../config'
import { useListPagination, type ListPageRequest } from '../../hooks/useListPagination'
import ListTable from '../../components/ListTable'
import type { SessionStatusFilter, UserSession } from '../../types'

const REFRESH_INTERVAL = 30_000

const formatTime = (value: string | null | undefined): string => {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString()
}

const formatDuration = (loginAt: string | null | undefined): string => {
  if (!loginAt) return ''
  const d = new Date(loginAt)
  if (Number.isNaN(d.getTime())) return ''
  const diffMs = Math.max(0, Date.now() - d.getTime())
  const mins = Math.floor(diffMs / 60_000)
  if (mins < 60) return `${mins}m`
  const hours = Math.floor(mins / 60)
  const rem = mins % 60
  return rem > 0 ? `${hours}h ${rem}m` : `${hours}h`
}

export default function SessionsPage() {
  const { t } = useTranslation()
  const { message } = AntdApp.useApp()
  const currentUsername = useAuthStore((s) => s.user?.username)
  const [searchInput, setSearchInput] = useState('')
  const [appliedUsername, setAppliedUsername] = useState('')
  const [statusFilter, setStatusFilter] = useState<SessionStatusFilter>('active')
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [lastUpdated, setLastUpdated] = useState('')

  const compact = !Grid.useBreakpoint().lg
  const pageSize = config.defaultPageSize

  const fetchPage = useCallback(async ({ page_size, page_token, signal }: ListPageRequest) => {
    const res = await sessionsApi.list({ page_size, page_token, username: appliedUsername || undefined, status: statusFilter }, signal)
    setLastUpdated(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }))
    return { items: res.sessions ?? [], total: res.total ?? 0 }
  }, [appliedUsername, statusFilter])
  const list = useListPagination(fetchPage, pageSize)
  const { items: sessions, total, page, setPage, loading, error, reload } = list
  useEffect(() => { if (error) message.error(apiError(error)) }, [error, message])

  // Auto-refresh every 30s while enabled and tab is visible
  useEffect(() => {
    if (!autoRefresh) return
    const id = setInterval(() => {
      if (!document.hidden) {
        reload()
      }
    }, REFRESH_INTERVAL)
    return () => clearInterval(id)
  }, [autoRefresh, reload])

  const handleSearch = (value: string) => {
    const trimmed = value.trim()
    setSearchInput(trimmed)
    setAppliedUsername(trimmed)
    setPage(1)
  }

  const handleKick = async (record: UserSession) => {
    try {
      await sessionsApi.kick(record.id)
      message.success(t('common.success'))
      reload()
    } catch (err) {
      message.error(apiError(err))
    }
  }

  const renderStatus = (status: string) => {
    if (status === 'active') return <Tag color="success">{t('sessions.statusActive')}</Tag>
    if (status === 'kicked') return <Tag color="warning">{t('sessions.statusKicked')}</Tag>
    return <Tag>{t('sessions.statusExpired')}</Tag>
  }

  const loginTime = (r: UserSession) => {
    const dur = r.status === 'active' ? formatDuration(r.login_at) : ''
    return (
      <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.35 }}>
        <span>{formatTime(r.login_at)}</span>
        {dur && (
          <Typography.Text type="secondary" style={{ fontSize: 11 }}>
            {t('sessions.onlineDuration', { duration: dur })}
          </Typography.Text>
        )}
      </div>
    )
  }

  const columns: TableProps<UserSession>['columns'] = [
    { title: t('common.id'), dataIndex: 'id', width: 70, responsive: ['lg'] },
    {
      title: t('sessions.user'),
      dataIndex: 'username',
      className: 'session-user',
      ellipsis: !compact,
      render: (username: string) => (
        <Space wrap={compact} size={6}>
          <Typography.Text strong>{username}</Typography.Text>
          {currentUsername && username === currentUsername && (
            <Tag color="blue" style={{ margin: 0 }}>{t('sessions.currentUser')}</Tag>
          )}
        </Space>
      ),
    },
    {
      title: t('sessions.loginSource'),
      dataIndex: 'login_source', responsive: ['lg'],
      width: 170,
      ellipsis: true,
      render: (_, record) => record.login_source || record.loginSource || <Typography.Text type="secondary">—</Typography.Text>,
    },
    {
      title: t('sessions.ip'),
      dataIndex: 'ip', responsive: ['lg'],
      ellipsis: true,
      render: (v) => v ? <Typography.Text code>{v}</Typography.Text> : <Typography.Text type="secondary">—</Typography.Text>,
    },
    { title: t('sessions.browser'), dataIndex: 'browser', responsive: ['lg'], ellipsis: true },
    { title: t('sessions.os'), dataIndex: 'os', responsive: ['lg'], ellipsis: true },
    {
      title: t('sessions.status'),
      dataIndex: 'status',
      width: compact ? 78 : 100,
      render: (status: string) => renderStatus(status),
    },
    {
      title: t('sessions.loginAt'),
      key: 'loginAt', responsive: ['lg'],
      width: 185,
      render: (_, record) => loginTime(record),
    },
    {
      title: t('sessions.lastAccessAt'),
      key: 'lastAccessAt', responsive: ['lg'],
      width: 170,
      render: (_, r) => formatTime(r.last_access_at),
    },
    {
      title: t('common.actions'),
      width: compact ? 88 : 110,
      render: (_, record) => record.status === 'active' ? (
        <Popconfirm
          title={t('sessions.kickConfirm')}
          onConfirm={() => handleKick(record)}
        >
          <Button type="text" size="small" danger icon={<StopOutlined />}>
            {t('sessions.kick')}
          </Button>
        </Popconfirm>
      ) : (
        <Typography.Text type="secondary">—</Typography.Text>
      ),
    },
  ]

  return (
    <div className="admin-page account-list-page">
      <div className="admin-page-header">
        <div className="admin-page-heading">
          <Typography.Title level={4} className="admin-page-title">{t('sessions.title')}</Typography.Title>
          {lastUpdated && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {t('dashboard.lastUpdated', { time: lastUpdated })}
            </Typography.Text>
          )}
        </div>
        <Space wrap>
          <Tooltip title={autoRefresh ? t('sessions.autoRefreshOn') : t('sessions.autoRefreshOff')}>
            <Button
              aria-pressed={autoRefresh}
              icon={autoRefresh ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
              type={autoRefresh ? 'default' : 'dashed'}
              onClick={() => setAutoRefresh((v) => !v)}
            >
              {autoRefresh ? t('sessions.autoRefreshOn') : t('sessions.autoRefreshOff')}
            </Button>
          </Tooltip>
          <Button loading={loading} icon={<ReloadOutlined />} onClick={reload}>{t('common.refresh')}</Button>
        </Space>
      </div>

      <div className="admin-toolbar account-filters" role="search" aria-label={t('sessions.title')}>
        <Input.Search
          allowClear
          placeholder={t('sessions.filterUser')}
          aria-label={t('sessions.filterUser')}
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          onSearch={handleSearch}
        />
        <Select<SessionStatusFilter>
          value={statusFilter}
          aria-label={t('sessions.status')}
          onChange={(next) => {
            setStatusFilter(next)
            setPage(1)
          }}
          options={[
            { value: 'active', label: t('sessions.statusActive') },
            { value: 'kicked', label: t('sessions.statusKicked') },
            { value: '', label: t('sessions.statusAll') },
          ]}
        />
        <Button
          icon={<UndoOutlined />}
          disabled={!searchInput && !appliedUsername && statusFilter === 'active'}
          onClick={() => { setStatusFilter('active'); handleSearch('') }}
        >
          {t('common.reset')}
        </Button>
      </div>

      <ListTable<UserSession>
        rowKey="id"
        columns={columns}
        dataSource={sessions}
        loading={loading}
        page={page} pageSize={pageSize} total={total} onPageChange={setPage}
        totalLabel={(n) => t('common.total', { count: n })}
        tableLayout="fixed"
        scroll={compact ? undefined : { x: 1280 }}
        expandable={compact ? {
          columnWidth: 38,
          expandedRowRender: (record) => (
            <Descriptions className="session-details" size="small" column={1}>
              <Descriptions.Item label={t('common.id')}>{record.id}</Descriptions.Item>
              <Descriptions.Item label={t('sessions.loginSource')}>{record.login_source || record.loginSource || '—'}</Descriptions.Item>
              <Descriptions.Item label={t('sessions.ip')}>{record.ip || '—'}</Descriptions.Item>
              <Descriptions.Item label={t('sessions.browser')}>{record.browser || '—'}</Descriptions.Item>
              <Descriptions.Item label={t('sessions.os')}>{record.os || '—'}</Descriptions.Item>
              <Descriptions.Item label={t('sessions.loginAt')}>{loginTime(record)}</Descriptions.Item>
              <Descriptions.Item label={t('sessions.lastAccessAt')}>{formatTime(record.last_access_at)}</Descriptions.Item>
            </Descriptions>
          ),
        } : undefined}
      />
    </div>
  )
}

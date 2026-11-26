import { useCallback, useEffect, useState } from 'react'
import {
  App as AntdApp, Button, Input, Popconfirm, Select, Space, Table, Tag, Typography, type TableProps,
} from 'antd'
import { StopOutlined, ReloadOutlined } from '@ant-design/icons'
import axios from 'axios'
import { useTranslation } from 'react-i18next'
import { sessionsApi } from '../../api/sessions'
import { apiError } from '../../api/client'
import config from '../../config'
import type { SessionStatusFilter, UserSession } from '../../types'

const REFRESH_INTERVAL = 30_000

const formatTime = (value: string | null | undefined): string => {
  if (!value) return '—'
  const d = new Date(value)
  return isNaN(d.getTime()) ? '—' : d.toLocaleString()
}

export default function SessionsPage() {
  const { t } = useTranslation()
  const { message } = AntdApp.useApp()
  const [sessions, setSessions] = useState<UserSession[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [searchInput, setSearchInput] = useState('')
  const [appliedUsername, setAppliedUsername] = useState('')
  const [statusFilter, setStatusFilter] = useState<SessionStatusFilter>('active')

  const pageSize = config.defaultPageSize

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    try {
      const res = await sessionsApi.list({
        page_size: pageSize,
        page_token: (page - 1) * pageSize,
        ...(appliedUsername ? { username: appliedUsername } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
      }, signal)
      setSessions(res.sessions ?? [])
      setTotal(res.total ?? 0)
    } catch (err) {
      if (!axios.isCancel(err)) {
        message.error(apiError(err))
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false)
      }
    }
  }, [pageSize, page, appliedUsername, statusFilter, message])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])

  // Auto-refresh every 30s while tab is visible
  useEffect(() => {
    const id = setInterval(() => {
      if (!document.hidden) {
        void load()
      }
    }, REFRESH_INTERVAL)
    return () => clearInterval(id)
  }, [load])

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
      void load()
    } catch (err) {
      message.error(apiError(err))
    }
  }

  const renderStatus = (status: string) => {
    if (status === 'active') return <Tag color="success">{t('sessions.statusActive')}</Tag>
    if (status === 'kicked') return <Tag color="warning">{t('sessions.statusKicked')}</Tag>
    return <Tag>{t('sessions.statusExpired')}</Tag>
  }

  const columns: TableProps<UserSession>['columns'] = [
    { title: t('common.id'), dataIndex: 'id', width: 70 },
    { title: t('sessions.user'), dataIndex: 'username', ellipsis: true },
    {
      title: t('sessions.loginSource'),
      dataIndex: 'login_source',
      width: 170,
      ellipsis: true,
      render: (_, record) => record.login_source || record.loginSource || <Typography.Text type="secondary">—</Typography.Text>,
    },
    {
      title: t('sessions.ip'),
      dataIndex: 'ip',
      ellipsis: true,
      render: (v) => v || <Typography.Text type="secondary">—</Typography.Text>,
    },
    { title: t('sessions.browser'), dataIndex: 'browser', ellipsis: true },
    { title: t('sessions.os'), dataIndex: 'os', ellipsis: true },
    {
      title: t('sessions.status'),
      dataIndex: 'status',
      width: 100,
      render: (status: string) => renderStatus(status),
    },
    {
      title: t('sessions.loginAt'),
      key: 'loginAt',
      width: 170,
      render: (_, r) => formatTime(r.login_at),
    },
    {
      title: t('sessions.lastAccessAt'),
      key: 'lastAccessAt',
      width: 170,
      render: (_, r) => formatTime(r.last_access_at),
    },
    {
      title: t('common.actions'),
      width: 110,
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
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <Typography.Title level={4} style={{ margin: 0 }}>{t('sessions.title')}</Typography.Title>
        <Space wrap>
          <Select<SessionStatusFilter>
            value={statusFilter}
            style={{ width: 130 }}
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
          <Input.Search
            allowClear
            placeholder={t('sessions.filterUser')}
            style={{ width: 200 }}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onSearch={handleSearch}
          />
          <Button icon={<ReloadOutlined />} onClick={() => void load()}>{t('common.refresh')}</Button>
        </Space>
      </div>

      <Table
        rowKey="id"
        columns={columns}
        dataSource={sessions}
        loading={loading}
        pagination={{
          current: page,
          pageSize,
          total,
          onChange: (p) => setPage(p),
          showTotal: (n) => t('common.total', { count: n }),
          styles: { item: { borderRadius: 999 } },
        }}
        style={{ borderRadius: 12, overflow: 'hidden' }}
        scroll={{ x: 900 }}
      />
    </div>
  )
}

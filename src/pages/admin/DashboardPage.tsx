import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Avatar, Button, Card, Col, Empty, Row, Space, Statistic, Tag, Typography, theme as antdTheme } from 'antd'
import {
  UserOutlined, TeamOutlined, SafetyOutlined, MonitorOutlined, ReloadOutlined,
  FileSearchOutlined, ApartmentOutlined, RobotOutlined, SettingOutlined,
  SafetyCertificateOutlined, RightOutlined, FundProjectionScreenOutlined,
} from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { useAuthStore } from '../../store/auth'
import { useThemeStore } from '../../store/theme'
import { useSystemSettingsStore } from '../../store/systemSettings'
import { usersApi } from '../../api/users'
import { rolesApi } from '../../api/roles'
import { permissionsApi } from '../../api/permissions'
import { sessionsApi } from '../../api/sessions'
import { auditLogsApi } from '../../api/auditLogs'
import type { AuditLogEntry } from '../../types'

const SVC = '/temperate.v1.TemperateService'

const ACTION_COLORS: Record<string, string> = {
  create: 'green',
  update: 'blue',
  delete: 'red',
  kick: 'orange',
  login: 'cyan',
  logout: 'default',
  enable_2fa: 'green',
  disable_2fa: 'volcano',
  admin_reset_2fa: 'magenta',
  admin_reset_password: 'purple',
  regenerate_token: 'purple',
}

export default function DashboardPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { token } = antdTheme.useToken()
  const user = useAuthStore((s) => s.user)
  const hasPermission = useAuthStore((s) => s.hasPermission)
  const preset = useThemeStore((s) => s.preset)
  const totpSystemEnabled = useSystemSettingsStore((s) => s.settings.totp_enabled)

  const canViewUsers = hasPermission(`${SVC}/ListUsers`)
  const canViewRoles = hasPermission(`${SVC}/ListRoles`)
  const canViewPermissions = hasPermission(`${SVC}/ListPermissions`)
  const canViewSessions = hasPermission(`${SVC}/ListSessions`)
  const canViewAuditLogs = hasPermission(`${SVC}/ListAuditLogs`)
  const canViewSSO = hasPermission(`${SVC}/ListSSOProviders`)
  const canViewServiceAccounts = hasPermission(`${SVC}/ListServiceAccounts`)
  const canViewSettings = hasPermission(`${SVC}/GetSystemSettings`)

  const [stats, setStats] = useState({ users: 0, roles: 0, permissions: 0, sessions: 0 })
  const [recentLogs, setRecentLogs] = useState<AuditLogEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [updatedAt, setUpdatedAt] = useState<string>('')

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [u, r, p, s, logs] = await Promise.allSettled([
        canViewUsers ? usersApi.list({ page_size: 1 }) : Promise.resolve({ total: 0 }),
        canViewRoles ? rolesApi.list({ page_size: 1 }) : Promise.resolve({ total: 0 }),
        canViewPermissions ? permissionsApi.list({ page_size: 1 }) : Promise.resolve({ total: 0 }),
        canViewSessions ? sessionsApi.list({ page_size: 1, status: 'active' }) : Promise.resolve({ total: 0 }),
        canViewAuditLogs ? auditLogsApi.list({ page_size: 6, page_token: 0 }) : Promise.resolve({ logs: [] as AuditLogEntry[], total: 0 }),
      ])
      setStats({
        users: u.status === 'fulfilled' ? u.value.total : 0,
        roles: r.status === 'fulfilled' ? r.value.total : 0,
        permissions: p.status === 'fulfilled' ? p.value.total : 0,
        sessions: s.status === 'fulfilled' ? s.value.total : 0,
      })
      if (logs.status === 'fulfilled') {
        setRecentLogs(logs.value.logs ?? [])
      }
      setUpdatedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }))
    } finally {
      setLoading(false)
    }
  }, [canViewUsers, canViewRoles, canViewPermissions, canViewSessions, canViewAuditLogs])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const displayName = user?.display_name || user?.username || ''
  const visibleRoles = (user?.roles ?? []).filter((r) => r.name !== '_effective')

  const statCards = [
    canViewUsers && {
      key: 'users',
      title: t('dashboard.totalUsers'),
      value: stats.users,
      icon: <UserOutlined style={{ color: token.colorPrimary }} />,
      path: '/admin/users',
    },
    canViewRoles && {
      key: 'roles',
      title: t('dashboard.totalRoles'),
      value: stats.roles,
      icon: <TeamOutlined style={{ color: '#10b981' }} />,
      path: '/admin/roles',
    },
    canViewPermissions && {
      key: 'permissions',
      title: t('dashboard.totalPermissions'),
      value: stats.permissions,
      icon: <SafetyOutlined style={{ color: '#f59e0b' }} />,
      path: '/admin/permissions',
    },
    canViewSessions && {
      key: 'sessions',
      title: t('dashboard.activeSessions'),
      value: stats.sessions,
      icon: <MonitorOutlined style={{ color: '#06b6d4' }} />,
      path: '/admin/sessions',
    },
  ].filter(Boolean) as Array<{ key: string; title: string; value: number; icon: React.ReactNode; path: string }>

  const quickActions = [
    canViewUsers && { key: 'users', label: t('nav.users'), icon: <UserOutlined />, path: '/admin/users' },
    canViewRoles && { key: 'roles', label: t('nav.roles'), icon: <TeamOutlined />, path: '/admin/roles' },
    canViewPermissions && { key: 'permissions', label: t('nav.permissions'), icon: <SafetyOutlined />, path: '/admin/permissions' },
    canViewSessions && { key: 'sessions', label: t('nav.sessions'), icon: <MonitorOutlined />, path: '/admin/sessions' },
    canViewAuditLogs && { key: 'audit-logs', label: t('nav.auditLogs'), icon: <FileSearchOutlined />, path: '/admin/audit-logs' },
    canViewSSO && { key: 'sso', label: t('nav.sso'), icon: <ApartmentOutlined />, path: '/admin/sso' },
    canViewServiceAccounts && { key: 'service-accounts', label: t('nav.serviceAccounts'), icon: <RobotOutlined />, path: '/admin/service-accounts' },
    canViewSettings && { key: 'settings', label: t('nav.settings'), icon: <SettingOutlined />, path: '/admin/settings' },
  ].filter(Boolean) as Array<{ key: string; label: string; icon: React.ReactNode; path: string }>

  const actionLabel = (action: string) => {
    const key = `auditLogs.actions.${action}`
    const translated = t(key)
    return translated === key ? action : translated
  }

  const colSpan = statCards.length >= 4 ? 6 : statCards.length === 3 ? 8 : 12

  return (
    <div className="admin-page admin-dashboard">
      <div className="admin-page-header">
        <div className="admin-page-heading">
          <Typography.Title level={4} className="admin-page-title">
            {t('dashboard.title')}
          </Typography.Title>
          <Typography.Text type="secondary">
            {t('dashboard.welcome', { name: displayName })}
          </Typography.Text>
        </div>
        <Space wrap>
          {updatedAt && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {t('dashboard.lastUpdated', { time: updatedAt })}
            </Typography.Text>
          )}
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void loadData()}>
            {t('common.refresh')}
          </Button>
        </Space>
      </div>

      {statCards.length > 0 && (
        <Row gutter={[16, 16]}>
          {statCards.map((card) => (
            <Col key={card.key} xs={statCards.length === 1 ? 24 : 12} lg={colSpan}>
              <Card
                loading={loading}
                variant="borderless"
                className="admin-stat-card"
                role="link"
                tabIndex={0}
                aria-label={card.title}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') navigate(card.path)
                }}
                onClick={() => navigate(card.path)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <Statistic title={card.title} value={card.value} prefix={card.icon} />
                  <RightOutlined style={{ fontSize: 12, opacity: 0.4, marginTop: 4 }} />
                </div>
              </Card>
            </Col>
          ))}
        </Row>
      )}

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={15}>
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            {quickActions.length > 0 && (
              <Card variant="borderless" title={t('dashboard.quickActions')} style={{ borderRadius: 12 }}>
                <div className="admin-shortcuts">
                  {quickActions.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      className="admin-quick-action"
                      onClick={() => navigate(item.path)}
                    >
                      <span className="admin-quick-action-icon">{item.icon}</span>
                      <Typography.Text strong style={{ fontSize: 13 }}>
                        {item.label}
                      </Typography.Text>
                    </button>
                  ))}
                </div>
              </Card>
            )}

            {canViewAuditLogs && (
              <Card
                variant="borderless"
                title={t('dashboard.recentActivity')}
                extra={
                  <Button type="link" size="small" onClick={() => navigate('/admin/audit-logs')}>
                    {t('common.viewAll')} <RightOutlined />
                  </Button>
                }
                style={{ borderRadius: 12 }}
                loading={loading}
              >
                {recentLogs.length === 0 ? (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('dashboard.noRecentActivity')} />
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {recentLogs.map((entry) => (
                      <div
                        key={entry.id}
                        className="admin-activity"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 12,
                          paddingBottom: 10,
                          borderBottom: '1px solid var(--glass-border)',
                        }}
                      >
                        <Space size={8} style={{ minWidth: 0, flex: 1 }}>
                          <Tag color={ACTION_COLORS[entry.action] ?? 'default'} style={{ margin: 0 }}>
                            {actionLabel(entry.action)}
                          </Tag>
                          <Typography.Text strong ellipsis style={{ maxWidth: 130 }}>
                            {entry.username || entry.resource_name || '—'}
                          </Typography.Text>
                          {entry.resource_name && entry.username && (
                            <Typography.Text type="secondary" ellipsis>
                              {entry.resource_name}
                            </Typography.Text>
                          )}
                        </Space>
                        <Typography.Text type="secondary" style={{ fontSize: 12, flexShrink: 0 }}>
                          {entry.created_at ? new Date(entry.created_at).toLocaleString() : '—'}
                        </Typography.Text>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            )}
          </Space>
        </Col>

        <Col xs={24} lg={9}>
          <Card variant="borderless" title={t('dashboard.accountSecurity')} style={{ borderRadius: 12 }}>
            <Space align="center" size={14} style={{ marginBottom: 16 }}>
              <Avatar size={48} icon={<UserOutlined />} style={{ background: token.colorPrimary }} />
              <div style={{ minWidth: 0 }}>
                <Typography.Title level={5} style={{ margin: 0 }}>{displayName}</Typography.Title>
                <Typography.Text type="secondary">@{user?.username}</Typography.Text>
              </div>
            </Space>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <Typography.Text type="secondary">{t('profile.roles')}</Typography.Text>
                <Space wrap size={4} style={{ justifyContent: 'flex-end' }}>
                  {visibleRoles.length > 0 ? visibleRoles.map((r) => (
                    <Tag key={r.id} color={r.system ? 'blue' : 'default'} style={{ margin: 0 }}>{r.name}</Tag>
                  )) : <Typography.Text type="secondary">—</Typography.Text>}
                </Space>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <Typography.Text type="secondary">{t('dashboard.currentTheme')}</Typography.Text>
                <Tag color="blue" style={{ margin: 0 }}>{t(`theme.presets.${preset}`)}</Tag>
              </div>

              {totpSystemEnabled && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <Typography.Text type="secondary">{t('twoFactor.status')}</Typography.Text>
                  <Tag
                    icon={<SafetyCertificateOutlined />}
                    color={user?.totp_enabled ? 'success' : 'warning'}
                    style={{ margin: 0 }}
                  >
                    {user?.totp_enabled ? t('twoFactor.enabled') : t('twoFactor.disabled')}
                  </Tag>
                </div>
              )}

              <Space wrap style={{ marginTop: 8 }}>
                <Button type="primary" onClick={() => navigate('/admin/profile')}>
                  {t('nav.profile')}
                </Button>
                <Button icon={<FundProjectionScreenOutlined />} onClick={() => navigate('/')}>
                  {t('nav.cockpit')}
                </Button>
              </Space>
            </div>
          </Card>
        </Col>
      </Row>
    </div>
  )
}

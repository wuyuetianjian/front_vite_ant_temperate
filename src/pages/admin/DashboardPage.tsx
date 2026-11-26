import { useEffect, useState } from 'react'
import { Card, Col, Row, Statistic, Typography } from 'antd'
import { UserOutlined, TeamOutlined, SafetyOutlined } from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { useAuthStore } from '../../store/auth'
import { usersApi } from '../../api/users'
import { rolesApi } from '../../api/roles'
import { permissionsApi } from '../../api/permissions'

const SVC = '/temperate.v1.TemperateService'

export default function DashboardPage() {
  const { t } = useTranslation()
  const user = useAuthStore((s) => s.user)
  const hasPermission = useAuthStore((s) => s.hasPermission)
  const canViewUsers = hasPermission(`${SVC}/ListUsers`)
  const canViewRoles = hasPermission(`${SVC}/ListRoles`)
  const canViewPermissions = hasPermission(`${SVC}/ListPermissions`)
  const [stats, setStats] = useState({ users: 0, roles: 0, permissions: 0 })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    Promise.allSettled([
      canViewUsers ? usersApi.list({ page_size: 1 }) : Promise.resolve({ total: 0 }),
      canViewRoles ? rolesApi.list({ page_size: 1 }) : Promise.resolve({ total: 0 }),
      canViewPermissions ? permissionsApi.list({ page_size: 1 }) : Promise.resolve({ total: 0 }),
    ])
      .then(([u, r, p]) => {
        if (cancelled) return
        setStats({
          users: u.status === 'fulfilled' ? u.value.total : 0,
          roles: r.status === 'fulfilled' ? r.value.total : 0,
          permissions: p.status === 'fulfilled' ? p.value.total : 0,
        })
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [canViewUsers, canViewRoles, canViewPermissions])

  const displayName = user?.display_name || user?.username || ''
  const anyStats = canViewUsers || canViewRoles || canViewPermissions

  return (
    <div>
      <Typography.Title level={4} style={{ marginBottom: 4 }}>
        {t('dashboard.title')}
      </Typography.Title>
      <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 24 }}>
        {t('dashboard.welcome', { name: displayName })}
      </Typography.Text>

      {anyStats && (
        <>
          <Typography.Text strong style={{ display: 'block', marginBottom: 16, fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.55 }}>
            {t('dashboard.systemOverview')}
          </Typography.Text>

          <Row gutter={[16, 16]}>
            {canViewUsers && (
              <Col xs={24} sm={8}>
                <Card loading={loading} variant="borderless" style={{ borderRadius: 12 }}>
                  <Statistic
                    title={t('dashboard.totalUsers')}
                    value={stats.users}
                    prefix={<UserOutlined />}
                  />
                </Card>
              </Col>
            )}
            {canViewRoles && (
              <Col xs={24} sm={8}>
                <Card loading={loading} variant="borderless" style={{ borderRadius: 12 }}>
                  <Statistic
                    title={t('dashboard.totalRoles')}
                    value={stats.roles}
                    prefix={<TeamOutlined />}
                  />
                </Card>
              </Col>
            )}
            {canViewPermissions && (
              <Col xs={24} sm={8}>
                <Card loading={loading} variant="borderless" style={{ borderRadius: 12 }}>
                  <Statistic
                    title={t('dashboard.totalPermissions')}
                    value={stats.permissions}
                    prefix={<SafetyOutlined />}
                  />
                </Card>
              </Col>
            )}
          </Row>
        </>
      )}
    </div>
  )
}

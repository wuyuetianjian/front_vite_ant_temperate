import { useState } from 'react'
import { App as AntdApp, Avatar, Button, Card, Descriptions, Space, Tag, Typography, theme as antdTheme } from 'antd'
import { UserOutlined, KeyOutlined, SafetyCertificateOutlined } from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { useAuthStore } from '../../store/auth'
import { authApi } from '../../api/auth'
import { apiError } from '../../api/client'
import { useSystemSettingsStore } from '../../store/systemSettings'
import ChangePasswordModal from '../../components/ChangePasswordModal'
import Setup2FAModal from '../../components/Setup2FAModal'
import Disable2FAModal from '../../components/Disable2FAModal'
import ThemePresetPanel from '../../components/ThemePresetPanel'

export default function ProfilePage() {
  const { t } = useTranslation()
  const { message } = AntdApp.useApp()
  const { token } = antdTheme.useToken()
  const user = useAuthStore((s) => s.user)
  const updateUser = useAuthStore((s) => s.updateUser)
  const totpSystemEnabled = useSystemSettingsStore((s) => s.settings.totp_enabled)
  const [changePasswordOpen, setChangePasswordOpen] = useState(false)
  const [setup2FAOpen, setSetup2FAOpen] = useState(false)
  const [disable2FAOpen, setDisable2FAOpen] = useState(false)

  const visibleRoles = user?.roles?.filter((r) => r.name !== '_effective') ?? []
  const authSources = user?.auth_sources?.length ? user.auth_sources : (user?.source ? [user.source] : [])

  const handleSetupSuccess = async () => {
    setSetup2FAOpen(false)
    try {
      const updated = await authApi.me()
      updateUser(updated)
    } catch { /* ignore */ }
  }

  const handleDisableSuccess = async () => {
    setDisable2FAOpen(false)
    try {
      const updated = await authApi.me()
      updateUser(updated)
    } catch (err) {
      message.error(apiError(err))
    }
  }

  return (
    <div className="admin-page">
      <div className="admin-page-header">
        <Typography.Title level={4} className="admin-page-title">{t('profile.title')}</Typography.Title>
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 360px), 1fr))',
        gap: 16,
        alignItems: 'stretch',
      }}>
        <ThemePresetPanel />

        {/* 账户信息 — 始终撑满整行 */}
        <Card variant="borderless" style={{ borderRadius: 12, gridColumn: '1 / -1' }}>
          <Space align="start" size={20} style={{ marginBottom: 24 }}>
            <Avatar size={64} icon={<UserOutlined />} style={{ background: token.colorPrimary }} />
            <div>
              <Typography.Title level={4} style={{ margin: 0 }}>
                {user?.display_name || user?.username}
              </Typography.Title>
              <Typography.Text type="secondary">@{user?.username}</Typography.Text>
            </div>
          </Space>

          <Descriptions column={{ xs: 1, sm: 2 }} size="small" styles={{ label: { fontWeight: 600, width: 120 } }}>
            <Descriptions.Item label={t('profile.username')}>{user?.username}</Descriptions.Item>
            <Descriptions.Item label={t('profile.displayName')}>
              {user?.display_name || <Typography.Text type="secondary">—</Typography.Text>}
            </Descriptions.Item>
            <Descriptions.Item label={t('profile.email')}>
              {user?.email || <Typography.Text type="secondary">—</Typography.Text>}
            </Descriptions.Item>
            <Descriptions.Item label={t('profile.organization')}>
              {user?.organization_unit?.name || <Typography.Text type="secondary">—</Typography.Text>}
            </Descriptions.Item>
            <Descriptions.Item label={t('profile.source')}>
              <Space wrap size={4}>
                {authSources.length > 0 ? authSources.map((src) => (
                  <Tag key={src} color="cyan">{src.toUpperCase()}</Tag>
                )) : <Typography.Text type="secondary">—</Typography.Text>}
              </Space>
            </Descriptions.Item>
            <Descriptions.Item label={t('profile.roles')}>
              <Space wrap size={4}>
                {visibleRoles.map((r) => (
                  <Tag key={r.id} color={r.system ? 'blue' : 'default'}>{r.name}</Tag>
                ))}
                {visibleRoles.length === 0 && <Typography.Text type="secondary">—</Typography.Text>}
              </Space>
            </Descriptions.Item>
          </Descriptions>
        </Card>

        {/* 修改密码 */}
        <Card variant="borderless" style={{ borderRadius: 12, height: '100%' }}>
          <Space style={{ marginBottom: 12 }} align="center">
            <KeyOutlined style={{ fontSize: 18 }} />
            <Typography.Title level={5} style={{ margin: 0 }}>{t('profile.changePassword')}</Typography.Title>
          </Space>
          <Typography.Paragraph type="secondary" style={{ marginBottom: 16 }}>
            {t('profile.changePasswordDesc')}
          </Typography.Paragraph>
          <Button icon={<KeyOutlined />} onClick={() => setChangePasswordOpen(true)}>
            {t('profile.changePassword')}
          </Button>
        </Card>

        {/* 双因素认证 */}
        {totpSystemEnabled && (
          <Card variant="borderless" style={{ borderRadius: 12, height: '100%' }}>
            <Space style={{ marginBottom: 12 }} align="center">
              <SafetyCertificateOutlined style={{ fontSize: 18 }} />
              <Typography.Title level={5} style={{ margin: 0 }}>{t('twoFactor.title')}</Typography.Title>
            </Space>
            <Typography.Paragraph type="secondary" style={{ marginBottom: 16 }}>
              {t('twoFactor.description')}
            </Typography.Paragraph>
            <Space>
              <Tag color={user?.totp_enabled ? 'success' : 'default'}>
                {user?.totp_enabled ? t('twoFactor.enabled') : t('twoFactor.disabled')}
              </Tag>
              {user?.totp_enabled ? (
                <Button danger onClick={() => setDisable2FAOpen(true)}>
                  {t('twoFactor.disable')}
                </Button>
              ) : (
                <Button type="primary" onClick={() => setSetup2FAOpen(true)}>
                  {t('twoFactor.enable')}
                </Button>
              )}
            </Space>
          </Card>
        )}
      </div>

      {changePasswordOpen && (
        <ChangePasswordModal
          open={changePasswordOpen}
          onSuccess={() => setChangePasswordOpen(false)}
          onCancel={() => setChangePasswordOpen(false)}
        />
      )}

      {setup2FAOpen && (
        <Setup2FAModal
          open={setup2FAOpen}
          onSuccess={handleSetupSuccess}
          onCancel={() => setSetup2FAOpen(false)}
        />
      )}

      {disable2FAOpen && (
        <Disable2FAModal
          open={disable2FAOpen}
          onSuccess={handleDisableSuccess}
          onCancel={() => setDisable2FAOpen(false)}
        />
      )}
    </div>
  )
}

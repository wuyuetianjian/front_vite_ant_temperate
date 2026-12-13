import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { Outlet, useNavigate, useLocation, Link } from 'react-router-dom'
import {
  App as AntdApp, Avatar, Breadcrumb, Button, Drawer, Dropdown, Input, Layout, Menu, Modal, Space,
  Tooltip, Typography, theme as antdTheme, type MenuProps,
} from 'antd'
import {
  UserOutlined, TeamOutlined, SafetyOutlined, DashboardOutlined,
  LogoutOutlined, GlobalOutlined, MoonOutlined, SunOutlined, DesktopOutlined,
  MenuFoldOutlined, MenuUnfoldOutlined, KeyOutlined, AppstoreOutlined, ApartmentOutlined,
  MonitorOutlined, FileSearchOutlined, SettingOutlined, RobotOutlined, SearchOutlined,
  FundProjectionScreenOutlined, RightOutlined, CommentOutlined, DatabaseOutlined, BarChartOutlined,
} from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { useAuthStore } from '../../store/auth'
import { useThemeStore } from '../../store/theme'
import ChangePasswordModal from '../../components/ChangePasswordModal'
import { useSessionWS } from '../../hooks/useSessionWS'
import { authApi } from '../../api/auth'
import { apiError } from '../../api/client'
import { sessionsApi } from '../../api/sessions'
import { AI_SETTINGS_SERVICE } from '../../api/aiSettings'
import { MODEL_SERVICE } from '../../api/models'
import { businessPages } from '../../features/agent/pageContext'
import { canOpenWorkspace } from '../../features/agent/permissions'
import { consolePageKeys, consolePages, type ConsolePage } from './aiConsoleNavigation'
import { isCustomIcon, useSystemSettingsStore } from '../../store/systemSettings'
import { themePresets } from '../../theme/presets'
import '../../styles/admin-workspace.css'

const { Sider, Header, Content } = Layout

const SIDER_WIDTH = 220
const SIDER_COLLAPSED_WIDTH = 64
const USER_DOCK_HEIGHT = 64
const SIDER_STORAGE_KEY = 'admin_sider_collapsed'
const SVC = '/temperate.v1.TemperateService'
const consoleIcons: Record<ConsolePage, React.ReactNode> = {
  'ai-workspace': <CommentOutlined />,
  'ai-agents': <RobotOutlined />,
  'ai-knowledge': <DatabaseOutlined />,
  'ai-sources': <ApartmentOutlined />,
  'ai-usage': <BarChartOutlined />,
}

interface CommandTarget {
  key: string
  label: string
  path: string
  icon: React.ReactNode
  section: string
}

export default function AdminLayout() {
  const { t, i18n } = useTranslation()
  const { notification } = AntdApp.useApp()
  const navigate = useNavigate()
  const location = useLocation()
  const { user, token: authToken, clearAuth, hasPermission } = useAuthStore()
  const { preset, setPreset, resolved } = useThemeStore()
  const updateUser = useAuthStore((s) => s.updateUser)
  const systemSettings = useSystemSettingsStore((s) => s.settings)

  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 991px)').matches : false,
  )
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDER_STORAGE_KEY) === '1'
    } catch {
      return false
    }
  })
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [changePasswordOpen, setChangePasswordOpen] = useState(false)
  const [cmdOpen, setCmdOpen] = useState(false)
  const [cmdQuery, setCmdQuery] = useState('')
  const [cmdIndex, setCmdIndex] = useState(0)

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(max-width: 991px)')
    const onChange = (e: MediaQueryListEvent) => {
      setIsMobile(e.matches)
      if (!e.matches) setMobileMenuOpen(false)
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const toggleCollapsed = useCallback(() => {
    if (isMobile) {
      setMobileMenuOpen((v) => !v)
      return
    }
    setCollapsed((prev) => {
      const next = !prev
      try { localStorage.setItem(SIDER_STORAGE_KEY, next ? '1' : '0') } catch { /* ignore */ }
      return next
    })
  }, [isMobile])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdQuery('')
        setCmdIndex(0)
        setCmdOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const handleKicked = useCallback(() => {
    authApi.logout().catch(() => {})
    clearAuth()
    notification.warning({
      message: t('sessions.kickedTitle'),
      description: t('sessions.kickedMessage'),
      duration: 4,
    })
    navigate('/login', { replace: true })
  }, [clearAuth, navigate, notification, t])

  const handleExpired = useCallback(() => {
    clearAuth()
    notification.warning({
      message: t('sessions.expiredTitle'),
      description: t('sessions.expiredMessage'),
      duration: 0,
    })
    navigate('/login', { replace: true })
  }, [clearAuth, navigate, notification, t])

  useSessionWS({ token: authToken, onKicked: handleKicked, onExpired: handleExpired })

  const isDark = resolved() === 'dark'
  const { token } = antdTheme.useToken()

  const handleLogout = async () => {
    let ssoLogoutUrl = ''
    let detail = `logout for "${user?.username ?? ''}"`
    try {
      if (hasPermission(`${SVC}/ListSessions`)) {
        const res = await sessionsApi.list({ username: user?.username, status: 'active' })
        const session = res.sessions?.find((s) => s.status === 'active')
        if (session?.login_at) {
          const loginTime = new Date(session.login_at)
          const durationMs = Date.now() - loginTime.getTime()
          const h = Math.floor(durationMs / 3_600_000)
          const m = Math.floor((durationMs % 3_600_000) / 60_000)
          const duration = h > 0 ? `${h}h ${m}m` : `${m}m`
          detail += ` · ${t('sessions.logoutDetail', {
            loginAt: loginTime.toLocaleString(),
            duration,
            ip: session.ip || '—',
          })}`
        }
      }
    } catch {
      // Session metadata is optional. Continue with logout if it cannot be loaded.
    }
    try {
      const reply = await authApi.logout({ detail, redirect_uri: `${window.location.origin}/login` })
      ssoLogoutUrl = reply?.sso_logout_url ?? ''
    } catch (error) {
      notification.error({ message: t('nav.logout'), description: apiError(error) })
    }
    clearAuth()
    if (ssoLogoutUrl) {
      window.location.href = ssoLogoutUrl
      return
    }
    navigate('/login', { replace: true })
  }

  const selectedKey = (() => {
    const p = location.pathname
    const aiPage = consolePageKeys.find(key => p === `/admin/${key}`)
    if (aiPage) return aiPage
    if (p.startsWith('/admin/users')) return 'users'
    if (p.startsWith('/admin/ai-settings')) return 'ai-settings'
    if (p.startsWith('/admin/models')) return 'models'
    if (p.startsWith('/admin/roles')) return 'roles'
    if (p.startsWith('/admin/permissions')) return 'permissions'
    if (p.startsWith('/admin/sso')) return 'sso'
    if (p.startsWith('/admin/sessions')) return 'sessions'
    if (p.startsWith('/admin/audit-logs')) return 'audit-logs'
    if (p.startsWith('/admin/settings')) return 'settings'
    if (p.startsWith('/admin/service-accounts')) return 'service-accounts'
    if (p.startsWith('/admin/organizations')) return 'users'
    if (p.startsWith('/admin/profile')) return 'profile'
    return 'dashboard'
  })()

  const canUsers = [`${SVC}/ListUsers`, `${SVC}/ListOrganizationUnits`, `${SVC}/ListOrganizationTree`].some(hasPermission)
  const canServiceAccounts = hasPermission(`${SVC}/ListServiceAccounts`)
  const canAISettings = hasPermission(`${AI_SETTINGS_SERVICE}/GetAIRuntimeSettings`)
  const canModels = hasPermission(`${MODEL_SERVICE}/ListModels`)
  const canRoles = hasPermission(`${SVC}/ListRoles`)
  const canPermissions = hasPermission(`${SVC}/ListPermissions`)
  const canSSO = hasPermission(`${SVC}/ListSSOProviders`)
  const canSessions = hasPermission(`${SVC}/ListSessions`)
  const canAuditLogs = hasPermission(`${SVC}/ListAuditLogs`)
  const hasSettings = hasPermission(`${SVC}/GetSystemSettings`)

  const aiTargets = useMemo<CommandTarget[]>(() => consolePageKeys
    .filter(key => consolePages[key].allowed(hasPermission))
    .map(key => ({ key, label: t(consolePages[key].label), path: `/admin/${key}`, icon: consoleIcons[key], section: t('aiConsole.section') })),
  [hasPermission, t])

  const currentBusinessPage = businessPages.find(page => page.path === location.pathname)
  const aiContextLink = currentBusinessPage && canOpenWorkspace(hasPermission)
    ? `/admin/ai-workspace?context=${currentBusinessPage.id}`
    : undefined

  const adminChildren: MenuProps['items'] = [
    canUsers && {
      key: 'users',
      icon: <UserOutlined />,
      label: <Link to="/admin/users" onClick={() => setMobileMenuOpen(false)}>{t('nav.users')}</Link>,
    },
    canServiceAccounts && {
      key: 'service-accounts',
      icon: <RobotOutlined />,
      label: <Link to="/admin/service-accounts" onClick={() => setMobileMenuOpen(false)}>{t('nav.serviceAccounts')}</Link>,
    },
    canRoles && {
      key: 'roles',
      icon: <TeamOutlined />,
      label: <Link to="/admin/roles" onClick={() => setMobileMenuOpen(false)}>{t('nav.roles')}</Link>,
    },
    canPermissions && {
      key: 'permissions',
      icon: <SafetyOutlined />,
      label: <Link to="/admin/permissions" onClick={() => setMobileMenuOpen(false)}>{t('nav.permissions')}</Link>,
    },
    canSSO && {
      key: 'sso',
      icon: <ApartmentOutlined />,
      label: <Link to="/admin/sso" onClick={() => setMobileMenuOpen(false)}>{t('nav.sso')}</Link>,
    },
    canSessions && {
      key: 'sessions',
      icon: <MonitorOutlined />,
      label: <Link to="/admin/sessions" onClick={() => setMobileMenuOpen(false)}>{t('nav.sessions')}</Link>,
    },
    canAuditLogs && {
      key: 'audit-logs',
      icon: <FileSearchOutlined />,
      label: <Link to="/admin/audit-logs" onClick={() => setMobileMenuOpen(false)}>{t('nav.auditLogs')}</Link>,
    },
    hasSettings && { type: 'divider' as const },
    hasSettings && {
      key: 'settings',
      icon: <SettingOutlined />,
      label: <Link to="/admin/settings" onClick={() => setMobileMenuOpen(false)}>{t('nav.settings')}</Link>,
    },
  ].filter(Boolean) as MenuProps['items']

  const aiChildren = [
    ...aiTargets.map(item => ({
      key: item.key, icon: item.icon,
      label: <Link to={item.path} onClick={() => setMobileMenuOpen(false)}>{item.label}</Link>,
    })),
    canAISettings && {
      key: 'ai-settings',
      icon: <SettingOutlined />,
      label: <Link to="/admin/ai-settings" onClick={() => setMobileMenuOpen(false)}>{t('aiSettings.title')}</Link>,
    },
    canModels && {
      key: 'models',
      icon: <RobotOutlined />,
      label: <Link to="/admin/models" onClick={() => setMobileMenuOpen(false)}>{t('models.title')}</Link>,
    },
  ].filter(Boolean) as NonNullable<MenuProps['items']>

  const menuItems: MenuProps['items'] = [
    {
      key: 'dashboard',
      icon: <DashboardOutlined />,
      label: <Link to="/admin" onClick={() => setMobileMenuOpen(false)}>{t('nav.dashboard')}</Link>,
    },
    ...(aiChildren.length ? [{ key: 'ai-console', icon: <RobotOutlined />, label: t('aiConsole.section'), children: aiChildren }] : []),
    ...(adminChildren && adminChildren.length > 0
      ? [{
          key: 'admin',
          icon: <AppstoreOutlined />,
          label: t('nav.admin'),
          children: adminChildren,
        }]
      : []),
  ]

  const commandTargets = useMemo<CommandTarget[]>(() => {
    const items: CommandTarget[] = [
      { key: 'dashboard', label: t('nav.dashboard'), path: '/admin', icon: <DashboardOutlined />, section: t('nav.admin') },
      { key: 'cockpit', label: t('nav.cockpit'), path: '/', icon: <FundProjectionScreenOutlined />, section: t('nav.cockpit') },
      { key: 'profile', label: t('nav.profile'), path: '/admin/profile', icon: <UserOutlined />, section: t('nav.profile') },
    ]
    if (canUsers) items.push({ key: 'users', label: t('nav.users'), path: '/admin/users', icon: <UserOutlined />, section: t('nav.admin') })
    if (canServiceAccounts) items.push({ key: 'service-accounts', label: t('nav.serviceAccounts'), path: '/admin/service-accounts', icon: <RobotOutlined />, section: t('nav.admin') })
    if (canAISettings) items.push({ key: 'ai-settings', label: t('aiSettings.title'), path: '/admin/ai-settings', icon: <SettingOutlined />, section: t('nav.admin') })
    if (canModels) items.push({ key: 'models', label: t('models.title'), path: '/admin/models', icon: <RobotOutlined />, section: t('nav.admin') })
    if (canRoles) items.push({ key: 'roles', label: t('nav.roles'), path: '/admin/roles', icon: <TeamOutlined />, section: t('nav.admin') })
    if (canPermissions) items.push({ key: 'permissions', label: t('nav.permissions'), path: '/admin/permissions', icon: <SafetyOutlined />, section: t('nav.admin') })
    if (canSSO) items.push({ key: 'sso', label: t('nav.sso'), path: '/admin/sso', icon: <ApartmentOutlined />, section: t('nav.admin') })
    if (canSessions) items.push({ key: 'sessions', label: t('nav.sessions'), path: '/admin/sessions', icon: <MonitorOutlined />, section: t('nav.admin') })
    if (canAuditLogs) items.push({ key: 'audit-logs', label: t('nav.auditLogs'), path: '/admin/audit-logs', icon: <FileSearchOutlined />, section: t('nav.admin') })
    if (hasSettings) items.push({ key: 'settings', label: t('nav.settings'), path: '/admin/settings', icon: <SettingOutlined />, section: t('nav.admin') })
    return [...items, ...aiTargets]
  }, [aiTargets, t, canUsers, canServiceAccounts, canAISettings, canModels, canRoles, canPermissions, canSSO, canSessions, canAuditLogs, hasSettings])

  const filteredCommands = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase()
    if (!q) return commandTargets
    return commandTargets.filter(
      (item) => item.label.toLowerCase().includes(q) || item.path.toLowerCase().includes(q),
    )
  }, [cmdQuery, commandTargets])

  const commandList = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (cmdOpen) commandList.current?.children[cmdIndex]?.scrollIntoView({ block: 'nearest' })
  }, [cmdOpen, cmdIndex, cmdQuery])

  const breadcrumbItems = useMemo(() => {
    const map: Record<string, string> = {
      dashboard: t('nav.dashboard'),
      users: t('nav.users'),
      'service-accounts': t('nav.serviceAccounts'),
      models: t('models.title'),
      'ai-settings': t('aiSettings.title'),
      roles: t('nav.roles'),
      permissions: t('nav.permissions'),
      sso: t('nav.sso'),
      sessions: t('nav.sessions'),
      'audit-logs': t('nav.auditLogs'),
      settings: t('nav.settings'),
      profile: t('nav.profile'),
    }
    const aiKey = consolePageKeys.find(key => key === selectedKey)
    const current = aiKey ? t(consolePages[aiKey].label) : map[selectedKey] ?? t('nav.dashboard')
    if (selectedKey === 'dashboard') {
      return [{ title: current }]
    }
    return [
      { title: <Link to="/admin">{t('nav.dashboard')}</Link> },
      { title: current },
    ]
  }, [selectedKey, t])

  const themeItems: MenuProps['items'] = themePresets.map((item) => ({
    key: item.key,
    label: t(`theme.presets.${item.key}`),
    icon: item.mode === 'dark' ? <MoonOutlined /> : item.density === 'compact' ? <DesktopOutlined /> : <SunOutlined />,
  }))

  const handleThemePresetChange = async (key: string) => {
    const selected = themePresets.find((item) => item.key === key)
    if (!selected) return
    setPreset(selected.key, selected.mode, '{}')
    try {
      const updated = await authApi.updateTheme({
        theme_preset: selected.key,
        theme_mode: selected.mode,
        theme_config: '{}',
      })
      updateUser(updated)
    } catch {
      notification.error({ message: t('theme.saveFailed') })
    }
  }

  const userMenuItems: MenuProps['items'] = [
    {
      key: 'profile',
      icon: <UserOutlined />,
      label: t('nav.profile'),
      onClick: () => navigate('/admin/profile'),
    },
    {
      key: 'change-password',
      icon: <KeyOutlined />,
      label: t('changePassword.title'),
      onClick: () => setChangePasswordOpen(true),
    },
    { type: 'divider' },
    {
      key: 'logout',
      icon: <LogoutOutlined />,
      label: t('nav.logout'),
      danger: true,
      onClick: handleLogout,
    },
  ]

  const displayName = user?.display_name || user?.username || t('common.unknown')
  const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent)

  const renderBrandHeader = (isCompact: boolean) => (
    <Link
      to="/"
      aria-label={t('nav.cockpit')}
      onClick={() => setMobileMenuOpen(false)}
      style={{
        height: 56, display: 'flex', alignItems: 'center',
        justifyContent: isCompact ? 'center' : 'flex-start',
        padding: isCompact ? 0 : '0 16px', gap: 10,
        borderBottom: '1px solid var(--glass-border)',
        overflow: 'hidden',
        cursor: 'pointer',
      }}
    >
      <div style={{
        width: 30, height: 30, borderRadius: 10, flexShrink: 0,
        background: isCustomIcon(systemSettings.corner_icon) ? 'rgba(255,255,255,0.72)' : 'linear-gradient(135deg, #3b82f6, #60a5fa)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        boxShadow: '0 2px 8px var(--glass-accent-glow), inset 0 1px 0 rgba(255,255,255,0.25)',
        overflow: 'hidden',
      }}>
        {isCustomIcon(systemSettings.corner_icon) ? (
          <img src={systemSettings.corner_icon} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          <AppstoreOutlined style={{ color: '#fff', fontSize: 14 }} />
        )}
      </div>
      {!isCompact && (
        <Typography.Text strong ellipsis style={{ fontSize: 15, color: 'var(--glass-text-primary)' }}>
          {systemSettings.service_name}
        </Typography.Text>
      )}
    </Link>
  )

  return (
    <Layout style={{ minHeight: '100vh', background: 'transparent', position: 'relative', zIndex: 2 }}>
      {!isMobile ? (
        <>
          <Sider
            width={SIDER_WIDTH}
            collapsedWidth={SIDER_COLLAPSED_WIDTH}
            collapsed={collapsed}
            className="admin-sider"
            style={{
              position: 'fixed', left: 0, top: 0, bottom: USER_DOCK_HEIGHT, zIndex: 100,
              borderBottom: '1px solid var(--ant-color-border-secondary, var(--glass-border))',
              borderRadius: 0,
              overflow: 'hidden',
            }}
          >
            {renderBrandHeader(collapsed)}

            <Menu
              mode="inline"
              selectedKeys={[selectedKey]}
              defaultOpenKeys={['admin', 'ai-console']}
              items={menuItems}
              style={{
                border: 'none',
                marginTop: 8,
                background: 'transparent',
                height: `calc(100vh - ${USER_DOCK_HEIGHT + 64}px)`,
                overflowY: 'auto',
                paddingBottom: 12,
              }}
              theme={isDark ? 'dark' : 'light'}
            />
          </Sider>

          {/* Profile dock intentionally outside the navigation container */}
          <Tooltip title={collapsed ? `${displayName} · ${t('nav.profile')}` : undefined} placement="right">
            <Link
              to="/admin/profile"
              aria-label={t('nav.profile')}
              className="admin-user-dock"
              style={{
                position: 'fixed',
                left: 0,
                bottom: 0,
                zIndex: 101,
                width: collapsed ? SIDER_COLLAPSED_WIDTH : SIDER_WIDTH,
                height: USER_DOCK_HEIGHT,
                padding: collapsed ? 0 : '0 12px',
                borderRadius: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: collapsed ? 'center' : 'flex-start',
                gap: 10,
                overflow: 'hidden',
                cursor: 'pointer',
                transition: 'width 0.2s, padding 0.2s',
              }}
            >
              <Avatar size={32} icon={<UserOutlined />} style={{ flexShrink: 0, background: token.colorPrimary }} />
              {!collapsed && (
                <Typography.Text ellipsis style={{ flex: 1, fontSize: 13, color: 'var(--glass-text-primary)' }}>
                  {displayName}
                </Typography.Text>
              )}
            </Link>
          </Tooltip>
        </>
      ) : (
        <Drawer
          placement="left"
          open={mobileMenuOpen}
          onClose={() => setMobileMenuOpen(false)}
          size={SIDER_WIDTH}
          closable={false}
          styles={{ body: { padding: 0, display: 'flex', flexDirection: 'column', height: '100%' } }}
        >
          {renderBrandHeader(false)}
          <div style={{ flex: 1, overflowY: 'auto' }}>
            <Menu
              mode="inline"
              selectedKeys={[selectedKey]}
              defaultOpenKeys={['admin', 'ai-console']}
              items={menuItems}
              style={{ border: 'none', marginTop: 8, background: 'transparent' }}
              theme={isDark ? 'dark' : 'light'}
            />
          </div>
          <Link
            to="/admin/profile"
            style={{
              height: USER_DOCK_HEIGHT,
              padding: '0 14px',
              borderTop: '1px solid var(--glass-border)',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              cursor: 'pointer',
            }}
            onClick={() => setMobileMenuOpen(false)}
          >
            <Avatar size={32} icon={<UserOutlined />} style={{ flexShrink: 0, background: token.colorPrimary }} />
            <Typography.Text ellipsis style={{ flex: 1, fontSize: 13 }}>{displayName}</Typography.Text>
          </Link>
        </Drawer>
      )}

      <Layout className="admin-main" style={{
        marginLeft: isMobile ? 0 : (collapsed ? SIDER_COLLAPSED_WIDTH : SIDER_WIDTH),
        transition: 'margin-left 0.2s',
        background: 'transparent',
      }}>
        {/* Flush sticky header (zero top/side gaps, opaque or high-opacity frosted background) */}
        <Header className="admin-header">
          <Space size={10} style={{ minWidth: 0 }}>
            <Tooltip title={t('nav.toggleSidebar')}>
              <Button
                type="text"
                icon={(isMobile ? !mobileMenuOpen : collapsed) ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
                aria-label={t('nav.toggleSidebar')}
                aria-expanded={isMobile ? mobileMenuOpen : !collapsed}
                onClick={toggleCollapsed}
                style={{ color: 'var(--glass-text-primary)' }}
              />
            </Tooltip>
            <Breadcrumb items={breadcrumbItems} className="admin-hide-mobile" />
          </Space>

          <Space size={6}>
            {aiContextLink && <Tooltip title={t('aiConsole.askFromPage')}>
              <Button type="text" icon={<CommentOutlined />} aria-label={t('aiConsole.askFromPage')}
                onClick={() => navigate(aiContextLink)} />
            </Tooltip>}
            <Tooltip title={t('nav.quickJump')}>
              <button
                type="button"
                className="admin-cmd-trigger"
                aria-label={t('nav.quickJump')}
                aria-haspopup="dialog"
                aria-expanded={cmdOpen}
                onClick={() => {
                  setCmdQuery('')
                  setCmdIndex(0)
                  setCmdOpen(true)
                }}
              >
                <SearchOutlined />
                <span className="admin-hide-mobile">{t('nav.quickJump')}</span>
                <kbd className="admin-cmd-kbd admin-hide-mobile">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
              </button>
            </Tooltip>

            <Tooltip title={t('nav.cockpit')}>
              <Button
                type="text"
                aria-label={t('nav.cockpit')}
                icon={<FundProjectionScreenOutlined />}
                onClick={() => navigate('/')}
                style={{ color: 'var(--glass-text-primary)' }}
              />
            </Tooltip>

            {/* Language switch */}
            <Dropdown
              trigger={['hover', 'click']}
              menu={{
                items: [
                  { key: 'zh', label: '中文' },
                  { key: 'en', label: 'English' },
                ],
                selectedKeys: [i18n.language.startsWith('zh') ? 'zh' : 'en'],
                onClick: ({ key }) => i18n.changeLanguage(key),
              }}
              placement="bottomRight"
            >
              <Tooltip title={t('nav.switchLanguage')}>
                <Button type="text" aria-label={t('nav.switchLanguage')} icon={<GlobalOutlined />} style={{ color: 'var(--glass-text-primary)' }} />
              </Tooltip>
            </Dropdown>

            {/* Theme switch */}
            <Dropdown
              trigger={['hover', 'click']}
              menu={{
                items: themeItems,
                selectedKeys: [preset],
                onClick: ({ key }) => handleThemePresetChange(key),
              }}
              placement="bottomRight"
            >
              <Tooltip title={t('nav.switchTheme')}>
                <Button type="text" aria-label={t('nav.switchTheme')} icon={isDark ? <MoonOutlined /> : <SunOutlined />} style={{ color: 'var(--glass-text-primary)' }} />
              </Tooltip>
            </Dropdown>

            {/* User menu */}
            <Dropdown trigger={['hover', 'click']} menu={{ items: userMenuItems }} placement="bottomRight">
              <button type="button" className="admin-user-trigger" aria-label={displayName}>
                <Avatar size={28} icon={<UserOutlined />} style={{ background: token.colorPrimary }} />
                <Typography.Text className="admin-hide-mobile" style={{ fontSize: 13, color: 'var(--glass-text-primary)' }}>
                  {displayName}
                </Typography.Text>
              </button>
            </Dropdown>
          </Space>
        </Header>

        <Content className="admin-content-wrap" style={{ padding: 24, paddingTop: 20, minHeight: 'calc(100vh - 56px)' }}>
          <Outlet />
        </Content>
      </Layout>

      {/* Quick Jump Command Palette */}
      <Modal
        open={cmdOpen}
        onCancel={() => setCmdOpen(false)}
        footer={null}
        closable={false}
        width={480}
        destroyOnHidden
        styles={{ body: { padding: 14 } }}
      >
        <Input
          autoFocus
          prefix={<SearchOutlined style={{ color: 'var(--ant-color-text-quaternary)' }} />}
          aria-label={t('nav.quickJump')}
          role="combobox"
          aria-expanded={cmdOpen}
          aria-controls="admin-command-list"
          aria-activedescendant={filteredCommands[cmdIndex] ? `command-${filteredCommands[cmdIndex].key}` : undefined}
          placeholder={t('nav.quickJumpPlaceholder')}
          allowClear
          value={cmdQuery}
          onChange={(e) => {
            setCmdQuery(e.target.value)
            setCmdIndex(0)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setCmdIndex((i) => Math.min(Math.max(filteredCommands.length - 1, 0), i + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setCmdIndex((i) => Math.max(0, i - 1))
            } else if (e.key === 'Enter' && filteredCommands[cmdIndex]) {
              e.preventDefault()
              const target = filteredCommands[cmdIndex]
              setCmdOpen(false)
              navigate(target.path)
            }
          }}
          style={{ marginBottom: 10 }}
        />
        <div ref={commandList} id="admin-command-list" role="listbox" aria-label={t('nav.quickJump')} className="admin-cmd-list">
          {filteredCommands.length === 0 ? (
            <Typography.Text type="secondary" style={{ textAlign: 'center', padding: '20px 0' }}>
              {t('nav.quickJumpEmpty')}
            </Typography.Text>
          ) : (
            filteredCommands.map((item, idx) => (
              <button
                key={item.key}
                type="button"
                role="option"
                id={`command-${item.key}`}
                aria-selected={idx === cmdIndex}
                tabIndex={-1}
                className={`admin-cmd-item${idx === cmdIndex ? ' is-active' : ''}`}
                onMouseMove={() => setCmdIndex(idx)}
                onClick={() => {
                  setCmdOpen(false)
                  navigate(item.path)
                }}
              >
                <Space size={10}>
                  <span style={{ color: token.colorPrimary }}>{item.icon}</span>
                  <span>{item.label}</span>
                </Space>
                <RightOutlined style={{ fontSize: 11, opacity: 0.45 }} />
              </button>
            ))
          )}
        </div>
      </Modal>

      {changePasswordOpen && (
        <ChangePasswordModal
          open={changePasswordOpen}
          onSuccess={() => setChangePasswordOpen(false)}
          onCancel={() => setChangePasswordOpen(false)}
        />
      )}
    </Layout>
  )
}

import { useEffect, useState } from 'react'
import { RouterProvider } from 'react-router-dom'
import { App as AntdApp, ConfigProvider, Spin } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import enUS from 'antd/locale/en_US'
import { useTranslation } from 'react-i18next'
import { useThemeStore } from './store/theme'
import { useWallpaperStore } from './store/wallpaper'
import { isCustomIcon, useSystemSettingsStore } from './store/systemSettings'
import { useAuthStore, resetAuth } from './store/auth'
import { authApi } from './api/auth'
import { router } from './router'
import AgentLauncher from './features/agent/AgentLauncher'
import { parseThemeConfig, resolveSystemTheme } from './theme/presets'
import { useAntdThemeConfig } from './theme/antd'

function WallpaperBackground({ enabled }: { enabled: boolean }) {
  const url = useWallpaperStore((s) => s.url)
  const hasWallpaper = !!url

  if (!enabled) return null

  return (
    <>
      <div
        className={`wallpaper-bg${hasWallpaper ? '' : ' wallpaper-bg-default'}`}
        aria-hidden="true"
      />
      <div className="wallpaper-overlay" aria-hidden="true" />
    </>
  )
}

export default function App() {
  const { i18n } = useTranslation()
  const { mode, preset, customConfig } = useThemeStore()
  const settings = useSystemSettingsStore((s) => s.settings)
  const loadSystemSettings = useSystemSettingsStore((s) => s.load)
  const usesPersonalTheme = customConfig !== ''
  const effectivePreset = (usesPersonalTheme ? preset : settings.default_theme_preset || preset) as typeof preset
  const effectiveMode = usesPersonalTheme ? mode : (settings.default_theme_mode || mode) as typeof mode
  const effectiveConfig = usesPersonalTheme ? customConfig : settings.default_theme_config

  // Track OS color scheme changes so 'system' mode reacts live
  const [systemScheme, setSystemScheme] = useState<'light' | 'dark'>(() => resolveSystemTheme())
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (e: MediaQueryListEvent) => setSystemScheme(e.matches ? 'dark' : 'light')
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const resolvedMode: 'light' | 'dark' = effectiveMode === 'system' ? systemScheme : effectiveMode
  const isDark = resolvedMode === 'dark'
  const configProps = useAntdThemeConfig(effectivePreset, resolvedMode, effectiveConfig)
  const wallpaperUrl = useWallpaperStore((s) => s.url)
  const isZh = (i18n.resolvedLanguage ?? i18n.language ?? 'zh').startsWith('zh')
  const antdLocale = isZh ? zhCN : enUS

  const [ssoCompleting, setSSOCompleting] = useState(() => new URL(window.location.href).searchParams.has('sso_token'))
  const [authChecking, setAuthChecking] = useState(() => {
    const hasSSOToken = new URL(window.location.href).searchParams.has('sso_token')
    return !hasSSOToken && useAuthStore.getState().isAuthenticated()
  })

  useEffect(() => {
    document.documentElement.lang = isZh ? 'zh-CN' : 'en'
  }, [isZh])

  useEffect(() => {
    loadSystemSettings().catch(() => {})
  }, [loadSystemSettings])

  useEffect(() => {
    const url = new URL(window.location.href)
    const ssoToken = url.searchParams.get('sso_token')
    if (!ssoToken) {
      setSSOCompleting(false)
      return
    }
    url.searchParams.delete('sso_token')
    window.history.replaceState({}, '', url.pathname + url.search + url.hash)
    localStorage.setItem('auth_token', ssoToken)
    authApi.me()
      .then((user) => {
        useAuthStore.getState().setAuth(ssoToken, user)
      })
      .catch(() => {
        resetAuth()
      })
      .finally(() => setSSOCompleting(false))
  }, [])

  // Validate existing token on startup to avoid flashing an unauthorized shell
  useEffect(() => {
    if (ssoCompleting || !authChecking) return
    authApi.me()
      .then((user) => {
        useAuthStore.getState().updateUser(user)
      })
      .catch(() => {
        resetAuth()
      })
      .finally(() => setAuthChecking(false))
  }, [ssoCompleting, authChecking])

  useEffect(() => {
    if (ssoCompleting || authChecking) return
    let active = true
    const refreshPermissions = () => {
      const { token } = useAuthStore.getState()
      if (!token) return
      authApi.me().then((user) => {
        const state = useAuthStore.getState()
        if (active && state.token === token) state.updateUser(user)
      }).catch(() => {})
    }
    window.addEventListener('focus', refreshPermissions)
    return () => {
      active = false
      window.removeEventListener('focus', refreshPermissions)
    }
  }, [ssoCompleting, authChecking])

  useEffect(() => {
    if (ssoCompleting || authChecking) return
    if (window.location.pathname === '/setup') return
    authApi.getInitialPassword()
      .then((result) => {
        if (result.available) router.navigate('/setup', { replace: true })
      })
      .catch(() => {})
  }, [ssoCompleting, authChecking])

  useEffect(() => {
    document.title = settings.service_name || 'Temperate'
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (icon) icon.href = isCustomIcon(settings.site_icon) ? settings.site_icon : '/favicon.svg'
  }, [settings.service_name, settings.site_icon])

  // Sync data-theme attribute for CSS variable switching
  useEffect(() => {
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light'
    document.documentElement.dataset.themePreset = effectivePreset
    const config = parseThemeConfig(effectiveConfig, effectivePreset, resolvedMode)
    const variables: Record<string, string> = {
      '--theme-primary': config.primaryColor,
      '--theme-bg-layout': config.backgroundColor,
      '--theme-bg-surface': config.surfaceColor,
      '--theme-text-primary': config.textColor,
      '--theme-text-secondary': config.textSecondaryColor,
      '--theme-border': config.borderColor,
      '--theme-radius': `${config.borderRadius}px`,
    }
    for (const [name, value] of Object.entries(variables)) document.documentElement.style.setProperty(name, value)
  }, [effectiveConfig, resolvedMode, effectivePreset, isDark])

  // Sync wallpaper CSS variable
  useEffect(() => {
    const root = document.documentElement
    if (wallpaperUrl) {
      root.style.setProperty('--wallpaper-url', `url("${wallpaperUrl}")`)
    } else {
      root.style.removeProperty('--wallpaper-url')
    }
  }, [wallpaperUrl])

  const booting = ssoCompleting || authChecking

  return (
    <ConfigProvider {...configProps} locale={antdLocale}>
      <AntdApp className={configProps.app?.className}>
        <WallpaperBackground enabled={effectivePreset === 'glass'} />
        {booting ? (
          <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Spin size="large" />
          </div>
        ) : (
          <>
            <RouterProvider router={router} />
            <AgentLauncher />
          </>
        )}
      </AntdApp>
    </ConfigProvider>
  )
}

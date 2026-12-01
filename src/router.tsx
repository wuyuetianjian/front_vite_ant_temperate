import { Suspense, type ReactNode } from 'react'
import { createBrowserRouter, Navigate } from 'react-router-dom'
import { Spin } from 'antd'
import ProtectedRoute from './components/ProtectedRoute'
import PermissionRoute from './components/PermissionRoute'
import AIConsoleRoute from './components/AIConsoleRoute'
import { consolePageKeys, type ConsolePage } from './pages/admin/aiConsoleNavigation'
import ErrorBoundary from './components/ErrorBoundary'
import { AI_SETTINGS_SERVICE } from './api/aiSettings'
import { MODEL_SERVICE } from './api/models'
import {
  AdminLayout,
  AIAgentsPage,
  AIKnowledgePage,
  AISettingsPage,
  AISourcesPage,
  AIUsagePage,
  AIWorkspacePage,
  AuditLogsPage,
  BiDashboardPage,
  DashboardPage,
  ForbiddenPage,
  LoginPage,
  ModelsPage,
  PermissionsPage,
  ProfilePage,
  RolesPage,
  ServiceAccountsPage,
  SessionsPage,
  SettingsPage,
  SSOPage,
  SetupPage,
  UsersPage,
} from './lazyPages'

const aiPages: Record<ConsolePage, ReactNode> = {
  'ai-agents': <AIAgentsPage />,
  'ai-knowledge': <AIKnowledgePage />,
  'ai-sources': <AISourcesPage />,
  'ai-usage': <AIUsagePage />,
  'ai-workspace': <AIWorkspacePage />,
}

const SVC = '/temperate.v1.TemperateService'

function withSuspense(node: ReactNode) {
  return (
    <ErrorBoundary>
      <Suspense
        fallback={(
          <div style={{ minHeight: 240, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Spin />
          </div>
        )}
      >
        {node}
      </Suspense>
    </ErrorBoundary>
  )
}

export const router = createBrowserRouter([
  { path: '/login', element: withSuspense(<LoginPage />) },
  { path: '/403', element: withSuspense(<ForbiddenPage />) },
  { path: '/setup', element: withSuspense(<SetupPage />) },
  {
    path: '/admin',
    element: (
      <ProtectedRoute>
        {withSuspense(<AdminLayout />)}
      </ProtectedRoute>
    ),
    children: [
      { index: true, element: withSuspense(<DashboardPage />) },
      ...consolePageKeys.map(path => ({
        path,
        element: <AIConsoleRoute page={path}>{withSuspense(aiPages[path])}</AIConsoleRoute>,
      })),
      {
        path: 'users',
        element: (
          <PermissionRoute operation={[`${SVC}/ListUsers`, `${SVC}/ListOrganizationUnits`, `${SVC}/ListOrganizationTree`]}>
            {withSuspense(<UsersPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'ai-settings',
        element: (
          <PermissionRoute operation={`${AI_SETTINGS_SERVICE}/GetAIRuntimeSettings`}>
            {withSuspense(<AISettingsPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'models',
        element: (
          <PermissionRoute operation={`${MODEL_SERVICE}/ListModels`}>
            {withSuspense(<ModelsPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'roles',
        element: (
          <PermissionRoute operation={`${SVC}/ListRoles`}>
            {withSuspense(<RolesPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'permissions',
        element: (
          <PermissionRoute operation={`${SVC}/ListPermissions`}>
            {withSuspense(<PermissionsPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'sso',
        element: (
          <PermissionRoute operation={`${SVC}/ListSSOProviders`}>
            {withSuspense(<SSOPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'sessions',
        element: (
          <PermissionRoute operation={`${SVC}/ListSessions`}>
            {withSuspense(<SessionsPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'audit-logs',
        element: (
          <PermissionRoute operation={`${SVC}/ListAuditLogs`}>
            {withSuspense(<AuditLogsPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'settings',
        element: (
          <PermissionRoute operation={`${SVC}/GetSystemSettings`}>
            {withSuspense(<SettingsPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'service-accounts',
        element: (
          <PermissionRoute operation={`${SVC}/ListServiceAccounts`}>
            {withSuspense(<ServiceAccountsPage />)}
          </PermissionRoute>
        ),
      },
      {
        path: 'organizations',
        element: <Navigate to="/admin/users" replace />,
      },
      { path: 'profile', element: withSuspense(<ProfilePage />) },
    ],
  },
  { path: '/', element: withSuspense(<BiDashboardPage />) },
  { path: '*', element: <Navigate to="/" replace /> },
])

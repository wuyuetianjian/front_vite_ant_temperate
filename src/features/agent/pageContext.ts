export const businessPages = [
  { id: 'admin_dashboard', path: '/admin', label: 'nav.dashboard' },
  { id: 'admin_users', path: '/admin/users', label: 'nav.users' },
  { id: 'admin_roles', path: '/admin/roles', label: 'nav.roles' },
  { id: 'admin_permissions', path: '/admin/permissions', label: 'nav.permissions' },
  { id: 'admin_sessions', path: '/admin/sessions', label: 'nav.sessions' },
] as const

export type BusinessPage = (typeof businessPages)[number]

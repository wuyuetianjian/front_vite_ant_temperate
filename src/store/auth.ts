import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { User } from '../types'
import { useThemeStore } from './theme'

interface AuthState {
  token: string | null
  user: User | null
  setAuth: (token: string, user: User) => void
  updateUser: (user: User) => void
  clearAuth: () => void
  isAuthenticated: () => boolean
  hasPermission: (operation: string) => boolean
  isAdmin: () => boolean
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      token: null,
      user: null,

      setAuth: (token, user) => {
        useThemeStore.getState().hydrateTheme(user)
        set({ token, user })
      },

      updateUser: (user) => {
        useThemeStore.getState().hydrateTheme(user)
        set({ user })
      },

      clearAuth: () => set({ token: null, user: null }),

      isAuthenticated: () => Boolean(get().token || localStorage.getItem('auth_token')),

      isAdmin: () => {
        const user = get().user
        if (!user) return false
        const roles = user.roles ?? []
        if (roles.some((r) => r.system && r.name === 'Admin')) return true
        return roles.some((r) =>
          (r.permissions ?? []).some((p) => p.system && p.module === 'system' && p.action === '*'),
        )
      },

      hasPermission: (operation: string) => {
        const user = get().user
        if (!user) return false
        const roles = user.roles ?? []
        if (roles.some((r) => r.system && r.name === 'Admin')) return true
        if (user.department_operations?.includes(operation)) return true
        for (const role of roles) {
          for (const p of role.permissions ?? []) {
            if (permissionMatches(p, operation)) return true
          }
        }
        return false
      },
    }),
    {
      name: 'auth',
      partialize: (state) => ({ token: state.token, user: state.user }),
      onRehydrateStorage: () => (state) => {
        if (state?.token) {
          localStorage.setItem('auth_token', state.token)
        }
      },
    },
  ),
)

function permissionMatches(permission: User['roles'][number]['permissions'][number], operation: string): boolean {
  if (permission.system && permission.module === 'system' && permission.action === '*') return true

  if (permission.system && permission.module === 'organizations') {
    const readOperations = [
      '/temperate.v1.TemperateService/ListOrganizationUnits',
      '/temperate.v1.TemperateService/ListOrganizationTree',
      '/temperate.v1.TemperateService/GetOrganizationUnit',
    ]
    const writeOperations = [
      '/temperate.v1.TemperateService/CreateOrganizationUnit',
      '/temperate.v1.TemperateService/UpdateOrganizationUnit',
      '/temperate.v1.TemperateService/DeleteOrganizationUnit',
      '/temperate.v1.TemperateService/AssignUserOrganization',
    ]
    const roleScopeOperations = [
      '/temperate.v1.TemperateService/ListUserRoleScopes',
      '/temperate.v1.TemperateService/SetUserRoleScopes',
    ]
    if (permission.operation === '/temperate.v1.TemperateService/ListOrganization*') {
      return permission.action === 'read' && readOperations.slice(0, 2).includes(operation)
    }
    if (permission.operation === '/temperate.v1.TemperateService/*Organization*') {
      return (permission.action === 'read' && operation === readOperations[2])
        || (permission.action === 'write' && writeOperations.includes(operation))
    }
    if (permission.operation === '/temperate.v1.TemperateService/*RoleScope*') {
      return permission.action === 'grant' && roleScopeOperations.includes(operation)
    }
  }

  if (permission.operation === operation) return true
  return permission.operation?.endsWith('*') === true
    && !permission.operation.slice(0, -1).includes('*')
    && operation.startsWith(permission.operation.slice(0, -1))
}

export function resetAuth() {
  useAuthStore.getState().clearAuth()
  localStorage.removeItem('auth_token')
}

// keep localStorage in sync for the axios interceptor
useAuthStore.subscribe((state) => {
  if (state.token) {
    localStorage.setItem('auth_token', state.token)
  } else {
    localStorage.removeItem('auth_token')
  }
})

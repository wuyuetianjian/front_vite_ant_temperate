import config from '../config'
import type { Permission, Role } from '../types'
import { permissionsApi } from './permissions'
import { rolesApi } from './roles'
import { loadAllPages } from './pagination'

function uniqueOptions<T extends { id: number }>(options: T[]): T[] {
  if (new Set(options.map(({ id }) => String(id))).size !== options.length) {
    throw new Error('Duplicate option IDs. Refresh and try again.')
  }
  return options
}

export function listAllRoles(): Promise<Role[]> {
  return loadAllPages(async (params) => {
    const page = await rolesApi.list(params)
    return { items: page.roles, total: page.total }
  }, config.optionPageSize).then(uniqueOptions)
}

export function listAllPermissions(): Promise<Permission[]> {
  return loadAllPages(async (params) => {
    const page = await permissionsApi.list(params)
    return { items: page.permissions, total: page.total }
  }, config.optionPageSize).then(uniqueOptions)
}

export function canGrantRole(role: Role): boolean {
  return role.name !== 'Admin'
    && !(role.permissions ?? []).some((permission) => permission.module === 'system' && permission.action === '*')
    && (role.inherited_roles ?? []).every(canGrantRole)
}

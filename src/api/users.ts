import client from './client'
import type { User, ListUsersReply, ListUserRoleScopesReply, PageParams } from '../types'

export const usersApi = {
  list: (params?: PageParams & { search?: string; organization_unit_id?: number; include_descendants?: boolean }, signal?: AbortSignal) =>
    client.get<ListUsersReply>('/v1/users', { params, signal }).then((r) => r.data),

  get: (id: number) => client.get<User>(`/v1/users/${id}`).then((r) => r.data),

  create: (data: { username: string; password: string; display_name?: string; disabled?: boolean; role_ids?: number[]; organization_unit_id?: number; manager_user_id?: number }) =>
    client.post<User>('/v1/users', data).then((r) => r.data),

  update: (id: number, data: { display_name?: string; disabled?: boolean; role_ids?: number[]; organization_unit_id?: number; manager_user_id?: number; daily_ai_token_budget?: number }, detail?: string) =>
    client.patch<User>(`/v1/users/${id}`, detail ? { ...data, detail } : data).then((r) => r.data),

  resetPassword: (user_id: number) =>
    client.post<{ password: string }>(`/v1/users/${user_id}/reset-password`, {}).then((r) => r.data),

  deleteAuthSource: (user_id: number, source: string) =>
    client.delete<User>(`/v1/users/${user_id}/auth-sources/${encodeURIComponent(source)}`).then((r) => r.data),

  delete: (id: number) => client.delete(`/v1/users/${id}`),

  assignRoles: (user_id: number, role_ids: number[]) =>
    client.put<User>(`/v1/users/${user_id}/roles`, { role_ids }).then((r) => r.data),

  assignOrganization: (user_id: number, organization_unit_id: number) =>
    client.put<User>(`/v1/users/${user_id}/organization`, { organization_unit_id }).then((r) => r.data),

  listRoleScopes: (user_id: number) =>
    client.get<ListUserRoleScopesReply>(`/v1/users/${user_id}/role-scopes`).then((r) => r.data),

  setRoleScopes: (user_id: number, role_scopes: Array<{ role_id: number; organization_unit_id: number; include_descendants: boolean }>) =>
    client.put<ListUserRoleScopesReply>(`/v1/users/${user_id}/role-scopes`, { role_scopes }).then((r) => r.data),
}

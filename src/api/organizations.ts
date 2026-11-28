import client from './client'
import type {
  ListOrganizationsReply,
  ListOrganizationTreeReply,
  OrganizationUnit,
  PageParams,
} from '../types'

export interface DepartmentGrant {
  role_id: number
  role_name: string
  include_descendants: boolean
}

export const organizationsApi = {
  listGrants: (id: number) =>
    client.get<{ grants?: Array<Omit<DepartmentGrant, 'role_id'> & { role_id: number | string }> }>(
      `/v1/organizations/${id}/role-grants`,
    ).then(({ data }) => (data.grants ?? []).map((grant): DepartmentGrant => ({
      ...grant,
      role_id: Number(grant.role_id),
      include_descendants: Boolean(grant.include_descendants),
    }))),

  setGrant: (id: number, roleId: number, include_descendants: boolean) =>
    client.put(`/v1/organizations/${id}/role-grants/${roleId}`, { include_descendants }, { skipForbiddenRedirect: true }),

  revokeGrant: (id: number, roleId: number) =>
    client.delete(`/v1/organizations/${id}/role-grants/${roleId}`, { skipForbiddenRedirect: true }),

  list: (params?: PageParams & { search?: string; parent_id?: number; include_disabled?: boolean }) =>
    client.get<ListOrganizationsReply>('/v1/organizations', { params }).then((r) => r.data),

  tree: (params?: { search?: string; include_disabled?: boolean }) =>
    client.get<ListOrganizationTreeReply>('/v1/organizations/tree', { params }).then((r) => r.data),

  get: (id: number) => client.get<OrganizationUnit>(`/v1/organizations/${id}`).then((r) => r.data),

  create: (data: {
    parent_id?: number
    name: string
    code?: string
    description?: string
    sort_order?: number
    disabled?: boolean
    leader_user_id?: number
  }) => client.post<OrganizationUnit>('/v1/organizations', data).then((r) => r.data),

  update: (id: number, data: {
    parent_id?: number
    name?: string
    code?: string
    description?: string
    sort_order?: number
    disabled?: boolean
    leader_user_id?: number
  }) => client.patch<OrganizationUnit>(`/v1/organizations/${id}`, data).then((r) => r.data),

  delete: (id: number) => client.delete(`/v1/organizations/${id}`),
}

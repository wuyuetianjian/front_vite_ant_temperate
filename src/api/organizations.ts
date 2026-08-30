import client from './client'
import type {
  ListOrganizationsReply,
  ListOrganizationTreeReply,
  OrganizationUnit,
  PageParams,
} from '../types'

export const organizationsApi = {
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

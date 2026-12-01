import client from './client'

export const CONNECTOR_SERVICE = '/agent.v1.ConnectorService'
const endpoint = '/v1/ai/connectors'
const options = { skipForbiddenRedirect: true }

export type ConnectorKind = 'generic_rest' | 'confluence_cloud'

export interface ConnectorStatus {
  id: string
  kind: ConnectorKind
  source_id: string
  dataset_id: string
  sequence?: string
  error_code?: string
  last_success_at?: string
  next_poll_at?: string
  syncing?: boolean
}

export const connectorApi = {
  list: () => client.get<{ connectors?: ConnectorStatus[] }>(endpoint, options)
    .then(({ data }) => data.connectors ?? []),

  sync: (id: string) => client.post(`${endpoint}/${encodeURIComponent(id)}/sync`, {}, options),
}

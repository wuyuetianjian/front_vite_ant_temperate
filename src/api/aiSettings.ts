import client from './client'
import type { PolicyRule } from './knowledgeConsole'

export const AI_SETTINGS_SERVICE = '/agent.v1.AIRuntimeSettingsService'
export const KNOWLEDGE_INDEX_SERVICE = '/knowledge.v1.KnowledgeIndexService'
export const AUTHORIZATION_SERVICE = '/agent.v1.AuthorizationService'
const path = '/v1/ai/settings'
const request = { skipForbiddenRedirect: true }

type Scalar = string | boolean | number
export type SettingsSection = Record<string, Scalar | string[] | Record<string, Scalar | string[]>[]>
export type Settings = {
  enabled?: boolean
  model_center?: SettingsSection
  chat?: SettingsSection
  authorization?: SettingsSection
  knowledge?: SettingsSection
  retrieval?: SettingsSection
  runtime?: SettingsSection
  connectors?: SettingsSection
  web_search?: SettingsSection
}

export interface SavedAISettings {
  restart_required?: boolean
  settings: Settings
  configured_credentials?: string[]
}

export type SourcePolicy = {
  id?: string
  epoch?: number
  mode?: string
  enabled?: boolean
  datasets?: { id: string; enabled?: boolean; rules?: PolicyRule[] }[]
} & Record<string, unknown>
function sourcePath(id: string) {
  return `/v1/ai/authorization/sources/${encodeURIComponent(id)}`
}

interface IndexGeneration {
  generation: number
  model_id: string
  model_version: number
}

export interface KnowledgeIndex {
  source_id: string
  dataset_id: string
  active?: IndexGeneration
  building?: IndexGeneration
  previous?: IndexGeneration
}

export const aiSettingsApi = {
  get: (signal: AbortSignal) =>
    client.get<SavedAISettings>(path, { ...request, signal }).then(({ data }) => data),

  verify: (settings: Settings, credentials: Record<string, string>) =>
    client.put(path, { settings, credentials, validate_only: true }, request),

  save: (settings: Settings, credentials: Record<string, string>) =>
    client.put<SavedAISettings>(path, { settings, credentials }, request).then(({ data }) => data),

  listSources: (after?: string, signal?: AbortSignal) =>
    client.get<{ source_ids?: string[]; next_after_id?: string }>('/v1/ai/authorization/sources', {
      ...request, signal, params: { after_id: after },
    }).then(({ data }) => data),

  getSource: (id: string, signal?: AbortSignal) =>
    client.get<SourcePolicy>(sourcePath(id), { ...request, signal }).then(({ data }) => data),

  saveSource: (id: string, epoch: number, policy: SourcePolicy) =>
    client.put<SourcePolicy>(sourcePath(id), { epoch, policy }, request).then(({ data }) => data),
  indexes: () =>
    client.get<{ indexes?: KnowledgeIndex[] }>('/v1/knowledge/indexes', request).then(({ data }) => data.indexes ?? []),

  rebuildIndex: (index: KnowledgeIndex, action: 'rebuild' | 'rollback' | 'cancel') =>
    client.post<KnowledgeIndex>(`/v1/knowledge/datasets/${encodeURIComponent(index.dataset_id)}/reindex`, {
      source_id: index.source_id,
      rollback: action === 'rollback',
      cancel: action === 'cancel',
    }, request).then(({ data }) => data),

}

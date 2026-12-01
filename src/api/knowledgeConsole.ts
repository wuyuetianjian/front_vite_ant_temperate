import client from './client'

const root = '/v1/knowledge/console'
const request = { skipForbiddenRedirect: true }
const service = '/knowledge.v1.KnowledgeGatewayService'

export const KNOWLEDGE_INVENTORY_OPERATION = `${service}/ListInventory`
export const KNOWLEDGE_SCOPE_OPERATION = 'ai.knowledge.console.read'

export type KnowledgeSection = 'files' | 'tasks' | 'sync'
export type KnowledgeScope = { system_id: string; dataset_id: string }

export interface ACLRule {
  subject_type: string
  subject_id?: string
  effect: string
  inherit?: boolean
}
export interface PolicyRule extends ACLRule { action: string }
export interface FileRule extends ACLRule { actions: string[] }

export interface FileSummary {
  resource_id: string
  resource_type: string
  parent_id?: string
  status: string
  generation: number
  content_version?: number
  acl_version?: number
  resource_epoch: number
  source_epoch: number
  editable?: boolean
  inherit_parent?: boolean
  rules?: FileRule[]
}
interface TaskSummary {
  task_id: string
  resource_id: string
  status: string
  acl_version?: number
  index_version?: number
  attempts?: number
  error_code?: string
}
interface SyncSummary {
  id: string
  status: string
  watermark?: string
  page?: number
  seen_count?: number
  removed_count?: number
}
interface Inventory {
  files?: FileSummary[]
  tasks?: TaskSummary[]
  sync_runs?: SyncSummary[]
  next_cursor?: string
  sync_details_hidden?: boolean
}

export const knowledgeConsoleApi = {
  list: (scope: KnowledgeScope, section: KnowledgeSection, signal: AbortSignal, cursor?: string) =>
    client.get<Inventory>(`${root}/inventory`, { ...request, signal, params: { ...scope, section, cursor } }).then(({ data }) => data),
  updateACL: (scope: KnowledgeScope, file: FileSummary, inheritParent: boolean, rules: FileRule[]) =>
    client.put<FileSummary>(`${root}/acl`, {
      ...scope, resource_id: file.resource_id, generation: file.generation, resource_epoch: file.resource_epoch,
      source_epoch: file.source_epoch, inherit_parent: inheritParent, rules,
    }, request).then(({ data }) => data),
}

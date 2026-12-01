import client from './client'

export const MODEL_SERVICE = '/agent.v1.ModelCenterService'
const modelsPath = '/v1/ai/models'
const modelRequest = { skipForbiddenRedirect: true }
const modelDefinitionMask = 'name,kind,provider,baseUrl,modelId,enabled,timeoutSeconds,temperature,maxTokens,dimensions,reportStreamUsage'

export const modelKinds = ['llm', 'embedding', 'rerank'] as const
export const modelProviders = ['openai_compatible'] as const
export const dataClasses = ['public', 'internal', 'confidential', 'restricted'] as const
export type ModelKind = typeof modelKinds[number]
export type DataClass = typeof dataClasses[number]

export interface ModelDefinition {
  name: string
  kind: ModelKind
  provider: string
  base_url: string
  model_id: string
  enabled?: boolean
  timeout_seconds: number
  temperature?: number
  max_tokens?: number
  dimensions?: number
  report_stream_usage?: boolean
}

export interface Model {
  id: string
  version: number
  definition: ModelDefinition
  has_api_key?: boolean
  approved_classes?: DataClass[]
  is_default?: boolean
  endpoint_zone?: string
  deployment_region?: string
  retention_policy?: string
}

interface ModelList {
  models?: Model[]
  next_after_id?: string
}

interface ModelCheck {
  supported?: boolean
  dimensions?: number
  report_stream_usage?: boolean
}

export const modelApi = {
  list: (params: { kind?: ModelKind; after_id?: string; page_size: number }, signal: AbortSignal) =>
    client.get<ModelList>(modelsPath, { params, signal, ...modelRequest }).then((res) => res.data),

  create: (definition: ModelDefinition, api_key?: string, validate_only = false) =>
    client.post<Model>(modelsPath, { definition, api_key, validate_only }, modelRequest),

  update: (m: Model, definition: ModelDefinition, api_key?: string, validate_only = false) =>
    client.patch<Model>(`${modelsPath}/${m.id}`, { version: m.version, definition, update_mask: modelDefinitionMask, api_key, validate_only }, modelRequest),

  delete: (m: Model) =>
    client.delete(`${modelsPath}/${m.id}`, { params: { version: m.version }, ...modelRequest }),

  rotate: (m: Model, api_key?: string, validate_only = false) =>
    client.post<Model>(`${modelsPath}/${m.id}/rotate-key`, { version: m.version, api_key, validate_only }, modelRequest),

  approve: (m: Model, data_classes: DataClass[]) =>
    client.post<Model>(`${modelsPath}/${m.id}/approval`, { version: m.version, data_classes }, modelRequest),

  setDefault: (m: Model, enabled: boolean) =>
    client.post<Model>(`${modelsPath}/${m.id}/default`, { version: m.version, enabled }, modelRequest),

  check: (m: Model, capability: string) =>
    client.post<ModelCheck>(`${modelsPath}/${m.id}/check`, { version: m.version, capability }, {
      ...modelRequest,
      timeout: m.definition.timeout_seconds * 1000,
    }).then((res) => res.data),
}

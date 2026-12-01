import { XStream } from '@ant-design/x-sdk'
import client from '../../api/client'
import config, { apiUrl } from '../../config'
import { resetAuth } from '../../store/auth'

const prefix = '/v1/ai'

export interface Availability {
  enabled?: boolean
  message_max_bytes?: number
}

export interface Conversation {
  id: string
  title?: string
  model_id?: string
  active_run_id?: string
  agent_id?: string
}

export interface Message {
  id: string
  run_id: string
  role: 'user' | 'assistant'
  content: string
  citations?: Citation[]
}

export interface Citation {
  source_id: string
  dataset_id: string
  resource_id: string
  chunk_id: string
  title?: string
  source_url?: string
}

export interface Approval {
  id: string
  run_id: string
  tool: string
  digest: string
  intent?: string
  status: 'pending' | 'approved' | 'expired' | 'rejected'
  expires_at?: string
}

export interface ToolStatus {
  id: string
  tool: string
  status: string
}

export interface Usage {
  input_tokens?: number | string
  output_tokens?: number | string
  total_tokens?: number | string
}

export type RunStatus = 'running' | 'waiting_approval' | 'completed' | 'failed' | 'timed_out' | 'cancelled'

export interface Run {
  id: string
  status: RunStatus
  usage?: Usage
  error_code?: string
}

export interface ChatModel {
  id: string
  name: string
  is_default?: boolean
}

interface ConversationPage {
  conversations?: Conversation[]
  next_after_id?: string
}

interface MessagePage {
  messages?: Message[]
  next_before_sequence?: number
}

interface ChatRequest {
  conversation_id: string
  model_id?: string
  message: string
  client_request_id: string
  page_context?: string
}

export interface StreamEvent {
  type: string
  run_id: string
  message_id?: string
  delta?: string
  status?: RunStatus
  usage?: Usage
  code?: string
  approval?: Approval
  tool?: ToolStatus
  citations?: Citation[]
}

function options(signal?: AbortSignal) {
  return { signal, skipForbiddenRedirect: true }
}

export const assistantApi = {
  models: (signal: AbortSignal) =>
    client.get<{ models?: ChatModel[] }>(`${prefix}/chat/models`, options(signal)).then((res) => res.data.models ?? []),

  list: (signal: AbortSignal, after?: string) =>
    client.get<ConversationPage>(`${prefix}/conversations`, {
      ...options(signal),
      params: { page_size: config.defaultPageSize, after_id: after },
    }).then((res) => res.data),

  create: (title: string, signal: AbortSignal, agentID?: string) =>
    client.post<Conversation>(`${prefix}/conversations`, { title, agent_id: agentID || undefined }, options(signal)).then((res) => res.data),

  get: (id: string, signal: AbortSignal) =>
    client.get<Conversation>(`${prefix}/conversations/${id}`, options(signal)).then((res) => res.data),

  archive: (id: string, signal: AbortSignal) =>
    client.delete(`${prefix}/conversations/${id}`, options(signal)),

  messages: (id: string, signal: AbortSignal, before?: number) =>
    client.get<MessagePage>(`${prefix}/conversations/${id}/messages`, {
      ...options(signal),
      params: { page_size: config.defaultPageSize, before_sequence: before },
    }).then((res) => res.data),

  run: (id: string, signal: AbortSignal) =>
    client.get<Run>(`${prefix}/runs/${id}`, options(signal)).then((res) => res.data),

  approval: (id: string, signal: AbortSignal) =>
    client.get<Approval>(`${prefix}/runs/${id}/approval`, options(signal)).then(({ data }) => data),

  review: (approval: Approval, approve: boolean, signal: AbortSignal) =>
    client.post<Approval>(`${prefix}/runs/${approval.run_id}/approve`, {
      approval_id: approval.id, digest: approval.digest, approve,
    }, options(signal)).then(({ data }) => data),

  tools: (id: string, signal: AbortSignal) =>
    client.get<{ executions?: ToolStatus[] }>(`${prefix}/runs/${id}/tools`, options(signal)).then(({ data }) => data.executions ?? []),

  cancel: (id: string, signal: AbortSignal) =>
    client.post<Run>(`${prefix}/runs/${id}/cancel`, {}, options(signal)).then((res) => res.data),
}

type Receive = (event: StreamEvent) => void

export function streamChat(input: ChatRequest, token: string, signal: AbortSignal, receive: Receive) {
  return stream(`${prefix}/chat`, input, token, signal, receive)
}

export function resumeChat(approval: Approval, token: string, signal: AbortSignal, receive: Receive) {
  return stream(`${prefix}/runs/${approval.run_id}/resume`, { approval_id: approval.id }, token, signal, receive)
}

async function stream(path: string, input: object, token: string, signal: AbortSignal, receive: Receive) {
  const response = await fetch(apiUrl(path), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'text/event-stream, application/json',
    },
    body: JSON.stringify(input),
    signal,
    redirect: 'error',
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({})) as { reason?: string; message?: string }
    if (response.status === 401 || (response.status === 403 && error.reason === 'USER_DISABLED')) {
      resetAuth()
      window.location.replace(error.reason === 'USER_DISABLED' ? '/403?reason=disabled' : '/login')
    }
    throw new Error(error.message ?? error.reason ?? String(response.status), { cause: error.reason })
  }
  if (!response.body || !response.headers.get('content-type')?.startsWith('text/event-stream')) {
    throw new Error('Unexpected chat response')
  }
  const reader = XStream({ readableStream: response.body }).getReader()
  let terminal = false
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      if (typeof value?.event !== 'string' || typeof value.data !== 'string') continue
      const data = JSON.parse(value.data) as Omit<StreamEvent, 'type'>
      const type = value.event.trim()
      receive({ ...data, type })
      if (type === 'run_finished' || type === 'run_snapshot' || type === 'approval_required') terminal = true
    }
    return terminal
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

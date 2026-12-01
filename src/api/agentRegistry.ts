import client from './client'

export const AGENT_REGISTRY_SERVICE = '/agent.v1.AgentRegistryService'
const root = '/v1/ai'
const request = { skipForbiddenRedirect: true }

type DatasetBinding = { source_id: string; dataset_id: string }

export interface AgentProfile {
  id: string
  revision: number
  name: string
  system_prompt?: string
  model_id: string
  enabled?: boolean
  datasets?: DatasetBinding[]
  tools?: string[]
}

export interface RegisteredTool {
  name: string
  approval_required?: boolean
  required_dataset?: DatasetBinding
}

export interface AgentUsage {
  day: string
  reported_input_tokens?: string
  reported_output_tokens?: string
  reported_total_tokens?: string
  runs_reporting_usage?: string
  finished_runs?: string
  reserved_tokens?: string
  daily_limit?: string
  active_runs?: number
  concurrency_limit?: number
}

export const agentRegistryApi = {
  usage: (signal: AbortSignal) =>
    client.get<AgentUsage>(`${root}/usage`, { ...request, signal }).then(({ data }) => data),

  list: (after?: string) =>
    client.get<{ agents?: AgentProfile[]; next_after_id?: string }>(`${root}/agents`, {
      ...request, params: { after_id: after },
    }).then(({ data }) => data),

  available: async (signal: AbortSignal) => {
    const entries: AgentProfile[] = []
    let after: string | undefined
    do {
      const { data } = await client.get<{ agents?: AgentProfile[]; next_after_id?: string }>(`${root}/chat/agents`, {
        ...request, signal, params: { after_id: after, page_size: 100 },
      })
      entries.push(...(data.agents ?? []))
      after = data.next_after_id
    } while (after)
    return entries
  },

  tools: (signal: AbortSignal) =>
    client.get<{ tools?: RegisteredTool[] }>(`${root}/agents/tools/registered`, { ...request, signal })
      .then(({ data }) => data.tools ?? []),

  save: (profile: Omit<AgentProfile, 'id' | 'revision'>, current?: AgentProfile) =>
    (current
      ? client.patch<AgentProfile>(`${root}/agents/${current.id}`, { profile, revision: current.revision }, request)
      : client.post<AgentProfile>(`${root}/agents`, { profile }, request)).then(({ data }) => data),

  disable: (profile: AgentProfile) =>
    client.delete(`${root}/agents/${profile.id}`, { ...request, params: { revision: profile.revision } }),
}

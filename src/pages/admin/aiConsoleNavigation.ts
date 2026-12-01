import { AGENT_REGISTRY_SERVICE } from '../../api/agentRegistry'
import { AI_SETTINGS_SERVICE, AUTHORIZATION_SERVICE, KNOWLEDGE_INDEX_SERVICE } from '../../api/aiSettings'
import { CONNECTOR_SERVICE } from '../../api/connectors'
import { KNOWLEDGE_INVENTORY_OPERATION, KNOWLEDGE_SCOPE_OPERATION } from '../../api/knowledgeConsole'
import { canOpenWorkspace } from '../../features/agent/permissions'

export const AI_USAGE_OPERATION = `${AGENT_REGISTRY_SERVICE}/GetAgentUsage`
export const AUDIT_OPERATION = '/temperate.v1.TemperateService/ListAuditLogs'
const sourcePolicyRead = `${AUTHORIZATION_SERVICE}/GetSourcePolicy`

export const consolePages = {
  'ai-workspace': { label: 'aiConsole.workspace', allowed: canOpenWorkspace },
  'ai-agents': { label: 'aiConsole.agents', allowed: (has: HasPermission) => has(`${AGENT_REGISTRY_SERVICE}/ListAgents`) },
  'ai-knowledge': { label: 'aiConsole.knowledge', allowed: (has: HasPermission) =>
    (has(KNOWLEDGE_INVENTORY_OPERATION) && has(KNOWLEDGE_SCOPE_OPERATION)) || has(sourcePolicyRead) ||
    has(`${KNOWLEDGE_INDEX_SERVICE}/ListIndexes`) },
  'ai-sources': { label: 'aiConsole.sources', allowed: (has: HasPermission) =>
    has(sourcePolicyRead) || has(`${AUTHORIZATION_SERVICE}/GetIdentity`) || has(`${CONNECTOR_SERVICE}/ListConnectors`) ||
    has(`${AI_SETTINGS_SERVICE}/GetAIRuntimeSettings`) },
  'ai-usage': { label: 'aiConsole.usageAudit', allowed: (has: HasPermission) => has(AI_USAGE_OPERATION) || has(AUDIT_OPERATION) },
} as const

type HasPermission = (operation: string) => boolean
export type ConsolePage = keyof typeof consolePages
export const consolePageKeys = Object.keys(consolePages) as ConsolePage[]

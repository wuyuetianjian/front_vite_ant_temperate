export const CONVERSATION_SERVICE = '/agent.v1.AgentConversationService'
export const MODEL_USE_PERMISSION = 'ai.model.use'

export const workspaceOperations = [
  'GetChatStatus', 'ListConversations', 'ListMessages', 'GetConversation', 'GetRun',
].map(operation => `${CONVERSATION_SERVICE}/${operation}`)

export function canOpenWorkspace(hasPermission: (operation: string) => boolean) {
  return workspaceOperations.every(hasPermission)
}

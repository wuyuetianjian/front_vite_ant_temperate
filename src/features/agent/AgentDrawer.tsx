import { useEffect, useRef } from 'react'
import { Alert, App, Button, Card, Drawer, Empty, Select, Space, Spin, Tag, Tooltip, Typography } from 'antd'
import { DeleteOutlined, PlusOutlined, ReloadOutlined, StopOutlined } from '@ant-design/icons'
import { Bubble, Conversations, Sender } from '@ant-design/x'
import { useTranslation } from 'react-i18next'
import { useAuthStore } from '../../store/auth'
import { AGENT_REGISTRY_SERVICE } from '../../api/agentRegistry'
import type { Citation } from './api'
import type { BusinessPage } from './pageContext'
import { CONVERSATION_SERVICE, MODEL_USE_PERMISSION } from './permissions'
import { useAssistant } from './useAssistant'
import AgentMarkdown from './AgentMarkdown'

const renderAgentMarkdown = (text: string) => <AgentMarkdown text={text} />

export default function AgentDrawer({ token, open, maxBytes, onClose }: {
  token: string
  open: boolean
  maxBytes: number
  onClose: () => void
}) {
  const { t } = useTranslation()
  return (
    <Drawer
      title={t('agent.title')} open={open} onClose={onClose} placement="right" size="large"
      rootClassName="agent-drawer" styles={{ body: { padding: 0 }, wrapper: { maxWidth: '100vw' } }}
    >
      <AgentThread token={token} maxBytes={maxBytes} active={open} />
    </Drawer>
  )
}

export function AgentThread({ token, maxBytes, active = true, page, clearPage }: {
  token: string
  maxBytes: number
  active?: boolean
  page?: BusinessPage
  clearPage?: () => void
}) {
  const { t } = useTranslation()
  const { modal } = App.useApp()
  const has = useAuthStore((state) => state.hasPermission)
  const allowed = (operation: string) => has(`${CONVERSATION_SERVICE}/${operation}`)
  const canCreate = allowed('CreateConversation')
  const canChat = allowed('Chat') && allowed('ListChatModels') && has(MODEL_USE_PERMISSION)
  const canCancel = allowed('CancelRun')
  const canArchive = allowed('DeleteConversation')
  const registry = (name: string) => has(`${AGENT_REGISTRY_SERVICE}/${name}`)
  const canReview = registry('GetRunApproval') && registry('ApproveRun') && registry('ResumeRun')
  const state = useAssistant(token, maxBytes, canChat, canCreate, registry('ListAvailableAgents'), canReview, registry('ListToolExecutions'))
  const bottom = useRef<HTMLDivElement>(null)
  const tailID = state.messages.at(-1)?.id

  useEffect(() => {
    if (active) bottom.current?.scrollIntoView({ block: 'end' })
  }, [active, tailID, state.turn?.text, state.turn?.prompt])

  const draftTurn = state.turn?.conversationID === state.selected ? state.turn : undefined
  const messages = draftTurn?.runID && draftTurn.prompt
    ? state.messages.filter((item) => item.run_id !== draftTurn.runID)
    : state.messages
  const canWrite = canChat && (!!state.selected || canCreate) && (!!state.selectedAgent || !!state.pickedModel) && !state.activeID && !state.loading
  const terminal = state.run?.status
  const runError = state.runError ?? state.run?.error_code
  const showRunError = !state.error && (terminal === 'failed' || terminal === 'timed_out' || !!runError)
  const runErrorMessage = runError === 'RATE_LIMIT_EXCEEDED' ? 'agent.rateLimited'
    : runError === 'RUN_TIMEOUT' || terminal === 'timed_out' ? 'agent.timedOut' : 'agent.failed'

  const confirmArchive = () => {
    modal.confirm({
      title: t('agent.archiveTitle'),
      content: t('agent.archiveHelp'),
      okText: t('common.delete'),
      okButtonProps: { danger: true },
      onOk: state.archive,
    })
  }

  return (
    <div className="agent-layout">
      <aside className="agent-sidebar" aria-label={t('agent.history')}>
        <Space className="agent-sidebar-heading" wrap>
          <Typography.Text strong>{t('agent.history')}</Typography.Text>
          <Button type="text" size="small" icon={<ReloadOutlined />} aria-label={t('common.refresh')} title={t('common.refresh')} onClick={state.refresh} />
          {canCreate && <Button size="small" icon={<PlusOutlined />} disabled={state.pending} onClick={() => state.select('')}>{t('agent.new')}</Button>}
        </Space>
        <Conversations
          activeKey={state.selected || undefined}
          onActiveChange={state.select}
          items={state.list.map((item) => ({
            key: item.id, label: item.title || t('agent.untitled'), disabled: state.pending,
          }))}
        />
        {state.next && <Button type="link" onClick={() => void state.loadPage('conversations')} disabled={state.loadingPage || state.pending}>{t('agent.olderConversations')}</Button>}
      </aside>
      <section className="agent-thread" aria-label={t('agent.thread')}>
        <div className="agent-thread-heading">
          <Typography.Text strong ellipsis className="agent-thread-title">
            {state.conversation?.title || t(state.selected ? 'agent.untitled' : 'agent.new')}
          </Typography.Text>
          {canArchive && state.selected && (
            <Button
              type="text" danger icon={<DeleteOutlined />} aria-label={t('common.delete')} title={t('common.delete')}
              disabled={state.pending || state.loading || !!state.activeID} onClick={confirmArchive}
            />
          )}
          {canChat && !state.selected && state.profiles.length > 0 && (
            <Select<string> className="agent-model" aria-label={t('agent.profile')} value={state.selectedAgent || ''}
              disabled={state.pending}
              options={[{ value: '', label: t('agent.basicChat') }, ...state.profiles.map(profile => ({ value: profile.id, label: profile.name }))]}
              onChange={state.setAgentChoice}
            />
          )}
          {state.selected && state.selectedAgent && (
            <Tag>{state.profiles.find(profile => profile.id === state.selectedAgent)?.name ?? t('agent.profile')}</Tag>
          )}
          {canChat && !state.selectedAgent && (
            <Select<string>
              aria-label={t('agent.model')} placeholder={t('agent.model')} value={state.pickedModel}
              options={state.models.map((model) => ({
                value: model.id,
                label: model.is_default ? t('agent.defaultModel', { name: model.name }) : model.name,
              }))}
              disabled={state.pending || !!state.activeID} onChange={state.setModelChoice} className="agent-model"
            />
          )}
        </div>
        <div className="agent-messages" role="log" aria-label={t('agent.thread')} aria-live={state.pending ? 'off' : 'polite'}>
          {state.before && <Button type="link" disabled={state.loadingPage || state.pending} onClick={() => void state.loadPage('messages')}>{t('agent.olderMessages')}</Button>}
          {state.loading && !state.pending && messages.length === 0 && <Spin />}
          {!state.loading && !messages.length && !draftTurn && (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('agent.empty')} />
          )}
          {messages.map(item => (
            <div key={item.id}>
              <Bubble content={item.content} placement={item.role === 'user' ? 'end' : 'start'}
                contentRender={item.role === 'assistant' ? renderAgentMarkdown : undefined}
                variant={item.role === 'user' ? 'filled' : 'outlined'} classNames={{ content: 'agent-message-content' }} />
              <Citations items={item.citations} />
            </div>
          ))}
          {draftTurn && (
            <>
              {draftTurn.prompt && <Bubble content={draftTurn.prompt} placement="end" classNames={{ content: 'agent-message-content' }} />}
              <Bubble content={draftTurn.text} loading={!draftTurn.text} streaming={state.pending} variant="outlined"
                contentRender={renderAgentMarkdown}
                classNames={{ content: 'agent-message-content' }} />
              <Citations items={draftTurn.citations} />
            </>
          )}
          {state.tools.length > 0 && (
            <Space wrap aria-label={t('agent.toolStatus')}>
              {state.tools.map(tool => <Tag key={tool.id}>{tool.tool} · {t(`agent.toolStates.${tool.status}`, { defaultValue: tool.status })}</Tag>)}
            </Space>
          )}
          <div ref={bottom} />
        </div>
        <div className="agent-composer">
          {state.error && <Alert type="error" showIcon title={state.error} />}
          {state.interrupted && <Alert type="warning" showIcon title={t('agent.interrupted')} />}
          {showRunError && (
            <Alert type="warning" showIcon title={t(runErrorMessage)} />
          )}
          {terminal === 'cancelled' && !state.pending && <Typography.Text type="secondary">{t('agent.cancelled')}</Typography.Text>}
          {state.approval && canReview && (
            <Card size="small" title={t('agent.approvalTitle', { tool: state.approval.tool })}>
              {state.approval.tool === 'web_search' && (
                <Alert type="info" showIcon title={t('agent.webSearchApproval')} />
              )}
              {state.approval.intent && <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{state.approval.intent}</pre>}
              {state.approval.status === 'expired' ? <Typography.Text type="secondary">{t('agent.approvalExpired')}</Typography.Text> : (
                <Space wrap>
                  <Button type="primary" disabled={state.pending} onClick={() => { void state.review(true) }}>
                    {t(state.approval.status === 'approved' ? 'agent.resumeApproved' : 'agent.approveRun')}
                  </Button>
                  <Button disabled={state.pending} onClick={() => { void state.review(false) }}>{t('agent.rejectRun')}</Button>
                </Space>
              )}
            </Card>
          )}
          {state.activeID && !state.pending && (
            <Space wrap>
              <Typography.Text type="secondary">{t(terminal === 'waiting_approval' ? 'agent.awaitingApproval' : 'agent.active')}</Typography.Text>
              {canCancel && (
                <Button icon={<StopOutlined />} onClick={() => void state.stop()} loading={state.stopping}>{t('agent.stop')}</Button>
              )}
            </Space>
          )}
          {canChat && !state.selectedAgent && state.modelsLoaded && state.models.length === 0 && <Alert type="info" showIcon title={t('agent.noModels')} />}
          {canChat && (
            <>
              {page && <Tooltip title={t('aiConsole.contextHelp')}>
                <Tag className="agent-context" closable onClose={clearPage}>{t('aiConsole.context', { page: t(page.label) })}</Tag>
              </Tooltip>}
              <Sender
                aria-label={t('agent.prompt')}
                value={state.draft} onChange={state.setDraft} placeholder={t('agent.prompt')}
                onSubmit={(text) => void state.send(text, page?.id)}
                loading={state.pending} onCancel={canCancel ? () => void state.stop() : undefined}
                disabled={!state.pending && (!canWrite || state.inputTooLarge)}
                readOnly={state.pending} autoSize={{ minRows: 2, maxRows: 6 }}
              />
              {state.inputTooLarge && <Typography.Text type="danger">{t('agent.tooLarge')}</Typography.Text>}
            </>
          )}
          {state.run?.usage && (
            <Typography.Text type="secondary">
              {t('agent.tokens', {
                input: state.run.usage.input_tokens ?? 0,
                output: state.run.usage.output_tokens ?? 0,
                total: state.run.usage.total_tokens ?? 0,
              })}
            </Typography.Text>
          )}
          {terminal === 'completed' && !state.run?.usage && (
            <Typography.Text type="secondary">{t('agent.usageUnavailable')}</Typography.Text>
          )}
        </div>
      </section>
    </div>
  )
}

function Citations({ items }: { items?: Citation[] }) {
  const { t } = useTranslation()
  if (!items?.length) return null
  return (
    <Space direction="vertical" size={2} style={{ marginBlock: 8 }}>
      <Typography.Text type="secondary">{t('agent.sources')}</Typography.Text>
      {items.map(item => {
        const name = item.title || `${item.source_id}/${item.resource_id}`
        const url = item.source_url && /^https?:\/\//i.test(item.source_url) ? item.source_url : undefined
        return url
          ? <Typography.Link key={item.chunk_id} href={url} target="_blank" rel="noopener noreferrer">{name}</Typography.Link>
          : <Typography.Text key={item.chunk_id}>{name}</Typography.Text>
      })}
    </Space>
  )
}

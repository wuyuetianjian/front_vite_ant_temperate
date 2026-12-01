import { useEffect, useRef, useState } from 'react'
import { apiError } from '../../api/client'
import { agentRegistryApi, type AgentProfile } from '../../api/agentRegistry'
import {
  assistantApi, resumeChat, streamChat, type Approval, type ChatModel, type Citation, type Conversation, type Message, type Run, type StreamEvent, type ToolStatus,
} from './api'

interface Turn {
  conversationID: string
  prompt: string
  text: string
  runID?: string
  citations?: Citation[]
}

interface Request {
  controller: AbortController
  runID?: string
}

function requestID() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function useAssistant(token: string, maxBytes: number, canChat: boolean, canCreate: boolean, canListAgents: boolean, canReview: boolean, canListTools: boolean) {
  const lifetime = useRef<AbortController | null>(null)
  const request = useRef<Request | null>(null)
  const currentConversation = useRef('')
  const [selected, setSelected] = useState('')
  const [list, setList] = useState<Conversation[]>([])
  const [next, setNext] = useState<string>()
  const [profiles, setProfiles] = useState<AgentProfile[]>([])
  const [agentChoice, setAgentChoice] = useState('')
  const [approval, setApproval] = useState<Approval>()
  const [tools, setTools] = useState<ToolStatus[]>([])
  const [models, setModels] = useState<ChatModel[]>([])
  const [modelsLoaded, setModelsLoaded] = useState(false)
  const [modelChoice, setModelChoice] = useState('')
  const [revision, setRevision] = useState(0)
  const [conversation, setConversation] = useState<Conversation>()
  const [messages, setMessages] = useState<Message[]>([])
  const [before, setBefore] = useState<number>()
  const [run, setRun] = useState<Run>()
  const [draft, setDraft] = useState('')
  const [turn, setTurn] = useState<Turn>()
  const [pending, setPending] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loadingPage, setLoadingPage] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [error, setError] = useState<string>()
  const [interrupted, setInterrupted] = useState(false)
  const [runError, setRunError] = useState<string>()

  useEffect(() => {
    const controller = new AbortController()
    lifetime.current = controller
    return () => {
      controller.abort()
      request.current?.controller.abort()
      request.current = null
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    assistantApi.list(controller.signal).then((page) => {
      if (!controller.signal.aborted) {
        setList(page.conversations ?? [])
        setNext(page.next_after_id)
      }
    }).catch((err) => {
      if (!controller.signal.aborted) setError(apiError(err))
    })
    return () => controller.abort()
  }, [revision])

  useEffect(() => {
    if (!canChat) return
    const controller = new AbortController()
    assistantApi.models(controller.signal).then((models) => {
      if (!controller.signal.aborted) {
        setModels(models)
        setModelsLoaded(true)
      }
    }).catch((err) => {
      if (!controller.signal.aborted) {
        setError(apiError(err))
        setModelsLoaded(true)
      }
    })
    return () => controller.abort()
  }, [canChat, revision])

  useEffect(() => {
    if (!canListAgents) return
    const controller = new AbortController()
    agentRegistryApi.available(controller.signal).then((agents) => {
      if (!controller.signal.aborted) setProfiles(agents)
    }).catch(() => {
      if (!controller.signal.aborted) setProfiles([])
    })
    return () => controller.abort()
  }, [canListAgents, revision])

  useEffect(() => {
    if (!selected) return
    const controller = new AbortController()
    const load = async () => {
      setLoading(true)
      try {
        const [details, history] = await Promise.all([
          assistantApi.get(selected, controller.signal),
          assistantApi.messages(selected, controller.signal),
        ])
        if (controller.signal.aborted) return
        setConversation(details)
        setMessages(history.messages ?? [])
        setBefore(history.next_before_sequence)
        const runID = details.active_run_id ?? history.messages?.at(-1)?.run_id
        const currentRun = runID ? await assistantApi.run(runID, controller.signal) : undefined
        if (controller.signal.aborted) return
        setRun(currentRun)
        const [currentApproval, executions] = await Promise.all([
          currentRun?.status === 'waiting_approval' && canReview
            ? assistantApi.approval(currentRun.id, controller.signal).catch(() => undefined) : undefined,
          details.agent_id && runID && canListTools
            ? assistantApi.tools(runID, controller.signal).catch(() => []) : [],
        ])
        if (!controller.signal.aborted) {
          setApproval(currentApproval)
          setTools(executions)
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(apiError(err))
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => controller.abort()
  }, [selected, revision, canReview, canListTools])

  const selectedAgent = selected ? conversation?.agent_id : agentChoice
  const pickedModel = [modelChoice, conversation?.model_id, models.find((item) => item.is_default)?.id, models[0]?.id]
    .find((id) => id && models.some((item) => item.id === id))
  const activeID = run?.status === 'running' || run?.status === 'waiting_approval' ? run.id : undefined
  const inputTooLarge = new TextEncoder().encode(draft).length > maxBytes
  const refresh = () => {
    setError(undefined)
    setRevision((version) => version + 1)
  }

  const select = (id: string) => {
    if (request.current || (id && id === currentConversation.current)) return
    currentConversation.current = id
    setSelected(id)
    setConversation(undefined)
    setDraft('')
    setModelChoice('')
    if (!id) setAgentChoice('')
    setApproval(undefined)
    setTools([])
    setMessages([])
    setBefore(undefined)
    setRun(undefined)
    setTurn(undefined)
    setRunError(undefined)
    setInterrupted(false)
    setError(undefined)
    setLoading(!!id)
  }

  const receive = (started: Request, signal: AbortSignal, event: StreamEvent) => {
    if (signal.aborted || request.current !== started) return
    started.runID = event.run_id
    if (event.type === 'run_started') {
      setDraft('')
      setTurn(current => current && { ...current, runID: event.run_id })
    } else if (event.type === 'text_delta') {
      setTurn(current => current && { ...current, text: current.text + (event.delta ?? ''), citations: event.citations ?? current.citations })
    } else if (event.type === 'error') {
      setRunError(event.code ?? 'MODEL_GENERATION_FAILED')
    }
    if (event.approval) setApproval(event.approval)
    if (event.tool) {
      const item = event.tool
      setTools(current => [...current.filter(tool => tool.id !== item.id), item])
    }
    if (event.status) {
      const { run_id, status, usage, code } = event
      setRun(previous => ({
        id: run_id,
        status,
        usage: usage ?? (previous?.id === run_id ? previous.usage : undefined),
        error_code: code ?? (previous?.id === run_id ? previous.error_code : undefined),
      }))
    }
  }

  const send = async (text: string, pageContext?: string) => {
    const signal = lifetime.current?.signal
    if (!signal || signal.aborted || !canChat || (!currentConversation.current && !canCreate) || request.current || activeID || loading || (!selectedAgent && !pickedModel) ||
      !text.trim() || new TextEncoder().encode(text).length > maxBytes) return
    const started: Request = { controller: new AbortController() }
    request.current = started
    setPending(true)
    setInterrupted(false)
    setRunError(undefined)
    setError(undefined)
    setRun(undefined)
    setTools([])
    setApproval(undefined)
    let id = currentConversation.current
    try {
      if (!id) {
        const title = Array.from(text.trim()).slice(0, 52).join('')
        const created = await assistantApi.create(title, started.controller.signal, selectedAgent)
        if (signal.aborted) return
        id = created.id
        currentConversation.current = id
        setSelected(id)
        setConversation(created)
        setList((items) => [created, ...items])
      }
      setTurn({ conversationID: id, prompt: text, text: '' })
      const terminal = await streamChat({
        conversation_id: id,
        model_id: selectedAgent ? undefined : pickedModel,
        message: text,
        client_request_id: requestID(),
        page_context: pageContext,
      }, token, started.controller.signal, event => receive(started, signal, event))
      if (!terminal && !signal.aborted && !started.controller.signal.aborted) setInterrupted(true)
    } catch (err) {
      if (!signal.aborted && !started.controller.signal.aborted) {
        if (err instanceof Error && err.cause === 'RATE_LIMIT_EXCEEDED') setRunError('RATE_LIMIT_EXCEEDED')
        else setError(apiError(err))
        if (started.runID) setInterrupted(true)
      }
    } finally {
      if (request.current === started) {
        request.current = null
        if (!signal.aborted) {
          setPending(false)
          if (id) setLoading(true)
          setTurn(undefined)
          setRevision((version) => version + 1)
        }
      }
    }
  }

  const review = async (approve: boolean) => {
    const signal = lifetime.current?.signal
    if (!approval || !canReview || !signal || signal.aborted || request.current || pending) return
    const started: Request = { controller: new AbortController(), runID: approval.run_id }
    request.current = started
    setPending(true)
    setError(undefined)
    setInterrupted(false)
    try {
      const reviewed = approval.status === 'approved' && approve
        ? approval : await assistantApi.review(approval, approve, started.controller.signal)
      if (signal.aborted) return
      if (approve) {
        setApproval(reviewed)
        setTurn({ conversationID: selected, prompt: '', text: '', runID: approval.run_id })
        const terminal = await resumeChat(reviewed, token, started.controller.signal, event => receive(started, signal, event))
        if (!terminal && !started.controller.signal.aborted) setInterrupted(true)
      } else {
        setApproval(undefined)
      }
    } catch (err) {
      if (!signal.aborted && !started.controller.signal.aborted) setError(apiError(err))
    } finally {
      if (request.current === started) {
        request.current = null
        if (!signal.aborted) {
          setPending(false)
          setTurn(undefined)
          setRevision(version => version + 1)
        }
      }
    }
  }

  const stop = async () => {
    const signal = lifetime.current?.signal
    if (!signal || signal.aborted || stopping) return
    const running = request.current
    const id = running?.runID ?? activeID
    setStopping(true)
    try {
      if (id) setRun(await assistantApi.cancel(id, signal))
    } catch (err) {
      if (!signal.aborted) setError(apiError(err))
    } finally {
      running?.controller.abort()
      if (!signal.aborted) {
        setStopping(false)
        setRevision((version) => version + 1)
      }
    }
  }

  const archive = async () => {
    const signal = lifetime.current?.signal
    if (!signal || signal.aborted || pending || !selected) return
    const archived = selected
    try {
      await assistantApi.archive(archived, signal)
      if (signal.aborted) return
      if (currentConversation.current === archived) select('')
      refresh()
    } catch (err) {
      if (!signal.aborted) setError(apiError(err))
    }
  }

  const loadPage = async (kind: 'conversations' | 'messages') => {
    const signal = lifetime.current?.signal
    if (!signal || signal.aborted || loadingPage || pending) return
    setLoadingPage(true)
    try {
      if (kind === 'conversations' && next) {
        const page = await assistantApi.list(signal, next)
        if (!signal.aborted) {
          setList((items) => [...items, ...(page.conversations ?? []).filter((entry) => !items.some((item) => item.id === entry.id))])
          setNext(page.next_after_id)
        }
      } else if (kind === 'messages' && before && selected) {
        const page = await assistantApi.messages(selected, signal, before)
        if (!signal.aborted && currentConversation.current === selected) {
          setMessages((items) => [...(page.messages ?? []).filter((entry) => !items.some((item) => item.id === entry.id)), ...items])
          setBefore(page.next_before_sequence)
        }
      }
    } catch (err) {
      if (!signal.aborted) setError(apiError(err))
    } finally {
      if (!signal.aborted) setLoadingPage(false)
    }
  }

  return {
    selected, list, next, models, modelsLoaded, pickedModel, setModelChoice, select, refresh,
    conversation, messages, before, run, draft, setDraft, turn, pending, loading, loadingPage, stopping,
    error, interrupted, runError, activeID, inputTooLarge, send, stop, archive, loadPage,
    profiles, selectedAgent, setAgentChoice, approval, tools, review,
  }
}

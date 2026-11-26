import client from './client'
import type { ListSessionsReply, PageParams, SessionStatusFilter, UserSession } from '../types'

type UserSessionWire = UserSession & {
  userId?: number
  kickedBy?: string
  loginAt?: string
  lastAccessAt?: string
}

function normalizeSession(session: UserSessionWire): UserSession {
  return {
    ...session,
    user_id: session.user_id ?? session.userId,
    kicked_by: session.kicked_by ?? session.kickedBy,
    login_at: session.login_at ?? session.loginAt,
    last_access_at: session.last_access_at ?? session.lastAccessAt,
  }
}

export const sessionsApi = {
  list: (params?: PageParams & { username?: string; status?: SessionStatusFilter }, signal?: AbortSignal) =>
    client.get<ListSessionsReply>('/v1/sessions', { params, signal }).then((r) => ({
      ...r.data,
      sessions: (r.data.sessions ?? []).map((session) => normalizeSession(session)),
    })),

  // The backend builds the audit detail itself from the session record.
  kick: (id: number) => client.post(`/v1/sessions/${id}/kick`),
}

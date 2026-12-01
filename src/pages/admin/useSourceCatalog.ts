import { useEffect, useState } from 'react'
import { aiSettingsApi, AUTHORIZATION_SERVICE } from '../../api/aiSettings'
import { useAuthStore } from '../../store/auth'

export type SourceCatalog = {
  permitted: boolean
  ids: string[]
  failed: boolean
  loading: boolean
  revision: number
  reload: () => void
}

export default function useSourceCatalog(active: boolean): SourceCatalog {
  const permitted = useAuthStore(state => state.hasPermission(`${AUTHORIZATION_SERVICE}/ListSourcePolicies`) &&
    state.hasPermission(`${AUTHORIZATION_SERVICE}/GetSourcePolicy`))
  const [result, setResult] = useState<{ ids: string[]; failed?: boolean }>()
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (!active || !permitted) return
    const controller = new AbortController()
    const read = async () => {
      const ids: string[] = []
      let after: string | undefined
      do {
        const page = await aiSettingsApi.listSources(after, controller.signal)
        ids.push(...(page.source_ids ?? []))
        after = page.next_after_id
      } while (after)
      if (!controller.signal.aborted) setResult({ ids })
    }
    void read().catch(() => {
      if (!controller.signal.aborted) setResult({ ids: [], failed: true })
    })
    return () => controller.abort()
  }, [active, permitted, revision])

  const reload = () => {
    setResult(undefined)
    setRevision(value => value + 1)
  }

  return { permitted, ids: permitted ? result?.ids ?? [] : [], failed: permitted && !!result?.failed, loading: active && permitted && !result, revision, reload }
}

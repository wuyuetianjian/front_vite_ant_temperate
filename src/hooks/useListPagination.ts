import { lastPageForEmptyResult, pageTokenFor } from '../api/pagination'
import { useCallback, useEffect, useRef, useState } from 'react'

export interface ListPageRequest {
  page_size: number
  page_token: number
  signal: AbortSignal
}

export interface ListPageResult<T> {
  items: T[]
  total: number
}

/** Shared offset pagination state with abort and stale-response protection. */
export function useListPagination<T>(
  fetchPage: (request: ListPageRequest) => Promise<ListPageResult<T>>,
  pageSize: number,
) {
  const [page, setPageValue] = useState(1)
  const [items, setItems] = useState<T[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>()
  const [reloadKey, setReloadKey] = useState(0)
  const generation = useRef(0)

  const setPage = useCallback((next: number) => setPageValue(Math.max(1, next)), [])
  const resetPage = useCallback(() => setPageValue(1), [])
  const reload = useCallback(() => setReloadKey((key) => key + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    const current = ++generation.current
    setLoading(true)
    setError(undefined)
    setItems([])
    void fetchPage({ page_size: pageSize, page_token: pageTokenFor(page, pageSize), signal: controller.signal }).then((result) => {
      if (current !== generation.current) return
      const items = result.items ?? []
      const nextTotal = result.total ?? 0
      const fallbackPage = lastPageForEmptyResult(nextTotal, page, pageSize)
      if (items.length === 0 && fallbackPage !== undefined) {
        setTotal(nextTotal)
        setPageValue(fallbackPage)
        return
      }
      setItems(items)
      setTotal(nextTotal)
    }).catch((err: unknown) => {
      if (current === generation.current && !controller.signal.aborted) setError(err)
    }).finally(() => {
      if (current === generation.current) setLoading(false)
    })
    return () => {
      controller.abort()
      generation.current += 1
    }
  }, [fetchPage, page, pageSize, reloadKey])

  return { page, setPage, resetPage, items, total, loading, error, reload }
}

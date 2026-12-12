export interface OffsetPage<T> {
  items?: T[]
  total?: number
}

/** Load an offset-paginated collection until the server-reported total is reached. */
export async function loadAllPages<T>(
  request: (params: { page_size: number; page_token: number }) => Promise<OffsetPage<T>>,
  pageSize: number,
  initialPage?: OffsetPage<T>,
): Promise<T[]> {
  if (!Number.isInteger(pageSize) || pageSize <= 0) {
    throw new RangeError('pageSize must be a positive integer')
  }

  const items: T[] = []
  let expected: number | undefined
  let page = initialPage
  for (;;) {
    page ??= await request({ page_size: pageSize, page_token: items.length })
    const batch = page.items ?? []
    const total = page.total ?? 0
    expected ??= total
    if (total !== expected || !Number.isSafeInteger(total) || items.length + batch.length > total) {
      throw new Error('Collection changed during pagination. Refresh and try again.')
    }
    if (!batch.length && items.length < total) {
      throw new Error(`pagination ended after ${items.length} of ${total} items`)
    }
    items.push(...batch)
    if (items.length === total) return items
    page = undefined
  }
}

export function pageTokenFor(page: number, pageSize: number): number {
  return (Math.max(1, page) - 1) * pageSize
}

export function lastPageForTotal(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(Math.max(0, total) / pageSize))
}

export function lastPageForEmptyResult(total: number, page: number, pageSize: number): number | undefined {
  return page > 1 && total <= pageTokenFor(page, pageSize) ? lastPageForTotal(total, pageSize) : undefined
}

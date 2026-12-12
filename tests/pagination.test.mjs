import test from 'node:test'
import assert from 'node:assert/strict'
import { lastPageForEmptyResult, loadAllPages, pageTokenFor } from '../src/api/pagination.ts'

test('loads all 104 permissions across server-limited pages', async () => {
  const allPermissions = Array.from({ length: 104 }, (_, id) => ({ id }))
  const result = await loadAllPages(async ({ page_size, page_token }) => ({
    items: allPermissions.slice(page_token, page_token + page_size),
    total: allPermissions.length,
  }), 100)

  assert.deepEqual(result, allPermissions)
})

test('uses the actual batch length as the next offset', async () => {
  const calls = []
  const result = await loadAllPages(async (params) => {
    calls.push(params)
    if (params.page_token === 0) return { items: [1, 2], total: 3 }
    return { items: [3], total: 3 }
  }, 2)

  assert.deepEqual(result, [1, 2, 3])
  assert.deepEqual(calls, [
    { page_size: 2, page_token: 0 },
    { page_size: 2, page_token: 2 },
  ])
})

test('rejects an empty page when the server reports missing items', async () => {
  await assert.rejects(
    loadAllPages(async () => ({ total: 10 }), 5),
    /pagination ended after 0 of 10 items/,
  )
})

test('supports a valid empty collection', async () => {
  const result = await loadAllPages(async () => ({ total: 0 }), 5)
  assert.deepEqual(result, [])
})

test('propagates request errors without returning a partial list', async () => {
  await assert.rejects(
    loadAllPages(async () => { throw new Error('request failed') }, 5),
    /request failed/,
  )
})

test('rejects an invalid page size', async () => {
  await assert.rejects(loadAllPages(async () => ({ items: [], total: 0 }), 0), RangeError)
})

test('offset and final-page deletion share the same boundary', () => {
  assert.equal(pageTokenFor(1, 20), 0)
  assert.equal(pageTokenFor(6, 20), 100)
  assert.equal(lastPageForEmptyResult(100, 6, 20), 5)
  assert.equal(lastPageForEmptyResult(0, 2, 20), 1)
  assert.equal(lastPageForEmptyResult(0, 1, 20), undefined)
})

test('reuses the first page and rejects a changed total', async () => {
  const first = { total: 3, items: [1, 2] }
  const result = await loadAllPages(async ({ page_token }) => {
    assert.equal(page_token, 2)
    return { total: 3, items: [3] }
  }, 2, first)
  assert.deepEqual(result, [1, 2, 3])
  await assert.rejects(loadAllPages(async () => ({ total: 2 }), 2, first), /changed/)
})

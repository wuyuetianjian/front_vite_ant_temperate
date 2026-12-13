// Run against a production build. All API calls stay in the browser fixture.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { resolve, sep } from 'node:path'

const root = resolve('dist')
let browser
try {
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined })
  const page = await browser.newPage({ serviceWorkers: 'block' })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  const user = { id: '1', username: 'tester', roles: [{ name: 'Admin', system: true }] }
  await page.routeWebSocket('**/v1/ws*', () => {})
  await page.addInitScript((user) => {
    localStorage.setItem('auth', JSON.stringify({ state: { token: 'fixture', user }, version: 0 }))
  }, user)
  const rows = Array.from({ length: 104 }, (_, i) => ({
    id: String(i + 1), module: 'demo', action: 'read', system: i === 0,
    operation: '/example.PermissionService/ReadPermissionDetails', description: 'permission-' + (i + 1),
  }))
  const base = 'http://127.0.0.1/'
  const requests = []
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/config.js') {
      return route.fulfill({ contentType: 'application/javascript', body: 'window.__APP_CONFIG__={apiBaseUrl:location.origin}' })
    }
    if (url.origin !== new URL(base).origin) return route.abort()
    if (!url.pathname.startsWith('/v1/')) {
      const file = resolve(root, url.pathname.startsWith('/admin/') ? 'index.html' : '.' + url.pathname)
      if (!file.startsWith(root + sep)) return route.abort()
      return route.fulfill({ path: file })
    }
    if (url.pathname === '/v1/auth/me') return route.fulfill({ json: user })
    if (url.pathname === '/v1/permissions') {
      const params = url.searchParams
      const search = params.get('search') || ''
      const offset = Number(params.get('page_token'))
      const size = Number(params.get('page_size'))
      requests.push({ search, offset, size })
      const matches = rows.filter((row) => row.description.includes(search))
      const permissions = matches.slice(offset, offset + size)
      return route.fulfill({ json: matches.length ? { permissions, total: matches.length } : {} })
    }
    return route.fulfill({ json: {} })
  })
  await page.goto(new URL('admin/permissions', base).href)
  await page.getByText('permission-1', { exact: true }).first().waitFor().catch(async (error) => {
    console.error(page.url(), errors, requests.slice(-5), (await page.locator('body').innerText()).slice(-400))
    throw error
  })
  await page.keyboard.press('Control+k')
  const jump = page.locator('input[aria-controls="admin-command-list"]')
  await jump.waitFor()
  const commands = page.locator('#admin-command-list')
  const count = await commands.getByRole('option').count()
  assert.ok(count > 1)
  for (let i = 1; i < count; i++) await jump.press('ArrowDown')
  await page.waitForFunction(() => {
    const list = document.querySelector('#admin-command-list')
    const last = list.lastElementChild
    return last.getAttribute('aria-selected') === 'true'
      && last.getBoundingClientRect().bottom <= list.getBoundingClientRect().bottom + 1
  })
  await jump.press('Escape')
  await jump.waitFor({ state: 'hidden' })
  await page.locator('.ant-pagination-next').click()
  await page.getByText('permission-21', { exact: true }).first().waitFor()
  const search = page.locator('.ant-input-affix-wrapper:has(.anticon-search) input').last()
  await search.fill('permission-104')
  await page.getByText('permission-104', { exact: true }).first().waitFor()
  assert.ok(requests.some((r) => r.search === 'permission-104' && r.offset === 0))
  assert.ok(requests.some((r) => r.offset === 100))
  assert.ok(requests.every((r) => r.size > 0 && r.size <= 100))
  await search.fill('missing')
  await page.locator('.ant-table-placeholder').first().waitFor()
  await page.locator('.permissions-reset').click()
  assert.equal(await search.inputValue(), '')
  await page.getByText('permission-1', { exact: true }).first().waitFor()
  assert.equal(await page.locator('.permissions-reset').isDisabled(), true)
  await page.setViewportSize({ width: 390, height: 844 })
  const firstRow = page.locator('.ant-table-row').first()
  await firstRow.getByText('permission-1', { exact: true }).waitFor({ state: 'hidden' })
  assert.equal(await firstRow.locator('button:has(.anticon-delete)').isDisabled(), true)
  const expand = firstRow.locator('.ant-table-row-expand-icon')
  await expand.press('Enter')
  const details = page.locator('.permission-details').first()
  await details.getByText(rows[0].operation, { exact: true }).first().waitFor()
  await details.getByText('permission-1', { exact: true }).waitFor()
  assert.ok(await page.locator('.ant-table-container').evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await expand.click()
  await details.waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
  console.log('Passed keyboard navigation, pagination, server search, empty protobuf response, reset and mobile row details')
} finally {
  await browser?.close()
}

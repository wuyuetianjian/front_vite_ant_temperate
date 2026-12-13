// Check every page route at desktop and phone widths against the production build.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { resolve, sep } from 'node:path'

const root = resolve('dist')
const base = 'http://127.0.0.1/'
const user = { id: '1', username: 'tester', roles: [{ name: 'Admin', system: true }] }
const publicRoutes = [
  ['/login', '.login-page'],
  ['/403', '.forbidden-page'],
  ['/setup', '.setup-page'],
]
const appRoutes = [
  ['/admin', '.admin-page'],
  ['/admin/ai-agents', '.ai-console-stack'],
  ['/admin/ai-knowledge', '.ai-console-stack'],
  ['/admin/ai-sources', '.ai-console-stack'],
  ['/admin/ai-usage', '.ai-console-stack'],
  ['/admin/ai-workspace', '.admin-page'],
  ['/admin/users', '.admin-page'],
  ['/admin/ai-settings', '.ai-console-stack'],
  ['/admin/models', '.ai-console-stack'],
  ['/admin/roles', '.admin-page'],
  ['/admin/permissions', '.admin-page'],
  ['/admin/sso', '.admin-page'],
  ['/admin/sessions', '.admin-page'],
  ['/admin/audit-logs', '.admin-page'],
  ['/admin/settings', '.admin-page'],
  ['/admin/service-accounts', '.admin-page'],
  ['/admin/profile', '.admin-page'],
  ['/', '.bi-cockpit'],
]

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined })
try {
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(120_000)
  const errors = []
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`))
  await page.routeWebSocket('**/v1/ws*', () => {})
  await page.addInitScript((fixtureUser) => {
    if (location.pathname === '/login') {
      localStorage.removeItem('auth')
      localStorage.removeItem('auth_token')
    } else {
      localStorage.setItem('auth', JSON.stringify({ state: { token: 'fixture', user: fixtureUser }, version: 0 }))
    }
  }, user)
  await page.route('**/*', async (route) => {
    const requestUrl = new URL(route.request().url())
    if (requestUrl.pathname === '/config.js') {
      return route.fulfill({ contentType: 'application/javascript', body: 'window.__APP_CONFIG__={apiBaseUrl:location.origin}' })
    }
    if (requestUrl.origin !== new URL(base).origin) return route.abort()
    if (!requestUrl.pathname.startsWith('/v1/')) {
      const isAsset = requestUrl.pathname.startsWith('/assets/') || requestUrl.pathname === '/favicon.svg'
      const file = resolve(root, isAsset ? `.${requestUrl.pathname}` : 'index.html')
      if (!file.startsWith(root + sep)) return route.abort()
      return route.fulfill({ path: file })
    }
    if (requestUrl.pathname === '/v1/auth/me') return route.fulfill({ json: user })
    if (requestUrl.pathname === '/v1/auth/initial-password') {
      const fromSetup = new URL(route.request().headers().referer || base).pathname === '/setup'
      return route.fulfill({ json: fromSetup
        ? { available: true, initial_password: 'fixture-password', username: 'tester' }
        : { available: false } })
    }
    if (requestUrl.pathname === '/v1/ai/chat/status') return route.fulfill({ json: { enabled: true, message_max_bytes: 100_000 } })
    if (requestUrl.pathname === '/v1/ai/settings') {
      return route.fulfill({ json: { settings: { runtime: { enabled: false }, connectors: { enabled: false }, retrieval: { enabled: false } }, configured_credentials: [] } })
    }
    if (requestUrl.pathname === '/v1/sessions') {
      return route.fulfill({ json: { sessions: [{ id: 1, username: 'tester', ip: '127.0.0.1', browser: 'Route fixture', os: 'Test OS', status: 'active', login_at: '2026-12-14T00:00:00Z', last_access_at: '2026-12-14T00:30:00Z' }], total: 1 } })
    }
    return route.fulfill({ json: {} })
  })

  const checkPage = async (path, selector) => {
    const startedAt = Date.now()
    await page.locator(selector).waitFor({ state: 'visible' })
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport)
      await page.evaluate(() => new Promise((resolveFrame) => requestAnimationFrame(() => requestAnimationFrame(resolveFrame))))
      const dimensions = await page.evaluate(() => ({
        documentWidth: document.documentElement.scrollWidth,
        bodyWidth: document.body.scrollWidth,
        viewportWidth: innerWidth,
      }))
      assert.ok(dimensions.documentWidth <= dimensions.viewportWidth,
        `${path} at ${viewport.width}px has document overflow ${JSON.stringify(dimensions)}`)
      assert.ok(dimensions.bodyWidth <= dimensions.viewportWidth,
        `${path} at ${viewport.width}px has body overflow ${JSON.stringify(dimensions)}`)
      if (path === '/admin/sessions' && viewport.width === 390) {
        const row = page.locator('.ant-table-row').first()
        await row.waitFor({ state: 'visible' })
        await row.locator('.ant-table-row-expand-icon').click()
        await page.locator('.session-details').waitFor({ state: 'visible' })
        const expandedWidth = await page.evaluate(() => document.documentElement.scrollWidth)
        assert.ok(expandedWidth <= viewport.width, `Expanded session details overflow at 390px: ${expandedWidth}`)
        await row.locator('.ant-table-row-expand-icon').click()
        await page.locator('.session-details').waitFor({ state: 'hidden' })
      }
    }
    console.log(`Checked ${path} in ${Date.now() - startedAt}ms`)
  }

  await page.goto(new URL('/login', base).href, { waitUntil: 'domcontentloaded' })
  await checkPage('/login', '.login-page')
  for (const [path, selector] of publicRoutes.slice(1)) {
    await page.evaluate(nextPath => {
      history.pushState({}, '', nextPath)
      dispatchEvent(new PopStateEvent('popstate'))
    }, path)
    await page.waitForFunction(nextPath => location.pathname === nextPath, path)
    await checkPage(path, selector)
  }

  await page.evaluate(fixtureUser => {
    localStorage.setItem('auth', JSON.stringify({ state: { token: 'fixture', user: fixtureUser }, version: 0 }))
    localStorage.setItem('auth_token', 'fixture')
  }, user)
  await page.goto(new URL('/admin', base).href, { waitUntil: 'domcontentloaded' })
  await checkPage('/admin', '.admin-page')
  for (const [path, selector] of appRoutes.filter(([path]) => path !== '/admin')) {
    const oldHeading = await page.evaluate(() => document.querySelector('.admin-page-title')?.textContent ?? null)
    await page.evaluate(nextPath => {
      history.pushState({}, '', nextPath)
      dispatchEvent(new PopStateEvent('popstate'))
    }, path)
    await page.waitForFunction(nextPath => location.pathname === nextPath, path)
    if (oldHeading && selector !== '.bi-cockpit') {
      await page.waitForFunction(previous => {
        const title = document.querySelector('.admin-page-title')?.textContent?.trim()
        return Boolean(title && title !== previous.trim())
      }, oldHeading)
    }
    await checkPage(path, selector)
  }
  assert.deepEqual(errors, [], `Runtime errors: ${errors.join(' | ')}`)
  console.log(`Passed mounted-page and overflow checks for ${publicRoutes.length + appRoutes.length} routes at desktop and 390px`)
} finally {
  await browser.close()
}

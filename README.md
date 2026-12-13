# Temperate — Frontend

## 中文 · 液态玻璃外观

默认 glass 预设在登录页、管理工作区和 BI 看板使用弥散流光背景与半透明面板。
自选壁纸会替换流光，系统开启“减少动态效果”后背景保持静止。其他预设独立生效。

权限管理页支持搜索模块和一键重置筛选。展开行可查看完整描述、复制操作标识。
窄屏下直接显示模块、操作类型和编辑删除入口，其他字段在展开区查看。

管理端将主操作和列表筛选分区显示。按 Ctrl/⌘ + K 打开快速跳转，方向键选择，
Enter 进入，Esc 关闭。管理首页支持键盘打开统计卡片，窄屏看板并排显示关键指标。
AI 工作区、表单与导航控件提供焦点和按压反馈。详见 [全站交互说明](docs/site-interactions.md)。

## 中文 · 新增管理页面的约束

- 先在 `docs/` 写需求和验收场景。复用 Ant Design、全局 `ConfigProvider`、现有国际化、权限路由和 `src/api/client.ts`。业务请求放在 API 层，页面负责字段和操作。复用已有表单、确认弹窗和错误处理，只有重复的业务行为才新增公共组件。
- 用户、角色、权限、服务账号、会话、审计、AI 用量中的偏移分页表格共用 `src/components/ListTable.tsx` 和 `src/hooks/useListPagination.ts`。传入稳定的 `useCallback`，向 API 透传 `signal`、`page_size` 和 `page_token`。页长取自 `src/config.ts`。禁止在页面重新计算偏移量、重复设置分页样式或用当前页数据代替全量筛选。
- 筛选变更时回到第一页，服务端按过滤后的总数分页。角色和服务账号传 `search`，权限传 `search` 和 `module`，审计传 `category=login|admin`。空数组和总数可能被 protobuf 省略。刷新要忽略过期响应，删除末页最后一项要回退。游标分页按各自协议处理，少量本地数据可关闭分页。
- 角色和权限选项复用 `src/api/options.ts`。批量请求每次最多 100 条，完整加载后才允许全选或覆盖授权。失败时显式提示。新增高基数选择器优先远程搜索。不要把 64 位 ID 强制转成可能丢精度的数字。前端权限仅控制展示，服务端必须独立校验范围。
- 配置由部署注入，不把密钥打入浏览器。新增页面至少验证空数据、多页、加载失败、筛选重置和未授权状态。提交前运行 `npm run check` 和 `npm run test:browser`。发布顺序为后端、前端，回滚顺序相反。

## English · Permissions

Search the module picker or reset both filters together. Expand a row to read its
description and copy the full operation. On narrow screens the table keeps the
module, action and edit/delete controls visible, with other fields in row details.

## English · Navigation and layout

Admin pages separate primary actions from list filters. Open Quick Jump with Ctrl/⌘ + K,
use the arrows to select, Enter to navigate and Escape to close. Dashboard metrics are
keyboard accessible. The mobile BI layout pairs key metrics. Chat, forms and navigation
include focus and press feedback. Run `node tests/routes.browser.mjs` after a production
build to check the 21 routes at desktop and phone widths using mock data.

## English · Admin page contract

- Specify requirements and acceptance cases in `docs/`. Use the global Ant Design provider, i18n, permission routes and shared HTTP client. Keep endpoint details in the API layer. Extract repeated business behavior and reuse standard controls.
- Use `ListTable` and `useListPagination` for server-side offset lists. Pass a stable callback and forward the supplied abort signal, page size and offset. Read sizes from `src/config.ts`. Reset to page one on filter changes and return the filtered total. Handle omitted protobuf fields, stale responses and deletion of the last row. Preserve cursor APIs separately.
- Use `listAllRoles` and `listAllPermissions` for bounded options. Request at most 100 records per batch and block destructive selection changes until loading completes. Prefer remote search for large datasets. Preserve integer ID precision. The server owns authorization.
- Keep secrets out of client configuration. Cover empty, multi-page, failed and unauthorized states. Deploy the API before the UI and roll back in reverse order.

### Verification / 验证

CI uses Node 24. The browser suite intercepts requests with fixtures and reads the production build. It needs no running API. 浏览器回归使用模拟数据，先构建生产产物。

```sh
npm ci
npm run check
npx playwright install chromium
npm run test:browser
```

To use installed Chrome, run `PLAYWRIGHT_CHANNEL=chrome npm run test:browser`. 已安装 Chrome 的本地环境可用这条命令替代下载 Chromium。


**Model Center / 模型中心**

Local Ollama can use a literal loopback address with an isolated endpoint configured in AI Settings. Changing an existing model endpoint requires connection verification and renewed approval.

本机 Ollama 可使用回环地址。先在 AI 设置配置隔离端点，再修改现有模型地址、验证连接并重新审批。

English — Authorized users can open `/admin/models` to manage model definitions, approvals, defaults, API keys and capability checks. Choose OpenAI Compatible from the Provider dropdown when connecting Ollama.

中文 — 获得授权的用户可在 `/admin/models` 管理模型配置、审批、默认模型、API 密钥与能力检测。连接 Ollama 时，在 Provider 下拉框选择「OpenAI 兼容」。[P02 模型管理](docs/temperate-agent-p02.md)

**AI Assistant / AI 助手**

Assistant replies in the AI Workspace and floating assistant render Markdown, including tables and code blocks, as they stream and in conversation history.

AI 工作台和悬浮助手将流式回复及历史回复渲染为排版后的 Markdown，支持表格和代码块。[对话助手说明](docs/temperate-agent-p03.md)

Set a user’s daily Agent token allowance in User Management. The account shares it across all its Agents and models.

在「用户管理」设置个人每日 Agent Token 总额度。账号下的 Agent 和所用模型共用此额度。[Agent 运行说明](docs/temperate-agent-p07.md)

The assistant displays a dedicated message when a request exceeds its token budget or concurrency limit.

请求超过 Token 预算或并发上限时，助手会显示额度提示。

English — When chat is enabled and your account has access, the floating assistant opens conversations, model selection, streamed replies, cancellation and token usage.

中文 — 服务启用对话且账号获授权后，可从悬浮助手查看历史、选择模型、接收流式回复、停止生成和查看 Token 用量。[P03 对话助手](docs/temperate-agent-p03.md)

**AI Settings / AI 设置**

English — Authorized admins can configure the AI switch, model endpoints, chat, authorization providers, and knowledge ingestion at `/admin/ai-settings`. The backend validates, saves, and applies settings while running. The page reports pending activation. Its configuration guide covers module prerequisites, deployment settings, and recovery mode. Test the current draft before confirming a save.

中文 — 获得授权的管理员可在 `/admin/ai-settings` 配置 AI 总开关、模型端点、对话、授权提供方和知识入库。后端校验、保存并热加载设置，页面显示待生效状态。「配置说明」介绍各模块依赖、部署参数和恢复模式。当前表单测试通过后才能确认保存。[配置说明](docs/temperate-agent-ai-settings.md)

**Knowledge Retrieval and Indexes / 知识检索与索引**

English — AI Settings includes Qdrant setup, approved model profiles, dataset scopes, and index status, rebuild, and rollback controls.

中文 — 「AI 设置」支持配置 Qdrant、已批准模型和数据集范围，并可查看索引代次、重建或按上一 Profile 重建。[P06 设置](docs/temperate-agent-p06.md)

**Configured Agents / Agent 配置**

English — In Agent settings, choose an approved LLM by name, select datasets from their sources, and bind registered tools. Choose an Agent when starting a conversation, review pending tool approvals, and view authorized citations.

中文 — 在 Agent 配置中按名称选择已批准的 LLM，从来源中选择数据集，并绑定已注册工具。新建对话时可选择 Agent，审核待执行工具并查看授权引用。[P07 使用说明](docs/temperate-agent-p07.md)

**Built-in web search / 内置网页搜索**

English — Configure Brave Web Search under **AI Settings → Web search**. Choose the local source and its dataset, test and save the configuration, then bind the active `web_search` tool and its required source and dataset to an Agent. The Agent form identifies missing bindings. If the source catalog is empty, register a source and dataset under External Sources and reload the catalog. The settings page links to Brave API key management. The user reviews the outbound query before it runs.

中文 — 在「AI 设置 → 网页搜索」选择本地来源和对应数据集，验证并保存 Brave 搜索配置，生效后为 Agent 绑定同一来源和数据集，并为 `web_search` 授权。Agent 表单会提示缺少的绑定。目录为空时，可从表单跳转到「外部来源」登记后重新加载。用户审批后发送本轮消息中的搜索词，回答可显示网页引用。设置页提供 Brave 密钥入口。[配置说明](docs/temperate-agent-web-search.md)

**External Sources / 外部来源**

English — Configure Generic REST or Confluence Cloud, manage external identity bindings, and inspect or request synchronization from AI Settings.

中文 — 「AI 设置」支持通用 REST 和 Confluence Cloud 配置、外部身份审核及同步进度查询。[P08 设置](docs/temperate-agent-p08.md)

**AI Administration and Workspace / AI 管理与工作台**

English — Open **AI administration** for models, Agent profiles, sources, knowledge inventory, and AI usage and audit. Use the administration header to ask about the current business page in the standalone workspace. Tool approvals are available in the workspace and chat drawer.

中文 — 在「AI 管理」查看模型、Agent、外部来源、知识库存及用量审计。后台页头可带当前业务页面语境进入独立工作台，工作台和会话抽屉均支持工具审批。[P09 使用说明](docs/temperate-agent-p09.md)

**Production deployment / 生产部署**

English — Set the runtime HTTPS API endpoint with `API_BASE_URL` and use the P10 deployment checks for login, streaming, and permissions.

中文 — 通过 `API_BASE_URL` 设置实际 HTTPS API 地址，按 P10 核对登录、流式响应和权限。[前端生产部署说明](docs/temperate-agent-p10.md)

React 19 + TypeScript + Vite frontend for the Temperate platform, built with Ant Design.

**Backend repository:** [kratos-template-for-all](https://github.com/wuyuetianjian/kratos-template-for-all.git)

> 中文文档请见 [README.zh.md](./README.zh.md)

---

## Table of Contents

- [Local Development](#local-development)
- [Configuration](#configuration)
- [Docker Deployment](#docker-deployment)
- [Configuration Reference](#configuration-reference)

---

## Local Development

```bash
npm install
npm run dev
```

The dev server starts at `http://localhost:5173`. The browser calls the backend directly using `VITE_API_BASE_URL` (no Vite proxy). Make sure the backend allows `http://localhost:5173` in `server.http.allowed_origins`.

**Dev environment variables** (`.env.development` / `.env`):

```env
# Direct backend API base URL
VITE_API_BASE_URL=http://localhost:8000
```

---

## Configuration

All runtime configuration is read through `src/config.ts`. Priority from highest to lowest:

| Priority | Source | Description |
|----------|--------|-------------|
| 1 | `window.__APP_CONFIG__` | Injected into `/config.js` at container startup by `docker/entrypoint.sh` |
| 2 | `VITE_*` build vars | Baked into the bundle at build time; used for local dev |
| 3 | Code defaults | Fallback values |

Fields exposed by `src/config.ts`:

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `apiBaseUrl` | `string` | `''` | Backend API base URL; set this to the backend public origin when the frontend does not proxy `/v1` |
| `appName` | `string` | `'Temperate'` | Application name shown in the UI |
| `defaultPageSize` | `number` | `20` | Default page size for list views (code constant) |

When frontend and backend use different domains, set `apiBaseUrl` to the
backend origin, for example `https://api.example.com`. The backend must allow
the frontend origin in `server.http.allowed_origins` and use the same backend
origin as `server.http.public_url` for SSO callbacks.

---

## Admin Pages

| Page | Path | Permission Required |
|------|------|---------------------|
| Data Intelligence Cockpit | `/` | (public; syncs live counts when authenticated) |
| Dashboard | `/admin` | (any authenticated user) |
| Users and Organizations | `/admin/users` | `ListUsers` |
| Roles | `/admin/roles` | `ListRoles` |
| Permissions | `/admin/permissions` | `ListPermissions` |
| SSO Providers | `/admin/sso` | `ListSSOProviders` |
| Online Sessions | `/admin/sessions` | `ListSessions` |
| Audit Logs | `/admin/audit-logs` | `ListAuditLogs` |
| System Settings | `/admin/settings` | `GetSystemSettings` |
| **Service Accounts** | `/admin/service-accounts` | `ListServiceAccounts` |
| Profile | `/admin/profile` | (any authenticated user) |

### Admin Workspace Experience

- **Responsive Shell & Quick Jump** — The admin sidebar persists collapse state on desktop and automatically converts to a slide-out drawer below `992px`. The header provides breadcrumbs, tooltips, a one-click link to the BI Cockpit (`/`), and a `⌘K` / `Ctrl+K` quick-jump command palette across all permitted pages.
- **Interactive Dashboard** — Displays clickable permission-guarded KPI cards (users, roles, permissions, active sessions), quick-action shortcuts, recent audit activity, and an account/security snapshot.
- **Refined Management Views** — Redesigned Users & Organizations workspace with a custom pixel-aligned `OrgTree` (hierarchy guide lines, cross-theme styling, live search with highlighting, expand/collapse all, subtree headcount with direct/total tooltips, disabled badges, hover `•••` & right-click menus, quick move-parent modal, 3-zone drag-and-drop org reparenting/reordering carrying all sub-units & members along, plus user-to-org drag-and-drop), a Selected Org hero card with clickable hierarchy breadcrumb, leader badge & sub-department drill-down chips, a **Members / Visual Org Chart** (`OrgChartView`) dual-view switcher with card drag-and-drop reparenting, zoom and collapsible branches, and multi-select batch move users to org; module-grouped searchable permission assignment with select-all/clear in Roles; search & module filtering in Permissions and Service Accounts; auto-refresh toggle and duration display in Online Sessions; bilingual dark-mode-safe diff popovers with copy support in Audit Logs; copyable callback URL and collapsible protocol reference in SSO; and sticky unsaved-change controls in System Settings.

### User Theme Presets

Profile includes an appearance panel with nine presets, each a faithful port of an
official Ant Design theme: Default, Dark, MUI-like, shadcn-like, Cartoon,
Illustration, Bootstrap tactile, Glass, and Geek. Every preset is an `antd-style`
hook under `src/theme/antd/` returning a full `ConfigProviderProps` — design tokens,
per-component overrides, and component-level `classNames` effects (e.g. Geek's neon
glow, MUI's uppercase + ripple buttons, Bootstrap's gradient buttons, Illustration's
hard drop-shadows). Glass is the only preset that keeps the wallpaper / translucency
/ blur material (`liquid-glass.css`). The default Glass preset combines animated
ambient light with translucent panels on login, admin and BI screens. Custom
wallpapers replace the animation. Reduced motion keeps the ambient light static.
All other presets
are styled entirely by their official antd theme. See `docs/theme-system.md`.

Users can additionally customize core tokens (primary / background / surface / text
/ border colors, radius, density, and light/dark/system mode). Official values are
the defaults; overrides apply only to tokens the user actually changed. Token-driven
presets reflect every override; a few deeply-customized presets (MUI, shadcn) hard-
code button color/radius in their effect classes, so those specific elements keep the
official look. Preset and tokens are stored through `/v1/auth/me/theme` and restored
from `/v1/auth/me` on the next login.

Administrators can set the global fallback preset, color mode, and core-token JSON
in **System Settings → Appearance**. It is stored in `system_settings` and applies
only to users without a saved personal theme preference. The system default theme
can be restored to the built-in default from the same settings panel.

### Authentication and User Management

The login page uses one username/password form for both local and LDAP users. The
backend checks the local user first, then falls back to LDAP if the local user is
missing or the password check fails. LDAP providers are not shown as separate
login buttons. OIDC and SAML providers are shown as redirect login buttons and
preserve the originally requested route after sign-in. Administrators with
system-settings permission can toggle `local_auth_enabled` on the SSO page
(persisted in `system_settings` and exposed via `/v1/sso/providers/public`); when
disabled, regular local password logins are rejected while administrators retain
emergency local login access.

The SSO provider page supports LDAP configuration testing before saving. The test
uses the values currently entered in the form plus the supplied test account; the
provider is saved only after a successful test. Administrators can also choose to
save without testing.

The Users page manages the organization tree and user membership together. The
left pane shows only the organization tree, with each node displaying only the
organization name and using the same row style as the sidebar navigation;
organization create-child, edit, and delete actions are available from each
node's right-click menu. Selecting an
organization filters the user table on the right; admins can switch between
direct members and members including child organizations. User rows can be
dragged directly onto an organization node to move the user into that
organization. The selected organization summary shows its root-to-current
hierarchy path as a `/`-separated breadcrumb, for example `cal / test1 / 111`. Organization selectors use tree-shaped
options and display organization names instead of raw ids. Local, LDAP, OIDC,
and SAML users all appear as organization members. Users without an explicit
organization are assigned to the protected root organization by the backend.
Users can manually expand and collapse organization levels from the tree
controls.
If the tree endpoint temporarily returns only the root, the page rebuilds the
hierarchy from the organization list so child organizations stay visible.
Organization editing includes a department leader selector, user editing
includes an optional direct manager selector, and the user table shows the
effective leader resolved by the backend.

The Users page shows each user's auth source as `SSO name (PROTOCOL)`, for
example `Keycloak (OIDC)`, `Corporate LDAP (LDAP)`, or `Local (LOCAL)`. Admins
can delete one auth source from a multi-source user directly from the source tag;
the backend rejects deleting the user's last remaining source. Admins can reset
local users' passwords; the server generates a random password and the frontend
displays it once in a copyable dialog. LDAP users' passwords are managed by LDAP
and are not reset from this page. User creation and editing include organization
selection plus organization-scoped role grants. Organizations with users in
themselves or any child organization cannot be deleted.

To grant a role to department members, select the department in **Users and
Organizations** and open **Department grants**. Choose a role and optionally
include subdepartments. The role applies to user and organization reads within
that scope. Transfers and revocations take effect on subsequent requests.
Configuring grants requires the corresponding global permissions.

Enable **Organization structure is managed externally** in **System Settings**
to make the entire organization tree read-only. Administrators can still browse
the tree and members and manage department grants.

The Online Sessions page shows each session's login source with the same
`SSO name (PROTOCOL)` format. Existing sessions created before this field was
added may show an empty value until the user logs in again.

Disabled users and authenticated users without enough permissions are sent to the
Forbidden page. Disabled accounts show a specific disabled-account message; other
authorization failures show a permission-denied message.

### Service Accounts Page

The Service Accounts page lets administrators create and manage machine/service
identities that can call the backend API directly using long-lived tokens.

**Key features:**

- **Create** — Enter a name, optional description, validity period (days, 0 =
  never expires), and assigned roles. The generated token is displayed once in a
  modal dialog with copy support.
- **Token display modal** — Shows the full token and ready-to-use code snippets
  for Java, Go, Rust, and Python.
- **Edit** — Update description, enable/disable the account, and change role
  assignments.
- **Regenerate token** — Rotate the token immediately (old token is invalidated).
  The new token is displayed in the same modal with code templates.
- **Delete** — Permanently removes the service account and invalidates its token.

All create, regenerate, and delete actions are recorded in the audit log.

---

## Docker Deployment

### Build the image

```bash
docker build -t temperate-web .
```

Build stages:
1. **Node 22 Alpine** — installs dependencies and runs `npm run build`
2. **Nginx 1.27 Alpine** — serves the static output; `docker/entrypoint.sh` generates `/config.js` and the Nginx config from environment variables at container startup

### Run the container

```bash
docker run -d \
  -p 80:80 \
  -e API_BASE_URL=http://localhost:8000 \
  -e APP_NAME=Temperate \
  temperate-web
```

### Docker Compose

```yaml
services:
  web:
    image: temperate-web
    ports:
      - "80:80"
    environment:
      API_BASE_URL: https://api.example.com
      APP_NAME: Temperate
    depends_on:
      - backend

  backend:
    image: temperate-backend   # see backend repo
    ports:
      - "8000:8000"
```

---

## Configuration Reference

### Container environment variables

All configuration is injected via environment variables — no image rebuild needed. Nginx serves static SPA assets only (no reverse proxy).

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `API_BASE_URL` | Yes | `''` (empty) | Public backend API base URL called directly by the browser (Axios, WebSocket, SSO) |
| `BACKEND_URL` | No | `''` (empty) | Legacy fallback alias for `API_BASE_URL` if `API_BASE_URL` is unset |
| `APP_NAME` | No | `Temperate` | Application name displayed in the UI |

### Local dev environment variables (`.env.development` / `.env`)

| Variable | Description |
|----------|-------------|
| `VITE_API_BASE_URL` | Direct backend API base URL (e.g. `http://localhost:8000`) |
| `VITE_APP_NAME` | App name override for local development (optional) |

### Related files

| File | Description |
|------|-------------|
| `src/config.ts` | Central config entry point — all modules read configuration from here |
| `docker/entrypoint.sh` | Container startup script: generates `config.js` and renders the Nginx template |
| `docker/nginx.conf.template` | Nginx config template; `${BACKEND_URL}` is substituted at startup |
| `vite.config.ts` | Vite config including dev proxy rules |
| `.env` | Local dev environment variables (not committed) |

---

## Two-Factor Authentication (2FA)

The platform supports TOTP-based 2FA (Google Authenticator, Microsoft Authenticator, Authy, etc.).

**Admin controls:**
- Enable/disable the 2FA feature system-wide in **System Settings → Two-Factor Authentication**.
- When the global switch is ON, users with a bound authenticator will be prompted for a verification code on login.
- Admins can force-reset a user's 2FA from the Users page (no TOTP code required).

**User controls:**
- Users can enable 2FA from **Profile → Two-Factor Authentication** when the global switch is on.
- Disabling their own 2FA requires entering the current TOTP code.

**Login flow with 2FA enabled:**
1. Username + password → server returns `requires_2fa: true` + `pre_auth_token`.
2. Frontend shows a 6-digit TOTP input.
3. User submits the code → `/v1/auth/verify-totp` → receives the session token.

LDAP uses the same username/password form as local login. The frontend submits
to `/v1/auth/login`; the backend checks the local user first, then falls back to
the enabled LDAP provider if the local user is missing or the local password
check fails. LDAP providers are not rendered as separate SSO login buttons.

OIDC and SAML providers render as redirect login buttons and open
`/v1/sso/login/{id}`. The SSO admin page (`/admin/sso`) renders per-type config
fields; for SAML 2.0 these include IdP Entity ID, IdP SSO URL, IdP Certificate,
SP Entity ID, and the optional SP key/certificate used when the IdP requires
signed requests. A *Generate SP Certificate* button creates a self-signed SP key
pair (via `POST /v1/sso/saml/keypair`) and fills the key/certificate fields.
Config field labels mirror the Keycloak field names. Provider setup and IdP
(Keycloak) configuration are documented in the backend `docs/sso-saml-design.md`.

Logout of an SSO session also terminates the IdP session: the logout call
returns an `sso_logout_url` and the app redirects the browser there (OIDC
end-session / SAML single logout) before returning to the login page. The users
table shows the SSO-captured **email** column.

---

## Scripts

```bash
npm run dev      # Start dev server with HMR
npm run build    # Type-check + Vite production build (output in dist/)
npm run preview  # Locally preview the production build
npm run lint     # Run ESLint
```

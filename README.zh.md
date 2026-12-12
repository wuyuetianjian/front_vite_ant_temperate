# Temperate — 前端

## 中文 · 新增管理页面的约束

- 先在 `docs/` 写需求和验收场景。复用 Ant Design、全局 `ConfigProvider`、现有国际化、权限路由和 `src/api/client.ts`。业务请求放在 API 层，页面负责字段和操作。复用已有表单、确认弹窗和错误处理，只有重复的业务行为才新增公共组件。
- 用户、角色、权限、服务账号、会话、审计、AI 用量中的偏移分页表格共用 `src/components/ListTable.tsx` 和 `src/hooks/useListPagination.ts`。传入稳定的 `useCallback`，向 API 透传 `signal`、`page_size` 和 `page_token`。页长取自 `src/config.ts`。禁止在页面重新计算偏移量、重复设置分页样式或用当前页数据代替全量筛选。
- 筛选变更时回到第一页，服务端按过滤后的总数分页。角色和服务账号传 `search`，权限传 `search` 和 `module`，审计传 `category=login|admin`。空数组和总数可能被 protobuf 省略。刷新要忽略过期响应，删除末页最后一项要回退。游标分页按各自协议处理，少量本地数据可关闭分页。
- 角色和权限选项复用 `src/api/options.ts`。批量请求每次最多 100 条，完整加载后才允许全选或覆盖授权。失败时显式提示。新增高基数选择器优先远程搜索。不要把 64 位 ID 强制转成可能丢精度的数字。前端权限仅控制展示，服务端必须独立校验范围。
- 配置由部署注入，不把密钥打入浏览器。新增页面至少验证空数据、多页、加载失败、筛选重置和未授权状态。提交前运行 `npm run check` 和 `npm run test:browser`。发布顺序为后端、前端，回滚顺序相反。



AI 工作台和悬浮助手按 Markdown 排版展示助手的流式和历史回复。[对话助手说明](docs/temperate-agent-p03.md)

在「用户管理」设置个人每日 Agent Token 总额度。留空时继承 AI 设置的默认值。[Agent 运行说明](docs/temperate-agent-p07.md)

请求超过 Token 预算或并发上限时，AI 助手会显示额度提示。

连接 Ollama 时，在模型中心 Provider 下拉框选择「OpenAI 兼容」。使用回环地址时，先在 AI 设置配置隔离端点，再验证模型连接并重新审批。[模型管理说明](docs/temperate-agent-p02.md)

网页搜索设置提供 Brave 密钥入口，可从本地来源选择对应数据集，测试并保存后热加载生效。Agent 表单会指出网页搜索需要绑定的来源和数据集。目录为空时，可在「外部来源」登记，再回到表单重新加载。绑定和审批流程见 [网页搜索说明](docs/temperate-agent-web-search.md)。

有模型中心权限的用户可在 `/admin/models` 管理模型配置、审批、默认模型和凭据，并发起能力检测。[P02 模型管理](docs/temperate-agent-p02.md)

服务启用对话后，有权限的用户可通过悬浮助手使用多轮对话、切换模型、查看历史和停止生成。[P03 对话助手](docs/temperate-agent-p03.md)

有设置权限的管理员可在 `/admin/ai-settings` 配置 AI 总开关、模型出站、对话、授权和入库。后端校验、保存并热加载设置，页面显示待生效状态。[AI 设置](docs/temperate-agent-ai-settings.md)

权限允许时，可在「AI 设置」配置 Qdrant、模型 Profile 与可索引的数据集，并管理索引重建。[P06 设置](docs/temperate-agent-p06.md)

在 Agent 配置中可按名称选择已批准的 LLM，从来源中选择数据集，并绑定已注册工具。对话支持选择 Agent、审核工具调用和查看授权引用。[P07 使用说明](docs/temperate-agent-p07.md)

在「AI 设置」可管理外部来源、身份绑定和同步进度。[P08 设置](docs/temperate-agent-p08.md)

基于 React 19 + TypeScript + Vite 构建，使用 Ant Design 组件库的 Temperate 平台前端。

**配套后端仓库：** [kratos-template-for-all](https://github.com/wuyuetianjian/kratos-template-for-all.git)

> English documentation: [README.md](./README.md)

---

## 目录

- [本地开发](#本地开发)
- [配置说明](#配置说明)
- [Docker 部署](#docker-部署)
- [配置参考](#配置参考)

---

## 本地开发

```bash
npm install
npm run dev
```

开发服务器默认启动在 `http://localhost:5173`。浏览器通过 `VITE_API_BASE_URL` 直接调用后端接口（不经过 Vite 代理），需确保后端 `server.http.allowed_origins` 放行 `http://localhost:5173`。

**开发环境变量**（`.env.development` / `.env`）：

```env
# 后端直连 API 地址
VITE_API_BASE_URL=http://localhost:8000
```

---

## 配置说明

所有运行时配置通过 `src/config.ts` 统一读取，优先级由高到低：

| 优先级 | 来源 | 说明 |
|--------|------|------|
| 1 | `window.__APP_CONFIG__` | 容器启动时由 `docker/entrypoint.sh` 注入到 `/config.js` |
| 2 | `VITE_*` 构建变量 | `npm run build` 时烧入 bundle，用于本地开发 |
| 3 | 代码默认值 | 兜底值 |

`src/config.ts` 暴露的字段：

| 字段 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `apiBaseUrl` | `string` | `''` | 后端 API 基础地址；前端不代理 `/v1` 时设置为后端公开 origin |
| `appName` | `string` | `'Temperate'` | 应用名称 |
| `defaultPageSize` | `number` | `20` | 列表分页大小（仅代码常量） |

当前后端使用不同域名时，把 `apiBaseUrl` 设置为后端 origin，例如
`https://api.example.com`。后端需要在 `server.http.allowed_origins` 中放行前端
origin，并把 `server.http.public_url` 设置为同一个后端公开 origin，供 SSO 回调使用。

---

## 管理页面

| 页面 | 路径 | 所需权限 |
|------|------|----------|
| 数据智能驾驶舱 | `/` | （公开访问；已登录且有权限时自动同步实时统计） |
| 仪表盘 | `/admin` | （任意已登录用户） |
| 用户与组织管理 | `/admin/users` | `ListUsers` |
| 角色管理 | `/admin/roles` | `ListRoles` |
| 权限管理 | `/admin/permissions` | `ListPermissions` |
| SSO 认证 | `/admin/sso` | `ListSSOProviders` |
| 在线会话 | `/admin/sessions` | `ListSessions` |
| 审计日志 | `/admin/audit-logs` | `ListAuditLogs` |
| 系统设置 | `/admin/settings` | `GetSystemSettings` |
| **服务账号** | `/admin/service-accounts` | `ListServiceAccounts` |
| 个人设置 | `/admin/profile` | （任意已登录用户） |

### 后台工作区交互体验

- **响应式壳层与快速跳转** — 桌面端侧边栏自动记忆折叠状态，`< 992px` 自动切换为抽屉式导航；顶栏提供当前页面面包屑、操作提示、一键返回驾驶舱（`/`）及 `⌘K` / `Ctrl+K` 快捷命令面板。
- **交互式仪表盘** — 按权限展示可点击跳转的指标卡片（用户、角色、权限、在线会话）、快捷功能入口、近期审计动态与当前账号安全概览。
- **精细化管理页体验** — 全新设计的用户与组织架构工作台：自研全主题适配的 `OrgTree` 组织树（层级引导竖线、实时搜索与命中高亮、一键展开/收起、子树含下级总人数胶囊与直属/总计提示、禁用态标识、悬停 `•••` 与右键双入口、快速调整上级组织弹窗、三段式组织拖拉调级与同级排序且成员与子部门自动随迁，以及成员拖入组织）、带可点击面包屑/部门负责人/下级部门快捷下钻胶囊的组织概览卡、**成员列表 / 可视化组织架构图（`OrgChartView`，支持部门卡片拖拉调级、缩放与分支折叠）**双视图切换以及多选成员批量调整组织；角色与权限页支持搜索、模块筛选与按模块分组/全选清空的权限分配；在线会话页支持自动刷新开关与在线时长显示；审计日志全面双语化并提供暗色安全、支持复制的点击式变更对比浮层；SSO 页支持回调地址一键复制与可折叠协议参考；系统设置页提供底部悬浮保存栏与未保存变更提醒。

### 用户主题预设

个人设置页包含外观主题面板，提供九个预设，每个都忠实移植一套 Ant Design
官方主题：默认、暗黑、类 MUI、类 shadcn、卡通、插画、类 Bootstrap 拟物化、
玻璃和极客。每个预设都是 `src/theme/antd/` 下的一个 `antd-style` hook，返回完整
`ConfigProviderProps`——设计令牌、组件级覆盖，以及组件级 `classNames` 特效
（如极客的霓虹描边、MUI 的大写字母 + 点击涟漪按钮、Bootstrap 的渐变按钮、
插画的硬阴影）。只有玻璃预设保留壁纸/透明/毛玻璃材质（`liquid-glass.css`，已
作用域到玻璃预设），其余预设完全由各自的官方主题渲染。详见
`docs/theme-system.md`。

用户还可自定义核心令牌（主色/背景/表面/文字/边框颜色、圆角、密度和亮/暗/跟随
系统模式）。官方配色为默认值，仅覆盖用户实际改动的令牌。令牌驱动的预设会反映
全部自定义；少数深度定制预设（MUI、shadcn）在特效类中硬编码了按钮配色/圆角以
还原官方观感，故这些具体元素保持官方样式。预设与令牌通过 `/v1/auth/me/theme`
保存，并在下次登录时从 `/v1/auth/me` 自动恢复。管理员可在“系统设置 → 外观”中
设置全局默认预设、色彩模式和核心令牌 JSON，配置保存至 `system_settings`，只作用
于尚未保存个人主题偏好的用户。系统默认主题也可在同一面板中恢复为内置默认配置。

### 认证与用户管理

登录页对本地用户和 LDAP 用户复用同一个用户名/密码表单。后端会先认证本地用户；
当本地用户不存在或本地密码校验失败时，再回退到 LDAP。LDAP provider 不会作为
单独的登录按钮显示；OIDC 和 SAML provider 会作为跳转登录按钮显示，并在登录完成后回跳原目标路由。拥有系统设置权限的管理员可在 SSO 页面切换“本地认证”开关（持久化到后端 `system_settings` 并通过 `/v1/sso/providers/public` 下发）；关闭后普通本地密码登录会被拒绝，管理员仍可通过应急入口登录。

SSO provider 页面支持在保存 LDAP 配置前进行账号测试。测试会使用当前表单中输入
的配置和测试账号密码；测试通过后才能保存。管理员也可以选择“不测试直接保存”。

用户管理页同时管理组织树和用户归属。左侧只显示组织树，每个节点只展示组织名称，
并使用与侧边导航一致的行样式；组织节点的新建子组织、编辑和删除都通过右键菜单完成。选中组织后，右侧用户表按该组织筛选，并可切换
“仅本级 / 含下级”。用户表行可直接拖到组织节点上，以把用户移动到对应组织。
选中组织摘要会以 `/` 分隔的面包屑显示从根组织到当前组织的层级，例如 `cal / test1 / 111`。组织选择控件使用树形选项，
并显示组织名称而不是原始 ID。本地、LDAP、OIDC 和 SAML 用户都会作为组织成员展示；
未显式指定组织的用户由后端归属到受保护的根组织。用户可以通过组织树控件手动展开和折叠层级。如果树接口临时只返回根组织，
页面会从组织列表重建层级，保证下级组织仍然可见。
组织编辑支持设置部门负责人，用户编辑支持单独设置直属上级；用户表会展示后端解析后的最终上级领导。

用户管理页会把用户来源显示为 `SSO 名称 (协议)`，例如 `Keycloak (OIDC)`、
`Corporate LDAP (LDAP)` 或 `Local (LOCAL)`。管理员可以直接从来源标签删除
多来源用户的单个认证来源；后端会拒绝删除用户最后一个来源。管理员可以重置
本地用户密码；后端生成随机密码，前端只在弹窗中展示一次并支持复制。LDAP
用户密码由 LDAP 管理，不会在用户管理页重置。用户新建和编辑支持选择所属组织，
并配置“用户 + 角色 + 组织范围”的层级授权。组织自身或任一下级组织仍有用户时，
不允许删除该组织。

在**用户与组织管理**中选择部门，打开**部门授权**，即可授予角色并选择是否包含下级部门。
部门成员获得范围内的用户和组织读取权限，人员调动或撤销授权在后续请求中生效。
配置授权需要相应的全局权限。

在**系统设置**中启用**组织架构由外部系统管理**，整棵组织树和人员归属调整即锁定。
仍可浏览组织、查看成员和配置部门授权。

在线会话页会用同样的 `SSO 名称 (协议)` 格式显示每个会话的登录来源。该字段
上线前已存在的会话可能显示为空，需要用户重新登录后才会写入。

被禁用用户和权限不足的已登录用户会进入 Forbidden 页面。被禁用账号显示专门的
账号禁用提示；其他授权失败显示权限不足提示。

### 服务账号页面

服务账号页面允许管理员创建和管理机器/服务身份，使其可以使用长期有效的
Token 直接调用后端 API。

**主要功能：**

- **新建** — 填写名称、描述（可选）、有效期（天，0 = 永不过期）和绑定角色。
  生成的 Token 在弹窗中展示一次，支持一键复制。
- **Token 展示弹窗** — 显示完整 Token，并提供 Java、Go、Rust、Python
  四种语言的使用代码模板。
- **编辑** — 修改描述、启用/禁用账号、更改角色绑定。
- **重新生成 Token** — 立即轮换 Token（原 Token 即时失效），
  新 Token 同样在弹窗中展示并附带代码模板。
- **删除** — 永久删除服务账号并使其 Token 失效。

所有创建、重新生成和删除操作均会记录至审计日志。

---

## Docker 部署

后台「AI 管理 → AI 设置 → 配置说明」可查看模块依赖、部署参数和恢复模式。外部配置和模型连接先用「测试配置」验证，再确认保存。生产环境的 HTTPS API 地址、跨域配置和回滚步骤见 [P10 前端生产部署](docs/temperate-agent-p10.md)。

### 构建镜像

```bash
docker build -t temperate-web .
```

构建过程：
1. **Node 22 Alpine** — 安装依赖并执行 `npm run build`
2. **Nginx 1.27 Alpine** — 提供静态产物；`docker/entrypoint.sh` 在容器启动时根据环境变量生成 `/config.js` 和 Nginx 配置

### 运行容器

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
    image: temperate-backend   # 见后端仓库
    ports:
      - "8000:8000"
```

---

## 配置参考

### 容器环境变量

所有配置均通过环境变量注入，无需重新构建镜像。Nginx 仅托管静态 SPA 资源，不反向代理后端接口。

| 变量 | 必填 | 默认值 | 说明 |
|------|------|--------|------|
| `API_BASE_URL` | 是 | `''`（空） | 浏览器直连的后端公开 API 地址（用于 Axios、WebSocket 与 SSO） |
| `BACKEND_URL` | 否 | `''`（空） | 兼容别名：未设置 `API_BASE_URL` 时自动回退读取 |
| `APP_NAME` | 否 | `Temperate` | 显示在页面标题和品牌处的应用名称 |

### 本地开发环境变量（`.env.development` / `.env`）

| 变量 | 说明 |
|------|------|
| `VITE_API_BASE_URL` | 后端直连 API 地址（例如 `http://localhost:8000`） |
| `VITE_APP_NAME` | 本地开发时的应用名称（可选） |

### 相关文件

| 文件 | 说明 |
|------|------|
| `src/config.ts` | 统一配置入口，所有模块通过此文件读取配置 |
| `docker/entrypoint.sh` | 容器启动脚本：生成 `config.js` + 渲染 Nginx 模板 |
| `docker/nginx.conf.template` | Nginx 配置模板，`${BACKEND_URL}` 在启动时替换 |
| `vite.config.ts` | Vite 配置，包含开发代理规则 |
| `.env` | 本地开发环境变量（不提交） |

---

## 双因素认证（2FA）

系统支持基于 TOTP 的双因素认证（兼容 Google Authenticator、Microsoft Authenticator、Authy 等）。

**管理员控制：**
- 在 **系统设置 → 双因素认证** 中全局启用或禁用 2FA 功能。
- 全局开关开启后，已绑定验证器的用户登录时将被要求输入验证码。
- 管理员可在用户管理页对任意用户一键重置 2FA（无需验证码）。

**用户自助：**
- 全局开关开启时，用户可在 **个人设置 → 双因素认证** 中自行绑定/关闭 2FA。
- 用户自行关闭 2FA 需输入当前绑定的 TOTP 验证码进行确认。

**启用 2FA 后的登录流程：**
1. 输入用户名 + 密码 → 服务端返回 `requires_2fa: true` 及 `pre_auth_token`。
2. 前端展示 6 位验证码输入框。
3. 用户提交验证码 → 调用 `/v1/auth/verify-totp` → 获得完整会话 Token。

LDAP 复用同一个用户名/密码登录表单。前端统一提交到 `/v1/auth/login`；
后端先校验本地用户和密码，本地用户不存在或本地密码校验失败时，再尝试启用的
LDAP 认证，并在成功后同步本地用户。LDAP 不会在登录页渲染为单独的 SSO 登录按钮。

OIDC 与 SAML provider 会作为跳转登录按钮渲染，点击后打开 `/v1/sso/login/{id}`。
SSO 管理页（`/admin/sso`）按协议类型渲染配置字段；SAML 2.0 包含 IdP Entity ID、
IdP SSO URL、IdP Certificate、SP Entity ID，以及当 IdP 要求签名时使用的 SP
私钥/证书。「生成 SP 证书」按钮会调用 `POST /v1/sso/saml/keypair` 生成自签名
SP 密钥对并自动填入。配置字段标签与 Keycloak 字段名一致。provider 配置与
IdP（Keycloak）设置见后端 `docs/sso-saml-design.md`。

退出 SSO 会话会同时注销 IdP 会话：登出接口返回 `sso_logout_url`，前端把浏览器
跳转过去（OIDC end-session / SAML 单点登出）后再回到登录页。用户列表新增展示
SSO 采集到的**邮箱**列。

---

## 构建命令

```bash
npm run dev      # 启动开发服务器（HMR）
npm run build    # TypeScript 检查 + Vite 生产构建，产物在 dist/
npm run preview  # 本地预览生产构建
npm run lint     # ESLint 检查
```

# 前端问题修复与优化记录 / Frontend Fix Log

> 后续所有前端缺陷修复与交互优化均统一追加记录于此文档。

---

## 2026-11-29

### 0. 修复全局吸顶顶栏 / 侧栏 / 悬浮层透明透底（滚动穿透）问题
- **现象**：在后台各页面（如管理 → 用户管理）向下滚动页面时，顶部导航栏完全透明，且顶栏上方与两侧存在 `8px` / `16px` 镂空缝隙，下层滚动内容会透过顶栏与缝隙直接显示出来导致视觉重叠；此外玻璃主题下弹窗、下拉菜单、气泡浮层与底部吸底保存栏也存在透明度过高导致底层文字透出的问题。
- **根因**：
  1. `AdminLayout.tsx` 中 `<Header>` 与 `<Sider>` 内联写了 `background: 'transparent'`，直接覆盖了 `.glass` 的背景变量，在全部 8 套实体主题（`--glass-blur: 0px`）中变成 100% 透明；同时 `<Header>` 的 `top: 8; margin: '8px 16px 0'` 在顶栏上方和左右留下穿透缝隙。
  2. `liquid-glass.css` 中 `--glass-bg` 仅 18%（浅色）/ 28%（暗色）不透明度，被直接复用于 Modal、Drawer、Dropdown、Select、DatePicker、Popover 等覆盖层。
  3. `SettingsPage` 的 `.admin-sticky-bar` 设置了 `bottom: 12px`，底部同样留有穿透缝隙。
- **修复**：
  - `AdminLayout.tsx` 与 `admin-workspace.css`：移除 `<Header>` 与 `<Sider>` 的内联 `background: 'transparent'`；顶栏改为紧贴 `top: 0` 全宽吸顶（`.admin-header`，消除顶/侧缝隙），实体主题使用不透明容器色 `var(--ant-color-bg-container)`，玻璃主题使用高可读性磨砂令牌 `--glass-bg-elevated`（浅色 86% / 暗色 88% + `blur(28px)`）；侧边栏 `.admin-sider` 与底部头像区 `.admin-user-dock` 统一表面色。
  - `liquid-glass.css` 与 `glass-overrides.css`：新增 `--glass-bg-elevated` 并应用于全部弹窗、抽屉、下拉菜单、选择器、日期面板与气泡浮层；适度提升玻璃卡片基础不透明度避免底层穿透。
  - `admin-workspace.css`：`.admin-sticky-bar` 改为紧贴 `bottom: 0` 吸底并采用不透明/高磨砂背景；桌面端 `.org-pane` 设为 `position: sticky; top: 72px` 紧跟顶栏下方，滚动成员表时组织树稳定停留且无重叠。
- **涉及文件**：`src/pages/admin/AdminLayout.tsx`、`src/styles/admin-workspace.css`、`src/styles/liquid-glass.css`、`src/styles/glass-overrides.css`
- **验证**：`npm run lint`、`npm run build` 通过。

### 1. 组织架构偶发显示不全（需刷新才展示）双保险修复
- **现象**：组织架构树有时缺失部分下级（尤其是 2~3 级及更深层）组织，需反复刷新页面才完整显示。
- **根因**：
  1. 后端 `buildOrganizationTree` 存在 Go `map` 随机遍历顺序 + 按值拷贝（`*unit`）导致下级节点随机丢失的问题（详见 `back_temperate/docs/FIXLOG.md`）。
  2. 前端原有兜底逻辑仅在树仅返回根节点且无任何子节点时触发，无法识别“返回了二级但缺失三级”的不完整树。
- **修复**：
  - 改造 `loadOrganizationTreeData()`，并发校验树节点总数与平铺列表 `total`，一旦检测到缺失自动从分页平铺列表全量重建完整树，并统一按 `sort_order ASC, id ASC` 排序。
- **涉及文件**：`src/pages/admin/UsersPage.tsx`、`docs/2026-11-29-organization-ux-optimization.md`
- **验证**：`npm run lint`、`npm run build` 通过。

### 2. 移除前端代理，改为前端直连后端
- **现象**：本地开发走 Vite `server.proxy`、容器走 Nginx `proxy_pass` 代理 `/v1` 与 `/health`；服务账号代码示例基准地址误用 `window.location.origin`。
- **修复**：
  - `.env.development` 启用 `VITE_API_BASE_URL=http://localhost:8000`；`vite.config.ts` 移除 `server.proxy`。
  - `docker/nginx.conf.template` 移除 `/v1/ws`、`/v1/`、`/health` 代理块，仅托管静态 SPA；`docker/entrypoint.sh` 将 `API_BASE_URL`（兼容回退 `BACKEND_URL`）注入 `/config.js`。
  - `src/config.ts` 修正空字符串回退逻辑；`ServiceAccountsPage` 代码模板改为 `apiOrigin()`。
- **涉及文件**：`.env.development`、`vite.config.ts`、`src/config.ts`、`src/pages/admin/ServiceAccountsPage.tsx`、`docker/nginx.conf.template`、`docker/entrypoint.sh`、`README.md`、`README.zh.md`
- **验证**：`npm run lint`、`npm run build` 通过；已核对后端 `allowed_origins` 放行 `http://localhost:5173`。

### 3. 组织架构重新设计与拖拉调整（成员自动随迁）
- **现象**：
  - `glass-overrides.css` 中的 `.temperate-org-tree` 规则与 Ant Design `<Tree>` 内部结构冲突，导致深层节点徽章/操作被挤压裁切、箭头行高错位、非玻璃主题无样式。
  - 父部门人数仅展示直属人数（常显示为 `0`），缺乏整体组织架构图视角与拖拉调级/排序能力。
- **修复**：
  - 移除 `glass-overrides.css` 冲突样式，新增自研全主题组织树组件 `src/components/OrgTree.tsx` 与可视化架构图组件 `src/components/OrgChartView.tsx`。
  - 前端递归计算子树含下级总人数（悬停显示直属/总计）；右侧新增「成员列表 / 组织架构图」双视图、可点击层级面包屑、部门负责人卡片、下级部门快捷下钻胶囊与成员多选批量调整组织。
  - 支持组织树三段式拖放（上缘/中部/下缘：调级与同级 `sort_order` 持久化）及架构图卡片拖放调级，实时防环路/禁移入禁用父级；移动组织后其全部子部门与成员自动随迁，并同步刷新组织树、成员表与上级领导。
- **涉及文件**：`src/components/OrgTree.tsx`、`src/components/OrgChartView.tsx`、`src/pages/admin/UsersPage.tsx`、`src/styles/admin-workspace.css`、`src/styles/glass-overrides.css`、`src/i18n/locales/zh.ts`、`src/i18n/locales/en.ts`
- **验证**：`npm run lint`、`npm run build` 通过。

### 4. 后台管理工作区页面与交互综合优化
- **修复与优化**：
  - **壳层（`AdminLayout`）**：`< 992px` 自动切换为抽屉式侧栏、桌面端折叠状态持久化、顶栏面包屑、`⌘K` / `Ctrl+K` 快捷跳转面板、一键返回驾驶舱与图标 Tooltip。
  - **仪表盘（`DashboardPage`）**：新增在线会话 KPI、卡片点击跳转、快捷入口、近期审计动态与当前账号安全概览。
  - **角色 & 权限（`RolesPage` / `PermissionsPage`）**：补齐搜索、模块筛选与刷新；角色权限分配支持按模块分组检索、一键全选/清空、实时已选计数及点击权限数直达。
  - **在线会话（`SessionsPage`）**：新增自动刷新暂停/恢复、更新时间、在线时长与当前登录账号提示。
  - **审计日志（`AuditLogsPage` / `AuditDetailModal`）**：全面双语化，暗黑模式安全 Diff 样式，点击展开并支持一键复制，筛选下拉即时生效。
  - **SSO / 服务账号 / 设置 / 个人设置**：SSO 回调地址一键复制、协议参考可折叠；修复服务账号 Token 复制按钮误显示“确认”的 Bug 并补齐过期标签；系统设置页新增未保存提醒与悬浮保存栏；修复主题色选项重复 `#f8fafc` key 警告并全面迁移 Ant Design 6 废弃属性；`ErrorBoundary` 双语化。
- **涉及文件**：`src/pages/admin/*.tsx`、`src/components/AuditDetailModal.tsx`、`src/components/ChangePasswordModal.tsx`、`src/components/ErrorBoundary.tsx`、`src/components/ThemePresetPanel.tsx`、`src/styles/admin-workspace.css`
- **验证**：`npm run lint`、`npm run build` 通过。

---

## 2026-11-28

### 5. 首页驾驶舱（`/`）与登录页（`/login`）交互与响应式修复
- **现象**：
  - 首页驾驶舱固定 `100vw × 100vh` 在中窄屏裁切与文字重叠、全页无图表交互、浅色主题覆盖导致“请登录”按钮对比度极低、`<Link>` 嵌套 `<Button>` 无效结构、硬编码中文、StrictMode 下实时事件流出现重复 key。
  - 登录页 `.form-panel` 缺少 `flex-direction: column`，导致 `<= 900px` 视口下品牌标与登录卡片水平重叠。
- **修复**：
  - 重构 `BiDashboardPage` 及独立响应式样式 `src/styles/bi-dashboard.css`，补齐时间维度切换、实时刷新暂停/恢复、双语切换、全屏切换、全图表悬浮/点击联动、事件流级别筛选与详情展开，修复 StrictMode 状态更新副作用导致的重复 key 与平板端网格空洞。
  - 修复登录页 `.form-panel` 纵向布局，优化校验提示间距，新增右上角返回驾驶舱与语言切换工具栏。
- **涉及文件**：`src/pages/BiDashboardPage.tsx`、`src/styles/bi-dashboard.css`、`src/pages/LoginPage.tsx`、`src/App.css`、`src/i18n/locales/zh.ts`、`src/i18n/locales/en.ts`
- **验证**：`npm run lint`、`npm run build` 及桌面/平板/移动三端浏览器实机复测全部通过。

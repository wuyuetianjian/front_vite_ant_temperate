# 后台管理页面与交互优化 / Admin Workspace UX & Interaction Optimization

## 背景与检查发现 / Audit Findings

对 `front_temperate` 全部后台管理页面（`/admin/*`）与公共组件进行全面审查后，识别出以下影响使用体验的核心问题：

1. **整体壳层（`AdminLayout`）**
   - 侧边栏始终固定占用 220px，平板/移动端（`< 992px`）未自动转为抽屉导航，导致内容区被严重挤压。
   - 顶栏缺少当前页面面包屑、快捷键快速跳转（`⌘K` / `Ctrl+K`）与图标按钮提示（Tooltip）；侧边栏折叠状态未持久化。
2. **后台仪表盘（`DashboardPage`）**
   - 仅有 3 张静态数字卡片，缺少在线会话统计、快捷功能入口、近期审计动态、账户安全概览与一键刷新。
3. **用户与组织管理（`UsersPage`）**
   - 左右分栏在窄屏下未自适应堆叠；拖拽用户行至组织树节点时缺少目标高亮反馈；重置密码按钮共用单一 `resetSubmitting` 导致所有行同时显示加载态；操作图标缺少 Tooltip；静态 `message`/`Modal.confirm` 未跟随暗色及自定义主题。
4. **角色与权限管理（`RolesPage` / `PermissionsPage`）**
   - 缺少搜索框、模块筛选与刷新按钮；角色分配权限的平铺多选框未按模块分组、无法按标签检索，也不支持一键全选/清空。
5. **在线会话与审计日志（`SessionsPage` / `AuditLogsPage` / `AuditDetailModal`）**
   - 在线会话页缺少自动刷新开关、最近更新时间及在线时长提示。
   - 审计日志操作/资源标签与详情弹窗硬编码中文，不支持中英文切换；差异对比表硬编码亮色背景（`#fafafa` / `#fff1f0` / `#f6ffed`），在暗色主题下可读性差；悬浮触发的详情浮层难以复制内容且对触屏不友好。
6. **SSO、服务账号、系统设置与个人设置**
   - SSO 页回调地址未提供一键复制，底部协议参考卡片过长未折叠；服务账号 Token 弹窗的复制按钮误显示为“确认”而非“复制”，且缺少搜索与过期状态提示。
   - 系统设置与主题面板颜色预设中存在重复色值 `#f8fafc` 引发 React 重复 key 警告，且设置页缺少未保存变更提示与重置；`ProfilePage` 与多处 `Modal` 仍使用 Ant Design 6 已废弃属性（`bordered`、`labelStyle`、`destroyOnClose`）。

## 优化内容 / Optimization Scope

1. **后台统一工作区体验**：新增 `src/styles/admin-workspace.css`，统一页头、工具栏、卡片交互与窄屏响应规则；全面升级为 Ant Design 6 推荐属性与 `App.useApp()` 主题感知反馈。
2. **壳层与导航升级**：`AdminLayout` 支持 `< 992px` 抽屉式侧栏、折叠状态本地记忆、顶栏面包屑、快捷命令面板（`⌘K` / `Ctrl+K`）、返回驾驶舱入口及完善 Tooltip。
3. **仪表盘升级**：`DashboardPage` 补齐在线会话 KPI、可点击卡片跳转、权限感知快捷入口、近期审计动态与账户安全卡片。
4. **核心管理页交互增强**：
   - `UsersPage`：保留组织树既有交互规范的前提下，新增拖拽目标节点高亮、单行精准 loading、窄屏自适应堆叠与操作按钮 Tooltip。
   - `RolesPage` / `PermissionsPage`：补齐搜索、模块筛选、刷新，角色权限分配升级为按模块分组可检索选择器并支持全选/清空，点击权限数徽章直达分配弹窗。
   - `SessionsPage`：增加自动刷新开关、最近刷新时间、在线时长显示与当前登录用户提示。
   - `AuditLogsPage` & `AuditDetailModal`：全量双语化，暗色安全语义化 Diff 表格，支持点击展开并一键复制详情，筛选下拉即时生效。
   - `SSOPage`：回调地址支持一键复制，协议字段参考收入可折叠面板，补齐刷新与 Tooltip。
   - `ServiceAccountsPage`：修复复制按钮文案错误，补齐搜索、刷新与过期状态标识。
   - `SettingsPage` / `ProfilePage` / `ThemePresetPanel`：消除重复 key 警告与废弃属性，设置页支持未保存变更提示与一键撤销，个人设置展示所属组织与认证来源。
   - `ErrorBoundary`：支持中英文国际化。

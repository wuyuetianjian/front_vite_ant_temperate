# 前端问题修复与优化 / Frontend Fixes & Optimizations

## 1. 本地认证开关服务端化 / Server-side local auth switch

- 删除 `store/authSettings.ts`（仅 `localStorage`），改为读写后端 `system_settings.local_auth_enabled`。
- 登录页从 `GET /v1/sso/providers/public` 读取 `local_auth_enabled`。
- SSO 页开关通过 `PATCH /v1/settings` 更新 `local_auth_enabled`，无 `GetSystemSettings` + `UpdateSystemSettings` 权限时禁用。
- 登录返回 `403 LOCAL_AUTH_DISABLED` 时在登录页内提示错误，不跳转 `/403`。
- 详见后端文档 `back_temperate/docs/2026-11-26-local-auth-switch.md`。

## 2. 登录页修复与动画优化 / Login page fixes & animation optimization

- 移除未实现的入口：隐私政策、服务条款、忘记密码、注册、“记住我”复选框。
- 默认 Logo 由外部图床改为本地 `/favicon.svg`。
- SSO 登录回跳地址保留来源路由 `from`（校验同源相对路径）。
- 将 13 个独立的 `window` `mousemove` 监听器合并为单个 `requestAnimationFrame` 节流监听，并在 `prefers-reduced-motion: reduce` 下停用动画。

## 3. 会话管理页与退出流程修复 / Sessions page & logout fixes

- 后端 `GET /v1/sessions` 新增 `username` 与 `status` 服务端筛选；前端不再对分页数据二次过滤，修复每页数量与 `total` 不一致问题，并新增状态筛选下拉框。
- 修复翻页/搜索重复请求问题，加入 `AbortController` 取消过期请求与后台标签页暂停轮询。
- 踢出会话与退出登录去除硬编码中文；退出登录前仅在具备 `ListSessions` 权限时查询在线会话，防止普通用户退出时因 403 被拦截跳转。

## 4. 认证守卫、国际化、主题与工程化优化 / Auth guards, i18n, theme & build optimizations

- `ProtectedRoute` 与 `PermissionRoute` 改为订阅 `token` / `user` 状态，认证或权限变更后立即重渲染；应用启动时校验 `authApi.me()`，避免失效 token 闪现后台界面。
- `DashboardPage` 按用户实际权限请求统计卡片，并使用 `Promise.allSettled` 降级容错。
- `App.tsx` 为 Ant Design `ConfigProvider` 注入 `zh_CN` / `en_US` `locale`，同步 `<html lang>`，并监听系统 `prefers-color-scheme` 实时切换 `system` 模式主题。
- `useSessionWS` 在 WebSocket 正常连接或标签页隐藏时暂停轮询，断线重连采用指数退避；`docker/nginx.conf.template` 补齐 `/v1/ws` WebSocket Upgrade 代理与长超时配置。
- `router.tsx` 全面启用 `React.lazy` + `Suspense` + `ErrorBoundary` 路由级拆包，`vite.config.ts` 配置 vendor 分包。
- 清零全部 ESLint `react-hooks/exhaustive-deps` 警告，移除未使用的 `OrganizationsPage.tsx` 与模板静态资源。

---

1. Local-auth switch moved to backend `system_settings` and enforced server-side.
2. Login page: removed dead links/checkbox, switched default logo to local `/favicon.svg`, preserved `from` path across SSO redirects, and throttled character tracking to a single `requestAnimationFrame` listener.
3. Sessions page & logout: server-side `username`/`status` filtering, no duplicate fetches, localized audit details, permission-guarded session lookup on logout.
4. Route guards subscribe to reactive auth state, startup validates token via `/v1/auth/me`, Antd `locale` + OS `prefers-color-scheme` sync live, Nginx `/v1/ws` WebSocket proxy added, and routes are code-split with `React.lazy` + `ErrorBoundary`.

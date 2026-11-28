# 前端直连后端配置 / Direct Frontend-to-Backend API Calls

## 变更说明 / Changes

移除前端开发服务器（Vite）与容器（Nginx）的 API/WebSocket 反向代理，改为由浏览器直接请求后端服务地址：

1. **开发环境**：
   - `.env.development` 启用 `VITE_API_BASE_URL=http://localhost:8000`（移除 `BACKEND_URL` 代理变量）。
   - `vite.config.ts` 移除 `server.proxy` 配置。
2. **容器部署**：
   - `docker/nginx.conf.template` 移除 `/v1/ws`、`/v1/` 与 `/health` 的 `proxy_pass` 规则，仅提供静态资源、`/config.js` 与 SPA 路由回退。
   - `docker/entrypoint.sh` 将 `API_BASE_URL`（兼容回退 `BACKEND_URL`）写入 `/config.js` 的 `window.__APP_CONFIG__.apiBaseUrl`。
3. **前端代码统一使用直连地址**：
   - `src/config.ts` 中 `apiBaseUrl` 优先读取运行时 `window.__APP_CONFIG__.apiBaseUrl`，为空时回退 `VITE_API_BASE_URL`。
   - `src/pages/admin/ServiceAccountsPage.tsx` 的代码示例地址改为 `apiOrigin()`，与 Axios（`src/api/client.ts`）、WebSocket（`src/hooks/useSessionWS.ts`）和 SSO 跳转/回调提示保持一致。
4. **后端配合**：
   - 需确保后端 `configs/config.yaml` 中 `server.http.allowed_origins` 包含前端访问源（如 `http://localhost:5173`）以放行 CORS。

# Temperate — Frontend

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
/ blur material (`liquid-glass.css`, scoped to the glass preset); all other presets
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

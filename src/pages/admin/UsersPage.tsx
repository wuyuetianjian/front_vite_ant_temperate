import {
  useCallback, useEffect, useMemo, useRef, useState,
  type DragEvent as ReactDragEvent,
  type Key as ReactKey,
  type MouseEvent as ReactMouseEvent,
  type ThHTMLAttributes,
} from 'react'
import {
  Alert, App as AntdApp, Avatar, Button, Col, Dropdown, Form, Input, InputNumber, Modal, Popconfirm,
  Row, Segmented, Select, Space, Switch, Table, Tag, Tooltip, TreeSelect, Typography,
  type MenuProps, type TableProps,
} from 'antd'
import {
  ApartmentOutlined, ColumnHeightOutlined, DeleteOutlined, EditOutlined,
  HolderOutlined, KeyOutlined, PartitionOutlined, PlusOutlined, ReloadOutlined,
  SafetyCertificateOutlined, SearchOutlined, SwapOutlined, UnorderedListOutlined, UserOutlined,
  VerticalAlignMiddleOutlined,
} from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { usersApi } from '../../api/users'
import { rolesApi } from '../../api/roles'
import { organizationsApi } from '../../api/organizations'
import { authApi } from '../../api/auth'
import { ssoApi } from '../../api/sso'
import { apiError } from '../../api/client'
import { useSystemSettingsStore } from '../../store/systemSettings'
import OrgTree, { type OrgDropPosition, type OrgDropState } from '../../components/OrgTree'
import OrgChartView from '../../components/OrgChartView'
import DepartmentGrantsModal from '../../components/DepartmentGrantsModal'
import { useAuthStore } from '../../store/auth'
import config from '../../config'
import type { User, Role, SSOProvider, OrganizationUnit } from '../../types'

const SVC = '/temperate.v1.TemperateService'

type FormMode = 'create' | 'edit'
type UserColumn = NonNullable<TableProps<User>['columns']>[number] & {
  key: string
  resizable?: boolean
  minWidth?: number
}

interface FormValues {
  username: string
  password: string
  display_name: string
  disabled: boolean
  role_ids: number[]
  organization_unit_id?: number
  manager_user_id?: number
  daily_ai_token_budget?: number
  role_scopes?: Array<{ role_id?: number; organization_unit_id?: number; include_descendants?: boolean }>
}

interface OrganizationFormValues {
  parent_id?: number
  name: string
  code?: string
  description?: string
  sort_order?: number
  disabled?: boolean
  leader_user_id?: number
}

type OrganizationTreeSelectNode = {
  value: number
  title: string
  disabled?: boolean
  children?: OrganizationTreeSelectNode[]
}

type TreeKey = ReactKey

interface ResizableTitleProps extends ThHTMLAttributes<HTMLTableCellElement> {
  width?: number
  minWidth?: number
  onResize?: (width: number) => void
}

function ResizableTitle({ width, minWidth = 80, onResize, children, style, ...rest }: ResizableTitleProps) {
  const startRef = useRef({ x: 0, width: 0 })

  const handleMouseDown = (event: ReactMouseEvent<HTMLSpanElement>) => {
    if (!onResize || !width) return
    event.preventDefault()
    event.stopPropagation()
    startRef.current = { x: event.clientX, width }

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const nextWidth = Math.max(minWidth, startRef.current.width + moveEvent.clientX - startRef.current.x)
      onResize(nextWidth)
    }
    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }

    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
  }

  return (
    <th
      {...rest}
      style={{
        ...style,
        width,
        minWidth,
        position: 'relative',
      }}
    >
      {children}
      {onResize && (
        <span
          aria-hidden="true"
          onMouseDown={handleMouseDown}
          style={{
            position: 'absolute',
            top: 0,
            right: -4,
            bottom: 0,
            width: 8,
            cursor: 'col-resize',
            zIndex: 2,
          }}
        />
      )}
    </th>
  )
}

const DEFAULT_COLUMN_WIDTHS: Record<string, number> = {
  drag: 38,
  id: 68,
  username: 145,
  display_name: 145,
  email: 180,
  organization: 170,
  effective_leader: 140,
  roles: 210,
  source: 210,
  status: 90,
  totp_enabled: 110,
  actions: 170,
}

function findOrganization(items: OrganizationUnit[], id: number | null): OrganizationUnit | null {
  if (!id) return null
  for (const unit of items) {
    if (unit.id === id) return unit
    const child = findOrganization(unit.children ?? [], id)
    if (child) return child
  }
  return null
}

function findOrganizationPath(items: OrganizationUnit[], id: number | null, parents: OrganizationUnit[] = []): OrganizationUnit[] {
  if (!id) return []
  for (const unit of items) {
    const path = [...parents, unit]
    if (unit.id === id) return path
    const childPath = findOrganizationPath(unit.children ?? [], id, path)
    if (childPath.length > 0) return childPath
  }
  return []
}

function collectSubtreeIDs(unit: OrganizationUnit): Set<number> {
  const ids = new Set<number>()
  const visit = (node: OrganizationUnit) => {
    ids.add(node.id)
    ;(node.children ?? []).forEach(visit)
  }
  visit(unit)
  return ids
}

function countOrganizations(items: OrganizationUnit[]): number {
  return items.reduce((sum, unit) => sum + 1 + countOrganizations(unit.children ?? []), 0)
}

function computeSubtreeUserCounts(items: OrganizationUnit[]): Map<number, number> {
  const counts = new Map<number, number>()
  const visit = (unit: OrganizationUnit): number => {
    const childSum = (unit.children ?? []).reduce((sum, child) => sum + visit(child), 0)
    const total = (unit.user_count ?? 0) + childSum
    counts.set(unit.id, total)
    return total
  }
  items.forEach(visit)
  return counts
}

function filterOrganizationTree(
  items: OrganizationUnit[],
  query: string,
): { filtered: OrganizationUnit[]; expandKeys: number[] } {
  const q = query.trim().toLowerCase()
  if (!q) return { filtered: items, expandKeys: [] }

  const expandKeys = new Set<number>()
  const visit = (nodes: OrganizationUnit[]): OrganizationUnit[] => {
    const result: OrganizationUnit[] = []
    for (const unit of nodes) {
      const matchedSelf =
        unit.name.toLowerCase().includes(q)
        || (unit.code ?? '').toLowerCase().includes(q)
      const matchedChildren = visit(unit.children ?? [])
      if (matchedSelf || matchedChildren.length > 0) {
        if (matchedChildren.length > 0) {
          expandKeys.add(unit.id)
        }
        result.push({
          ...unit,
          children: matchedChildren.length > 0 ? matchedChildren : (matchedSelf ? unit.children : []),
        })
      }
    }
    return result
  }

  return { filtered: visit(items), expandKeys: Array.from(expandKeys) }
}

function organizationName(unit: OrganizationUnit) {
  return unit.code ? `${unit.name} (${unit.code})` : unit.name
}

function userName(user?: User | null) {
  if (!user) return ''
  return user.display_name || user.username
}

function toTreeSelectData(items: OrganizationUnit[], disabledIDs = new Set<number>()): OrganizationTreeSelectNode[] {
  return items.map((unit) => ({
    value: unit.id,
    title: organizationName(unit),
    disabled: unit.disabled || disabledIDs.has(unit.id),
    children: toTreeSelectData(unit.children ?? [], disabledIDs),
  }))
}

function toParentTreeSelectData(items: OrganizationUnit[], selectedID: number | null, disableBranch = false): OrganizationTreeSelectNode[] {
  return items.map((unit) => {
    const currentBranchDisabled = disableBranch || unit.id === selectedID
    return {
      value: unit.id,
      title: organizationName(unit),
      disabled: unit.disabled || currentBranchDisabled,
      children: toParentTreeSelectData(unit.children ?? [], selectedID, currentBranchDisabled),
    }
  })
}

function normalizeOrganizationUnits(items: OrganizationUnit[]): OrganizationUnit[] {
  return items.map((unit) => ({
    ...unit,
    id: Number(unit.id),
    parent_id: unit.parent_id ? Number(unit.parent_id) : 0,
    children: normalizeOrganizationUnits(unit.children ?? []),
  }))
}

function sortOrganizationTree(items: OrganizationUnit[]): OrganizationUnit[] {
  return [...items]
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id)
    .map((unit) => ({ ...unit, children: sortOrganizationTree(unit.children ?? []) }))
}

function rebuildOrganizationTree(items: OrganizationUnit[]): OrganizationUnit[] {
  const byID = new Map<number, OrganizationUnit>()
  const collect = (unit: OrganizationUnit) => {
    byID.set(unit.id, { ...unit, children: [] })
    ;(unit.children ?? []).forEach(collect)
  }
  normalizeOrganizationUnits(items).forEach(collect)

  const roots: OrganizationUnit[] = []
  byID.forEach((unit) => {
    const parentID = unit.parent_id ?? 0
    const parent = parentID > 0 ? byID.get(parentID) : undefined
    if (parent && parent.id !== unit.id) {
      parent.children = [...(parent.children ?? []), unit]
    } else {
      roots.push(unit)
    }
  })
  return sortOrganizationTree(roots)
}

function mergeOrganizationIntoTree(items: OrganizationUnit[], updated: OrganizationUnit): OrganizationUnit[] {
  return items.map((unit) => {
    if (unit.id === Number(updated.id)) {
      return {
        ...unit,
        ...normalizeOrganizationUnits([updated])[0],
        children: unit.children ?? [],
      }
    }
    return {
      ...unit,
      children: mergeOrganizationIntoTree(unit.children ?? [], updated),
    }
  })
}

async function loadOrganizationTreeData(canReadTree: boolean, canList: boolean, scoped: boolean): Promise<OrganizationUnit[]> {
  const [treeReply, firstPage] = await Promise.all([
    canReadTree ? organizationsApi.tree({ include_disabled: true }) : null,
    canList && (!scoped || !canReadTree) ? organizationsApi.list({
      include_disabled: true,
      page_size: 100,
      page_token: 0,
    }) : null,
  ])
  const treeOrganizations = sortOrganizationTree(normalizeOrganizationUnits(treeReply?.organizations ?? []))
  const treeCount = countOrganizations(treeOrganizations)

  // If the tree endpoint returned all organizations, use it directly.
  if (!firstPage || treeCount >= (firstPage.total ?? 0)) {
    return treeOrganizations
  }

  // Fallback: rebuild the complete hierarchy from paginated flat list when tree is incomplete.
  const organizations: OrganizationUnit[] = [...(firstPage.organizations ?? [])]
  const total = firstPage.total
  let pageToken = organizations.length
  while (organizations.length < total && pageToken < total) {
    const reply = await organizationsApi.list({
      include_disabled: true,
      page_size: 100,
      page_token: pageToken,
    })
    const batch = reply.organizations ?? []
    if (batch.length === 0) break
    organizations.push(...batch)
    pageToken += batch.length
  }

  return rebuildOrganizationTree(organizations)
}

function expandableOrganizationKeys(items: OrganizationUnit[]): TreeKey[] {
  const keys: TreeKey[] = []
  const visit = (unit: OrganizationUnit) => {
    if ((unit.children ?? []).length > 0) {
      keys.push(unit.id)
      unit.children.forEach(visit)
    }
  }
  items.forEach(visit)
  return keys
}

function mandatoryExpandedKeys(items: OrganizationUnit[], selectedID: number | null): TreeKey[] {
  const keys: TreeKey[] = []
  const root = items.find((unit) => unit.code === 'root') ?? items[0]
  if (root && (root.children ?? []).length > 0) {
    keys.push(root.id)
  }
  const selectedPath = findOrganizationPath(items, selectedID)
  selectedPath.slice(0, -1).forEach((unit) => {
    if ((unit.children ?? []).length > 0) {
      keys.push(unit.id)
    }
  })
  return keys
}

function normalizeExpandedKeys(keys: TreeKey[], items: OrganizationUnit[], selectedID: number | null): TreeKey[] {
  return Array.from(new Set([...keys, ...mandatoryExpandedKeys(items, selectedID)]))
}

export default function UsersPage() {
  const { t } = useTranslation()
  const { message, modal } = AntdApp.useApp()
  const [grantDepartment, setGrantDepartment] = useState<OrganizationUnit | null>(null)
  const canListUsers = useAuthStore((state) => state.hasPermission(`${SVC}/ListUsers`))
  const hasDepartmentPermissions = useAuthStore((state) => Boolean(state.user?.department_operations?.length))
  const canEditUsers = useAuthStore((state) => [
    'UpdateUser', 'DeleteUser', 'ResetUserPassword', 'AdminResetUser2FA',
  ].some((operation) => state.hasPermission(`${SVC}/${operation}`)))
  const canMoveUsers = useAuthStore((state) => state.hasPermission(`${SVC}/AssignUserOrganization`))
  const canEditOrganizations = useAuthStore((state) => [
    'CreateOrganizationUnit', 'UpdateOrganizationUnit', 'DeleteOrganizationUnit',
  ].some((operation) => state.hasPermission(`${SVC}/${operation}`)))
  const canDeleteAuthSource = useAuthStore((state) => state.hasPermission(`${SVC}/DeleteUserAuthSource`))
  const showUserActions = !hasDepartmentPermissions || canEditUsers
  const organizationsLocked = useAuthStore((state) => Boolean(state.user?.organization_external_managed))
  const showOrganizationActions = !organizationsLocked && (!hasDepartmentPermissions || canEditOrganizations)
  const allowUserMove = !organizationsLocked && (!hasDepartmentPermissions || canMoveUsers)
  const canListGrants = useAuthStore((state) => state.hasPermission(`${SVC}/ListDepartmentGrants`))
  const canSetGrants = useAuthStore((state) => state.hasPermission(`${SVC}/SetDepartmentGrant`))
  const canRevokeGrants = useAuthStore((state) => state.hasPermission(`${SVC}/DeleteDepartmentGrant`))
  const canCreateUser = useAuthStore((state) => state.hasPermission(`${SVC}/CreateUser`))
  const canListRoles = useAuthStore((state) => state.hasPermission(`${SVC}/ListRoles`))
  const canListSSO = useAuthStore((state) => state.hasPermission(`${SVC}/ListSSOProviders`))
  const canListOrganizations = useAuthStore((state) => state.hasPermission(`${SVC}/ListOrganizationUnits`))
  const canReadOrganizationTree = useAuthStore((state) => state.hasPermission(`${SVC}/ListOrganizationTree`))
  const [users, setUsers] = useState<User[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [tableSearch, setTableSearch] = useState('')
  const [orgSearch, setOrgSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [organizationLoading, setOrganizationLoading] = useState(false)
  const [roles, setRoles] = useState<Role[]>([])
  const [userChoices, setUserChoices] = useState<User[]>([])
  const [organizations, setOrganizations] = useState<OrganizationUnit[]>([])
  const [selectedOrganizationID, setSelectedOrganizationID] = useState<number | null>(null)
  const [expandedOrganizationKeys, setExpandedOrganizationKeys] = useState<TreeKey[]>([])
  const [preferredView, setViewMode] = useState<'members' | 'chart'>('members')
  const viewMode = canListUsers ? preferredView : 'chart'
  const [includeDescendants, setIncludeDescendants] = useState(true)
  const [draggingUser, setDraggingUser] = useState<User | null>(null)
  const [draggingOrg, setDraggingOrg] = useState<OrganizationUnit | null>(null)
  const [dropState, setDropState] = useState<OrgDropState | null>(null)
  const [selectedUserRowKeys, setSelectedUserRowKeys] = useState<ReactKey[]>([])
  const [batchMoveOpen, setBatchMoveOpen] = useState(false)
  const [batchMoveTargetID, setBatchMoveTargetID] = useState<number | undefined>(undefined)
  const [batchMoving, setBatchMoving] = useState(false)
  const [moveOrgOpen, setMoveOrgOpen] = useState(false)
  const [movingOrganization, setMovingOrganization] = useState<OrganizationUnit | null>(null)
  const [moveOrgParentID, setMoveOrgParentID] = useState<number | undefined>(undefined)
  const [moveOrgSubmitting, setMoveOrgSubmitting] = useState(false)
  const [organizationContextMenu, setOrganizationContextMenu] = useState<{
    open: boolean
    x: number
    y: number
    organizationID: number | null
  }>({ open: false, x: 0, y: 0, organizationID: null })
  const [ssoProviders, setSsoProviders] = useState<SSOProvider[]>([])
  const [modalOpen, setModalOpen] = useState(false)
  const [organizationModalOpen, setOrganizationModalOpen] = useState(false)
  const [mode, setMode] = useState<FormMode>('create')
  const [organizationMode, setOrganizationMode] = useState<FormMode>('create')
  const [editing, setEditing] = useState<User | null>(null)
  const [editingOrganization, setEditingOrganization] = useState<OrganizationUnit | null>(null)
  const [organizationSubmitting, setOrganizationSubmitting] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [resettingUserId, setResettingUserId] = useState<number | null>(null)
  const [columnWidths, setColumnWidths] = useState(() => ({ ...DEFAULT_COLUMN_WIDTHS }))
  const [form] = Form.useForm<FormValues>()
  const [organizationForm] = Form.useForm<OrganizationFormValues>()
  const totpSystemEnabled = useSystemSettingsStore((s) => s.settings.totp_enabled)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const selectedOrganizationIDRef = useRef<number | null>(null)

  const pageSize = config.defaultPageSize

  useEffect(() => {
    selectedOrganizationIDRef.current = selectedOrganizationID
  }, [selectedOrganizationID])

  const sourceLabels = useMemo(() => {
    const labels: Record<string, string> = {
      local: 'Local (LOCAL)',
      ldap: 'LDAP (LDAP)',
      oauth1: 'OAUTH1 (OAUTH1)',
      oauth2: 'OAUTH2 (OAUTH2)',
      oidc: 'OIDC (OIDC)',
      saml1: 'SAML1 (SAML1)',
      saml2: 'SAML2 (SAML2)',
    }
    ssoProviders.forEach((provider) => {
      const type = provider.type.toLowerCase()
      const protocol = provider.type.toUpperCase()
      const name = provider.name || protocol
      if (!labels[type] || labels[type] === `${protocol} (${protocol})`) {
        labels[type] = `${name} (${protocol})`
      }
    })
    return labels
  }, [ssoProviders])

  const organizationOptions = useMemo(() => {
    const result: Array<{ value: number; label: string; disabled?: boolean }> = []
    const visit = (items: OrganizationUnit[], parents: string[] = []) => {
      items.forEach((unit) => {
        const name = unit.code ? `${unit.name} (${unit.code})` : unit.name
        const path = [...parents, name]
        result.push({
          value: unit.id,
          label: path.join(' / '),
          disabled: unit.disabled,
        })
        visit(unit.children ?? [], path)
      })
    }
    visit(organizations)
    return result
  }, [organizations])

  const userOptions = useMemo(() => {
    return userChoices.map((user) => ({
      value: user.id,
      label: `${userName(user)} (${user.username})`,
      disabled: user.disabled,
    }))
  }, [userChoices])

  const managerUserOptions = useMemo(() => {
    return userOptions.map((option) => ({
      ...option,
      disabled: option.disabled || option.value === editing?.id,
    }))
  }, [editing, userOptions])

  const rootOrganizationID = useMemo(() => {
    return organizations.find((unit) => unit.code === 'root')?.id ?? organizations[0]?.id
  }, [organizations])

  const totalOrganizationCount = useMemo(() => countOrganizations(organizations), [organizations])
  const subtreeUserCounts = useMemo(() => computeSubtreeUserCounts(organizations), [organizations])
  const allExpandableKeys = useMemo(() => expandableOrganizationKeys(organizations), [organizations])
  const organizationTreeSelectData = useMemo(() => toTreeSelectData(organizations), [organizations])

  const selectedOrganization = useMemo(() => {
    return findOrganization(organizations, selectedOrganizationID)
  }, [organizations, selectedOrganizationID])

  const selectedOrganizationPath = useMemo(() => {
    return findOrganizationPath(organizations, selectedOrganizationID)
  }, [organizations, selectedOrganizationID])

  const resolveLeader = useCallback((unit?: OrganizationUnit | null): User | null => {
    if (!unit) return null
    if (unit.leader_user) return unit.leader_user
    if (unit.leader_user_id) {
      return userChoices.find((u) => u.id === unit.leader_user_id) ?? null
    }
    return null
  }, [userChoices])

  const selectedOrganizationLeader = useMemo(
    () => resolveLeader(selectedOrganization),
    [resolveLeader, selectedOrganization],
  )

  const parentOrganizationTreeData = useMemo(() => {
    return toParentTreeSelectData(organizations, editingOrganization?.id ?? selectedOrganization?.id ?? null)
  }, [editingOrganization, organizations, selectedOrganization])

  const moveParentTreeData = useMemo(() => {
    return toParentTreeSelectData(organizations, movingOrganization?.id ?? null)
  }, [movingOrganization, organizations])

  const { filtered: filteredOrganizations, expandKeys: searchExpandKeys } = useMemo(
    () => filterOrganizationTree(organizations, orgSearch),
    [organizations, orgSearch],
  )

  const effectiveExpandedKeySet = useMemo(() => {
    const nums = expandedOrganizationKeys.map((k) => Number(k))
    if (orgSearch.trim()) {
      return new Set<number>([...nums, ...searchExpandKeys])
    }
    return new Set<number>(nums)
  }, [expandedOrganizationKeys, orgSearch, searchExpandKeys])

  const sourceLabel = (source: string) => {
    const normalized = (source || 'local').toLowerCase()
    return sourceLabels[normalized] ?? (source || 'Local')
  }

  const roleScopeLabels = (scopes: User['role_scopes']) => {
    return (scopes ?? []).map((scope) => `${scope.role?.name ?? scope.role_id}@${scope.organization_unit?.name ?? scope.organization_unit_id}:${scope.include_descendants}`)
  }

  const normalizeRoleScopes = (scopes: FormValues['role_scopes']) => {
    return (scopes ?? [])
      .filter((scope) => scope.role_id && scope.organization_unit_id)
      .map((scope) => ({
        role_id: Number(scope.role_id),
        organization_unit_id: Number(scope.organization_unit_id),
        include_descendants: scope.include_descendants ?? true,
      }))
  }

  const formRoleScopeLabels = (scopes: FormValues['role_scopes']) => {
    return normalizeRoleScopes(scopes).map((scope) => `${scope.role_id}@${scope.organization_unit_id}:${scope.include_descendants}`)
  }

  const load = useCallback(async (
    p = page,
    q = tableSearch,
    orgID = selectedOrganizationID,
    descendants = includeDescendants,
  ) => {
    if (!canListUsers) return
    setLoading(true)
    try {
      const params: {
        page_size: number
        page_token: number
        search?: string
        organization_unit_id?: number
        include_descendants?: boolean
      } = {
        page_size: pageSize,
        page_token: (p - 1) * pageSize,
      }
      if (q) params.search = q
      if (orgID) {
        params.organization_unit_id = orgID
        params.include_descendants = descendants
      }
      const res = await usersApi.list(params)
      setUsers(res.users)
      setTotal(res.total)
    } catch (err) {
      message.error(apiError(err))
    } finally {
      setLoading(false)
    }
  }, [canListUsers, includeDescendants, message, page, pageSize, selectedOrganizationID, tableSearch])

  const loadUserChoices = useCallback(async () => {
    const nextUsers: User[] = []
    let totalCount = Number.POSITIVE_INFINITY
    let pageToken = 0
    while (nextUsers.length < totalCount) {
      const res = await usersApi.list({ page_size: config.defaultPageSize, page_token: pageToken })
      nextUsers.push(...(res.users ?? []))
      totalCount = res.total
      pageToken += config.defaultPageSize
    }
    setUserChoices(nextUsers)
  }, [])

  const loadOrganizationsForSelection = useCallback(async (selectedID: number | null) => {
    setOrganizationLoading(true)
    try {
      const nextOrganizations = await loadOrganizationTreeData(canReadOrganizationTree, canListOrganizations, hasDepartmentPermissions)
      setOrganizations(nextOrganizations)
      setExpandedOrganizationKeys((currentKeys) => {
        return normalizeExpandedKeys([...currentKeys, ...expandableOrganizationKeys(nextOrganizations)], nextOrganizations, selectedID)
      })
      if (!selectedID || !findOrganization(nextOrganizations, selectedID)) {
        if (hasDepartmentPermissions && canListUsers) {
          setSelectedOrganizationID(null)
          return
        }
        const root = nextOrganizations.find((unit) => unit.code === 'root') ?? nextOrganizations[0]
        if (root) {
          setSelectedOrganizationID(root.id)
        }
      }
    } catch (err) {
      message.error(apiError(err))
    } finally {
      setOrganizationLoading(false)
    }
  }, [canListOrganizations, canListUsers, canReadOrganizationTree, hasDepartmentPermissions, message])

  const loadOrganizations = useCallback(() => {
    return loadOrganizationsForSelection(selectedOrganizationIDRef.current)
  }, [loadOrganizationsForSelection])

  const selectOrganization = useCallback((orgID: number) => {
    selectedOrganizationIDRef.current = orgID
    setSelectedOrganizationID(orgID)
    setExpandedOrganizationKeys((keys) => normalizeExpandedKeys(keys, organizations, orgID))
    setSelectedUserRowKeys([])
    setPage(1)
  }, [organizations])

  const openCreateOrganization = useCallback((parentID?: number) => {
    setOrganizationMode('create')
    setEditingOrganization(null)
    organizationForm.resetFields()
    organizationForm.setFieldsValue({
      parent_id: parentID ?? selectedOrganizationIDRef.current ?? undefined,
      leader_user_id: undefined,
      disabled: false,
      sort_order: 0,
    })
    setOrganizationModalOpen(true)
  }, [organizationForm])

  const openEditOrganization = useCallback((organization: OrganizationUnit) => {
    setSelectedOrganizationID(organization.id)
    setOrganizationMode('edit')
    setEditingOrganization(organization)
    organizationForm.setFieldsValue({
      parent_id: organization.parent_id || undefined,
      leader_user_id: organization.leader_user_id || undefined,
      name: organization.name,
      code: organization.code,
      description: organization.description,
      sort_order: organization.sort_order,
      disabled: organization.disabled,
    })
    setOrganizationModalOpen(true)
  }, [organizationForm])

  const openMoveOrganization = useCallback((organization: OrganizationUnit) => {
    if (organization.system) return
    setMovingOrganization(organization)
    setMoveOrgParentID(organization.parent_id || undefined)
    setMoveOrgOpen(true)
  }, [])

  const handleOrganizationDelete = useCallback(async (target = selectedOrganization) => {
    if (!target) return
    try {
      await organizationsApi.delete(target.id)
      message.success(t('common.success'))
      const fallbackID = rootOrganizationID ?? null
      selectedOrganizationIDRef.current = fallbackID
      setSelectedOrganizationID(fallbackID)
      setSelectedUserRowKeys([])
      await loadOrganizationsForSelection(fallbackID)
      await load(1, tableSearch, fallbackID)
    } catch (err) {
      message.error(apiError(err))
    }
  }, [load, loadOrganizationsForSelection, message, rootOrganizationID, selectedOrganization, t, tableSearch])

  const confirmDeleteOrganization = useCallback((organization: OrganizationUnit) => {
    if (organization.system) return
    modal.confirm({
      title: t('organizations.deleteConfirm', { name: organization.name }),
      okText: t('common.delete'),
      okButtonProps: { danger: true },
      cancelText: t('common.cancel'),
      onOk: () => handleOrganizationDelete(organization),
    })
  }, [handleOrganizationDelete, modal, t])

  const validateOrgDrop = useCallback((
    source: OrganizationUnit | null,
    target: OrganizationUnit,
    position: OrgDropPosition,
  ): { valid: boolean; reason?: 'disabled' | 'invalid' } => {
    if (!source || source.system || !source.parent_id) return { valid: false, reason: 'invalid' }
    if (source.id === target.id) return { valid: false, reason: 'invalid' }
    const forbidden = collectSubtreeIDs(source)
    if (forbidden.has(target.id)) return { valid: false, reason: 'invalid' }

    if (position === 'inside') {
      if (target.disabled) return { valid: false, reason: 'disabled' }
      if (source.parent_id === target.id) return { valid: false, reason: 'invalid' }
      return { valid: true }
    }

    // Sibling reorder ('before' | 'after') requires target to have a valid non-root parent
    if (target.system || !target.parent_id) return { valid: false, reason: 'invalid' }
    const targetParent = findOrganization(organizations, target.parent_id)
    if (!targetParent) return { valid: false, reason: 'invalid' }
    if (targetParent.disabled) return { valid: false, reason: 'disabled' }
    if (forbidden.has(targetParent.id)) return { valid: false, reason: 'invalid' }
    return { valid: true }
  }, [organizations])

  const moveOrganizationByDrag = useCallback(async (
    source: OrganizationUnit,
    target: OrganizationUnit,
    position: OrgDropPosition,
  ) => {
    const check = validateOrgDrop(source, target, position)
    if (!check.valid) return

    const carriedCount = subtreeUserCounts.get(source.id) ?? source.user_count ?? 0
    setOrganizationLoading(true)
    try {
      if (position === 'inside') {
        const existingChildren = target.children ?? []
        const maxSort = existingChildren.reduce((m, c) => Math.max(m, c.sort_order ?? 0), 0)
        await organizationsApi.update(source.id, {
          parent_id: target.id,
          name: source.name,
          code: source.code,
          description: source.description,
          sort_order: maxSort + 10,
          disabled: source.disabled,
          leader_user_id: source.leader_user_id || undefined,
        })
        message.success(t('organizations.orgMovedWithMembers', {
          name: source.name,
          target: target.name,
          count: carriedCount,
        }))
      } else {
        const targetParent = findOrganization(organizations, target.parent_id)
        if (!targetParent) return
        const siblings = (targetParent.children ?? []).filter((u) => u.id !== source.id)
        const targetIdx = siblings.findIndex((u) => u.id === target.id)
        const insertIdx = position === 'before' ? Math.max(0, targetIdx) : targetIdx + 1
        const nextOrder = [...siblings.slice(0, insertIdx), source, ...siblings.slice(insertIdx)]

        const updates = nextOrder
          .map((unit, idx) => ({ unit, sortOrder: (idx + 1) * 10 }))
          .filter(({ unit, sortOrder }) =>
            unit.id === source.id || (unit.sort_order ?? 0) !== sortOrder,
          )

        await Promise.all(updates.map(({ unit, sortOrder }) =>
          organizationsApi.update(unit.id, {
            parent_id: unit.id === source.id ? targetParent.id : (unit.parent_id || undefined),
            name: unit.name,
            code: unit.code,
            description: unit.description,
            sort_order: sortOrder,
            disabled: unit.disabled,
            leader_user_id: unit.leader_user_id || undefined,
          }),
        ))

        if (source.parent_id !== targetParent.id) {
          message.success(t('organizations.orgMovedWithMembers', {
            name: source.name,
            target: targetParent.name,
            count: carriedCount,
          }))
        } else {
          message.success(t('organizations.orgReorderedWithMembers', {
            name: source.name,
            count: carriedCount,
          }))
        }
      }

      selectedOrganizationIDRef.current = source.id
      setSelectedOrganizationID(source.id)
      setSelectedUserRowKeys([])
      setPage(1)
      await loadOrganizationsForSelection(source.id)
      await load(1, tableSearch, source.id, includeDescendants)
      loadUserChoices().catch(() => {})
    } catch (err) {
      message.error(apiError(err))
    } finally {
      setOrganizationLoading(false)
    }
  }, [
    includeDescendants,
    load,
    loadOrganizationsForSelection,
    loadUserChoices,
    message,
    organizations,
    subtreeUserCounts,
    t,
    tableSearch,
    validateOrgDrop,
  ])

  const handleOrgDragStart = useCallback((unit: OrganizationUnit, event: ReactDragEvent<HTMLDivElement>) => {
    if (unit.system || !unit.parent_id) return
    setDraggingUser(null)
    setDraggingOrg(unit)
    setDropState(null)
    event.dataTransfer.setData('application/x-temperate-org', String(unit.id))
    event.dataTransfer.setData('text/plain', `org:${unit.id}`)
    event.dataTransfer.effectAllowed = 'move'
  }, [])

  const handleOrgDragEnd = useCallback(() => {
    setDraggingOrg(null)
    setDropState(null)
  }, [])

  const handleDragOverOrganization = useCallback((unit: OrganizationUnit, event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault()

    if (draggingOrg) {
      const rect = event.currentTarget.getBoundingClientRect()
      const ratio = rect.height > 0 ? (event.clientY - rect.top) / rect.height : 0.5
      let position: OrgDropPosition = 'inside'
      if (!unit.system && unit.parent_id > 0) {
        if (ratio < 0.25) position = 'before'
        else if (ratio > 0.75) position = 'after'
      }
      const check = validateOrgDrop(draggingOrg, unit, position)
      event.dataTransfer.dropEffect = check.valid ? 'move' : 'none'
      setDropState((prev) =>
        prev?.targetID === unit.id && prev.position === position && prev.valid === check.valid
          ? prev
          : { targetID: unit.id, position, valid: check.valid, reason: check.reason },
      )
      return
    }

    // Dragging a user row from the table
    const valid = !unit.disabled
    event.dataTransfer.dropEffect = valid ? 'move' : 'none'
    setDropState((prev) =>
      prev?.targetID === unit.id && prev.position === 'inside' && prev.valid === valid
        ? prev
        : { targetID: unit.id, position: 'inside', valid, reason: valid ? undefined : 'disabled' },
    )
  }, [draggingOrg, validateOrgDrop])

  const handleDragLeaveOrganization = useCallback((unit: OrganizationUnit) => {
    setDropState((current) => (current?.targetID === unit.id ? null : current))
  }, [])

  const handleDropToOrganization = useCallback(async (unit: OrganizationUnit, event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()

    const currentDrop = dropState
    setDropState(null)

    const orgData = event.dataTransfer.getData('application/x-temperate-org')
    const sourceOrg = draggingOrg ?? (orgData ? findOrganization(organizations, Number(orgData)) : null)
    if (sourceOrg) {
      const pos: OrgDropPosition = currentDrop?.targetID === unit.id ? currentDrop.position : 'inside'
      setDraggingOrg(null)
      await moveOrganizationByDrag(sourceOrg, unit, pos)
      return
    }

    if (unit.disabled) {
      setDraggingUser(null)
      return
    }
    const rawUserID = event.dataTransfer.getData('application/x-temperate-user') || event.dataTransfer.getData('text/plain')
    const userID = rawUserID && !rawUserID.startsWith('org:') ? Number(rawUserID) : draggingUser?.id
    if (!userID) return
    try {
      await usersApi.assignOrganization(userID, unit.id)
      message.success(t('common.success'))
      selectedOrganizationIDRef.current = unit.id
      setSelectedOrganizationID(unit.id)
      setSelectedUserRowKeys([])
      setPage(1)
      await loadOrganizationsForSelection(unit.id)
      await load(1, tableSearch, unit.id)
    } catch (err) {
      message.error(apiError(err))
    } finally {
      setDraggingUser(null)
    }
  }, [
    draggingOrg,
    draggingUser,
    dropState,
    load,
    loadOrganizationsForSelection,
    message,
    moveOrganizationByDrag,
    organizations,
    t,
    tableSearch,
  ])

  const canDropOrgInside = useCallback(
    (target: OrganizationUnit) => validateOrgDrop(draggingOrg, target, 'inside'),
    [draggingOrg, validateOrgDrop],
  )

  const handleChartDropInside = useCallback(async (target: OrganizationUnit, event: ReactDragEvent<HTMLDivElement>) => {
    const orgData = event.dataTransfer.getData('application/x-temperate-org')
    const sourceOrg = draggingOrg ?? (orgData ? findOrganization(organizations, Number(orgData)) : null)
    setDraggingOrg(null)
    setDropState(null)
    if (!sourceOrg) return
    await moveOrganizationByDrag(sourceOrg, target, 'inside')
  }, [draggingOrg, moveOrganizationByDrag, organizations])

  const buildNodeMenuItems = useCallback((unit: OrganizationUnit): MenuProps['items'] => showOrganizationActions ? [
    {
      key: 'create-child',
      icon: <PlusOutlined />,
      label: t('organizations.createChild'),
    },
    {
      key: 'edit',
      icon: <EditOutlined />,
      label: t('common.edit'),
    },
    {
      key: 'move-parent',
      icon: <SwapOutlined />,
      label: t('organizations.moveParent'),
      disabled: unit.system,
    },
    { type: 'divider' },
    {
      key: 'delete',
      icon: <DeleteOutlined />,
      label: t('common.delete'),
      danger: true,
      disabled: unit.system,
    },
  ] : [], [showOrganizationActions, t])

  const handleNodeAction = useCallback((unit: OrganizationUnit, key: string) => {
    if (!showOrganizationActions) return
    if (key === 'create-child') openCreateOrganization(unit.id)
    else if (key === 'edit') openEditOrganization(unit)
    else if (key === 'move-parent') openMoveOrganization(unit)
    else if (key === 'delete') confirmDeleteOrganization(unit)
  }, [confirmDeleteOrganization, openCreateOrganization, openEditOrganization, openMoveOrganization, showOrganizationActions])

  const handleToggleTreeExpand = useCallback((id: number) => {
    setExpandedOrganizationKeys((prev) => {
      const exists = prev.some((k) => Number(k) === id)
      return exists ? prev.filter((k) => Number(k) !== id) : [...prev, id]
    })
  }, [])

  const handleSearch = (value: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      setPage(1)
      setTableSearch(value)
    }, 300)
  }

  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (canListRoles) rolesApi.list({ page_size: 100 }).then((r) => setRoles(r.roles)).catch(() => setRoles([]))
    if (canListSSO) ssoApi.list(true).then(setSsoProviders).catch(() => setSsoProviders([]))
    loadOrganizations()
    if (canListUsers && (showUserActions || showOrganizationActions || allowUserMove)) {
      loadUserChoices().catch((err) => message.error(apiError(err)))
    }
  }, [allowUserMove, canListRoles, canListSSO, canListUsers, loadOrganizations, loadUserChoices, message, showOrganizationActions, showUserActions])

  const openCreate = () => {
    setMode('create')
    setEditing(null)
    form.resetFields()
    form.setFieldsValue({
      disabled: false,
      role_ids: [],
      organization_unit_id: selectedOrganizationID ?? rootOrganizationID,
      manager_user_id: undefined,
      role_scopes: [],
    })
    setModalOpen(true)
  }

  const openEdit = (user: User) => {
    setMode('edit')
    setEditing(user)
    form.setFieldsValue({
      display_name: user.display_name,
      disabled: user.disabled,
      role_ids: (user.roles ?? []).filter((r) => r.name !== '_effective').map((r) => r.id),
      organization_unit_id: user.organization_unit_id || rootOrganizationID,
      manager_user_id: user.manager_user_id || undefined,
      daily_ai_token_budget: user.daily_ai_token_budget || undefined,
      role_scopes: (user.role_scopes ?? []).map((scope) => ({
        role_id: scope.role_id,
        organization_unit_id: scope.organization_unit_id,
        include_descendants: scope.include_descendants,
      })),
    })
    setModalOpen(true)
  }

  const handleSubmit = async (values: FormValues) => {
    setSubmitting(true)
    try {
      if (mode === 'create') {
        const created = await usersApi.create({
          username: values.username,
          password: values.password,
          display_name: values.display_name,
          disabled: values.disabled,
          role_ids: values.role_ids ?? [],
          organization_unit_id: organizationsLocked ? undefined : values.organization_unit_id ?? selectedOrganizationID ?? rootOrganizationID,
          manager_user_id: values.manager_user_id,
        })
        const scopes = normalizeRoleScopes(values.role_scopes)
        if (scopes.length > 0) {
          await usersApi.setRoleScopes(created.id, scopes)
        }
      } else if (editing) {
        const dailyBudget = values.daily_ai_token_budget ?? 0
        const beforeRoles = (editing.roles ?? [])
          .filter((r) => r.name !== '_effective').map((r) => r.name).sort()
        const afterRoles = roles
          .filter((r) => (values.role_ids ?? []).includes(r.id)).map((r) => r.name).sort()
        const before: Record<string, unknown> = {
          display_name: editing.display_name ?? '',
          disabled: editing.disabled ?? false,
          organization_unit_id: editing.organization_unit_id ?? 0,
          manager_user_id: editing.manager_user_id ?? 0,
          daily_ai_token_budget: editing.daily_ai_token_budget ?? 0,
          roles: beforeRoles,
          role_scopes: roleScopeLabels(editing.role_scopes ?? []),
        }
        const after: Record<string, unknown> = {
          display_name: values.display_name ?? '',
          disabled: values.disabled ?? false,
          organization_unit_id: organizationsLocked ? editing.organization_unit_id ?? 0 : values.organization_unit_id ?? rootOrganizationID ?? 0,
          manager_user_id: values.manager_user_id ?? 0,
          daily_ai_token_budget: dailyBudget,
          roles: afterRoles,
          role_scopes: formRoleScopeLabels(values.role_scopes ?? []),
        }
        const diffBefore: Record<string, unknown> = {}
        const diffAfter: Record<string, unknown> = {}
        for (const k of Object.keys(before)) {
          if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) {
            diffBefore[k] = before[k]
            diffAfter[k] = after[k]
          }
        }
        const detail = Object.keys(diffBefore).length > 0
          ? JSON.stringify({ before: diffBefore, after: diffAfter })
          : undefined
        await usersApi.update(editing.id, {
          display_name: values.display_name,
          disabled: values.disabled,
          role_ids: values.role_ids ?? [],
          organization_unit_id: organizationsLocked ? undefined : values.organization_unit_id ?? selectedOrganizationID ?? rootOrganizationID,
          manager_user_id: values.manager_user_id,
          daily_ai_token_budget: dailyBudget === (editing.daily_ai_token_budget ?? 0) ? undefined : dailyBudget,
        }, detail)
        await usersApi.setRoleScopes(editing.id, normalizeRoleScopes(values.role_scopes))
      }
      message.success(t('common.success'))
      setModalOpen(false)
      load()
      loadOrganizations()
      loadUserChoices().catch(() => {})
    } catch (err) {
      message.error(apiError(err))
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (id: number) => {
    try {
      await usersApi.delete(id)
      message.success(t('common.success'))
      setSelectedUserRowKeys((keys) => keys.filter((k) => Number(k) !== id))
      load()
      loadOrganizations()
      loadUserChoices().catch(() => {})
    } catch (err) {
      message.error(apiError(err))
    }
  }

  const closeOrganizationModal = () => {
    setOrganizationModalOpen(false)
    setEditingOrganization(null)
    organizationForm.resetFields()
  }

  const handleOrganizationSubmit = async (values: OrganizationFormValues) => {
    setOrganizationSubmitting(true)
    try {
      let nextSelectedID = selectedOrganizationID
      let shouldReloadOrganizations = organizationMode === 'create'
      if (organizationMode === 'create') {
        const created = await organizationsApi.create(values)
        nextSelectedID = created.id
        selectedOrganizationIDRef.current = created.id
        setSelectedOrganizationID(created.id)
      } else if (editingOrganization) {
        const nextParentID = values.parent_id ?? 0
        shouldReloadOrganizations = nextParentID !== (editingOrganization.parent_id ?? 0)
        const updated = await organizationsApi.update(editingOrganization.id, values)
        nextSelectedID = editingOrganization.id
        setEditingOrganization(updated)
        setOrganizations((current) => {
          const nextTree = mergeOrganizationIntoTree(current, updated)
          setExpandedOrganizationKeys((keys) => normalizeExpandedKeys(keys, nextTree, nextSelectedID))
          return nextTree
        })
      }
      message.success(t('common.success'))
      closeOrganizationModal()
      if (shouldReloadOrganizations) {
        await loadOrganizationsForSelection(nextSelectedID)
      }
      await load(1, tableSearch, nextSelectedID)
    } catch (err) {
      message.error(apiError(err))
    } finally {
      setOrganizationSubmitting(false)
    }
  }

  const handleMoveOrganizationSubmit = async () => {
    if (!movingOrganization) return
    setMoveOrgSubmitting(true)
    try {
      await organizationsApi.update(movingOrganization.id, {
        parent_id: moveOrgParentID,
        name: movingOrganization.name,
        code: movingOrganization.code,
        description: movingOrganization.description,
        sort_order: movingOrganization.sort_order,
        disabled: movingOrganization.disabled,
        leader_user_id: movingOrganization.leader_user_id || undefined,
      })
      message.success(t('common.success'))
      const movedID = movingOrganization.id
      setMoveOrgOpen(false)
      setMovingOrganization(null)
      selectedOrganizationIDRef.current = movedID
      setSelectedOrganizationID(movedID)
      await loadOrganizationsForSelection(movedID)
      await load(1, tableSearch, movedID)
    } catch (err) {
      message.error(apiError(err))
    } finally {
      setMoveOrgSubmitting(false)
    }
  }

  const handleBatchMoveUsers = async () => {
    if (!batchMoveTargetID || selectedUserRowKeys.length === 0) return
    setBatchMoving(true)
    try {
      const results = await Promise.allSettled(
        selectedUserRowKeys.map((key) => usersApi.assignOrganization(Number(key), batchMoveTargetID)),
      )
      const ok = results.filter((r) => r.status === 'fulfilled').length
      const failed = results.length - ok
      if (failed === 0) {
        message.success(t('organizations.batchMoveSuccess', { count: ok }))
      } else {
        message.warning(t('organizations.batchMovePartial', { success: ok, failed }))
      }
      setBatchMoveOpen(false)
      setSelectedUserRowKeys([])
      selectedOrganizationIDRef.current = batchMoveTargetID
      setSelectedOrganizationID(batchMoveTargetID)
      setPage(1)
      await loadOrganizationsForSelection(batchMoveTargetID)
      await load(1, tableSearch, batchMoveTargetID)
    } finally {
      setBatchMoving(false)
    }
  }

  const organizationContextMenuItems: MenuProps['items'] = [
    {
      key: 'create-root',
      icon: <PlusOutlined />,
      label: t('organizations.create'),
    },
    ...(organizationContextMenu.organizationID
      ? [
          {
            key: 'create-child',
            icon: <PlusOutlined />,
            label: t('organizations.createChild'),
          },
          {
            key: 'edit',
            icon: <EditOutlined />,
            label: t('common.edit'),
          },
          {
            key: 'move-parent',
            icon: <SwapOutlined />,
            label: t('organizations.moveParent'),
            disabled: !!findOrganization(organizations, organizationContextMenu.organizationID)?.system,
          },
          { type: 'divider' as const },
          {
            key: 'delete',
            icon: <DeleteOutlined />,
            label: t('common.delete'),
            danger: true,
            disabled: !!findOrganization(organizations, organizationContextMenu.organizationID)?.system,
          },
        ]
      : []),
  ]

  const handleOrganizationContextMenuClick: MenuProps['onClick'] = ({ key }) => {
    const organization = findOrganization(organizations, organizationContextMenu.organizationID)
    setOrganizationContextMenu((current) => ({ ...current, open: false }))
    if (key === 'create-root') {
      openCreateOrganization()
      return
    }
    if (!organization) return
    handleNodeAction(organization, key)
  }

  const handleAdminReset2FA = async (user: User) => {
    try {
      await authApi.adminReset2FA(user.id)
      message.success(t('twoFactor.resetSuccess'))
      load()
    } catch (err) {
      message.error(apiError(err))
    }
  }

  const handleResetPassword = async (user: User) => {
    setResettingUserId(user.id)
    try {
      const result = await usersApi.resetPassword(user.id)
      message.success(t('users.resetPasswordSuccess'))
      modal.success({
        title: t('users.resetPasswordResultTitle', { name: user.username }),
        content: (
          <Typography.Paragraph copyable style={{ marginBottom: 0, marginTop: 12 }}>
            {result.password}
          </Typography.Paragraph>
        ),
      })
      load()
    } catch (err) {
      message.error(apiError(err))
    } finally {
      setResettingUserId(null)
    }
  }

  const handleDeleteAuthSource = (user: User, source: string) => {
    modal.confirm({
      title: t('users.deleteSourceConfirm', { name: user.username, source: sourceLabel(source) }),
      okText: t('common.delete'),
      okButtonProps: { danger: true },
      cancelText: t('common.cancel'),
      onOk: async () => {
        try {
          await usersApi.deleteAuthSource(user.id, source)
          message.success(t('users.deleteSourceSuccess'))
          load()
        } catch (err) {
          message.error(apiError(err))
        }
      },
    })
  }

  const handleResizeColumn = (key: string, width: number) => {
    setColumnWidths((current) => ({ ...current, [key]: width }))
  }

  const baseColumns: UserColumn[] = [
    {
      key: 'drag',
      title: '',
      minWidth: 36,
      align: 'center',
      render: () => (
        <Tooltip title={t('organizations.dragHandleTip')}>
          <HolderOutlined style={{ cursor: 'grab', opacity: 0.45 }} />
        </Tooltip>
      ),
    },
    { key: 'id', title: t('common.id'), dataIndex: 'id', minWidth: 60 },
    { key: 'username', title: t('users.username'), dataIndex: 'username', ellipsis: true, minWidth: 120 },
    { key: 'display_name', title: t('users.displayName'), dataIndex: 'display_name', ellipsis: true, minWidth: 120,
      render: (v) => v || <Typography.Text type="secondary">—</Typography.Text> },
    { key: 'email', title: t('users.email'), dataIndex: 'email', ellipsis: true, minWidth: 140,
      render: (v) => v || <Typography.Text type="secondary">—</Typography.Text> },
    { key: 'organization', title: t('users.organization'), dataIndex: 'organization_unit', ellipsis: true, minWidth: 140,
      render: (org: OrganizationUnit | undefined, record) => org?.name || organizationOptions.find((option) => option.value === record.organization_unit_id)?.label || <Typography.Text type="secondary">—</Typography.Text> },
    { key: 'effective_leader', title: t('users.effectiveLeader'), dataIndex: 'effective_leader_user', ellipsis: true, minWidth: 130,
      render: (leader: User | undefined) => userName(leader) || <Typography.Text type="secondary">—</Typography.Text> },
    {
      key: 'roles',
      title: t('users.roles'),
      dataIndex: 'roles',
      minWidth: 150,
      render: (roleList: Role[] | undefined) => (
        <Space wrap size={4}>
          {(roleList ?? []).filter((r) => r.name !== '_effective').map((r) => (
            <Tag key={r.id} color={r.system ? 'blue' : 'default'}>{r.name}</Tag>
          ))}
        </Space>
      ),
    },
    {
      key: 'source',
      title: t('users.source'),
      minWidth: 160,
      render: (_: unknown, record: User) => {
        const colorMap: Record<string, string> = { local: 'default', ldap: 'cyan', oidc: 'geekblue', saml1: 'purple', saml2: 'purple' }
        const sources = record.auth_sources?.length ? record.auth_sources : [record.source || 'local']
        const canDeleteSource = sources.length > 1 && (!hasDepartmentPermissions || canDeleteAuthSource)
        return (
          <Space size={4} wrap style={{ maxWidth: '100%' }}>
            {sources.map((src) => (
              <Tag
                key={src}
                color={colorMap[src.toLowerCase()] ?? 'default'}
                closable={canDeleteSource}
                title={sourceLabel(src)}
                onClose={(event) => {
                  event.preventDefault()
                  handleDeleteAuthSource(record, src)
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  maxWidth: '100%',
                  marginInlineEnd: 0,
                  verticalAlign: 'top',
                }}
              >
                <span
                  style={{
                    minWidth: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {sourceLabel(src)}
                </span>
              </Tag>
            ))}
          </Space>
        )
      },
    },
    {
      key: 'status',
      title: t('users.status'),
      dataIndex: 'disabled',
      minWidth: 86,
      render: (disabled: boolean) => (
        <Tag color={disabled ? 'error' : 'success'}>
          {disabled ? t('common.disabled') : t('common.enabled')}
        </Tag>
      ),
    },
    ...(totpSystemEnabled ? [{
      key: 'totp_enabled',
      title: t('twoFactor.title'),
      dataIndex: 'totp_enabled',
      minWidth: 100,
      render: (enabled: boolean) => (
        <Tag color={enabled ? 'success' : 'default'} icon={<SafetyCertificateOutlined />}>
          {enabled ? t('twoFactor.enabled') : t('twoFactor.disabled')}
        </Tag>
      ),
    }] : []),
    {
      key: 'actions',
      title: t('common.actions'),
      minWidth: totpSystemEnabled ? 190 : 150,
      render: (_: unknown, record: User) => (
        <Space size={4}>
          <Tooltip title={t('users.editUser')}>
            <Button type="text" size="small" icon={<EditOutlined />} onClick={() => openEdit(record)} />
          </Tooltip>
          {(record.source || 'local') === 'local' && (
            <Popconfirm
              title={t('users.resetPasswordConfirm', { name: record.username })}
              onConfirm={() => handleResetPassword(record)}
            >
              <Tooltip title={t('users.resetPassword')}>
                <Button
                  type="text"
                  size="small"
                  icon={<KeyOutlined />}
                  loading={resettingUserId === record.id}
                />
              </Tooltip>
            </Popconfirm>
          )}
          {totpSystemEnabled && record.totp_enabled && (
            <Popconfirm
              title={t('twoFactor.adminResetConfirm', { name: record.username })}
              onConfirm={() => handleAdminReset2FA(record)}
            >
              <Tooltip title={t('twoFactor.adminReset')}>
                <Button type="text" size="small" icon={<SafetyCertificateOutlined />} />
              </Tooltip>
            </Popconfirm>
          )}
          <Popconfirm
            title={t('users.deleteConfirm', { name: record.username })}
            onConfirm={() => handleDelete(record.id)}
            disabled={record.system}
          >
            <Tooltip title={t('common.delete')}>
              <Button type="text" size="small" danger icon={<DeleteOutlined />} disabled={record.system} />
            </Tooltip>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  const visibleColumns = baseColumns.filter((column) =>
    (column.key !== 'actions' || showUserActions) && (column.key !== 'drag' || allowUserMove))
  const columns = visibleColumns.map((column) => {
    const width = columnWidths[column.key] ?? DEFAULT_COLUMN_WIDTHS[column.key] ?? 120
    const minWidth = column.minWidth ?? 80
    return {
      ...column,
      width,
      onHeaderCell: column.key === 'drag' ? undefined : () => ({
        width,
        minWidth,
        onResize: (nextWidth: number) => handleResizeColumn(column.key, nextWidth),
      }),
    }
  }) as TableProps<User>['columns']

  const tableScrollX = visibleColumns.reduce((sum, column) => {
    return sum + (columnWidths[column.key] ?? DEFAULT_COLUMN_WIDTHS[column.key] ?? 120)
  }, 48)

  const allExpanded = allExpandableKeys.length > 0 && allExpandableKeys.every((k) => expandedOrganizationKeys.includes(k))

  return (
    <div className="admin-page">
      <div className="admin-page-header">
        <Typography.Title level={4} className="admin-page-title">{t('users.title')}</Typography.Title>
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={() => { loadOrganizations(); load() }}>
            {t('common.refresh')}
          </Button>
          {canListGrants && selectedOrganization && (
            <Button icon={<SafetyCertificateOutlined />} onClick={() => setGrantDepartment(selectedOrganization)}>
              {t('organizations.departmentGrants.action')}
            </Button>
          )}
          {canCreateUser && (
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              {t('users.createUser')}
            </Button>
          )}
        </Space>
      </div>

      {organizationsLocked && <Alert type="info" showIcon title={t('organizations.externalReadOnly')} />}
      <div className="admin-users-split">
        {/* ── LEFT: ORGANIZATION ARCHITECTURE PANE ── */}
        <section
          className="glass org-pane temperate-org-tree-pane"
          onContextMenu={(event) => {
            if (!showOrganizationActions || event.target !== event.currentTarget) return
            event.preventDefault()
            setOrganizationContextMenu({
              open: true,
              x: event.clientX,
              y: event.clientY,
              organizationID: null,
            })
          }}
        >
          <div className="org-pane-header">
            <Space size={6}>
              <ApartmentOutlined style={{ color: 'var(--ant-color-primary, var(--glass-accent))' }} />
              <Typography.Text strong>{t('organizations.title')}</Typography.Text>
              <Tag style={{ margin: 0, fontSize: 11 }}>{t('organizations.unitCount', { count: totalOrganizationCount })}</Tag>
            </Space>
            <Space size={2}>
              <Tooltip title={allExpanded ? t('organizations.collapseAll') : t('organizations.expandAll')}>
                <Button
                  type="text"
                  size="small"
                  icon={allExpanded ? <VerticalAlignMiddleOutlined /> : <ColumnHeightOutlined />}
                  onClick={() => {
                    if (allExpanded) {
                      setExpandedOrganizationKeys(mandatoryExpandedKeys(organizations, selectedOrganizationID))
                    } else {
                      setExpandedOrganizationKeys(allExpandableKeys)
                    }
                  }}
                />
              </Tooltip>
              {showOrganizationActions && <Tooltip title={t('organizations.create')}>
                <Button
                  type="text"
                  size="small"
                  icon={<PlusOutlined />}
                  onClick={() => openCreateOrganization(selectedOrganizationID ?? undefined)}
                />
              </Tooltip>}
            </Space>
          </div>

          <div className="org-pane-search">
            <Input
              size="small"
              allowClear
              prefix={<SearchOutlined style={{ color: 'var(--ant-color-text-quaternary)' }} />}
              placeholder={t('organizations.searchPlaceholder')}
              value={orgSearch}
              onChange={(e) => setOrgSearch(e.target.value)}
            />
          </div>

          {allowUserMove && draggingUser && (
            <div className="org-pane-drag-banner">
              {t('organizations.dragHint', { name: userName(draggingUser) })}
            </div>
          )}

          {showOrganizationActions && draggingOrg && (
            <div className="org-pane-drag-banner">
              {t('organizations.dragOrgHint', {
                name: draggingOrg.name,
                count: subtreeUserCounts.get(draggingOrg.id) ?? draggingOrg.user_count ?? 0,
              })}
            </div>
          )}

          <div
            className="org-pane-body"
            onContextMenu={(event) => {
              if (!showOrganizationActions || event.target !== event.currentTarget) return
              event.preventDefault()
              setOrganizationContextMenu({
                open: true,
                x: event.clientX,
                y: event.clientY,
                organizationID: null,
              })
            }}
          >
            <OrgTree
              organizations={filteredOrganizations}
              selectedID={selectedOrganizationID}
              expandedKeys={effectiveExpandedKeySet}
              searchQuery={orgSearch}
              draggingOrgID={draggingOrg?.id ?? null}
              dropState={dropState}
              subtreeCounts={subtreeUserCounts}
              onSelect={(unit) => selectOrganization(unit.id)}
              onToggleExpand={handleToggleTreeExpand}
              onContextMenu={(unit, event) => {
                selectedOrganizationIDRef.current = unit.id
                setSelectedOrganizationID(unit.id)
                if (!showOrganizationActions) return
                setOrganizationContextMenu({
                  open: true,
                  x: event.clientX,
                  y: event.clientY,
                  organizationID: unit.id,
                })
              }}
              onOrgDragStart={showOrganizationActions ? handleOrgDragStart : undefined}
              onOrgDragEnd={handleOrgDragEnd}
              onDragOver={handleDragOverOrganization}
              onDragLeave={handleDragLeaveOrganization}
              onDrop={handleDropToOrganization}
              buildMenuItems={buildNodeMenuItems}
              onNodeAction={handleNodeAction}
            />
          </div>

          <div className="org-pane-footer">
            {t(organizationsLocked ? 'organizations.externalReadOnly' : 'organizations.treeHint')}
          </div>
        </section>

        {/* ── RIGHT: SELECTED ORG CONTEXT + MEMBERS / ORG CHART ── */}
        <section style={{ minWidth: 0 }}>
          <div className="glass org-summary-card">
            <div className="org-summary-top">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                {/* Clickable hierarchy breadcrumb */}
                {selectedOrganizationPath.length > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 12 }}>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {t('organizations.hierarchyPath')}:
                    </Typography.Text>
                    {selectedOrganizationPath.map((unit, idx) => (
                      <span key={unit.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {idx > 0 && <Typography.Text type="secondary">/</Typography.Text>}
                        {idx === selectedOrganizationPath.length - 1 ? (
                          <Typography.Text strong style={{ fontSize: 12 }}>{unit.name}</Typography.Text>
                        ) : (
                          <button
                            type="button"
                            className="org-breadcrumb-btn"
                            onClick={() => selectOrganization(unit.id)}
                          >
                            {unit.name}
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}

                <Space wrap size={8} align="center">
                  <Typography.Title level={5} style={{ margin: 0 }}>
                    {selectedOrganization ? selectedOrganization.name : t('organizations.noSelection')}
                  </Typography.Title>
                  {selectedOrganization?.code && (
                    <Tag style={{ margin: 0 }}>{selectedOrganization.code}</Tag>
                  )}
                  {selectedOrganization && (
                    <Tag color={selectedOrganization.disabled ? 'error' : 'success'} style={{ margin: 0 }}>
                      {selectedOrganization.disabled ? t('common.disabled') : t('common.enabled')}
                    </Tag>
                  )}
                  {selectedOrganization?.system && (
                    <Tag color="blue" style={{ margin: 0 }}>{t('common.system')}</Tag>
                  )}
                </Space>
              </div>

              {selectedOrganization && showOrganizationActions && (
                <Space wrap size={6}>
                  <Button
                    size="small"
                    icon={<PlusOutlined />}
                    onClick={() => openCreateOrganization(selectedOrganization.id)}
                  >
                    {t('organizations.createChild')}
                  </Button>
                  <Button
                    size="small"
                    icon={<EditOutlined />}
                    onClick={() => openEditOrganization(selectedOrganization)}
                  >
                    {t('common.edit')}
                  </Button>
                  {!selectedOrganization.system && (
                    <>
                      <Tooltip title={t('organizations.moveParent')}>
                        <Button
                          size="small"
                          icon={<SwapOutlined />}
                          onClick={() => openMoveOrganization(selectedOrganization)}
                        />
                      </Tooltip>
                      <Tooltip title={t('common.delete')}>
                        <Button
                          size="small"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={() => confirmDeleteOrganization(selectedOrganization)}
                        />
                      </Tooltip>
                    </>
                  )}
                </Space>
              )}
            </div>

            {selectedOrganization && (
              <div className="org-summary-meta">
                <Space size={6}>
                  <Avatar size={18} icon={<UserOutlined />} />
                  <span>{t('organizations.leader')}:</span>
                  <Typography.Text strong style={{ fontSize: 12 }}>
                    {selectedOrganizationLeader ? userName(selectedOrganizationLeader) : t('organizations.leaderEmpty')}
                  </Typography.Text>
                </Space>
                <span>
                  {t('organizations.totalMembers', {
                    count: subtreeUserCounts.get(selectedOrganization.id) ?? selectedOrganization.user_count ?? 0,
                  })}
                  {' · '}
                  {t('organizations.directUsers', { count: selectedOrganization.user_count ?? 0 })}
                </span>
                <span>{t('organizations.children', { count: selectedOrganization.children?.length ?? 0 })}</span>
                {selectedOrganization.description && (
                  <Typography.Text type="secondary" ellipsis style={{ maxWidth: 320, fontSize: 12 }}>
                    {selectedOrganization.description}
                  </Typography.Text>
                )}
              </div>
            )}

            {/* Quick drill-down chips for direct child departments */}
            {selectedOrganization && (selectedOrganization.children?.length ?? 0) > 0 && (
              <div className="org-subchips-row">
                <Typography.Text type="secondary" style={{ fontSize: 12, marginRight: 2 }}>
                  {t('organizations.subDepartments')}:
                </Typography.Text>
                {selectedOrganization.children.map((child) => (
                  <button
                    key={child.id}
                    type="button"
                    className={`org-subchip${child.disabled ? ' is-disabled' : ''}`}
                    onClick={() => selectOrganization(child.id)}
                  >
                    <span>{child.name}</span>
                    <span className="org-subchip-count">
                      {subtreeUserCounts.get(child.id) ?? child.user_count ?? 0}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="org-members-toolbar">
              <Space wrap size={10}>
                {canListUsers && <Segmented
                  size="small"
                  value={viewMode}
                  options={[
                    { label: t('organizations.viewMembers'), value: 'members', icon: <UnorderedListOutlined /> },
                    { label: t('organizations.viewChart'), value: 'chart', icon: <PartitionOutlined /> },
                  ]}
                  onChange={(val) => setViewMode(val as 'members' | 'chart')}
                />}
                {viewMode === 'members' && (
                  <Segmented
                    size="small"
                    value={includeDescendants ? 'descendants' : 'self'}
                    options={[
                      { label: t('organizations.childrenIncluded'), value: 'descendants' },
                      { label: t('organizations.selfOnly'), value: 'self' },
                    ]}
                    onChange={(val) => {
                      setIncludeDescendants(val === 'descendants')
                      setPage(1)
                    }}
                  />
                )}
              </Space>
              {viewMode === 'members' && (
                <Input
                  prefix={<SearchOutlined style={{ color: 'var(--ant-color-text-quaternary)' }} />}
                  placeholder={t('users.searchPlaceholder')}
                  allowClear
                  style={{ width: 240 }}
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    handleSearch(e.target.value)
                  }}
                />
              )}
            </div>
          </div>

          {viewMode === 'chart' ? (
            <OrgChartView
              rootUnit={selectedOrganization ?? organizations[0] ?? null}
              selectedID={selectedOrganizationID}
              draggingOrgID={draggingOrg?.id ?? null}
              subtreeCounts={subtreeUserCounts}
              resolveLeader={resolveLeader}
              canDropOrgInside={canDropOrgInside}
              onOrgDragStart={showOrganizationActions ? handleOrgDragStart : undefined}
              onOrgDragEnd={handleOrgDragEnd}
              onOrgDropInside={handleChartDropInside}
              onSelect={(unit) => selectOrganization(unit.id)}
              onViewMembers={canListUsers ? (unit) => {
                selectOrganization(unit.id)
                setViewMode('members')
              } : undefined}
              onCreateChild={showOrganizationActions ? (unit) => openCreateOrganization(unit.id) : undefined}
              onEdit={showOrganizationActions ? (unit) => openEditOrganization(unit) : undefined}
            />
          ) : (
            <>
              {/* Batch move bar */}
              {allowUserMove && selectedUserRowKeys.length > 0 && (
                <div className="org-batch-bar">
                  <Typography.Text strong style={{ fontSize: 13 }}>
                    {t('organizations.selectedUsersCount', { count: selectedUserRowKeys.length })}
                  </Typography.Text>
                  <Space size={8}>
                    <Button
                      size="small"
                      type="primary"
                      icon={<SwapOutlined />}
                      onClick={() => {
                        setBatchMoveTargetID(selectedOrganizationID ?? rootOrganizationID)
                        setBatchMoveOpen(true)
                      }}
                    >
                      {t('organizations.batchMove')}
                    </Button>
                    <Button size="small" onClick={() => setSelectedUserRowKeys([])}>
                      {t('common.clearAll')}
                    </Button>
                  </Space>
                </div>
              )}

              <Table
                rowKey="id"
                columns={columns}
                dataSource={users}
                components={{ header: { cell: ResizableTitle } }}
                loading={loading || organizationLoading}
                rowSelection={allowUserMove ? {
                  selectedRowKeys: selectedUserRowKeys,
                  onChange: (keys) => setSelectedUserRowKeys(keys),
                } : undefined}
                onRow={(record) => ({
                  draggable: allowUserMove,
                  onDragStart: (event) => {
                    setDraggingOrg(null)
                    setDropState(null)
                    setDraggingUser(record)
                    event.dataTransfer.setData('application/x-temperate-user', String(record.id))
                    event.dataTransfer.setData('text/plain', String(record.id))
                    event.dataTransfer.effectAllowed = 'move'
                  },
                  onDragEnd: () => {
                    setDraggingUser(null)
                    setDropState(null)
                  },
                  style: {
                    opacity: draggingUser?.id === record.id ? 0.52 : 1,
                  },
                })}
                scroll={{ x: tableScrollX }}
                tableLayout="fixed"
                pagination={{
                  current: page,
                  pageSize,
                  total,
                  onChange: (p) => setPage(p),
                  showTotal: (n) => t('common.total', { count: n }),
                  styles: { item: { borderRadius: 999 } },
                }}
                bordered={false}
                style={{ borderRadius: 12, overflow: 'hidden' }}
              />
            </>
          )}
        </section>
      </div>

      {/* Create / Edit User Modal */}
      <Modal
        title={mode === 'create' ? t('users.createUser') : t('users.editUser')}
        open={modalOpen}
        width={760}
        onOk={() => form.submit()}
        onCancel={() => setModalOpen(false)}
        confirmLoading={submitting}
        okText={t('common.save')}
        cancelText={t('common.cancel')}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={handleSubmit} style={{ marginTop: 16 }}>
          {mode === 'create' && (
            <Row gutter={12}>
              <Col xs={24} sm={12}>
                <Form.Item
                  label={t('users.username')}
                  name="username"
                  rules={[{ required: true, message: t('users.error.username') }]}
                >
                  <Input autoComplete="off" />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12}>
                <Form.Item
                  label={t('users.password')}
                  name="password"
                  rules={[
                    { required: true, message: t('users.error.password') },
                    { min: 6, message: t('users.error.passwordMin') },
                  ]}
                >
                  <Input.Password autoComplete="new-password" />
                </Form.Item>
              </Col>
            </Row>
          )}
          <Form.Item label={t('users.displayName')} name="display_name">
            <Input placeholder={t('users.displayNamePlaceholder')} />
          </Form.Item>
          {mode === 'edit' && (
            <Form.Item label={t('users.dailyAITokenBudget')} name="daily_ai_token_budget" extra={t('users.dailyAITokenBudgetHelp')}
              rules={[{ type: 'integer', min: 1, max: 0xffffffff }]}>
              <InputNumber min={1} max={0xffffffff} precision={0} placeholder={t('users.inheritAITokenBudget')} />
            </Form.Item>
          )}
          <Row gutter={12}>
            {!organizationsLocked && (
              <Col xs={24} sm={12}>
                <Form.Item label={t('users.organization')} name="organization_unit_id">
                  <TreeSelect
                    showSearch
                    placeholder={t('organizations.selectPlaceholder')}
                    treeData={organizationTreeSelectData}
                    treeDefaultExpandAll
                    treeNodeFilterProp="title"
                    style={{ width: '100%' }}
                  />
                </Form.Item>
              </Col>
            )}
            <Col xs={24} sm={12}>
              <Form.Item label={t('users.manager')} name="manager_user_id">
                <Select
                  allowClear
                  showSearch
                  placeholder={t('users.managerPlaceholder')}
                  options={managerUserOptions}
                  optionFilterProp="label"
                />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item label={t('users.roles')} name="role_ids">
            <Select
              mode="multiple"
              showSearch
              optionFilterProp="label"
              placeholder={t('roles.selectRoles')}
              options={roles.map((r) => ({ value: r.id, label: r.name }))}
              allowClear
            />
          </Form.Item>
          <Form.List name="role_scopes">
            {(fields, { add, remove }) => (
              <div style={{ border: '1px solid var(--glass-border)', borderRadius: 8, padding: 12, marginBottom: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <Typography.Text strong>{t('organizations.roleScopes')}</Typography.Text>
                  <Button size="small" icon={<PlusOutlined />} onClick={() => add({ include_descendants: true })}>
                    {t('common.create')}
                  </Button>
                </div>
                {fields.map((field) => (
                  <div key={field.key} className="org-role-scope-row">
                    <Form.Item {...field} name={[field.name, 'role_id']} style={{ marginBottom: 0 }}>
                      <Select
                        showSearch
                        optionFilterProp="label"
                        placeholder={t('organizations.role')}
                        options={roles.map((r) => ({ value: r.id, label: r.name }))}
                      />
                    </Form.Item>
                    <Form.Item {...field} name={[field.name, 'organization_unit_id']} style={{ marginBottom: 0 }}>
                      <TreeSelect
                        showSearch
                        placeholder={t('organizations.scope')}
                        treeData={organizationTreeSelectData}
                        treeDefaultExpandAll
                        treeNodeFilterProp="title"
                        style={{ width: '100%' }}
                      />
                    </Form.Item>
                    <Form.Item {...field} name={[field.name, 'include_descendants']} valuePropName="checked" style={{ marginBottom: 0 }}>
                      <Switch checkedChildren={t('organizations.childrenIncluded')} unCheckedChildren={t('organizations.selfOnly')} />
                    </Form.Item>
                    <Button type="text" danger icon={<DeleteOutlined />} onClick={() => remove(field.name)} />
                  </div>
                ))}
                {fields.length === 0 && <Typography.Text type="secondary">{t('organizations.noRoleScopes')}</Typography.Text>}
              </div>
            )}
          </Form.List>
          <Form.Item
            label={t('users.status')}
            name="disabled"
            valuePropName="checked"
            getValueProps={(v) => ({ checked: !v })}
            getValueFromEvent={(checked: boolean) => !checked}
          >
            <Switch checkedChildren={t('common.enabled')} unCheckedChildren={t('common.disabled')} />
          </Form.Item>
        </Form>
      </Modal>

      {grantDepartment && (
        <DepartmentGrantsModal key={grantDepartment.id} department={grantDepartment}
          canSet={canSetGrants} canListRoles={canListRoles} canRevoke={canRevokeGrants} onClose={() => setGrantDepartment(null)} />
      )}

      {/* Create / Edit Organization Modal */}
      <Modal
        title={organizationMode === 'create' ? t('organizations.create') : t('organizations.edit')}
        open={showOrganizationActions && organizationModalOpen}
        width={560}
        onOk={() => organizationForm.submit()}
        onCancel={closeOrganizationModal}
        confirmLoading={organizationSubmitting}
        okText={t('common.save')}
        cancelText={t('common.cancel')}
        destroyOnHidden
      >
        {organizationMode === 'edit' && editingOrganization?.system && (
          <Alert
            type="info"
            showIcon
            message={t('organizations.systemOrgLockedHint')}
            style={{ marginTop: 12 }}
          />
        )}
        <Form form={organizationForm} layout="vertical" onFinish={handleOrganizationSubmit} style={{ marginTop: 16 }}>
          <Form.Item label={t('organizations.parent')} name="parent_id">
            <TreeSelect
              allowClear
              showSearch
              disabled={organizationMode === 'edit' && editingOrganization?.system}
              treeData={parentOrganizationTreeData}
              treeDefaultExpandAll
              treeNodeFilterProp="title"
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Row gutter={12}>
            <Col xs={24} sm={14}>
              <Form.Item label={t('common.name')} name="name" rules={[{ required: true, message: t('organizations.error.name') }]}>
                <Input />
              </Form.Item>
            </Col>
            <Col xs={24} sm={10}>
              <Form.Item label={t('organizations.code')} name="code">
                <Input disabled={organizationMode === 'edit' && editingOrganization?.system} />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={12}>
            <Col xs={24} sm={16}>
              <Form.Item label={t('organizations.leader')} name="leader_user_id">
                <Select
                  allowClear
                  showSearch
                  placeholder={t('organizations.leaderPlaceholder')}
                  options={userOptions}
                  optionFilterProp="label"
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8}>
              <Form.Item label={t('organizations.sortOrder')} name="sort_order">
                <InputNumber style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item label={t('common.description')} name="description">
            <Input.TextArea rows={3} />
          </Form.Item>
          <Form.Item
            label={t('users.status')}
            name="disabled"
            valuePropName="checked"
            getValueProps={(value) => ({ checked: !value })}
            getValueFromEvent={(checked: boolean) => !checked}
          >
            <Switch disabled={organizationMode === 'edit' && editingOrganization?.system} checkedChildren={t('common.enabled')} unCheckedChildren={t('common.disabled')} />
          </Form.Item>
        </Form>
      </Modal>

      {/* Quick Move Parent Organization Modal */}
      <Modal
        title={movingOrganization ? t('organizations.moveParentTitle', { name: movingOrganization.name }) : t('organizations.moveParent')}
        open={showOrganizationActions && moveOrgOpen}
        onOk={handleMoveOrganizationSubmit}
        onCancel={() => {
          setMoveOrgOpen(false)
          setMovingOrganization(null)
        }}
        confirmLoading={moveOrgSubmitting}
        okText={t('common.save')}
        cancelText={t('common.cancel')}
        destroyOnHidden
      >
        <div style={{ marginTop: 16 }}>
          <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>
            {t('organizations.parent')}
          </Typography.Text>
          <TreeSelect
            allowClear
            showSearch
            value={moveOrgParentID}
            onChange={(val) => setMoveOrgParentID(val)}
            placeholder={t('organizations.selectPlaceholder')}
            treeData={moveParentTreeData}
            treeDefaultExpandAll
            treeNodeFilterProp="title"
            style={{ width: '100%' }}
          />
        </div>
      </Modal>

      {/* Batch Move Users to Organization Modal */}
      <Modal
        title={t('organizations.batchMoveTitle', { count: selectedUserRowKeys.length })}
        open={allowUserMove && batchMoveOpen}
        onOk={handleBatchMoveUsers}
        onCancel={() => setBatchMoveOpen(false)}
        confirmLoading={batchMoving}
        okButtonProps={{ disabled: !batchMoveTargetID }}
        okText={t('common.confirm')}
        cancelText={t('common.cancel')}
        destroyOnHidden
      >
        <div style={{ marginTop: 16 }}>
          <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>
            {t('organizations.targetOrganization')}
          </Typography.Text>
          <TreeSelect
            showSearch
            value={batchMoveTargetID}
            onChange={(val) => setBatchMoveTargetID(val)}
            placeholder={t('organizations.selectPlaceholder')}
            treeData={organizationTreeSelectData}
            treeDefaultExpandAll
            treeNodeFilterProp="title"
            style={{ width: '100%' }}
          />
        </div>
      </Modal>

      {/* Right-click Organization Context Menu */}
      <Dropdown
        open={showOrganizationActions && organizationContextMenu.open}
        menu={{ items: organizationContextMenuItems, onClick: handleOrganizationContextMenuClick }}
        trigger={['contextMenu']}
        onOpenChange={(open) => setOrganizationContextMenu((current) => ({ ...current, open }))}
      >
        <span
          style={{
            position: 'fixed',
            left: organizationContextMenu.x,
            top: organizationContextMenu.y,
            width: 1,
            height: 1,
          }}
        />
      </Dropdown>
    </div>
  )
}

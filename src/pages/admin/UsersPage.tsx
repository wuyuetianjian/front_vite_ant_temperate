import {
  useCallback, useEffect, useMemo, useRef, useState,
  type DragEvent as ReactDragEvent,
  type Key as ReactKey,
  type MouseEvent as ReactMouseEvent,
  type ThHTMLAttributes,
} from 'react'
import {
  Button, Dropdown, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Switch,
  Table, Tag, Tree, TreeSelect, Typography, message, type MenuProps, type TableProps, type TreeDataNode,
} from 'antd'
import {
  DeleteOutlined, EditOutlined, KeyOutlined, PlusOutlined,
  ReloadOutlined, SafetyCertificateOutlined, SearchOutlined,
} from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { usersApi } from '../../api/users'
import { rolesApi } from '../../api/roles'
import { organizationsApi } from '../../api/organizations'
import { authApi } from '../../api/auth'
import { ssoApi } from '../../api/sso'
import { apiError } from '../../api/client'
import { useSystemSettingsStore } from '../../store/systemSettings'
import config from '../../config'
import type { User, Role, SSOProvider, OrganizationUnit } from '../../types'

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
  id: 70,
  username: 150,
  display_name: 150,
  email: 180,
  organization: 180,
  roles: 220,
  source: 220,
  status: 90,
  totp_enabled: 110,
  actions: 180,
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

function organizationName(unit: OrganizationUnit) {
  return unit.code ? `${unit.name} (${unit.code})` : unit.name
}

function userName(user?: User | null) {
  if (!user) return ''
  return user.display_name || user.username
}

function toTreeData(
  items: OrganizationUnit[],
  onUserDrop: (unit: OrganizationUnit, event: ReactDragEvent<HTMLSpanElement>) => void,
): TreeDataNode[] {
  return items.map((unit) => ({
    key: unit.id,
    title: (
      <span
        onDragOver={(event) => {
          if (unit.disabled) return
          event.preventDefault()
        }}
        onDrop={(event) => onUserDrop(unit, event)}
        style={{ display: 'inline-block', width: '100%' }}
      >
        {unit.name}
      </span>
    ),
    children: toTreeData(unit.children ?? [], onUserDrop),
  }))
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

function hasNestedOrganizations(items: OrganizationUnit[]): boolean {
  return items.some((unit) => (unit.children ?? []).length > 0 || hasNestedOrganizations(unit.children ?? []))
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

async function loadOrganizationTreeData(): Promise<OrganizationUnit[]> {
  const treeReply = await organizationsApi.tree({ include_disabled: true })
  const treeOrganizations = normalizeOrganizationUnits(treeReply.organizations ?? [])
  if (treeOrganizations.length !== 1 || hasNestedOrganizations(treeOrganizations)) {
    return treeOrganizations
  }

  const organizations: OrganizationUnit[] = []
  let total = Number.POSITIVE_INFINITY
  let pageToken = 0
  while (organizations.length < total) {
    const reply = await organizationsApi.list({
      include_disabled: true,
      page_size: config.defaultPageSize,
      page_token: pageToken,
    })
    organizations.push(...(reply.organizations ?? []))
    total = reply.total
    pageToken += config.defaultPageSize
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
  const [users, setUsers] = useState<User[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [tableSearch, setTableSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [organizationLoading, setOrganizationLoading] = useState(false)
  const [roles, setRoles] = useState<Role[]>([])
  const [userChoices, setUserChoices] = useState<User[]>([])
  const [organizations, setOrganizations] = useState<OrganizationUnit[]>([])
  const [selectedOrganizationID, setSelectedOrganizationID] = useState<number | null>(null)
  const [expandedOrganizationKeys, setExpandedOrganizationKeys] = useState<TreeKey[]>([])
  const [includeDescendants, setIncludeDescendants] = useState(true)
  const [draggingUserID, setDraggingUserID] = useState<number | null>(null)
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
  const [resetSubmitting, setResetSubmitting] = useState(false)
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

  const organizationTreeSelectData = useMemo(() => toTreeSelectData(organizations), [organizations])
  const selectedOrganization = useMemo(() => {
    return findOrganization(organizations, selectedOrganizationID)
  }, [organizations, selectedOrganizationID])

  const selectedOrganizationPath = useMemo(() => {
    return findOrganizationPath(organizations, selectedOrganizationID)
  }, [organizations, selectedOrganizationID])

  const organizationLabel = (unit?: OrganizationUnit | null) => {
    if (!unit) return ''
    return organizationName(unit)
  }

  const parentOrganizationTreeData = useMemo(() => {
    return toParentTreeSelectData(organizations, editingOrganization?.id ?? selectedOrganization?.id ?? null)
  }, [editingOrganization, organizations, selectedOrganization])

  const sourceLabel = (source: string) => {
    const normalized = (source || 'local').toLowerCase()
    return sourceLabels[normalized] ?? (source || 'Local')
  }

  const roleScopeLabels = (scopes: User['role_scopes']) => {
    return (scopes ?? []).map((scope) => `${scope.role?.name ?? scope.role_id}@${scope.organization_unit?.name ?? scope.organization_unit_id}:${scope.include_descendants}`)
  }

  const formRoleScopeLabels = (scopes: FormValues['role_scopes']) => {
    return normalizeRoleScopes(scopes).map((scope) => `${scope.role_id}@${scope.organization_unit_id}:${scope.include_descendants}`)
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

  const load = useCallback(async (
    p = page,
    q = tableSearch,
    orgID = selectedOrganizationID,
    descendants = includeDescendants,
  ) => {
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
  }, [includeDescendants, page, pageSize, selectedOrganizationID, tableSearch])

  const loadUserChoices = useCallback(async () => {
    const nextUsers: User[] = []
    let total = Number.POSITIVE_INFINITY
    let pageToken = 0
    while (nextUsers.length < total) {
      const res = await usersApi.list({ page_size: config.defaultPageSize, page_token: pageToken })
      nextUsers.push(...(res.users ?? []))
      total = res.total
      pageToken += config.defaultPageSize
    }
    setUserChoices(nextUsers)
  }, [])

  const loadOrganizationsForSelection = useCallback(async (selectedID: number | null) => {
    setOrganizationLoading(true)
    try {
      const nextOrganizations = await loadOrganizationTreeData()
      setOrganizations(nextOrganizations)
      setExpandedOrganizationKeys((currentKeys) => {
        return normalizeExpandedKeys([...currentKeys, ...expandableOrganizationKeys(nextOrganizations)], nextOrganizations, selectedID)
      })
      if (!selectedID) {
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
  }, [])

  const loadOrganizations = useCallback(() => {
    return loadOrganizationsForSelection(selectedOrganizationIDRef.current)
  }, [loadOrganizationsForSelection])

  const handleUserDropToOrganization = useCallback(async (unit: OrganizationUnit, event: ReactDragEvent<HTMLSpanElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (unit.disabled) return
    const userID = Number(event.dataTransfer.getData('text/plain') || draggingUserID)
    if (!userID) return
    try {
      await usersApi.assignOrganization(userID, unit.id)
      message.success(t('common.success'))
      setSelectedOrganizationID(unit.id)
      setPage(1)
      await loadOrganizationsForSelection(unit.id)
      await load(1, tableSearch, unit.id)
    } catch (err) {
      message.error(apiError(err))
    } finally {
      setDraggingUserID(null)
    }
  }, [draggingUserID, load, loadOrganizationsForSelection, t, tableSearch])

  const treeData = useMemo(() => {
    return toTreeData(organizations, handleUserDropToOrganization)
  }, [handleUserDropToOrganization, organizations])

  const handleSearch = (value: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      setPage(1)
      setTableSearch(value)
    }, 300)
  }

  useEffect(() => { load() }, [load])
  useEffect(() => {
    rolesApi.list({ page_size: 100 }).then((r) => setRoles(r.roles))
    ssoApi.list(true).then(setSsoProviders).catch(() => setSsoProviders([]))
    loadOrganizations()
    loadUserChoices().catch((err) => message.error(apiError(err)))
  }, [loadOrganizations, loadUserChoices])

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
          organization_unit_id: values.organization_unit_id ?? selectedOrganizationID ?? rootOrganizationID,
          manager_user_id: values.manager_user_id,
        })
        const scopes = normalizeRoleScopes(values.role_scopes)
        if (scopes.length > 0) {
          await usersApi.setRoleScopes(created.id, scopes)
        }
      } else if (editing) {
        const beforeRoles = (editing.roles ?? [])
          .filter((r) => r.name !== '_effective').map((r) => r.name).sort()
        const afterRoles = roles
          .filter((r) => (values.role_ids ?? []).includes(r.id)).map((r) => r.name).sort()
        const before: Record<string, unknown> = {
          display_name: editing.display_name ?? '',
          disabled: editing.disabled ?? false,
          organization_unit_id: editing.organization_unit_id ?? 0,
          manager_user_id: editing.manager_user_id ?? 0,
          roles: beforeRoles,
          role_scopes: roleScopeLabels(editing.role_scopes ?? []),
        }
        const after: Record<string, unknown> = {
          display_name: values.display_name ?? '',
          disabled: values.disabled ?? false,
          organization_unit_id: values.organization_unit_id ?? rootOrganizationID ?? 0,
          manager_user_id: values.manager_user_id ?? 0,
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
          organization_unit_id: values.organization_unit_id ?? selectedOrganizationID ?? rootOrganizationID,
          manager_user_id: values.manager_user_id,
        }, detail)
        await usersApi.setRoleScopes(editing.id, normalizeRoleScopes(values.role_scopes))
      }
      message.success(t('common.success'))
      setModalOpen(false)
      load()
      loadOrganizations()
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
      load()
      loadUserChoices()
    } catch (err) {
      message.error(apiError(err))
    }
  }

  const openCreateOrganization = (parentID?: number) => {
    setOrganizationMode('create')
    setEditingOrganization(null)
    organizationForm.resetFields()
    organizationForm.setFieldsValue({
      parent_id: parentID ?? selectedOrganizationID ?? undefined,
      leader_user_id: undefined,
      disabled: false,
      sort_order: 0,
    })
    setOrganizationModalOpen(true)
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
        setOrganizations((current) => mergeOrganizationIntoTree(current, updated))
        setExpandedOrganizationKeys((keys) => normalizeExpandedKeys(keys, organizations, nextSelectedID))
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

  const handleOrganizationDelete = async (target = selectedOrganization) => {
    if (!target) return
    try {
      await organizationsApi.delete(target.id)
      message.success(t('common.success'))
      selectedOrganizationIDRef.current = rootOrganizationID ?? null
      setSelectedOrganizationID(rootOrganizationID ?? null)
      await loadOrganizationsForSelection(rootOrganizationID ?? null)
      await load(1, search, rootOrganizationID ?? null)
    } catch (err) {
      message.error(apiError(err))
    }
  }

  const organizationContextMenuItems: MenuProps['items'] = [
    {
      key: 'create-root',
      icon: <PlusOutlined />,
      label: t('organizations.create'),
    },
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
    { type: 'divider' },
    {
      key: 'delete',
      icon: <DeleteOutlined />,
      label: t('common.delete'),
      danger: true,
      disabled: !!findOrganization(organizations, organizationContextMenu.organizationID)?.system,
    },
  ]

  const handleOrganizationContextMenuClick: MenuProps['onClick'] = ({ key }) => {
    const organization = findOrganization(organizations, organizationContextMenu.organizationID)
    if (key === 'create-root') {
      openCreateOrganization()
      setOrganizationContextMenu((current) => ({ ...current, open: false }))
      return
    }
    if (!organization) {
      setOrganizationContextMenu((current) => ({ ...current, open: false }))
      return
    }
    if (key === 'create-child') {
      openCreateOrganization(organization.id)
    }
    if (key === 'edit') {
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
    }
    if (key === 'delete' && !organization.system) {
      Modal.confirm({
        title: t('organizations.deleteConfirm', { name: organization.name }),
        okText: t('common.delete'),
        okButtonProps: { danger: true },
        cancelText: t('common.cancel'),
        onOk: () => handleOrganizationDelete(organization),
      })
    }
    setOrganizationContextMenu((current) => ({ ...current, open: false }))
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
    setResetSubmitting(true)
    try {
      const result = await usersApi.resetPassword(user.id)
      message.success(t('users.resetPasswordSuccess'))
      Modal.success({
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
      setResetSubmitting(false)
    }
  }

  const handleDeleteAuthSource = (user: User, source: string) => {
    Modal.confirm({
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
    { key: 'id', title: t('common.id'), dataIndex: 'id', minWidth: 60 },
    { key: 'username', title: t('users.username'), dataIndex: 'username', ellipsis: true, minWidth: 120 },
    { key: 'display_name', title: t('users.displayName'), dataIndex: 'display_name', ellipsis: true, minWidth: 120,
      render: (v) => v || <Typography.Text type="secondary">—</Typography.Text> },
    { key: 'email', title: t('users.email'), dataIndex: 'email', ellipsis: true, minWidth: 140,
      render: (v) => v || <Typography.Text type="secondary">—</Typography.Text> },
    { key: 'organization', title: t('users.organization'), dataIndex: 'organization_unit', ellipsis: true, minWidth: 150,
      render: (org: OrganizationUnit | undefined, record) => org?.name || organizationOptions.find((option) => option.value === record.organization_unit_id)?.label || <Typography.Text type="secondary">—</Typography.Text> },
    { key: 'effective_leader', title: t('users.effectiveLeader'), dataIndex: 'effective_leader_user', ellipsis: true, minWidth: 150,
      render: (leader: User | undefined) => userName(leader) || <Typography.Text type="secondary">—</Typography.Text> },
    {
      key: 'roles',
      title: t('users.roles'),
      dataIndex: 'roles',
      minWidth: 160,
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
      minWidth: 170,
      render: (_: unknown, record: User) => {
        const colorMap: Record<string, string> = { local: 'default', ldap: 'cyan', oidc: 'geekblue', saml1: 'purple', saml2: 'purple' }
        const sources = record.auth_sources?.length ? record.auth_sources : [record.source || 'local']
        const canDeleteSource = sources.length > 1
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
      minWidth: 90,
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
      minWidth: totpSystemEnabled ? 200 : 160,
      render: (_: unknown, record: User) => (
        <Space>
          <Button type="text" size="small" icon={<EditOutlined />} onClick={() => openEdit(record)} />
          {(record.source || 'local') === 'local' && (
            <Popconfirm
              title={t('users.resetPasswordConfirm', { name: record.username })}
              onConfirm={() => handleResetPassword(record)}
            >
              <Button
                type="text"
                size="small"
                icon={<KeyOutlined />}
                title={t('users.resetPassword')}
                loading={resetSubmitting}
              />
            </Popconfirm>
          )}
          {totpSystemEnabled && record.totp_enabled && (
            <Popconfirm
              title={t('twoFactor.adminResetConfirm', { name: record.username })}
              onConfirm={() => handleAdminReset2FA(record)}
            >
              <Button type="text" size="small" icon={<SafetyCertificateOutlined />} title={t('twoFactor.adminReset')} />
            </Popconfirm>
          )}
          <Popconfirm
            title={t('users.deleteConfirm', { name: record.username })}
            onConfirm={() => handleDelete(record.id)}
            disabled={record.system}
          >
            <Button type="text" size="small" danger icon={<DeleteOutlined />} disabled={record.system} />
          </Popconfirm>
        </Space>
      ),
    },
  ]

  const columns = baseColumns.map((column) => {
    const width = columnWidths[column.key] ?? DEFAULT_COLUMN_WIDTHS[column.key] ?? 120
    const minWidth = column.minWidth ?? 80
    return {
      ...column,
      width,
      onHeaderCell: () => ({
        width,
        minWidth,
        onResize: (nextWidth: number) => handleResizeColumn(column.key, nextWidth),
      }),
    }
  }) as TableProps<User>['columns']

  const tableScrollX = baseColumns.reduce((sum, column) => {
    return sum + (columnWidths[column.key] ?? DEFAULT_COLUMN_WIDTHS[column.key] ?? 120)
  }, 0)

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Typography.Title level={4} style={{ margin: 0 }}>{t('users.title')}</Typography.Title>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={() => { loadOrganizations(); load() }}>{t('common.refresh')}</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            {t('users.createUser')}
          </Button>
        </Space>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 330px) minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
        <section
          className="glass temperate-org-tree-pane"
          style={{ minHeight: 560, padding: 8, borderRadius: 8 }}
          onContextMenu={(event) => {
            if (event.target !== event.currentTarget) return
            event.preventDefault()
            setOrganizationContextMenu({
              open: true,
              x: event.clientX,
              y: event.clientY,
              organizationID: null,
            })
          }}
        >
          <Tree
            className="temperate-org-tree"
            blockNode
            expandedKeys={expandedOrganizationKeys}
            onExpand={(keys) => setExpandedOrganizationKeys([...keys])}
            selectedKeys={selectedOrganizationID ? [selectedOrganizationID] : []}
            treeData={treeData}
            onRightClick={({ event, node }) => {
              const organizationID = Number(node.key)
              if (!organizationID) return
              event.preventDefault()
              selectedOrganizationIDRef.current = organizationID
              setSelectedOrganizationID(organizationID)
              setOrganizationContextMenu({
                open: true,
                x: event.clientX,
                y: event.clientY,
                organizationID,
              })
            }}
            onSelect={(keys) => {
              const next = Number(keys[0])
              if (next) {
                selectedOrganizationIDRef.current = next
                setSelectedOrganizationID(next)
                setExpandedOrganizationKeys((keys) => normalizeExpandedKeys(keys, organizations, next))
                setPage(1)
              }
            }}
          />
        </section>

        <section style={{ minWidth: 0 }}>
          <div className="glass" style={{ padding: 12, borderRadius: 8, marginBottom: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <Space wrap>
                <Typography.Text strong>
                  {selectedOrganization ? organizationLabel(selectedOrganization) : t('organizations.noSelection')}
                </Typography.Text>
                <Switch
                  size="small"
                  checked={includeDescendants}
                  checkedChildren={t('organizations.childrenIncluded')}
                  unCheckedChildren={t('organizations.selfOnly')}
                  onChange={(checked) => {
                    setIncludeDescendants(checked)
                    setPage(1)
                  }}
                />
              </Space>
              {selectedOrganizationPath.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flexWrap: 'wrap' }}>
                  <Typography.Text type="secondary">{t('organizations.hierarchyPath')}</Typography.Text>
                  <Typography.Text strong style={{ overflowWrap: 'anywhere' }}>
                    {selectedOrganizationPath.map((unit) => unit.name).join(' / ')}
                  </Typography.Text>
                </div>
              )}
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
            </div>
          </div>

          <Table
            rowKey="id"
            columns={columns}
            dataSource={users}
            components={{ header: { cell: ResizableTitle } }}
            loading={loading || organizationLoading}
            onRow={(record) => ({
              draggable: true,
              onDragStart: (event) => {
                setDraggingUserID(record.id)
                event.dataTransfer.setData('text/plain', String(record.id))
                event.dataTransfer.effectAllowed = 'move'
              },
              onDragEnd: () => setDraggingUserID(null),
              style: {
                cursor: 'grab',
                opacity: draggingUserID === record.id ? 0.56 : 1,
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
        </section>
      </div>

      <Modal
        title={mode === 'create' ? t('users.createUser') : t('users.editUser')}
        open={modalOpen}
        width={760}
        onOk={() => form.submit()}
        onCancel={() => setModalOpen(false)}
        confirmLoading={submitting}
        okText={t('common.save')}
        cancelText={t('common.cancel')}
        destroyOnClose
      >
        <Form form={form} layout="vertical" onFinish={handleSubmit} style={{ marginTop: 16 }}>
          {mode === 'create' && (
            <Form.Item
              label={t('users.username')}
              name="username"
              rules={[{ required: true, message: t('users.error.username') }]}
            >
              <Input autoComplete="off" />
            </Form.Item>
          )}
          {mode === 'create' && (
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
          )}
          <Form.Item label={t('users.displayName')} name="display_name">
            <Input placeholder={t('users.displayNamePlaceholder')} />
          </Form.Item>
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
          <Form.Item label={t('users.manager')} name="manager_user_id">
            <Select
              allowClear
              showSearch
              placeholder={t('users.managerPlaceholder')}
              options={managerUserOptions}
              optionFilterProp="label"
            />
          </Form.Item>
          <Form.Item label={t('users.roles')} name="role_ids">
            <Select
              mode="multiple"
              placeholder={t('roles.selectRoles')}
              options={roles.map((r) => ({ value: r.id, label: r.name }))}
              allowClear
            />
          </Form.Item>
          <Form.List name="role_scopes">
            {(fields, { add, remove }) => (
              <div style={{ border: '1px solid var(--glass-border)', borderRadius: 8, padding: 12, marginBottom: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <Typography.Text strong>{t('organizations.roleScopes')}</Typography.Text>
                  <Button size="small" icon={<PlusOutlined />} onClick={() => add({ include_descendants: true })}>
                    {t('common.create')}
                  </Button>
                </div>
                {fields.map((field) => (
                  <Space key={field.key} align="baseline" style={{ display: 'flex', marginBottom: 8 }}>
                    <Form.Item {...field} name={[field.name, 'role_id']} style={{ flex: 1, marginBottom: 0 }}>
                      <Select placeholder={t('organizations.role')} options={roles.map((r) => ({ value: r.id, label: r.name }))} />
                    </Form.Item>
                    <Form.Item {...field} name={[field.name, 'organization_unit_id']} style={{ flex: 1, marginBottom: 0 }}>
                      <TreeSelect
                        showSearch
                        placeholder={t('organizations.scope')}
                        treeData={organizationTreeSelectData}
                        treeDefaultExpandAll
                        treeNodeFilterProp="title"
                        style={{ minWidth: 180 }}
                      />
                    </Form.Item>
                    <Form.Item {...field} name={[field.name, 'include_descendants']} valuePropName="checked" style={{ marginBottom: 0 }}>
                      <Switch checkedChildren={t('organizations.childrenIncluded')} unCheckedChildren={t('organizations.selfOnly')} />
                    </Form.Item>
                    <Button type="text" danger icon={<DeleteOutlined />} onClick={() => remove(field.name)} />
                  </Space>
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

      <Modal
        title={organizationMode === 'create' ? t('organizations.create') : t('organizations.edit')}
        open={organizationModalOpen}
        onOk={() => organizationForm.submit()}
        onCancel={closeOrganizationModal}
        confirmLoading={organizationSubmitting}
        okText={t('common.save')}
        cancelText={t('common.cancel')}
        destroyOnClose
      >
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
          <Form.Item label={t('common.name')} name="name" rules={[{ required: true, message: t('organizations.error.name') }]}>
            <Input />
          </Form.Item>
          <Form.Item label={t('organizations.code')} name="code">
            <Input disabled={organizationMode === 'edit' && editingOrganization?.system} />
          </Form.Item>
          <Form.Item label={t('common.description')} name="description">
            <Input.TextArea rows={3} />
          </Form.Item>
          <Form.Item label={t('organizations.leader')} name="leader_user_id">
            <Select
              allowClear
              showSearch
              placeholder={t('organizations.leaderPlaceholder')}
              options={userOptions}
              optionFilterProp="label"
            />
          </Form.Item>
          <Form.Item label={t('organizations.sortOrder')} name="sort_order">
            <InputNumber style={{ width: '100%' }} />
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

      <Dropdown
        open={organizationContextMenu.open}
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

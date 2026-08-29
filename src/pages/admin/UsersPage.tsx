import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ThHTMLAttributes } from 'react'
import {
  Button, Form, Input, Modal, Popconfirm, Select, Space, Switch,
  Table, Tag, Typography, message, type TableProps,
} from 'antd'
import { PlusOutlined, EditOutlined, DeleteOutlined, KeyOutlined, SafetyCertificateOutlined, SearchOutlined } from '@ant-design/icons'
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
  role_scopes?: Array<{ role_id?: number; organization_unit_id?: number; include_descendants?: boolean }>
}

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

export default function UsersPage() {
  const { t } = useTranslation()
  const [users, setUsers] = useState<User[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [roles, setRoles] = useState<Role[]>([])
  const [organizations, setOrganizations] = useState<OrganizationUnit[]>([])
  const [ssoProviders, setSsoProviders] = useState<SSOProvider[]>([])
  const [modalOpen, setModalOpen] = useState(false)
  const [mode, setMode] = useState<FormMode>('create')
  const [editing, setEditing] = useState<User | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [resetSubmitting, setResetSubmitting] = useState(false)
  const [columnWidths, setColumnWidths] = useState(() => ({ ...DEFAULT_COLUMN_WIDTHS }))
  const [form] = Form.useForm<FormValues>()
  const totpSystemEnabled = useSystemSettingsStore((s) => s.settings.totp_enabled)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const pageSize = config.defaultPageSize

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
    const visit = (items: OrganizationUnit[], depth = 0) => {
      items.forEach((unit) => {
        const prefix = depth > 0 ? `${'  '.repeat(depth)}- ` : ''
        result.push({
          value: unit.id,
          label: `${prefix}${unit.code ? `${unit.name} (${unit.code})` : unit.name}`,
          disabled: unit.disabled,
        })
        visit(unit.children ?? [], depth + 1)
      })
    }
    visit(organizations)
    return result
  }, [organizations])

  const rootOrganizationID = useMemo(() => {
    return organizations.find((unit) => unit.code === 'root')?.id ?? organizations[0]?.id
  }, [organizations])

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

  const load = async (p = page, q = search) => {
    setLoading(true)
    try {
      const params: { page_size: number; page_token: number; search?: string } = {
        page_size: pageSize,
        page_token: (p - 1) * pageSize,
      }
      if (q) params.search = q
      const res = await usersApi.list(params)
      setUsers(res.users)
      setTotal(res.total)
    } finally {
      setLoading(false)
    }
  }

  const handleSearch = (value: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      setPage(1)
      load(1, value)
    }, 300)
  }

  useEffect(() => { load() }, [page])
  useEffect(() => {
    rolesApi.list({ page_size: 100 }).then((r) => setRoles(r.roles))
    ssoApi.list(true).then(setSsoProviders).catch(() => setSsoProviders([]))
    organizationsApi.tree({ include_disabled: true }).then((r) => setOrganizations(r.organizations ?? [])).catch(() => setOrganizations([]))
  }, [])

  const openCreate = () => {
    setMode('create')
    setEditing(null)
    form.resetFields()
    form.setFieldsValue({ disabled: false, role_ids: [], organization_unit_id: rootOrganizationID, role_scopes: [] })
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
          organization_unit_id: values.organization_unit_id,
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
          roles: beforeRoles,
          role_scopes: roleScopeLabels(editing.role_scopes ?? []),
        }
        const after: Record<string, unknown> = {
          display_name: values.display_name ?? '',
          disabled: values.disabled ?? false,
          organization_unit_id: values.organization_unit_id ?? rootOrganizationID ?? 0,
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
          organization_unit_id: values.organization_unit_id,
        }, detail)
        await usersApi.setRoleScopes(editing.id, normalizeRoleScopes(values.role_scopes))
      }
      message.success(t('common.success'))
      setModalOpen(false)
      load()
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
    } catch (err) {
      message.error(apiError(err))
    }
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
          <Input
            prefix={<SearchOutlined style={{ color: 'var(--ant-color-text-quaternary)' }} />}
            placeholder={t('users.searchPlaceholder')}
            allowClear
            style={{ width: 220 }}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              handleSearch(e.target.value)
            }}
          />
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            {t('users.createUser')}
          </Button>
        </Space>
      </div>

      <Table
        rowKey="id"
        columns={columns}
        dataSource={users}
        components={{ header: { cell: ResizableTitle } }}
        loading={loading}
        scroll={{ x: tableScrollX }}
        tableLayout="fixed"
        pagination={{
          current: page,
          pageSize,
          total,
          onChange: (p) => { setPage(p); load(p, search) },
          showTotal: (n) => t('common.total', { count: n }),
          styles: { item: { borderRadius: 999 } },
        }}
        bordered={false}
        style={{ borderRadius: 12, overflow: 'hidden' }}
      />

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
            <Select
              showSearch
              placeholder={t('organizations.selectPlaceholder')}
              options={organizationOptions}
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
                      <Select showSearch placeholder={t('organizations.scope')} options={organizationOptions} optionFilterProp="label" />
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

    </div>
  )
}

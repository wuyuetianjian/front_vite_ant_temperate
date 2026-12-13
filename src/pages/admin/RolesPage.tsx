import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  App as AntdApp, Button, Form, Input, Modal, Popconfirm, Select, Space,
  Tag, Tooltip, Typography, type TableProps,
} from 'antd'
import {
  PlusOutlined, EditOutlined, DeleteOutlined, SafetyOutlined,
  ApartmentOutlined, ReloadOutlined, SearchOutlined,
} from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import './account-lists.css'
import { rolesApi } from '../../api/roles'
import { apiError } from '../../api/client'
import config from '../../config'
import { listAllPermissions, listAllRoles } from '../../api/options'
import { useListPagination, type ListPageRequest } from '../../hooks/useListPagination'
import ListTable from '../../components/ListTable'
import type { Role, Permission } from '../../types'

export default function RolesPage() {
  const { t } = useTranslation()
  const { message } = AntdApp.useApp()
  const [search, setSearch] = useState('')
  const [allPerms, setAllPerms] = useState<Permission[]>([])
  const [allRoles, setAllRoles] = useState<Role[]>([])
  const [optionRevision, setOptionRevision] = useState(0)
  const [optionsLoading, setOptionsLoading] = useState(true)
  const [optionsReady, setOptionsReady] = useState(false)

  const [createOpen, setCreateOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [permOpen, setPermOpen] = useState(false)
  const [inheritOpen, setInheritOpen] = useState(false)
  const [editing, setEditing] = useState<Role | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const [createForm] = Form.useForm()
  const [editForm] = Form.useForm()
  const [permForm] = Form.useForm()
  const [inheritForm] = Form.useForm()
  const selectedPermIds = Form.useWatch('permission_ids', permForm) as number[] | undefined

  const pageSize = config.defaultPageSize
  const fetchPage = useCallback(async ({ page_size, page_token, signal }: ListPageRequest) => {
    const res = await rolesApi.list({ page_size, page_token, search }, signal)
    return { items: res.roles ?? [], total: res.total ?? 0 }
  }, [search])
  const list = useListPagination(fetchPage, pageSize)
  const { items: roles, total, page, setPage, loading, error, reload } = list
  useEffect(() => { if (error) message.error(apiError(error)) }, [error, message])
  useEffect(() => {
    let active = true
    setOptionsReady(false)
    setOptionsLoading(true)
    Promise.all([listAllPermissions(), listAllRoles()]).then(([permissions, roles]) => {
      if (!active) return
      setAllPerms(permissions)
      setAllRoles(roles)
      setOptionsReady(true)
    }).catch((error: unknown) => {
      if (active) message.error(apiError(error))
    }).finally(() => { if (active) setOptionsLoading(false) })
    return () => { active = false }
  }, [message, optionRevision])

  const refresh = () => {
    reload()
    setOptionRevision((revision) => revision + 1)
  }

  const groupedPermOptions = useMemo(() => {
    const groups = new Map<string, Array<{ value: number; label: string }>>()
    allPerms.forEach((p) => {
      const mod = p.module || 'other'
      const list = groups.get(mod) ?? []
      list.push({
        value: p.id,
        label: `${p.module}:${p.action}${p.description ? ` — ${p.description}` : ''}`,
      })
      groups.set(mod, list)
    })
    return Array.from(groups.entries()).map(([moduleName, options]) => ({
      label: moduleName,
      options,
    }))
  }, [allPerms])

  const openAssignPerms = (record: Role) => {
    setEditing(record)
    permForm.setFieldsValue({ permission_ids: record.permissions?.map((p) => p.id) ?? [] })
    setPermOpen(true)
  }

  const handleCreate = async (values: { name: string; description?: string; permission_ids?: number[]; inherited_role_ids?: number[] }) => {
    setSubmitting(true)
    try {
      await rolesApi.create(values)
      message.success(t('common.success'))
      setCreateOpen(false)
      createForm.resetFields()
      refresh()
    } catch (err) { message.error(apiError(err)) }
    finally { setSubmitting(false) }
  }

  const handleEdit = async (values: { description?: string }) => {
    if (!editing) return
    setSubmitting(true)
    try {
      await rolesApi.update(editing.id, values)
      message.success(t('common.success'))
      setEditOpen(false)
      refresh()
    } catch (err) { message.error(apiError(err)) }
    finally { setSubmitting(false) }
  }

  const handleAssignPerms = async (values: { permission_ids: number[] }) => {
    if (!editing || !optionsReady || optionsLoading) return
    setSubmitting(true)
    try {
      await rolesApi.assignPermissions(editing.id, values.permission_ids ?? [])
      message.success(t('common.success'))
      setPermOpen(false)
      refresh()
    } catch (err) { message.error(apiError(err)) }
    finally { setSubmitting(false) }
  }

  const handleSetInherit = async (values: { inherited_role_ids: number[] }) => {
    if (!editing || !optionsReady || optionsLoading) return
    setSubmitting(true)
    try {
      await rolesApi.setInheritances(editing.id, values.inherited_role_ids ?? [])
      message.success(t('common.success'))
      setInheritOpen(false)
      refresh()
    } catch (err) { message.error(apiError(err)) }
    finally { setSubmitting(false) }
  }

  const handleDelete = async (id: number) => {
    try {
      await rolesApi.delete(id)
      message.success(t('common.success'))
      refresh()
    } catch (err) { message.error(apiError(err)) }
  }

  const columns: TableProps<Role>['columns'] = [
    { title: t('common.id'), dataIndex: 'id', width: 70 },
    {
      title: t('roles.name'), dataIndex: 'name', ellipsis: true,
      render: (v, r) => <Space size={4}><Typography.Text strong>{v}</Typography.Text>{r.system && <Tag color="blue">{t('common.system')}</Tag>}</Space>,
    },
    { title: t('common.description'), dataIndex: 'description', ellipsis: true,
      render: (v) => v || <Typography.Text type="secondary">—</Typography.Text> },
    {
      title: t('roles.permissions'), dataIndex: 'permissions', width: 110,
      render: (perms: Permission[], record) => (
        <Tooltip title={t('roles.clickToAssign')}>
          <Button
            type="link"
            size="small"
            aria-label={t('roles.clickToAssign')}
            onClick={() => openAssignPerms(record)}
          >
            {perms?.length ?? 0}
          </Button>
        </Tooltip>
      ),
    },
    {
      title: t('roles.inheritedRoles'), dataIndex: 'inherited_roles',
      render: (inherited: Role[]) => (
        inherited?.length ? (
          <Space wrap size={4}>
            {inherited.map((r) => <Tag key={r.id}>{r.name}</Tag>)}
          </Space>
        ) : <Typography.Text type="secondary">—</Typography.Text>
      ),
    },
    {
      title: t('common.actions'), width: 180,
      render: (_, record) => (
        <Space size={4}>
          <Tooltip title={t('roles.editRole')}>
            <Button type="text" size="small" aria-label={t('roles.editRole')} icon={<EditOutlined />} onClick={() => {
              setEditing(record)
              editForm.setFieldsValue({ description: record.description })
              setEditOpen(true)
            }} />
          </Tooltip>
          <Tooltip title={t('roles.assignPermissions')}>
            <Button type="text" size="small" aria-label={t('roles.assignPermissions')} icon={<SafetyOutlined />} onClick={() => openAssignPerms(record)} />
          </Tooltip>
          <Tooltip title={t('roles.setInheritances')}>
            <Button type="text" size="small" aria-label={t('roles.setInheritances')} icon={<ApartmentOutlined />} onClick={() => {
              setEditing(record)
              inheritForm.setFieldsValue({ inherited_role_ids: record.inherited_roles?.map((r) => r.id) ?? [] })
              setInheritOpen(true)
            }} />
          </Tooltip>
          <Popconfirm
            title={t('roles.deleteConfirm', { name: record.name })}
            onConfirm={() => handleDelete(record.id)}
            disabled={record.system}
          >
            <Tooltip title={record.system ? t('roles.cannotDeleteSystem') : t('common.delete')}>
              <Button type="text" size="small" danger aria-label={t('common.delete')} icon={<DeleteOutlined />} disabled={record.system} />
            </Tooltip>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <div className="admin-page account-list-page">
      <div className="admin-page-header">
        <Typography.Title level={4} className="admin-page-title">{t('roles.title')}</Typography.Title>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => { createForm.resetFields(); setCreateOpen(true) }}>
          {t('roles.createRole')}
        </Button>
      </div>
      <div className="admin-toolbar account-filters" role="search" aria-label={t('roles.title')}>
        <Input
          prefix={<SearchOutlined style={{ color: 'var(--ant-color-text-quaternary)' }} />}
          placeholder={t('roles.searchPlaceholder')}
          allowClear
          aria-label={t('roles.searchPlaceholder')}
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1) }}
        />
        <Button loading={loading || optionsLoading} icon={<ReloadOutlined />} onClick={refresh}>{t('common.refresh')}</Button>
      </div>

      <ListTable<Role>
        rowKey="id"
        columns={columns}
        dataSource={roles}
        loading={loading}
        scroll={{ x: 760 }}
        page={page} pageSize={pageSize} total={total} onPageChange={setPage}
        totalLabel={(n) => t('common.total', { count: n })}
        style={{ borderRadius: 12, overflow: 'hidden' }}
      />

      {/* Create */}
      <Modal title={t('roles.createRole')} open={createOpen} onOk={() => createForm.submit()}
        onCancel={() => setCreateOpen(false)} confirmLoading={submitting}
        okText={t('common.save')} cancelText={t('common.cancel')} destroyOnHidden>
        <Form form={createForm} layout="vertical" onFinish={handleCreate} style={{ marginTop: 16 }}>
          <Form.Item label={t('roles.name')} name="name" rules={[{ required: true, message: t('roles.error.name') }]}>
            <Input placeholder={t('roles.namePlaceholder')} />
          </Form.Item>
          <Form.Item label={t('common.description')} name="description">
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.Item label={t('roles.assignPermissions')} name="permission_ids">
            <Select
              disabled={!optionsReady || optionsLoading}
              loading={optionsLoading}
              mode="multiple"
              showSearch
              optionFilterProp="label"
              maxTagCount="responsive"
              placeholder={t('roles.selectPermissions')}
              allowClear
              options={groupedPermOptions}
            />
          </Form.Item>
          <Form.Item label={t('roles.inheritedRoles')} name="inherited_role_ids">
            <Select
              disabled={!optionsReady || optionsLoading}
              loading={optionsLoading}
              mode="multiple"
              showSearch
              optionFilterProp="label"
              placeholder={t('roles.selectRoles')}
              allowClear
              options={allRoles.map((r) => ({ value: r.id, label: r.name }))}
            />
          </Form.Item>
        </Form>
      </Modal>

      {/* Edit */}
      <Modal title={t('roles.editRole')} open={editOpen} onOk={() => editForm.submit()}
        onCancel={() => setEditOpen(false)} confirmLoading={submitting}
        okText={t('common.save')} cancelText={t('common.cancel')} destroyOnHidden>
        <Form form={editForm} layout="vertical" onFinish={handleEdit} style={{ marginTop: 16 }}>
          <Form.Item label={t('common.description')} name="description">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>

      {/* Assign Permissions */}
      <Modal
        title={`${t('roles.assignPermissions')} — ${editing?.name}`}
        open={permOpen}
        width={600}
        onOk={() => permForm.submit()}
        okButtonProps={{ disabled: !optionsReady || optionsLoading }}
        onCancel={() => setPermOpen(false)}
        confirmLoading={submitting}
        okText={t('common.save')}
        cancelText={t('common.cancel')}
        destroyOnHidden
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, marginBottom: 8 }}>
          <Tag color="blue">{t('roles.selectedCount', { count: selectedPermIds?.length ?? 0 })}</Tag>
          <Space size={8}>
            <Button size="small" disabled={!optionsReady || optionsLoading} onClick={() => permForm.setFieldValue('permission_ids', allPerms.map((p) => p.id))}>
              {t('common.selectAll')}
            </Button>
            <Button size="small" disabled={!optionsReady || optionsLoading} onClick={() => permForm.setFieldValue('permission_ids', [])}>
              {t('common.clearAll')}
            </Button>
          </Space>
        </div>
        <Form form={permForm} layout="vertical" onFinish={handleAssignPerms}>
          <Form.Item label={t('roles.assignPermissions')} name="permission_ids">
            <Select
              disabled={!optionsReady || optionsLoading}
              loading={optionsLoading}
              mode="multiple"
              showSearch
              optionFilterProp="label"
              placeholder={t('roles.selectPermissions')}
              allowClear
              style={{ width: '100%' }}
              options={groupedPermOptions}
            />
          </Form.Item>
        </Form>
      </Modal>

      {/* Set Inheritances */}
      <Modal title={`${t('roles.setInheritances')} — ${editing?.name}`} open={inheritOpen}
        onOk={() => inheritForm.submit()} okButtonProps={{ disabled: !optionsReady || optionsLoading }} onCancel={() => setInheritOpen(false)}
        confirmLoading={submitting} okText={t('common.save')} cancelText={t('common.cancel')} destroyOnHidden>
        <Form form={inheritForm} layout="vertical" onFinish={handleSetInherit} style={{ marginTop: 16 }}>
          <Form.Item label={t('roles.inheritedRoles')} name="inherited_role_ids">
            <Select
              mode="multiple"
              showSearch
              optionFilterProp="label"
              placeholder={t('roles.selectRoles')}
              allowClear
              style={{ width: '100%' }}
              options={allRoles.filter((r) => r.id !== editing?.id).map((r) => ({ value: r.id, label: r.name }))}
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}

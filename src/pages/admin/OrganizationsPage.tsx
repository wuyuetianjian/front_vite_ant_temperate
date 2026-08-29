import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Button, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Switch,
  Table, Tag, Tree, Typography, message, type TableProps, type TreeDataNode,
} from 'antd'
import {
  ApartmentOutlined, DeleteOutlined, EditOutlined, PlusOutlined,
  ReloadOutlined, SearchOutlined, TeamOutlined,
} from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { organizationsApi } from '../../api/organizations'
import { usersApi } from '../../api/users'
import { apiError } from '../../api/client'
import config from '../../config'
import type { OrganizationUnit, User, UserRoleScope } from '../../types'

type FormValues = {
  parent_id?: number
  name: string
  code?: string
  description?: string
  sort_order?: number
  disabled?: boolean
}

function flattenOrganizations(items: OrganizationUnit[]): OrganizationUnit[] {
  const result: OrganizationUnit[] = []
  const visit = (unit: OrganizationUnit) => {
    result.push(unit)
    ;(unit.children ?? []).forEach(visit)
  }
  items.forEach(visit)
  return result
}

function toTreeData(items: OrganizationUnit[]): TreeDataNode[] {
  return items.map((unit) => ({
    key: unit.id,
    title: (
      <Space size={6}>
        <span>{unit.name}</span>
        {unit.disabled && <Tag color="default">{unit.code || 'disabled'}</Tag>}
        {unit.system && <Tag color="blue">root</Tag>}
      </Space>
    ),
    children: toTreeData(unit.children ?? []),
  }))
}

function organizationLabel(unit?: OrganizationUnit) {
  if (!unit) return ''
  return unit.code ? `${unit.name} (${unit.code})` : unit.name
}

export default function OrganizationsPage() {
  const { t } = useTranslation()
  const [tree, setTree] = useState<OrganizationUnit[]>([])
  const [selectedID, setSelectedID] = useState<number | null>(null)
  const [selected, setSelected] = useState<OrganizationUnit | null>(null)
  const [users, setUsers] = useState<User[]>([])
  const [userTotal, setUserTotal] = useState(0)
  const [roleScopes, setRoleScopes] = useState<UserRoleScope[]>([])
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [mode, setMode] = useState<'create' | 'edit'>('create')
  const [submitting, setSubmitting] = useState(false)
  const [form] = Form.useForm<FormValues>()
  const pageSize = config.defaultPageSize

  const flatOrganizations = useMemo(() => flattenOrganizations(tree), [tree])
  const treeData = useMemo(() => toTreeData(tree), [tree])

  const loadTree = useCallback(async (q = search) => {
    setLoading(true)
    try {
      const res = await organizationsApi.tree({ include_disabled: true, search: q || undefined })
      setTree(res.organizations ?? [])
      const first = res.organizations?.[0]
      if (!selectedID && first) {
        setSelectedID(first.id)
        setSelected(first)
      }
    } catch (err) {
      message.error(apiError(err))
    } finally {
      setLoading(false)
    }
  }, [search, selectedID])

  const loadSelected = useCallback(async (id: number) => {
    try {
      const [org, userReply] = await Promise.all([
        organizationsApi.get(id),
        usersApi.list({ page_size: pageSize, page_token: 0, organization_unit_id: id, include_descendants: false }),
      ])
      setSelected(org)
      setUsers(userReply.users ?? [])
      setUserTotal(userReply.total ?? 0)
      const scopeReplies = await Promise.all((userReply.users ?? []).map((user) => usersApi.listRoleScopes(user.id).catch(() => ({ role_scopes: [] }))))
      setRoleScopes(scopeReplies.flatMap((reply) => reply.role_scopes ?? [])
        .filter((scope) => scope.organization_unit_id === id))
    } catch (err) {
      message.error(apiError(err))
    }
  }, [pageSize])

  useEffect(() => { loadTree() }, [loadTree])
  useEffect(() => {
    if (selectedID) loadSelected(selectedID)
  }, [loadSelected, selectedID])

  const openCreate = (parentID?: number) => {
    setMode('create')
    form.resetFields()
    form.setFieldsValue({ parent_id: parentID ?? selected?.id, disabled: false, sort_order: 0 })
    setModalOpen(true)
  }

  const openEdit = () => {
    if (!selected) return
    setMode('edit')
    form.setFieldsValue({
      parent_id: selected.parent_id || undefined,
      name: selected.name,
      code: selected.code,
      description: selected.description,
      sort_order: selected.sort_order,
      disabled: selected.disabled,
    })
    setModalOpen(true)
  }

  const handleSubmit = async (values: FormValues) => {
    setSubmitting(true)
    try {
      if (mode === 'create') {
        const created = await organizationsApi.create(values)
        setSelectedID(created.id)
      } else if (selected) {
        await organizationsApi.update(selected.id, values)
      }
      message.success(t('common.success'))
      setModalOpen(false)
      await loadTree()
      if (selectedID) await loadSelected(selectedID)
    } catch (err) {
      message.error(apiError(err))
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async () => {
    if (!selected) return
    try {
      await organizationsApi.delete(selected.id)
      message.success(t('common.success'))
      setSelectedID(null)
      setSelected(null)
      await loadTree()
    } catch (err) {
      message.error(apiError(err))
    }
  }

  const userColumns: TableProps<User>['columns'] = [
    { title: t('users.username'), dataIndex: 'username', ellipsis: true },
    { title: t('users.displayName'), dataIndex: 'display_name', ellipsis: true,
      render: (value) => value || <Typography.Text type="secondary">-</Typography.Text> },
    { title: t('users.roles'), dataIndex: 'roles',
      render: (roles) => <Space wrap size={4}>{(roles ?? []).map((role: { id: number; name: string }) => <Tag key={role.id}>{role.name}</Tag>)}</Space> },
    { title: t('users.status'), dataIndex: 'disabled', width: 100,
      render: (disabled: boolean) => <Tag color={disabled ? 'error' : 'success'}>{disabled ? t('common.disabled') : t('common.enabled')}</Tag> },
  ]

  const scopeColumns: TableProps<UserRoleScope>['columns'] = [
    { title: t('users.username'), dataIndex: 'user_id', width: 110 },
    { title: t('organizations.role'), render: (_, scope) => scope.role?.name ?? scope.role_id },
    { title: t('organizations.scope'), render: (_, scope) => organizationLabel(scope.organization_unit) },
    { title: t('organizations.includeDescendants'), dataIndex: 'include_descendants', width: 140,
      render: (value: boolean) => <Tag color={value ? 'blue' : 'default'}>{value ? t('common.yes') : t('common.no')}</Tag> },
  ]

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Typography.Title level={4} style={{ margin: 0 }}>{t('organizations.title')}</Typography.Title>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={() => loadTree()}>{t('common.refresh')}</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => openCreate()}>{t('organizations.create')}</Button>
        </Space>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 340px) minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
        <section className="glass" style={{ minHeight: 560, padding: 16, borderRadius: 8 }}>
          <Input
            prefix={<SearchOutlined />}
            placeholder={t('organizations.searchPlaceholder')}
            allowClear
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onPressEnter={() => loadTree(search)}
            style={{ marginBottom: 12 }}
          />
          <Tree
            showIcon
            icon={<ApartmentOutlined />}
            blockNode
            defaultExpandAll
            selectedKeys={selectedID ? [selectedID] : []}
            treeData={treeData}
            onSelect={(keys) => {
              const next = Number(keys[0])
              if (next) setSelectedID(next)
            }}
          />
        </section>

        <section style={{ minWidth: 0 }}>
          <div className="glass" style={{ padding: 16, borderRadius: 8, marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}>
              <Space align="start">
                <ApartmentOutlined style={{ fontSize: 28, color: 'var(--ant-color-primary)' }} />
                <div>
                  <Typography.Title level={5} style={{ margin: 0 }}>{selected ? organizationLabel(selected) : t('organizations.noSelection')}</Typography.Title>
                  <Typography.Text type="secondary">{selected?.description || t('organizations.descriptionEmpty')}</Typography.Text>
                </div>
              </Space>
              <Space>
                <Button icon={<PlusOutlined />} disabled={!selected} onClick={() => openCreate(selected?.id)}>{t('organizations.createChild')}</Button>
                <Button icon={<EditOutlined />} disabled={!selected} onClick={openEdit}>{t('common.edit')}</Button>
                <Popconfirm title={t('organizations.deleteConfirm', { name: selected?.name })} disabled={!selected || selected.system} onConfirm={handleDelete}>
                  <Button danger icon={<DeleteOutlined />} disabled={!selected || selected.system}>{t('common.delete')}</Button>
                </Popconfirm>
              </Space>
            </div>
            {selected && (
              <Space wrap style={{ marginTop: 14 }}>
                <Tag icon={<TeamOutlined />}>{t('organizations.directUsers', { count: userTotal })}</Tag>
                <Tag>{t('organizations.children', { count: selected.children?.length ?? 0 })}</Tag>
                {selected.disabled && <Tag color="default">{t('common.disabled')}</Tag>}
                {selected.system && <Tag color="blue">{t('common.system')}</Tag>}
              </Space>
            )}
          </div>

          <div className="glass" style={{ padding: 16, borderRadius: 8, marginBottom: 16 }}>
            <Typography.Title level={5} style={{ marginTop: 0 }}>{t('organizations.directUserList')}</Typography.Title>
            <Table rowKey="id" columns={userColumns} dataSource={users} loading={loading} size="small" pagination={false} />
          </div>

          <div className="glass" style={{ padding: 16, borderRadius: 8 }}>
            <Typography.Title level={5} style={{ marginTop: 0 }}>{t('organizations.roleScopes')}</Typography.Title>
            <Table rowKey="id" columns={scopeColumns} dataSource={roleScopes} size="small" pagination={false} />
          </div>
        </section>
      </div>

      <Modal
        title={mode === 'create' ? t('organizations.create') : t('organizations.edit')}
        open={modalOpen}
        onOk={() => form.submit()}
        onCancel={() => setModalOpen(false)}
        confirmLoading={submitting}
        okText={t('common.save')}
        cancelText={t('common.cancel')}
        destroyOnClose
      >
        <Form form={form} layout="vertical" onFinish={handleSubmit} style={{ marginTop: 16 }}>
          <Form.Item label={t('organizations.parent')} name="parent_id">
            <Select
              allowClear
              disabled={mode === 'edit' && selected?.system}
              options={flatOrganizations.filter((unit) => unit.id !== selected?.id && !unit.disabled).map((unit) => ({ value: unit.id, label: organizationLabel(unit) }))}
            />
          </Form.Item>
          <Form.Item label={t('common.name')} name="name" rules={[{ required: true, message: t('organizations.error.name') }]}>
            <Input />
          </Form.Item>
          <Form.Item label={t('organizations.code')} name="code">
            <Input disabled={mode === 'edit' && selected?.system} />
          </Form.Item>
          <Form.Item label={t('common.description')} name="description">
            <Input.TextArea rows={3} />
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
            <Switch disabled={mode === 'edit' && selected?.system} checkedChildren={t('common.enabled')} unCheckedChildren={t('common.disabled')} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  App as AntdApp, Button, Form, Input, Modal, Popconfirm, Radio, Select, Space,
  Table, Tag, Tooltip, Typography, type TableProps,
} from 'antd'
import { PlusOutlined, EditOutlined, DeleteOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { permissionsApi } from '../../api/permissions'
import { apiError } from '../../api/client'
import config from '../../config'
import type { Permission } from '../../types'

export default function PermissionsPage() {
  const { t } = useTranslation()
  const { message } = AntdApp.useApp()
  const [permissions, setPermissions] = useState<Permission[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [moduleFilter, setModuleFilter] = useState<string | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [editing, setEditing] = useState<Permission | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [createForm] = Form.useForm()
  const [editForm] = Form.useForm()

  const pageSize = config.defaultPageSize

  const load = useCallback(async (p = page) => {
    setLoading(true)
    try {
      const res = await permissionsApi.list({ page_size: pageSize, page_token: (p - 1) * pageSize })
      setPermissions(res.permissions)
      setTotal(res.total)
    } catch (err) {
      message.error(apiError(err))
    } finally {
      setLoading(false)
    }
  }, [message, page, pageSize])

  useEffect(() => { void load() }, [load])

  const moduleOptions = useMemo(() => {
    const unique = Array.from(new Set(permissions.map((p) => p.module).filter(Boolean))).sort()
    return unique.map((m) => ({ value: m, label: m }))
  }, [permissions])

  const filteredPermissions = useMemo(() => {
    const q = search.trim().toLowerCase()
    return permissions.filter((p) => {
      if (moduleFilter && p.module !== moduleFilter) return false
      if (!q) return true
      return (
        p.module.toLowerCase().includes(q)
        || p.action.toLowerCase().includes(q)
        || (p.operation ?? '').toLowerCase().includes(q)
        || (p.description ?? '').toLowerCase().includes(q)
      )
    })
  }, [moduleFilter, permissions, search])

  const handleCreate = async (values: { module: string; action: string; operation?: string; description?: string }) => {
    setSubmitting(true)
    try {
      await permissionsApi.create(values)
      message.success(t('common.success'))
      setCreateOpen(false)
      createForm.resetFields()
      load()
    } catch (err) { message.error(apiError(err)) }
    finally { setSubmitting(false) }
  }

  const handleEdit = async (values: { operation?: string; description?: string }) => {
    if (!editing) return
    setSubmitting(true)
    try {
      await permissionsApi.update(editing.id, values)
      message.success(t('common.success'))
      setEditOpen(false)
      load()
    } catch (err) { message.error(apiError(err)) }
    finally { setSubmitting(false) }
  }

  const handleDelete = async (id: number) => {
    try {
      await permissionsApi.delete(id)
      message.success(t('common.success'))
      load()
    } catch (err) { message.error(apiError(err)) }
  }

  const columns: TableProps<Permission>['columns'] = [
    { title: t('common.id'), dataIndex: 'id', width: 70 },
    {
      title: t('permissions.module'), dataIndex: 'module', width: 120,
      render: (v) => <Tag color="blue">{v}</Tag>,
    },
    {
      title: t('permissions.action'), dataIndex: 'action', width: 120,
      render: (v) => <Tag color={v === 'write' ? 'orange' : v === 'grant' ? 'purple' : 'cyan'}>{v}</Tag>,
    },
    { title: t('permissions.operation'), dataIndex: 'operation', ellipsis: true,
      render: (v) => v ? <Typography.Text code>{v}</Typography.Text> : <Typography.Text type="secondary">—</Typography.Text> },
    { title: t('common.description'), dataIndex: 'description', ellipsis: true,
      render: (v) => v || <Typography.Text type="secondary">—</Typography.Text> },
    {
      title: t('common.system'), dataIndex: 'system', width: 80,
      render: (v) => v ? <Tag color="blue">{t('common.yes')}</Tag> : <Typography.Text type="secondary">—</Typography.Text>,
    },
    {
      title: t('common.actions'), width: 100,
      render: (_, record) => (
        <Space size={4}>
          <Tooltip title={t('permissions.editPermission')}>
            <Button type="text" size="small" icon={<EditOutlined />} onClick={() => {
              setEditing(record)
              editForm.setFieldsValue({ operation: record.operation, description: record.description })
              setEditOpen(true)
            }} />
          </Tooltip>
          <Popconfirm
            title={t('permissions.deleteConfirm')}
            onConfirm={() => handleDelete(record.id)}
            disabled={record.system}
          >
            <Tooltip title={record.system ? t('permissions.cannotDeleteSystem') : t('common.delete')}>
              <Button type="text" size="small" danger icon={<DeleteOutlined />} disabled={record.system} />
            </Tooltip>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <div className="admin-page">
      <div className="admin-page-header">
        <Typography.Title level={4} className="admin-page-title">{t('permissions.title')}</Typography.Title>
        <Space wrap>
          <Select
            allowClear
            placeholder={t('permissions.filterModule')}
            style={{ width: 150 }}
            value={moduleFilter}
            onChange={setModuleFilter}
            options={moduleOptions}
          />
          <Input
            prefix={<SearchOutlined style={{ color: 'var(--ant-color-text-quaternary)' }} />}
            placeholder={t('permissions.searchPlaceholder')}
            allowClear
            style={{ width: 220 }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Button icon={<ReloadOutlined />} onClick={() => void load()}>{t('common.refresh')}</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => { createForm.resetFields(); setCreateOpen(true) }}>
            {t('permissions.createPermission')}
          </Button>
        </Space>
      </div>

      <Table
        rowKey="id"
        columns={columns}
        dataSource={filteredPermissions}
        loading={loading}
        scroll={{ x: 760 }}
        pagination={{ current: page, pageSize, total, onChange: setPage, showTotal: (n) => t('common.total', { count: n }), styles: { item: { borderRadius: 999 } } }}
        style={{ borderRadius: 12, overflow: 'hidden' }}
      />

      {/* Create */}
      <Modal title={t('permissions.createPermission')} open={createOpen} onOk={() => createForm.submit()}
        onCancel={() => setCreateOpen(false)} confirmLoading={submitting}
        okText={t('common.save')} cancelText={t('common.cancel')} destroyOnHidden>
        <Form form={createForm} layout="vertical" onFinish={handleCreate} style={{ marginTop: 16 }}>
          <Form.Item label={t('permissions.module')} name="module"
            rules={[{ required: true, message: t('permissions.error.module') }]}>
            <Input placeholder={t('permissions.modulePlaceholder')} />
          </Form.Item>
          <Form.Item label={t('permissions.action')} name="action"
            rules={[{ required: true, message: t('permissions.error.action') }]}>
            <Radio.Group
              options={[
                { value: 'read', label: t('permissions.actionRead') },
                { value: 'write', label: t('permissions.actionWrite') },
                { value: 'grant', label: t('permissions.actionGrant') },
              ]}
            />
          </Form.Item>
          <Form.Item label={t('permissions.operation')} name="operation">
            <Input placeholder={t('permissions.operationPlaceholder')} />
          </Form.Item>
          <Form.Item label={t('common.description')} name="description">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>

      {/* Edit */}
      <Modal title={t('permissions.editPermission')} open={editOpen} onOk={() => editForm.submit()}
        onCancel={() => setEditOpen(false)} confirmLoading={submitting}
        okText={t('common.save')} cancelText={t('common.cancel')} destroyOnHidden>
        <Form form={editForm} layout="vertical" onFinish={handleEdit} style={{ marginTop: 16 }}>
          <Form.Item label={t('permissions.operation')} name="operation">
            <Input placeholder={t('permissions.operationPlaceholder')} />
          </Form.Item>
          <Form.Item label={t('common.description')} name="description">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}

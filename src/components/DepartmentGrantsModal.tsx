import { useEffect, useState } from 'react'
import { Alert, App, Button, Checkbox, Empty, List, Modal, Popconfirm, Select, Space, Spin, Tag } from 'antd'
import { useTranslation } from 'react-i18next'
import { apiError } from '../api/client'
import { organizationsApi, type DepartmentGrant } from '../api/organizations'
import { rolesApi } from '../api/roles'
import config from '../config'
import type { OrganizationUnit, Role } from '../types'

async function listAllRoles() {
  const roles: Role[] = []
  for (let offset = 0; ; offset += config.defaultPageSize) {
    const result = await rolesApi.list({ page_size: config.defaultPageSize, page_token: offset })
    const batch = result.roles ?? []
    roles.push(...batch.map((role) => ({ ...role, id: Number(role.id) })))
    if (roles.length >= result.total || batch.length === 0) return roles
  }
}

function canGrantRole(role: Role): boolean {
  return role.name !== 'Admin'
    && !(role.permissions ?? []).some((permission) => permission.module === 'system' && permission.action === '*')
    && (role.inherited_roles ?? []).every(canGrantRole)
}

export default function DepartmentGrantsModal({
  department, canSet, canListRoles, canRevoke, onClose,
}: {
  department: OrganizationUnit
  canSet: boolean
  canListRoles: boolean
  canRevoke: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { message } = App.useApp()
  const [grants, setGrants] = useState<DepartmentGrant[] | null>(null)
  const [roles, setRoles] = useState<Role[]>([])
  const [loadError, setLoadError] = useState('')
  const [roleId, setRoleId] = useState<number>()
  const [descendants, setDescendants] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let current = true
    organizationsApi.listGrants(department.id)
      .then((result) => { if (current) setGrants(result) })
      .catch((error) => { if (current) setLoadError(apiError(error)) })
    if (canSet && canListRoles && !department.disabled) {
      listAllRoles()
        .then((result) => { if (current) setRoles(result) })
        .catch((error) => { if (current) message.error(apiError(error)) })
    }
    return () => { current = false }
  }, [department.id, department.disabled, canSet, canListRoles, message])

  async function save(role: number, include: boolean) {
    setBusy(true)
    try {
      await organizationsApi.setGrant(department.id, role, include)
      const label = roles.find((item) => item.id === role)?.name
      setGrants((current) => {
        const previous = current ?? []
        const existing = previous.find((item) => item.role_id === role)
        if (existing) {
          return previous.map((item) => item.role_id === role ? { ...item, include_descendants: include } : item)
        }
        return [...previous, { role_id: role, role_name: label ?? String(role), include_descendants: include }]
      })
      setRoleId(undefined)
      setDescendants(false)
      message.success(t('organizations.departmentGrants.saved'))
    } catch (error) {
      message.error(apiError(error))
    } finally {
      setBusy(false)
    }
  }

  async function revoke(role: number) {
    setBusy(true)
    try {
      await organizationsApi.revokeGrant(department.id, role)
      setGrants((current) => current?.filter((item) => item.role_id !== role) ?? [])
      message.success(t('organizations.departmentGrants.revoked'))
    } catch (error) {
      message.error(apiError(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open title={t('organizations.departmentGrants.title', { name: department.name })}
      onCancel={onClose} footer={null} closable={!busy} maskClosable={!busy} keyboard={!busy}>
      <Space vertical size="middle" style={{ width: '100%' }}>
        <Alert type="info" showIcon title={t('organizations.departmentGrants.explanation')} />
        {loadError ? <Alert type="error" title={loadError} /> : grants === null ? <Spin /> : (
          grants.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={t('organizations.departmentGrants.empty')} /> : (
            <List dataSource={grants} rowKey="role_id" renderItem={(grant) => (
              <List.Item actions={canRevoke ? [
                <Popconfirm key="revoke" title={t('organizations.departmentGrants.revokeConfirm')}
                  onConfirm={() => revoke(grant.role_id)}>
                  <Button type="link" danger disabled={busy}>{t('organizations.departmentGrants.revoke')}</Button>
                </Popconfirm>,
              ] : []}>
                <Space wrap>
                  {grant.role_name}
                  {canSet && !department.disabled ? (
                    <Checkbox checked={grant.include_descendants} disabled={busy}
                      onChange={(event) => void save(grant.role_id, event.target.checked)}>
                      {t('organizations.departmentGrants.descendants')}
                    </Checkbox>
                  ) : (
                    <Tag>{t(grant.include_descendants ? 'organizations.departmentGrants.descendants' : 'organizations.departmentGrants.local')}</Tag>
                  )}
                </Space>
              </List.Item>
            )} />
          )
        )}
        {canSet && canListRoles && !department.disabled && grants !== null && (
          <Space wrap>
            <Select aria-label={t('organizations.departmentGrants.role')}
              placeholder={t('organizations.departmentGrants.role')} value={roleId} onChange={setRoleId}
              disabled={busy} showSearch optionFilterProp="label" style={{ minWidth: 180 }}
              options={roles.filter((role) => canGrantRole(role) && !grants.some((grant) => grant.role_id === role.id))
                .map((role) => ({ value: role.id, label: role.name }))} />
            <Checkbox checked={descendants} disabled={busy} onChange={(event) => setDescendants(event.target.checked)}>
              {t('organizations.departmentGrants.descendants')}
            </Checkbox>
            <Button type="primary" disabled={!roleId} loading={busy}
              onClick={() => { if (roleId) void save(roleId, descendants) }}>
              {t('organizations.departmentGrants.add')}
            </Button>
          </Space>
        )}
      </Space>
    </Modal>
  )
}

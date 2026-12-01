import { useState } from 'react'
import { Alert, App, Button, Card, Table, Tag, Typography } from 'antd'
import { ReloadOutlined } from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { CONNECTOR_SERVICE, connectorApi, type ConnectorStatus as Status } from '../../api/connectors'
import { apiError } from '../../api/client'
import { useAuthStore } from '../../store/auth'

export default function ConnectorStatus() {
  const { t, i18n } = useTranslation()
  const { message } = App.useApp()
  const canSync = useAuthStore(state => state.hasPermission(`${CONNECTOR_SERVICE}/TriggerConnectorSync`))
  const [rows, setRows] = useState<Status[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = async () => {
    setBusy(true)
    setError('')
    try {
      setRows(await connectorApi.list())
    } catch (err) {
      setError(apiError(err))
    } finally {
      setBusy(false)
    }
  }

  const sync = async (id: string) => {
    setBusy(true)
    setError('')
    try {
      await connectorApi.sync(id)
      message.success(t('connectors.syncRequested'))
      await load()
    } catch (err) {
      setError(apiError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title={t('connectors.statusTitle')} extra={
      <Button icon={<ReloadOutlined />} loading={busy} onClick={() => { void load() }}>{t('common.refresh')}</Button>
    }>
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />}
      {rows === undefined ? <Typography.Text type="secondary">{t('connectors.statusHelp')}</Typography.Text> : (
        <Table<Status> rowKey="id" size="small" pagination={false} loading={busy} dataSource={rows} scroll={{ x: 'max-content' }}
          columns={[
            { title: t('aiSettings.fields.id'), dataIndex: 'id' },
            { title: t('aiSettings.fields.source_id'), dataIndex: 'source_id' },
            { title: t('aiSettings.fields.dataset_id'), dataIndex: 'dataset_id' },
            { title: t('connectors.sequence'), render: (_, row) => row.sequence ?? '0' },
            { title: t('connectors.lastSuccess'), render: (_, row) => row.last_success_at ? new Date(row.last_success_at).toLocaleString(i18n.language) : '—' },
            { title: t('connectors.state'), render: (_, row) => row.error_code
              ? <Tag color="red">{t(`connectors.errors.${row.error_code}`, { defaultValue: row.error_code })}</Tag>
              : <Tag color={row.syncing ? 'blue' : 'default'}>{t(row.syncing ? 'connectors.syncing' : 'connectors.idle')}</Tag> },
            ...canSync ? [{ key: 'sync', render: (_: unknown, row: Status) => (
              <Button size="small" disabled={busy || row.syncing} onClick={() => { void sync(row.id) }}>{t('connectors.syncNow')}</Button>
            ) }] : [],
          ]}
        />
      )}
    </Card>
  )
}

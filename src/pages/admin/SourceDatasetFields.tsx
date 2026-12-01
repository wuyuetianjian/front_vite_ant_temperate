import { useEffect, useState } from 'react'
import { Button, Col, Form, Select, Space, type FormItemProps } from 'antd'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { aiSettingsApi, type SourcePolicy } from '../../api/aiSettings'
import type { SourceCatalog } from './useSourceCatalog'

type Option = { label: string; value: string; disabled?: boolean }

function includeSavedValue(ids: string[], saved?: string): Option[] {
  const options: Option[] = ids.map(value => ({ label: value, value }))
  if (saved && !ids.includes(saved)) options.push({ label: saved, value: saved, disabled: true })
  return options
}

export default function SourceDatasetFields({ active, sourceId, datasetId, name, catalog, clearDataset, required, localOnly, disabled, columns }: {
  active: boolean
  sourceId?: string
  datasetId?: string
  name: (string | number)[]
  catalog: SourceCatalog
  clearDataset: () => void
  required?: boolean
  localOnly?: boolean
  disabled?: boolean
  columns: React.ComponentProps<typeof Col>
}) {
  const { t } = useTranslation()
  const [result, setResult] = useState<{ id: string; source?: SourcePolicy }>()

  useEffect(() => {
    if (!active || !sourceId || !catalog.permitted) return
    const controller = new AbortController()
    void aiSettingsApi.getSource(sourceId, controller.signal).then(source => {
      if (!controller.signal.aborted) setResult({ id: sourceId, source })
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ id: sourceId })
    })
    return () => controller.abort()
  }, [active, sourceId, catalog.permitted, catalog.revision])

  const selected = catalog.permitted && result?.id === sourceId ? result : undefined
  const source = selected?.source
  const validSource = source?.enabled && (!localOnly || source.mode === 'local')
  const ids = validSource ? source.datasets?.filter(dataset => dataset.enabled).map(dataset => dataset.id) ?? [] : []
  const loading = active && !!sourceId && catalog.permitted && !selected
  const emptyCatalog = catalog.permitted && !catalog.loading && !catalog.failed && !catalog.ids.length
  const sourceHint = !catalog.permitted ? 'permission' : catalog.failed ? 'loadFailed' : emptyCatalog ? 'noSources' : undefined
  let datasetHint: string | undefined
  if (selected && !source) datasetHint = 'loadFailed'
  else if (source && !validSource) datasetHint = localOnly ? 'localSource' : 'enabledSource'
  else if (validSource && !ids.length) datasetHint = 'noDatasets'

  const rule: FormItemProps['rules'] = required ? [{ required: true, whitespace: true, message: t('aiSettings.datasetBinding.required') }] : undefined
  const catalogActions = (key: string) => (
    <>
      <div>{t(`aiSettings.datasetBinding.${key}`)}</div>
      <Space wrap size="small">
        <Link to="/admin/ai-sources" target="_blank" rel="noopener noreferrer">{t('aiSettings.datasetBinding.manage')}</Link>
        <Button type="link" size="small" style={{ paddingInline: 0 }} loading={catalog.loading} onClick={() => {
          setResult(undefined)
          catalog.reload()
        }}>{t('aiSettings.datasetBinding.reload')}</Button>
      </Space>
    </>
  )

  return (
    <>
      <Col {...columns}>
        <Form.Item name={[...name, 'source_id']} label={t('aiSettings.fields.source_id')} rules={rule}
          extra={sourceHint && (catalog.permitted ? catalogActions(sourceHint) : t(`aiSettings.datasetBinding.${sourceHint}`))}>
          <Select showSearch allowClear optionFilterProp="label" loading={catalog.loading}
            disabled={disabled || !catalog.permitted || catalog.failed} placeholder={t('aiSettings.datasetBinding.source')}
            options={includeSavedValue(catalog.ids, sourceId)} onChange={clearDataset} />
        </Form.Item>
      </Col>
      <Col {...columns}>
        <Form.Item name={[...name, 'dataset_id']} label={t('aiSettings.fields.dataset_id')} rules={rule}
          extra={datasetHint && catalogActions(datasetHint)}>
          <Select showSearch allowClear optionFilterProp="label" loading={loading}
            disabled={disabled || !validSource || !ids.length} options={includeSavedValue(ids, datasetId)}
            placeholder={t(sourceId ? 'aiSettings.datasetBinding.dataset' : 'aiSettings.datasetBinding.sourceFirst')} />
        </Form.Item>
      </Col>
    </>
  )
}

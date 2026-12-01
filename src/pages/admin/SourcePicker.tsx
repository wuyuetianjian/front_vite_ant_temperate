import { useEffect, useState } from 'react'
import { AutoComplete, Button, Input, Space } from 'antd'
import { useTranslation } from 'react-i18next'
import { aiSettingsApi, AUTHORIZATION_SERVICE } from '../../api/aiSettings'
import { useAuthStore } from '../../store/auth'

export default function SourcePicker({ id, value = '', onChange, disabled }: {
  id?: string
  value?: string
  onChange?: (value: string) => void
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const canList = useAuthStore(state => state.hasPermission(`${AUTHORIZATION_SERVICE}/ListSourcePolicies`) &&
    state.hasPermission(`${AUTHORIZATION_SERVICE}/GetSourcePolicy`))
  const [sources, setSources] = useState<{ values: string[]; next?: string }>()
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!canList) return
    const controller = new AbortController()
    aiSettingsApi.listSources(undefined, controller.signal).then((page) => {
      if (!controller.signal.aborted) setSources({ values: page.source_ids ?? [], next: page.next_after_id })
    }).catch(() => {})
    return () => controller.abort()
  }, [canList])

  const more = async () => {
    if (!sources?.next) return
    setBusy(true)
    try {
      const page = await aiSettingsApi.listSources(sources.next)
      setSources({ values: [...sources.values, ...(page.source_ids ?? [])], next: page.next_after_id })
    } catch {
      // The source ID remains editable when the catalog is unavailable.
    } finally {
      setBusy(false)
    }
  }

  const label = t('aiSettings.sourceID')
  if (!canList) return <Input id={id} aria-label={label} placeholder={label} value={value} disabled={disabled}
    onChange={event => onChange?.(event.target.value)} />
  return (
    <Space.Compact style={{ width: '100%' }}>
      <AutoComplete id={id} aria-label={label} placeholder={label} value={value} disabled={disabled} onChange={onChange}
        style={{ width: '100%' }} options={sources?.values.map(id => ({ value: id })) ?? []} filterOption />
      {sources?.next && <Button loading={busy} disabled={disabled} onClick={() => void more()}>{t('aiConsole.more')}</Button>}
    </Space.Compact>
  )
}

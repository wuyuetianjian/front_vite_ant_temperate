import { Button, Col, Form, Input, Row, Select, Switch } from 'antd'
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { useTranslation } from 'react-i18next'

const readActions = ['view', 'retrieve', 'read', 'download', 'tool']
const ingestionActions = ['ingest', 'publish_acl', 'delete', 'revoke', 'move', 'identity_sync', 'group_sync', 'task_read', 'sync']

export function ACLRules({ name, dataset = false, external = false, disabled = false }: {
  name: string | (string | number)[]
  dataset?: boolean
  external?: boolean
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const actions = [...readActions, ...ingestionActions, ...(dataset ? ['manage_knowledge'] : [])]
  const subjects = ['authenticated', 'user', 'role', 'organization', 'service_account',
    ...(external ? ['external_user', 'external_group'] : [])]

  return (
    <Form.List name={name}>
      {(fields, { add, remove }) => (
        <>
          {fields.map(field => (
            <Row key={field.key} gutter={[12, 0]} className="ai-rule-row">
              <Col xs={12} md={5}>
                <Form.Item name={[field.name, 'subject_type']} label={t('aiConsole.subjectType')} rules={[{ required: true }]}>
                  <Select options={subjects.map(value => ({ value, label: t(`aiConsole.subjects.${value}`) }))} />
                </Form.Item>
              </Col>
              <Col xs={12} md={5}>
                <Form.Item name={[field.name, 'subject_id']} label={t('aiConsole.subjectID')}>
                  <Input />
                </Form.Item>
              </Col>
              <Col xs={12} md={5}>
                <Form.Item name={[field.name, dataset ? 'action' : 'actions']} label={t('aiConsole.permission')} rules={[{ required: true }]}>
                  <Select mode={dataset ? undefined : 'multiple'} options={actions.map(value => ({
                    value, label: t(`aiConsole.actions.${value}`, { defaultValue: value }),
                  }))} />
                </Form.Item>
              </Col>
              <Col xs={12} md={5}>
                <Form.Item name={[field.name, 'effect']} label={t('aiConsole.effect')} rules={[{ required: true }]}>
                  <Select options={['allow', 'deny'].map(value => ({ value, label: t(`aiConsole.${value}`) }))} />
                </Form.Item>
              </Col>
              <Col xs={19} md={3}>
                <Form.Item name={[field.name, 'inherit']} valuePropName="checked" label={t('aiConsole.inherit')}>
                  <Switch />
                </Form.Item>
              </Col>
              <Col xs={5} md={1}>
                {!disabled && <Button className="ai-remove-rule" type="text" danger icon={<DeleteOutlined />}
                  aria-label={t('aiSettings.remove')} onClick={() => remove(field.name)} />}
              </Col>
            </Row>
          ))}
          {!disabled && <Button icon={<PlusOutlined />} onClick={() => add({ effect: 'allow' })}>{t('aiConsole.addRule')}</Button>}
        </>
      )}
    </Form.List>
  )
}

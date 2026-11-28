import { useState, type DragEvent as ReactDragEvent } from 'react'
import { Avatar, Button, Empty, Space, Tag, Tooltip, Typography, theme as antdTheme } from 'antd'
import {
  ApartmentOutlined, EditOutlined, HolderOutlined, PlusOutlined, TeamOutlined, UserOutlined,
  ZoomInOutlined, ZoomOutOutlined, UndoOutlined, DownOutlined, UpOutlined,
} from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import type { OrganizationUnit, User } from '../types'

interface OrgChartViewProps {
  rootUnit: OrganizationUnit | null
  selectedID: number | null
  draggingOrgID: number | null
  subtreeCounts: Map<number, number>
  resolveLeader: (unit: OrganizationUnit) => User | null
  canDropOrgInside: (target: OrganizationUnit) => { valid: boolean; reason?: 'disabled' | 'invalid' }
  onOrgDragStart?: (unit: OrganizationUnit, event: ReactDragEvent<HTMLDivElement>) => void
  onOrgDragEnd: () => void
  onOrgDropInside: (target: OrganizationUnit, event: ReactDragEvent<HTMLDivElement>) => void
  onSelect: (unit: OrganizationUnit) => void
  onViewMembers?: (unit: OrganizationUnit) => void
  onCreateChild?: (unit: OrganizationUnit) => void
  onEdit?: (unit: OrganizationUnit) => void
}

function userLabel(user?: User | null) {
  if (!user) return ''
  return user.display_name || user.username
}

function OrgChartNode({
  unit,
  selectedID,
  draggingOrgID,
  hoverTargetID,
  collapsedIDs,
  subtreeCounts,
  resolveLeader,
  canDropOrgInside,
  onHoverTarget,
  onOrgDragStart,
  onOrgDragEnd,
  onOrgDropInside,
  onToggleCollapse,
  onSelect,
  onViewMembers,
  onCreateChild,
  onEdit,
}: {
  unit: OrganizationUnit
  selectedID: number | null
  draggingOrgID: number | null
  hoverTargetID: number | null
  collapsedIDs: Set<number>
  subtreeCounts: Map<number, number>
  resolveLeader: (unit: OrganizationUnit) => User | null
  canDropOrgInside: (target: OrganizationUnit) => { valid: boolean; reason?: 'disabled' | 'invalid' }
  onHoverTarget: (id: number | null) => void
  onOrgDragStart?: (unit: OrganizationUnit, event: ReactDragEvent<HTMLDivElement>) => void
  onOrgDragEnd: () => void
  onOrgDropInside: (target: OrganizationUnit, event: ReactDragEvent<HTMLDivElement>) => void
  onToggleCollapse: (id: number) => void
  onSelect: (unit: OrganizationUnit) => void
  onViewMembers?: (unit: OrganizationUnit) => void
  onCreateChild?: (unit: OrganizationUnit) => void
  onEdit?: (unit: OrganizationUnit) => void
}) {
  const { t } = useTranslation()
  const { token } = antdTheme.useToken()
  const children = unit.children ?? []
  const hasChildren = children.length > 0
  const isCollapsed = collapsedIDs.has(unit.id)
  const isSelected = selectedID === unit.id
  const canDrag = !unit.system && unit.parent_id > 0 && Boolean(onOrgDragStart)
  const isDraggingThis = draggingOrgID === unit.id
  const isHoverTarget = draggingOrgID !== null && hoverTargetID === unit.id
  const dropCheck = isHoverTarget ? canDropOrgInside(unit) : null

  const leader = resolveLeader(unit)
  const directCount = unit.user_count ?? 0
  const totalCount = subtreeCounts.get(unit.id) ?? directCount

  const cardClass = [
    'org-chart-card',
    isSelected ? 'is-selected' : '',
    unit.disabled ? 'is-disabled' : '',
    isDraggingThis ? 'is-dragging' : '',
    isHoverTarget ? (dropCheck?.valid ? 'is-drop-valid' : 'is-drop-invalid') : '',
  ].filter(Boolean).join(' ')

  return (
    <div className="org-chart-node-wrap">
      <div
        className={cardClass}
        draggable={canDrag}
        onDragStart={(e) => {
          if (!canDrag) return
          e.stopPropagation()
          onOrgDragStart?.(unit, e)
        }}
        onDragEnd={(e) => {
          e.stopPropagation()
          onHoverTarget(null)
          onOrgDragEnd()
        }}
        onDragOver={(e) => {
          if (draggingOrgID === null) return
          e.preventDefault()
          e.stopPropagation()
          const check = canDropOrgInside(unit)
          e.dataTransfer.dropEffect = check.valid ? 'move' : 'none'
          if (hoverTargetID !== unit.id) onHoverTarget(unit.id)
        }}
        onDragLeave={() => {
          if (hoverTargetID === unit.id) onHoverTarget(null)
        }}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          onHoverTarget(null)
          onOrgDropInside(unit, e)
        }}
        onClick={() => onSelect(unit)}
      >
        <div className="org-chart-card-head">
          <div style={{ minWidth: 0, flex: 1 }}>
            <Space size={4} style={{ maxWidth: '100%' }}>
              {canDrag && <HolderOutlined style={{ fontSize: 11, opacity: 0.45, cursor: 'grab' }} />}
              <div className="org-chart-card-name" title={unit.name}>{unit.name}</div>
            </Space>
            {unit.code && (
              <Typography.Text type="secondary" style={{ fontSize: 11, display: 'block' }}>{unit.code}</Typography.Text>
            )}
          </div>
          {isHoverTarget && dropCheck ? (
            <Tag
              color={dropCheck.valid ? 'processing' : 'error'}
              style={{ margin: 0, fontSize: 10, lineHeight: '16px', flexShrink: 0 }}
            >
              {dropCheck.valid
                ? t('organizations.dropOrgInside')
                : dropCheck.reason === 'disabled'
                  ? t('organizations.dropDisabled')
                  : t('organizations.dropOrgInvalid')}
            </Tag>
          ) : (
            <Tag
              color={unit.disabled ? 'default' : 'success'}
              style={{ margin: 0, fontSize: 10, lineHeight: '16px', flexShrink: 0 }}
            >
              {unit.disabled ? t('common.disabled') : t('common.enabled')}
            </Tag>
          )}
        </div>

        <div className="org-chart-card-leader">
          <Avatar
            size={20}
            icon={<UserOutlined />}
            style={{ background: leader ? token.colorPrimary : undefined, flexShrink: 0 }}
          />
          <Typography.Text ellipsis style={{ fontSize: 12 }}>
            {leader ? userLabel(leader) : t('organizations.leaderEmpty')}
          </Typography.Text>
        </div>

        <div className="org-chart-card-stats">
          <Tooltip title={t('organizations.countTooltip', { direct: directCount, total: totalCount })}>
            <Space size={4}>
              <TeamOutlined />
              <span>{t('organizations.totalMembers', { count: totalCount })}</span>
            </Space>
          </Tooltip>
          <span>{t('organizations.children', { count: children.length })}</span>
        </div>

        <div className="org-chart-card-actions">
          {onViewMembers && <Button
            type="link"
            size="small"
            style={{ padding: '0 4px', fontSize: 11, height: 22 }}
            onClick={(e) => {
              e.stopPropagation()
              onViewMembers(unit)
            }}
          >
            {t('organizations.openMembers')}
          </Button>}
          {onCreateChild && <Tooltip title={t('organizations.createChild')}>
            <Button
              type="text"
              size="small"
              icon={<PlusOutlined />}
              style={{ width: 22, height: 22, padding: 0 }}
              onClick={(e) => {
                e.stopPropagation()
                onCreateChild?.(unit)
              }}
            />
          </Tooltip>}
          {onEdit && <Tooltip title={t('common.edit')}>
            <Button
              type="text"
              size="small"
              icon={<EditOutlined />}
              style={{ width: 22, height: 22, padding: 0 }}
              onClick={(e) => {
                e.stopPropagation()
                onEdit?.(unit)
              }}
            />
          </Tooltip>}
        </div>
      </div>

      {hasChildren && (
        <Button
          size="small"
          className="org-chart-branch-toggle"
          icon={isCollapsed ? <DownOutlined style={{ fontSize: 9 }} /> : <UpOutlined style={{ fontSize: 9 }} />}
          onClick={() => onToggleCollapse(unit.id)}
        >
          {isCollapsed
            ? t('organizations.expandBranch', { count: children.length })
            : t('organizations.collapseBranch')}
        </Button>
      )}

      {hasChildren && !isCollapsed && (
        <div className="org-chart-children">
          {children.map((child) => (
            <div key={child.id} className="org-chart-child-col">
              <OrgChartNode
                unit={child}
                selectedID={selectedID}
                draggingOrgID={draggingOrgID}
                hoverTargetID={hoverTargetID}
                collapsedIDs={collapsedIDs}
                subtreeCounts={subtreeCounts}
                resolveLeader={resolveLeader}
                canDropOrgInside={canDropOrgInside}
                onHoverTarget={onHoverTarget}
                onOrgDragStart={onOrgDragStart}
                onOrgDragEnd={onOrgDragEnd}
                onOrgDropInside={onOrgDropInside}
                onToggleCollapse={onToggleCollapse}
                onSelect={onSelect}
                onViewMembers={onViewMembers}
                onCreateChild={onCreateChild}
                onEdit={onEdit}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function OrgChartView({
  rootUnit,
  selectedID,
  draggingOrgID,
  subtreeCounts,
  resolveLeader,
  canDropOrgInside,
  onOrgDragStart,
  onOrgDragEnd,
  onOrgDropInside,
  onSelect,
  onViewMembers,
  onCreateChild,
  onEdit,
}: OrgChartViewProps) {
  const { t } = useTranslation()
  const [zoom, setZoom] = useState(1)
  const [hoverTargetID, setHoverTargetID] = useState<number | null>(null)
  const [collapsedIDs, setCollapsedIDs] = useState<Set<number>>(() => new Set())

  const handleToggleCollapse = (id: number) => {
    setCollapsedIDs((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  if (!rootUnit) {
    return (
      <div className="glass org-chart-shell" style={{ padding: 48 }}>
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('organizations.noSelection')} />
      </div>
    )
  }

  return (
    <div className="glass org-chart-shell">
      <div className="org-chart-toolbar">
        <Space size={8} wrap>
          <ApartmentOutlined style={{ color: 'var(--ant-color-primary, var(--glass-accent))' }} />
          <Typography.Text strong style={{ fontSize: 13 }}>
            {rootUnit.name}
          </Typography.Text>
          <Tag style={{ margin: 0 }}>
            {t('organizations.totalMembers', { count: subtreeCounts.get(rootUnit.id) ?? rootUnit.user_count ?? 0 })}
          </Tag>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {t('organizations.chartDragHint')}
          </Typography.Text>
        </Space>

        <Space size={4}>
          <Tooltip title={t('organizations.zoomOut')}>
            <Button
              size="small"
              icon={<ZoomOutOutlined />}
              disabled={zoom <= 0.65}
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(2))))}
            />
          </Tooltip>
          <Tag style={{ margin: 0, minWidth: 46, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>
            {Math.round(zoom * 100)}%
          </Tag>
          <Tooltip title={t('organizations.zoomIn')}>
            <Button
              size="small"
              icon={<ZoomInOutlined />}
              disabled={zoom >= 1.35}
              onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
            />
          </Tooltip>
          <Tooltip title={t('organizations.zoomReset')}>
            <Button
              size="small"
              icon={<UndoOutlined />}
              onClick={() => {
                setZoom(1)
                setCollapsedIDs(new Set())
              }}
            />
          </Tooltip>
        </Space>
      </div>

      <div className="org-chart-canvas">
        <div className="org-chart-stage" style={{ transform: `scale(${zoom})` }}>
          <OrgChartNode
            unit={rootUnit}
            selectedID={selectedID}
            draggingOrgID={draggingOrgID}
            hoverTargetID={hoverTargetID}
            collapsedIDs={collapsedIDs}
            subtreeCounts={subtreeCounts}
            resolveLeader={resolveLeader}
            canDropOrgInside={canDropOrgInside}
            onHoverTarget={setHoverTargetID}
            onOrgDragStart={onOrgDragStart}
            onOrgDragEnd={onOrgDragEnd}
            onOrgDropInside={onOrgDropInside}
            onToggleCollapse={handleToggleCollapse}
            onSelect={onSelect}
            onViewMembers={onViewMembers}
            onCreateChild={onCreateChild}
            onEdit={onEdit}
          />
        </div>
      </div>
    </div>
  )
}

import type { DragEvent as ReactDragEvent, MouseEvent as ReactMouseEvent } from 'react'
import { Button, Dropdown, Empty, Tag, Tooltip, type MenuProps } from 'antd'
import {
  ApartmentOutlined, FolderOpenOutlined, FolderOutlined, HolderOutlined,
  MoreOutlined, RightOutlined, TeamOutlined,
} from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import type { OrganizationUnit } from '../types'

export type OrgDropPosition = 'before' | 'inside' | 'after'

export interface OrgDropState {
  targetID: number
  position: OrgDropPosition
  valid: boolean
  reason?: 'disabled' | 'invalid'
}

interface OrgTreeProps {
  organizations: OrganizationUnit[]
  selectedID: number | null
  expandedKeys: Set<number>
  searchQuery: string
  draggingOrgID: number | null
  dropState: OrgDropState | null
  subtreeCounts: Map<number, number>
  onSelect: (unit: OrganizationUnit) => void
  onToggleExpand: (id: number) => void
  onContextMenu: (unit: OrganizationUnit, event: ReactMouseEvent<HTMLDivElement>) => void
  onOrgDragStart?: (unit: OrganizationUnit, event: ReactDragEvent<HTMLDivElement>) => void
  onOrgDragEnd: () => void
  onDragOver: (unit: OrganizationUnit, event: ReactDragEvent<HTMLDivElement>) => void
  onDragLeave: (unit: OrganizationUnit) => void
  onDrop: (unit: OrganizationUnit, event: ReactDragEvent<HTMLDivElement>) => void
  buildMenuItems: (unit: OrganizationUnit) => MenuProps['items']
  onNodeAction: (unit: OrganizationUnit, key: string) => void
}

function renderHighlightedText(text: string, query: string): React.ReactNode {
  const q = query.trim()
  if (!q) return text
  const lower = text.toLowerCase()
  const idx = lower.indexOf(q.toLowerCase())
  if (idx === -1) return text
  return (
    <>
      {text.slice(0, idx)}
      <span className="org-node-highlight">{text.slice(idx, idx + q.length)}</span>
      {text.slice(idx + q.length)}
    </>
  )
}

function OrgTreeBranch({
  unit,
  selectedID,
  expandedKeys,
  searchQuery,
  draggingOrgID,
  dropState,
  subtreeCounts,
  onSelect,
  onToggleExpand,
  onContextMenu,
  onOrgDragStart,
  onOrgDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
  buildMenuItems,
  onNodeAction,
}: Omit<OrgTreeProps, 'organizations'> & { unit: OrganizationUnit }) {
  const { t } = useTranslation()
  const children = unit.children ?? []
  const hasChildren = children.length > 0
  const isExpanded = hasChildren && expandedKeys.has(unit.id)
  const isSelected = selectedID === unit.id
  const menuItems = buildMenuItems(unit)
  const isRoot = unit.system || !unit.parent_id
  const canDragOrg = !isRoot && Boolean(onOrgDragStart)
  const isDraggingThis = draggingOrgID === unit.id
  const isTarget = dropState?.targetID === unit.id

  const directCount = unit.user_count ?? 0
  const totalCount = subtreeCounts.get(unit.id) ?? directCount

  const dropClass = isTarget
    ? (!dropState.valid
        ? 'temperate-org-drop-disabled'
        : dropState.position === 'before'
          ? 'temperate-org-drop-before'
          : dropState.position === 'after'
            ? 'temperate-org-drop-after'
            : 'temperate-org-drop-target')
    : ''

  const rowClass = [
    'org-node-row',
    isSelected ? 'is-selected' : '',
    unit.disabled ? 'is-disabled' : '',
    isDraggingThis ? 'is-dragging' : '',
    dropClass,
  ].filter(Boolean).join(' ')

  const dropBadgeText = (() => {
    if (!isTarget) return ''
    if (!dropState.valid) {
      return dropState.reason === 'disabled' ? t('organizations.dropDisabled') : t('organizations.dropOrgInvalid')
    }
    if (draggingOrgID !== null) {
      if (dropState.position === 'before') return t('organizations.dropOrgBefore')
      if (dropState.position === 'after') return t('organizations.dropOrgAfter')
      return t('organizations.dropOrgInside')
    }
    return t('organizations.dropHere')
  })()

  const titleTooltip = unit.code ? `${unit.name} (${unit.code})` : unit.name

  return (
    <div className="org-tree-branch" role="treeitem" aria-expanded={hasChildren ? isExpanded : undefined} aria-selected={isSelected}>
      <div
        className={rowClass}
        draggable={canDragOrg}
        onDragStart={(event) => {
          if (!canDragOrg) return
          event.stopPropagation()
          onOrgDragStart?.(unit, event)
        }}
        onDragEnd={(event) => {
          event.stopPropagation()
          onOrgDragEnd()
        }}
        onClick={() => onSelect(unit)}
        onContextMenu={(event) => {
          event.preventDefault()
          event.stopPropagation()
          onContextMenu(unit, event)
        }}
        onDragOver={(event) => onDragOver(unit, event)}
        onDragLeave={() => onDragLeave(unit)}
        onDrop={(event) => onDrop(unit, event)}
      >
        {hasChildren ? (
          <button
            type="button"
            className="org-node-toggle"
            aria-label={isExpanded ? t('organizations.collapseBranch') : t('organizations.expandBranch', { count: children.length })}
            onClick={(event) => {
              event.stopPropagation()
              onToggleExpand(unit.id)
            }}
          >
            <RightOutlined className={`org-node-toggle-icon${isExpanded ? ' is-expanded' : ''}`} />
          </button>
        ) : (
          <span className="org-node-spacer" aria-hidden="true" />
        )}

        {canDragOrg && <HolderOutlined className="org-node-drag-grip" aria-hidden="true" />}

        <span className="org-node-icon" aria-hidden="true">
          {isRoot
            ? <ApartmentOutlined />
            : hasChildren
              ? (isExpanded ? <FolderOpenOutlined /> : <FolderOutlined />)
              : <TeamOutlined />}
        </span>

        <span className="org-node-name" title={titleTooltip}>
          {renderHighlightedText(unit.name, searchQuery)}
        </span>

        {isTarget ? (
          <Tag
            color={dropState.valid ? 'processing' : 'error'}
            style={{ margin: 0, fontSize: 10, lineHeight: '16px', paddingInline: 5, flexShrink: 0 }}
          >
            {dropBadgeText}
          </Tag>
        ) : (
          <>
            {unit.disabled && (
              <Tag color="default" style={{ margin: 0, fontSize: 10, lineHeight: '16px', paddingInline: 4, flexShrink: 0 }}>
                {t('common.disabled')}
              </Tag>
            )}
            <Tooltip title={t('organizations.countTooltip', { direct: directCount, total: totalCount })}>
              <span className="org-node-count">{totalCount}</span>
            </Tooltip>
            {Boolean(menuItems?.length) && (
              <Dropdown
                trigger={['click']}
                menu={{
                  items: menuItems,
                  onClick: ({ key, domEvent }) => {
                    domEvent.stopPropagation()
                    onNodeAction(unit, key)
                  },
                }}
              >
                <Button
                  type="text"
                  size="small"
                  className="org-node-more"
                  icon={<MoreOutlined />}
                  onClick={(event) => event.stopPropagation()}
                  style={{ width: 22, height: 22, padding: 0 }}
                />
              </Dropdown>
            )}
          </>
        )}
      </div>

      {hasChildren && isExpanded && (
        <div className="org-tree-children" role="group">
          {children.map((child) => (
            <OrgTreeBranch
              key={child.id}
              unit={child}
              selectedID={selectedID}
              expandedKeys={expandedKeys}
              searchQuery={searchQuery}
              draggingOrgID={draggingOrgID}
              dropState={dropState}
              subtreeCounts={subtreeCounts}
              onSelect={onSelect}
              onToggleExpand={onToggleExpand}
              onContextMenu={onContextMenu}
              onOrgDragStart={onOrgDragStart}
              onOrgDragEnd={onOrgDragEnd}
              onDragOver={onDragOver}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
              buildMenuItems={buildMenuItems}
              onNodeAction={onNodeAction}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export default function OrgTree(props: OrgTreeProps) {
  const { t } = useTranslation()
  const { organizations, searchQuery, ...rest } = props

  if (organizations.length === 0) {
    return (
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={searchQuery.trim() ? t('organizations.noMatch') : t('organizations.noSelection')}
        style={{ margin: '36px 0' }}
      />
    )
  }

  return (
    <div className="org-tree-list" role="tree">
      {organizations.map((unit) => (
        <OrgTreeBranch key={unit.id} unit={unit} searchQuery={searchQuery} {...rest} />
      ))}
    </div>
  )
}

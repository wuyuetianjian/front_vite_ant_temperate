import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Avatar, Dropdown } from 'antd'
import {
  UserOutlined, LoginOutlined, DashboardOutlined, KeyOutlined, LogoutOutlined,
  GlobalOutlined, PauseCircleOutlined, PlayCircleOutlined,
  FullscreenOutlined, FullscreenExitOutlined,
} from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { useAuthStore } from '../store/auth'
import { useSystemSettingsStore } from '../store/systemSettings'
import { authApi } from '../api/auth'
import { usersApi } from '../api/users'
import { rolesApi } from '../api/roles'
import { permissionsApi } from '../api/permissions'
import { sessionsApi } from '../api/sessions'
import ChangePasswordModal from '../components/ChangePasswordModal'
import '../styles/bi-dashboard.css'

const SVC = '/temperate.v1.TemperateService'

type TimeRange = 'today' | '7d' | '30d'
type FeedLevel = 'all' | 'info' | 'success' | 'warn' | 'error'
type ResourceKey = 'cpu' | 'mem' | 'disk' | 'net'

interface RangeDataset {
  labels: string[]
  uv: number[]
  pv: number[]
  api: number[]
  kpiUsersBase: number
  kpiOnlineBase: number
  kpiReqBase: number
  kpiRateBase: number
  todayDelta: number
  reqDelta: string
  rateDelta: string
  loginsBase: number
  moduleMultiplier: number
}

const DATASETS: Record<TimeRange, RangeDataset> = {
  today: {
    labels: ['00:00', '02:00', '04:00', '06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00'],
    uv: [120, 145, 110, 185, 340, 490, 560, 520, 615, 580, 710, 665],
    pv: [190, 210, 165, 290, 540, 780, 910, 845, 980, 920, 1120, 1040],
    api: [24, 19, 15, 32, 64, 92, 108, 96, 114, 102, 126, 118],
    kpiUsersBase: 12483,
    kpiOnlineBase: 847,
    kpiReqBase: 38.2,
    kpiRateBase: 99.6,
    todayDelta: 34,
    reqDelta: '+5.8%',
    rateDelta: '+0.1%',
    loginsBase: 284,
    moduleMultiplier: 1,
  },
  '7d': {
    labels: ['D-6', 'D-5', 'D-4', 'D-3', 'D-2', 'D-1', 'Now'],
    uv: [420, 510, 475, 620, 690, 640, 745],
    pv: [720, 860, 805, 1040, 1160, 1085, 1260],
    api: [215, 248, 232, 296, 328, 310, 354],
    kpiUsersBase: 12483,
    kpiOnlineBase: 912,
    kpiReqBase: 214.6,
    kpiRateBase: 99.5,
    todayDelta: 218,
    reqDelta: '+9.4%',
    rateDelta: '+0.2%',
    loginsBase: 1940,
    moduleMultiplier: 6.4,
  },
  '30d': {
    labels: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'],
    uv: [260, 310, 295, 420, 480, 455, 570, 535, 640, 610, 735, 698],
    pv: [440, 520, 495, 710, 815, 770, 960, 905, 1090, 1030, 1245, 1185],
    api: [620, 690, 650, 810, 920, 875, 1040, 985, 1150, 1095, 1280, 1210],
    kpiUsersBase: 12483,
    kpiOnlineBase: 886,
    kpiReqBase: 892.4,
    kpiRateBase: 99.7,
    todayDelta: 964,
    reqDelta: '+14.2%',
    rateDelta: '+0.3%',
    loginsBase: 8420,
    moduleMultiplier: 24.5,
  },
}

interface RegionItem {
  key: 'east' | 'south' | 'north' | 'southwest' | 'other'
  value: number
  color: string
  nodes: number
}

const REGION_DATA: RegionItem[] = [
  { key: 'east', value: 38, color: '#22d3ee', nodes: 14 },
  { key: 'south', value: 22, color: '#3b82f6', nodes: 9 },
  { key: 'north', value: 19, color: '#10b981', nodes: 8 },
  { key: 'southwest', value: 12, color: '#f59e0b', nodes: 5 },
  { key: 'other', value: 9, color: '#ec4899', nodes: 4 },
]

interface ModuleItem {
  key: 'permissions' | 'users' | 'roles' | 'settings' | 'audit' | 'security'
  baseCalls: number
  latencyMs: number
}

const MODULE_DATA: ModuleItem[] = [
  { key: 'permissions', baseCalls: 342, latencyMs: 14 },
  { key: 'users', baseCalls: 289, latencyMs: 19 },
  { key: 'roles', baseCalls: 198, latencyMs: 12 },
  { key: 'settings', baseCalls: 156, latencyMs: 9 },
  { key: 'audit', baseCalls: 94, latencyMs: 28 },
  { key: 'security', baseCalls: 71, latencyMs: 16 },
]

interface FeedItem {
  id: string
  time: string
  zh: string
  en: string
  type: Exclude<FeedLevel, 'all'>
  source: string
  ip: string
}

const INITIAL_FEED: FeedItem[] = [
  { id: 'f1', time: '12:43:21', zh: '用户 alice 登录认证通过', en: 'User alice signed in successfully', type: 'info', source: 'Auth / OIDC', ip: '10.24.8.15' },
  { id: 'f2', time: '12:43:05', zh: '权限 system:* 已授权至 Admin 角色', en: 'Granted system:* permission to Admin role', type: 'warn', source: 'RBAC', ip: '10.24.1.4' },
  { id: 'f3', time: '12:42:58', zh: '组织成员 bob 已归属研发中心', en: 'Assigned user bob to R&D org unit', type: 'info', source: 'Org Tree', ip: '10.24.1.4' },
  { id: 'f4', time: '12:42:30', zh: '角色 Operator 策略校验通过并发布', en: 'Role Operator policy validated & published', type: 'success', source: 'RBAC', ip: '10.24.1.8' },
  { id: 'f5', time: '12:41:55', zh: '用户 carol 完成双因素认证绑定', en: 'User carol enabled TOTP 2FA verification', type: 'warn', source: 'Security', ip: '172.16.4.22' },
  { id: 'f6', time: '12:41:12', zh: '审计日志批处理落盘完成', en: 'Audit log batch persisted cleanly', type: 'info', source: 'Audit', ip: '127.0.0.1' },
  { id: 'f7', time: '12:40:48', zh: '网关与会话心跳自检全部通过', en: 'Gateway & session health checks passed', type: 'success', source: 'Health', ip: '127.0.0.1' },
  { id: 'f8', time: '12:40:10', zh: 'IP 192.168.1.42 连续触发登录限流', en: 'IP 192.168.1.42 triggered login rate limit', type: 'error', source: 'Firewall', ip: '192.168.1.42' },
]

const LIVE_FEED_POOL: Array<Omit<FeedItem, 'id' | 'time'>> = [
  { zh: '服务账号 ci-bot 完成令牌鉴权调用', en: 'Service account ci-bot authenticated API call', type: 'info', source: 'Service Account', ip: '10.24.12.9' },
  { zh: '系统配置缓存热刷新完成', en: 'System settings cache refreshed live', type: 'success', source: 'Settings', ip: '127.0.0.1' },
  { zh: '检测到异常令牌重放并已拦截', en: 'Blocked replayed session token attempt', type: 'error', source: 'Session Guard', ip: '203.0.113.19' },
  { zh: 'LDAP 目录增量同步 18 条记录', en: 'LDAP incremental sync updated 18 records', type: 'warn', source: 'SSO / LDAP', ip: '10.24.2.30' },
]

const LEVEL_COLORS: Record<Exclude<FeedLevel, 'all'>, string> = {
  info: '#22d3ee',
  success: '#10b981',
  warn: '#f59e0b',
  error: '#f43f5e',
}

// ── Interactive Dual-Series Traffic Chart ──────────────────────────────────
function TrafficTrendChart({
  labels,
  uv,
  pv,
  showUv,
  showPv,
  ratioLabel,
}: {
  labels: string[]
  uv: number[]
  pv: number[]
  showUv: boolean
  showPv: boolean
  ratioLabel: string
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null)
  const w = 360
  const h = 152
  const padL = 32
  const padR = 12
  const padT = 14
  const padB = 22
  const innerW = w - padL - padR
  const innerH = h - padT - padB

  const allValues = [
    ...(showUv ? uv : []),
    ...(showPv ? pv : []),
  ]
  const rawMax = allValues.length > 0 ? Math.max(...allValues) : 100
  const maxVal = Math.ceil(rawMax / 100) * 100 || 100
  const count = Math.max(labels.length, 2)

  const xAt = (i: number) => padL + (i / (count - 1)) * innerW
  const yAt = (v: number) => padT + innerH - (v / maxVal) * innerH

  const buildPath = (arr: number[]) =>
    arr.map((v, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(' ')

  const buildArea = (arr: number[]) =>
    `${buildPath(arr)} L${xAt(arr.length - 1).toFixed(1)},${(padT + innerH).toFixed(1)} L${xAt(0).toFixed(1)},${(padT + innerH).toFixed(1)} Z`

  const ticks = [0, 0.5, 1]
  const hovered = activeIdx !== null ? activeIdx : null
  const labelStep = labels.length > 8 ? 2 : 1

  return (
    <div className="bi-chart-shell" onMouseLeave={() => setActiveIdx(null)}>
      {hovered !== null && (
        <div className="bi-tooltip" role="status">
          <div className="bi-tooltip-title">{labels[hovered]}</div>
          {showUv && (
            <div className="bi-tooltip-row">
              <span style={{ color: '#22d3ee' }}>UV</span>
              <strong>{uv[hovered]}</strong>
            </div>
          )}
          {showPv && (
            <div className="bi-tooltip-row">
              <span style={{ color: '#60a5fa' }}>PV</span>
              <strong>{pv[hovered]}</strong>
            </div>
          )}
          {showUv && showPv && uv[hovered] > 0 && (
            <div className="bi-tooltip-row" style={{ color: '#9bb8d6' }}>
              <span>{ratioLabel}</span>
              <span>{(pv[hovered] / uv[hovered]).toFixed(2)}x</span>
            </div>
          )}
        </div>
      )}

      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${w} ${h}`}
        preserveAspectRatio="xMidYMid meet"
        style={{ display: 'block', maxHeight: '100%' }}
      >
        <defs>
          <linearGradient id="bi-uv-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="bi-pv-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {ticks.map((t) => {
          const y = padT + innerH * (1 - t)
          return (
            <g key={t}>
              <line
                x1={padL}
                y1={y}
                x2={w - padR}
                y2={y}
                stroke="rgba(148,163,184,0.16)"
                strokeDasharray="3 3"
              />
              <text x={padL - 5} y={y + 3} textAnchor="end" fill="#7b99b8" fontSize="9">
                {Math.round(maxVal * t)}
              </text>
            </g>
          )
        })}

        {showPv && (
          <>
            <path d={buildArea(pv)} fill="url(#bi-pv-grad)" />
            <path d={buildPath(pv)} fill="none" stroke="#60a5fa" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}

        {showUv && (
          <>
            <path d={buildArea(uv)} fill="url(#bi-uv-grad)" />
            <path d={buildPath(uv)} fill="none" stroke="#22d3ee" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}

        {hovered !== null && (
          <line
            x1={xAt(hovered)}
            y1={padT}
            x2={xAt(hovered)}
            y2={padT + innerH}
            stroke="rgba(34,211,238,0.55)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
        )}

        {labels.map((lbl, i) => {
          const cx = xAt(i)
          const isCurrent = hovered === i
          const hitW = innerW / count
          return (
            <g key={lbl}>
              {i % labelStep === 0 && (
                <text
                  x={cx}
                  y={h - 5}
                  textAnchor="middle"
                  fill={isCurrent ? '#ecfeff' : '#8aa8c7'}
                  fontSize="9"
                  fontWeight={isCurrent ? '700' : '400'}
                >
                  {lbl}
                </text>
              )}
              {showPv && (isCurrent || i === labels.length - 1) && (
                <circle
                  cx={cx}
                  cy={yAt(pv[i])}
                  r={isCurrent ? 4.5 : 3}
                  fill="#60a5fa"
                  stroke="#041024"
                  strokeWidth="1.5"
                />
              )}
              {showUv && (isCurrent || i === labels.length - 1) && (
                <circle
                  cx={cx}
                  cy={yAt(uv[i])}
                  r={isCurrent ? 4.8 : 3.2}
                  fill="#22d3ee"
                  stroke="#041024"
                  strokeWidth="1.5"
                />
              )}
              <rect
                x={cx - hitW / 2}
                y={padT}
                width={hitW}
                height={innerH + padB}
                fill="transparent"
                style={{ cursor: 'crosshair' }}
                onMouseEnter={() => setActiveIdx(i)}
                onClick={() => setActiveIdx((prev) => (prev === i ? null : i))}
              />
            </g>
          )
        })}
      </svg>
    </div>
  )
}

// ── Interactive API Bar Chart ──────────────────────────────────────────────
function ApiBarChart({
  data,
  labels,
  momLabel,
}: {
  data: number[]
  labels: string[]
  momLabel: string
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null)
  const w = 360
  const h = 152
  const padL = 8
  const padR = 8
  const padT = 22
  const padB = 20
  const innerW = w - padL - padR
  const innerH = h - padT - padB
  const max = Math.max(...data, 1)
  const slotW = innerW / data.length
  const barW = Math.min(22, Math.max(10, slotW * 0.54))
  const labelStep = data.length > 8 ? 2 : 1

  const activeDelta = useMemo(() => {
    if (activeIdx === null || activeIdx === 0) return null
    const prev = data[activeIdx - 1]
    if (!prev) return null
    const pct = ((data[activeIdx] - prev) / prev) * 100
    return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`
  }, [activeIdx, data])

  return (
    <div className="bi-chart-shell" onMouseLeave={() => setActiveIdx(null)}>
      {activeIdx !== null && (
        <div className="bi-tooltip" role="status">
          <div className="bi-tooltip-title">{labels[activeIdx]}</div>
          <div className="bi-tooltip-row">
            <span style={{ color: '#22d3ee' }}>API</span>
            <strong>{data[activeIdx].toLocaleString()}k</strong>
          </div>
          {activeDelta && (
            <div className="bi-tooltip-row">
              <span style={{ color: '#9bb8d6' }}>{momLabel}</span>
              <span style={{ color: activeDelta.startsWith('+') ? '#34d399' : '#fb7185', fontWeight: 600 }}>
                {activeDelta}
              </span>
            </div>
          )}
        </div>
      )}

      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${w} ${h}`}
        preserveAspectRatio="xMidYMid meet"
        style={{ display: 'block', maxHeight: '100%' }}
      >
        <defs>
          <linearGradient id="bi-bar-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22d3ee" />
            <stop offset="100%" stopColor="#2563eb" stopOpacity="0.65" />
          </linearGradient>
        </defs>

        {data.map((v, i) => {
          const bh = Math.max(4, Math.round((v / max) * innerH))
          const x = padL + i * slotW + (slotW - barW) / 2
          const y = padT + innerH - bh
          const isActive = activeIdx === i
          const dimmed = activeIdx !== null && !isActive
          return (
            <g
              key={labels[i]}
              style={{ cursor: 'pointer' }}
              onMouseEnter={() => setActiveIdx(i)}
              onClick={() => setActiveIdx((prev) => (prev === i ? null : i))}
            >
              <rect
                x={padL + i * slotW}
                y={padT}
                width={slotW}
                height={innerH + padB}
                fill={isActive ? 'rgba(34,211,238,0.08)' : 'transparent'}
                rx={4}
              />
              <rect
                x={x}
                y={y}
                width={barW}
                height={bh}
                rx={4}
                fill="url(#bi-bar-grad)"
                opacity={dimmed ? 0.38 : isActive ? 1 : 0.82}
              />
              <rect
                x={x}
                y={y}
                width={barW}
                height={3}
                rx={2}
                fill={isActive ? '#a5f3fc' : '#22d3ee'}
                opacity={dimmed ? 0.45 : 1}
              />
              {(isActive || data.length <= 7 || i % 2 === 0) && (
                <text
                  x={x + barW / 2}
                  y={y - 5}
                  textAnchor="middle"
                  fill={isActive ? '#ecfeff' : '#7dd3fc'}
                  fontSize="9"
                  fontWeight={isActive ? '700' : '500'}
                >
                  {v}
                </text>
              )}
              {(isActive || i % labelStep === 0) && (
                <text
                  x={x + barW / 2}
                  y={h - 4}
                  textAnchor="middle"
                  fill={isActive ? '#ecfeff' : '#8aa8c7'}
                  fontSize="9"
                >
                  {labels[i]}
                </text>
              )}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

// ── Interactive Donut Chart ────────────────────────────────────────────────
function InteractiveDonut({
  data,
  activeKey,
  onHover,
  onSelect,
  centerValue,
  centerLabel,
}: {
  data: RegionItem[]
  activeKey: RegionItem['key'] | null
  onHover: (key: RegionItem['key'] | null) => void
  onSelect: (key: RegionItem['key']) => void
  centerValue: string
  centerLabel: string
}) {
  const total = data.reduce((s, d) => s + d.value, 0)
  const cx = 74
  const cy = 74
  const baseR = 56
  const innerR = 37

  const slices = data.map((d, index) => {
    const startAngle = -Math.PI / 2 + data
      .slice(0, index)
      .reduce((sum, item) => sum + (item.value / total) * Math.PI * 2, 0)
    const sweep = (d.value / total) * Math.PI * 2
    const isActive = activeKey === d.key
    const R = isActive ? baseR + 5 : baseR
    const x1 = cx + R * Math.cos(startAngle)
    const y1 = cy + R * Math.sin(startAngle)
    const x2 = cx + R * Math.cos(startAngle + sweep)
    const y2 = cy + R * Math.sin(startAngle + sweep)
    const xi1 = cx + innerR * Math.cos(startAngle)
    const yi1 = cy + innerR * Math.sin(startAngle)
    const xi2 = cx + innerR * Math.cos(startAngle + sweep)
    const yi2 = cy + innerR * Math.sin(startAngle + sweep)
    const lg = sweep > Math.PI ? 1 : 0
    const path = `M${xi1},${yi1} L${x1},${y1} A${R},${R} 0 ${lg} 1 ${x2},${y2} L${xi2},${yi2} A${innerR},${innerR} 0 ${lg} 0 ${xi1},${yi1} Z`
    return { key: d.key, path, color: d.color, isActive }
  })

  return (
    <svg width={148} height={148} viewBox="0 0 148 148" style={{ flexShrink: 0 }}>
      {slices.map((s) => (
        <path
          key={s.key}
          d={s.path}
          fill={s.color}
          opacity={activeKey && !s.isActive ? 0.36 : 0.94}
          stroke="#06142c"
          strokeWidth="1.5"
          style={{ cursor: 'pointer', transition: 'opacity 160ms ease' }}
          onMouseEnter={() => onHover(s.key)}
          onMouseLeave={() => onHover(null)}
          onClick={() => onSelect(s.key)}
        />
      ))}
      <text x={cx} y={cy - 3} textAnchor="middle" fill="#f0f9ff" fontSize="16" fontWeight="800">
        {centerValue}
      </text>
      <text x={cx} y={cy + 14} textAnchor="middle" fill="#9bb8d6" fontSize="10">
        {centerLabel}
      </text>
    </svg>
  )
}

// ── Health Gauge ───────────────────────────────────────────────────────────
function GaugeChart({ value, label, statusText }: { value: number; label: string; statusText: string }) {
  const pct = Math.max(0, Math.min(1, value / 100))
  const cx = 82
  const cy = 76
  const R = 56
  const startA = Math.PI * 0.78
  const endA = Math.PI * 2.22
  const span = endA - startA
  const arcEnd = startA + span * pct
  const x1 = cx + R * Math.cos(startA)
  const y1 = cy + R * Math.sin(startA)
  const x2 = cx + R * Math.cos(endA)
  const y2 = cy + R * Math.sin(endA)
  const xv = cx + R * Math.cos(arcEnd)
  const yv = cy + R * Math.sin(arcEnd)
  const lg = span * pct > Math.PI ? 1 : 0
  const bgArc = `M${x1},${y1} A${R},${R} 0 1 1 ${x2},${y2}`
  const valArc = `M${x1},${y1} A${R},${R} 0 ${lg} 1 ${xv},${yv}`
  const color = value >= 90 ? '#10b981' : value >= 75 ? '#f59e0b' : '#f43f5e'

  return (
    <svg width={164} height={116} viewBox="0 0 164 116" style={{ flexShrink: 0 }}>
      <path d={bgArc} fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth="10" strokeLinecap="round" />
      <path d={valArc} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" />
      <circle cx={xv} cy={yv} r="5.5" fill={color} stroke="#041024" strokeWidth="2" />
      <text x={cx} y={cy - 4} textAnchor="middle" fill="#f0f9ff" fontSize="22" fontWeight="800">
        {value}%
      </text>
      <text x={cx} y={cy + 12} textAnchor="middle" fill="#9bb8d6" fontSize="10">
        {label}
      </text>
      <text x={cx} y={cy + 28} textAnchor="middle" fill={color} fontSize="10" fontWeight="600">
        ● {statusText}
      </text>
    </svg>
  )
}

// ── Main Page ──────────────────────────────────────────────────────────────
export default function BiDashboardPage() {
  const { t, i18n } = useTranslation()
  const isZh = (i18n.resolvedLanguage ?? i18n.language ?? 'zh').startsWith('zh')
  const navigate = useNavigate()
  const { token: authToken, user, clearAuth, hasPermission } = useAuthStore()
  const serviceName = useSystemSettingsStore((s) => s.settings.service_name)

  const [now, setNow] = useState(() => new Date())
  const [range, setRange] = useState<TimeRange>('today')
  const [isLive, setIsLive] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [tick, setTick] = useState(0)
  const tickRef = useRef(0)
  const feedSeqRef = useRef(0)
  const [changePasswordOpen, setChangePasswordOpen] = useState(false)

  // Chart interaction state
  const [showUv, setShowUv] = useState(true)
  const [showPv, setShowPv] = useState(true)
  const [hoveredRegion, setHoveredRegion] = useState<RegionItem['key'] | null>(null)
  const [pinnedRegion, setPinnedRegion] = useState<RegionItem['key'] | null>(null)
  const [selectedModule, setSelectedModule] = useState<ModuleItem['key']>('permissions')
  const [feedFilter, setFeedFilter] = useState<FeedLevel>('all')
  const [expandedFeedId, setExpandedFeedId] = useState<string | null>(null)
  const [feedItems, setFeedItems] = useState<FeedItem[]>(INITIAL_FEED)
  const [selectedResource, setSelectedResource] = useState<ResourceKey>('cpu')

  // Live backend stats when signed in
  const [liveStats, setLiveStats] = useState<{
    users?: number
    roles?: number
    permissions?: number
    sessions?: number
  } | null>(null)

  const canListUsers = Boolean(authToken) && hasPermission(`${SVC}/ListUsers`)
  const canListRoles = Boolean(authToken) && hasPermission(`${SVC}/ListRoles`)
  const canListPerms = Boolean(authToken) && hasPermission(`${SVC}/ListPermissions`)
  const canListSessions = Boolean(authToken) && hasPermission(`${SVC}/ListSessions`)

  useEffect(() => {
    if (!authToken) {
      setLiveStats(null)
      return
    }
    let cancelled = false
    Promise.allSettled([
      canListUsers ? usersApi.list({ page_size: 1 }) : Promise.reject(new Error('skip')),
      canListRoles ? rolesApi.list({ page_size: 1 }) : Promise.reject(new Error('skip')),
      canListPerms ? permissionsApi.list({ page_size: 1 }) : Promise.reject(new Error('skip')),
      canListSessions ? sessionsApi.list({ page_size: 1, status: 'active' }) : Promise.reject(new Error('skip')),
    ]).then(([u, r, p, s]) => {
      if (cancelled) return
      const next: { users?: number; roles?: number; permissions?: number; sessions?: number } = {}
      if (u.status === 'fulfilled') next.users = u.value.total
      if (r.status === 'fulfilled') next.roles = r.value.total
      if (p.status === 'fulfilled') next.permissions = p.value.total
      if (s.status === 'fulfilled') next.sessions = s.value.total
      setLiveStats(Object.keys(next).length > 0 ? next : null)
    })
    return () => { cancelled = true }
  }, [authToken, canListUsers, canListRoles, canListPerms, canListSessions])

  // 1-second clock tick
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])

  // Live telemetry tick (respects pause & background tab; side effects stay outside state updaters)
  useEffect(() => {
    if (!isLive) return
    const id = window.setInterval(() => {
      if (document.hidden) return
      const next = tickRef.current + 1
      tickRef.current = next
      setTick(next)
      if (next % 3 === 0) {
        const seq = feedSeqRef.current + 1
        feedSeqRef.current = seq
        const template = LIVE_FEED_POOL[(seq - 1) % LIVE_FEED_POOL.length]
        const stamp = new Date().toLocaleTimeString('zh-CN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        })
        setFeedItems((curr) => [
          { ...template, id: `live-${seq}`, time: stamp },
          ...curr.slice(0, 14),
        ])
      }
    }, 2500)
    return () => window.clearInterval(id)
  }, [isLive])

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {})
    } else {
      document.exitFullscreen?.().catch(() => {})
    }
  }, [])

  const handleLogout = useCallback(async () => {
    let ssoLogoutUrl = ''
    try {
      const reply = await authApi.logout({ redirect_uri: `${window.location.origin}/login` })
      ssoLogoutUrl = reply?.sso_logout_url ?? ''
    } catch { /* local logout still proceeds */ }
    clearAuth()
    if (ssoLogoutUrl) {
      window.location.href = ssoLogoutUrl
      return
    }
    navigate('/login')
  }, [clearAuth, navigate])

  const dataset = DATASETS[range]

  const uvSeries = useMemo(() => {
    const delta = (tick % 5) - 2
    return dataset.uv.map((v, i) => Math.max(40, v + (i === dataset.uv.length - 1 ? delta * 14 : Math.round(Math.sin(tick + i) * 10))))
  }, [dataset.uv, tick])

  const pvSeries = useMemo(() => {
    const delta = (tick % 5) - 2
    return dataset.pv.map((v, i) => Math.max(80, v + (i === dataset.pv.length - 1 ? delta * 22 : Math.round(Math.cos(tick + i) * 16))))
  }, [dataset.pv, tick])

  const activeRegionKey = hoveredRegion ?? pinnedRegion
  const activeRegion = REGION_DATA.find((r) => r.key === activeRegionKey) ?? null

  const moduleRows = useMemo(() => {
    const items = MODULE_DATA.map((m) => ({
      ...m,
      calls: Math.round(m.baseCalls * dataset.moduleMultiplier),
    }))
    const totalCalls = items.reduce((s, x) => s + x.calls, 0) || 1
    const maxCalls = items[0]?.calls || 1
    return items.map((m) => ({
      ...m,
      pct: Math.round((m.calls / maxCalls) * 100),
      share: ((m.calls / totalCalls) * 100).toFixed(1),
    }))
  }, [dataset.moduleMultiplier])

  const activeModuleRow = moduleRows.find((m) => m.key === selectedModule) ?? moduleRows[0]

  const filteredFeed = useMemo(
    () => (feedFilter === 'all' ? feedItems : feedItems.filter((item) => item.type === feedFilter)),
    [feedFilter, feedItems],
  )

  const resources = useMemo(() => {
    const cpu = 34 + (tick % 9)
    const mem = 61 + (tick % 5)
    const disk = 48 + (tick % 2)
    const net = 27 + ((tick * 3) % 14)
    return {
      cpu: { val: cpu, color: '#22d3ee', label: t('bi.resources.cpu') },
      mem: { val: mem, color: '#3b82f6', label: t('bi.resources.mem') },
      disk: { val: disk, color: '#10b981', label: t('bi.resources.disk') },
      net: { val: net, color: '#f59e0b', label: t('bi.resources.net') },
    }
  }, [t, tick])

  const activeResource = resources[selectedResource]
  const healthScore = Math.min(99, 95 + (tick % 4))

  const localeTag = isZh ? 'zh-CN' : 'en-US'
  const datePart = now.toLocaleDateString(localeTag, { year: 'numeric', month: '2-digit', day: '2-digit' })
  const weekdayPart = now.toLocaleDateString(localeTag, { weekday: 'short' })
  const dateStr = `${datePart} ${weekdayPart}`
  const timeStr = now.toLocaleTimeString(localeTag, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })

  const kpiUsers = liveStats?.users ?? (dataset.kpiUsersBase + tick * 2)
  const kpiOnline = liveStats?.sessions ?? (dataset.kpiOnlineBase + (tick % 7) - 3)
  const kpiReq = (dataset.kpiReqBase + tick * 0.06).toFixed(1)
  const kpiRate = Math.min(99.9, dataset.kpiRateBase + (tick % 3) * 0.1).toFixed(1)
  const isSynced = Boolean(liveStats)

  const coreMetrics = [
    {
      key: 'roles',
      label: t('bi.metrics.roles'),
      value: liveStats?.roles ?? 12,
      color: '#10b981',
      desc: t('bi.metrics.rolesDesc'),
      path: '/admin/roles',
    },
    {
      key: 'permissions',
      label: t('bi.metrics.permissions'),
      value: liveStats?.permissions ?? 68,
      color: '#f59e0b',
      desc: t('bi.metrics.permissionsDesc'),
      path: '/admin/permissions',
    },
    {
      key: 'sessions',
      label: t('bi.metrics.activeSessions'),
      value: kpiOnline,
      color: '#22d3ee',
      desc: t('bi.metrics.activeSessionsDesc'),
      path: '/admin/sessions',
    },
    {
      key: 'logins',
      label: t('bi.metrics.todayLogins'),
      value: dataset.loginsBase + tick,
      color: '#60a5fa',
      desc: t('bi.metrics.todayLoginsDesc'),
      path: '/admin/audit-logs',
    },
  ]

  return (
    <div className="bi-cockpit">
      <div className="bi-grid-backdrop" aria-hidden="true" />

      {/* ── HEADER ── */}
      <header className="bi-header">
        <div className="bi-header-left">
          <div className="bi-clock">
            <span className="bi-clock-time">{timeStr}</span>
            <span className="bi-clock-date">{dateStr}</span>
          </div>

          <div className="bi-range-group" role="group" aria-label="Time range">
            {([
              ['today', t('bi.rangeToday')],
              ['7d', t('bi.range7d')],
              ['30d', t('bi.range30d')],
            ] as [TimeRange, string][]).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`bi-range-btn${range === key ? ' is-active' : ''}`}
                aria-pressed={range === key}
                onClick={() => setRange(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="bi-header-center">
          <div className="bi-title-row">
            <span className="bi-title-wing bi-title-wing-left" aria-hidden="true" />
            <h1 className="bi-title">
              {serviceName && serviceName !== 'Temperate' ? `${serviceName} · ${t('bi.title')}` : t('bi.title')}
            </h1>
            <span className="bi-title-wing bi-title-wing-right" aria-hidden="true" />
          </div>
          <div className="bi-title-sub">
            <span className={`bi-data-badge${isSynced ? ' is-synced' : ''}`}>
              {isSynced ? t('bi.liveSynced') : t('bi.demoMode')}
            </span>
            <span>{t('bi.charts.clickHint')}</span>
          </div>
        </div>

        <div className="bi-header-right">
          <button
            type="button"
            className="bi-icon-btn"
            aria-pressed={isLive}
            title={isLive ? t('bi.pauseLive') : t('bi.resumeLive')}
            onClick={() => setIsLive((v) => !v)}
          >
            <span className={`bi-live-dot${isLive ? '' : ' is-paused'}`} aria-hidden="true" />
            {isLive ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
            <span className="bi-btn-label-desktop">{isLive ? t('bi.live') : t('bi.paused')}</span>
          </button>

          <button
            type="button"
            className="bi-icon-btn"
            aria-label="Toggle language"
            onClick={() => i18n.changeLanguage(isZh ? 'en' : 'zh')}
          >
            <GlobalOutlined />
            <span>{isZh ? 'EN' : '中文'}</span>
          </button>

          <button
            type="button"
            className="bi-icon-btn"
            aria-label={isFullscreen ? t('bi.exitFullscreen') : t('bi.fullscreen')}
            title={isFullscreen ? t('bi.exitFullscreen') : t('bi.fullscreen')}
            onClick={toggleFullscreen}
          >
            {isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
          </button>

          {authToken ? (
            <Dropdown
              placement="bottomRight"
              menu={{
                items: [
                  {
                    key: 'admin',
                    icon: <DashboardOutlined />,
                    label: t('bi.enterAdmin'),
                    onClick: () => navigate('/admin'),
                  },
                  {
                    key: 'profile',
                    icon: <UserOutlined />,
                    label: t('nav.profile'),
                    onClick: () => navigate('/admin/profile'),
                  },
                  {
                    key: 'password',
                    icon: <KeyOutlined />,
                    label: t('changePassword.title'),
                    onClick: () => setChangePasswordOpen(true),
                  },
                  { type: 'divider' },
                  {
                    key: 'logout',
                    icon: <LogoutOutlined />,
                    label: t('nav.logout'),
                    danger: true,
                    onClick: handleLogout,
                  },
                ],
              }}
            >
              <button type="button" className="bi-user-trigger">
                <Avatar
                  size={24}
                  icon={<UserOutlined />}
                  style={{ background: 'linear-gradient(135deg,#3b82f6,#22d3ee)', flexShrink: 0 }}
                />
                <span className="bi-user-name">{user?.display_name || user?.username}</span>
              </button>
            </Dropdown>
          ) : (
            <button
              type="button"
              className="bi-login-btn"
              onClick={() => navigate('/login')}
            >
              <LoginOutlined />
              <span>{t('bi.signIn')}</span>
            </button>
          )}
        </div>
      </header>

      {/* ── MAIN BODY ── */}
      <main className="bi-body">
        {/* Row 1: KPI Cards */}
        <section className="bi-card bi-kpi-card">
          <span className="bi-kpi-label">{t('bi.kpi.totalUsers')}</span>
          <div className="bi-kpi-value-row">
            <span className="bi-kpi-value" style={{ color: '#22d3ee' }}>{kpiUsers.toLocaleString()}</span>
          </div>
          <div className="bi-kpi-meta">
            <span className="bi-kpi-delta is-up">{t('bi.kpi.todayDelta', { count: dataset.todayDelta })}</span>
            <span className="bi-kpi-sub">{t('bi.kpi.subVsLastMonth')}</span>
          </div>
        </section>

        <section className="bi-card bi-kpi-card">
          <span className="bi-kpi-label">{t('bi.kpi.onlineNow')}</span>
          <div className="bi-kpi-value-row">
            <span className="bi-kpi-value" style={{ color: '#10b981' }}>{kpiOnline.toLocaleString()}</span>
            <span className="bi-kpi-unit">{t('bi.kpi.unitPeople')}</span>
          </div>
          <div className="bi-kpi-meta">
            <span className={`bi-kpi-delta ${kpiOnline >= dataset.kpiOnlineBase ? 'is-up' : 'is-down'}`}>
              {kpiOnline >= dataset.kpiOnlineBase ? `+${kpiOnline - dataset.kpiOnlineBase}` : kpiOnline - dataset.kpiOnlineBase}
            </span>
            <span className="bi-kpi-sub">{t('bi.kpi.subRealtime')}</span>
          </div>
        </section>

        <section className="bi-card bi-kpi-card">
          <span className="bi-kpi-label">{t('bi.kpi.apiRequests')}</span>
          <div className="bi-kpi-value-row">
            <span className="bi-kpi-value" style={{ color: '#f59e0b' }}>{kpiReq}</span>
            <span className="bi-kpi-unit">{t('bi.kpi.unitWan')}</span>
          </div>
          <div className="bi-kpi-meta">
            <span className="bi-kpi-delta is-up">{dataset.reqDelta}</span>
            <span className="bi-kpi-sub">{t('bi.kpi.subApiCalls')}</span>
          </div>
        </section>

        <section className="bi-card bi-kpi-card">
          <span className="bi-kpi-label">{t('bi.kpi.availability')}</span>
          <div className="bi-kpi-value-row">
            <span className="bi-kpi-value" style={{ color: '#60a5fa' }}>{kpiRate}</span>
            <span className="bi-kpi-unit">%</span>
          </div>
          <div className="bi-kpi-meta">
            <span className="bi-kpi-delta is-up">{dataset.rateDelta}</span>
            <span className="bi-kpi-sub">{t('bi.kpi.subAvg30d')}</span>
          </div>
        </section>

        {/* Row 2 Col 1: Interactive UV/PV Trend */}
        <section className="bi-card bi-area-traffic">
          <div className="bi-card-head">
            <div className="bi-card-title-wrap">
              <span className="bi-card-accent" />
              <span className="bi-card-title">{t('bi.cards.trafficTrend')}</span>
            </div>
            <div className="bi-card-extra">
              <button
                type="button"
                className={`bi-legend-toggle${showUv ? '' : ' is-hidden'}`}
                aria-pressed={showUv}
                onClick={() => setShowUv((v) => (v && !showPv ? true : !v))}
              >
                <span className="bi-legend-swatch" style={{ background: '#22d3ee' }} />
                UV
              </button>
              <button
                type="button"
                className={`bi-legend-toggle${showPv ? '' : ' is-hidden'}`}
                aria-pressed={showPv}
                onClick={() => setShowPv((v) => (v && !showUv ? true : !v))}
              >
                <span className="bi-legend-swatch" style={{ background: '#60a5fa' }} />
                PV
              </button>
            </div>
          </div>
          <TrafficTrendChart
            labels={dataset.labels}
            uv={uvSeries}
            pv={pvSeries}
            showUv={showUv}
            showPv={showPv}
            ratioLabel={t('bi.charts.ratio')}
          />
        </section>

        {/* Row 2 Col 2-3: Core Metrics */}
        <section className="bi-card bi-area-core">
          <div className="bi-card-head">
            <div className="bi-card-title-wrap">
              <span className="bi-card-accent" />
              <span className="bi-card-title">{t('bi.cards.coreMetrics')}</span>
            </div>
            <div className="bi-card-extra">
              <button
                type="button"
                className="bi-filter-pill"
                onClick={() => navigate(authToken ? '/admin' : '/login')}
              >
                {authToken ? t('bi.enterAdmin') : t('bi.signIn')} →
              </button>
            </div>
          </div>

          <div className="bi-metrics-grid">
            {coreMetrics.map((m) => (
              <button
                key={m.key}
                type="button"
                className="bi-metric-tile"
                style={{ borderColor: `${m.color}33` }}
                onClick={() => navigate(authToken ? m.path : '/login')}
              >
                <span
                  className="bi-metric-val"
                  style={{ color: m.color, textShadow: `0 0 18px ${m.color}55` }}
                >
                  {m.value.toLocaleString()}
                </span>
                <span className="bi-metric-label">{m.label}</span>
                <span className="bi-metric-desc">{m.desc}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Row 2 Col 4: Regional Distribution */}
        <section className="bi-card bi-area-region">
          <div className="bi-card-head">
            <div className="bi-card-title-wrap">
              <span className="bi-card-accent" />
              <span className="bi-card-title">{t('bi.cards.regionDist')}</span>
            </div>
            {pinnedRegion && (
              <button
                type="button"
                className="bi-filter-pill"
                onClick={() => setPinnedRegion(null)}
              >
                {t('bi.charts.resetSelection')}
              </button>
            )}
          </div>

          <div className="bi-region-wrap">
            <InteractiveDonut
              data={REGION_DATA}
              activeKey={activeRegionKey}
              onHover={setHoveredRegion}
              onSelect={(key) => setPinnedRegion((prev) => (prev === key ? null : key))}
              centerValue={activeRegion ? `${activeRegion.value}%` : '100%'}
              centerLabel={activeRegion ? t(`bi.regions.${activeRegion.key}`) : t('bi.charts.coverage')}
            />
            <div className="bi-region-legend">
              {REGION_DATA.map((d) => {
                const isActive = activeRegionKey === d.key
                return (
                  <button
                    key={d.key}
                    type="button"
                    className={`bi-region-row${isActive ? ' is-active' : ''}`}
                    aria-pressed={pinnedRegion === d.key}
                    onMouseEnter={() => setHoveredRegion(d.key)}
                    onMouseLeave={() => setHoveredRegion(null)}
                    onClick={() => setPinnedRegion((prev) => (prev === d.key ? null : d.key))}
                  >
                    <span className="bi-region-dot" style={{ background: d.color }} />
                    <span className="bi-region-name">{t(`bi.regions.${d.key}`)}</span>
                    <span className="bi-region-val" style={{ color: d.color }}>{d.value}%</span>
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        {/* Row 3 Col 1: API Request Bar Chart */}
        <section className="bi-card bi-area-api">
          <div className="bi-card-head">
            <div className="bi-card-title-wrap">
              <span className="bi-card-accent" />
              <span className="bi-card-title">{t('bi.cards.apiByPeriod')}</span>
            </div>
          </div>
          <ApiBarChart
            data={dataset.api}
            labels={dataset.labels}
            momLabel={t('bi.charts.mom')}
          />
        </section>

        {/* Row 3 Col 2: Module Invocations */}
        <section className="bi-card bi-area-modules">
          <div className="bi-card-head">
            <div className="bi-card-title-wrap">
              <span className="bi-card-accent" />
              <span className="bi-card-title">{t('bi.cards.moduleCalls')}</span>
            </div>
          </div>

          <div className="bi-module-list">
            {moduleRows.map((m) => (
              <button
                key={m.key}
                type="button"
                className={`bi-module-row${selectedModule === m.key ? ' is-active' : ''}`}
                aria-pressed={selectedModule === m.key}
                onMouseEnter={() => setSelectedModule(m.key)}
                onClick={() => setSelectedModule(m.key)}
              >
                <span className="bi-module-name">{t(`bi.modules.${m.key}`)}</span>
                <span className="bi-module-track">
                  <span className="bi-module-fill" style={{ display: 'block', width: `${m.pct}%` }} />
                </span>
                <span className="bi-module-val">{m.calls}</span>
              </button>
            ))}
          </div>

          {activeModuleRow && (
            <div className="bi-module-detail">
              <span>
                <strong style={{ color: '#e2f2ff' }}>{t(`bi.modules.${activeModuleRow.key}`)}</strong>
              </span>
              <span>
                {t('bi.charts.share')}: <strong style={{ color: '#22d3ee' }}>{activeModuleRow.share}%</strong>
              </span>
              <span>
                {t('bi.charts.latency')}: <strong style={{ color: '#34d399' }}>{activeModuleRow.latencyMs}ms</strong>
              </span>
            </div>
          )}
        </section>

        {/* Row 3 Col 3: Live Event Feed */}
        <section className="bi-card bi-area-feed">
          <div className="bi-card-head">
            <div className="bi-card-title-wrap">
              <span className="bi-card-accent" />
              <span className="bi-card-title">{t('bi.cards.liveFeed')}</span>
            </div>
          </div>

          <div className="bi-filter-row" role="tablist" aria-label="Event level filter">
            {(['all', 'info', 'success', 'warn', 'error'] as FeedLevel[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                role="tab"
                aria-selected={feedFilter === lvl}
                className={`bi-filter-pill${feedFilter === lvl ? ' is-active' : ''}`}
                onClick={() => setFeedFilter(lvl)}
              >
                {t(`bi.feed.${lvl}`)}
              </button>
            ))}
          </div>

          <div className="bi-feed-list">
            {filteredFeed.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '24px 8px', fontSize: 12, color: '#7b99b8' }}>
                {t('bi.feed.empty')}
              </div>
            ) : (
              filteredFeed.map((item) => {
                const expanded = expandedFeedId === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`bi-feed-row${expanded ? ' is-expanded' : ''}`}
                    aria-expanded={expanded}
                    onClick={() => setExpandedFeedId((prev) => (prev === item.id ? null : item.id))}
                  >
                    <div className="bi-feed-main">
                      <span className="bi-feed-dot" style={{ background: LEVEL_COLORS[item.type] }} />
                      <span className="bi-feed-time">{item.time}</span>
                      <span className="bi-feed-msg">{isZh ? item.zh : item.en}</span>
                    </div>
                    {expanded && (
                      <div className="bi-feed-meta">
                        <span>{t('bi.feed.sourceLabel')}: {item.source}</span>
                        <span>{t('bi.feed.ipLabel')}: {item.ip}</span>
                      </div>
                    )}
                  </button>
                )
              })
            )}
          </div>
        </section>

        {/* Row 3 Col 4: System Health */}
        <section className="bi-card bi-area-health">
          <div className="bi-card-head">
            <div className="bi-card-title-wrap">
              <span className="bi-card-accent" />
              <span className="bi-card-title">{t('bi.cards.systemStatus')}</span>
            </div>
          </div>

          <div className="bi-health-body">
            <GaugeChart
              value={healthScore}
              label={t('bi.charts.healthScore')}
              statusText={healthScore >= 90 ? t('bi.charts.healthy') : t('bi.charts.elevated')}
            />

            <div className="bi-resource-grid">
              {(['cpu', 'mem', 'disk', 'net'] as ResourceKey[]).map((key) => {
                const item = resources[key]
                return (
                  <button
                    key={key}
                    type="button"
                    className={`bi-resource-btn${selectedResource === key ? ' is-active' : ''}`}
                    aria-pressed={selectedResource === key}
                    onClick={() => setSelectedResource(key)}
                  >
                    <span className="bi-resource-val" style={{ color: item.color }}>{item.val}%</span>
                    <span className="bi-resource-label">{item.label}</span>
                  </button>
                )
              })}
            </div>

            <div className="bi-resource-bar-wrap">
              <div className="bi-resource-bar-head">
                <span>{activeResource.label}</span>
                <strong style={{ color: activeResource.color, fontVariantNumeric: 'tabular-nums' }}>
                  {activeResource.val}%
                </strong>
              </div>
              <div className="bi-module-track">
                <div
                  className="bi-module-fill"
                  style={{
                    width: `${activeResource.val}%`,
                    background: activeResource.color,
                    boxShadow: `0 0 8px ${activeResource.color}66`,
                  }}
                />
              </div>
            </div>
          </div>
        </section>
      </main>

      {changePasswordOpen && (
        <ChangePasswordModal
          open={changePasswordOpen}
          onSuccess={() => setChangePasswordOpen(false)}
          onCancel={() => setChangePasswordOpen(false)}
        />
      )}
    </div>
  )
}

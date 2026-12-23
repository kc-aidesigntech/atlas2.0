/**
 * Compact radial load visualization for habitat/work/social domains used by
 * profile and station panels, with optional click-through behavior.
 * My Wallet passes dualStrain so the same spokes overlay self-assessment
 * strain and enrollee Intentional Peer Support Core Competencies (IPSCC) strain.
 */
import React from 'react'
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer } from 'recharts'
import type { DomainLoad } from '@/features/atlas2026/shared/contracts'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'

interface RadialStrainLoad {
  habitat: number
  work: number
  socialNetworks: number
}

interface RadialLoadChartProps {
  load: DomainLoad | null
  onClick?: () => void
  size?: 'default' | 'large'
  /** When set, the chart overlays self-assessment strain and enrollee strain on the three spokes. */
  dualStrain?: {
    self: RadialStrainLoad | null
    enrollee: RadialStrainLoad | null
  } | null
}

interface ChartAxisPoint {
  axis: string
  label: string
  value: number
  self?: number
  enrollee?: number
}

interface RadarPoint {
  x: number
  y: number
  value?: number
}

function wrapAxisLabel(label: string) {
  if (!label.includes(' ')) return [label]
  return label.split(/\s+/).filter(Boolean)
}

function hexToRgb(hex: string) {
  const normalized = hex.replace('#', '')
  if (normalized.length !== 6) return null
  return [
    parseInt(normalized.slice(0, 2), 16),
    parseInt(normalized.slice(2, 4), 16),
    parseInt(normalized.slice(4, 6), 16)
  ] as const
}

function rgbToHex(r: number, g: number, b: number) {
  return `#${[r, g, b].map((channel) => Math.max(0, Math.min(255, channel)).toString(16).padStart(2, '0')).join('')}`
}

function interpolateHexColor(startHex: string, endHex: string, ratio: number) {
  const a = hexToRgb(startHex)
  const b = hexToRgb(endHex)
  if (!a || !b) return startHex
  const t = Math.max(0, Math.min(1, ratio))
  const r = Math.round(a[0] + (b[0] - a[0]) * t)
  const g = Math.round(a[1] + (b[1] - a[1]) * t)
  const bl = Math.round(a[2] + (b[2] - a[2]) * t)
  return rgbToHex(r, g, bl)
}

/**
 * Burden-spectrum color ramp:
 * - low values stay predominantly green longer (bias for low-strain readability)
 * - then transition through yellow
 * - then ramp to red near the upper end
 */
function loadScaleTriColor(greenHex: string, yellowHex: string, redHex: string, ratio: number) {
  const t = Math.max(0, Math.min(1, ratio))
  const lowToMidPivot = 0.45
  if (t <= lowToMidPivot) {
    const local = t / lowToMidPivot
    return interpolateHexColor(greenHex, yellowHex, local ** 1.7)
  }
  const local = (t - lowToMidPivot) / (1 - lowToMidPivot)
  return interpolateHexColor(yellowHex, redHex, local ** 1.05)
}

function loadScaleSegmentColor(
  greenHex: string,
  yellowHex: string,
  redHex: string,
  segmentIndex: number,
  segmentCount: number
) {
  if (segmentCount <= 1) return greenHex
  const ratio = segmentIndex / (segmentCount - 1)
  return loadScaleTriColor(greenHex, yellowHex, redHex, ratio)
}

function loadScaleValueColor(
  greenHex: string,
  yellowHex: string,
  redHex: string,
  value: number,
  minValue: number,
  maxValue: number
) {
  const lower = Math.min(minValue, maxValue)
  const upper = Math.max(minValue, maxValue)
  const clampedValue = Math.max(lower, Math.min(upper, value))
  const ratio = upper === lower ? 0 : (clampedValue - lower) / (upper - lower)
  return loadScaleTriColor(greenHex, yellowHex, redHex, ratio)
}

function AxisTick(props: {
  x?: number
  y?: number
  cx?: number
  cy?: number
  payload?: { value?: string }
  labelMap?: ReadonlyMap<string, string>
  fontSize?: string
  dxOffset?: number
  upperDy?: number
  lowerDy?: number
}) {
  const axisKey = props.payload?.value || ''
  const label = props.labelMap?.get(axisKey) || ''
  if (!label.trim()) return null

  const x = props.x ?? 0
  const y = props.y ?? 0
  const cx = props.cx ?? 0
  const cy = props.cy ?? 0
  const lines = wrapAxisLabel(label)
  const anchor = Math.abs(x - cx) < 8 ? 'middle' : x > cx ? 'start' : 'end'
  const dxOffset = props.dxOffset ?? 12
  const dx = anchor === 'middle' ? 0 : anchor === 'start' ? dxOffset : -dxOffset
  const baseDy = y < cy ? (props.upperDy ?? -8) : y > cy ? (props.lowerDy ?? 10) : 4

  return (
    <text
      x={x + dx}
      y={y + baseDy}
      textAnchor={anchor}
      fill={SP_COLORS.text}
      fontFamily="Helvetica, Arial, sans-serif"
      fontSize={props.fontSize ?? '13'}
      fontWeight={500}
    >
      {lines.map((line, index) => (
        <tspan key={`${label}-${line}-${index}`} x={x + dx} dy={index === 0 ? 0 : 13}>
          {line}
        </tspan>
      ))}
    </text>
  )
}

function SpectrumRadarShape(props: {
  points?: RadarPoint[]
  fill?: string
  fillOpacity?: number
  strokeWidth?: number
  dotRadius: number
  lowHex: string
  highHex: string
  midHex: string
  valueMin: number
  valueMax: number
  gradientPrefix: string
}) {
  const points = props.points || []
  if (!points.length) return null

  const closedPoints = points.length > 1 ? [...points, points[0]] : points
  const polygonPath = closedPoints
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x},${point.y}`)
    .join(' ')
    .concat(' Z')
  const gradientIds = points.map((_, index) => `${props.gradientPrefix}-segment-${index}`)

  return (
    <g>
      <defs>
        {points.map((point, index) => {
          const nextPoint = points[(index + 1) % points.length]
          const startValue = point.value ?? 0
          const endValue = nextPoint.value ?? 0
          const startColor = loadScaleValueColor(
            props.lowHex,
            props.midHex,
            props.highHex,
            startValue,
            props.valueMin,
            props.valueMax
          )
          const endColor = loadScaleValueColor(
            props.lowHex,
            props.midHex,
            props.highHex,
            endValue,
            props.valueMin,
            props.valueMax
          )
          return (
            <linearGradient
              key={gradientIds[index]}
              id={gradientIds[index]}
              x1={point.x}
              y1={point.y}
              x2={nextPoint.x}
              y2={nextPoint.y}
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor={startColor} />
              <stop offset="100%" stopColor={endColor} />
            </linearGradient>
          )
        })}
      </defs>
      <path d={polygonPath} fill={props.fill} fillOpacity={props.fillOpacity ?? 0.5} />
      {points.map((point, index) => {
        const nextPoint = points[(index + 1) % points.length]
        return (
          <line
            key={`segment-${index}`}
            x1={point.x}
            y1={point.y}
            x2={nextPoint.x}
            y2={nextPoint.y}
            stroke={`url(#${gradientIds[index]})`}
            strokeWidth={props.strokeWidth ?? 2}
            strokeLinecap="round"
          />
        )
      })}
      {points.map((point, index) => {
        const color = loadScaleValueColor(
          props.lowHex,
          props.midHex,
          props.highHex,
          point.value ?? 0,
          props.valueMin,
          props.valueMax
        )
        return (
          <circle
            key={`dot-${index}`}
            cx={point.x}
            cy={point.y}
            r={props.dotRadius}
            fill={color}
            stroke={SP_COLORS.white}
            strokeWidth={1.25}
          />
        )
      })}
    </g>
  )
}

export default function RadialLoadChart({ load, onClick, size = 'default', dualStrain = null }: RadialLoadChartProps) {
  const isDualStrain = Boolean(dualStrain)
  const habitat = isDualStrain ? 0 : load?.habitat || 0
  const work = isDualStrain ? 0 : load?.work || 0
  const social = isDualStrain ? 0 : load?.socialNetworks || 0
  const selfHabitat = dualStrain?.self?.habitat || 0
  const selfWork = dualStrain?.self?.work || 0
  const selfSocial = dualStrain?.self?.socialNetworks || 0
  const enrolleeHabitat = dualStrain?.enrollee?.habitat || 0
  const enrolleeWork = dualStrain?.enrollee?.work || 0
  const enrolleeSocial = dualStrain?.enrollee?.socialNetworks || 0
  const habitatSocialBlend = (habitat + social) / 2
  const socialWorkBlend = (social + work) / 2
  const workHabitatBlend = (work + habitat) / 2
  const maxDomainValue = Math.max(
    habitat,
    habitatSocialBlend,
    social,
    socialWorkBlend,
    work,
    workHabitatBlend,
    selfHabitat,
    selfWork,
    selfSocial,
    enrolleeHabitat,
    enrolleeWork,
    enrolleeSocial,
    1
  )
  const chartDomainMax = isDualStrain ? 5 : Math.max(6, Math.min(9, Math.ceil(maxDomainValue + 2)))

  // Keep vertex order aligned with domain-spectrum controls so clockwise
  // orientation is consistent anywhere we render habitat/social/work.
  const data: ChartAxisPoint[] = isDualStrain
    ? [
        { axis: 'habitat', label: 'habitat', value: Math.max(selfHabitat, enrolleeHabitat), self: selfHabitat, enrollee: enrolleeHabitat },
        { axis: 'habitat-social-blend', label: '', value: Math.max((selfHabitat + selfSocial) / 2, (enrolleeHabitat + enrolleeSocial) / 2), self: (selfHabitat + selfSocial) / 2, enrollee: (enrolleeHabitat + enrolleeSocial) / 2 },
        { axis: 'social-networks', label: 'social networks', value: Math.max(selfSocial, enrolleeSocial), self: selfSocial, enrollee: enrolleeSocial },
        { axis: 'social-work-blend', label: '', value: Math.max((selfSocial + selfWork) / 2, (enrolleeSocial + enrolleeWork) / 2), self: (selfSocial + selfWork) / 2, enrollee: (enrolleeSocial + enrolleeWork) / 2 },
        { axis: 'work', label: 'work', value: Math.max(selfWork, enrolleeWork), self: selfWork, enrollee: enrolleeWork },
        { axis: 'work-habitat-blend', label: '', value: Math.max((selfWork + selfHabitat) / 2, (enrolleeWork + enrolleeHabitat) / 2), self: (selfWork + selfHabitat) / 2, enrollee: (enrolleeWork + enrolleeHabitat) / 2 }
      ]
    : [
        { axis: 'habitat', label: 'habitat', value: habitat },
        { axis: 'habitat-social-blend', label: '', value: habitatSocialBlend },
        { axis: 'social-networks', label: 'social networks', value: social },
        { axis: 'social-work-blend', label: '', value: socialWorkBlend },
        { axis: 'work', label: 'work', value: work },
        { axis: 'work-habitat-blend', label: '', value: workHabitatBlend }
      ]
  const axisLabelMap = React.useMemo(() => new Map(data.map((point) => [point.axis, point.label])), [data])
  const tickCount = Math.min(Math.max(Math.ceil(chartDomainMax), 3), 6)
  const Wrapper = onClick ? 'button' : 'div'
  const isLarge = size === 'large'
  /** Tight wrapper: chart block is fixed height; no percentage split (avoids empty band above helper). */
  const wrapperClassName = isLarge
    ? 'w-fit max-w-[min(100vw-2rem,780px)] pl-2 pr-1 sm:pl-3 sm:pr-2'
    : 'w-fit max-w-[min(100vw-2rem,460px)] pl-1.5 pr-2 sm:pl-2 sm:pr-3'
  const chartShellClassName = 'h-full min-h-0 w-full max-w-full overflow-visible'
  const chartBlockHeightClass = isLarge ? 'h-[320px] sm:h-[346px] lg:h-[366px]' : 'h-[242px] sm:h-[265px]'
  const chartBlockWidthClass = isLarge
    ? 'w-[min(100%,728px)] min-w-[364px] sm:w-[min(100%,780px)]'
    : 'w-[min(100%,368px)] min-w-[272px] sm:w-[min(100%,392px)]'
  /** Extra left margin so angle labels (e.g. «social networks») are not clipped by the SVG box. */
  const chartMargin = isLarge
    ? { top: 0, right: 64, bottom: 6, left: 108 }
    : { top: 8, right: 28, bottom: 20, left: 88 }
  const outerRadius = isLarge ? '92%' : '86%'
  const chartCx = isLarge ? '50%' : '51%'
  const chartCy = isLarge ? '46%' : '50%'
  const axisFontSize = isLarge ? '17' : '14'
  const axisDx = isLarge ? 18 : 14
  const axisUpperDy = isLarge ? -10 : -8
  const axisLowerDy = isLarge ? 12 : 10
  const helperClassName = isLarge
    ? 'mt-0 block w-full max-w-[min(100%,420px)] text-center text-[12px] uppercase leading-tight tracking-[0.08em] text-[#9f9f9f]'
    : 'mt-0.5 block w-full max-w-[min(100%,392px)] text-center text-[10px] uppercase leading-tight tracking-[0.08em] text-[#9f9f9f]'
  const radarStrokeWidth = isLarge ? 1.5 : 2
  const radarDotRadius = isLarge ? 5.5 : 3.75

  const loadScaleLowHex = SP_COLORS.deepGreen
  const loadScaleMidHex = SP_COLORS.yellow
  const loadScaleHighHex = SP_COLORS.red
  const [loadScaleTooltip, setLoadScaleTooltip] = React.useState<{ x: number; y: number } | null>(null)
  const radarGradientPrefix = React.useId()

  const layoutClasses = 'flex flex-col items-center gap-0'

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`${layoutClasses} relative overflow-visible ${wrapperClassName} ${
        onClick ? 'cursor-pointer rounded-[28px] transition-opacity hover:opacity-90' : ''
      }`}
      aria-label={onClick ? (isDualStrain ? 'Open competency strain scores' : 'Open radial load source table') : undefined}
      onMouseEnter={(e) => setLoadScaleTooltip({ x: e.clientX, y: e.clientY })}
      onMouseMove={(e) => setLoadScaleTooltip({ x: e.clientX, y: e.clientY })}
      onMouseLeave={() => setLoadScaleTooltip(null)}
    >
      <div className={`flex shrink-0 justify-center overflow-visible ${chartBlockHeightClass} ${chartBlockWidthClass}`}>
        <div className={chartShellClassName}>
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart data={data} cx={chartCx} cy={chartCy} outerRadius={outerRadius} startAngle={90} endAngle={-270} margin={chartMargin}>
              <PolarGrid
                gridType="polygon"
                radialLines
                stroke={SP_COLORS.text}
                strokeOpacity={0.38}
                strokeWidth={0.55}
              />
              <PolarRadiusAxis
                domain={[0, chartDomainMax]}
                tickCount={tickCount}
                tick={{ fill: 'transparent', fontSize: 1 }}
                axisLine={false}
                tickLine={false}
              />
              <PolarAngleAxis
                dataKey="axis"
                tick={(tickProps) => (
                  <AxisTick
                    {...tickProps}
                    labelMap={axisLabelMap}
                    fontSize={axisFontSize}
                    dxOffset={axisDx}
                    upperDy={axisUpperDy}
                    lowerDy={axisLowerDy}
                  />
                )}
                axisLine={false}
                tickLine={false}
              />
              {isDualStrain ? (
                <>
                  {dualStrain?.self ? (
                    <Radar
                      name="Self"
                      dataKey="self"
                      stroke={SP_COLORS.blue}
                      fill={SP_COLORS.blue}
                      fillOpacity={0.28}
                      strokeWidth={radarStrokeWidth}
                      isAnimationActive={false}
                      dot={{ r: radarDotRadius, fill: SP_COLORS.blue, stroke: SP_COLORS.white, strokeWidth: 1 }}
                    />
                  ) : null}
                  {dualStrain?.enrollee ? (
                    <Radar
                      name="Enrollee"
                      dataKey="enrollee"
                      stroke={SP_COLORS.red}
                      fill={SP_COLORS.red}
                      fillOpacity={0.16}
                      strokeWidth={radarStrokeWidth}
                      isAnimationActive={false}
                      dot={{ r: radarDotRadius, fill: SP_COLORS.red, stroke: SP_COLORS.white, strokeWidth: 1 }}
                    />
                  ) : null}
                </>
              ) : (
                <Radar
                  dataKey="value"
                  stroke="transparent"
                  fill={SP_COLORS.white}
                  fillOpacity={0.5}
                  strokeOpacity={1}
                  strokeWidth={radarStrokeWidth}
                  isAnimationActive={false}
                  dot={false}
                  shape={(shapeProps) => (
                    <SpectrumRadarShape
                      points={shapeProps.points as RadarPoint[]}
                      fill={shapeProps.fill as string}
                      fillOpacity={shapeProps.fillOpacity as number}
                      strokeWidth={shapeProps.strokeWidth as number}
                      dotRadius={radarDotRadius}
                      lowHex={loadScaleLowHex}
                      midHex={loadScaleMidHex}
                      highHex={loadScaleHighHex}
                      valueMin={1}
                      valueMax={9}
                      gradientPrefix={radarGradientPrefix}
                    />
                  )}
                />
              )}
            </RadarChart>
          </ResponsiveContainer>
        </div>
      </div>
      {isDualStrain ? (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-3 text-[11px] text-[#9eacb9]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: SP_COLORS.blue }} />
            Self
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: SP_COLORS.red }} />
            Enrollee
          </span>
        </div>
      ) : null}
      {loadScaleTooltip && !isDualStrain ? (
        <div
          className="pointer-events-none fixed z-[80] w-[min(92vw,240px)] rounded-[14px] border px-3 py-2.5 shadow-lg"
          style={{
            left: (() => {
              const pad = 12
              const tipW = 248
              const vw = typeof window !== 'undefined' ? window.innerWidth : 1200
              return Math.max(pad, Math.min(loadScaleTooltip.x + 14, vw - tipW - pad))
            })(),
            top: (() => {
              const pad = 12
              const tipH = 140
              const vh = typeof window !== 'undefined' ? window.innerHeight : 800
              return Math.max(pad, Math.min(loadScaleTooltip.y + 14, vh - tipH - pad))
            })(),
            borderColor: '#ffffff38',
            backgroundColor: 'rgba(8, 8, 8, 0.96)',
            color: SP_COLORS.text
          }}
          role="tooltip"
        >
          <div className="text-[11px] font-medium uppercase tracking-[0.1em]" style={{ color: SP_COLORS.muted }}>
            radial scale
          </div>
          <p className="mt-1 text-[12px] leading-snug" style={{ color: '#e4e8eb' }}>
            Distance from center matches ring steps on the chart ({tickCount} levels). Lower values are closer to the center.
          </p>
          <div className="mt-2 flex h-2.5 w-full gap-px overflow-hidden rounded-sm" aria-hidden="true">
            {Array.from({ length: tickCount }).map((_, index) => (
              <div
                key={index}
                className="min-w-0 flex-1"
                style={{
                  backgroundColor: loadScaleSegmentColor(loadScaleLowHex, loadScaleMidHex, loadScaleHighHex, index, tickCount)
                }}
              />
            ))}
          </div>
          <div className="mt-1.5 flex justify-between gap-2 text-[11px] leading-snug" style={{ color: SP_COLORS.muted }}>
            <span className="text-left">manageable strain (low)</span>
            <span className="text-right">destabilizing load (high)</span>
          </div>
        </div>
      ) : null}
      {onClick ? (
        <small className={helperClassName}>
          {isDualStrain ? 'click chart to inspect competency scores' : 'click chart to inspect source rows'}
        </small>
      ) : null}
    </Wrapper>
  )
}

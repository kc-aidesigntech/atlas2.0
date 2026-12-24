/**
 * Dual-marker rail for one Intentional Peer Support Core Competencies (IPSCC)
 * comparison. Blue is self strain, red is enrollee strain. Distance between
 * the markers is the gap. Hover titles keep the decimals.
 */
import { AtlasStatusPill } from '@/features/atlas2026/components/AtlasPrimitives'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'
import {
  ipsccStrainRailDirection,
  ipsccStrainRailPercent
} from '@/features/atlas2026/wallet/domain/ipsccDomainStrain'

interface WalletIpsccDualMarkerRailProps {
  label?: string
  selfValue: number | null
  enrolleeValue: number | null
  coachingNeeded?: boolean
}

function formatScore(value: number | null) {
  return typeof value === 'number' ? value.toFixed(2) : '—'
}

function markerLeft(percent: number) {
  return `calc(7px + (100% - 14px) * ${percent / 100})`
}

export function WalletIpsccRailLegend() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#9eacb9]">
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: SP_COLORS.blue }} />
        Self
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: SP_COLORS.red }} />
        Enrollee
      </span>
      <span>less strain ← → more strain</span>
    </div>
  )
}

export default function WalletIpsccDualMarkerRail({
  label,
  selfValue,
  enrolleeValue,
  coachingNeeded = false
}: WalletIpsccDualMarkerRailProps) {
  const selfPercent = typeof selfValue === 'number' ? ipsccStrainRailPercent(selfValue) : null
  const enrolleePercent = typeof enrolleeValue === 'number' ? ipsccStrainRailPercent(enrolleeValue) : null
  const direction = ipsccStrainRailDirection(selfValue, enrolleeValue)
  const gapStart = selfPercent !== null && enrolleePercent !== null ? Math.min(selfPercent, enrolleePercent) : null
  const gapWidth = selfPercent !== null && enrolleePercent !== null ? Math.abs(selfPercent - enrolleePercent) : null
  const showHeader = Boolean(label) || coachingNeeded || Boolean(direction)

  return (
    <div>
      {showHeader ? (
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          {label ? <span className="text-[13px] text-white">{label}</span> : null}
          {coachingNeeded ? (
            <AtlasStatusPill color="#f0c36a" className="px-2 py-0.5 text-[10px] uppercase tracking-[0.08em]">
              coach
            </AtlasStatusPill>
          ) : null}
          {direction ? <span className="ml-auto text-[12px] text-[#9f9f9f]">{direction}</span> : null}
        </div>
      ) : null}
      <div
        className="relative h-[18px]"
        role="img"
        aria-label={`${label || 'strain rail'}: self ${formatScore(selfValue)}, enrollee ${formatScore(enrolleeValue)}`}
      >
        {/* The track runs between the marker centers so 1 and 5 stay inside the rail. */}
        <div
          className="absolute top-1/2 h-[6px] -translate-y-1/2 rounded-full"
          style={{ left: 7, right: 7, backgroundColor: '#ffffff18', border: '1px solid #ffffff25' }}
        />
        {gapStart !== null && gapWidth !== null && gapWidth > 0 ? (
          <div
            className="absolute top-1/2 h-[6px] -translate-y-1/2 rounded-full"
            style={{
              left: markerLeft(gapStart),
              width: `calc((100% - 14px) * ${gapWidth / 100})`,
              backgroundColor: '#ffffff28'
            }}
          />
        ) : null}
        {selfPercent !== null ? (
          <span
            title={`Self ${formatScore(selfValue)}`}
            className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border"
            style={{ left: markerLeft(selfPercent), backgroundColor: SP_COLORS.blue, borderColor: SP_COLORS.white }}
          />
        ) : null}
        {enrolleePercent !== null ? (
          <span
            title={`Enrollee ${formatScore(enrolleeValue)}`}
            className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border"
            style={{ left: markerLeft(enrolleePercent), backgroundColor: SP_COLORS.red, borderColor: SP_COLORS.white }}
          />
        ) : null}
      </div>
    </div>
  )
}

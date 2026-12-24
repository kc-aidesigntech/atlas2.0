import React from 'react'
import { AtlasCloseButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'
import {
  largestIpsccDisparityRows,
  type IpsccDomainStrainView
} from '@/features/atlas2026/wallet/domain/ipsccDomainStrain'
import WalletIpsccDualMarkerRail, { WalletIpsccRailLegend } from '@/features/atlas2026/wallet/ui/WalletIpsccDualMarkerRail'

interface WalletIpsccLoadOverlayProps {
  isOpen: boolean
  view: IpsccDomainStrainView
  onClose: () => void
}

function formatScore(value: number | null | undefined) {
  return typeof value === 'number' ? value.toFixed(2) : '—'
}

function formatLastThree(values: number[]) {
  if (!values.length) return '—'
  return values.map((value) => value.toFixed(2)).join(' · ')
}

/**
 * Spoke detail for the My Wallet radial chart. Dual-marker rails show the
 * largest self–enrollee Intentional Peer Support Core Competencies (IPSCC)
 * gaps first. Each habitat, work, or social networks group then lists
 * competency moving averages and the last three strain scores. Higher
 * numbers are more strain.
 */
export default function WalletIpsccLoadOverlay({ isOpen, view, onClose }: WalletIpsccLoadOverlayProps) {
  if (!isOpen) return null

  // Largest gaps become the short rail list; empty when a pair is still missing.
  const largestGapRows = largestIpsccDisparityRows(view)

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 px-5 py-6 backdrop-blur-[2px]" onClick={onClose}>
      <div
        className="max-h-[calc(100vh-72px)] w-full max-w-[980px] overflow-y-auto rounded-[34px] border px-6 py-5"
        style={{ borderColor: SP_COLORS.white, backgroundColor: '#020202' }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <small className="block text-[12px] uppercase tracking-[0.18em] text-[#9f9f9f]">radial load inputs</small>
            <h3 className="text-[28px] font-medium text-white">Competency strain by spoke</h3>
            <small className="text-[13px] text-[#c7c7c7]">
              Higher numbers are more strain. A wider gap between enrollee and self means more coaching is needed.
            </small>
          </div>
          <AtlasCloseButton
            onClick={onClose}
            style={{ ['--button-border-color' as const]: SP_COLORS.white } as React.CSSProperties}
          />
        </div>

        {!view.enrolleeAveragesRevealed ? (
          <div className="mb-5 rounded-[22px] border px-4 py-3 text-[13px] text-[#d7e0e9]" style={{ borderColor: '#ffffff20' }}>
            Enrollee averages stay hidden until {view.privacyFloor} encounter submissions protect anonymity
            ({view.enrolleeSubmissionCount} of {view.privacyFloor} so far). Individual enrollee responses are never shown.
          </div>
        ) : null}

        {largestGapRows.length ? (
          <div className="mb-5 rounded-[26px] border p-4" style={{ borderColor: '#ffffff25' }}>
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <small className="block text-[12px] uppercase tracking-[0.12em] text-[#bdbdbd]">largest gaps</small>
                <small className="mt-1 block text-[12px] text-[#8f8f8f]">
                  Two markers on each rail. Distance is the self–enrollee gap. Hover a marker for the moving average.
                </small>
              </div>
              <WalletIpsccRailLegend />
            </div>
            <div className="space-y-4">
              {largestGapRows.map((row) => (
                <WalletIpsccDualMarkerRail
                  key={row.competencyKey}
                  label={row.label}
                  selfValue={row.selfMovingAverage}
                  enrolleeValue={row.enrolleeMovingAverage}
                  coachingNeeded={row.coachingNeeded}
                />
              ))}
            </div>
          </div>
        ) : null}

        <div className="space-y-4">
          {view.spokes.map((spoke) => (
            <div key={spoke.domain} className="rounded-[26px] border p-4" style={{ borderColor: '#ffffff25' }}>
              <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <small className="block text-[12px] uppercase tracking-[0.12em] text-[#bdbdbd]">{spoke.label}</small>
                  <div className="mt-1 text-[13px] text-white">
                    Self {formatScore(spoke.selfMovingAverage)} · Enrollee {formatScore(spoke.enrolleeMovingAverage)} · Gap {formatScore(spoke.disparity)}
                  </div>
                  <div className="mt-3">
                    <WalletIpsccDualMarkerRail
                      selfValue={spoke.selfMovingAverage}
                      enrolleeValue={spoke.enrolleeMovingAverage}
                    />
                  </div>
                </div>
                {spoke.coachingNeeded ? (
                  <small className="text-[12px] text-[#f0c36a]">coaching needed: perception gap is wide on this spoke</small>
                ) : null}
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full border-separate border-spacing-0 text-left text-[13px] text-white">
                  <thead>
                    <tr className="text-[11px] uppercase tracking-[0.08em] text-[#9f9f9f]">
                      <th className="border-b border-white/10 px-3 py-2 font-medium">competency</th>
                      <th className="border-b border-white/10 px-3 py-2 font-medium text-right">self moving avg</th>
                      <th className="border-b border-white/10 px-3 py-2 font-medium text-right">self last three</th>
                      <th className="border-b border-white/10 px-3 py-2 font-medium text-right">enrollee moving avg</th>
                      <th className="border-b border-white/10 px-3 py-2 font-medium text-right">enrollee last three</th>
                      <th className="border-b border-white/10 px-3 py-2 font-medium text-right">gap</th>
                    </tr>
                  </thead>
                  <tbody>
                    {spoke.competencies.map((row) => (
                      <tr key={row.competencyKey}>
                        <td className="border-b border-white/5 px-3 py-3">
                          {row.label}
                          {row.coachingNeeded ? <span className="ml-2 text-[11px] text-[#f0c36a]">coach</span> : null}
                        </td>
                        <td className="border-b border-white/5 px-3 py-3 text-right" style={{ color: SP_COLORS.blue }}>
                          {formatScore(row.selfMovingAverage)}
                        </td>
                        <td className="border-b border-white/5 px-3 py-3 text-right text-[#d7e0e9]">{formatLastThree(row.selfLastThree)}</td>
                        <td className="border-b border-white/5 px-3 py-3 text-right" style={{ color: SP_COLORS.red }}>
                          {formatScore(row.enrolleeMovingAverage)}
                        </td>
                        <td className="border-b border-white/5 px-3 py-3 text-right text-[#d7e0e9]">{formatLastThree(row.enrolleeLastThree)}</td>
                        <td className="border-b border-white/5 px-3 py-3 text-right">{formatScore(row.disparity)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
        <small className="mt-4 block text-[12px] text-[#8f8f8f]">
          Self last-three values are your own inverted scores, newest first. Enrollee last-three values are privacy-safe running averages after the anonymity floor, newest first.
        </small>
      </div>
    </div>
  )
}

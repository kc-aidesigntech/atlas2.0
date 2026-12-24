import { useEffect, useState } from 'react'
import { AtlasInsetCard } from '@/features/atlas2026/components/AtlasPrimitives'
import type { AtlasRole } from '@/features/atlas2026/shared/contracts'
import { tierDisplayLabel } from '@/features/atlas2026/shared/tiers'
import {
  emptyScribeMenuVisibility,
  fetchScribeMenuVisibility,
  setScribeMenuVisibility,
  type ScribeMenuVisibilityByRole
} from '@/features/atlas2026/scribe/data-access/scribeMenuVisibilityRepository'
import { SCRIBE_MENU_ROLES } from '@/features/atlas2026/scribe/scribeMenuVisibility'

interface AdminScribeMenuCardProps {
  onChanged?: (role: AtlasRole, visible: boolean) => void
}

export default function AdminScribeMenuCard({ onChanged }: AdminScribeMenuCardProps) {
  const [visibility, setVisibility] = useState<ScribeMenuVisibilityByRole>(emptyScribeMenuVisibility)
  const [isLoading, setIsLoading] = useState(true)
  const [busyRole, setBusyRole] = useState<AtlasRole | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setIsLoading(true)
    void fetchScribeMenuVisibility()
      .then((next) => {
        if (cancelled) return
        setVisibility(next)
        setError(null)
      })
      .catch((caught: unknown) => {
        if (cancelled) return
        setError(caught instanceof Error ? caught.message : 'Unable to load scribe menu settings.')
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function toggleRole(role: AtlasRole) {
    if (busyRole) return
    const nextVisible = !visibility[role]
    setBusyRole(role)
    setError(null)
    try {
      await setScribeMenuVisibility(role, nextVisible)
      setVisibility((current) => ({ ...current, [role]: nextVisible }))
      onChanged?.(role, nextVisible)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to update the scribe menu.')
    } finally {
      setBusyRole(null)
    }
  }

  return (
    <AtlasInsetCard className="rounded-[22px] px-5 py-5">
      <div className="space-y-3">
        {SCRIBE_MENU_ROLES.map((role) => {
          const visible = visibility[role]
          const isBusy = busyRole === role
          return (
            <label key={role} className="flex items-center justify-between gap-3 rounded-[18px] border border-white/10 bg-white/5 px-4 py-3 text-[15px] text-white">
              <span>{tierDisplayLabel(role)}</span>
              <span className="flex items-center gap-2 text-[13px] text-white/70">
                {isBusy ? 'Saving' : visible ? 'Shown' : 'Hidden'}
                <input
                  type="checkbox"
                  checked={visible}
                  disabled={isLoading || Boolean(busyRole)}
                  onChange={() => void toggleRole(role)}
                />
              </span>
            </label>
          )
        })}
      </div>
      {error ? <small className="mt-3 block text-[12px] text-[#ffb4b4]">{error}</small> : null}
    </AtlasInsetCard>
  )
}

import React from 'react'
import { AtlasInsetCard, AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { previewAvailabilityImpact } from '../../data-access/calendarImpactRepository'
import type { AvailabilitySet } from '../../data-access/shiftPlannerRepository'
import { patternError, previewRange, validDate } from './AvailabilityModel'
import { shiftSpan, type HeldShift } from './AvailabilityShiftLayer'
import { PlannerField, plannerInputClass } from './plannerChrome'

interface DateRange { from: string; through: string }
type Checked = { set: AvailabilitySet; range: string; revision: number } & ({ shifts: HeldShift[]; error?: never } | { error: string; shifts?: never })

export function useAvailabilityImpact(set: AvailabilitySet, initialWeek: string) {
  const [customRange, setRange] = React.useState<DateRange | null>(null)
  const [revision, retry] = React.useReducer(n => n + 1, 0)
  const [checked, setChecked] = React.useState<Checked | null>(null)
  const { from, through } = customRange ?? previewRange(set, initialWeek)
  const range = `${from}/${through}`
  const invalid = patternError(set) || (!validDate(from) || !validDate(through) || through < from ? 'Choose a valid preview date range.' : '')
  React.useEffect(() => {
    if (invalid) return
    let active = true
    const timer = window.setTimeout(() => {
      void previewAvailabilityImpact(set, from, through).then(shifts => {
        if (active) setChecked({ set, range, revision, shifts })
      }).catch((e: unknown) => {
        if (active) setChecked({ set, range, revision, error: e instanceof Error ? e.message : 'Published shifts could not be checked.' })
      })
    }, 250)
    return () => { active = false; window.clearTimeout(timer) }
  }, [set, from, through, range, revision, invalid])
  const result = !invalid && checked?.set === set && checked.range === range && checked.revision === revision ? checked : null
  return { invalid, result, from, through, custom: customRange !== null, setRange, retry }
}

export default function AvailabilityImpact({ impact, set, saved, onShift }: {
  impact: ReturnType<typeof useAvailabilityImpact>
  set: AvailabilitySet
  saved: boolean
  onShift?: (id: string, startsAt?: string) => void
}) {
  const { invalid, result, from, through, custom, setRange, retry } = impact
  return <AtlasInsetCard>
    <h4 className="font-semibold">Published shift impact</h4>
    <p className="mt-1 text-xs text-white/70">Checks the shifts you hold against this set, including dates outside the displayed week. Only the range below is checked; other constraints still apply.</p>
    <div className="my-2 grid gap-2 sm:grid-cols-2">
      <PlannerField label="Preview from"><input type="date" className={plannerInputClass} value={from}
        onChange={e => setRange({ from: e.target.value, through })} /></PlannerField>
      <PlannerField label="Preview through (inclusive)"><input type="date" className={plannerInputClass} value={through} min={from}
        onChange={e => setRange({ from, through: e.target.value })} /></PlannerField>
    </div>
    {custom && <AtlasTextButton type="button" onClick={() => setRange(null)}>Use set dates for preview</AtlasTextButton>}
    <div role="status">
      {invalid ? <p>{invalid}</p> : !result ? <p>Checking published shifts…</p> : result.error ? <p>{result.error}</p> :
        <p>{result.shifts?.length ? `${result.shifts.length} overlapping published ${result.shifts.length === 1 ? 'shift' : 'shifts'}` : 'No overlapping published shifts'} · {from} through {through} · {set.zone}</p>}
    </div>
    {result?.error && <AtlasTextButton type="button" onClick={retry}>Retry preview</AtlasTextButton>}
    {Boolean(result?.shifts?.length) && <ul aria-label="Overlapping published shifts" className="mt-2 space-y-3">
      {result!.shifts!.map(shift => <li key={shift.id}>
        <strong>{shift.label}</strong> · {shiftSpan(shift, set.zone)}
        <p>{saved ? 'Still assigned · needs coverage' : 'Still assigned if you save this set.'}</p>
        {saved && onShift && <AtlasTextButton type="button" onClick={() => onShift(shift.id, shift.startsAt)}>Open shift · offer or swap</AtlasTextButton>}
      </li>)}
    </ul>}
  </AtlasInsetCard>
}

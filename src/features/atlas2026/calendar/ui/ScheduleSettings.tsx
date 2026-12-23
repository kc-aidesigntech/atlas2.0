import React from 'react'
import { Content, Description, Title } from '@radix-ui/react-dialog'
import { Content as TabContent, List, Root as Tabs, Trigger } from '@radix-ui/react-tabs'
import { Dialog, DialogClose, DialogOverlay, DialogPortal } from '@/components/ui/dialog'
import { AtlasCloseButton, AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { clearUnavailability, type ShiftBoard } from '../../data-access/shiftPlannerRepository'
import { dayKey } from '../../domain/shiftPlannerRules'
import AvailabilityEditor from './AvailabilityEditor'
import CalendarAttention from './CalendarAttention'
import CalendarConnections from './CalendarConnections'
import { LegacyUnavailability } from './ShiftPlannerForms'
import SchedulerWeek from './SchedulerWeek'
import { PlannerField, plannerInputClass } from './plannerChrome'

const sections = {
  availability: 'My unavailability',
  team: 'Team scheduling',
  attention: 'Requests & updates',
  connections: 'Calendar connections'
} as const
export type SettingsSection = keyof typeof sections

interface ScheduleSettingsProps {
  initial: SettingsSection
  selected: Date
  board: ShiftBoard
  canSupervise: boolean
  busy: boolean
  error: string | null
  onClose: () => void
  onChanged: () => void
  onShift: (id: string, startsAt?: string) => void
  onSinglePublish: (date: Date) => void
  run: (write: () => Promise<unknown>) => Promise<boolean>
  opener: HTMLElement | null
}

function WeekPicker({ day, select }: { day: Date; select: (date: Date) => void }) {
  function step(weeks: number) {
    const next = new Date(day)
    next.setDate(next.getDate() + 7 * weeks)
    select(next)
  }
  return <div className="flex flex-wrap items-end gap-2">
    <PlannerField label="Week containing">
      <input type="date" className={plannerInputClass} value={dayKey(day)}
        onChange={event => {
          if (event.currentTarget.valueAsDate) {
            const date = event.currentTarget.valueAsDate
            select(new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12))
          }
        }} />
    </PlannerField>
    <AtlasTextButton onClick={() => step(-1)}>Previous week</AtlasTextButton>
    <AtlasTextButton onClick={() => select(new Date())}>This week</AtlasTextButton>
    <AtlasTextButton onClick={() => step(1)}>Next week</AtlasTextButton>
  </div>
}

export default function ScheduleSettings({ initial, selected, board, canSupervise, busy, error, onClose, onChanged, onShift, onSinglePublish, run, opener }: ScheduleSettingsProps) {
  const [section, setSection] = React.useState<string>(initial)
  const [week, setWeek] = React.useState(selected)
  const [selection, setSelection] = React.useState<string[]>([])
  const [dirty, setDirty] = React.useState(false)
  const [leave, setLeave] = React.useState<(() => void) | null>(null)
  const keepButton = React.useRef<HTMLButtonElement>(null)
  const editingFocus = React.useRef<HTMLElement | null>(null)
  React.useEffect(() => { if (leave) keepButton.current?.focus() }, [leave])

  function navigate(action: () => void) {
    if (dirty) {
      if (!leave) editingFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      setLeave(() => action)
      return
    }
    action()
  }
  return <Dialog open onOpenChange={open => { if (!open) navigate(onClose) }}>
    <DialogPortal>
      <DialogOverlay />
      <Content className="atlas-surface-panel fixed inset-x-0 top-0 z-50 mx-auto flex h-[100dvh] w-full max-w-[1440px] min-w-0 flex-col overflow-hidden p-3 text-white sm:inset-y-[3dvh] sm:h-[94dvh] sm:w-[96vw] sm:p-5"
        onEscapeKeyDown={event => {
          if (event.target instanceof Element && event.target.closest('[data-drawing="true"]')) event.preventDefault()
        }}
        onKeyDown={event => {
          if (event.key === 'Escape' && !event.defaultPrevented) {
            event.preventDefault()
            navigate(onClose)
          }
        }}
        onCloseAutoFocus={e => { if (opener?.isConnected) { e.preventDefault(); opener.focus() } }}>
        <header className="flex shrink-0 items-start justify-between gap-2">
          <div>
            <Title className="text-xl font-semibold">Schedule settings</Title>
            <Description className="mt-1 text-sm text-white/70">You set your unavailable time. Scheduling staff publish the work schedule.</Description>
          </div>
          <DialogClose asChild><AtlasCloseButton /></DialogClose>
        </header>
        {leave && <div role="alert" className="mt-3 flex flex-wrap items-center gap-2">
          <span>Discard unsaved unavailability changes?</span>
          <AtlasTextButton ref={keepButton} onClick={() => { setLeave(null); editingFocus.current?.focus() }}>Keep editing</AtlasTextButton>
          <AtlasTextButton onClick={() => { setDirty(false); setLeave(null); leave() }}>Discard changes</AtlasTextButton>
        </div>}
        {error && <p role="alert" className="mt-2 text-sm">{error}</p>}
        <Tabs value={section} onValueChange={value => navigate(() => setSection(value))} activationMode="manual"
          className="mt-3 flex min-h-0 min-w-0 flex-1 flex-col">
          <List aria-label="Schedule settings sections" className="flex shrink-0 flex-wrap gap-1 border-b border-white/15 pb-2">
            {(Object.keys(sections) as SettingsSection[]).filter(key => key !== 'team' || canSupervise).map(key =>
              <Trigger key={key} value={key} asChild>
                <AtlasTextButton className="data-[state=active]:underline">{sections[key]}</AtlasTextButton>
              </Trigger>)}
          </List>
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain py-3">
            <TabContent value="availability">
              <AvailabilityEditor selected={selected} board={board} onSaved={onChanged} onDirtyChange={setDirty}
                onShift={(id: string, date?: string) => navigate(() => onShift(id, date))} />
              <LegacyUnavailability board={board} busy={busy} onSave={run} onClear={id => void run(() => clearUnavailability(id))} />
            </TabContent>
            {canSupervise && <TabContent value="team">
              <WeekPicker day={week} select={date => { setWeek(date); setSelection([]) }} />
              <SchedulerWeek selected={week} onSelectDay={setWeek} onPublished={onChanged} initialSlotIds={selection} />
              <details className="mt-4 border-t border-white/15 pt-2">
                <summary className="cursor-pointer">Single-shift publication</summary>
                <p className="my-2 text-sm text-white/70">For an immediate change, publish one new shift with an optional note. This does not publish your private draft.</p>
                <AtlasTextButton onClick={() => onSinglePublish(week)}>Open single-shift publisher</AtlasTextButton>
              </details>
            </TabContent>}
            <TabContent value="attention">
              <CalendarAttention canSupervise={canSupervise} selected={selected} onChanged={onChanged}
                onOpenShifts={(ids, day) => { if (canSupervise) { setSelection(ids); setWeek(day); setSection('team') } }} />
            </TabContent>
            <TabContent value="connections"><CalendarConnections /></TabContent>
          </div>
        </Tabs>
      </Content>
    </DialogPortal>
  </Dialog>
}

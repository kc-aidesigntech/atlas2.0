import React from 'react'
import { Calendar, History, Pencil } from 'lucide-react'
import AtlasArrowIcon from '@/features/atlas2026/components/AtlasArrowIcon'
import { AtlasIconButton, AtlasPanel } from '@/features/atlas2026/components/AtlasPrimitives'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'
import { tierDisplayLabel } from '@/features/atlas2026/shared/tiers'
import { sponseeDueLabel, type WalletSponsee } from '@/features/atlas2026/wallet/domain/walletSponsees'
import type { CompletedTask } from '@/features/atlas2026/wallet/domain/walletTaskChecks'
import {
  filterTasksByPerson,
  filterTasksByTab,
  taskFlag,
  taskPress,
  taskTitle,
  type RegulationInstrument,
  type WalletPerson,
  type WalletTab,
  type WalletTask
} from '@/features/atlas2026/wallet/domain/walletTasks'
import CompletedTasksDialog from './CompletedTasksDialog'
import LegalPad, { PadAddRow, PadCheckRow, PadLinkRow, PadNoteRow } from './LegalPad'
import PadPersonFilterRow from './PadPersonFilterRow'
import PadScrollTrack from './PadScrollTrack'
import SponseeDialog from './SponseeDialog'
import WalletColumnHeading from './WalletColumnHeading'
import WalletTaskText from './WalletTaskText'

// Black fill, white icon, and a faint white border that keeps the button's edge visible on the pad's black header.
const HISTORY_BUTTON_STYLE = {
  '--button-fill-color': '#000000',
  '--button-border-color': '#ffffff59',
  color: '#ffffff'
} as React.CSSProperties

export interface WalletRoutesColumnProps {
  /** The people the circles above the pad filter by. */
  people: WalletPerson[]
  /** Printed after the last person circle; with no people and no trailing node the column prints no circle row. */
  peopleTrailing?: React.ReactNode
  /** The tabs the viewer is shown. */
  tabs: WalletTab[]
  /** Every tab, shown or not; a row's flag takes its color from this list. */
  flagTabs: WalletTab[]
  /** The pad's tasks: the unchecked ones and the ones checked today. */
  tasks: WalletTask[]
  checkedTaskIds: ReadonlySet<string>
  onToggleTask: (task: WalletTask) => void
  /** A huddle or end of the day (EOTD) row opens that form instead of checking. */
  onOpenReport?: (kind: 'huddle' | 'eotd') => void
  /** A lead row opens that lead instead of checking. */
  onOpenLead?: (leadId: string) => void
  /** The pick-up-leads row opens the leads screen. */
  onOpenLeads?: () => void
  /** A weekly review row opens that navigator's review instead of checking. */
  onOpenWeeklyReview?: (personId: string) => void
  /** A supervisor session row opens that navigator's session instead of checking. */
  onOpenCreateSession?: (personId: string) => void
  /** An Intentional Peer Support Core Competencies (IPSCC) row opens that enrollee's survey. */
  onOpenIpscc?: (personId: string) => void
  /** A self-reflection row opens the self-reflection card. */
  onOpenSelfReflection?: () => void
  /** The viewer's own Connect, Recognize, Encourage, Acknowledge, Train, and Empower (C.R.E.A.T.E.) session row opens that card. */
  onOpenOwnCreateSession?: () => void
  /** A Mental Health Self-Care Agency (MH-SCA) or Stress Vulnerability Scale (SVS) row opens that enrollee's assessment. */
  onOpenInstrument?: (personId: string, instrument: RegulationInstrument) => void
  /** A respite pickup row moves the page to the shift planner. */
  onOpenRespite?: () => void
  /** A priority row opens that line on the planner. */
  onOpenPriority?: (noteId: string, onDate: string) => void
  /** The plus on the pad header files a new priority line. */
  onAddPriority?: () => void
  /** The pencil on a priority row opens that line for the author to edit or delete. */
  onEditPriority?: (noteId: string) => void
  /** The calendar button on a row gives that task a date and time on My schedule. */
  onScheduleTask?: (task: WalletTask) => void
  /** Scheduled windows keyed by pad task id, printed as the row's trailing time. */
  scheduledTimes?: ReadonlyMap<string, string>
  /** The tasks checked on an earlier day. */
  completed: CompletedTask[]
  onReopenTask: (taskId: string, reason: string) => void
  selectedPersonId: string | null
  onSelectPerson: (personId: string | null) => void
  /** The people the viewer sponsors; the sponsees tab lists one row for each, above that tab's tasks. */
  sponsees?: WalletSponsee[]
  /** Printed in red under the heading: a check that was not saved. */
  errorNote?: string | null
  /** Printed under the heading: where the checks are being kept when that is not the database. */
  storageNote?: string | null
}

const NO_SPONSEES: WalletSponsee[] = []

function ScheduleTaskButton({ task, onSchedule }: { task: WalletTask; onSchedule: (task: WalletTask) => void }) {
  return (
    <button
      type="button"
      aria-label={`Schedule ${taskTitle(task)}`}
      title="schedule this task"
      className="flex h-8 w-8 items-center justify-center rounded-full text-black/70"
      onClick={() => onSchedule(task)}
    >
      <Calendar className="h-4 w-4" strokeWidth={2.2} />
    </button>
  )
}

/**
 * Column 2 of My Wallet: the person filter row, then the legal pad with its
 * tabs and the scroll track beside it. The button in the pad's header opens
 * the completed list. On the sponsees tab a press on a sponsee's row opens
 * that person's header and due forms in `SponseeDialog`.
 */
export default function WalletRoutesColumn({
  people,
  peopleTrailing,
  tabs,
  flagTabs,
  tasks,
  checkedTaskIds,
  onToggleTask,
  onOpenReport,
  onOpenLead,
  onOpenLeads,
  onOpenWeeklyReview,
  onOpenCreateSession,
  onOpenIpscc,
  onOpenSelfReflection,
  onOpenOwnCreateSession,
  onOpenInstrument,
  onOpenRespite,
  onOpenPriority,
  onAddPriority,
  onEditPriority,
  onScheduleTask,
  scheduledTimes,
  completed,
  onReopenTask,
  selectedPersonId,
  onSelectPerson,
  sponsees = NO_SPONSEES,
  errorNote = null,
  storageNote = null
}: WalletRoutesColumnProps) {
  const pageRef = React.useRef<HTMLDivElement>(null)
  const historyButtonRef = React.useRef<HTMLButtonElement>(null)
  const pageId = React.useId()
  const [activeTabKey, setActiveTabKey] = React.useState(tabs[0]?.key ?? '')
  const [isCompletedOpen, setIsCompletedOpen] = React.useState(false)
  const [openSponseeId, setOpenSponseeId] = React.useState<string | null>(null)
  const activeTab = tabs.find((tab) => tab.key === activeTabKey) ?? tabs[0] ?? null
  const visibleTasks = activeTab ? filterTasksByPerson(filterTasksByTab(tasks, activeTab), selectedPersonId) : []
  // The sponsee rows print on the sponsees tab only, and the person circles do not filter them.
  const visibleSponsees = activeTab?.category === 'sponsees' ? sponsees : NO_SPONSEES
  const sponseeFlag = flagTabs.find((tab) => tab.category === 'sponsees') ?? null
  const allTab = flagTabs.find((tab) => tab.category === null) ?? flagTabs[0] ?? null
  // A sponsee who left the list while their overlay was open closes it.
  const openSponsee = sponsees.find((sponsee) => sponsee.personId === openSponseeId) ?? null

  return (
    <AtlasPanel className="flex h-full flex-col" contentClassName="flex min-h-0 flex-1 flex-col gap-5">
      <WalletColumnHeading
        sequenceNumber={2}
        title="advance some routes"
        titleTrailing={<AtlasArrowIcon direction="right" invert className="h-5 w-5 shrink-0" />}
      />
      {errorNote ? (
        <small role="alert" className="block text-[12px]" style={{ color: SP_COLORS.red }}>
          {errorNote}
        </small>
      ) : null}
      {storageNote ? <small className="atlas-caption block text-[#b1bcc8]">{storageNote}</small> : null}
      <div className="flex min-h-0 flex-1 flex-col gap-5">
        {people.length || peopleTrailing ? (
          <PadPersonFilterRow
            label="Filter tasks by person"
            people={people}
            selectedPersonId={selectedPersonId}
            onSelectPerson={onSelectPerson}
            trailing={peopleTrailing}
          />
        ) : null}
        {/* The pad fills the height column 1 gives the row, and its page scrolls inside it. */}
        <div className="relative min-h-[520px] flex-1">
          <div className="absolute inset-0 flex gap-3">
            <LegalPad
              tabs={tabs}
              activeTabKey={activeTab?.key ?? ''}
              onSelectTab={setActiveTabKey}
              pageRef={pageRef}
              pageId={pageId}
              headerTrailing={
                <AtlasIconButton
                  ref={historyButtonRef}
                  aria-label="Completed tasks"
                  title="completed tasks"
                  onClick={() => setIsCompletedOpen(true)}
                  style={HISTORY_BUTTON_STYLE}
                >
                  <History className="h-5 w-5" strokeWidth={2.4} />
                </AtlasIconButton>
              }
            >
              {onAddPriority && !selectedPersonId ? (
                <PadAddRow onPress={onAddPriority}>add a priority</PadAddRow>
              ) : null}
              {visibleSponsees.map((sponsee) => (
                <PadLinkRow
                  key={sponsee.personId}
                  onPress={() => setOpenSponseeId(sponsee.personId)}
                  trailing={sponseeDueLabel(sponsee)}
                  flag={sponseeFlag ? { color: sponseeFlag.color, label: sponseeFlag.label } : null}
                >
                  <span className="truncate" data-pad-sponsee={sponsee.personId}>
                    {sponsee.name}
                    {sponsee.standing ? ` · ${tierDisplayLabel(sponsee.standing.tierKey, sponsee.standing.tierStatus)}` : ''}
                  </span>
                </PadLinkRow>
              ))}
              {visibleTasks.map((task) => {
                const press = taskPress(task)
                const flag = taskFlag(task, flagTabs)
                const checked = checkedTaskIds.has(task.id)
                const scheduled = scheduledTimes?.get(task.id)
                const scheduleAction = onScheduleTask ? <ScheduleTaskButton task={task} onSchedule={onScheduleTask} /> : null
                // A priority keeps its link and pencil after a check, so it is not rewritten as a disabled check row.
                if (task.kind === 'priority') {
                  return (
                    <PadLinkRow
                      key={task.id}
                      checked={checked}
                      onToggle={() => onToggleTask(task)}
                      checkLabel={`Check off priority ${task.text}`}
                      onPress={() => onOpenPriority?.(task.noteId, task.onDate)}
                      trailing={scheduled}
                      actions={
                        <>
                          {scheduleAction}
                          {onEditPriority ? (
                            <button
                              type="button"
                              aria-label={`Edit priority ${task.text}`}
                              title="edit this priority"
                              className="flex h-8 w-8 items-center justify-center rounded-full text-black/70"
                              onClick={() => onEditPriority(task.noteId)}
                            >
                              <Pencil className="h-4 w-4" strokeWidth={2.2} />
                            </button>
                          ) : null}
                        </>
                      }
                      flag={flag}
                    >
                      <WalletTaskText task={task} />
                    </PadLinkRow>
                  )
                }
                // A linked row that is already checked stays a checked line for the rest of the day.
                if (press.kind === 'check' || checked) {
                  return (
                    <PadCheckRow
                      key={task.id}
                      checked={checked}
                      // Completing the linked record checked this row; a press does not uncheck it.
                      disabled={press.kind !== 'check'}
                      onToggle={() => onToggleTask(task)}
                      trailing={scheduled}
                      actions={scheduleAction}
                      flag={flag}
                    >
                      <WalletTaskText task={task} />
                    </PadCheckRow>
                  )
                }
                return (
                  <PadLinkRow
                    key={task.id}
                    onPress={() => {
                      switch (press.kind) {
                        case 'lead':
                          onOpenLead?.(press.leadId)
                          return
                        case 'pickup_leads':
                          onOpenLeads?.()
                          return
                        case 'huddle':
                        case 'eotd':
                          onOpenReport?.(press.kind)
                          return
                        case 'weekly_review':
                          onOpenWeeklyReview?.(press.personId)
                          return
                        case 'create_session':
                          onOpenCreateSession?.(press.personId)
                          return
                        case 'ipscc':
                          onOpenIpscc?.(press.personId)
                          return
                        case 'self_reflection':
                          onOpenSelfReflection?.()
                          return
                        case 'own_create_session':
                          onOpenOwnCreateSession?.()
                          return
                        case 'instrument':
                          onOpenInstrument?.(press.personId, press.instrument)
                          return
                        case 'respite':
                          onOpenRespite?.()
                          return
                        case 'priority':
                          // Priority rows are rendered above, with a checkbox and this same open.
                          return
                        default: {
                          const exhaustive: never = press
                          return exhaustive
                        }
                      }
                    }}
                    trailing={scheduled}
                    actions={scheduleAction}
                    flag={flag}
                  >
                    <WalletTaskText task={task} />
                  </PadLinkRow>
                )
              })}
              {!visibleTasks.length && !visibleSponsees.length && !(onAddPriority && !selectedPersonId) ? (
                <PadNoteRow>nothing on this tab{selectedPersonId ? ' for the chosen person' : ''}</PadNoteRow>
              ) : null}
            </LegalPad>
            <PadScrollTrack
              listRef={pageRef}
              listId={pageId}
              contentKey={[...visibleSponsees.map((sponsee) => sponsee.personId), ...visibleTasks.map((task) => task.id)].join('|')}
            />
          </div>
        </div>
      </div>
      <CompletedTasksDialog
        open={isCompletedOpen}
        onOpenChange={setIsCompletedOpen}
        returnFocusRef={historyButtonRef}
        tabs={tabs}
        flagTabs={flagTabs}
        completed={completed}
        onReopenTask={onReopenTask}
      />
      {allTab ? <SponseeDialog sponsee={openSponsee} onClose={() => setOpenSponseeId(null)} tab={allTab} flagTabs={flagTabs} /> : null}
    </AtlasPanel>
  )
}

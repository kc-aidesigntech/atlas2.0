/**
 * Wallet layout prototype, served by the dev server at `/prototype/wallet`.
 * It renders `WalletLayout`, the component the live My Wallet renders, from
 * fixture props: the identity band, the three cards, and the task pad. The
 * control strip's clock decides which checked tasks are on the pad and which
 * are on the completed list. The page holds all of its state in memory and
 * sends no request.
 */
import React from 'react'
import { AtlasInsetCard, AtlasOverline, AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { createFallbackAvatarDataUrl } from '@/features/atlas2026/components/avatarFallback'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'
import { tierHasDefaultPermission, type AtlasPermissionKey, type TierKey } from '@/features/atlas2026/shared/tiers'
import type { WalletSponsee } from '@/features/atlas2026/wallet/domain/walletSponsees'
import {
  checkedTodayIds,
  completedTasks,
  isSameBusinessDay,
  linkedTasksCompletedSince,
  padTasks,
  startOfNextBusinessDay,
  type WalletTaskCheck
} from '@/features/atlas2026/wallet/domain/walletTaskChecks'
import {
  tabsForViewer,
  tasksForViewer,
  WALLET_TABS,
  type RegulationInstrument,
  type WalletPerson,
  type WalletTask
} from '@/features/atlas2026/wallet/domain/walletTasks'
import { cardAgingFace } from '@/features/atlas2026/wallet/cardAgingFaces'
import { NAVIGATOR_WALLET_CARD_ENTRIES } from '@/features/atlas2026/wallet/ui/walletCards'
import { cardAgeStage, DEFAULT_CARD_AGING_THRESHOLDS, walletCardNumberForOverlay } from '@/features/atlas2026/wallet/domain/cardAging'
import WalletIpsccLoadOverlay from '@/features/atlas2026/wallet/ui/WalletIpsccLoadOverlay'
import WalletLayout from '@/features/atlas2026/wallet/ui/WalletLayout'
import WorkspaceFrame from '../../shell/WorkspaceFrame'
import {
  FIXTURE_DEFAULT_VIEWER_TIER,
  FIXTURE_DISPLAY_NAME,
  FIXTURE_DUE_TASKS,
  FIXTURE_ENROLLEES,
  FIXTURE_IPSCC_STRAIN,
  FIXTURE_IPSCC_STRAIN_VIEW,
  FIXTURE_LOAD,
  FIXTURE_VIEWER_TIERS,
  fixtureAccount,
  fixtureEarlierChecks,
  fixtureMetaLines,
  fixtureSponsees,
  fixtureStanding,
  fixtureTierLabel
} from './walletLayoutFixtures'

const NO_PEOPLE: WalletPerson[] = []
const NO_SPONSEES: WalletSponsee[] = []
// Zero saved events, so the prototype prints the new face of each numbered card.
const FIXTURE_CARDS = NAVIGATOR_WALLET_CARD_ENTRIES.map((entry) => {
  const cardNumber = walletCardNumberForOverlay(entry.card.id)
  if (!cardNumber) return entry.card
  return { ...entry.card, faceSrc: cardAgingFace(cardNumber, cardAgeStage(0, DEFAULT_CARD_AGING_THRESHOLDS[cardNumber])) }
})

const TODAY_FORMAT = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' })

/** The record a prototype pad row or card opened. */
type PrototypeRecord =
  | { kind: 'ipscc'; personId: string; personName: string }
  | { kind: 'self_reflection' }
  | { kind: 'create_session' }
  | { kind: 'instrument'; personId: string; personName: string; instrument: RegulationInstrument }
  | { kind: 'respite' }
  | { kind: 'leads' }
  | { kind: 'priority'; noteId: string; onDate: string }
  | { kind: 'card'; cardId: string }

function personName(personId: string): string {
  return FIXTURE_ENROLLEES.find((enrollee) => enrollee.id === personId)?.name ?? 'unknown person'
}

/** True when finishing `record` clears this due task. */
function recordClearsTask(record: PrototypeRecord, task: WalletTask): boolean {
  switch (record.kind) {
    case 'ipscc':
      return task.kind === 'ipscc_due' && task.personId === record.personId
    case 'self_reflection':
      return task.kind === 'self_reflection_due'
    case 'create_session':
      return task.kind === 'create_session_due'
    case 'instrument':
      return task.kind === 'instrument_due' && task.personId === record.personId && task.instrument === record.instrument
    case 'respite':
      return task.kind === 'pick_up_respite_shift'
    case 'leads':
      return task.kind === 'pick_up_leads' || task.kind === 'lead_follow'
    case 'priority':
      return false
    case 'card':
      if (record.cardId === 'section_2_awareness') return task.kind === 'self_reflection_due'
      if (record.cardId === 'section_3_create') return task.kind === 'create_session_due'
      return false
    default: {
      const exhaustive: never = record
      return exhaustive
    }
  }
}

function recordTitle(record: PrototypeRecord): string {
  switch (record.kind) {
    case 'ipscc':
      return `ipscc survey · ${record.personName}`
    case 'self_reflection':
      return 'self-reflection'
    case 'create_session':
      return 'supervisor c.r.e.a.t.e. session'
    case 'instrument':
      return `${record.instrument === 'mh_sca' ? 'mh-sca' : 'svs'} · ${record.personName}`
    case 'respite':
      return 'shift planner'
    case 'leads':
      return 'leads'
    case 'priority':
      return `priority · ${record.onDate}`
    case 'card':
      return record.cardId
    default: {
      const exhaustive: never = record
      return exhaustive
    }
  }
}

export default function WalletLayoutPrototypePage() {
  const [viewerTier, setViewerTier] = React.useState<TierKey>(FIXTURE_DEFAULT_VIEWER_TIER)
  const viewerTierRef = React.useRef(viewerTier)
  const [queuePersonId, setQueuePersonId] = React.useState<string | null>(null)
  // The prototype's clock: the moment the page opened, until the control strip moves it to the next day.
  const [now, setNow] = React.useState(() => new Date())
  const [checks, setChecks] = React.useState<WalletTaskCheck[]>(() => fixtureEarlierChecks(new Date()))
  const [dueQueue, setDueQueue] = React.useState<WalletTask[]>(FIXTURE_DUE_TASKS)
  const [openRecord, setOpenRecord] = React.useState<PrototypeRecord | null>(null)
  const [isIpsccLoadOpen, setIsIpsccLoadOpen] = React.useState(false)
  const previousDueRef = React.useRef<WalletTask[]>(FIXTURE_DUE_TASKS)
  const fallbackAvatar = React.useMemo(() => createFallbackAvatarDataUrl(FIXTURE_DISPLAY_NAME), [])
  const account = React.useMemo(() => fixtureAccount(viewerTier), [viewerTier])
  const standing = React.useMemo(() => fixtureStanding(viewerTier), [viewerTier])
  // The fixture viewer holds the permission keys the chosen tier seeds.
  const hasPermission = React.useCallback((key: AtlasPermissionKey) => tierHasDefaultPermission(viewerTier, key), [viewerTier])
  const tabs = React.useMemo(() => tabsForViewer(WALLET_TABS, hasPermission), [hasPermission])
  // True for a viewer who is shown the enrollees tab: Peer Navigator and above.
  const seesEnrollees = tabs.some((tab) => tab.category === 'enrollees')
  // Below Peer Navigator these two lists hold no enrollee task, so none reaches the pad or the completed list.
  const dueTasks = React.useMemo(() => tasksForViewer(dueQueue, WALLET_TABS, hasPermission), [dueQueue, hasPermission])
  // A tier change hides or shows whole categories; those rows left the pad because the viewer changed.
  if (viewerTierRef.current !== viewerTier) {
    viewerTierRef.current = viewerTier
    previousDueRef.current = dueTasks
  }
  const shownChecks = React.useMemo(() => {
    const shownTaskIds = new Set(
      tasksForViewer(
        checks.map((check) => check.task),
        WALLET_TABS,
        hasPermission
      ).map((task) => task.id)
    )
    return checks.filter((check) => shownTaskIds.has(check.taskId))
  }, [checks, hasPermission])
  // The fixture viewer sponsors people when the chosen tier seeds `sponsorship.give`.
  const sponsees = React.useMemo(() => (hasPermission('sponsorship.give') ? fixtureSponsees(now) : NO_SPONSEES), [hasPermission, now])
  const completedLinkedTasks = React.useMemo(
    () => linkedTasksCompletedSince(previousDueRef.current, dueTasks, shownChecks),
    [dueTasks, shownChecks]
  )
  const checksForPad = React.useMemo(() => {
    if (!completedLinkedTasks.length) return shownChecks
    const known = new Set(shownChecks.map((check) => check.taskId))
    const pending = completedLinkedTasks
      .filter((task) => !known.has(task.id))
      .map((task) => ({ taskId: task.id, task, doneAtIso: now.toISOString() }))
    return pending.length ? [...shownChecks, ...pending] : shownChecks
  }, [completedLinkedTasks, now, shownChecks])
  const tasksOnPad = React.useMemo(() => padTasks(dueTasks, checksForPad, now), [checksForPad, dueTasks, now])
  const completed = React.useMemo(() => completedTasks(shownChecks, now), [shownChecks, now])
  const checkedTaskIds = React.useMemo(() => checkedTodayIds(checksForPad, now), [checksForPad, now])

  React.useEffect(() => {
    if (completedLinkedTasks.length) {
      setChecks((current) => [
        ...current,
        ...completedLinkedTasks
          .filter((task) => !current.some((check) => check.taskId === task.id))
          .map((task) => ({ taskId: task.id, task, doneAtIso: now.toISOString() }))
      ])
    }
    previousDueRef.current = dueTasks
  }, [completedLinkedTasks, dueTasks, now])

  function completeOpenRecord() {
    if (!openRecord) return
    setDueQueue((current) => current.filter((task) => !recordClearsTask(openRecord, task)))
    setOpenRecord(null)
  }

  // A press on an unchecked row stores the task with `now` as its check time; a press on a row checked today removes that check.
  function toggleTask(task: WalletTask) {
    setChecks((current) => {
      const check = current.find((entry) => entry.taskId === task.id)
      if (!check) return [...current, { taskId: task.id, task, doneAtIso: now.toISOString() }]
      if (!isSameBusinessDay(check.doneAtIso, now)) return current
      return current.filter((entry) => entry.taskId !== task.id)
    })
  }

  // Removes the check, so the task returns to the pad unchecked. This page keeps the reason nowhere.
  function reopenTask(taskId: string, _reason: string) {
    setChecks((current) => current.filter((entry) => entry.taskId !== taskId))
  }

  return (
    <WorkspaceFrame navigation={null}>
      <div className="relative flex flex-col gap-4">
        <AtlasInsetCard className="flex flex-wrap items-center gap-3">
          <AtlasOverline className="mr-auto">prototype controls · not part of the design</AtlasOverline>
          {FIXTURE_VIEWER_TIERS.map((tierKey) => (
            <AtlasTextButton
              key={tierKey}
              aria-pressed={tierKey === viewerTier}
              // Choosing a tier also clears the person filter.
              onClick={() => {
                setViewerTier(tierKey)
                setQueuePersonId(null)
              }}
              className="px-3 py-1 text-[12px]"
              // The chosen tier's button takes a green border; the other takes a faint white one.
              style={
                { ['--button-border-color' as const]: tierKey === viewerTier ? SP_COLORS.deepGreen : '#ffffff30' } as React.CSSProperties
              }
            >
              view as {fixtureTierLabel(tierKey)}
            </AtlasTextButton>
          ))}
          <span aria-hidden className="h-5 w-px bg-white/30" />
          <span data-prototype-today>
            <AtlasOverline>today is {TODAY_FORMAT.format(now)}</AtlasOverline>
          </span>
          <AtlasTextButton
            // Moves the clock to the first moment of the next day; rows checked before then leave the pad for the completed list.
            onClick={() => setNow((current) => startOfNextBusinessDay(current))}
            className="px-3 py-1 text-[12px]"
            style={{ ['--button-border-color' as const]: '#ffffff30' } as React.CSSProperties}
          >
            skip to the next day
          </AtlasTextButton>
        </AtlasInsetCard>

        <WalletLayout
          band={{
            accountSettings: account,
            displayName: FIXTURE_DISPLAY_NAME,
            fallbackAvatar,
            standing,
            metaLines: fixtureMetaLines(seesEnrollees),
            isUploadingAvatar: false,
            avatarUploadError: null,
            load: FIXTURE_LOAD,
            ipsccStrain: FIXTURE_IPSCC_STRAIN,
            onOpenLoadTable: () => setIsIpsccLoadOpen(true)
          }}
          cards={FIXTURE_CARDS}
          onOpenCard={(cardId) => {
            if (cardId === 'section_1_ipscc') {
              const enrollee = FIXTURE_ENROLLEES[0]
              setOpenRecord({ kind: 'ipscc', personId: enrollee.id, personName: enrollee.name })
              return
            }
            if (cardId === 'section_2_awareness') {
              setOpenRecord({ kind: 'self_reflection' })
              return
            }
            setOpenRecord({ kind: 'create_session' })
          }}
          routes={{
            // The person circles name enrollees, so a viewer who is shown no enrollee tasks is given none.
            people: seesEnrollees ? FIXTURE_ENROLLEES : NO_PEOPLE,
            tabs,
            flagTabs: WALLET_TABS,
            tasks: tasksOnPad,
            checkedTaskIds,
            onToggleTask: toggleTask,
            onOpenIpscc: (personId) => setOpenRecord({ kind: 'ipscc', personId, personName: personName(personId) }),
            onOpenSelfReflection: () => setOpenRecord({ kind: 'self_reflection' }),
            onOpenOwnCreateSession: () => setOpenRecord({ kind: 'create_session' }),
            onOpenInstrument: (personId, instrument) =>
              setOpenRecord({ kind: 'instrument', personId, personName: personName(personId), instrument }),
            onOpenRespite: () => setOpenRecord({ kind: 'respite' }),
            onOpenLeads: () => setOpenRecord({ kind: 'leads' }),
            onOpenPriority: (noteId, onDate) => setOpenRecord({ kind: 'priority', noteId, onDate }),
            onAddPriority: () => {
              const text = window.prompt('priority text')
              if (!text?.trim()) return
              const noteId = `note-${Date.now()}`
              setDueQueue((current) => [
                ...current,
                { kind: 'priority', id: `priority:${noteId}`, noteId, onDate: '2026-12-23', text: text.trim() }
              ])
            },
            onEditPriority: (noteId) => {
              const current = dueQueue.find((task) => task.kind === 'priority' && task.noteId === noteId)
              if (!current || current.kind !== 'priority') return
              const text = window.prompt('priority text', current.text)
              if (text === null) return
              if (!text.trim()) {
                setDueQueue((queue) => queue.filter((task) => !(task.kind === 'priority' && task.noteId === noteId)))
                return
              }
              setDueQueue((queue) =>
                queue.map((task) => (task.kind === 'priority' && task.noteId === noteId ? { ...task, text: text.trim() } : task))
              )
            },
            completed,
            onReopenTask: reopenTask,
            selectedPersonId: queuePersonId,
            onSelectPerson: setQueuePersonId,
            sponsees
          }}
        />
        {openRecord ? (
          <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
            <div className="atlas-surface-panel w-full max-w-[480px] space-y-4 p-5 text-white" data-prototype-record={openRecord.kind}>
              <div className="text-[18px] font-medium">{recordTitle(openRecord)}</div>
              {openRecord.kind === 'ipscc' ? (
                <label className="block">
                  <small className="atlas-overline block text-[#9eacb9]">Enrollee</small>
                  <select className="atlas-select mt-1 h-10 w-full bg-transparent text-white" value={openRecord.personId} disabled>
                    <option value={openRecord.personId} className="bg-black text-white">
                      {openRecord.personName}
                    </option>
                  </select>
                </label>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <AtlasTextButton onClick={completeOpenRecord} className="px-3 py-1 text-[12px]">
                  mark this record complete
                </AtlasTextButton>
                <AtlasTextButton onClick={() => setOpenRecord(null)} className="px-3 py-1 text-[12px]">
                  close
                </AtlasTextButton>
              </div>
            </div>
          </div>
        ) : null}
        {isIpsccLoadOpen ? (
          <WalletIpsccLoadOverlay
            isOpen={isIpsccLoadOpen}
            view={FIXTURE_IPSCC_STRAIN_VIEW}
            onClose={() => setIsIpsccLoadOpen(false)}
          />
        ) : null}
      </div>
    </WorkspaceFrame>
  )
}

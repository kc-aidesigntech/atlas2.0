import React from 'react'
import { AtlasPlusButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { createFallbackAvatarDataUrl } from '@/features/atlas2026/components/avatarFallback'
import type { AccountSettings, AtlasRole } from '@/features/atlas2026/shared/contracts'
import {
  isTierKey,
  tierHasDefaultPermission,
  type AtlasPermissionKey,
  type TierStanding
} from '@/features/atlas2026/shared/tiers'
import { isSystemAdmin } from '@/features/atlas2026/singlepane/domain/roles'
import { listMyWalletLeads } from '@/features/atlas2026/wallet/data/walletLeadsRepository'
import { isSeedProgramRecordId } from '@/features/atlas2026/singlepane/domain/ipsccSeeds'
import { dayKey, shiftTimeLabel } from '@/features/atlas2026/calendar/domain/shiftPlannerRules'
import { buildWalletTasks } from '@/features/atlas2026/wallet/domain/walletTaskBuilder'
import {
  checkedTodayIds,
  completedTasks,
  isSameBusinessDay,
  linkedTasksCompletedSince,
  padTasks
} from '@/features/atlas2026/wallet/domain/walletTaskChecks'
import {
  parseWalletTask,
  tabsForViewer,
  taskCompletesWhenCleared,
  taskTitle,
  tasksForViewer,
  WALLET_TABS,
  type WalletPerson,
  type WalletTask
} from '@/features/atlas2026/wallet/domain/walletTasks'
import { cardAgeStage, walletCardNumberForOverlay } from '@/features/atlas2026/wallet/domain/cardAging'
import { cardAgingFace } from '@/features/atlas2026/wallet/cardAgingFaces'
import { useCardAgingThresholds } from '@/features/atlas2026/wallet/hooks/useCardAgingThresholds'
import { useFormSchedules } from '@/features/atlas2026/wallet/hooks/useFormSchedules'
import type { WalletSponsorship } from '@/features/atlas2026/wallet/data/walletRepository'
import { useWalletOverview } from '@/features/atlas2026/wallet/hooks/useWalletOverview'
import { useWalletSponsees } from '@/features/atlas2026/wallet/hooks/useWalletSponsees'
import { useWalletPriorities } from '@/features/atlas2026/wallet/hooks/useWalletPriorities'
import { useWalletCalendarBlocks } from '@/features/atlas2026/wallet/hooks/useWalletCalendarBlocks'
import { useBusinessDayClock, useWalletTaskChecks } from '@/features/atlas2026/wallet/hooks/useWalletTaskChecks'
import type { NavigatorMyProfilePanelProps } from './NavigatorMyProfilePanel'
import NavigatorCardOverlay from './ui/NavigatorCardOverlay'
import WalletAssignmentsOverlay from './ui/WalletAssignmentsOverlay'
import { NAVIGATOR_WALLET_CARD_ENTRIES, type WalletCardTarget } from './ui/walletCards'
import { useIpsccDomainStrain } from './hooks/useIpsccDomainStrain'
import WalletIpsccLoadOverlay from './ui/WalletIpsccLoadOverlay'
import WalletLayout from './ui/WalletLayout'
import WalletPriorityTaskOverlay, { type WalletPriorityDraft } from './ui/WalletPriorityTaskOverlay'
import WalletScheduleTaskOverlay, { saveScheduledTask, scheduleDraftForTask, type WalletScheduleDraft } from './ui/WalletScheduleTaskOverlay'
import { SUPERVISOR_PROFILE_CARDS, type SupervisorWalletProps } from './supervisorProfile/model'
import SupervisorProfileOverlay, { type SupervisorProfileOverlayKey } from './supervisorProfile/SupervisorProfileOverlay'

const ShiftPlannerNotebook = React.lazy(() => import('@/features/atlas2026/calendar/ui/ShiftPlannerNotebook'))

export interface MyWalletPanelProps {
  viewerRole: AtlasRole
  /** `fn_my_tier` for the signed-in account; null until it answers or when no tier row exists. */
  viewerTier: TierStanding | null
  hasPermission: (key: AtlasPermissionKey) => boolean
  accountSettings: AccountSettings
  displayName: string
  isUploadingAvatar: boolean
  avatarUploadError: string | null
  onReplaceAvatar?: (file: File) => Promise<unknown> | unknown
  /** The viewer's enrollees and own records, the three card forms' save handlers, and the enrollee claim surface. */
  navigator: NavigatorMyProfilePanelProps
  /** The supervisor overlays' records and save handlers (`supervision.give`). */
  supervisor: SupervisorWalletProps
  /** Opens the leads screen on one lead. */
  onOpenLead?: (leadId: string) => void
  /** Opens the leads screen so the viewer can pick up an unowned lead. */
  onOpenLeads?: () => void
}

const NO_SPONSORSHIPS: WalletSponsorship[] = []

/** Saved records that count as uses of one numbered card. */
function correlatedEventCount(
  cardId: string,
  records: {
    ipsccSubmissions: unknown[]
    selfAssessments: unknown[]
    createSessions: unknown[]
  }
): number | null {
  switch (cardId) {
    case 'section_1_ipscc':
      return records.ipsccSubmissions.length
    case 'section_2_awareness':
      return records.selfAssessments.length
    case 'section_3_create':
      return records.createSessions.length
    default:
      return null
  }
}

/**
 * One My Wallet for every tier: the identity band beside the load chart, then
 * two columns. Column 1 holds the cards; a press opens the card's form in an
 * overlay. Column 2 holds the task pad. The shift planner notebook renders
 * under that layout. This component builds the pad's tasks from the viewer's
 * records and the form schedules, keeps the checked tasks, reads the people
 * the viewer sponsors, and passes all three to `WalletLayout`, which prints
 * the screen.
 */
export default function MyWalletPanel({
  viewerRole,
  viewerTier,
  hasPermission,
  accountSettings,
  displayName,
  isUploadingAvatar,
  avatarUploadError,
  onReplaceAvatar,
  navigator,
  supervisor,
  onOpenLead,
  onOpenLeads
}: MyWalletPanelProps) {
  const showEnrollees = hasPermission('enrollee_profile.write')
  const showSupervisees = hasPermission('supervision.give')
  const canReceiveSupervision = hasPermission('supervision.receive')
  const canEngageLeads = hasPermission('leads.engage')
  const canTakeRespiteShifts = hasPermission('respite_shifts.take')
  const canTakeWarmline = hasPermission('warmline_agent.access')
  const [shiftHold, setShiftHold] = React.useState<{ slotId: string; huddleOpen: boolean; eotdOpen: boolean } | null>(null)
  const [shiftHoldReady, setShiftHoldReady] = React.useState(false)
  const [reportRequest, setReportRequest] = React.useState<'huddle' | 'eotd' | null>(null)
  const [priorityRequest, setPriorityRequest] = React.useState<{ noteId: string; onDate: string } | null>(null)
  const [priorityDraft, setPriorityDraft] = React.useState<WalletPriorityDraft | null>(null)
  const [priorityBusy, setPriorityBusy] = React.useState(false)
  const [priorityWriteError, setPriorityWriteError] = React.useState<string | null>(null)
  const [plannerReloadKey, setPlannerReloadKey] = React.useState(0)
  const [openLeads, setOpenLeads] = React.useState<
    Array<{ id: string; displayName: string; stage: string; coverageName: string | null; scaStatus: 'needed' | 'cleared' | null }>
  >([])
  const [leadsReady, setLeadsReady] = React.useState(false)
  const plannerRef = React.useRef<HTMLDivElement>(null)
  const onDueReports = React.useCallback((hold: { slotId: string; huddleOpen: boolean; eotdOpen: boolean } | null) => {
    setShiftHold(hold)
    setShiftHoldReady(true)
  }, [])

  React.useEffect(() => {
    if (!canEngageLeads) {
      setOpenLeads([])
      setLeadsReady(true)
      return
    }
    let cancelled = false
    const load = () => {
      void listMyWalletLeads().then((rows) => {
        if (!cancelled) {
          setOpenLeads(rows)
          setLeadsReady(true)
        }
      }).catch(() => {
        if (!cancelled) {
          setOpenLeads([])
          setLeadsReady(true)
        }
      })
    }
    load()
    window.addEventListener('focus', load)
    return () => {
      cancelled = true
      window.removeEventListener('focus', load)
    }
  }, [canEngageLeads])
  const { overview, pickupCounts, isLoading, reload: reloadWallet } = useWalletOverview({
    enabled: true,
    countLeads: canEngageLeads,
    countRespiteShifts: canTakeRespiteShifts
  })
  const { schedules, source: scheduleSource } = useFormSchedules()
  const { thresholds } = useCardAgingThresholds()
  // A form on an hourly schedule falls due at the top of an hour, so the clock is then re-read each hour.
  const hasHourlySchedule = Object.values(schedules).some((schedule) => schedule.isActive && schedule.frequency === 'hourly')
  const now = useBusinessDayClock(hasHourlySchedule)
  const sponsees = useWalletSponsees({ sponsorships: overview?.sponsorshipsGiven ?? NO_SPONSORSHIPS, schedules, now })
  const { checks, storage, error: checkError, checkTask, uncheckTask, reopenTask } = useWalletTaskChecks()
  const priorities = useWalletPriorities()
  const calendarBlocks = useWalletCalendarBlocks()
  const [scheduleDraft, setScheduleDraft] = React.useState<WalletScheduleDraft | null>(null)
  const [scheduleBusy, setScheduleBusy] = React.useState(false)
  const [scheduleError, setScheduleError] = React.useState<string | null>(null)
  const fallbackAvatar = React.useMemo(() => createFallbackAvatarDataUrl(displayName), [displayName])
  const [openCard, setOpenCard] = React.useState<WalletCardTarget | null>(null)
  /** The supervisor form a pad row opened, and the navigator that row named. */
  const [openSupervisor, setOpenSupervisor] = React.useState<{ overlayId: SupervisorProfileOverlayKey; navigatorId: string } | null>(null)
  const [isAssignmentsOpen, setIsAssignmentsOpen] = React.useState(false)
  const [isIpsccLoadOpen, setIsIpsccLoadOpen] = React.useState(false)
  const [selectedPersonId, setSelectedPersonId] = React.useState<string | null>(null)

  // The same fn_my_tier row the role view uses. The pane role fills in until that call answers.
  const standing: TierStanding | null = React.useMemo(() => {
    if (viewerTier) return viewerTier
    if (isTierKey(viewerRole)) return { tierKey: viewerRole, tierStatus: 'active', isLucidEmployee: false, designations: [] }
    return null
  }, [viewerRole, viewerTier])
  const tierKey = standing?.tierKey ?? null

  const competencyCards = overview?.competencyCards ?? []
  // The count line prints when the viewer holds the key and either the tier seeds it or the viewer has earned a card.
  const showCompetencyCards =
    hasPermission('competency_cards.view') && (tierHasDefaultPermission(tierKey, 'competency_cards.view') || competencyCards.length > 0)

  const metaLines: Array<{ label: string; value: React.ReactNode }> = []
  if (showEnrollees) metaLines.push({ label: 'Assigned enrollees', value: navigator.assignedEnrollees.length })
  if (showCompetencyCards) metaLines.push({ label: 'Competency cards', value: isLoading && !overview ? '…' : competencyCards.length })

  // The person circles name the viewer's enrollees; a viewer without `enrollee_profile.write` is given none.
  const people: WalletPerson[] = React.useMemo(
    () => (showEnrollees ? navigator.assignedEnrollees.map((enrollee) => ({ id: enrollee.id, name: enrollee.fullName })) : []),
    [navigator.assignedEnrollees, showEnrollees]
  )
  const managedNavigators: WalletPerson[] = React.useMemo(
    () =>
      supervisor.navigatorDirectory
        .filter((row) => row.isManagedByCurrentSupervisor)
        .map((row) => ({ id: row.navigatorPersonId, name: row.navigatorName })),
    [supervisor.navigatorDirectory]
  )

  // A chosen person who is no longer among the circles filters nothing.
  const shownSelectedPersonId = people.some((person) => person.id === selectedPersonId) ? selectedPersonId : null

  const ipsccStrain = useIpsccDomainStrain({
    selfAssessments: navigator.ipsSelfAssessments,
    encounters: navigator.ipsccEncounterSubmissions ?? [],
    privacy: navigator.ipsccEnrolleeFeedbackPrivacy
  })
  // The workspace merges pilot seed records into these four lists. The pad reads only the records a person saved,
  // so a seed dated today does not hide a form that has no record.
  const savedRecords = React.useMemo(() => {
    const saved = <T extends { id: string }>(records: T[]) => records.filter((record) => !isSeedProgramRecordId(record.id))
    return {
      ipsccSubmissions: saved(navigator.ipsccEncounterSubmissions ?? []),
      selfAssessments: saved(navigator.ipsSelfAssessments),
      createSessions: saved(navigator.createSessions),
      supervisorAssessments: saved(supervisor.allSupervisorIpsAssessments)
    }
  }, [navigator.createSessions, navigator.ipsSelfAssessments, navigator.ipsccEncounterSubmissions, supervisor.allSupervisorIpsAssessments])

  const tabs = React.useMemo(() => tabsForViewer(WALLET_TABS, hasPermission), [hasPermission])
  // Every task that is due now, less the categories whose tab the viewer is not shown.
  const dueTasks = React.useMemo(
    () =>
      tasksForViewer(
        buildWalletTasks({
          now,
          schedules,
          canWorkEnrollees: showEnrollees,
          canReceiveSupervision,
          canGiveSupervision: showSupervisees,
          canEngageLeads,
          canTakeRespiteShifts,
          assignedEnrollees: people,
          ipsccSubmissions: savedRecords.ipsccSubmissions,
          regulationReviews: navigator.regulationReviewDueItems ?? [],
          selfAssessments: savedRecords.selfAssessments,
          createSessions: savedRecords.createSessions,
          managedNavigators,
          supervisorAssessments: savedRecords.supervisorAssessments,
          availableLeadCount: pickupCounts.availableLeadCount,
          openRespiteShiftCount: pickupCounts.openRespiteShiftCount,
          shiftHold,
          openLeads,
          dayNotes: priorities.notes
        }),
        WALLET_TABS,
        hasPermission
      ),
    [
      canEngageLeads,
      canReceiveSupervision,
      canTakeRespiteShifts,
      hasPermission,
      managedNavigators,
      navigator.currentNavigatorName,
      navigator.regulationReviewDueItems,
      now,
      openLeads,
      people,
      pickupCounts.availableLeadCount,
      pickupCounts.openRespiteShiftCount,
      savedRecords,
      schedules,
      showEnrollees,
      showSupervisees,
      shiftHold,
      priorities.notes,
      supervisor.currentSupervisorName
    ]
  )
  // The viewer's checks, less the ones whose task is in a category the viewer is no longer shown.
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
  const completed = React.useMemo(() => completedTasks(shownChecks, now), [shownChecks, now])
  // The first overview read, the form schedules, the stored checks, the leads and the shift hold arrive after the first paint.
  const overviewLoadSeen = React.useRef(false)
  if (isLoading) overviewLoadSeen.current = true
  const dueReady =
    overviewLoadSeen.current &&
    !isLoading &&
    scheduleSource !== 'loading' &&
    storage !== 'loading' &&
    leadsReady &&
    shiftHoldReady &&
    priorities.ready
  const previousDueRef = React.useRef<WalletTask[] | null>(null)
  const dueSnapshotKey = `atlas.wallet.due-linked:${accountSettings.email}`
  if (previousDueRef.current === null && dueReady) {
    previousDueRef.current = readDueLinkedSnapshot(dueSnapshotKey) ?? dueTasks
  }
  const completedLinkedTasks = React.useMemo(() => {
    if (!dueReady || previousDueRef.current === null) return []
    const enrolleeIds = new Set(people.map((person) => person.id))
    const navigatorIds = new Set(managedNavigators.map((person) => person.id))
    return linkedTasksCompletedSince(previousDueRef.current, dueTasks, shownChecks).filter((task) => {
      // A row whose person left the roster left because the assignment ended.
      if (task.kind === 'ipscc_due' || task.kind === 'instrument_due') return enrolleeIds.has(task.personId)
      if (task.kind === 'navigator_review_due' || task.kind === 'navigator_create_session_due') return navigatorIds.has(task.personId)
      return true
    })
  }, [dueReady, dueTasks, managedNavigators, people, shownChecks])
  const checksForPad = React.useMemo(() => {
    if (!completedLinkedTasks.length) return shownChecks
    const known = new Set(shownChecks.map((check) => check.taskId))
    const pending = completedLinkedTasks
      .filter((task) => !known.has(task.id))
      .map((task) => ({ taskId: task.id, task, doneAtIso: now.toISOString() }))
    return pending.length ? [...shownChecks, ...pending] : shownChecks
  }, [completedLinkedTasks, now, shownChecks])
  const tasksOnPadWithCompletions = React.useMemo(() => padTasks(dueTasks, checksForPad, now), [checksForPad, dueTasks, now])
  const checkedTaskIdsWithCompletions = React.useMemo(() => checkedTodayIds(checksForPad, now), [checksForPad, now])

  React.useEffect(() => {
    if (!dueReady) return
    completedLinkedTasks.forEach((task) => checkTask(task))
    previousDueRef.current = dueTasks
    writeDueLinkedSnapshot(
      dueSnapshotKey,
      dueTasks.filter(taskCompletesWhenCleared)
    )
  }, [checkTask, completedLinkedTasks, dueReady, dueSnapshotKey, dueTasks])

  // A press on an unchecked row checks it; a press on a row checked today unchecks it with no reason.
  function toggleTask(task: WalletTask) {
    const check = checks.find((entry) => entry.taskId === task.id)
    if (!check) {
      checkTask(task)
      return
    }
    if (isSameBusinessDay(check.doneAtIso, now)) uncheckTask(check)
  }

  function reopenCompletedTask(taskId: string, reason: string) {
    const check = checks.find((entry) => entry.taskId === taskId)
    if (check) reopenTask(check, reason)
  }

  const cardEntries = NAVIGATOR_WALLET_CARD_ENTRIES
  const cards = React.useMemo(
    () =>
      cardEntries.map((entry) => {
        const cardNumber = walletCardNumberForOverlay(entry.card.id)
        const eventCount = correlatedEventCount(entry.card.id, savedRecords)
        if (!cardNumber || eventCount === null) return entry.card
        const stage = cardAgeStage(eventCount, thresholds[cardNumber])
        return { ...entry.card, faceSrc: cardAgingFace(cardNumber, stage) }
      }),
    [cardEntries, savedRecords, thresholds]
  )
  const canManageAssignments = showEnrollees || showSupervisees
  const assignmentsLabel =
    showEnrollees && showSupervisees ? 'Assign enrollees and navigators' : showEnrollees ? 'Assign enrollees' : 'Assign navigators'

  return (
    <>
      <WalletLayout
        band={{
          accountSettings,
          displayName,
          fallbackAvatar,
          standing,
          metaLines,
          isUploadingAvatar,
          avatarUploadError,
          onReplaceAvatar,
          load: navigator.aggregateLoad,
          ipsccStrain: {
            self: ipsccStrain.selfLoad,
            enrollee: ipsccStrain.enrolleeLoad
          },
          onOpenLoadTable: () => setIsIpsccLoadOpen(true)
        }}
        cards={cards}
        onOpenCard={(cardId) => setOpenCard(cardEntries.find((entry) => entry.card.id === cardId)?.target ?? null)}
        routes={{
          people,
          // The plus button opens the claim circles; it prints for a viewer who can claim enrollees or navigators.
          peopleTrailing: canManageAssignments ? (
            <AtlasPlusButton label={assignmentsLabel} title="assignments" onClick={() => setIsAssignmentsOpen(true)} />
          ) : null,
          tabs,
          flagTabs: WALLET_TABS,
          tasks: tasksOnPadWithCompletions,
          checkedTaskIds: checkedTaskIdsWithCompletions,
          onToggleTask: toggleTask,
          onOpenReport: setReportRequest,
          onOpenLead,
          onOpenLeads,
          onOpenWeeklyReview: (navigatorId) => setOpenSupervisor({ overlayId: 'section_1_weekly_ips', navigatorId }),
          onOpenCreateSession: (navigatorId) => setOpenSupervisor({ overlayId: 'section_4_create_reflections', navigatorId }),
          onOpenIpscc: (personId) => setOpenCard({ kind: 'navigator', overlayId: 'section_1_ipscc', enrolleeId: personId }),
          onOpenSelfReflection: () => setOpenCard({ kind: 'navigator', overlayId: 'section_2_awareness' }),
          onOpenOwnCreateSession: () => setOpenCard({ kind: 'navigator', overlayId: 'section_3_create' }),
          onOpenInstrument: (personId, instrument) => navigator.onOpenRegulationReview?.(personId, [instrument]),
          onOpenRespite: () => plannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
          onOpenPriority: (noteId, onDate) => {
            setPriorityRequest({ noteId, onDate })
            plannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          },
          onAddPriority: () => {
            setPriorityWriteError(null)
            setPriorityDraft({ noteId: null, onDate: dayKey(now), text: '' })
          },
          onEditPriority: (noteId) => {
            const note = priorities.notes.find((entry) => entry.id === noteId)
            if (!note) return
            setPriorityWriteError(null)
            setPriorityDraft({ noteId: note.id, onDate: note.onDate, text: note.body })
          },
          onScheduleTask: (task) => {
            const block = calendarBlocks.blocks.find((entry) => entry.taskId === task.id)
            const day = task.kind === 'priority'
              ? new Date(`${task.onDate}T09:00:00`)
              : now
            setScheduleError(null)
            setScheduleDraft(scheduleDraftForTask(task.id, taskTitle(task), block, day))
          },
          scheduledTimes: new Map(calendarBlocks.blocks.flatMap((block) =>
            block.taskId ? [[block.taskId, shiftTimeLabel(block.startsAt, block.endsAt)]] : []
          )),
          completed,
          onReopenTask: reopenCompletedTask,
          selectedPersonId: shownSelectedPersonId,
          onSelectPerson: setSelectedPersonId,
          sponsees,
          errorNote: checkError || priorities.error,
          storageNote: storage === 'memory' ? 'checked tasks are kept on this page only, until it reloads' : null
        }}
      />
      <div ref={plannerRef}>
        <React.Suspense fallback={<div className="text-[13px] text-[#c7c7c7]">Loading calendar…</div>}>
        <ShiftPlannerNotebook
          reloadToken={plannerReloadKey}
          onRosterWrite={reloadWallet}
          canTakeRespite={canTakeRespiteShifts}
          canTakeWarmline={canTakeWarmline}
          canSupervise={showSupervisees}
          hideMyShifts={isSystemAdmin(viewerRole)}
          onDueReports={onDueReports}
          reportRequest={reportRequest}
          onReportRequestHandled={() => setReportRequest(null)}
          priorityRequest={priorityRequest}
          onPriorityRequestHandled={() => setPriorityRequest(null)}
          onPrioritiesChanged={() => { void priorities.reload(); void calendarBlocks.reload() }}
          onOpenScheduledTask={(taskId) => {
            if (!taskId.startsWith('priority:')) return
            const note = priorities.notes.find((entry) => entry.id === taskId.slice('priority:'.length))
            if (!note) return
            setPriorityRequest({ noteId: note.id, onDate: note.onDate })
            plannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }}
        />
        </React.Suspense>
      </div>
      {isIpsccLoadOpen ? (
        <WalletIpsccLoadOverlay
          isOpen={isIpsccLoadOpen}
          view={ipsccStrain}
          onClose={() => setIsIpsccLoadOpen(false)}
        />
      ) : null}
      {openCard ? (
        <NavigatorCardOverlay
          key={`${openCard.overlayId}:${openCard.enrolleeId ?? ''}`}
          activeOverlay={openCard.overlayId}
          navigator={navigator}
          focusEnrolleeId={openCard.enrolleeId}
          onClose={() => setOpenCard(null)}
        />
      ) : null}
      {openSupervisor ? (
        <SupervisorProfileOverlay
          {...supervisor}
          activeOverlay={openSupervisor.overlayId}
          focusNavigatorId={openSupervisor.navigatorId}
          title={SUPERVISOR_PROFILE_CARDS.find((card) => card.overlayId === openSupervisor.overlayId)?.title || 'section'}
          isSavingAssignments={supervisor.isSavingAssignments ?? false}
          onClose={() => setOpenSupervisor(null)}
        />
      ) : null}
      {priorityDraft ? (
        <WalletPriorityTaskOverlay
          draft={priorityDraft}
          busy={priorityBusy}
          error={priorityWriteError}
          onChange={(text) => setPriorityDraft((current) => (current ? { ...current, text } : current))}
          onSave={() => {
            const body = priorityDraft.text.trim()
            if (!body || priorityBusy) return
            setPriorityBusy(true)
            setPriorityWriteError(null)
            const write = priorityDraft.noteId
              ? priorities.update(priorityDraft.noteId, body)
              : priorities.create(priorityDraft.onDate, body)
            void write.then(() => {
              setPriorityDraft(null)
              setPlannerReloadKey((current) => current + 1)
            }).catch((caught) => {
              setPriorityWriteError(caught instanceof Error ? caught.message : 'that priority did not save')
            }).finally(() => setPriorityBusy(false))
          }}
          onDelete={priorityDraft.noteId ? () => {
            if (priorityBusy || !priorityDraft.noteId) return
            setPriorityBusy(true)
            setPriorityWriteError(null)
            void priorities.remove(priorityDraft.noteId).then(() => {
              setPriorityDraft(null)
              setPlannerReloadKey((current) => current + 1)
            }).catch((caught) => {
              setPriorityWriteError(caught instanceof Error ? caught.message : 'that priority did not delete')
            }).finally(() => setPriorityBusy(false))
          } : undefined}
          onClose={() => {
            if (priorityBusy) return
            setPriorityDraft(null)
            setPriorityWriteError(null)
          }}
        />
      ) : null}
      {scheduleDraft ? (
        <WalletScheduleTaskOverlay
          draft={scheduleDraft}
          busy={scheduleBusy}
          error={scheduleError}
          onChange={setScheduleDraft}
          onSave={() => {
            if (scheduleBusy) return
            setScheduleBusy(true)
            setScheduleError(null)
            void saveScheduledTask(scheduleDraft).then(() => {
              setScheduleDraft(null)
              void calendarBlocks.reload()
              setPlannerReloadKey((current) => current + 1)
            }).catch((caught) => {
              setScheduleError(caught instanceof Error ? caught.message : 'that time did not save')
            }).finally(() => setScheduleBusy(false))
          }}
          onClose={() => {
            if (scheduleBusy) return
            setScheduleDraft(null)
            setScheduleError(null)
          }}
        />
      ) : null}
      {isAssignmentsOpen ? (
        <WalletAssignmentsOverlay
          showEnrollees={showEnrollees}
          showNavigators={showSupervisees}
          navigator={navigator}
          onClose={() => setIsAssignmentsOpen(false)}
        />
      ) : null}
    </>
  )
}

/** The linked due rows last written for this signed-in email; null when none are stored. */
function readDueLinkedSnapshot(key: string): WalletTask[] | null {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return null
    const tasks = parsed.map(parseWalletTask).filter((task): task is WalletTask => task !== null && taskCompletesWhenCleared(task))
    return tasks
  } catch {
    // A blocked or unreadable store leaves the pad with this session's due list only.
    return null
  }
}

/** Stores the linked due rows so a later visit can check the ones whose records were finished. */
function writeDueLinkedSnapshot(key: string, tasks: WalletTask[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(tasks))
  } catch {
    // A full or blocked store skips the snapshot; this session still checks completed rows.
  }
}

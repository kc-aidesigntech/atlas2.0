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
import { resolveSessionPersonIdFromMetadata } from '@/features/atlas2026/singlepane/data-access/enrollmentAssignmentRepository'
import { listLeads } from '@/features/atlas2026/singlepane/data-access/tierFeatureRepository'
import { isSeedProgramRecordId } from '@/features/atlas2026/singlepane/domain/ipsccSeeds'
import { buildWalletTasks } from '@/features/atlas2026/singlepane/domain/walletTaskBuilder'
import {
  checkedTodayIds,
  completedTasks,
  isSameBusinessDay,
  padTasks
} from '@/features/atlas2026/singlepane/domain/walletTaskChecks'
import {
  tabsForViewer,
  tasksForViewer,
  WALLET_TABS,
  type WalletPerson,
  type WalletTask
} from '@/features/atlas2026/singlepane/domain/walletTasks'
import { cardAgeStage, walletCardNumberForOverlay } from '@/features/atlas2026/singlepane/domain/cardAging'
import { cardAgingFace } from '@/features/atlas2026/singlepane/components/cardAgingFaces'
import { useCardAgingThresholds } from '@/features/atlas2026/singlepane/hooks/useCardAgingThresholds'
import { useFormSchedules } from '@/features/atlas2026/singlepane/hooks/useFormSchedules'
import type { WalletSponsorship } from '@/features/atlas2026/singlepane/data-access/walletRepository'
import { useWalletOverview } from '@/features/atlas2026/singlepane/hooks/useWalletOverview'
import { useWalletSponsees } from '@/features/atlas2026/singlepane/hooks/useWalletSponsees'
import { useBusinessDayClock, useWalletTaskChecks } from '@/features/atlas2026/singlepane/hooks/useWalletTaskChecks'
import type { NavigatorMyProfilePanelProps } from './NavigatorMyProfilePanel'
import NavigatorCardOverlay from './myWallet/NavigatorCardOverlay'
import WalletAssignmentsOverlay from './myWallet/WalletAssignmentsOverlay'
import { NAVIGATOR_WALLET_CARD_ENTRIES, type WalletCardTarget } from './myWallet/walletCards'
import WalletLayout from './myWallet/WalletLayout'
import ShiftPlannerNotebook from './shiftPlanner/ShiftPlannerNotebook'
import { SUPERVISOR_PROFILE_CARDS, type SupervisorWalletProps } from './supervisorProfile/model'
import SupervisorProfileOverlay, { type SupervisorProfileOverlayKey } from './supervisorProfile/SupervisorProfileOverlay'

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
  const [reportRequest, setReportRequest] = React.useState<'huddle' | 'eotd' | null>(null)
  const [openLeads, setOpenLeads] = React.useState<
    Array<{ id: string; displayName: string; stage: string; coverageName: string | null; scaStatus: 'needed' | 'cleared' | null }>
  >([])
  const onDueReports = React.useCallback((hold: { slotId: string; huddleOpen: boolean; eotdOpen: boolean } | null) => {
    setShiftHold(hold)
  }, [])

  React.useEffect(() => {
    if (!canEngageLeads) {
      setOpenLeads([])
      return
    }
    let cancelled = false
    const load = () => {
      void Promise.all([listLeads(), resolveSessionPersonIdFromMetadata()]).then(([result, viewerPersonId]) => {
        if (cancelled) return
        // Follow-up rows are the viewer's owned leads. Unowned leads stay on the pickup row.
        // Referred leads have moved on to scheduling, so the pad drops them.
        setOpenLeads(
          result.rows
            .filter(
              (lead) =>
                lead.stage !== 'closed' &&
                lead.stage !== 'referred' &&
                Boolean(viewerPersonId) &&
                lead.ownerPersonId === viewerPersonId
            )
            .map((lead) => ({
              id: lead.id,
              displayName: lead.displayName,
              stage: lead.stage,
              coverageName: lead.coverageName,
              scaStatus: lead.scaStatus
            }))
        )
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
  const { schedules } = useFormSchedules()
  const { thresholds } = useCardAgingThresholds()
  // A form on an hourly schedule falls due at the top of an hour, so the clock is then re-read each hour.
  const hasHourlySchedule = Object.values(schedules).some((schedule) => schedule.isActive && schedule.frequency === 'hourly')
  const now = useBusinessDayClock(hasHourlySchedule)
  const sponsees = useWalletSponsees({ sponsorships: overview?.sponsorshipsGiven ?? NO_SPONSORSHIPS, schedules, now })
  const { checks, storage, error: checkError, checkTask, uncheckTask, reopenTask } = useWalletTaskChecks()
  const fallbackAvatar = React.useMemo(() => createFallbackAvatarDataUrl(displayName), [displayName])
  const [openCard, setOpenCard] = React.useState<WalletCardTarget | null>(null)
  /** The supervisor form a pad row opened, and the navigator that row named. */
  const [openSupervisor, setOpenSupervisor] = React.useState<{ overlayId: SupervisorProfileOverlayKey; navigatorName: string } | null>(null)
  const [isAssignmentsOpen, setIsAssignmentsOpen] = React.useState(false)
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
          viewerName: navigator.currentNavigatorName,
          supervisorName: supervisor.currentSupervisorName,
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
          openLeads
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
  const tasksOnPad = React.useMemo(() => padTasks(dueTasks, shownChecks, now), [dueTasks, shownChecks, now])
  const completed = React.useMemo(() => completedTasks(shownChecks, now), [shownChecks, now])
  const checkedTaskIds = React.useMemo(() => checkedTodayIds(shownChecks, now), [shownChecks, now])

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
          onOpenLoadTable: navigator.onOpenLoadTable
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
          tasks: tasksOnPad,
          checkedTaskIds,
          onToggleTask: toggleTask,
          onOpenReport: setReportRequest,
          onOpenLead,
          onOpenLeads,
          onOpenWeeklyReview: (navigatorName) => setOpenSupervisor({ overlayId: 'section_1_weekly_ips', navigatorName }),
          onOpenCreateSession: (navigatorName) => setOpenSupervisor({ overlayId: 'section_4_create_reflections', navigatorName }),
          completed,
          onReopenTask: reopenCompletedTask,
          selectedPersonId: shownSelectedPersonId,
          onSelectPerson: setSelectedPersonId,
          sponsees,
          errorNote: checkError,
          storageNote: storage === 'memory' ? 'checked tasks are kept on this page only, until it reloads' : null
        }}
      />
      <ShiftPlannerNotebook
        onRosterWrite={reloadWallet}
        canTakeRespite={canTakeRespiteShifts}
        canTakeWarmline={canTakeWarmline}
        canSupervise={showSupervisees}
        hideMyShifts={isSystemAdmin(viewerRole)}
        onDueReports={onDueReports}
        reportRequest={reportRequest}
        onReportRequestHandled={() => setReportRequest(null)}
      />
      {openCard ? (
        <NavigatorCardOverlay activeOverlay={openCard.overlayId} navigator={navigator} onClose={() => setOpenCard(null)} />
      ) : null}
      {openSupervisor ? (
        <SupervisorProfileOverlay
          {...supervisor}
          activeOverlay={openSupervisor.overlayId}
          focusNavigatorName={openSupervisor.navigatorName}
          title={SUPERVISOR_PROFILE_CARDS.find((card) => card.overlayId === openSupervisor.overlayId)?.title || 'section'}
          isSavingAssignments={supervisor.isSavingAssignments ?? false}
          onClose={() => setOpenSupervisor(null)}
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

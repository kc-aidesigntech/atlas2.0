import type {
  EnrolleeProfile,
  NavigatorEnrollmentAssignmentRecord,
  UnassignedEnrolleePickupRecord
} from '@/features/atlas2026/shared/contracts'
import { derivePickupQueueParentCodes } from '@/features/atlas2026/singlepane/domain/phaseAndZCodes'

// The dropdown shows this assignment until the roster returns the full profile.
export function buildOptimisticEnrolleeFromAssignmentRow(row: NavigatorEnrollmentAssignmentRecord): EnrolleeProfile {
  return {
    id: row.enrolleeId,
    enrollmentId: row.enrollmentId,
    fullName: row.enrolleeName,
    dob: '',
    caseId: row.caseId,
    email: '',
    phones: [],
    assignedNavigator: '',
    zCodeTags: [],
    activeZCodeDetails: [],
    completedParentCodes: []
  }
}

export type NavigatorEnrollmentAssignmentAction = 'accept' | 'archive' | 'assign' | 'unassign'

export function isPickupEnrollmentRow(enrollmentId: string) {
  return enrollmentId.startsWith('pickup:')
}

export function getPickupRecordIdFromEnrollmentId(enrollmentId: string) {
  return isPickupEnrollmentRow(enrollmentId) ? enrollmentId.slice('pickup:'.length).trim() : ''
}

export function buildPendingReferralAssignmentRows(
  pickupQueue: UnassignedEnrolleePickupRecord[],
  enrollmentRows: NavigatorEnrollmentAssignmentRecord[]
) {
  const existingCaseIds = new Set(
    enrollmentRows
      .map((row) => row.caseId.trim().toLowerCase())
      .filter(Boolean)
  )
  const existingNameKeys = new Set(
    enrollmentRows
      .map((row) => row.enrolleeName.trim().toLowerCase())
      .filter(Boolean)
  )

  return pickupQueue
    .filter((record) => record.status !== 'archived')
    .filter((record) => {
      const caseKey = record.caseId.trim().toLowerCase()
      if (caseKey && existingCaseIds.has(caseKey)) return false
      const nameKey = record.fullName.trim().toLowerCase()
      if (!caseKey && nameKey && existingNameKeys.has(nameKey)) return false
      return true
    })
    .map<NavigatorEnrollmentAssignmentRecord>((record) => ({
      enrollmentId: `pickup:${record.id}`,
      enrolleeId: `pickup:${record.id}`,
      enrolleeName: record.fullName || 'pending referral',
      caseId: record.caseId || 'case id pending',
      assignedNavigatorLabel:
        record.status === 'claimed'
          ? 'claimed'
          : record.status === 'accepted'
          ? 'accepted'
          : record.status === 'archived'
            ? 'archived'
            : 'pending intake',
      navigatorAssignmentCount: 0,
      assignedNavigatorNames: [],
      zCodeParentCodes: derivePickupQueueParentCodes(record.zCodeTags),
      isAssignedToAnyNavigator: false,
      isAssignedToViewer: false,
      isActionable: record.status === 'accepted',
      statusNote:
        record.status === 'claimed'
            ? 'picked up; continue in Leads for coverage review and admission'
          : record.status === 'accepted'
            ? 'accepted referral; ready to be claimed by a navigator'
          : record.status === 'archived'
            ? 'archived referral'
            : 'submitted via referral form; accept or archive before assignment',
      pickupStatus: record.status,
      pickupRecordId: record.id
    }))
}

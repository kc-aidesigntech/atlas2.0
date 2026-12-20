import type { UnassignedEnrolleePickupRecord } from '@/features/atlas2026/shared/contracts'
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'

type ReferralQueueStatus = UnassignedEnrolleePickupRecord['status']

export async function loadPublicReferralQueueRecords(): Promise<UnassignedEnrolleePickupRecord[]> {
  if (!hasSupabaseConfig || !supabase) return []
  const { data, error } = await (supabase as any).schema('atlas').rpc('fn_referral_pickup_cards')
  if (error) throw new Error('Unable to load the referral queue.')
  return (data ?? []).map((row: {
    record_id: string; display_name: string; organization: string | null; submitted_at: string; status: ReferralQueueStatus
  }) => {
    // The receipt suffix is the submission attempt, not a clinical field.
    const attemptId = row.record_id.replace(/^pickup-(?:referral|inquiry)-/, '')
    return {
      id: row.record_id, fullName: row.display_name, referrerOrganization: row.organization ?? '',
      referredAtIso: row.submitted_at, status: row.status,
      dob: '', caseId: attemptId && attemptId !== row.record_id ? `atlas-intake-${attemptId}` : '',
      email: '', phone: '', demographicsSummary: '', referrerName: '',
      backgroundNotes: '', referrerMessage: '', zCodeTags: [], claimedByNavigatorName: null, claimedAtIso: null
    }
  })
}

export async function enqueuePublicReferralQueueRecord(
  record: UnassignedEnrolleePickupRecord,
  coverage: { coverageName?: string; insuranceNumber?: string } = {}
) {
  if (!hasSupabaseConfig || !supabase) throw new Error('Referral submission is unavailable. Nothing was saved.')
  const { data, error } = await (supabase as any).schema('atlas').rpc('fn_submit_public_referral', {
    p_kind: record.id.startsWith('pickup-inquiry-') ? 'partner_inquiry' : 'referral',
    p_record: { ...record, coverageName: coverage.coverageName?.trim() || '', insuranceNumber: coverage.insuranceNumber?.trim() || '' }
  })
  if (error?.code === '22023' && error.message === 'Submission receipt does not match') {
    throw new Error('An earlier version may already have been received. Contact intake before submitting again.')
  }
  if (error || data !== true) throw new Error('Submission was not confirmed. Keep this form open and retry.')
  return record
}

export async function setPublicReferralQueueRecordStatus(recordId: string, status: ReferralQueueStatus) {
  if (!hasSupabaseConfig || !supabase) throw new Error('Referral pickup is unavailable.')
  const { data, error } = await (supabase as any).schema('atlas').rpc('fn_set_referral_pickup_status', {
    p_record_id: recordId, p_status: status
  })
  if (error || data !== true) throw new Error('Unable to update this referral. Refresh the board and check its owner.')
}


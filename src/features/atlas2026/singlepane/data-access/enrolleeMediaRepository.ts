import type {
  EnrolleeZCodeOverrideInput,
  EnrolleeZCodeOverrideResult,
  EnrolleeZCodeResolutionInput
} from '@/features/atlas2026/shared/contracts'
import {
  overrideEnrolleeZCodes as persistEnrolleeZCodeOverride,
  setEnrolleeZCodeResolution as persistEnrolleeZCodeResolution
} from '@atlas/shared'
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'
import { uploadProfilePhoto } from './profileMediaStorage'

export async function uploadEnrolleeProfileImage(enrolleeId: string, file: File) {
  if (!hasSupabaseConfig || !supabase) throw new Error('Supabase is required to upload profile images.')
  await uploadProfilePhoto(supabase, { kind: 'enrollee', id: enrolleeId }, file)
}

export async function uploadAccountProfileImage(file: File) {
  if (!hasSupabaseConfig || !supabase) throw new Error('Supabase is required to upload profile images.')
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
  if (sessionError) throw sessionError
  const userId = sessionData.session?.user.id
  if (!userId) throw new Error('Sign in is required to upload a profile image.')
  await uploadProfilePhoto(supabase, { kind: 'account', id: userId }, file)
}

export async function setEnrolleeZCodeResolution(
  enrolleeZCodeId: string,
  isResolved: boolean,
  input: EnrolleeZCodeResolutionInput = {}
) {
  if (!enrolleeZCodeId || !hasSupabaseConfig || !supabase) {
    return {
      enrolleeZCodeId,
      isResolved,
      resolutionAt: isResolved ? new Date().toISOString() : null,
      resolutionPartnerId: isResolved ? input.partnerId ?? null : null,
      resolutionPartnerName: isResolved ? input.partnerName ?? null : null,
      resolutionNote: isResolved ? input.resolutionNote?.trim() || null : null,
      // Mirror server derivation so offline demonstration state stays coherent with the toggle.
      codeReviewStatus: input.codeReviewStatus ?? (isResolved ? ('resolved' as const) : ('not_resolved' as const)),
      confidenceLevel: input.confidenceLevel ?? null
    }
  }
  return persistEnrolleeZCodeResolution(
    supabase,
    enrolleeZCodeId,
    isResolved,
    isResolved ? input.partnerId ?? null : null,
    isResolved ? input.partnerName?.trim() || null : null,
    isResolved ? input.resolutionNote?.trim() || null : null,
    input.codeReviewStatus ?? null,
    input.confidenceLevel ?? null
  )
}

export async function overrideEnrolleeZCodes(
  enrollmentId: string,
  input: EnrolleeZCodeOverrideInput
): Promise<EnrolleeZCodeOverrideResult | null> {
  // No local persistence exists for the active code set, so do not fabricate a persisted result.
  if (!enrollmentId || !hasSupabaseConfig || !supabase) return null
  const result = await persistEnrolleeZCodeOverride(supabase, enrollmentId, {
    checkedZCodes: input.checkedZCodes,
    uncheckReasons: input.uncheckReasons.map((reason) => ({
      zCode: reason.zCode,
      reasonCode: reason.reasonCode,
      reasonText: reason.reasonText ?? null
    }))
  })
  return {
    enrollmentId: result.enrollmentId,
    zCodeTags: result.zCodeTags,
    activeZCodeDetails: result.activeZCodeDetails
  }
}

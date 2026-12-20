import React from 'react'
import { createRoot } from 'react-dom/client'
import { SupabaseAuthProvider, useSupabaseAuth } from '@/auth/SupabaseAuthProvider'
import { captureWorkspaceSession } from '@/auth/workspacePrivacy'
import PublicAtlasLandingPage from '@/features/atlas2026/public/PublicAtlasLandingPage'
import { readRemembered, writeRemembered } from '@/features/atlas2026/singlepane/data-access/rememberedRecords'
import { confirmLegacyDeviceReferrals } from '@/features/atlas2026/singlepane/data-access/legacyReferralReconciliation'
import { loadPublicReferralQueueRecords } from '@/features/atlas2026/singlepane/data-access/publicReferralRepository'
import { loadRegulationTestHistory, saveRegulationTestSubmission } from '@/features/atlas2026/singlepane/data-access/regulationTestsRepository'
import { loadAdminPortalRegistry, saveAdminPortalRegistry } from '@/features/atlas2026/singlepane/data-access/adminLocalState'
import { loadRegulationReviewSettings, saveRegulationReviewSettings } from '@/features/atlas2026/singlepane/data-access/regulationLocalState'
import { loadAccountSettings, saveAccountSettings } from '@/features/atlas2026/singlepane/data-access/accountLocalState'

// The build aliases the database client to the fixtures installed by the browser test.
Object.assign(window.fixture, { captureWorkspaceSession, readRemembered, writeRemembered, confirmLegacyDeviceReferrals,
  loadPublicReferralQueueRecords, loadRegulationTestHistory, saveRegulationTestSubmission, loadAdminPortalRegistry,
  saveAdminPortalRegistry, loadRegulationReviewSettings, saveRegulationReviewSettings, loadAccountSettings, saveAccountSettings })

function Page() {
  const { session, isLoading } = useSupabaseAuth()
  return <main data-account={isLoading ? 'loading' : session?.user.id ?? 'anonymous'}><PublicAtlasLandingPage /></main>
}
createRoot(document.getElementById('root')).render(<SupabaseAuthProvider><Page /></SupabaseAuthProvider>)

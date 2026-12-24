"""Confirm Admin Records counts follow live people and role assignments."""
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def bundle(directory):
    mock = directory / "client.js"
    mock.write_text("""
export const supabase = {schema: () => ({rpc: () => ({abortSignal: () => Promise.resolve({data: null, error: null})}), from: () => ({select: () => ({eq: () => ({order: () => Promise.resolve({data: [], error: null})})})})})}
export const hasSupabaseConfig = true
export const isSinglePaneSupabaseBootstrapEnabled = true
""")
    output = directory / "fixture.js"
    subprocess.run(
        [
            ROOT / "node_modules/.bin/esbuild",
            "--bundle",
            "--loader=jsx",
            "--jsx=automatic",
            f"--alias:@/lib/supabaseClient={mock}",
            "--define:process.env.NODE_ENV=\"production\"",
            "--define:import.meta.env.VITE_SUPABASE_URL=\"https://fixture.invalid\"",
            f"--outfile={output}",
        ],
        check=True,
        cwd=ROOT,
        text=True,
        input="""
import { createRoot } from 'react-dom/client'
import Panel from './src/features/atlas2026/admin/AdminDataControlPanel'
const root = createRoot(document.getElementById('root'))
const livePeople = [
  { id: 'person-sandra', fullName: 'Sandra Morrison', email: 'sandra.morrison@example.atlas', roleKeys: ['enrollee'] },
  { id: 'person-marcus', fullName: 'Marcus Thompson', email: 'marcus.thompson@example.atlas', roleKeys: ['enrollee'] },
  { id: 'person-elena', fullName: 'Elena Rodriguez', email: 'elena.rodriguez@example.atlas', roleKeys: ['enrollee'] },
  { id: 'person-kolbi', fullName: 'KOLBI CHRISTIANSON', email: 'kchristianson@ai-designtech.com', roleKeys: ['t4plus'] }
]
const ghostPeople = [
  { id: 'person-ghost', fullName: 'atlas operator', email: 'ghost@example.atlas', title: '', roles: ['t3a', 'enrollee'], canViewNavigatorAssignmentNames: false, approvalState: 'approved', identityGroupId: 'person-ghost', linkedEmails: [], featurePolicy: { screenToggles: {}, cardToggles: {}, actionToggles: {} }, organizationId: null, reportsToPersonId: null, linkedEnrolleeId: null, status: 'active', notes: '' }
]
root.render(<Panel
  canManageSystemSettings={true}
  metrics={[]}
  zCodeDomainSurveyHistorySummary={[]}
  deletableServiceCapacitySubmissions={[]}
  isLoadingDeletableServiceCapacitySubmissions={false}
  deletingServiceCapacitySubmissionId={null}
  serviceCapacityDeletionError={null}
  isLoadingZCodeDomainSurveyHistorySummary={false}
  isSavingZCodeDomainSurveyNullification={false}
  zCodeDomainSurveyHistoryError={null}
  enrollees={[]}
  intakeFormsByEnrolleeId={{}}
  selectedEnrollee={null}
  accountSettings={{ fullName: 'Fixture operator', email: 'fixture@example.atlas', organization: 'Fixture Org' }}
  enrollmentRequests={[]}
  supervisorNavigatorCompetency={[]}
  navigatorProgramState={{ pickupQueue: [], intervalAssessmentRules: [], ipsccEncounterSubmissions: [], selfAssessments: [], supervisionSessions: [] }}
  navigatorIntervalDueItems={[]}
  regulationReviewSettings={{ enrolleeSettings: {} }}
  regulationReviewDueItems={[]}
  regulationReviewError={null}
  onSaveRegulationReviewSettings={() => {}}
  accessMatrixDataset={{
    people: livePeople,
    roleKeys: ['t4plus', 'enrollee'],
    tiers: [{ personId: 'person-kolbi', tierKey: 't4plus', tierStatus: 'active', enteredAtIso: null, leftAtIso: null, isLucidEmployee: false, designations: [] }],
    enrollmentAssignments: [
      { enrollmentId: 'enr-sandra', enrolleeId: 'enrollee-sandra', enrolleePersonId: 'person-sandra', enrolleeName: 'Sandra Morrison', caseId: 'ATLAS-EX-001', navigatorPersonIds: [] },
      { enrollmentId: 'enr-marcus', enrolleeId: 'enrollee-marcus', enrolleePersonId: 'person-marcus', enrolleeName: 'Marcus Thompson', caseId: 'ATLAS-EX-002', navigatorPersonIds: [] },
      { enrollmentId: 'enr-elena', enrolleeId: 'enrollee-elena', enrolleePersonId: 'person-elena', enrolleeName: 'Elena Rodriguez', caseId: 'ATLAS-EX-003', navigatorPersonIds: [] }
    ],
    supervisorAssignments: [],
    partnerAssignments: [{ partnerId: 'partner-live', organizationName: 'Live Partner', primaryContactPersonIds: [], primaryContactEmails: [] }],
    updatedAtIso: '2026-12-23T00:00:00.000Z'
  }}
  registry={{
    people: ghostPeople,
    organizations: [{ id: 'seed-org:fixture-org', name: 'Fixture Org', type: 'internal', countyName: '', primaryContactPersonId: null, status: 'active', notes: '' }],
    customEnrollees: [{ enrolleeId: 'custom-enrollee:draft', fullName: 'test adding new enrollee', dob: '', caseId: '', email: '', assignedNavigator: '', enrollmentStartIso: '2026-12-23T00:00:00.000Z', zCodeTags: [], status: 'draft', notes: '' }],
    archivedPersonIds: [],
    archivedOrganizationIds: [],
    archivedEnrolleeIds: [],
    rolePolicies: {},
    updatedAtIso: '2026-12-23T00:00:00.000Z'
  }}
  isSavingRegistry={false}
  registryError={null}
  onSaveRegistry={async (registry) => registry}
  onSetZCodeDomainSurveyAnswerNullification={async () => {}}
  onDeleteServiceCapacitySubmission={async () => {}}
  onSaveEnrollmentNavigators={async () => {}}
  onSaveAccessMatrixPersonRoles={async () => {}}
  onSaveAccessMatrixPersonTier={async () => {}}
  onMarkAccessMatrixPersonTierAlum={async () => {}}
  onSaveAccessMatrixPersonLucidEmployee={async () => {}}
  onSaveAccessMatrixPersonDesignation={async () => {}}
  onSaveAccessMatrixSupervisorAssignments={async () => {}}
  onSaveAccessMatrixPartnerPrimaryContacts={async () => {}}
  accessMatrixError={null}
  isSavingAccessMatrix={false}
  remoteSession={null}
  partnerTroubleshootingGrants={{}}
  onStartTroubleshooting={() => {}}
  onStopTroubleshooting={() => {}}
  onSaveIntervalAssessmentRule={async () => {}}
  onSaveIntake={async () => {}}
  onOverrideEnrolleeZCodes={async () => null}
/>)
""",
    )
    return output


def main():
    with tempfile.TemporaryDirectory() as raw:
        directory = Path(raw)
        js = bundle(directory)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome", headless=True)
            page = browser.new_page()
            page.set_default_timeout(8000)
            entry = directory / "index.html"
            entry.write_text('<main id="root"></main>')
            page.goto(entry.as_uri())
            page.add_script_tag(path=js)
            page.get_by_role("tab", name="Records").click()
            expect(page.get_by_role("button", name="Enrollees3")).to_be_visible()
            expect(page.get_by_role("button", name="People4")).to_be_visible()
            expect(page.get_by_role("button", name="Organizations1")).to_be_visible()
            page.get_by_role("button", name="People4").click()
            expect(page.get_by_text("Sandra Morrison")).to_be_visible()
            expect(page.get_by_text("Marcus Thompson")).to_be_visible()
            expect(page.get_by_text("Elena Rodriguez")).to_be_visible()
            expect(page.get_by_text("atlas operator")).to_have_count(0)
            page.get_by_role("tab", name="Records").click()
            page.get_by_role("button", name="Enrollees3").click()
            expect(page.get_by_text("Sandra Morrison")).to_be_visible()
            expect(page.get_by_text("Marcus Thompson")).to_be_visible()
            expect(page.get_by_text("Elena Rodriguez")).to_be_visible()
            expect(page.get_by_text("test adding new enrollee")).to_have_count(0)
            browser.close()
    print("PASS")


if __name__ == "__main__":
    main()

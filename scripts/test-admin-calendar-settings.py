"""Exercise the administrator controls offline using a synthetic calendar service."""
import json
import re
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
GEN = "ca1e0000-0000-4000-8000-000000000001"
OFF = dict(enabled=False, generation=None, revision=0, starts_at=None, ends_at=None, confirmed_revision=None)


def sample(revision, confirmed=None):
    return dict(enabled=True, generation=GEN, revision=revision, confirmed_revision=confirmed,
                starts_at=f"2027-01-03T{16 + revision}:00:00Z", ends_at=f"2027-01-03T{17 + revision}:00:00Z")


def bundle(directory):
    mock = directory / "client.js"
    mock.write_text("""
export const supabase = {schema: schema => ({rpc: (name, args) => ({
  abortSignal: signal => new Promise(resolve => window.calls.push({schema, name, args, resolve, signal}))
})})}
export const hasSupabaseConfig = true
export const isSinglePaneSupabaseBootstrapEnabled = true
""")
    output = directory / "fixture.js"
    subprocess.run([ROOT / "node_modules/.bin/esbuild", "--bundle", "--loader=jsx", "--jsx=automatic",
                    f"--alias:@/lib/supabaseClient={mock}", "--define:process.env.NODE_ENV=\"production\"",
                    "--define:import.meta.env.VITE_SUPABASE_URL=\"https://fixture.invalid\"",
                    f"--outfile={output}"], check=True, cwd=ROOT, text=True, input="""
import { createRoot } from 'react-dom/client'
import Panel from './src/features/atlas2026/admin/AdminDataControlPanel'
const root = createRoot(document.getElementById('root'))
window.calls = []
const props = {
  metrics: [], enrollees: [], enrollmentRequests: [], zCodeDomainSurveyHistorySummary: [],
  supervisorNavigatorCompetency: [], deletableServiceCapacitySubmissions: [],
  navigatorProgramState: { pickupQueue: [], intervalAssessmentRules: [], ipsccEncounterSubmissions: [], selfAssessments: [], supervisionSessions: [] },
  navigatorIntervalDueItems: [], regulationReviewDueItems: [],
  regulationReviewSettings: { enrolleeSettings: {} }, intakeFormsByEnrolleeId: {},
  accountSettings: { fullName: 'Fixture operator', email: '', organization: '', enabledRoles: [] }
}
window.viewer = (id, admin) => root.render(<Panel key={id} {...props} canManageSystemSettings={admin} />)
""")
    return output


def verify(directory):
    js = bundle(directory)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=[
            "--disable-background-networking", "--disable-component-update", "--host-resolver-rules=MAP * ~NOTFOUND"])
        ctx = browser.new_context(offline=True, locale="en-US", timezone_id="America/Los_Angeles",
                                  service_workers="block")
        page = ctx.new_page()
        page.set_default_timeout(5000)
        entry = directory / "index.html"
        entry.write_text('<main id="root"></main>')
        page.goto(entry.as_uri())
        errors, network = [], []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("request", lambda request: network.append(request.url))
        page.add_script_tag(path=js)
        page.evaluate("""() => Object.defineProperty(navigator, 'clipboard', {
          value: {writeText: async text => window.copied = text}
        })""")
        def viewer(identifier, admin):
            page.evaluate("([id, admin]) => window.viewer(id, admin)", [identifier, admin])

        calls = 0

        def pending(action, current=None):
            nonlocal calls
            page.wait_for_function("i => calls.length > i", arg=calls)
            actual = page.evaluate("i => { const {schema,name,args} = calls[i]; return [schema,name,args] }", calls)
            wanted = dict(action=action)
            if current is not None:
                wanted.update(expected_generation=current["generation"], expected_revision=current["revision"])
            assert actual == ["atlas", "fn_admin_google_calendar_test", wanted], actual
            calls += 1
            return calls - 1

        def finish(index, data=None, code=None):
            page.evaluate("([i,result]) => calls[i].resolve(result)",
                          [index, dict(data=data, error={"code": code} if code else None)])

        system = page.get_by_role("tab", name="System")
        calendar = page.get_by_role("button", name=re.compile(r"^Calendar test"))
        switch = page.get_by_role("switch", name="Live Google Calendar subscription test")
        confirm = page.get_by_role("button", name="I saw this revision in Google Calendar")
        revise = page.get_by_role("button", name="Revise sample")
        address = page.get_by_role("textbox", name="Public test address")
        viewer("reader", False)
        expect(page.get_by_role("tab", name="Watch")).to_be_visible()
        expect(system).to_have_count(0)
        expect(switch).to_have_count(0)
        viewer("coordinator", True)
        system.click()
        calendar.click()
        expect(switch).to_be_disabled()
        finish(pending("status"), code="42501")
        expect(page.get_by_text("System administrator access is required.")).to_be_visible()
        expect(switch).to_be_disabled()
        page.get_by_role("button", name="Retry status").click()
        finish(pending("status"), OFF)
        expect(switch).to_be_enabled()
        expect(switch).not_to_be_checked()
        switch.focus()
        switch.press("Space")
        index = pending("enable", OFF)
        expect(switch).not_to_be_checked()
        finish(index, sample(1))
        expect(switch).to_be_checked()
        expect(address).to_have_value(f"https://fixture.invalid/functions/v1/personal-calendar/google-test/{GEN}.ics")
        expect(page.get_by_role("link", name="Open Google Calendar")).to_have_attribute(
            "href", "https://calendar.google.com/calendar/u/0/r/settings/addbyurl")
        expect(page.get_by_text(re.compile(r"Device time.+America/Los_Angeles"))).to_contain_text("9:00 AM PST")
        page.get_by_role("button", name="Copy public test address").click()
        assert page.evaluate("window.copied") == address.input_value()
        expect(page.get_by_text("No administrator has confirmed this revision in Google Calendar.")).to_be_visible()

        confirm.click()
        finish(pending("confirm", sample(1)), sample(1, 1))
        expect(confirm).to_be_disabled()
        revise.click()
        finish(pending("revise", sample(1, 1)), sample(2))
        expect(page.get_by_text(re.compile(r"Device time.+America/Los_Angeles"))).to_contain_text("10:00 AM PST")
        expect(confirm).to_be_enabled()
        confirm.click()
        finish(pending("confirm", sample(2)), code="40001")
        finish(pending("status"), sample(3))
        expect(page.get_by_text(re.compile("^Another administrator changed"))).to_be_visible()
        expect(page.get_by_role("heading", name="Sample revision 3")).to_be_visible()
        expect(confirm).to_be_enabled()
        switch.click()
        retired = dict(OFF, revision=1)
        finish(pending("disable", sample(3)), retired)
        expect(address).to_have_count(0)
        expect(page.get_by_text("Test feed retired. Personal subscriptions are unchanged.")).to_be_visible()

        switch.click()
        old = pending("enable", retired)
        viewer("reader", False)
        expect(page.get_by_role("tab", name="Watch")).to_be_visible()
        expect(system).to_have_count(0)
        expect(switch).to_have_count(0)
        assert page.evaluate("i => calls[i].signal.aborted", old)
        viewer("new-admin", True)
        # A fresh account opens the remembered card but must read the server again.
        index = pending("status")
        finish(old, sample(1))
        expect(address).to_have_count(0)
        finish(index, dict(sample(1), generation="not-a-generation"))
        expect(page.get_by_text("The calendar test service returned an unreadable status.")).to_be_visible()
        expect(switch).to_be_disabled()
        expect(address).to_have_count(0)
        page.get_by_role("button", name="Retry status").click()
        restored = dict(sample(1, 1), generation="ca1e0000-0000-4000-8000-000000000002")
        finish(pending("status"), restored)
        expect(switch).to_be_enabled()
        expect(switch).to_be_checked()
        expect(address).to_have_value(re.compile(restored["generation"] + r"\.ics$"))
        expect(confirm).to_be_disabled()
        viewer("new-admin", False)
        expect(page.get_by_role("tab", name="Watch")).to_be_visible()
        expect(system).to_have_count(0)
        expect(address).to_have_count(0)
        assert page.evaluate("calls.length") == calls
        assert not errors and not network, json.dumps([errors, network])
        browser.close()
        print(f"PASS: admin gate, {calls} exact service calls, copy, device time, manual confirmation, revision, "
              "conflict refresh, retirement, retry and account switching; no network requests.")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="atlas-admin-calendar-") as work:
        verify(Path(work))

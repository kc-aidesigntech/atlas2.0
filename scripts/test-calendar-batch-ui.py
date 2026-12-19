"""Exercise the real scheduler and its repositories in offline desktop and touch Chromium."""
import re
import subprocess
import tempfile
from pathlib import Path
from uuid import UUID

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "node_modules" / ".bin"
MON = "2030-03-11T09:00:00-07:00"
TUE = "2030-03-12T09:00:00-07:00"


def shift(key, label, who, when, **extra):
    base = dict(id=key, label=label, assignee_person_id=who, assignee_name=who and who.title(), starts_at=when,
                ends_at=when.replace("09:00", "11:00"), kind="respite", status="covered" if who else "open",
                change=None, completed_at=None, conflicts=[], sourced_by_person_id=None, note=None)
    return {**base, **extra}


ROWS = [shift("a", "Day desk", "lee", MON, conflicts=["Unavailable"]),
        shift("b", "Phone desk", "sam", TUE, kind="warmline"), shift("c", "Unfilled", None, MON),
        shift("d", "Finished", "lee", TUE, completed_at=TUE),
        shift("e", "Carry in", "sam", "2030-03-09T09:00:00-08:00", ends_at=MON)]
BOARD = dict(id="draft", version=0, range_start="2030-03-10T00:00:00-08:00",
             range_end="2030-03-17T00:00:00-07:00", rows=ROWS, stale=False, busy=[])
FACET = dict(person_id="lee", work_location="North", scheduling_group="Day team", version=2)


def bundle(directory):
    mock = directory / "client.js"
    mock.write_text("""
export const hasSupabaseConfig = true
export const supabase = {schema: schema => ({rpc: (name,args) => {
  if (schema !== 'atlas') throw new Error('Unexpected schema')
  if (name === 'fn_calendar_week_open') return {data: window.board}
  if (name === 'fn_calendar_roster_facets') return {data: [window.facet]}
  if (name === 'fn_shift_eligible_staff') return {data: (args.slot_kind === 'respite'
    ? ['lee','sam','pat'] : ['sam','pat']).map(id => ({
    person_id:id, display_name:id[0].toUpperCase()+id.slice(1), standing: id === 'pat' ? 'schedule_removed' : 'clear'
  }))}
  return new Promise(resolve => window.pending.push({name,args,resolve}))
}})}
""")
    subprocess.run([BUILD / "esbuild", "--bundle", "--loader=jsx", "--jsx=automatic", "--loader:.png=dataurl",
                    f"--alias:@/lib/supabaseClient={mock}", "--define:process.env.NODE_ENV=\"production\"",
                    f"--outfile={directory/'fixture.js'}"], cwd=ROOT, check=True, text=True, input="""
import React from 'react'
import { createRoot } from 'react-dom/client'
import SchedulerWeek from './src/features/atlas2026/singlepane/components/shiftPlanner/SchedulerWeek'
function Harness() {
  const [day, select] = React.useState(new Date(2030, 2, 10))
  return <SchedulerWeek selected={day} onSelectDay={select} initialSlotIds={['a','missing']} onPublished={() => window.published++} />
}
window.pending = []; window.published = 0
createRoot(document.querySelector('main')).render(<Harness />)
""")
    subprocess.run([BUILD / "tailwindcss", "-i", "src/index.css", "-o", directory / "fixture.css"], cwd=ROOT, check=True)
    (directory / "index.html").write_text('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><main></main>')


def verify(browser, directory, mobile):
    context = browser.new_context(offline=True, viewport=dict(width=360 if mobile else 1240, height=800),
                                  has_touch=mobile, is_mobile=mobile, timezone_id="America/Los_Angeles", locale="en-US")
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(5000)
    page.goto((directory / "index.html").as_uri())
    page.add_style_tag(path=directory / "fixture.css")
    page.evaluate("([b,f]) => {window.board=b; window.facet=f}", [BOARD, FACET])
    page.add_script_tag(path=directory / "fixture.js")
    button = lambda name: page.get_by_role("button", name=name, exact=True)
    label = lambda name: page.get_by_label(name, exact=True)

    def request(name):
        page.wait_for_function("() => pending.length === 1")
        observed = page.evaluate("() => {const {name,args}=pending[0]; return {name,args}}")
        assert observed["name"] == name, observed
        return observed["args"]

    def finish(data=None, message=None):
        page.evaluate("r => pending.shift().resolve(r)", dict(data=data, error={"message": message} if message else None))

    expect(page.get_by_role("heading", name="Selected shifts (1)")).to_be_focused()
    expect(page.get_by_text("1 of 2 requested shifts available to select in this week.")).to_be_visible()
    expect(button("Select full week (3)")).to_be_enabled()
    if mobile:
        expect(label("Board day")).to_have_value("2030-03-11")
        expect(button("Select all visible (2)")).to_be_enabled()
    else:
        expect(page.get_by_role("table")).to_be_visible()
        expect(button("Select all visible (3)")).to_be_enabled()
    label("Roster / person").select_option("open")
    expect(button("Select all visible (1)")).to_be_enabled()
    if mobile:
        expect(button("Select filtered week (1)")).to_be_enabled()
    expect(page.get_by_role("region", name="Shift selection")).to_contain_text("Conflict: Unavailable")
    button("Select all visible (1)").click()
    expect(page.get_by_role("heading", name="Selected shifts (2)")).to_be_visible()
    button("Select full week (3)").click()
    label("Batch action").select_option("assign")
    eligible = label("Eligible for every selected shift")
    assert eligible.locator("option").all_text_contents() == ["Choose staff member", "Sam"]
    eligible.select_option("sam")
    button("Preview batch").click()
    command = request("fn_calendar_batch")["command"]
    assert command["slotIds"] == ["a", "b", "c"] and command["assigneePersonId"] == "sam" and command["operation"] == "assign"
    label("Batch action").select_option("open")
    finish(dict(rows=[]))
    expect(page.get_by_role("region", name="Before and after")).to_have_count(0)
    button("Clear selection").click()
    button("Clear filters").click()

    page.get_by_text("Edit roster assignments", exact=True).click()
    label("Roster member to edit").select_option("lee")
    expect(label("Assigned work location")).to_have_value("North")
    label("Assigned work location").fill("East")
    button("Save roster assignment").click()
    assert request("fn_calendar_set_roster_facets") == dict(roster_person="lee", location_name="East", group_name="Day team", expected_version=2)
    finish({**FACET, "work_location": "East", "version": 3})
    label("Roster location").select_option("East")
    label("Roster group").select_option("Day team")
    label("Shift position").select_option("respite")
    check = page.get_by_role("checkbox", name=re.compile(r"^Select Day desk,"))
    if mobile:
        check.tap()
    else:
        check.focus()
        check.press("Space")
    expect(check).to_be_checked()
    label("Batch action").select_option("copy")
    label("Copy to week containing").fill("2030-03-20")
    button("Preview batch").click()
    args = request("fn_calendar_batch")
    command = args["command"]
    assert command["dayOffset"] == 7 and command["minuteOffset"] == 0 and command["slotIds"] == ["a"]
    assert command["operation"] == "copy" and command["assigneePersonId"] is None and not args["stage"]
    UUID(command["requestId"])
    row = dict(id="copy", label="Day desk", beforeStart=MON, beforeEnd=ROWS[0]["ends_at"], beforePerson="lee",
               afterStart=MON.replace("03-11", "03-18"), afterEnd=ROWS[0]["ends_at"].replace("03-11", "03-18"),
               afterPerson="lee", conflicts=[])
    finish(dict(rows=[row]))
    expect(page.get_by_role("heading", name="Review 1 shift before staging")).to_be_focused()
    review = page.get_by_role("region", name="Before and after")
    expect(review).to_contain_text("Mar 18, 2030")
    expect(review).to_contain_text("Lee")
    button("Stage reviewed batch").click()
    assert request("fn_calendar_batch") == {**args, "stage": True}
    finish(message="Connection interrupted.")
    expect(page.get_by_role("alert")).to_have_text("Connection interrupted.")
    button("Stage reviewed batch").click()
    assert request("fn_calendar_batch") == {**args, "stage": True}
    finish({**BOARD, "version": 1, "can_undo_batch": True, "rows": [
        *ROWS, shift("copy", "Day desk", "lee", row["afterStart"], change="new", conflicts=["Unavailable"])]})
    expect(button("Publish week")).to_be_disabled()
    page.get_by_text("Review all 1 draft changes").click()
    label("Select Day desk outside this week").check()
    expect(page.get_by_role("region", name="Shift selection")).to_contain_text("Mar 18, 2030")
    expect(page.get_by_role("region", name="Shift selection")).to_contain_text("Conflict: Unavailable")
    button("Clear selection").click()
    button("Undo last batch").click()
    assert request("fn_calendar_batch_undo") == dict(draft_id="draft", expected_version=1)
    finish({**BOARD, "version": 2})
    expect(button("Publish week")).to_be_disabled()
    check.check()
    label("Move by days").fill("-1")
    label("Move by minutes").fill("15")
    button("Preview batch").click()
    command = request("fn_calendar_batch")["command"]
    assert command["operation"] == "move" and command["dayOffset"] == -1 and command["minuteOffset"] == 15
    finish(dict(rows=[{**row, "conflicts": ["Unavailable"]}]))
    expect(review).to_contain_text("Conflict: Unavailable")
    label("Batch action").select_option("open")
    expect(review).to_have_count(0)
    button("Preview batch").click()
    command = request("fn_calendar_batch")["command"]
    assert command["operation"] == "open" and command["dayOffset"] == 0 and command["minuteOffset"] == 0
    finish(dict(rows=[{**row, "id": "a", "afterPerson": None, "afterStart": MON, "afterEnd": ROWS[0]["ends_at"]}]))
    expect(review).to_contain_text("Open coverage")
    button("Stage reviewed batch").click()
    assert request("fn_calendar_batch")["command"] == command
    finish({**BOARD, "version": 3, "can_undo_batch": True, "rows": [shift("a", "Day desk", None, MON, change="revise"), *ROWS[1:]]})
    button("Publish week").click()
    assert request("fn_calendar_week_publish") == dict(draft_id="draft", expected_version=3)
    finish("draft")
    page.wait_for_function("() => window.published === 1")
    expect(button("New shift")).to_be_enabled()
    button("New shift").click()
    expect(page.get_by_role("heading", name="New shift")).to_be_focused()
    button("Close editor").click()
    expect(button("New shift")).to_be_focused()
    page.evaluate("() => {window.board = {...window.board, stale:true}}")
    button("Reload saved draft").click()
    expect(button("Restart draft")).to_be_enabled()
    expect(button("Select full week (3)")).to_be_disabled()
    overflow = page.evaluate("""() => [...document.querySelectorAll('main *')].filter(el => el.getBoundingClientRect().right > innerWidth+1)
      .map(el => [el.tagName,el.closest('label')?.textContent?.slice(0,50),el.getBoundingClientRect().right,
        el.parentElement?.getBoundingClientRect().right,getComputedStyle(el).boxSizing]).slice(0,8)""")
    assert not overflow, overflow
    assert not errors, errors
    context.close()
    print(f"PASS {'touch' if mobile else 'desktop keyboard'}: selection, conflict retention, facets, all four batch actions, "
          "review, stage retry, cross-week review, undo, publish, single editing and stale draft.")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="atlas-batch-ui-") as work, sync_playwright() as pw:
        directory = Path(work)
        bundle(directory)
        browser = pw.chromium.launch(channel="chrome", headless=True, args=["--disable-background-networking"])
        verify(browser, directory, False)
        verify(browser, directory, True)
        browser.close()

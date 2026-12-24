import re

from playwright.sync_api import expect


def button(scope, name):
    return scope.get_by_role("button", name=name, exact=True)


def tab(scope, name):
    return scope.get_by_role("tab", name=re.compile("^" + re.escape(name) + "$", re.I))


def goto_calendar(page, day="Monday, December 14, 2026"):
    planner = tab(page, "Planner")
    expect(planner).to_have_attribute("aria-selected", "true")
    day_button = page.get_by_role("button", name=re.compile(re.escape(day)))
    day_button.click()
    planner.focus()
    page.keyboard.press("ArrowDown")
    expect(tab(page, "Calendar")).to_be_focused()
    expect(day_button).to_have_attribute("aria-pressed", "true")
    expect(page.get_by_role("region", name="Scheduler week")).to_have_count(0)
    expect(page.get_by_role("heading", name="Connect my calendar")).to_have_count(0)
    return day_button


def open_settings(page, mobile=False):
    opener = button(page, "Schedule settings")
    if mobile:
        opener.tap()
    else:
        opener.focus()
        page.keyboard.press("Enter")
    dialog = page.get_by_role("dialog", name="Schedule settings", exact=True)
    expect(dialog).to_be_visible()
    expect(tab(dialog, "My unavailability")).to_have_attribute("aria-selected", "true")
    expect(dialog.locator(":focus")).to_have_count(1)
    return dialog, opener


def close_settings(page, dialog, opener):
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    expect(opener).to_be_focused()


def calls(page, name):
    return page.evaluate("name => calendarFixture.trace.filter(c => c.name === name).map(c => c.args)", name)


def switch_viewer(page, viewer):
    assert not page.evaluate("calendarFixture.errors"), "Fixture contract failed before the account switch"
    page.goto("https://127.0.0.1/?viewer=" + viewer)


def ids(page):
    return [
        s["id"] for s in page.evaluate("calendarFixture.published()")
        if s["assignee_person_id"] == "10000000-0000-4000-8000-000000000001"
    ]


def snapshot(page, dialog):
    with page.expect_download() as downloading:
        button(dialog, "Download .ics").click()
    item = downloading.value
    assert item.suggested_filename == "atlas-shifts.ics"
    text = item.path().read_text()
    return re.findall(r"^UID:(.*?)@shifts\.atlas$", text, flags=re.M)


def connections(page, out):
    day = goto_calendar(page)
    agenda = page.get_by_role("region", name="Published agenda")
    expect(agenda.get_by_role("button")).to_have_count(1)
    expect(agenda.get_by_role("button")).to_contain_text("Morning respite")
    button(page, "Team schedule").click()
    expect(agenda.get_by_role("button")).to_have_count(2)
    button(page, "My schedule").click()
    dialog, opener = open_settings(page)
    expect(tab(dialog, "Team scheduling")).to_have_count(0)
    tab(dialog, "My unavailability").focus()
    page.keyboard.press("End")
    target = tab(dialog, "Calendar connections")
    expect(target).to_be_focused()
    page.keyboard.press("Enter")
    expect(target).to_have_attribute("aria-selected", "true")
    guide = dialog.get_by_role("region", name="Calendar app setup")
    chooser = guide.get_by_role("combobox", name="Which calendar do you use?")
    expect(chooser).to_have_value("")
    expect(button(dialog, "Copy private link")).to_have_count(0)
    if page.viewport_size["width"] >= 600:
        chooser.select_option(label="Google Calendar")
        dialog.screenshot(path=out / "calendar-connection-guide.png", animations="disabled")
    assert sorted(snapshot(page, dialog)) == sorted(ids(page))
    file_help = dialog.get_by_role("region", name="One-time download")
    file_help.locator("summary").click()
    expect(file_help).to_contain_text("atlas-shifts.ics")
    expect(file_help.get_by_role("link", name="Open Google’s file import page")).to_have_attribute(
        "href", "https://calendar.google.com/calendar/u/0/r/settings/export")
    expect(file_help).to_contain_text("Upload from file")
    file_help.locator("summary").click()
    button(dialog, "Create private link").click()
    address = dialog.get_by_role("textbox", name="Private calendar link")
    expect(address).to_have_value(re.compile("^https://fixture\\.invalid/"))
    old = address.input_value()
    copy = button(dialog, "Copy private link")
    page.evaluate("""Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {
      writeText: async text => { window.fixtureClipboard = text }
    }})""")
    copy.click()
    expect(dialog.get_by_role("status").filter(has_text="Link copied")).to_be_visible()
    assert page.evaluate("window.fixtureClipboard") == old
    page.evaluate("() => { navigator.clipboard.writeText = async () => { throw new Error('No clipboard permission') } }")
    copy.click()
    expect(address).to_be_focused()
    assert address.evaluate("el => el.selectionStart === 0 && el.selectionEnd === el.value.length")
    expect(dialog.get_by_role("status").filter(has_text="Command+C")).to_be_visible()

    def link(label, destination):
        item = guide.get_by_role("link", name=label, exact=True)
        expect(item).to_be_visible()
        expect(item).to_have_attribute("href", destination)
        if destination.startswith("https:"):
            expect(item).to_have_attribute("target", "_blank")
            expect(item).to_have_attribute("rel", re.compile("noreferrer"))

    chooser.select_option(label="Google Calendar")
    link("Open Google’s “From URL” page", "https://calendar.google.com/calendar/u/0/r/settings/addbyurl")
    expect(guide).to_contain_text("Other calendars")
    expect(guide).to_contain_text("3. Check one shift")
    paste_help = guide.locator("summary").filter(has_text="How do I paste the link?")
    paste_help.click()
    expect(guide.get_by_text("Command+V", exact=True)).to_be_visible()
    paste_help.click()
    chooser.select_option(label="Outlook")
    link("Open Outlook.com (personal)", "https://outlook.live.com/calendar/0/addcalendar")
    link("Open Outlook (work or school)", "https://outlook.office.com/calendar/addcalendar")
    expect(guide).to_contain_text("Subscribe from web")
    for app, manual in (("Apple Calendar on iPhone or iPad", "Add Subscription Calendar"),
                        ("Apple Calendar on Mac", "New Calendar Subscription"),
                        ("Another calendar app", "From URL")):
        chooser.select_option(label=app)
        link("Open in my calendar app", old.replace("https:", "webcal:", 1))
        expect(guide).to_contain_text(manual)
        for item in dialog.locator('a[href^="https:"]').all():
            assert old.split("key=")[-1] not in item.get_attribute("href")
        assert guide.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    manage = dialog.locator("summary").filter(has_text="Replace or stop my link")
    tab(dialog, "My unavailability").click()
    target.click()
    expect(address).to_have_count(0)
    expect(dialog.get_by_text("If your calendar is working", exact=False)).to_be_visible()
    chooser.select_option(label="Apple Calendar on Mac")
    expect(guide.get_by_role("link", name="Open in my calendar app")).to_have_count(0)
    manage.click()
    button(dialog, "Replace private link").click()
    expect(address).not_to_have_value(old)
    expect(address).to_have_value(re.compile("^https://fixture\\.invalid/"))
    link("Open in my calendar app", address.input_value().replace("https:", "webcal:", 1))
    assert sorted(snapshot(page, dialog)) == sorted(ids(page)), "Snapshot is not exactly personal published holdings"
    if not button(dialog, "Stop private link").is_visible():
        manage.click()
    button(dialog, "Stop private link").click()
    expect(button(dialog, "Create private link")).to_be_enabled()
    expect(address).to_have_count(0)
    expect(guide.get_by_role("link", name="Open in my calendar app")).to_have_count(0)
    close_settings(page, dialog, opener)
    expect(day).to_have_attribute("aria-pressed", "true")
    button(page, "day").click()
    button(page, "next day").click()
    expect(agenda.get_by_role("button")).to_have_count(0)
    button(page, "previous day").click()
    expect(agenda.get_by_role("button")).to_have_count(1)
    button(page, "month").click()
    button(page, "next month").click()
    expect(page.get_by_role("button", name=re.compile("January 14, 2027"))).to_have_attribute("aria-pressed", "true")
    button(page, "previous month").click()
    expect(day).to_have_attribute("aria-pressed", "true")
    tab(page, "Planner").click()
    shortcut = button(page, "set unavailability")
    shortcut.press("Enter")
    expect(tab(dialog, "My unavailability")).to_have_attribute("aria-selected", "true")
    expect(dialog.get_by_role("combobox", name=re.compile("Saved sets"))).to_be_visible()
    close_settings(page, dialog, shortcut)
    shortcut.press("Enter")
    button(dialog, "close").press("Enter")
    expect(dialog).to_have_count(0)
    expect(shortcut).to_be_focused()
    expect(day).to_have_attribute("aria-pressed", "true")


def excluded(page, _):
    expect(tab(page, "Planner")).to_have_attribute("aria-selected", "true")
    expect(tab(page, "Calendar")).to_have_count(0)
    tab(page, "Planner").focus()
    page.keyboard.press("ArrowDown")
    expect(tab(page, "My shifts")).to_be_focused()
    expect(button(page, "Schedule settings")).to_have_count(0)


def scheduler_shortcut(page, mobile=False):
    opener = page.get_by_role("button", name=re.compile(r"manage shifts", re.I))
    if mobile:
        opener.tap()
    else:
        opener.focus()
        page.keyboard.press("Enter")
    dialog = page.get_by_role("dialog", name="Schedule settings", exact=True)
    for section in ("My unavailability", "Team scheduling", "Requests & updates", "Calendar connections"):
        expect(tab(dialog, section)).to_be_visible()
    expect(tab(dialog, "Team scheduling")).to_have_attribute("aria-selected", "true")
    return dialog, dialog.get_by_role("region", name="Scheduler week"), opener


def publish_single(page, _):
    goto_calendar(page, "Friday, December 18, 2026")
    dialog, _ = open_settings(page)
    tab(dialog, "Team scheduling").click()
    dialog.get_by_text("Single-shift publication", exact=True).click()
    button(dialog, "Open single-shift publisher").click()
    expect(dialog).to_have_count(0)
    expect(page.get_by_label("starts", exact=True)).to_have_value("2026-12-18T09:00")
    expect(page.get_by_label("ends", exact=True)).to_have_value("2026-12-18T13:00")
    page.get_by_label("label", exact=True).fill("Friday relief")
    page.get_by_label("note", exact=True).fill("Use the south entrance")
    button(page, "publish").click()
    button(page, "Team schedule").click()
    expect(page.get_by_role("region", name="Published agenda")).to_contain_text("Friday relief")
    assert calls(page, "fn_shift_publish")[-1]["slot_note"] == "Use the south entrance"
    assert not calls(page, "fn_calendar_week_publish")


def preview_batch(board, n):
    button(board, "Preview batch").click()
    review = board.get_by_role("region", name="Before and after")
    expect(review.get_by_role("heading")).to_be_focused()
    expect(review.get_by_role("listitem")).to_have_count(n)
    return review


def time_off(page, _):
    goto_calendar(page)
    dialog, _ = open_settings(page, mobile=True)
    updates = tab(dialog, "Requests & updates")
    updates.tap()
    dialog.get_by_label("From", exact=True).fill("2026-12-18")
    dialog.get_by_label("Through (included)", exact=True).fill("2026-12-19")
    note = "Travel with family"
    dialog.get_by_role("textbox", name=re.compile("Private note")).fill(note)
    button(dialog, "Request time off").tap()
    history = dialog.get_by_role("region", name="My time-off requests")
    expect(history).to_contain_text("Pending")
    expect(history).to_contain_text("Afternoon warm line")
    expect(history).to_contain_text(note)
    expect(dialog.get_by_role("region", name="Scheduler attention", exact=True)).to_have_count(0)
    switch_viewer(page, "scheduler")
    dialog, _, _ = scheduler_shortcut(page, mobile=True)
    tab(dialog, "Requests & updates").tap()
    queue = dialog.get_by_role("region", name="Scheduler attention", exact=True)
    expect(queue).to_contain_text("No availability changes need attention")
    expect(queue).to_contain_text("Pending decision")
    expect(queue).not_to_contain_text(note)
    button(queue, "Approve time off").tap()
    expect(queue).to_contain_text("Approved")
    expect(button(queue, "Approve time off")).to_have_count(0)
    switch_viewer(page, "employee")
    goto_calendar(page, "Friday, December 18, 2026")
    expect(page.get_by_role("region", name="Published agenda")).to_contain_text("Still assigned · needs coverage")
    dialog, opener = open_settings(page, mobile=True)
    tab(dialog, "Requests & updates").tap()
    expect(history).to_contain_text("New decision")
    button(history, "Mark as read").tap()
    expect(history).to_contain_text("Approved")
    expect(history).not_to_contain_text("New decision")
    close_settings(page, dialog, opener)


def batch(page, _):
    dialog, board, opener = scheduler_shortcut(page, mobile=True)
    day = board.get_by_role("combobox", name="Board day", exact=True)
    day.select_option("2026-12-14")
    board.get_by_role("combobox", name="Roster location", exact=True).select_option("South")
    pick = board.get_by_role("button", name="Select all visible (1)")
    pick.tap()
    expect(board.get_by_role("heading", name="Selected shifts (1)")).to_be_visible()
    board.get_by_role("combobox", name="Roster location", exact=True).select_option("North")
    selection = board.get_by_role("region", name="Shift selection")
    expect(selection.get_by_role("listitem").first).to_contain_text("Morning respite")
    original = page.evaluate("calendarFixture.published()")
    action = board.get_by_role("combobox", name="Batch action", exact=True)
    action.select_option("copy")
    board.get_by_label("Copy to week containing").fill("2026-12-28")
    review = preview_batch(board, 1)
    expect(review).to_contain_text("Morning respite")
    assert calls(page, "fn_calendar_batch")[-1]["command"]["dayOffset"] == 14
    stage = button(review, "Stage reviewed batch")
    stage.tap()
    undo = button(board, "Undo last batch")
    expect(undo).to_be_enabled()
    assert page.evaluate("calendarFixture.published()") == original
    undo.tap()
    expect(undo).to_have_count(0)
    expect(button(board, "Publish week")).to_be_disabled()
    button(board, "Clear filters").tap()
    board.get_by_role("button", name=re.compile("^Select full week")).tap()
    expect(board.get_by_role("heading", name="Selected shifts (5)")).to_be_visible()
    button(board, "Clear selection").tap()
    board.get_by_role("checkbox", name=re.compile("^Select Morning respite,")).tap()
    action.select_option("move")
    board.get_by_label("Move by days", exact=True).fill("8")
    board.get_by_label("Move by minutes", exact=True).fill("45")
    review = preview_batch(board, 1)
    expect(review.get_by_role("listitem")).to_contain_text(re.compile("After:.*9:45", re.I))
    action.select_option("open")
    expect(review).to_have_count(0)
    review = preview_batch(board, 1)
    expect(review).to_contain_text(re.compile(r"After:.*Open coverage"))
    assert page.evaluate("calendarFixture.published()") == original
    close_settings(page, dialog, opener)


def drawing(page, dialog):
    track = dialog.locator('[data-day-track="2026-12-14"]')
    track.scroll_into_view_if_needed()
    box = track.bounding_box()
    x = lambda minutes: box["x"] + box["width"] * minutes / 1440
    y = box["y"] + 10
    page.mouse.move(x(482), y)
    page.mouse.down()
    page.mouse.move(x(720), y, steps=8)
    page.mouse.up()
    bar = track.locator("[data-block]")
    expect(bar).to_have_text(re.compile("8a-12p"))

    def drag_segment(el, minute_offset):
        bounds = el.bounding_box()
        px, py = bounds["x"] + bounds["width"]/2, bounds["y"] + bounds["height"]/2
        page.mouse.move(px, py)
        page.mouse.down()
        page.mouse.move(px + minute_offset * box["width"]/1440, py, steps=5)
        page.mouse.up()

    drag_segment(bar.locator('[data-edge="end"]'), 30)
    expect(bar).to_have_text(re.compile("8a-12:30p"))
    drag_segment(bar.locator('[data-edge="start"]'), 30)
    expect(bar).to_have_text(re.compile("8:30a-12:30p"))
    drag_segment(bar, -30)
    expect(bar).to_have_text(re.compile("8a-12p"))
    check = dialog.get_by_role("checkbox", name="Copy to Wednesday")
    check.focus()
    page.keyboard.press("Space")
    expect(check).to_be_checked()
    button(dialog, "Copy block").press("Enter")
    expect(dialog.locator('[data-day-track="2026-12-16"] [data-block]')).to_have_text(re.compile("8a-12p"))


def walkthrough(page, _):
    mobile = page.viewport_size["width"] < 600
    day = goto_calendar(page)
    dialog, opener = open_settings(page, mobile)
    button(dialog, "Add new set").click()
    dialog.get_by_label("Private set name", exact=True).fill("Winter practicum")
    dialog.get_by_role("combobox", name="Repeat", exact=True).select_option("weekly")
    dialog.get_by_label(re.compile("^Until")).fill("2026-12-28")
    if mobile:
        button(dialog, "Add block").tap()
        dialog.get_by_label("Start time", exact=True).fill("08:00")
        dialog.get_by_label("End time", exact=True).fill("12:00")
        dialog.get_by_label("Copy to Wednesday").tap()
        button(dialog, "Copy block").tap()
    else:
        drawing(page, dialog)
    impact = dialog.get_by_role("list", name="Overlapping published shifts")
    expect(impact.get_by_role("listitem")).to_have_count(3)
    for label in ("Morning respite", "Peer check-ins", "Following Monday respite"):
        expect(impact).to_contain_text(label)
    expect(dialog.get_by_label("Preview through (inclusive)")).to_have_value("2026-12-28")
    before = sorted(ids(page))
    save = button(dialog, "Save set")
    if mobile:
        save.tap()
    else:
        save.press("Enter")
    expect(impact.get_by_role("button", name="Open shift · offer or swap")).to_have_count(3)
    saved = calls(page, "fn_calendar_save_availability")
    assert len(saved) == 1
    assert saved[0]["blocks"] == [
        {"local_date": f"2026-12-{day}", "start_minute": 480, "end_minute": 720, "all_day": False}
        for day in (14, 16)
    ] and saved[0]["until_date"] == "2026-12-28" and saved[0]["repeats_weekly"]
    close_settings(page, dialog, opener)
    expect(day).to_have_attribute("aria-pressed", "true")
    expect(page.get_by_role("region", name="Published agenda")).to_contain_text("Still assigned · needs coverage")
    switch_viewer(page, "scheduler")
    dialog, board, opener = scheduler_shortcut(page, mobile)
    tab(dialog, "Requests & updates").click()
    queue = dialog.get_by_role("region", name="Scheduler attention", exact=True)
    expect(queue).to_contain_text("Alex Rivers")
    expect(queue).to_contain_text("No time-off requests")
    expect(queue).not_to_contain_text("Winter practicum")
    button(queue, "Open 2 shifts in week of 2026-12-13").click()
    selected = board.get_by_role("region", name="Shift selection")
    expect(selected.get_by_role("heading", name="Selected shifts (2)")).to_be_focused()
    if mobile:
        expect(board.get_by_role("combobox", name="Board day", exact=True)).to_be_visible()
    else:
        expect(board.get_by_role("table").get_by_role("columnheader")).to_have_count(8)
    board.get_by_role("combobox", name="Roster group", exact=True).select_option("Relief")
    expect(selected).to_contain_text("Conflict:")
    expect(selected).to_contain_text("Peer check-ins")
    board.get_by_role("combobox", name="Batch action", exact=True).select_option("assign")
    assignee = board.get_by_role("combobox", name="Eligible for every selected shift")
    assignee.select_option(label="Alex Rivers")
    review = preview_batch(board, 2)
    expect(button(review, "Stage reviewed batch")).to_be_disabled()
    assignee.select_option(label="Blair Chen")
    review = preview_batch(board, 2)
    expect(review.get_by_text(re.compile("After:.*Blair Chen"))).to_have_count(2)
    button(review, "Stage reviewed batch").click()
    expect(button(board, "Publish week")).to_be_enabled()
    batches = calls(page, "fn_calendar_batch")
    assert batches[-2]["command"] == batches[-1]["command"] and not batches[-2]["stage"] and batches[-1]["stage"]
    switch_viewer(page, "employee")
    goto_calendar(page)
    agenda = page.get_by_role("region", name="Published agenda")
    expect(agenda).to_contain_text("Morning respite")
    dialog, opener = open_settings(page)
    tab(dialog, "Calendar connections").click()
    assert sorted(snapshot(page, dialog)) == before
    switch_viewer(page, "scheduler")
    dialog, board, opener = scheduler_shortcut(page, mobile)
    publish = button(board, "Publish week")
    if mobile:
        publish.tap()
    else:
        publish.press("Enter")
    expect(button(board, "Publish week")).to_be_disabled()
    assert len(calls(page, "fn_calendar_week_publish")) == 1
    close_settings(page, dialog, opener)
    switch_viewer(page, "employee")
    goto_calendar(page)
    expect(agenda).to_contain_text("Unavailable")
    expect(agenda.get_by_role("button")).to_have_count(0)
    dialog, opener = open_settings(page)
    tab(dialog, "Calendar connections").click()
    after = snapshot(page, dialog)
    assert sorted(after) == [s for s in before if not s.endswith(("010", "011"))], after


def visual(page, out):
    goto_calendar(page)
    dialog, _ = open_settings(page)
    name = "Winter classes & family time"
    dialog.get_by_role("combobox", name=re.compile("Saved sets")).select_option(label=name)
    expect(dialog.get_by_label("Private set name", exact=True)).to_have_value(name)
    tracks = dialog.locator("[data-day-track]")
    expect(tracks).to_have_count(7)
    starts_ends = [(8, 12), (17, 21), (8, 12), (17, 21), (13, 16), (0, 24), (10, 13)]
    for i, (start, end) in enumerate(starts_ends):
        track = tracks.nth(i)
        bar = track.locator("[data-block]")
        expect(bar).to_have_count(1)
        expect(bar).to_have_css("background-color", "rgb(255, 255, 255)")
        expect(bar).to_have_css("color", "rgb(0, 0, 0)")
        t, b = track.bounding_box(), bar.bounding_box()
        assert abs(b["x"] - (t["x"] + t["width"] * start/24)) < 2, (i, start, t, b)
        assert abs(b["width"] - t["width"] * (end-start)/24) < 2, (i, end, t, b)
    expect(dialog.locator("[data-held-shift]")).to_have_count(3)
    expect(dialog.get_by_role("list", name="Overlapping published shifts").get_by_role("listitem")).to_have_count(4)
    for track in tracks.all():
        expect(track).to_be_in_viewport(ratio=0.99)
    for i in (0, 2):
        row = tracks.nth(i)
        assert row.locator("[data-held-shift]").bounding_box()["y"] > row.locator("[data-block]").bounding_box()["y"]
    target = out / "seven-day-timeline.png"
    dialog.screenshot(path=out / "schedule-settings.png", animations="disabled")
    box, sunday = dialog.bounding_box(), tracks.last.bounding_box()
    box["height"] = sunday["y"] + sunday["height"] - box["y"] + 4
    page.screenshot(path=target, clip=box, animations="disabled")
    print("Seven-day timeline:", target, flush=True)


def clock_changes(page, _):
    goto_calendar(page)
    dialog, _ = open_settings(page)
    button(dialog, "Add new set").click()
    dialog.get_by_label("Set time zone").fill("America/New_York")
    week = dialog.get_by_label("Week containing")
    for day, match in (("2027-03-14", "2a-3a: skipped"), ("2027-11-07", "1a-2a: repeated")):
        week.fill(day)
        expect(dialog.get_by_text(re.compile("Sunday " + re.escape(match)))).to_be_visible()
        expect(dialog.locator(f'[data-day-track="{day}"]').get_by_title(re.compile(re.escape(match)))).to_be_visible()
    assert not calls(page, "fn_calendar_save_availability")


def mobile_editor(page, _):
    day = goto_calendar(page, "Friday, December 18, 2026")
    dialog, opener = open_settings(page, mobile=True)
    expect(dialog.locator("[data-day-track]").first).to_be_hidden()
    button(dialog, "Add new set").tap()
    dialog.get_by_label("Private set name", exact=True).fill("Friday family care")
    dialog.get_by_label("From", exact=True).fill("2026-12-17")
    day_picker = dialog.get_by_role("combobox", name="Day to edit")
    day_picker.select_option("2026-12-18")
    button(dialog, "Add block").tap()
    start = dialog.get_by_label("Start time", exact=True)
    end = dialog.get_by_label("End time", exact=True)
    start.fill("13:27")
    end.fill("06:09")
    expect(button(dialog, "Save set")).to_be_disabled()
    dialog.get_by_role("checkbox", name="Ends next day").tap()
    expect(dialog.get_by_text("Edit Friday block", exact=False)).to_contain_text("1:27p-6:09a +1d")
    for field in (start, end, day_picker):
        bounds = field.bounding_box()
        assert bounds["x"] >= 0 and bounds["x"] + bounds["width"] <= page.viewport_size["width"] + 1
    page.keyboard.press("Escape")
    expect(button(dialog, "Keep editing")).to_be_focused()
    button(dialog, "Keep editing").tap()
    expect(start).to_have_value("13:27")
    button(dialog, "Save set").tap()
    impact = dialog.get_by_role("list", name="Overlapping published shifts")
    expect(impact.get_by_role("button", name="Open shift · offer or swap")).to_have_count(1)
    args = calls(page, "fn_calendar_save_availability")[-1]
    assert args["effective_from"] == "2026-12-17"
    assert args["blocks"] == [{"local_date": "2026-12-18", "start_minute": 807, "end_minute": 1809, "all_day": False}]
    close_settings(page, dialog, opener)
    expect(day).to_have_attribute("aria-pressed", "true")
    agenda = page.get_by_role("region", name="Published agenda")
    expect(agenda).to_contain_text("Still assigned · needs coverage")
    dialog, opener = open_settings(page, mobile=True)
    dialog.get_by_role("combobox", name=re.compile("Saved sets")).select_option(label="Friday family care")
    expect(dialog.get_by_label("From", exact=True)).to_have_value("2026-12-17")
    dialog.get_by_role("combobox", name="Find a block in this set").select_option("0")
    expect(start).to_have_value("13:27")
    expect(end).to_have_value("06:09")
    button(dialog, "Delete set").tap()
    button(dialog, "Confirm delete").tap()
    expect(dialog.get_by_text("Set deleted.", exact=False)).to_be_visible()
    legacy = dialog.locator("details").filter(has_text="One-off windows and held shifts")
    legacy.locator("summary").tap()
    row = legacy.get_by_role("listitem").filter(has_text="Early appointment")
    button(row, "Edit").tap()
    legacy.get_by_label("note", exact=True).fill("Updated private appointment")
    button(legacy, "Save window").tap()
    expect(legacy.get_by_role("listitem")).to_contain_text("Updated private appointment")
    args = calls(page, "fn_calendar_update_one_off")[-1]
    assert (args["window_starts"], args["window_ends"]) == ("2026-12-17T05:11:37Z", "2026-12-17T06:12:49Z")
    close_settings(page, dialog, opener)
    expect(agenda).to_contain_text("Afternoon warm line")
    expect(agenda).not_to_contain_text("Still assigned · needs coverage")


def availability_on_call(page, _):
    mobile = page.viewport_size["width"] < 600
    goto_calendar(page)
    agenda = page.get_by_role("region", name="Published agenda")
    expect(agenda).not_to_contain_text("Available")
    expect(agenda).not_to_contain_text("Blocked")
    for view in ("month", "week", "day"):
        button(page, "month").click()
        page.get_by_role("button", name=re.compile("Tuesday, December 15, 2026")).click()
        button(page, view).click()
        expect(agenda).to_contain_text("Available")
        expect(agenda).to_contain_text("12a-5p, 9p-12a")
        expect(agenda).to_contain_text("5p-9p")
        expect(page.get_by_text("12a-5p, 9p-12a").first).to_be_visible()
        if view != "day":
            expect(page.get_by_role("button", name=re.compile("Tuesday, December 15, 2026")).first).to_have_attribute(
                "aria-label", re.compile("available 12a-5p, 9p-12a"))
        button(page, "month").click()
        page.get_by_role("button", name=re.compile("Saturday, December 19, 2026")).click()
        button(page, view).click()
        expect(agenda).to_contain_text("Blocked")
        expect(agenda).not_to_contain_text("Available")
    button(page, "month").click()
    page.get_by_role("button", name=re.compile("Tuesday, December 15, 2026")).click()
    hide = button(page, "Unavailability")
    expect(hide).to_have_attribute("aria-pressed", "true")
    if mobile:
        hide.tap()
    else:
        hide.click()
    expect(hide).to_have_attribute("aria-pressed", "false")
    expect(agenda).to_contain_text("Available")
    expect(agenda).to_contain_text("12a-5p, 9p-12a")
    expect(agenda).not_to_contain_text("5p-9p")
    expect(agenda).not_to_contain_text("Unavailable")
    expect(page.get_by_role("button", name=re.compile("Tuesday, December 15, 2026")).first).to_have_attribute(
        "aria-label", re.compile("available 12a-5p, 9p-12a"))
    expect(page.get_by_role("button", name=re.compile("Tuesday, December 15, 2026")).first).not_to_have_attribute(
        "aria-label", re.compile("unavailable"))
    if mobile:
        hide.tap()
    else:
        hide.click()
    expect(hide).to_have_attribute("aria-pressed", "true")
    expect(agenda).to_contain_text("5p-9p")
    button(page, "month").click()
    button(page, "Team schedule").click()
    page.get_by_role("button", name=re.compile("Tuesday, December 15, 2026")).click()
    expect(agenda).not_to_contain_text("Available")
    expect(agenda).not_to_contain_text("12a-5p")
    button(page, "My schedule").click()
    page.get_by_role("button", name=re.compile("Sunday, December 20, 2026")).click()
    expect(agenda).to_contain_text("Sunday respite")
    expect(agenda).to_contain_text("on call")
    expect(agenda.get_by_role("button")).to_have_count(1)
    button(page, "Team schedule").click()
    agenda.get_by_role("button", name=re.compile("Sunday warm line")).click()
    claim = button(page, "Claim on-call")
    if mobile:
        claim.tap()
    else:
        claim.click()
    expect(page.get_by_role("heading", name="Sunday warm line")).to_have_count(0)
    assert calls(page, "fn_shift_on_call_claim")[-1]["target_slot_id"].endswith("017")
    button(page, "My schedule").click()
    expect(agenda.get_by_role("button")).to_have_count(2)
    switch_viewer(page, "scheduler")
    goto_calendar(page)
    button(page, "month").click()
    page.get_by_role("button", name=re.compile("Sunday, December 20, 2026")).click()
    agenda = page.get_by_role("region", name="Published agenda")
    agenda.get_by_role("button", name=re.compile("Sunday respite")).click()
    page.get_by_label("On-call backup").select_option(label="Chris Moss")
    button(page, "Save on-call").click()
    assert calls(page, "fn_shift_on_call_assign")[-1]["target_person_id"].endswith("003")
    tab(page, "Planner").click()
    dialog, board, opener = scheduler_shortcut(page, mobile)
    board.get_by_role("button", name=re.compile("Sunday warm line")).click()
    expect(dialog.get_by_label("On-call backup")).to_be_visible()
    dialog.get_by_label("On-call backup").select_option(label="Chris Moss")
    button(dialog, "Save to draft").click()
    expect(board).to_contain_text("on call · Chris Moss")
    close_settings(page, dialog, opener)


def add_event(page, _):
    mobile = page.viewport_size["width"] < 600
    goto_calendar(page)
    agenda = page.get_by_role("region", name="Published agenda")
    add = button(page, "Add event")
    if mobile:
        add.tap()
    else:
        add.click()
    page.get_by_label("title").fill("Call the pharmacy")
    save = button(page, "Save event")
    if mobile:
        save.tap()
    else:
        save.click()
    expect(agenda).to_contain_text("Call the pharmacy")
    expect(agenda).to_contain_text("task")
    assert calls(page, "fn_calendar_save_block")[-1]["block_kind"] == "task"
    add = button(page, "Add event")
    if mobile:
        add.tap()
    else:
        add.click()
    page.get_by_label("kind").select_option("meeting")
    page.get_by_label("title").fill("Team huddle")
    page.get_by_label("Meet link").fill("https://meet.google.com/atlas-test")
    save = button(page, "Save event")
    if mobile:
        save.tap()
    else:
        save.click()
    expect(agenda).to_contain_text("Team huddle")
    agenda.get_by_role("button", name=re.compile("Team huddle")).click()
    expect(page.get_by_role("link", name="Join Meet")).to_have_attribute("href", "https://meet.google.com/atlas-test")
    button(page, "close").click()
    add = button(page, "Add event")
    if mobile:
        add.tap()
    else:
        add.click()
    page.get_by_label("kind").select_option("shift")
    button(page, "Continue").click()
    expect(page.get_by_role("heading", name="source a stay")).to_be_visible()


CASES = {
    "timeline": (1600, 1220, "employee&example=1", visual),
    "clock-changes": (1440, 980, "employee", clock_changes),
    "employee-to-publish": (1440, 1040, "employee", walkthrough),
    "employee-to-publish-touch": (375, 812, "employee", walkthrough),
    "single-publish": (1440, 980, "scheduler", publish_single),
    "availability-touch": (320, 740, "employee", mobile_editor),
    "connections": (1440, 980, "employee", connections),
    "connections-touch": (320, 740, "employee", connections),
    "time-off-touch": (375, 812, "employee", time_off),
    "batch-touch": (375, 812, "scheduler", batch),
    "ineligible": (320, 740, "ineligible", excluded),
    "availability-on-call": (1440, 1040, "employee", availability_on_call),
    "availability-on-call-touch": (375, 812, "employee", availability_on_call),
    "add-event": (1440, 1040, "employee", add_event),
    "add-event-touch": (375, 812, "employee", add_event),
}

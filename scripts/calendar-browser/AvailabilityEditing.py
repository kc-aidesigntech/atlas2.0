"""Exercise timeline gestures and the exact-time alternative against the offline notebook fixture."""
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import expect

sys.dont_write_bytecode = True
from walkthrough import button, calls, goto_calendar, open_settings


def new_editor(page, mobile=False):
    goto_calendar(page)
    dialog, _ = open_settings(page, mobile)
    editor = dialog.get_by_role("region", name="My unavailability editor")
    button(editor, "Add new set").click()
    editor.get_by_label("Private set name").fill("Classes")
    editor.get_by_role("combobox", name="Repeat", exact=True).select_option("weekly")
    editor.get_by_label("Until (inclusive").fill("2027-01-31")
    return editor


def drag(page, track, start, end, end_track=None):
    track.scroll_into_view_if_needed()
    a = track.bounding_box()
    b = end_track.bounding_box() if end_track else a
    page.mouse.move(a["x"] + a["width"] * start / 1440, a["y"] + 12)
    page.mouse.down()
    page.mouse.move(b["x"] + b["width"] * end / 1440, b["y"] + 12, steps=7)
    page.mouse.up()


def desktop(page, _):
    editor = new_editor(page)
    mon = editor.locator('[data-day-track="2026-12-14"]')
    tue = editor.locator('[data-day-track="2026-12-15"]')
    expect(editor.locator("[data-day-track]")).to_have_count(7)
    expect(mon.locator("[data-held-shift]")).to_have_text("Assigned · Morning respite")
    mon.scroll_into_view_if_needed()
    bounds = mon.bounding_box()
    page.mouse.move(bounds["x"] + bounds["width"]/8, bounds["y"] + 12)
    page.mouse.down()
    expect(mon.locator("[data-block]")).to_have_count(1)
    page.keyboard.press("Escape")
    page.mouse.up()
    expect(mon.locator("[data-block]")).to_have_count(0)
    expect(button(page, "Keep editing")).to_have_count(0)
    drag(page, mon, 480.3, 720)
    start = editor.get_by_label("Start time", exact=True)
    end = editor.get_by_label("End time", exact=True)
    expect(start).to_have_value("08:00")
    expect(end).to_have_value("12:00")
    drag(page, mon, 482, 466)
    expect(start).to_have_value("07:45")
    drag(page, mon, 718, 734)
    expect(end).to_have_value("12:15")
    drag(page, mon, 540, 540, tue)
    expect(editor.get_by_label("First date of this block")).to_have_value("2026-12-15")
    drag(page, tue, 540, 540, mon)
    expect(editor.get_by_label("First date of this block")).to_have_value("2026-12-14")
    start.fill("08:00")
    end.fill("12:00")
    editor.get_by_label("Copy to Wednesday").check()
    button(editor, "Copy block").click()
    matches = editor.get_by_role("list", name="Overlapping published shifts")
    expect(matches.get_by_role("listitem")).to_have_count(3)
    expect(matches).to_contain_text("Following Monday respite")
    through = editor.get_by_label("Preview through")
    through.fill("2026-12-01")
    expect(button(editor, "Save set")).to_be_disabled()
    expect(matches).to_have_count(0)
    through.fill("2026-12-20")
    expect(matches.get_by_role("listitem")).to_have_count(2)
    button(editor, "Use set dates for preview").click()
    expect(matches.get_by_role("listitem")).to_have_count(3)
    button(editor, "Save set").click()
    expect(matches.get_by_role("button", name="Open shift · offer or swap")).to_have_count(3)
    writes = calls(page, "fn_calendar_save_availability")
    assert len(writes) == 1
    assert [(b["local_date"], b["start_minute"], b["end_minute"]) for b in writes[0]["blocks"]] == [
        ("2026-12-14", 480, 720), ("2026-12-16", 480, 720)]
    assert writes[0]["until_date"] == "2027-01-31" and writes[0]["repeats_weekly"]
    editor.get_by_label("Find a block in this set").select_option("0")
    button(editor, "Remove block").click()
    expect(matches.get_by_role("listitem")).to_have_count(1)
    expect(matches).to_contain_text("Peer check-ins")
    button(editor, "Cancel").click()
    expect(matches.get_by_role("listitem")).to_have_count(3)
    next_week = matches.get_by_role("listitem").filter(has_text="Following Monday respite")
    button(next_week, "Open shift · offer or swap").click()
    expect(page.get_by_role("dialog", name="Schedule settings")).to_have_count(0)
    expect(button(page, "Propose swap")).to_be_visible()
    expect(button(page, "offer up")).to_be_visible()


def phone(page, _):
    editor = new_editor(page, mobile=True)
    expect(editor.locator("[data-day-track]").first).to_be_hidden()
    editor.get_by_label("Day to edit").select_option("2026-12-16")
    add = button(editor, "Add block")
    add.tap()
    start = editor.get_by_label("Start time", exact=True)
    end = editor.get_by_label("End time", exact=True)
    start.fill("23:17")
    editor.get_by_label("Ends next day").check()
    end.fill("01:43")
    editor.get_by_label("Day to edit").select_option("2026-12-17")
    expect(editor.get_by_role("button", name="11:17p-1:43a +1d · 2h 26m · from previous day")).to_be_visible()
    editor.get_by_label("Week containing").fill("2026-12-30")
    add.focus()
    page.keyboard.press("Enter")
    start.fill("12:03")
    end.fill("13:49")
    button(editor, "Save set").tap()
    expect(button(editor, "Save set")).to_be_disabled()
    expect(editor.get_by_text("Set saved.", exact=False)).to_be_visible()
    blocks = calls(page, "fn_calendar_save_availability")[-1]["blocks"]
    assert [(b["local_date"], b["start_minute"], b["end_minute"]) for b in blocks] == [
        ("2026-12-16", 1397, 1543), ("2026-12-30", 723, 829)]
    assert calls(page, "fn_calendar_save_availability")[-1]["effective_from"] == "2026-12-14"
    page.keyboard.press("Escape")
    expect(page.get_by_role("dialog", name="Schedule settings")).to_have_count(0)
    dialog, _ = open_settings(page, mobile=True)
    editor = dialog.get_by_role("region", name="My unavailability editor")
    editor.get_by_label("Saved sets").select_option(label="Classes")
    expect(editor.get_by_label("From", exact=True)).to_have_value("2026-12-14")
    editor.get_by_label("Private set name").fill("Renamed")
    button(editor, "Save set").tap()
    expect(editor.get_by_text("Set saved.", exact=False)).to_be_visible()
    assert calls(page, "fn_calendar_save_availability")[-1]["blocks"] == blocks


CASES = {
    "availability-gestures": (1440, 980, "employee", desktop),
    "availability-phone": (390, 844, "employee", phone),
}

if __name__ == "__main__":
    sys.exit(subprocess.call([sys.executable, str(Path(__file__).with_name("run.py")), *(sys.argv[1:] or CASES)]))

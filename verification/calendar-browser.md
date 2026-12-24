# Offline calendar browser verification

Run from the repository root:

```sh
python3 scripts/calendar-browser/run.py
```

The runner builds `ShiftPlannerNotebook` inside the wallet frame, using the application’s styles, authentication provider, dialogs, data repositories and calendar exporter. Only the Supabase client is replaced. Each scenario gets a fresh offline browser context. Switching fixture identities within a scenario preserves the synthetic schedule, private drafts and requests in that tab’s session storage.

## Prerequisites and output

Use the repository’s installed Node dependencies, Python 3.9 or later, the Python Playwright package and a local Chrome installation. On a fresh checkout, provision the dependencies once with `npm ci` and `python3 -m pip install -r scripts/calendar-browser/requirements.txt` in a Python virtual environment. For Playwright-managed Chromium instead of Chrome, install its browser binary before disconnecting, then run with `BROWSER_CHANNEL=''`. The test command itself neither downloads dependencies nor starts a server.

The runner serves compiled assets from a temporary directory on disk. Unexpected browser requests, unknown fixture calls, browser exceptions and failed assertions make it exit nonzero. No Atlas connection settings, accounts, credentials or provider subscription are used.

- `.tmp/calendar-browser/seven-day-timeline.png` is a screenshot cropped from the dialog header through Sunday: a private named set, seven populated rows, and three held shifts on a separate layer. The `timeline` case checks each bar’s horizontal position and duration, checks that all seven rows fit, and also writes the full dialog to `schedule-settings.png`.
- `.tmp/calendar-browser/result.json` records a full run. A targeted run writes `result-<case names>.json`. A failing case also writes its screenshot and accessibility tree when the page is available.
- To rerun only a scenario, pass its name, for example `python3 scripts/calendar-browser/run.py employee-to-publish`. `--help` lists the case names.

## What the browser checks

- **Employee to scheduler to publication.** On desktop, draw Monday 8a-12p, resize both edges, move the bar and copy it to Wednesday using the keyboard. The phone walkthrough creates the same set with the day editor. In both, preview three named overlaps (including next Monday), then save. The scheduler opens two of those shifts from attention, retains their warnings under a roster filter, sees a conflicting assignment blocked and stages a reassignment. The employee’s published agenda and downloaded personal calendar stay unchanged until publication. After one publish, the reassigned shifts disappear from that employee’s agenda and snapshot; unaffected event identities remain.
- **Touch and exact times.** On a 320-pixel viewport, tap to add a Friday block, enter 1:27p-6:09a the next day, retain the edit across a dismissal attempt, and reopen it with its separate effective start date intact. Deleting the constraint clears the coverage warning without removing the shift. Updating only a legacy window’s note preserves its original seconds. Additional desktop/phone cases cover cross-row drag, overnight continuation, copying weekdays, narrowing the preview, cancel, rename and opening the affected shift’s offer/swap actions.
- **Batch operations.** On a 375-pixel viewport, select the filtered day or full week; preview a cross-week copy, stage it privately, undo it, preview a date/time move, then switch to open coverage. Changing the action invalidates the previous review. On desktop, attention preselects the affected shifts on a seven-day staff table.
- **Immediate publication.** Open the single-shift publisher from Team scheduling on a selected Friday. Check its dates, publish an open shift with a note, and verify it appears in the published agenda without invoking week publication.
- **Time off and privacy.** An employee requests dated leave with a private note. The scheduler sees the pending request but not the note; the separate availability list stays empty. Approval notifies the employee, who can acknowledge the decision. In the ordinary availability walkthrough, the scheduler sees the change and its shifts but not the set name, and no time-off request is created.
- **Navigation, focus and time zones.** Calendar day/week/month, the Planner shortcuts and the labeled settings dialog run inside the actual notebook. Tests check the selected date, keyboard navigation, focus on entry and return to the opener, missing scheduler controls for employees, and the missing Calendar tab for an ineligible viewer. In a browser set to Coordinated Universal Time (UTC), New York’s skipped and repeated hours appear on the appropriate Sunday of the selected week.
- **Add event.** `add-event` and `add-event-touch` file a timed task and a meeting with a Meet link on My schedule, then open the source-a-stay form from the shift kind.
- **Availability and on-call.** `availability-on-call` and `availability-on-call-touch` open My schedule on month, week, and day. A partly blocked Tuesday prints open hours and blocked hours; Saturday prints **Blocked**; a fully open Monday adds no availability label. Team schedule does not invert that unavailability. Sunday shows a seeded on-call backup, the employee claims an open on-call seat, and the scheduler assigns a backup from shift detail and from the week editor. Pressing **Unavailability** hides blocked hours and Unavailable agenda rows while the open hours stay visible.
- **Calendar connections.** `connections` and `connections-touch` exercise the staff guide on desktop and a 320-pixel phone. Download a snapshot before making a link. Create a synthetic link, copy it, then block clipboard access and check that the address is selected for manual copying. Choose Google, both Apple device guides, Outlook and another calendar app. Check the setup destinations, the manual steps and the native app link. Public web links must not contain the private address. After leaving the tab, the address stays hidden; replacement updates the native link and stopping removes it. Parse the downloaded `.ics` to compare its events with the employee’s published shifts.

The fixture returns deterministic responses; it does not prove database authorization, transaction isolation, live subscription refresh, or behavior on physical phones. For enforcement, retry, concurrency and feed behavior against the actual migrations, use [calendar database verification](calendar-local.md).

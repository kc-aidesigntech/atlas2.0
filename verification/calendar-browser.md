# Calendar notebook browser release checks

These checks exercise `ShiftPlannerNotebook` under My Wallet. Use the actual notebook, dialogs, `WorkspaceFrame`, workspace section gutters, and `src/index.css`. A full-width Calendar component alone does not reproduce the phone layout: at a 320-pixel viewport, the draft board has only about 155 pixels of usable width.

## Local setup

Use synthetic accounts and shifts. Give a scheduler an offered shift, give a second staff member a different shift on the same day, and leave one open. Include a blocked interval. Use a fresh browser context for each case. The recorded run built the current components with Vite and replaced only the authentication and database client with in-memory responses. The browser served build assets from disk in offline mode; it did not contact Atlas or a calendar provider.

The steps below are the reusable checklist. On a working copy with the ignored local harness present, run these commands from the repository root with Python Playwright and Chrome already installed. The harness is not part of a fresh checkout.

```sh
node .tmp/calendar-browser-harness/build.mjs
python3 .tmp/calendar-browser-harness/smoke.py
```

## What to check

1. **Entry and keyboard navigation.** Start on Planner and select a day other than today. Focus the Planner tab and press Arrow Down. Focus, selected tab, and panel name should all change to Calendar without changing the date. For an eligible coordinator, the next tab is Offers, not My shifts. An eligible staff member retains My shifts; a viewer without calendar eligibility skips Calendar entirely.
2. **Date and schedule scope.** Step forward and back in day, week, and month, including across a month boundary. Switching to Planner and back preserves the date and view. Team schedule includes the held and open shifts. My schedule includes only the viewer's held shifts (including an offer awaiting a taker) and shows their blocked time. Neither personal view nor the non-scheduler's team view shows a draft board.
3. **Draft board.** At 1440 pixels, verify the staff table has seven day columns plus Staff. At both 375 and 320 pixels, use the Board day selector; switching days updates the listed shifts and agenda. Open an existing shift, close it, and verify focus returns to its opener. Open New shift and verify its start date matches the selected day.
4. **Phone fit.** At both narrow widths, inspect all three view buttons, including Day, and the inputs and selects in both New shift and Revise shift. Their bounds must fit the notebook panel, not just the viewport; hidden overflow can conceal a failure without a page scrollbar. Open Set availability with All day unchecked. Both complete time values must be readable, including minutes and the day period when using a twelve-hour clock. A passing form submission or an input's outer bounds alone do not verify this.
5. **Personal calendar connection.** Open Connect my calendar and bring **Open Google Calendar** into view. Inspect its resolved Uniform Resource Locator (URL) without following it. It must equal `https://calendar.google.com/calendar/u/0/r/settings/addbyurl`, with no subscription address, token, or query string attached. Create a fixture private link, close and reopen setup, and verify only its existence is shown. Replace/revoke it; switch fixture identities and confirm a previously displayed address disappears. Download the local `.ics` snapshot and confirm it contains only the current viewer's held shift.
6. **Availability.** Check that the selected date initializes the editor. Enter a start of 22:00 and end of 06:00: save should fail until Ends the next day is checked. Save a weekly set with a through date and an additional all-day block. Reopen, revise, and delete it. Check the saved values, not just the confirmation message.

## Recorded result

On December 18, 2026, Chrome 159.0.8154.108 and Playwright 1.60.0 passed the checklist without injected styles. The scheduler ran at 1440, 375, and 320 pixels; the eligible staff and ineligible cases ran at 375 and 320 respectively. In the narrow scheduler cases, the panel's scroll width equaled its client width with both draft editors open individually. The native availability value measured 76.9 pixels, with 160.2 pixels visible at 375 and 105.2 at 320. No unexpected requests or browser exceptions were observed.

This verifies the rendered Google setup destination, not Google sign-in, subscription acceptance, or refresh timing. For database enforcement and feed lifecycle checks, see [Calendar database verification](calendar-local.md).

# Personal work calendars

## Use the planner book
In **My Wallet**, open the **Calendar** tab immediately after **Planner**. The two tabs keep the same selected date. Choose **My schedule** for your held shifts and blocked time, or **Team schedule** for the published roster you can see. Select a shift to open the existing coverage actions.

Open **Schedule settings → My unavailability**, or **Set unavailability** from Planner. For example, to block two mornings for a class, name a set, choose when it starts, draw Monday 8 am–noon, and copy the block to Wednesday. Choose weekly and a through date if the class ends this term. The timeline shows your published shifts separately from the times you are editing. You can enter exact times without dragging, select a whole day, and edit overnight blocks. Times follow the set’s time zone. The set name is private.

Review the date range and affected assignments before saving. Saving unavailable time takes effect without approval. **It does not release a shift**: you still hold a conflicting assignment until coverage changes. Open the shift to offer it or propose a swap. For a dated absence that needs a decision, use **Requests & updates** instead.

Schedulers use **Schedule settings → Team scheduling**. Select individual shifts, the visible selection, or the week; preview a copy, date/time move, reassignment, or return to open coverage. Saving a draft does not change anyone’s published calendar. Resolve conflicts, review the affected people and dates, then publish. A moved shift keeps its calendar identity; a copy is a new shift. Staff can open **Offers** for assignment updates and coverage requests.

To publish just one new shift immediately, open **Single-shift publication** under **Team scheduling**. The form starts on the selected day, accepts a note, and does not publish the private draft.

## Staff setup
**1. Copy your link.** In Atlas, open **My Wallet → Calendar → Schedule settings → Calendar connections**. Choose **Create private link**, then **Copy private link**. Keep Atlas open. If copying is blocked, select the link and press **Ctrl+C** (**Command+C** on a Mac), or touch and hold it and choose **Copy**. This private web address, also called a Uniform Resource Locator (URL), starts with `https://` (Hypertext Transfer Protocol Secure, or HTTPS). Anyone with it can read your published shifts. Paste it only into the app where you want them.

**2. Choose your calendar.** Use the **Which calendar do you use?** menu in Atlas, or follow the matching steps here:

- **Google Calendar:** On a computer, open [Google’s From URL page](https://calendar.google.com/calendar/u/0/r/settings/addbyurl). Sign in to the account you want. If you land on your calendar, go to **Other calendars → + → From URL**. Paste your link in **URL of calendar**, leave the public option unchecked, and click **Add calendar**. Check the new entry under **Other calendars**. The phone app can display the calendar afterward but cannot add it. [Google’s instructions](https://support.google.com/calendar/answer/37100?hl=en).
- **Apple Calendar on iPhone or iPad:** Choose **Open in my calendar app** in Atlas. If nothing opens, open **Calendar → Calendars → Add Calendar → Add Subscription Calendar** and paste the link. Tap **Find** (or **Subscribe**), name it **Atlas shifts**, and tap **Done** or **Add**. Choose **iCloud** to see it on other devices using the same Apple account. Check **Atlas shifts** under **Calendars**. [Apple’s instructions](https://support.apple.com/en-us/102301).
- **Apple Calendar on Mac:** Choose **Open in my calendar app**, or open **Calendar → File → New Calendar Subscription** and paste the link. Click **Subscribe**, name it **Atlas shifts**, and click **OK**. Choose **iCloud** under **Location** to see it on your other Apple devices. Look in the calendar list.
- **Outlook:** Open **Add calendar** for your [personal Outlook.com account](https://outlook.live.com/calendar/0/addcalendar) or [work or school account](https://outlook.office.com/calendar/addcalendar). Sign in. If the add window doesn’t open, choose **Calendar → Add calendar**. Select **Subscribe from web** and paste the link. Name it **Atlas shifts**, click **Import**, then **Save** if asked. Make sure the calendar is checked. [Microsoft’s instructions](https://support.microsoft.com/en-us/office/import-or-subscribe-to-a-calendar-in-outlook-com-or-outlook-on-the-web-cff1429c-5af6-41ec-a5b4-74f2c278e98c).
- **Another app:** Open **Add calendar** and look for **Subscribe** or **From URL**. Paste the link and save. If the app only imports files, use the one-time copy below.

**3. Check one shift.** Open **My Wallet → Calendar → My schedule**. Compare the day and time of one published shift you hold with that day in your app. No shifts assigned? An empty calendar is normal. Change shifts in Atlas, not in the calendar app. An offered shift stays on your calendar until someone takes it. Apps choose when to refresh and may take a day or more; use Atlas for the latest time.

**Already connected or lost the link?** A working calendar needs no new link. Atlas shows the address only when it is created. If you saved it, reuse it. Otherwise open **Replace or stop my link → Replace private link**. Remove the old calendar in each app and add the new link. **Stop private link** prevents future updates without creating a new address. Neither action erases copies an app already downloaded.

**Only want a file?** Choose **Download .ics**. Look in **Downloads** for `atlas-shifts.ics`. In [Google’s file import page](https://calendar.google.com/calendar/u/0/r/settings/export), select the file, choose a calendar and click **Import**. In either Outlook page above, choose **Add calendar → Upload from file → Browse**. On a Mac, choose **Calendar → File → Import**. Pick the file and destination calendar. You do not need a private link. Import the file only once: it includes all the published shifts you hold at download time, does not update, and importing it again can create duplicates.

## Test in Google Calendar from Admin Settings
On a publicly reachable deployment, open **Admin controls → Settings → Live Google Calendar subscription test** as a system administrator. It is off by default. This switch publishes one synthetic event for this deployment; it does not enable or disable anyone's personal calendar.

1. Turn the switch on, choose **Copy public test address**, then **Open Google Calendar**. In the Google desktop web app, add the address using **From URL**.
2. Look for **Atlas Google Calendar test event** at the time shown in Settings. Once it matches, choose **I saw this revision in Google Calendar**.
3. Choose **Revise sample**. The same event moves forward one hour and confirmation clears. After Google's next refresh, check that it moved rather than duplicating, then confirm the new revision.
4. Turn testing off and unsubscribe the sample in Google. The retired address stops serving events; enabling again creates a fresh address. This is separate from cached copies already held by the provider.

Switching on or fetching a feed does **not** prove Google rendered it. Confirmation records a human observation. No Google account credentials, developer keys, or staff shifts are used by the test feed. For repeatable offline verification the local client and database checks below remain available with the switch off.

## Endpoint and deployment
Apply the calendar migrations in order through `20261219020000_calendar_set_start.sql` before releasing the updated workspace. For a new feed deployment, deploy the `personal-calendar` Edge Function using `supabase functions deploy personal-calendar --project-ref <project-ref>`. The scheduling workspace does not require a new provider credential or feed address. These are release steps, not prerequisites for running the local tests. The function-specific `verify_jwt = false` in `supabase/config.toml` permits calendar clients to fetch without an Atlas JSON Web Token (JWT); it does not change other functions or anonymous database grants.

Atlas production has `personal-calendar` version 1 deployed. The six deployed files matched the locally tested files. A live read with an unissued link returned an empty 404 response with `Cache-Control: private, no-store, max-age=0`; a `POST` to the same calendar path returned 405 with `Allow: GET, HEAD`. These checks did not use a staff link or confirm that any provider had displayed a shift.

The public address is `<VITE_SUPABASE_URL>/functions/v1/personal-calendar/atlas-shifts.ics?key=<private-token>`. The web app uses its existing HTTPS project address and publishable key. The Edge Function uses the platform’s `SUPABASE_URL` plus `SUPABASE_SECRET_KEYS.default` (or legacy `SUPABASE_SERVICE_ROLE_KEY`); neither private service credential belongs in the browser. The `atlas` schema must be exposed to the Supabase Data Application Programming Interface (API), as it is for the planner. Label addresses by function name in telemetry. Never record the full address, request query, credential headers, or calendar contents in application logs, analytics, screenshots or support tickets. Gateway/provider access logs are separate: omit or redact the query there and restrict access to any retained logs.

`GET` and `HEAD` require HTTPS, either directly or terminated by the hosted gateway with `X-Forwarded-Proto: https`. The function does not redirect an insecure request containing a secret. The browser generates a random 256-bit token, sending only a Secure Hash Algorithm 256-bit (SHA-256) digest to the authenticated management calls. Creation, replacement and revocation commit against the current link generation. An account switch or closing the section discards the displayed address. A stale operation prompts a status reload instead of overwriting another window’s link.

Every fetch checks the digest, issuing account, active staff identity and current schedule permissions. Only the server role can call `atlas.fn_read_calendar_feed`; browser sessions use the owner-only `fn_my_calendar_link`, `fn_set_my_calendar_link`, `fn_revoke_my_calendar_link` and `fn_my_calendar_snapshot` calls. Both feed and snapshot use the same published-slot projection. Each event contains a fixed shift-kind summary, start/end in Coordinated Universal Time (UTC), a stable unique identifier (UID) and revision metadata. Clients display times in their selected zone. Edits preserve the UID; offering, reclaiming or editing private notes does not create a new event.

## Planner fails to load
If Calendar reports `fn_calendar_planner_load` missing from the schema cache (404) and the wallet’s `shift_slots` count fails (400), check the database behind the **same project address as the browser**. These requests read the schedule database, not the subscription Edge Function. Run this read-only check:

```sql
select to_regprocedure('atlas.fn_calendar_planner_load(timestamptz,timestamptz)') as planner,
       exists (select from information_schema.columns where table_schema = 'atlas'
         and table_name = 'shift_slots' and column_name = 'completed_at') as has_completed_at,
       exists (select from information_schema.columns where table_schema = 'atlas'
         and table_name = 'shift_slots' and column_name = 'cancelled_at') as has_cancelled_at;
```

`NULL, false, false` means the project lacks the calendar reader and both columns used by the wallet count. Reloading the cache cannot create them. Check which calendar migrations are installed, then apply the missing ones in order. The first takes exclusive locks on both roster tables and replaces the old writable respite table with a read-only compatibility view. If the check instead returns a function and both columns, verify the `atlas` schema, named arguments and caller grants before reloading the PostgREST schema cache. After the repair, open **My Wallet → Calendar** as eligible staff and confirm the agenda loads and the open respite count request succeeds, even when its count is zero.

If the personal-calendar migration stops with `42501: permission denied to set parameter "request.jwt.claims"`, it is an older copy. Use the corrected `20261218240000_personal_calendar.sql`: it checks the link owner’s account and schedule permissions without changing the caller’s identity. Retry the rolled-back migration, then continue with the remaining migrations in order. No change to database privileges is needed.

On December 19, 2026 (UTC), all nine calendar migrations were confirmed in the live project. All five existing shift slots remained. Signed-in requests to both the planner and the wallet count returned 200; the open respite count was zero.

## Diagnosing a refresh
- **An app is stale but the link works:** check the provider’s polling interval, make sure the calendar was subscribed rather than imported, and check the display time zone. Direct reads return `text/calendar` with `Cache-Control: private, no-store`; provider-side cached copies may remain.
- **404:** the private link may be incorrect, revoked, replaced or no longer eligible. The response intentionally does not distinguish these cases. Also check secure transport and the exact function path. Do not send the link to support.
- **404 with `NOT_FOUND: Requested function was not found`:** the gateway cannot find `personal-calendar` in that project. This is different from the deployed function’s empty 404 response to an invalid link. Check the project’s function list and the deployment step above. Replacing a staff link cannot install the function; the one-time download does not use it.
- **401 from the gateway before the function runs:** confirm that only `functions.personal-calendar` has `verify_jwt = false` in the deployed configuration. Do not disable gateway authentication globally.
- **503:** check the service credential, the exposed `atlas` schema, and migration/grant deployment. The function never substitutes an empty calendar for a database failure. A successful empty calendar means the owner has access but holds no matching shifts.

## Local release checks
From the repository root, install the locked dependencies and run the calendar tests with Node 22 or newer. The feed suite exercises the handler and parses the renderer’s output with `ical.js`.

```sh
npm ci
npm run test:calendar
```

For the [database lifecycle checks](../../verification/calendar-local.md), run `npm run test:calendar:database` with PostgreSQL 15+ server tools installed. For the [desktop and touch notebook walkthroughs](../../verification/calendar-browser.md), run `npm run test:calendar:browser` with Python Playwright and Chrome installed. Neither suite needs a hosted connection.

### Real calendar client result — December 18, 2026
Khal 0.13.0 imported an `.ics` file from the Atlas renderer into a disposable calendar configured for `America/Los_Angeles`. On March 14, 2027, it listed **Respite shift 01:30–03:30** across the spring clock change (one elapsed hour) and **Warm-line shift 11:00–12:00**. The imported respite event retained the Atlas UID.

Vdirsyncer 0.20.0 fetched those same bytes from a certificate-verified, loopback-only HTTPS feed into a second calendar. After the fixture extended the respite shift and removed the warm-line shift, another sync made khal list **one Respite shift, 01:30–04:30**, and **no warm-line shift**. The imported snapshot still listed both original shifts. Vdirsyncer assigns its own storage identifiers, so this refresh check compares the actual calendar entries, not its internal identifiers.

Reproduce with Node, `uv` and OpenSSL:

```sh
uv run --no-project --script scripts/test-calendar-feed-client.py
```

The calendar clients use temporary configurations, stores and a generated certificate. Only synthetic events are served, on `127.0.0.1`. This verifies a real client’s import and manual refresh; it does not verify a hosted gateway, Google Calendar, Apple Calendar, Outlook or any provider’s polling interval.

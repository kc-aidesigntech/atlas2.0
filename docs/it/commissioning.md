# Commission an Atlas environment

The public referral page is `/`; the workspace is `/app`. A partner can test the standalone survey without first populating an entire caseload, but saving a survey still requires a configured database and a signed-in user. There is no separate public-write commissioning mode.

## Database and identity

1. Establish the [database baseline and migration history](../../supabase/README.md). On an existing Atlas project, review and apply the pending versions in order. On a new project, restore a matching baseline first; the earliest grants in this repository assume tables already exist.
2. Verify that the Data Application Programming Interface (API) exposes `atlas`, with the grants and Row-Level Security (RLS) policies used by the app. Check the site's reference data and partner/station records. The [commissioning appendix](../HOW_TO_COMMISSION_SYSTEM.md) distinguishes reference data from optional samples.
3. Configure the [Auth providers, callbacks and identity bridge](./auth-and-identity.md). Set the operator's tier or partner assignment and the relationship they need. The default Candidate assignment alone does not grant access to a caseload or a partner site.

## Web app

1. Install the root dependencies with `npm ci`. Copy [the environment template](../../env.template) to `.env.local` for development or set the corresponding build environment on the deployed app.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for the same project. Do not put secret or service-role credentials in `VITE_*`. Set `VITE_ENABLE_SINGLEPANE_SUPABASE_BOOTSTRAP=true` **in development** to test the signed-in flow. The [client](../../src/lib/supabaseClient.ts) enables bootstrap for production builds regardless of the flag; the [route gate](../../src/RootApp.jsx) also requires valid Supabase configuration.
3. Start the development server with `npm run dev`. At `http://localhost:5173`, verify `/` while signed out, then sign in at `/app`. Check `/z-code-surveys#service-capacity` with a partner identity; `/service-capacity-survey` redirects there for older links. Save a draft and reopen it in a fresh session. Test enrollee and supervisor reads with the corresponding assigned staff accounts.
4. Match the web release to its database contracts for [private media, navigator records, case records and referral pickup](./security-model.md#writes-and-sensitive-reads). The hosted project recorded privacy versions `20261220194810` through `20261220200834` on 2026-12-20. An older client that reads a shared intake document, a raw encounter row, a shared profile record or a public photo address cannot use the private versions. Deploy the matching client from the same release as those migrations. After the referral migration, a signed-out submit uses the Remote Procedure Call (RPC) `fn_submit_public_referral`; restoring a public table insert is not a fallback. Case-record copies land only when a retained configuration key matches a current enrollee or enrollment identifier. Unmapped documents stay in private quarantine for custodian review. An unconfirmed legacy referral copy on a workstation stays until a coordinator confirms every exact record. Verify the [production gates](../production-go-live-hard-gates.md) and [per-site partner checklist](../partner-go-live-checklist.md) before live traffic. The database pilot roster and pilot Auth accounts are **different**: `atlas.fn_disable_pilot_roster()` deactivates the marked roster, not the logins.

## Optional integrations

- Optional processing uses the [`atlas-processor` Edge Function](../../supabase/functions/atlas-processor/) on the same project. Enable only the operations in use on both client and relay, configure allowed web origins, and assign the caller's [operation permission](../../supabase/functions/_shared/processorProtocol.ts). Upstream bearer credentials belong on the relay, not in Vite. See the [Model Context Protocol (MCP) runbook](./mcp-consumer.md) for the processor connection.
- [Pray Phone](./prayphone.md): warm-line entry and agent handoff. The optional `VITE_ATLAS_PRAYPHONE_URL` overrides the built-in agent origin.
- [Personal calendars](./calendar-subscriptions.md#endpoint-and-deployment): apply the schedule versions through `20261219020000_calendar_set_start.sql` for this client. New subscription installations also require the `personal-calendar` Edge Function on the same project; a working planner or calendar download does not verify that service.
- The optional AlayaCare broker uses the same processor relay, with its tenant and upstream credential on the server.

## Troubleshooting

A Scribe screen without a record button is the expected manual mode. For an intended processor deployment, inspect the **body-free** relay availability response and the caller's permission; never troubleshoot by posting encounter data directly to a processor. A successful availability check does not exercise the downstream service.

For missing relations, permissions, a survey that fails only on completion, browser storage errors or a stale calendar draft, use the [failure signatures and specific checks](../HOW_TO_COMMISSION_SYSTEM.md#failure-signatures). For a missing planner function, check the [planner catalog and schema cache](./calendar-subscriptions.md#planner-fails-to-load). For a feed that a provider no longer refreshes, use the [calendar refresh checks](./calendar-subscriptions.md#diagnosing-a-refresh).

If a profile appears in a restored roster but its picture is missing, restoring database rows alone did not recover the file bytes. Do not make the bucket public to test it. The [private-photo rollout checks](./profile-media.md#verification) distinguish origin authorization from a cached or downloaded copy.

## Evidence before handling live records

Run `python3 scripts/test-commission-evidence.py` for the [disposable rehearsal](./privacy-evidence-and-recovery.md#reproducible-local-rehearsal). On the target, run the [read-only preflight](../../verification/prod_commission_verify.sql), then retain sanitized synthetic allow/deny and private-media results for the deployed version. Identity/Security and Privacy attach workforce factor enforcement, access review, audit/redaction, approved clinical use and applicable vendor coverage. Operations separately records the target backup window, protected file backup and [provider restore drill](./privacy-evidence-and-recovery.md#provider-restore-drill--operator-only). Do not use records, bearer links or log bodies as proof in a general ticket.

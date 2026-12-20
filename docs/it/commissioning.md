# Commissioning Runbook (IT)

Bring Atlas from an empty Supabase project to a working app. For migration-by-migration detail and failure signatures, use the deep appendix [HOW_TO_COMMISSION_SYSTEM.md](../HOW_TO_COMMISSION_SYSTEM.md).

## Two valid targets

### Target A — Partner survey first (fastest)

Use when you need Z-code service-capacity save/load quickly.

- App route: `/service-capacity-survey`
- Does **not** require full single-pane runtime cutover
- Keep `VITE_ENABLE_SINGLEPANE_SUPABASE_BOOTSTRAP=false` until Target B is ready

### Target B — Full single-pane runtime

Use when `/` (or `/app`) must show navigator / partner / supervisor / administrator operational content from Supabase.

- Requires the full migration chain, runtime views/grants, identity bridge, and seeded reference data
- Set `VITE_ENABLE_SINGLEPANE_SUPABASE_BOOTSTRAP=true` only after runtime objects and identity exist

## Environment

Copy [`env.template`](../../env.template) to `.env` / `.env.local` (and to Heroku config for `atlas-simplified` when deploying).

Required for Supabase-connected paths:

```env
VITE_SUPABASE_URL=...
VITE_SUPABASE_PUBLISHABLE_KEY=...
SUPABASE_SECRET_KEY=...   # server / CLI commissioning only — never VITE_*
VITE_ENABLE_SINGLEPANE_SUPABASE_BOOTSTRAP=false
```

Optional integrations:

- Model Context Protocol (MCP): `VITE_ATLAS_MCP_BASE_URL`, `VITE_ATLAS_MCP_BEARER` — see [mcp-consumer.md](./mcp-consumer.md)
- Pray Phone warm line: `VITE_ATLAS_PRAYPHONE_URL` — see [prayphone.md](./prayphone.md)
- Maps: `VITE_GOOGLE_MAPS_API_KEY`
- AlayaCare broker (no client secrets in `VITE_*`): see `env.template`
- Personal shift calendars use the existing Supabase project address. Apply the schedule migrations through `20261219020000_calendar_set_start.sql` before releasing the corresponding web client; the last migration stores an unavailability set’s start date independently of its first block. New feed installations also need the `personal-calendar` Edge Function. **Admin controls → Settings** can enable an isolated [live Google Calendar test](./calendar-subscriptions.md#test-in-google-calendar-from-admin-settings) without publishing any staff data.

## Procedure (summary)

1. `npm install`
2. Configure environment as above
3. Apply `supabase/migrations/` in timestamp order (Supabase Command-Line Interface (CLI) `db push`, Studio, or team runner). Prefer the live folder over any archived copies.
4. Seed Z-code / capability reference data as needed ([Example_records.md](../Example_records.md), commissioning appendix)
5. Configure Auth providers and identity bridge — [auth-and-identity.md](./auth-and-identity.md)
6. For Target B: enable bootstrap flag, sign in, confirm shell loads without silent empty states
7. Run verification: `verification/prod_commission_verify.sql` (production-like) or `verification/pilot_verify.sql` (pilot only)
8. Before any real site: [production-go-live-hard-gates.md](../production-go-live-hard-gates.md). A system administrator then calls `atlas.fn_disable_pilot_roster()` so the mock tier positions and the three traditional pilot enrollees leave the active roster.

## Local app

```bash
npm run dev
```

- Public landing / referral: `http://localhost:5173/`
- Workspace (when commissioned): `http://localhost:5173/app`
- Standalone survey: `http://localhost:5173/service-capacity-survey`

## Common failure modes

| Symptom | Likely cause | First check |
|---------|--------------|-------------|
| Empty shell / placeholder | Target B not commissioned or bootstrap off | Migrations + `VITE_ENABLE_SINGLEPANE_SUPABASE_BOOTSTRAP` |
| Red permission banner | RLS deny (expected if identity/role missing) | `atlas.people` + role assignment |
| Survey save fails | Missing survey migrations / RPC grants | Commissioning appendix migration list |
| Inference / reflection fails | MCP down or bearer mismatch | [mcp-consumer.md](./mcp-consumer.md) |
| Calendar reports a missing planner function (404) and the wallet shift count fails (400) | The web client can be ahead of the live schedule schema | [Check the planner function and both shift columns on the browser’s project](./calendar-subscriptions.md#planner-fails-to-load) before reloading the schema cache. |
| Personal-calendar migration stops with `42501` on `request.jwt.claims` | An older migration tried to change request identity | Retry with the [corrected personal-calendar migration](./calendar-subscriptions.md#planner-fails-to-load); the hosted role does not need additional privileges. |
| Publication reports that the roster changed | A claim, edit, or another publication changed the source or destination schedule after the draft was prepared | Review the current published shifts and restart the stale draft before reapplying the changes. No partial batch was published. |
| Subscription fails or changes do not appear in a calendar app | Gateway configuration, an inactive link, a one-time import, or the provider's refresh interval | See [calendar refresh troubleshooting](./calendar-subscriptions.md#diagnosing-a-refresh). Never paste a private feed address into a support ticket. |
| Calendar link creation works, but its gateway returns `Requested function was not found` | The database can issue a link before the `personal-calendar` service is deployed | Check the function list on the same project, then follow [feed deployment and verification](./calendar-subscriptions.md#endpoint-and-deployment). Do not replace staff links to fix a missing service. |
| Profile photo save fails with `exceeded the quota` / `QuotaExceededError` on an `atlas2026.singlepane.*` key | Browser localStorage full from legacy data-URL avatar caches predating Storage-backed uploads | Current builds self-heal by pruning oversized `atlas2026.*` image caches and retrying; the localStorage copy is cache-only when Supabase is configured. Manual recovery: clear site data for the app origin. |
| `permission denied for table navigator_ipscc_encounter_submissions (42501)` while a profile appears signed in | Requests running as `anon` (no persisted Supabase auth session — can be a side effect of full localStorage blocking the `sb-*-auth-token` write) | Clear site data and sign in again; confirm `authenticated` grants via `information_schema.role_table_grants` |

## Related

- [supabase/README.md](../../supabase/README.md)
- [database.md](./database.md)
- [security.md](./security.md)

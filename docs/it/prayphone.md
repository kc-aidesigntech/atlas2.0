# Pray Phone warm line: access and configuration

Atlas authenticates staff and decides whether they may sit the warm line. The agent **receives** calls on `/agent` on `prayphone-server`; kiosk and phone-app users are callers. The conferencer and SignalWire media do not run inside the Atlas workspace.

## Who can answer

The authoritative Remote Procedure Call (RPC) is `atlas.fn_can_access_warmline_agent()`. For a signed-in user it checks `atlas.fn_has_permission('warmline_agent.access')`.

- **Seeded:** T2B Peer Resident, T3A Peer Navigator, T4 Supervisor and T4+ Coordinator. Other staff tiers need an allow exception. The `warmline_operator` designation and Admin Directory `featurePolicy` are not the access check.
- **Exceptions:** `atlas.fn_admin_set_warmline_access` accepts `allow`, `deny` or `clear`. In Admin Directory, turning the control off for a T4 Supervisor writes `deny`; turning it off for a T2B Peer Resident or T3A Peer Navigator writes `clear`. The supervisor roster uses `atlas.fn_supervisor_set_navigator_warmline_access` for people on that supervisor's open roster: enabling writes an allow; disabling clears the exception. **Clearing an exception is not a deny**: a person with a seeded grant can still answer. To verify the change, check the affected identity's live capability, not the toggle label.
- **Precedence:** the system administrator (`atlas.fn_is_system_admin()`) passes before exceptions. For everyone else an active deny wins over an allow or seeded grant. Legacy `administrator`, `supervisor` and `navigator` claims normalize to `t4plus`, `t4` and `t3a`; do not recreate the old roles. See [Residency tiers](../tiers.md).
- **Menus:** the tier navigation row must include **warm line** for that menu to appear; the header phone icon separately checks exposure and the live RPC. An allow on an unseeded tier is not a new navigation row. Partner navigation does not include **warm line**, and `partner` has no grant by default. [Fleet](fleet.md) has its own supervisor/coordinator check.

## Configure the two origins

The Atlas build defaults to `https://prayphone-68d333045316.herokuapp.com/agent`. Set `VITE_ATLAS_PRAYPHONE_URL` **to an origin**, not a session link, only to override it. Rebuild Atlas after changing a Vite setting. In particular, point test deployments at their test conferencer before exercising the phone.

On the `prayphone` app, configure the same Supabase project as Atlas:

| Setting | Used for |
|---|---|
| `NEXT_PUBLIC_ATLAS_SUPABASE_URL`, `NEXT_PUBLIC_ATLAS_SUPABASE_ANON_KEY` | Project address and public client key; fallbacks are `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. |
| `NEXT_PUBLIC_ATLAS_APP_ORIGIN` | Primary Atlas origin; the return control targets `/app` and the console uses the origin to notify its opener on answer. |
| `ATLAS_SUPABASE_SERVICE_ROLE_KEY` | Server only; `SUPABASE_SERVICE_ROLE_KEY` is the fallback. Used for the handoff exchange, device registry, call sessions and inbound ring writes. |
| `INGEST_TOKEN` | Server/device shared credential for the Pi process. Do not copy it to a public browser variable. `NEXT_PUBLIC_KIOSK_INGEST_TOKEN` is a legacy browser setting, **not required** for registered kiosk calls. |
| `SIGNALWIRE_SPACE_URL` or `SIGNALWIRE_SPACE_HOST`, `SIGNALWIRE_PROJECT_ID`, `SIGNALWIRE_TOKEN` | SignalWire room-token service; keep the project credential server-side. |
| `NEXT_PUBLIC_AGENT_SIP_AOR` or `NEXT_PUBLIC_SIP_AOR` | Destination address recorded for a normal kiosk call. The kiosk create requires both a caller address and a destination, even though no separate provider leg is dialed. |
| `MOBILE_PROXY_DEVICE_ID` | Registered mobile caller used when no device identifier is supplied; defaults to `prayphone-mobile-001`. |

Set `NEXT_PUBLIC_*` values before the conferencer build. If using a custom host, add it to the **prayphone** app, point its Domain Name System (DNS) canonical name record to that app's target, and allow the exact `/agent` return address in Supabase Authentication. Keep the primary Atlas origin on the Atlas app. Verify that staff authentication is configured; the conferencer has local-development behavior when it is absent. An ingest credential is not a substitute for configuring staff sign-in.

## Verify the handoff and a call

1. Use a commissioned test Peer Navigator with no deny. Confirm `atlas.fn_can_access_warmline_agent()` for that **signed-in identity** is true. Use a test partner with no exception as the negative case. Checking as a service role or previewing a partner layout does not test the partner identity.
2. Click the phone icon. [The Atlas handoff](../../src/features/atlas2026/singlepane/data-access/prayphoneSubapp.ts) calls `atlas.fn_create_prayphone_handoff()` and opens `/agent#atlas_handoff=<64 hex>`. The fragment is stripped before the console posts the single-use, 60-second code to `/api/atlas-handoff`. No access or refresh token belongs in the address, query string or support logs. A missing handoff opens plain `/agent`; direct email, Google and Apple sign-in still use the same capability check.
3. Have a caller lift a **test** kiosk handset and press `0`. Check that the waiting count rises, an enabled ring turns the icon red, and the [agent procedure](../prayphone/interaction-procedures.md) reaches joined media. Confirm hang-up returns that kiosk to its loop. A ringing icon alone proves neither camera nor audio.

For session-scoped kiosk and mobile keys, see the [call contract](../prayphone/system-design.md). For missing ring tables, audio assets, device rejection or room-token failures, use [troubleshooting](../prayphone/troubleshooting.md).

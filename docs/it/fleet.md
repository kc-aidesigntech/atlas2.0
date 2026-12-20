# Pray Phone fleet

Open **fleet** in Atlas or visit `/fleet` on the Atlas host. This screen is for device status, session reports and network settings; it does not answer calls.

## Access and hostname

`atlas.fn_can_manage_prayphone_fleet()` requires a signed-in system administrator, a normalized Supervisor/Coordinator claim, or an active `t4`/`t4plus` assignment. The legacy `supervisor` and `administrator` claims remain compatible. The separate `warmline_agent.access` permission does **not** grant fleet access: a Peer Navigator can answer a call without being able to configure its kiosk.

For a dedicated host, set `VITE_ATLAS_FLEET_HOSTNAME` to a hostname such as `fleet.example.org`, add that domain to the **Atlas** app, point its Domain Name System (DNS) canonical name record at the app's target, and allow the relevant authentication return addresses in Supabase. Rebuild so Vite embeds the setting. `/fleet` on the primary domain works without the extra hostname.

## Read a device or session

- **Devices:** both kiosk and mobile rows can appear. Atlas labels a device online if its `last_seen` is valid, not in the future, and no more than three minutes old. The Pi checks in about once a minute; accepted device logs also update `last_seen`. Atlas does not scan the local network. A registered row, the stored `status` string or a green header count is not evidence that a kiosk is online.
- **Sessions:** `hook_session` device logs link a session to a device through `call_session_id`. When no such log is available, Atlas uses a matching collection with a known device; otherwise the device is shown as unassigned. Keyword counts come from the collections. The session average includes closed sessions with a usable duration, not calls still open.
- **Caller address:** `signalwire_identity` is a caller address, not a password. When configured, `calls_as_device_id` uses another enabled device's address; it does not move a mobile caller into the kiosk queue. The seeded mobile alias is created only when the target kiosk row exists. See the [call contract](../prayphone/system-design.md).

## Set an address or Wi-Fi network

1. Select the phone under **Devices**. **Address** is for site records. Enter the network name, its Service Set Identifier (SSID), in **Wi-Fi username**; it is not a person's username.
2. Enter the new network name and passphrase and choose **save configuration**. Leave the password blank to keep the saved passphrase. To remove it, explicitly choose **clear saved password** and save.
3. Reload and verify the address and whether a password is saved. The staff read never returns the passphrase. The Pi retrieves a saved revision through `GET /api/device-config` using its ingest credential. It defers a network change during a call and tries it after the call ends. Check the `network_apply` device log; a failed network change is not retried on every heartbeat. Correct the settings and save a new revision to retry.

The write uses `atlas.fn_save_prayphone_device_config`; `atlas.fn_list_prayphone_device_network` returns the network name and password-present flag. Staff have no direct read of `atlas.prayphone_device_network`.

## Troubleshooting

- **No menu or access denied:** verify the actual signed-in identity and its fleet gate before changing warm-line settings. A default Peer Navigator should be denied even by a direct `/fleet` visit.
- **“Could not load the fleet”:** distinguish a failed capability read from an incomplete device/session/configuration read. Check the project used by the browser against the [fleet migration](../../supabase/migrations/20261004223000_prayphone_fleet_management.sql) and the [tier-aware gate](../../supabase/migrations/20261104190100_tier_admin_fastpath.sql).
- **Offline with power on:** inspect `last_seen` and the Pi check-in path. The conferencer's separate `/devices` page uses a five-minute window; the green number on the Atlas phone icon is waiting calls, not either online measure. Continue with the [operator diagnostics](../prayphone/troubleshooting.md).

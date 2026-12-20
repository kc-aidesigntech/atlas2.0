# Pray Phone operator troubleshooting

Start with the failed step. A recent heartbeat means the device reached the fleet service; it does not mean someone is calling. A queued call means a session was created; it does not mean either camera joined. Use the same environment for the kiosk, the conferencer and Atlas. Do not copy tokens, passphrases, handoff fragments or caller details into a support ticket.

## Device commissioning and logs

The [device installer](https://github.com/kc-aidesigntech/prayphone-device/blob/HEAD/docs/INSTALL_SCRIPT.md) owns the Pi packages, service user, camera bridge and timers. Use the site's host and operator login for Secure Shell (SSH); `/home/ppadmin/.ssh/prayphone_device_ota` is the repository's deployment key, not the laptop operator's login key.

On the Pi, use the device repository's installer from `/home/ppadmin/live/prayphone-device` (`./scripts/install_device.sh --existing-clone` for an existing clone). Confirm `DEVICE_ID`, `FLEET_API_BASE` and `INGEST_TOKEN` in the protected `config/.env` and `kiosk_app_url` in `config/config.json` point to the intended deployment. The registered device must be enabled. Do not print the service environment to collect diagnostics.

```sh
systemctl status prayphone.service prayphone-camera.service
journalctl -u prayphone.service -f
```

For the Heroku conferencer, `heroku logs --tail -a prayphone` shows router requests. Successful heartbeats need not produce an application log line.

## Phone stays offline

1. In Atlas **fleet**, check `last_seen`. An empty, future or more-than-three-minute-old value is not online. A registry row can exist before a heartbeat.
2. Look for `POST /api/upsert-device` at the configured conferencer about once a minute. If the router has no such line, check the device service, network and destination; silence in the application log alone is inconclusive.
3. If upserts or device-log posts return `401`, compare the Pi's ingest credential with the server configuration privately. Restart the Pi service after correcting its environment when no call is active. The browser's session call key and the agent's Atlas login are **not** replacements for the ingest credential.
4. For a failed Wi-Fi join, see the [fleet configuration procedure](../it/fleet.md). An active call postpones a change; `network_apply` distinguishes a join failure from a missing `nmcli`.

## Kiosk cannot place or finish a call

- **`403 Unknown device` on create:** check the device identifier in the `/kiosk/call` address, whether the requesting row and any `calls_as_device_id` target are enabled, and whether the conferencer's service connection can read them in the expected project. A failed registry read can give the same response as a missing row. Use [the server settings](../it/prayphone.md); do not add a staff password or token to the kiosk page.
- **`400 Missing fromAor/toAor`:** check the registered caller address and the conferencer's destination address setting. The usual warm line is a browser video room, but call creation still requires address strings.
- **`401` on `room-token` after create:** the registered-device create must return a `callKey` for that same session. The page uses `x-prayphone-call-key`; expiry or a conferencer process restart can invalidate it. Fix the configuration if needed and have the caller place a fresh call. Do not reuse a key from another call.
- **`502` from `room-token`:** check the server's SignalWire space, project and token settings. A good device check-in does not test the provider. **Joined but no picture:** confirm the operator allowed camera and microphone and did not join receive-only. The main pane waits for the opposite participant's video; an agent self-preview proves nothing about the Pi camera.
- **Call remains open after hang-up:** check whether the bridge received the created session (`POST /session`) and whether the page sees `receiver: on_hook`. The Pi also posts `end` for its session using the ingest credential. A waiting call can be rejected; an agent already in the room can choose **end call**. **Clear queue** is not a repair for a connected call.
- **Long call ends:** the Pi watchdog defaults to 3,600 seconds from the bridge receiving the session and logs `watchdog_timeout`; `0` disables only the device watchdog. Room tokens separately request removal of a member after 3,600 seconds. The caller's token requests room termination on leave; the agent's does not.

## Player, handset or camera

- An idle kiosk should play `LOOP.mp4` from `~/Videos/mp4s/` in full-screen Chromium on `http://127.0.0.1:8765/`. `mpv` can play the loop while Chromium or the display is unavailable. Seeing the loop alone does not test the bridge, the network or a live call.
- Key presses are published only while the handset is lifted. The default Broadcom (BCM) hook pins are counterintuitively named: `receiver_on_hook_bcm` (7) closed alone means **picked up**; `receiver_off_hook_bcm` (6) closed alone means **down**. Both open or both closed leave the latch unchanged. Hang-up confirms a stable reset for 80 milliseconds; a down handset with a subsequently reported active session also ends it. Check the `ignored; session latch is not set` message before attributing a silent key to the network. The [device wiring and keypad map](https://github.com/kc-aidesigntech/prayphone-device#keypad-and-hook-gpio-broadcom-bcm-numbers) is maintained with the hardware.
- **`/dev/video8` missing:** inspect `systemctl status prayphone-camera.service` and `journalctl -u prayphone-camera.service -n 80 --no-pager`. The installed service bridges the Pi camera to `/dev/video8`; `ppadmin` must be able to read it. Use the device repository's `scripts/test_camera.sh`. A missing camera explains a missing local picture, not a muted agent microphone.

## Header missing, silent or stuck

1. If there is no phone icon, verify the [signed-in identity's capability](../it/prayphone.md). If the console opens but asks for sign-in, distinguish an expired/absent handoff from a denied capability. Check that the two apps use the same project and return origins.
2. If the queue is populated but the icon never turns red, check the caller class, `atlas.prayphone_ring_sources.enabled` and the read of `atlas.prayphone_inbound_rings` including `caller_class`. A missing table/column in the schema cache is not a browser audio fault. Check the target project's [inbound ring](../../supabase/migrations/20261004200000_prayphone_inbound_rings.sql), [class](../../supabase/migrations/20261017180000_prayphone_inbound_ring_caller_class.sql) and [ring source](../../supabase/migrations/20261017193000_prayphone_ring_sources.sql) migrations. Heartbeats use a different table. A failed ring relay need not prevent the call from reaching the room.
3. **Red but silent:** click the Atlas tab, check browser sound/notification permissions and verify `/audio/ringtone.mp3` is playable. The pre-dev and build scripts copy `sounds/ringtone.mp3`; they fail if it is only a Git Large File Storage (LFS) pointer. Fetch the LFS object before building. For the documented Heroku LFS buildpack setup, the LFS buildpack precedes `heroku/nodejs` and uses `BUILDPACK_GIT_LFS_REPO`.
4. The icon-opened console does not ring over its Atlas opener. **Answer call** sends `prayphone-answered` back to that opener; the chime can stop before the icon clears. If it does not stop, check `NEXT_PUBLIC_ATLAS_APP_ORIGIN` and the configured conferencer origin. A still-red icon can also mean another enabled caller is waiting.

## Replace the idle loop or a clip

The source is `videos/` in **prayphone-device**. Atlas has no clip upload. See [device video management](https://github.com/kc-aidesigntech/prayphone-device/blob/HEAD/docs/VIDEO_MANAGEMENT.md) for staging and publishing on the configured channel.

1. Install Git LFS in the device checkout (`git lfs install`), place the required `LOOP.mp4` and any optional `1.mp4`–`9.mp4`, `star.mp4`, `hash.mp4` in `videos/`, and check `git lfs ls-files`. `*` indicates full file content is present locally; `-` means the working file is a pointer. Publish the change and its LFS objects to the channel tracked by the Pi.
2. The over-the-air (OTA) timer runs five minutes after boot and then hourly. It replaces the device checkout with the channel revision, so uncommitted changes there can be lost. It retries the LFS pull even on the same revision. The publisher leaves the live folder alone if the loop is missing or not a real video. With a valid loop, an absent optional source removes that live clip; a present but invalid optional source leaves its live copy alone.
3. A revision or live clip change restarts the kiosk services and can interrupt a call. To apply at a chosen idle time, use `sudo systemctl start prayphone-ota.service` on the Pi. The separate midnight-local reboot timer skips a recently booted device; a missed reboot is not replayed at every boot. Keep the timers intact when investigating a single failure.

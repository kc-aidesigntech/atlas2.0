# How Pray Phone connects a call

Atlas owns staff identity, the warm-line authorization decision, the phone icon and the fleet screen. The [conferencer](https://github.com/kc-aidesigntech/prayphone-server) owns `/agent`, `/kiosk/call`, `/mobile/call` and the SignalWire room. The [device](https://github.com/kc-aidesigntech/prayphone-device) owns the Raspberry Pi player, keypad, handset, camera bridge and check-in. The **agent** receives calls on `/agent`; the kiosk and phone app are **callers**.

## Agent: Atlas to the conferencer

1. The [Atlas handoff](../../src/features/atlas2026/singlepane/data-access/prayphoneSubapp.ts) calls `atlas.fn_create_prayphone_handoff()`. A signed-in, authorized account gets a single-use code valid for 60 seconds. Atlas navigates to `/agent#atlas_handoff=<64 hex>`. The fragment is **not** sent in the initial request. It contains neither an access token nor a refresh token.
2. `AgentAuthGate` removes the fragment before posting the code to `POST /api/atlas-handoff`. The server consumes it with its service credential and returns a sign-in hash for that same user. The browser verifies the hash with Supabase, then calls `atlas.fn_can_access_warmline_agent()` for the signed-in identity. Old links containing session tokens are ignored. A direct visit with no valid session offers Atlas email, Google or Apple sign-in.
3. Agent requests carry the Atlas access token in the `Authorization: Bearer` header. The configured server checks the user and the same warm-line capability. The console lists waiting calls, lets the agent choose one, and joins **one session at a time**. The four caller classes are queues, not four agent seats.

## Kiosk: local player to room

1. `prayphone.service` runs `src/kiosk2.py`. Chromium opens the loopback bridge at `http://127.0.0.1:8765/`; `src/player.html` plays `LOOP.mp4` and optional clips from `~/Videos/mp4s/`. Local playback needs no network. The handset must be up for keypad input. Only `0` leaves the idle player for a live call.
2. The browser loads `/kiosk/call` with the loopback `bridge`, `return=local`, the registered `deviceId` and, when available, `lastClip`. It opens the local camera and microphone and requests a session from `POST /api/signalwire/calls`. The requesting device and any caller-address alias must be registered and enabled. A successful device create returns the session identifier and a **session-specific** call key.
3. The page reports the session to the loopback bridge (`POST /session`). It uses `x-prayphone-call-key` for its session read, room token, commands and keyword events. The key is held by the conferencer process and expires after two hours. The kiosk page does not need an Atlas login, a SignalWire credential or a browser-embedded ingest secret. The **Pi service**, not the call page, uses `x-ingest-token` for device logs, check-ins, configuration and its own session end.
4. The page joins a SignalWire video room. The camera service supplies `/dev/video8`; handset audio is separate. The main pane crops the remote member's tile (`agent-…` for callers, `kiosk-…` for the agent); a local camera preview in the corner is not a remote feed. When both participants report joined, the session becomes `joined` and its ring is marked answered.
5. Replacing the handset leaves the page, ends this session and returns to the local player. The call page also observes a held `on_hook` state, not just a one-time key event. Pressing `0` again is **not** the hang-up control. The Pi watchdog starts when the bridge gets the session identifier and ends only that session after `kiosk_max_call_seconds` (default 3,600; `0` disables the device watchdog).

## Mobile caller

The phone keypad does not use the Pi bridge. `0` posts to `/api/signalwire/mobile-calls` with a registered mobile device and an optional Atlas bearer. The caller app passes the returned 60-second handoff to `/mobile/call`, not as a session token in the address bar. Its one-time exchange returns the room token and a call key; subsequent mobile session requests use `x-mobile-call-key`. Mobile joins with a `kiosk-…` room label so the agent sees the caller, not another agent.

The **requesting** row determines the class. A non-mobile kiosk is white; a mobile caller with no verified identity is anonymous (grey). A signed-in mobile caller with a matching `atlas.people` row is labelled enrollee (deep green); without a match the class is prospective (yellow). This lookup does not verify clinical enrollment. `calls_as_device_id` changes the stored caller address only. `signalwire_identity` is not a Session Initiation Protocol (SIP) password.

Room tokens give members self-media controls. A caller token requests that leaving ends the room session; an agent token does not. Both request provider removal of the member after 3,600 seconds. This provider limit, the device watchdog and the lifetime of a call key are three different clocks.

## Ring, presence and records

- **Queue:** the Atlas header counts session rows in `initiated`, `dialing` or `ringing`. Connected, ended, failed and rejected calls do not count. The console requests up to 20 active sessions. **Clear queue** checks up to 100 active sessions and rechecks that each is still waiting before rejecting it; the displayed list need not equal the full count.
- **Ring:** the header listens for changes to `atlas.prayphone_inbound_rings` and also polls every four seconds. It considers the newest 20 ringing rows, ignores future timestamps and rows over two hours old, and uses `atlas.prayphone_ring_sources.enabled` to select audible/visible classes. All four are seeded enabled; a failed source-settings read falls back to all four. Silencing a class does not remove its calls from the queue.
- **Presence:** [Fleet](../it/fleet.md) reads device `last_seen`, not sessions or rings. The Pi checks in about once a minute.
- **Records:** keypad and handset events go to the local SQLite catalog and device logs. The default local catalog uses plain SQLite; the presence of a device key file is not proof of encryption at rest. On a connected kiosk call, supported speech recognition can add fixed-phrase matches **with recognized text**; the last clip topic can also be an event. On closure the conferencer attempts to write a JavaScript Object Notation (JSON) document locally (`KIOSK_COLLECTION_DIR`, default `data/kiosk-collections`) and a row in `atlas.prayphone_kiosk_collections`. Neither is an audio or video file; the application does not establish provider recording settings or retention.

See the [access and configuration runbook](../it/prayphone.md), [agent procedure](interaction-procedures.md) and [operator diagnostics](troubleshooting.md).

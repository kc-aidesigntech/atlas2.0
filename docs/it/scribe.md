# Atlas Scribe

Open `/scribe` on the Atlas host and sign in. Scribe can save a **manual note without recording**. Transcription and note generation are separate optional operations; seeing the Scribe menu does not authorize either one.

## Write and save an encounter

1. Select **write a manual note**. Give the encounter a short label without identifying details. Type the Subjective, Objective, Assessment, Plan (SOAP) sections and any transcript text. This path does not open the microphone.
2. If **start recording** is available and appropriate for this encounter, select it and allow microphone access. Atlas checks transcription access before opening the microphone and sends audio in independently decodable segments of about 45 seconds. This transmits audio **before** the encounter is saved. The live transcript appears as segments finish.
3. Choose **stop and generate note** to settle the remaining segments and draft from the assembled transcript. A failed segment is omitted; a note fallback preserves only the text actually available. For typed or corrected text, **send transcript to generate note** appears only when generation is authorized; it can replace the current note sections.
4. Review the transcript for gaps and edit each section before choosing **save draft** or **save as final**. **Close** is not Save. If saving fails, keep the page open and retry with the text still in the editor. In **Saved encounters**, reopen a saved note to edit it. A final status is a clinician's designation, not an immutable record lock.

## Separate menu, data and processing controls

- **Menu:** a system administrator can show or hide `scribe` in each tier's or partner's navigation under the admin permissions screen. The seeded staff menu includes it for `t3a`, `t4` and `t4plus`. Other users see menu changes on the next workspace load. Hiding the menu is not an access rule for the standalone path.
- **Saved records:** `atlas.scribe_encounters` stores the label, transcript, note sections, status, model and timestamps. Its browser Row-Level Security (RLS) policies require `created_by = auth.uid()` for reads and writes, including delete. Test another user's history with a second sign-in, not a Coordinator layout preview. No audio column or replay is provided. Approved downstream processing and provider retention are separate from encounter-table storage.
- **Processing:** recording needs `transcribe` and note generation needs `generate-soap-note`. Each must be enabled in the web build **and** the server relay; the caller must pass `scribe.process`. Ordinary staff tiers have no default grant. A changed signed-in account remounts the editor; recording and generation stay bound to that account. If the transcription probe fails, use manual entry; if generation is off, clinicians can still edit and save. See the [Model Context Protocol (MCP) consumer runbook](mcp-consumer.md) for environment settings and troubleshooting. Do not configure a browser processor bearer.
- **Dedicated host:** `VITE_ATLAS_SCRIBE_HOSTNAME` can mount the same page at a hostname such as `scribe.example.org`. Add the custom domain to the Atlas app, point its Domain Name System (DNS) record at the app, allow the sign-in return address and rebuild. Include this exact origin in the relay's web origins if processing is enabled there. The primary `/scribe` path needs no subdomain.

## Verify without real encounter data

- With processing off, open a manual note, confirm the microphone stays off, save synthetic text, reload and reopen it. A second account should not see the first account's encounter.
- With no web opt-in there should be **zero processor requests**. With web opt-in but a missing relay, missing credential or denied permission, only content-free availability checks may leave the browser. Confirm there are no audio or transcript uploads even after typing a manual draft. An explicit **Save** writes to the Atlas database; that is separate from processing. The offline browser check is `python3 scripts/test-manual-scribe.py`.
- With a permitted test account and transcription enabled, record a short synthetic phrase, stop, and compare the result with what was said. If notes are also enabled, verify generated output separately. A visible record button or successful capability probe alone does not test the audio/model service.
- A `404` for `scribe_encounters` points to the target schema or its exposure, not the microphone. Check the [encounter migration](../../supabase/migrations/20260808120000_atlas_scribe_encounters.sql), the browser's project and the session. If the table query fails, do not interpret empty history as proof of owner isolation.

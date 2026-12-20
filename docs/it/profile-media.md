# Private profile photographs

The [media migration](../../supabase/migrations/20261220194821_privacy_profile_media.sql) changes `profile-images` **in place**. Existing object keys and bytes stay put. Apply it with the matching web client: older clients expect public links and cannot display or replace photos under the new contract.

An open enrollee profile downloads its ready primary image from Storage with the viewer's session. The enrollee can read their own photo. Assigned staff and their supervising staff can read photos for active enrollments; replacements also require `enrollee_profile.write`. The system administrator uses the existing administrator check. Enrollee media requires an active Atlas person linked to that account. My Wallet and My Station use an owner-only account photo; an enrollee relationship or administrator status does not grant another account's avatar. The mobile assignment list does not request photos.

New object keys contain only the subject identifier, a random identifier and the image extension. Neither the multipart upload nor new metadata contains the source filename. The web tile revokes its temporary browser image on replacement, selection change or unmount. Roster rows and account settings do not hold picture addresses or bytes.

## Legacy values and recovery

- Valid bucket-backed account references move to `atlas.account_profile_images`; existing owner-attributable inline raster images remain in that owner-scoped table until replaced. Global account settings are not attributed by email or display name.
- An enrollee's URL-only record is linked to an existing object in the matching enrollee folder. Existing primary metadata, including scoped imports, stays authoritative. The `public_url` and roster `avatar_url` columns no longer accept a non-null value.
- External, conflicting, missing or unattributable legacy references are retained for operator review in `atlas_media_private.unmapped_profile_media`. Do not expose this schema in the Data Application Programming Interface (API). An operator can report a count by source table without reading image contents or addresses. If an image must be recovered, verify the owner and use the normal private upload flow.
- Superseded objects and uploads with an uncertain commit stay private. A replacement does not delete the prior file. Review retention and references before disposing of unreferenced files through the Storage API; do not rename, move or delete `storage.objects` rows to manipulate file bytes.

## Verification

From the repository root, run `python3 scripts/test-profile-media-db.py` and `node --experimental-strip-types --test scripts/test-profile-media-client.mjs`. The former uses a disposable PostgreSQL server and actual migration/policy definitions with synthetic Storage catalog rows. Set `PG_BINDIR` as described in the [local database rehearsal](../../verification/calendar-local.md) if needed. The latter runs the installed Supabase client against a synthetic transport. Neither uses project credentials.

With Docker available, `python3 scripts/test-profile-media-db.py --storage-http` starts a disposable Storage origin on loopback. It uploads synthetic objects while the historical public policies are still in force, confirms the exact old public addresses return those bytes, then applies the privacy migration and checks that those same addresses deny, that authorized private downloads match, and that unrelated downloads, listings and uploads fail. The containers and network are removed afterward.

For rollout evidence, use **nonempty synthetic** objects in both namespaces. Before cutover, retain the exact old public object and transformed-image Uniform Resource Locators (URLs) privately. After cutover check the private-bucket flag and the authorized private read; test each exact old URL with no credentials, using a fresh client **and** a previously primed client. An unrelated authenticated account must not list or download either object. Record status, cache headers, test time and release, not URLs, tokens or bytes.

A private origin does not recall a cached response. If an old URL still serves the file, have the hosting or Content Delivery Network (CDN) operator invalidate prior variants, including old static portrait bundles and deployment aliases. Verify the previously primed URL again after propagation and the old browser cache lifetime. A cache-busting query alone is not evidence that the original URL was cleared. Downloaded copies, backups and repository history need separate disposition; see [privacy evidence and recovery](./privacy-evidence-and-recovery.md#suspected-exposure-and-safe-cleanup).

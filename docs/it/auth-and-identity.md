# Authentication and identity

A Supabase Auth account identifies the caller. Atlas uses a person row, role assignments, permissions and relationship records to decide what that caller can do. Signing in or selecting a role in the workspace does not assign a caseload.

## Set up sign-in for an environment

1. In Supabase **Authentication → Providers**, configure Email and the Google and Apple providers used by the site. Set the email-confirmation policy. Register the Supabase callback address with the external providers.
2. Set the site's Uniform Resource Locator (URL) under **URL Configuration** and allow the app's return addresses, including the development or preview origin where applicable. [The provider](../../src/auth/SupabaseAuthProvider.tsx) uses `VITE_SUPABASE_AUTH_REDIRECT_URL` when it is a valid absolute address, otherwise the browser origin plus the Vite base path, with a trailing slash. The provider callback and the return address **after** authentication are distinct. For sign-in directly on the Pray Phone agent page, also allow the [configured agent return addresses](./prayphone.md).
3. Enable **Allow manual identity linking** to support **Link Google / Link Apple** in Account Settings. Supabase can link matching verified email identities automatically; for a different identity, link it from the already signed-in account. Verify the linked providers still resolve to one Auth user and one Atlas person.
4. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from the same project. The [web client](../../src/lib/supabaseClient.ts) uses Proof Key for Code Exchange (PKCE) and persists the session. Test `/app` after the callback; in development, enable the session gate as described in [commissioning](./commissioning.md).

## Client transport and mobile sessions

Web and mobile accept only a configured project origin, without embedded credentials, a path, query or fragment. Production requires Hypertext Transfer Protocol Secure (HTTPS); development alone accepts unencrypted loopback (`localhost`, `127.0.0.1`, `[::1]`, optional port). The shared client rejects secret/service-role keys, restricts requests to the configured project and does not follow redirects. Ordinary public keys use the `sb_publishable_` form or a legacy anonymous token. A device on the local network is not a loopback host; use a trusted encrypted endpoint for it.

On the web, a sign-in, account switch or sign-out clears the previous account's in-memory workspace records and the known sensitive browser copies before the next account is shown. Session navigation hints stay only for the same signed-in tab until that boundary. An older referral queue that has no account owner is not replayed under the next login.

On native mobile, update/rebuild the app with `expo-secure-store`. On first access the [session adapter](../../apps/mobile/src/lib/sessionStorage.ts) commits each old `AsyncStorage` session value to device secure storage before deleting that plaintext copy. Sign-out clears both stores. Expo web holds the migrated value in memory only. Verify a synthetic sign-in, upgrade from the previous release, restart, refresh and sign-out on each supported native platform. Record only outcomes, not keys or session contents; legacy backups and devices that never upgrade require separate handling.

## From an Auth user to a working account

- [The identity bridge](../../supabase/migrations/20260504010000_launch_identity_bridge_baseline.sql) connects `auth.users` and `atlas.people`. The [signup trigger body](../../supabase/migrations/20261104190200_tier_role_literals.sql) writes `people.id = auth.users.id` and `external_ref = auth.users.id::text` on insert. Subsequent email or profile-metadata changes update the corresponding person. The current [`fn_current_person_id()`](../../supabase/migrations/20261218240000_personal_calendar.sql) prefers `external_ref` and falls back to a case-insensitive email match for existing records.
- A new person with no open role assignment receives `t1` (Candidate). The signup form's organization and `requested_role` fields do not grant the `partner` role. Commission the appropriate assignment and contact edge for a partner login.
- Staff role keys are the seven [Residency tiers](../tiers.md); `partner` and `enrollee` remain separate. Use `atlas.fn_set_person_tier` or `atlas.fn_mark_tier_alum` for standing, not direct updates to tier rows. Use the Access Matrix for non-tier roles and relationship management. Multiple roles need not imply multiple Auth accounts.
- The JavaScript Object Notation (JSON) Web Token (JWT) claim `app_metadata.atlas_role` is issued outside this repository. For staff it should carry a tier key. `administrator`, `supervisor` and `navigator` remain accepted **claim** values and normalize to `t4plus`, `t4` and `t3a`; they are not current role rows. An existing token will not reflect a changed claim until refreshed. Do not use editable `user_metadata` as an authorization claim.

## Troubleshoot scope

1. **Missing menus or unexpected denial:** compare the signed-in person, `atlas.fn_my_tier()` and `atlas.fn_my_permissions()`. `atlas.fn_is_system_admin()` recognizes a `t4plus` claim (including its legacy spelling) or an active `t4plus` assignment. Tier assignments count through `ends_on`; use the [tier commands and date rules](../tiers.md) rather than editing assignments by hand.
2. **Missing enrollees or supervised people:** check `v_active_navigator_assignment_edges` and `v_active_supervisor_assignment_edges`. A Peer Navigator needs an open edge to an active enrollment; supervisors see through their supervised navigators' edges. Peer Resident (`t2b`) is not an enrollee-facing role.
3. **Wrong partner site or survey history:** compare the organization and contact with `v_active_partner_contact_edges`; the [partner-contact command](../sql-rpc-contracts.md) reconciles these edges and the primary contact fields. An email on a survey alone is not proof of an active contact assignment.

Use the [identity verification queries](../launch-db-integrity-verification.sql) for a database-side snapshot and the [site checklist](../partner-go-live-checklist.md) for a real-account smoke test.

## Platform controls

Review the Business Associate Agreement (BAA), Multi-Factor Authentication (MFA), leaked-password protection, token lifetime and encrypted connections with the organization's security owner. A signed-out referral request uses the `anon` database role; it does **not** require enabling anonymous Auth accounts. See the [security and compliance index](./security.md).

# Partner go-live checklist

Use one copy per organization and station, alongside the [production gates](./production-go-live-hard-gates.md). Record the real site's evidence in its restricted commissioning record, not in this template. The [partner guide](./users/partner-guide.md) describes the screens the site owner will use.

## Site identity

Record the organization, station, county, primary and backup contacts, target date, commissioning owner and partner site owner. Confirm the [production preflight](../verification/prod_commission_verify.sql) reports **zero pilot/demo Auth users**. Shared credentials from the [staging pilot](../PILOT.md) are not valid production logins.

## 1. Organization, station and contact

- [ ] `atlas.partner_stations.partner_id` points to the correct `atlas.partners` row. The displayed organization, county and primary contact match the site.
- [ ] The contact signs in with their own confirmed account. The [identity bridge](./it/auth-and-identity.md) resolves it to one person with an active `partner` assignment. Signup by itself defaults to Candidate; it does not grant partner access.
- [ ] The Access Matrix shows the intended partner contact edge in `v_active_partner_contact_edges`. Check the [identity and edge queries](./launch-db-integrity-verification.sql) if the account sees a different organization.
- [ ] The contact can open `/app` in the partner context and cannot read enrollee Protected Health Information (PHI).

## 2. Capacity and specialties

- [ ] Open **service capacity** in the partner workspace or `/z-code-surveys#service-capacity`. Confirm the organization, contact and email; save and resume a draft, then complete the classic service-capacity survey (`2026-z-burden-v2`).
- [ ] Reopen history as the same partner. The completed survey appears under the correct organization and is read-only in the form. Confirm that the answers reflect the services the station actually provides and record any temporary constraints for navigators.
- [ ] In the latest completed classic survey, at least one encountered Z-code has a numeric score and a child code scores **above 6** to identify a specialty. A draft, an all-“not encountered” response or a domain-spectrum survey alone does not unlock My Station. If truthful answers do not qualify, record that outcome; do not change scores to unlock the menu.

## 3. My Station

- [ ] The account organization resolves to a station profile with an organization name and partner identifier; a local placeholder is not evidence that the site exists in the database.
- [ ] After the latest completed burden survey qualifies, **my station** opens, and the station context and specialty markers match the site. County Commons stays hidden; the role switcher cannot give a partner staff access or satisfy an unfinished survey.
- [ ] For an engineering check of the menu rules, run `node scripts/test-partner-my-station-debut.mjs` from the repository root. This is separate from verifying this site's data.

## 4. First referral and pickup

- [ ] Submit a synthetic referral on `/` in the approved test environment, or verify the site's authorized first live referral. The submitter receives confirmation, not a browsable intake record. Making a referral does not require unlocking My Station. If a workstation still holds an older referral queue, a coordinator uses **Check legacy device referrals**; an incomplete match leaves that copy in place and does not resubmit it.
- [ ] Eligible staff see the pickup card and can claim the unowned lead. Confirm the ownership change; record the time and a restricted evidence reference. A partner inquiry is outreach and does not create an enrollee lead.
- [ ] Do not expect an enrollment identifier **at pickup**. Admission is separate: the owner or system administrator verifies coverage and any required insurance number/cleared single case agreement, then admits the lead. A `t2b` owner does not become the enrollee's assigned navigator.

## Role smoke

Use appropriately scoped accounts and nonempty synthetic records for access checks. A successful read as a database owner or a [staging pilot replay](../verification/pilot_verify.sql) is not production evidence.

- **Coordinator (`t4plus`):** roster and Access Matrix; no browser access to the warehouse exports.
- **Peer Navigator (`t3a`):** assigned caseload, referral pickup and the regulation assessment submission path.
- **Supervisor (`t4`):** supervised navigator and competency records; **Peer Resident (`t2b`):** eligible lead work, no enrollee caseload.
- **Partner:** capacity/history and My Station for the correct site; no enrollee PHI. **Signed out:** submit a referral, no queue or record-detail access.

## Sign-off

| Result | Owner | Date / restricted evidence |
|---|---|---|
| Pilot/demo logins absent; identity, migrations and Row-Level Security (RLS) verified | Engineering | |
| [Security model](./it/security-model.md) and [privacy evidence](./it/privacy-evidence-and-recovery.md) reviewed | Engineering and Security | |
| [Regulation instrument approval or explicit placeholder waiver](./production-go-live-hard-gates.md#4-regulation-instruments) recorded | Product and client | |
| Capacity, specialties and My Station verified | Operations and partner | |
| First successful referral pickup confirmed | Operations and pickup owner | |
| Site cleared for live traffic | Operations lead | |

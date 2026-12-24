# Partner guide: referrals and My Station

Sign in with the account linked to your organization. Its partner role gives access to the referral and service-capacity workflows, not the staff caseload. If the wrong organization appears, have your coordinator check the partner record and contact link before submitting.

## Send a referral

Open **referral portal**, enter the requested information and submit. You do not need to unlock **My Station** first. A confirmed referral creates an intake event and an unowned lead together; it does not enroll the person or grant the referrer access to the clinical record. Eligible staff pick up the lead and admit it when coverage requirements are met.

If submission was not confirmed, keep the same form open and retry with the same details. The form reuses its receipt for that attempt. If Atlas says an earlier version may already have been received, contact intake before submitting again. The signed-out public form does not show a recent-referrals list.

## Unlock My Station

1. Open **service capacity**. On the standalone survey page (`/z-code-surveys#service-capacity`), confirm the contact and organization, then complete the burden survey for the services your organization actually provides. A draft does not count.
2. In survey history, confirm the record is **completed** under the right organization. A draft can be resumed; a completed survey is read-only. Atlas needs a station profile with an organization name and partner identifier. It uses the **latest completed burden survey** (`2026-z-burden-v2`): at least one encountered Z-code must have a numeric score, and at least one child code must score **above 6** to identify a parent-code specialty. A score of 6, all “not encountered,” or a completed domain-spectrum survey alone does not qualify.
3. Return to `/app` as the partner and look for **my station**. Open it and select a specialty coin to inspect its associated codes. The standalone survey does not show a separate readiness checklist. If the menu stays hidden, check the profile and the latest completed burden survey for the same organization. If the answers accurately describe the site but no specialty qualifies, leave them as submitted.

Domain-spectrum answers inform the chart; they do not create specialty coins. Nullifying or restoring a domain-spectrum answer is an administrator review action, not an edit to a completed partner survey. Existing links to `/service-capacity-survey`, `/zcode-domain` and `/z-code-domain-survey` redirect to the matching tab of `/z-code-surveys`.

## Read the station load chart

**My Station** shows this organization's Z-code service capacity on habitat, work, and social networks. Z55–Z57 map to work, Z58–Z59 map to habitat, and every other Z-code maps to social networks. A completed burden survey uses the last three completed submissions and inverts each 1–9 score (`9 - score`) so a higher chart value is remaining load. If no completed survey is on file, the chart uses this partner's stored burden scores the same way, or else counts this partner's specialty Z-codes on those three spokes. The chart does not roll up other organizations.

## Read the station timeline

Where the station has scoped records, select a Z-code marker to see its definition, phase, date and whether it came from a referral or an active route. The date uses phase-entry evidence first, then route assignment and referral time where available. Overlapping markers can stack. A marker is not a grant of access to an enrollee's clinical record.

For staff provisioning and contact checks, see the [partner go-live checklist](../partner-go-live-checklist.md). For training, use the [pilot walkthrough](../../PILOT.md#walk-through-the-pilot).

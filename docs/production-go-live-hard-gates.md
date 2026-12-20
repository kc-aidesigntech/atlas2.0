# Production Go-Live Hard Gates

Use these gates when putting a real partner site live. Record the target, release, owner, date and restricted evidence reference. A local pass does not mark a production control complete.

**Partner site checklist (per org):** [partner-go-live-checklist.md](./partner-go-live-checklist.md)  
**Commissioning runbook:** [it/commissioning.md](./it/commissioning.md) ([deep appendix](./HOW_TO_COMMISSION_SYSTEM.md))  
**Security model + residuals:** [it/security-model.md](./it/security-model.md)
**Evidence, incident cleanup and recovery:** [it/privacy-evidence-and-recovery.md](./it/privacy-evidence-and-recovery.md)

---

## Gate summary

| # | Gate | Pass criteria |
|---|------|---------------|
| 1 | No pilot passwords / pilot users in production | Zero `@atlas.test` pilot/demo auth users; no shared pilot password |
| 2 | Migration + Row-Level Security (RLS) commissioning | Correct target versions; catalog flags and synthetic allowed/denied operations checked |
| 3 | Security and privacy evidence | No unresolved broad access to Protected Health Information (PHI); control owners record external evidence separately |
| 4 | Regulation instruments | Approved instruments **or** explicit placeholder waiver |
| 5 | Role end-to-end (E2E) smoke | Coordinator, Peer Navigator, Supervisor, Peer Resident, partner and public on production-like data |
| 6 | Partner go-live checklist signed | [partner-go-live-checklist.md](./partner-go-live-checklist.md) complete for first site |

---

## 1. No pilot accounts in production

Pilot identities are for local/staging walkthroughs only.

| Source | What it covers | Production rule |
|--------|-----------------|-----------------|
| [Pilot walkthrough](../PILOT.md) | Separate staging identities with real tier assignments and scoped fixtures | Shared pilot logins must not exist in production Auth |
| `verification/pilot_setup.sql` | Historical four-user fixture; joins retired role keys and is not a provisioner for the current schema | Never run on production |
| `verification/demo_partner_setup.sql` | Demonstration partner login | **Must not exist** in production Auth |
| [users/pilot-guide.md](./users/pilot-guide.md) | Condensed pilot procedures | Staging/demo only |

**Pre-flight:** section A of `verification/prod_commission_verify.sql` must return `pilot_user_count = 0`, including fixed demo identities with a renamed login.

**Provision real users instead:** follow [it/auth-and-identity.md](./it/auth-and-identity.md) and the identity bridge (`supabase/migrations/20260504010000_launch_identity_bridge_baseline.sql`). Every production login needs `atlas.people` + active role assignment + partner/navigator edges as applicable.

Do not run the pilot teardown against production. If a shared login is found, the identity owner restricts its access and follows the [preservation and cleanup procedure](./it/privacy-evidence-and-recovery.md#suspected-exposure-and-safe-cleanup) before removing associated records.

Roster people marked `atlas.people.is_pilot` are not Auth logins. `atlas.fn_disable_pilot_roster()` deactivates the marked people, cancels their enrollments and closes their assignments. It does not revoke a login, delete exported files or clear a browser.

---

## 2. Migrations and RLS verify path

### Apply

1. Match the [baseline](../supabase/README.md) to the target; apply pending `supabase/migrations/` in order through the release being verified.
2. Verify the Z-code catalog, category mappings and the real site's organization and station. The taxonomy seed maps existing codes; the sample partner-capability generator is not a site import. See [commissioning prerequisites](./HOW_TO_COMMISSION_SYSTEM.md#database-prerequisites).
3. Confirm the deployed build, database, Storage, authentication and any enabled processor point at the intended environment. See [it/commissioning.md](./it/commissioning.md).

### Verify

1. On the target, [production preflight](../verification/prod_commission_verify.sql) A–F reports pilot/bridge counts, settings, table flags, required Remote Procedure Call (RPC) signatures and view modes. I–L screen effective navigator, case-record, configuration and media access, the bucket's public flag, Transport Layer Security (TLS) and log settings. The queries do not download media. Review every `FAIL` and `REVIEW`; there is no aggregate go-live boolean.
2. The detailed [identity checks](./launch-db-integrity-verification.sql) can return identifiers. Keep any necessary investigation restricted; the sign-off packet needs counts, not email or contact lists.
3. Run [synthetic access and recovery evidence](./it/privacy-evidence-and-recovery.md) against the release. Staging-only `verification/pilot_verify.sql` and the final transaction in `verification/continuity_phase1_verify.sql` simulate identities. The latter attempts a legacy direct referral update and is not a positive test of the current submission/claim commands. Run neither against the production project.

### Production authorization toggles

Keep legacy public partner-capacity flags disabled in `atlas.authorization_settings`; test the signed-in partner command path:

- `allow_legacy_public_partner_capacity_read`
- `allow_legacy_public_partner_capacity_write`
- `allow_legacy_public_partner_capacity_delete`

Section C lists existing flags. The settings helper treats a missing row as disabled; verify the installed migration if expected settings are absent.

---

## 3. Security residuals

Use the [security model's production review](./it/security-model.md#production-review) with the effective grants on this release.

Before go-live, Engineering + Security must:

- [ ] Prove the five navigator workflows, retained mixed-person configuration, referral details and private media deny unrelated users and allow the intended work. A private bucket must deny a known old public download as well as anonymous listing. Check removed links and cached/downloaded copies separately.
- [ ] For caller-readable definer views/functions, verify actual grants and row scope, including the warehouse boundary; a function name, count or assertion that anonymous callers self-deny is not proof. Section F inventories selected view modes.
- [ ] Identity and Security record workforce Multi-Factor Authentication (MFA) **enforcement**, including production administration, current access-review results, redacted audit coverage and verified encrypted transport. An available factor or a successful sign-in alone is insufficient.
- [ ] Privacy and service owners sign off the actual clinical uses, data recipients, agreements where applicable, historical exports/documents, and disposition of suspected exposures. Use the [control-owner checklist](./compliance-control-owner-checklist.md).
- [ ] Operations records target backup and Point-in-Time Recovery (PITR) coverage and a protected restore drill for **both** database records and private file contents against approved recovery objectives. See the [provider restore procedure](./it/privacy-evidence-and-recovery.md#provider-restore-drill--operator-only); the local sample cannot close this item.

---

## 4. Regulation instruments

Regulation gates use Mental Health Self-Care Agency (MH-SCA) and Stress Vulnerability Scale (SVS) definitions in the [assessment catalog](../src/features/atlas2026/singlepane/data/assessmentCatalog.ts).

Those regulation-stage entries are **placeholder instruments** until the client supplies approved content (see file comments and [users/journey-phases.md](./users/journey-phases.md)).

### Option A — Replace (preferred when content is ready)

1. Replace MH-SCA / SVS prompt sets, scales, and thresholds with approved instruments.
2. Re-verify regulation → readiness progression and weekly cadence behavior.
3. Record instrument version / approval date in the sign-off table below.

### Option B — Explicit placeholder waiver (acceptable for first launch if signed)

Client / Product must sign that first-site launch may use the current placeholder MH-SCA and SVS content for internal Atlas regulation gates, knowing:

- Item wording and official scoring are not the final clinical instruments
- Pass thresholds are internal Atlas gate thresholds only
- A replacement or review date is recorded; a placeholder decision is not approval for clinical diagnosis, external processing or another use of the data

| Field | Value |
|-------|-------|
| Decision (A replace / B waive) | |
| Approver name / role | |
| Date | |
| Instrument version or waiver id | |
| Follow-up ticket / date for full instruments (if B) | |

Until Option A ships or Option B is signed, this hard gate is **open**.

---

## 5. Role E2E smoke

Use nonempty synthetic records and separately provisioned test identities in the approved test environment. Do **not** use pilot passwords on the production project.

Minimum pass:

- Coordinator (`t4plus`) — roster and Access Matrix; no warehouse export reads via the app
- Peer Navigator (`t3a`) — assigned scope, referral pickup and regulation test submission
- Supervisor (`t4`) — competency and supervision for assigned staff
- Peer Resident (`t2b`) — eligible lead pickup, no enrollee caseload
- Partner — capacity complete; My Station; zero enrollee PHI
- Public — receives a submission receipt; cannot list intake rows or retrieve another submission

Detail checklist: [partner-go-live-checklist.md](./partner-go-live-checklist.md) → Role smoke.

---

## 6. Partner go-live checklist

Complete [partner-go-live-checklist.md](./partner-go-live-checklist.md) for the first live org:

1. Org + station + contact login  
2. Service capacity complete  
3. Specializations confirmed  
4. My Station enabled  
5. First referrals claimed  

---

## Definition of done (live)

- Production environment and identities commissioned; individual query and behavior results reviewed; pilot/demo Auth users absent
- Security residuals and operator evidence attached for this release; unresolved site controls named, not marked complete by repository tests
- Regulation instruments replaced **or** placeholder waiver signed
- First partner checklist signed through first referral claim
- County Commons absent; role roaming cannot dodge surveys (non-admin)

---

## Related verification artifacts

| Artifact | Use |
|----------|-----|
| `verification/prod_commission_verify.sql` | Production pre-flight (this gate set) |
| `docs/launch-db-integrity-verification.sql` | Identity + RPC integrity |
| `verification/continuity_phase1_verify.sql` | Historical continuity probes; final transaction staging only |
| `scripts/test-commission-evidence.py` | Disposable synthetic database/file restore and catalog regression checks |
| `verification/pilot_verify.sql` | Staging pilot RLS replay only |
| `verification/pilot_setup.sql` | **Never** on production |

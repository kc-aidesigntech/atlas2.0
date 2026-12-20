# Compliance Control-to-Owner Implementation Checklist

Use this checklist to assign the [security policy](./executive-compliance-security-policy.md) to people who can verify the deployed controls. No box is completed by the existence of this file.

## How to Use

- Assign a named owner for each control area.
- Track status (`Not Started`, `In Progress`, `Implemented`, `Validated`).
- Link a restricted receipt with environment, release, owner/reviewer, date, expected and actual result, limits and a remediation owner if needed. Label local tests, target metadata and operator observations separately. Keep clinical contents, credentials and log bodies out of the index. Use the [evidence and recovery runbook](./it/privacy-evidence-and-recovery.md).
- Review at least quarterly with leadership and compliance stakeholders.

## 1) Governance and Risk Management

- [ ] **Executive Leadership** - Approve policy set and review cadence.
- [ ] **Security and Compliance** - Maintain risk register with owners, severity, due dates, and closure evidence.
- [ ] **Security and Compliance** - Run periodic risk assessments and document treatment plans.
- [ ] **Legal and Privacy** - Confirm regulatory and contractual obligations are reflected in controls.
- [ ] **Site sponsor + Privacy + Clinical lead** - Document services, sites, parties and data flows in scope; who controls records, provisions users, handles requests/incidents, and returns or disposes of records. Record purpose, permissible recipients, applicable authorization/consent, and human review of any clinical model output. Record whether secondary use, analytics or model training is permitted; do not infer permission from a deployment.

## 2) Access Control and Identity Management

- [ ] **Engineering + Information Technology (IT)/Security** - Enforce Role-Based Access Control (RBAC) and least privilege; verify permission, person and active relationship, not only tier labels or menu visibility.
- [ ] **Identity owner + IT/Security** - Verify Multi-Factor Authentication (MFA) is enforced for workforce access to sensitive production data on each supported sign-in path and for provider/hosting administration. Capture the policy scope, covered/enrolled counts, and a synthetic first-factor-only denial followed by successful second-factor access. Enrollment capability, social sign-in or dashboard MFA alone does not establish application enforcement. Test lost-factor recovery and review break-glass use separately; inventory nonhuman credentials and their owners.
- [ ] **IT/Security** - Complete joiner/mover/leaver workflows with auditable records.
- [ ] **Security and Compliance + site managers** - Quarterly and on role change/departure, reconcile active accounts, tier grants/exceptions, enrollment/supervisor/sponsor edges, partner scopes, service credentials, processor access, export/backup/evidence readers and emergency accounts. Record reviewer, date, counts revoked, outstanding exceptions and retest after revocation. Include active sessions, issued links and recipient-controlled copies.
- [ ] **Engineering** - Eliminate shared accounts except approved break-glass workflows.

## 3) Change Management and Secure Software Development Life Cycle (SDLC)

- [ ] **Engineering Leadership** - Require peer review and approval for production-impacting changes.
- [ ] **Engineering** - Maintain traceability from requirement to code change to deployment.
- [ ] **Engineering + Security** - Run code/dependency/security scanning and triage findings.
- [ ] **Engineering** - Enforce environment separation and emergency-change controls.

## 4) Logging, Monitoring, and Incident Response

- [ ] **Security + Operations** - Define and collect security-relevant logs (auth, privilege, config, data access).
- [ ] **Security + Operations** - Protect log integrity and retention for audit evidence windows.
- [ ] **Service owners** - Demonstrate a synthetic permitted and denied data operation, export, privilege change and privileged restore/backup access where supported. Verify actor, action, opaque target, outcome and Coordinated Universal Time (UTC) timestamp reach a restricted, retained audit sink; restrict alteration/deletion, name the reviewer and test alert delivery. Record missing read/export coverage. Verify query/error/parameter logging, proxy queries/headers, traces and log drains exclude clinical text and credentials; database write triggers alone are not a read audit.
- [ ] **Operations + Security** - Maintain tested incident response runbooks and severity model.
- [ ] **Legal + Privacy + Security** - Define breach/notification decision tree and escalation contacts.
- [ ] **Security + Operations** - Run incident tabletop exercises and capture corrective actions.
- [ ] **Incident lead + Privacy** - Contain public links/access, preserve relevant metadata and restricted originals with timestamps and custody before destructive cleanup, check holds, then invalidate links/caches and retest. Document who assessed recipients, old shares/downloads, notification decisions and what could not be recalled. Do not copy examples into general support tickets.

## 5) Health Insurance Portability and Accountability Act (HIPAA)-Aligned Privacy and Protected Health Information (PHI) Controls

- [ ] **Privacy + Security** - Classify Personally Identifiable Information (PII)/PHI handling pathways and required safeguards.
- [ ] **Engineering + Security** - Enforce minimum necessary data access patterns in applications and support tooling.
- [ ] **Legal + Privacy** - Verify Business Associate Agreements (BAAs) are executed before PHI exchange where required.
- [ ] **Privacy Operations** - Implement intake and fulfillment workflow for privacy rights requests.
- [ ] **Human Resources (HR) + Compliance** - Deliver annual HIPAA/privacy training and sanctions acknowledgment.

## 6) Data Security Controls

- [ ] **Security + Engineering** - Verify encrypted transport with certificate validation on each deployed path and the provider's database connection-enforcement setting. Obtain access-controlled evidence of encryption/key custody for stored records, file contents, exports and recovery copies.
- [ ] **Security + Engineering** - Implement secret management and key rotation practices.
- [ ] **Operations + Security** - Maintain patching Service-Level Agreements (SLAs) and vulnerability remediation workflow.
- [ ] **Security + Engineering** - Apply network segmentation and hardened baseline configurations.
- [ ] **Engineering** - Validate Application Programming Interface (API) protections (authz, rate limits, abuse detection, logging).

## 7) Data Lifecycle, Retention, and Disposal

- [ ] **Privacy + Legal + Security** - Publish retention schedule by data class and jurisdictional obligations.
- [ ] **Data owners** - Inventory reports/exports, downloaded clinical files, warehouse copies, calendars, browser/device caches, screenshots, historical documentation, archives and sample workbooks as well as databases and buckets. Validate synthetic provenance or restrict access pending review. Removing a link, tracked file or row does not erase previously distributed copies; record actual custody and disposition.
- [ ] **Engineering + Operations** - Implement retention/expiry automation where feasible.
- [ ] **Operations + Security** - Execute secure deletion/destruction controls and retain evidence.
- [ ] **Legal** - Apply legal hold overrides when required.

## 8) Resilience and Recovery

- [ ] **Operations + Engineering** - Define and document Recovery Time Objective (RTO)/Recovery Point Objective (RPO) for critical services.
- [ ] **Operations** - Record available database backup and Point-in-Time Recovery (PITR) windows, separate object-file backup versions and encryption/access. In an isolated provider drill recover a before-marker (after-marker absent), restore **bytes** separately, compare digests and access boundaries, measure achieved RTO/RPO for both, and retain sanitized receipts. An available snapshot, restored metadata or [passing local rehearsal](./it/privacy-evidence-and-recovery.md#reproducible-local-rehearsal) does not validate this control.
- [ ] **Operations + Security** - Run annual Business Continuity and Disaster Recovery (BC/DR) exercises and track remediation actions.

## 9) Vendor and Third-Party Risk

- [ ] **Security + Procurement + Legal** - Complete security/privacy due diligence before onboarding.
- [ ] **Legal + Privacy** - Ensure contracts include security terms, notification commitments, and data-use boundaries.
- [ ] **Service owner + Procurement** - Map actual products, accounts, features, regions, subprocessors and recipients to approved terms/BAAs as applicable: database/storage/authentication, hosting, communications, model/inference services, health-record brokers, exports/reporting and support. Verify retention, downstream use/training, return/deletion and incident contacts. Keep unapproved clinical processing disabled; link restricted agreement and configuration evidence, not contract text.
- [ ] **Security and Compliance** - Reassess high-risk vendors periodically and track findings.

## 10) Audit Readiness and Evidence Management

- [ ] **Security and Compliance** - Maintain control inventory and evidence index by control family.
- [ ] **Control Owners** - Store evidence artifacts in approved repositories with review timestamps.
- [ ] **Security and Compliance** - Perform internal readiness checks before formal audit periods.
- [ ] **Leadership** - Review unresolved findings and approve remediation priorities.

## 11) Exceptions and Enforcement

- [ ] **Security + Compliance + Leadership** - Require written exception requests with compensating controls and expiry.
- [ ] **Leadership** - Approve or reject exceptions based on documented risk acceptance.
- [ ] **Compliance** - Track exception renewals/closures and report overdue exceptions.
- [ ] **HR + Leadership + Legal** - Apply disciplinary and contractual enforcement for policy violations.

## Suggested Status Snapshot (Quarterly)

- [ ] Named owner assigned for every control line item.
- [ ] Evidence location linked for every implemented control.
- [ ] No unapproved exceptions older than approved expiration date.
- [ ] High-risk remediation items have executive-approved timelines.
- [ ] Audit readiness package updated and review-attested.

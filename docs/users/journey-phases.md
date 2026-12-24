# Follow an enrollee's journey

The navigator strip shows regulation, readiness and renewal for the selected enrollee. A change in the current gate changes what the strip shows; it does not erase the underlying history.

## Regulation: two checks

- **Current result:** Open the enrollee's assessments. The latest **completed** Mental Health Self-Care Agency (MH-SCA) and Stress Vulnerability Scale (SVS) results must both pass for the regulation clearance indicator. A draft does not count. A subsequent failing result removes clearance and hides readiness progress in the navigator view until both latest results pass again.
- **Review due date:** For an enrollee with forced regulation review enabled, both instruments need a completed submission inside the configured rolling window (weekly by default). Completing one does not satisfy the other. The wallet shows which instrument is missing; the route-planning action can send you back to that assessment. A recent failure can satisfy the timing requirement **without** clearing regulation. A pair of old passing results can still leave a review overdue.

When both latest results pass, Atlas also attempts to log the local Lucid regulation milestone under `Z75.4`. It is a record of that stabilization, not a third instrument.

**Clinical scope:** The [assessment catalog](../../src/features/atlas2026/singlepane/data/assessmentCatalog.ts) labels both regulation forms as placeholders with internal Atlas thresholds. An Atlas “pass” is not a validated clinical assessment. See the [production go-live criteria](../production-go-live-hard-gates.md) for approved instruments or an explicit placeholder waiver.

## Load chart

The chart on the enrollee page is that person's documented Z-code (external-cause / social-need code) burden. Each active code counts once on **habitat**, **work**, or **social networks**: Z55–Z57 map to work, Z58–Z59 map to habitat, and every other Z-code maps to social networks. A press opens the source table for those codes. Route-planning partner scores do not replace this chart.

## Readiness: plan and resolve

With clearance, open **route planning** for the selected enrollee. Review partner candidates against the enrollee's active Z-codes. Assign a station, then open its completion/resolution control to mark the codes actually resolved and record the partner and any note. Highlighting a candidate does not save an assignment. A parent-code group is complete when all its active child codes are resolved. Ongoing regulation reviews still apply.

## Renewal: record functioning

The renewal action on the strip uses evidence from journey logs, the suggested next phase, or a nonempty set of fully resolved active codes. In the assessments window, choose **renewal** and either the **Inventory of Psychosocial Functioning (IPF)** or its **Brief Inventory of Psychosocial Functioning (B-IPF)**. Answer the applicable prompts; save a draft to return later, or complete the form and reopen the saved result in history.

The official impairment score and the Atlas functioning score are separate. A higher official impairment score means **more** impairment; the Atlas gate uses a functioning mean of at least 4 on a 0–6 scale. Do not interpret that gate as an official clinical cutoff.

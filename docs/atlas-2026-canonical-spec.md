# Atlas pressure and routing model

Atlas helps a navigator choose a safe next action when needs, available services and timing compete. The model describes **pressure on a situation and the suitability of a route**. A partner's capacity rating, a completed assessment and a route's rank answer different questions; none is a risk score for a person.

## What the model represents

- **Participant** (`participant`): the person's current phase, readiness evidence and active route.
- **Pressure observation** (`pressureVector`): which domain is under pressure, its severity and direction, how reversible it is and how confident the observation is. The five domains are habitat stability, social networks, work and contribution, behavioral and physical regulation, and mobility and access. The three-axis habitat/social networks/work chart is a different representation.
- **Partner capacity** (`capacityNode`): what a partner specializes in, whom it can serve and whether it has space.
- **Candidate route** (`routeCandidate`): a possible sequence of steps, with prerequisites, coverage, handoff costs and potential conflicts.
- **Journey evidence** (`memoryEvent`): a milestone or blocker with its phase, time and verification source.

These terms and the model's defaults are defined in the [decision vocabulary](../src/core/atlas2026/canonical-spec.js).

## How to interpret a recommendation

The design calls for eligibility before activation, prerequisites before dependent steps, and an explanation when phase or interference makes a path unsafe. In the [decision engine](../src/services/atlas2026/routeEngine.ts), coverage, phase alignment, specialization and reversibility improve a candidate's score; transfer cost and interference reduce it. A high score cannot override a failed phase or dependency check or high interference. A blocked candidate keeps its reasons; if all routes are blocked, there is no recommendation.

The **single-pane route board** uses a different calculation. For each active station, [its ranking function](../supabase/migrations/20260414010814_route_candidate_runtime_fix.sql) sums the count of each open enrollee Z-code multiplied by the partner's recorded score for that code. A missing match contributes zero. The result orders stations for one enrollment; it does not certify eligibility or reserve a slot. The [survey guide](./ZCODE_Master.md) explains what the scores mean.

## Progress and evidence

The [2026 architecture brief](./2026%20%282%29.pdf) describes **Regulation → Readiness → Renewal** as a path from stability, through relational and social functioning, to participation and reciprocity. A route recommendation should not cause an unsafe regression; a later loss of regulation still needs to be visible. If either latest regulation assessment stops passing, the navigator's readiness progress is hidden without deleting prior attempts. See [journey phases](./users/journey-phases.md) for the instruments and review gates.

In the collective-memory model, a shared milestone has a timestamp, actor role and verification source. A blocker names its cause and a way to unblock it; a phase transition needs evidence that its gate was met. Unverified observations are not shared milestones. Corrections to verified history are new events, not replacements. This is the evidence standard, not a claim that every editable single-pane timeline entry is an immutable record. The [persistence reference](./SINGLEPANE_PERSISTENCE_MATRIX.md) distinguishes those writes.


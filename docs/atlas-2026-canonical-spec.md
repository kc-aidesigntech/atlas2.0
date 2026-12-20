# Atlas pressure and routing model

Atlas helps a navigator choose a safe next action when needs, available services and timing compete. A partner's capacity rating, a completed assessment and a route-board rank answer different questions; none is a risk score for a person.

## What the live workspace uses

- **Enrollee phase:** regulation, readiness or renewal on the selected enrollee. See [journey phases](./users/journey-phases.md) for the instruments and review gates.
- **Z-code burden:** active codes on an enrollment, with resolution status. Opening a code does not resolve it.
- **Partner capacity:** completed burden-survey scores. A score of 9 is a strong partner fit, not a high-risk enrollee. The [survey guide](./ZCODE_Master.md) explains the scales.
- **Route-board rank:** for each active station, [the ranking function](../supabase/migrations/20260414010814_route_candidate_runtime_fix.sql) sums the count of each open enrollee Z-code multiplied by the partner's recorded score for that code. A missing match contributes zero. The result orders stations for one enrollment; it does not certify eligibility or reserve a slot.
- **Journey evidence:** timeline entries, station markers and saved route assignments. The [persistence reference](./SINGLEPANE_PERSISTENCE_MATRIX.md) distinguishes a highlight from a saved assignment and a local draft from a database write.

## Progress and evidence

The [2026 architecture brief](./2026%20%282%29.pdf) describes **Regulation → Readiness → Renewal** as a path from stability, through relational and social functioning, to participation and reciprocity. A later loss of regulation still needs to be visible. If either latest regulation assessment stops passing, the navigator's readiness progress is hidden without deleting prior attempts.

A shared milestone has a timestamp, actor and verification source. Unverified observations are not shared milestones. Corrections to verified history are new events, not replacements. This is the evidence standard for the journey model, not a claim that every editable single-pane timeline entry is an immutable record.

# Pilot roster and route-ranking example

The [pilot roster migration](../supabase/migrations/20261218200000_pilot_roster.sql) creates one mock staff person per Residency tier and three enrollees. It marks all ten people with `atlas.people.is_pilot`. It does not create sign-in accounts.

| Case | Enrollee | Phase | Z-codes linked when present in the taxonomy |
| --- | --- | --- | --- |
| `ATLAS-EX-001` | Sandra Morrison | Regulation | `Z59.1` |
| `ATLAS-EX-002` | Marcus Thompson | Readiness | `Z56.2` |
| `ATLAS-EX-003` | Elena Rodriguez | Renewal | `Z59.1`, `Z56.2`, `Z60.4` |

Each enrollment is assigned to Pilot Peer Navigator, who reports to Pilot Supervisor. At go-live, a system administrator can call `atlas.fn_disable_pilot_roster()` to mark pilot people inactive, cancel their active enrollments and close their assignments. This does not remove any separately provisioned test logins; those are covered by the [production gates](./production-go-live-hard-gates.md).

## Route-ranking fixture

`npm run test:route-ranking` exercises Elena's three codes with one unit of need each. The fixture ranks BridgeLine Community Commons first (7 + 6 + 9 = 22), North Harbor Housing Hub second (9 + 4 + 5 = 18), and WorkSpring Employment Desk third (5 + 8 + 4 = 17). These station scores are [test inputs](../scripts/test-route-ranking.js), not partner surveys created by the pilot roster migration.

For pilot sign-ins, use the [pilot guide](../PILOT.md). For the separate five-enrollee Harborview station fixture, use the [partner demo guide](./demo.md).

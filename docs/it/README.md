# Information Technology (IT) runbooks

## Set up and release

1. [Commission the project](./commissioning.md). Use the [environment template](../../env.template) for build settings and the [commissioning appendix](../HOW_TO_COMMISSION_SYSTEM.md) for troubleshooting.
2. [Configure sign-in and identity](./auth-and-identity.md). The [tier reference](../tiers.md) lists staff permission keys; changing a menu does not grant data access.
3. Check the [database and migration contracts](./database.md) and [security model](./security-model.md). The [Row-Level Security (RLS) inventory](./rls-inventory.md) covers database policies.
4. For a pilot, follow the [facilitator walkthrough](../../PILOT.md). Participants use the [pilot session guide](../users/pilot-guide.md). For production, use the [go-live gates](../production-go-live-hard-gates.md) and [partner checklist](../partner-go-live-checklist.md). [Security and compliance](./security.md) links to the policies and control owners.

## Operate a feature

- [Personal work calendars](./calendar-subscriptions.md): deploy the feed, connect an external calendar, and diagnose missing or stale shifts.
- [Pray Phone warm line](./prayphone.md): Atlas access, header queue count and agent sign-in. [Fleet](./fleet.md) covers device status and call sessions; [Pray Phone procedures](../prayphone/README.md) cover callers, agents and kiosk operators.
- [Atlas Scribe](./scribe.md): point-of-care note capture.
- [Profile media](./profile-media.md): migrate and verify private account and enrollee photographs.
- [Model Context Protocol (MCP) consumer](./mcp-consumer.md): inference and reflection service configuration.
- [Warehouse and Power BI](./warehouse-and-powerbi.md): reporting extracts and the semantic model.

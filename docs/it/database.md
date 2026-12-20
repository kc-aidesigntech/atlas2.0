# Database guide

- **Set up or upgrade a project:** [Supabase setup](../../supabase/README.md) describes the required baseline; [commissioning](./commissioning.md) connects the web app and verifies the result.
- **Trace a record:** the [Atlas database model](../atlas-2026-database-model.md) maps operational joins, survey scoring and the corresponding [migration definitions](../../supabase/migrations/).
- **Trace a write:** [command contracts](../sql-rpc-contracts.md) describe the Remote Procedure Calls (RPCs) that change assignments, tiers, leads and shifts.
- **Explain access:** [tiers](../tiers.md) defines permission keys; the [security model](./security-model.md) explains the distinction between grants, Row-Level Security (RLS) and command checks. The [RLS inventory](./rls-inventory.md) contains catalog queries for a particular installation.
- **Extract reports:** use the [warehouse reporting runbook](./warehouse-and-powerbi.md) for export contracts, watermarks and report-level access.

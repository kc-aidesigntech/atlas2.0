# Atlas Supabase setup

## Migration baseline

The versioned [migrations directory](./migrations/) records changes to an existing Atlas database. **It is not a self-contained installer for an empty project.** The [first version](./migrations/20260411041438_grant_delete_partner_service_capacity.sql) grants privileges on partner survey tables; the [survey table definitions](./migrations/20260413030249_partner_service_capacity_surveys.sql) appear later. Other early versions likewise depend on existing `atlas` objects.

- **Existing environment:** compare its recorded migration versions with the active folder. Review and apply only pending versions in timestamp order with the environment's migration runner. With the Supabase Command-Line Interface (CLI) linked to the intended project, `supabase migration list` compares histories and `supabase db push --dry-run` previews the pending set before `supabase db push`. On the current hosted Atlas project, many recorded remote versions are absent from this folder, and several local filenames use different timestamps for schema that is already installed. `db push` therefore stops with “Remote migration versions not found in local migrations directory.” Do not mark those remote versions reverted, and do not replay the already-installed local files. Apply only versions whose schema is actually absent, then record the repository filename version in the history table. The five privacy versions `20261220194810` through `20261220200834` were applied this way on 2026-12-20.
- **New environment:** start from a known-good Atlas baseline with matching schema, reference data and migration history. Without that baseline, resolve the missing dependency before applying pending versions. Do not mark an absent object as migrated, reorder published versions or replay the [historical drafts](./migrations_archive/README.md). The standalone survey bootstrap is not a full or hardened Atlas baseline.
- **Calendar-only rehearsal:** the [local test runner](../verification/calendar-local.md) supplies a minimal base and verifies the scheduling migrations. It does not initialize the rest of Atlas.

## Application configuration

Use the [environment template](../env.template) for `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. The older `VITE_SUPABASE_ANON_KEY` remains a client fallback. Never put a secret or service-role key in the browser build. The application's Data Application Programming Interface (API) uses the `atlas` schema; [local configuration](./config.toml) lists it under `api.schemas`. Verify the exposed schema on the target project as well.

When Supabase is configured, production builds require a session for `/app`, `/z-code-surveys`, `/scribe` and `/fleet`. In the Vite development server, set `VITE_ENABLE_SINGLEPANE_SUPABASE_BOOTSTRAP=true` to exercise that gate. An offline preview is not a commissioned environment.

## Reference data and verification

- [Taxonomy seed](./seeds/seed_z_code_taxonomy.sql): upserts the three burden categories and maps **existing** Z-code rows. It does not load the Z-code catalog.
- `npm run data:partner-capabilities` generates the [partner-capabilities seed file](../sample-data/ATLASDB-excel/partner-capabilities.seed.json) from sample survey data. It does not write to Supabase or establish a real site's capacity profile.
- [Commissioning](../docs/it/commissioning.md) covers the order of environment setup and verification. The [database model](../docs/atlas-2026-database-model.md) and [security model](../docs/it/security-model.md) describe operational joins and access. Use [production gates](../docs/production-go-live-hard-gates.md) for a live site.

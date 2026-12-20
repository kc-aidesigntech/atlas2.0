# Warehouse exports for business intelligence (BI)

The `atlas.v_dw_*` views are the source contracts for a warehouse pipeline, not browser endpoints. The repository provides database views, a watermark and a [data build tool (dbt) scaffold](../../warehouse/dbt/); it does not provision a warehouse, run a scheduled extractor or install a Power BI dataset.

## What to extract

| Contracts in `atlas` | Grain |
|---|---|
| `v_dw_dim_county`, `v_dw_dim_partner_station`, `v_dw_dim_person_role_active` | One county, station, or open person–role edge. Neither `partner_id` on the station dimension nor `person_id` on the role dimension is necessarily unique. |
| `v_dw_fact_enrollment_snapshot`, `v_dw_fact_assignment_edges_daily` | Today's active enrollments and navigator assignment edges, stamped with `current_date`. Persist dated extracts downstream to retain history. |
| `v_dw_fact_journey_events` | One journey log event (`journey_event_id`); joined roster fields can be null. |
| `v_dw_fact_assessment_submissions`, `v_dw_fact_assessment_answers` | One unified submission or answer. Join answers to submissions on `assessment_submission_id`. |
| `v_dw_kpi_daily` | Key performance indicators (KPIs) per snapshot date and county: distinct enrollees, navigators and partners, and the enrollee-to-navigator ratio. |
| `v_dw_rls_principal_scope` | Distinct reporting principal, role and county or partner. County comes from navigator assignment edges; partner comes from active contact edges. A null scope is not a wildcard. |

Definitions: [dimensions and enrollment snapshot](../../supabase/migrations/20260503231500_sql_simplification_phase1_canonical_views.sql), [assignment, journey and assessment facts](../../supabase/migrations/20260504000500_phase5_warehouse_contract_expansion.sql), [daily aggregates](../../supabase/migrations/20260504002000_phase6_powerbi_semantic_rls.sql) and [tier-aware principal scope](../../supabase/migrations/20261104190100_tier_admin_fastpath.sql).

## Connect and verify the extraction role

The [warehouse lockdown](../../supabase/migrations/20260530128000_security_phase4_lock_warehouse_to_service_role.sql) removes `anon` and `authenticated` access to the ten export views and the watermark table. Extraction belongs in a trusted service, not in an end-user report or web build. For a Supabase PostgreSQL connection, use **Connect** to obtain the direct or pooler parameters appropriate to the extractor. Use database credentials, not an application key. Point Power BI Desktop's **Get Data → PostgreSQL database** connector at the reporting source with its own reporting credentials.

Use Transport Layer Security (TLS) with server certificate and hostname verification on both extraction and report refresh. Use `sslmode=verify-full` where the driver supports it. Keep **Encrypt connections** enabled in Desktop and on the refresh gateway. If a synthetic connection test fails, correct the hostname, certificate chain/trust store or connector version; do not retry in plaintext or bypass certificate validation. Retain the successful connector/gateway test and effective transport settings without passwords, query results or patient records.

Verify **effective** function privileges before relying on service-only watermark updates. The original migration grants `EXECUTE` explicitly to `authenticated`; revoking it from `PUBLIC` in the later migration does not remove that explicit grant. This query does not move the cursor:

```sql
select role_name, has_function_privilege(
  role_name::name, 'atlas.fn_dw_mark_pipeline_success(text,text,jsonb)', 'EXECUTE'
) as can_advance_watermark
from (values ('anon'), ('authenticated'), ('service_role')) as roles(role_name);
```

Only the pipeline role is intended to pass. Also reconcile a known source date using the **actual extractor identity**: `v_dw_fact_enrollment_snapshot` reads a roster function with explicit person/assignment predicates. A privilege to select the view, or a role that bypasses Row-Level Security (RLS), does not by itself satisfy those predicates.

## Incremental extraction

1. Read `last_success_at` and `last_cursor` from `atlas.dw_export_watermarks` for the pipeline's name (for example `county_commons_daily`). No row means there is no previous successful checkpoint.
2. For event or assessment extracts, choose an upper bound **before** reading the batch and use a cursor appropriate to the source. Daily views express current state: export the snapshot as a dated slice, not as an event stream.
3. Upsert by the fact's key, including snapshot date for daily facts. After the destination commit, call `atlas.fn_dw_mark_pipeline_success(p_pipeline_name, p_last_cursor, p_metadata)` with the **last successfully exported bound**. On a failed load leave the cursor unchanged, so the same slice can be retried.
4. Compare the source and unified assessment counts. A true `is_in_sync` means the counts match for that type; it does not compare the contents of every row.

```sql
select last_success_at, last_cursor
from atlas.dw_export_watermarks
where pipeline_name = 'county_commons_daily';

select * from atlas.v_assessment_submission_parity order by assessment_type;
select * from atlas.v_assessment_answer_parity order by assessment_type;
```

## Power BI model and access

- Use Import mode for stored snapshots, with incremental refresh over dated partitions where available. Import dimensions, daily and event facts, then the principal scope mapping. Build a date dimension in the report. Use one-way dimension-to-fact relationships. For multi-day history, `enrollment_id` alone is **not** a unique snapshot key; use an enrollment dimension or a date-and-enrollment key for facts at that grain.
- Suggested measures: **Active Enrollees** counts distinct enrollment identifiers at the selected date; **Active Navigators** counts distinct assigned navigator identifiers at that date. Use `DIVIDE([Active Enrollees], [Active Navigators])` for their ratio. Count distinct assigned enrollments in the partner's scope for partner throughput.
- Configure reporting roles such as `CountyCommonsReader`, `AtlasIntelPartnerReader` and `AtlasIntelOperationsReader` in the deployed semantic model; these are not Atlas role keys. Match `LOWER(USERPRINCIPALNAME())` to `principal_email` and propagate permitted county/partner memberships to the facts. Verify drillthrough and exports as a permitted, unrelated and unmapped principal; a visual filter alone is not RLS.
- Reconcile county totals with `v_dw_kpi_daily`, check for ambiguous relationship paths and check the refresh interval. The dbt marts are **views**, not historical storage. Their [schema tests](../../warehouse/dbt/models/marts/schema.yml) still enumerate legacy staff role keys; that list does not define the current tier vocabulary or establish a passing refresh.

For assessment completion, this Data Analysis Expressions (DAX) measure keeps the denominator in the current report context:

```dax
Assessment Completion Rate :=
DIVIDE (
  CALCULATE ( COUNTROWS ( fact_assessment_submissions ), KEEPFILTERS ( fact_assessment_submissions[status] = "completed" ) ),
  COUNTROWS ( fact_assessment_submissions )
)
```

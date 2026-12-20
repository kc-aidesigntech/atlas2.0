# Partner Z-code survey guide

The **Z-code burden survey** asks how well the organization handles each pressure area, not how severe a person's condition is. The **Z-code to domain spectrum survey** uses the same prompts to place codes on a chart. The two forms keep separate histories.

## Which questions appear?

The [survey loader](../src/features/atlas2026/singlepane/hooks/useServiceCapacitySurveyCatalog.ts) reads the `singlepane` / `service_capacity_survey` / `2026-z-burden-v2` document from `atlas.app_config_documents`. The [shared reader](../packages/shared/src/supabase/atlasAppApi.ts) uses `atlas.z_code_headers` for section captions where available. Nonempty configured sections take precedence; if the sections or burden scale are empty, the app uses the corresponding part of the [checked-in catalog](../src/features/atlas2026/singlepane/data/serviceCapacitySurveyCatalog.ts). The [database seed for this version](../supabase/migrations/20260413053445_partner_service_capacity_not_encountered_support.sql) supplies a scale and an empty sections list. An active row in `atlas.z_codes` alone does not add a question.

The [taxonomy migration generator](../scripts/generate-zcode-sync-migration.mjs) reads a separate comma-separated values (CSV) reference file, not this guide. That input has one combined `Z62.810` row and no `Z75` rows; it is not the list of fallback prompts.

The default catalog has **11 families, 96 prompts and 94 distinct normalized codes** before conditional questions are hidden. The child suffixes below attach to the parent in the first column: `.6` under `Z55` means `Z55.6`. The catalog contains the exact wording and prompt identifiers.

| Parent and subject | Default child suffixes | Useful distinctions |
|---|---|---|
| `Z55` Education and literacy | `.0`, `.1`, `.2`, `.3`, `.4`, `.5`, `.6`, `.8`, `.9` | `.6` includes difficulty understanding medication instructions or filling out medical forms; `.8` includes inadequate teaching. |
| `Z56` Employment and unemployment | `.0`, `.1`, `.2`, `.3`, `.4`, `.5`, `.6`, `.81`, `.82`, `.89`, `.9` | `.82` is military deployment status; `.89` includes furlough or underemployment. |
| `Z57` Occupational exposures | `.0`, `.1`, `.2`, `.3`, `.31`, `.39`, `.4`, `.5`, `.6`, `.7`, `.8`, `.9` | `.3` is the broad air-contaminant prompt; `.31` is tobacco smoke and `.39` covers other contaminants such as polluted air. |
| `Z58` Physical environment | `.6`, `.81` | Inadequate drinking-water supply and unavailable basic services. This family maps to habitat, as does `Z59`. |
| `Z59` Housing and economic circumstances | `.0`, `.01`, `.02`, `.1`, `.2`, `.3`, `.4`, `.5`, `.6`, `.7`, `.8`, `.82`, `.86`, `.9` | `.8` includes housing instability or homelessness within the past year; `.82` is transportation insecurity and `.86` is financial insecurity regardless of income. |
| `Z60` Social environment | `.0`, `.2`, `.3`, `.4`, `.5`, `.8` | `.8` includes inadequate social or emotional support. |
| `Z62` Upbringing | `.0`, `.1`, `.21`, `.22`, `.3`, `.6`, `.810` (three prompts), `.811`, `.812`, `.813`, `.814`, `.815`, `.819`, `.82`, `.89`, `.9` | `.82` is parent-child conflict; `.89` includes estrangement, sibling rivalry or running away. |
| `Z63` Primary support group and family circumstances | `.0`, `.1`, `.31`, `.32`, `.4`, `.5`, `.6`, `.71`, `.72`, `.79`, `.8`, `.9` | `.4` covers disappearance, assumed death and bereavement; `.8` includes inadequate support, discord or estrangement from family. |
| `Z64` Certain psychosocial circumstances | `.0`, `.1`, `.4` | `.4` covers discord with counselors, including probation officers, case managers and social workers. |
| `Z65` Other psychosocial circumstances | `.0`, `.1`, `.2`, `.3`, `.4`, `.5`, `.8` | `.4` covers crime, terrorism or torture in one prompt; `.8` includes codependency, loneliness or spiritual concerns. |
| `Z75` Medical facilities and other health care | `.3`, `.4` | `.3` is unavailable or inaccessible health care facilities; `.4` is other helping agencies. See the [regulation-provider codes](../supabase/migrations/20260719213000_z75_regulation_provider_codes.sql) for their use on a journey. |

Two details matter when comparing a draft with a report:

- **Homelessness:** `Z59.01` (sheltered) and `Z59.02` (unsheltered) appear only after a numeric score for `Z59.0`. Clearing the default parent answer or marking it not encountered hides and clears the follow-ups. Check both again if you revise the parent score. `Z59.00` is not a default question.
- **Childhood abuse history:** the physical-only and sexual-only prompts both display `Z62.810*`; the combined prompt displays `Z62.810`. All three have different prompt identifiers but normalize to `Z62.810`. They are separate answers, not three different codes in a capability report.

## Answering and interpreting the forms

- **Burden (`2026-z-burden-v2`):** drag the slider, select a number or type it. On the 1–9 scale, 1–3 indicates interference, 4–6 is neutral for capability calculations, and 7–9 indicates a specialty. A score of 9 is a strong partner fit, not a high-risk enrollee.
- **Domain spectrum (`2026-z-domain-spectrum-v1`):** use the dial or numeric entry. The 1–99 scale goes from habitat (1) through social networks (33) and work (66), returning to habitat (99). These values affect radial placement; they do not establish partner specialties or unlock **my station**.
- **Not encountered in our work** is available on either form, not just for `Z57`. It clears and disables score entry and counts as an answer. The saved row has `not_encountered = true` and a null `burden_score`; it contributes no numeric signal. An untouched question is unanswered, not a score of zero.
- Work through one visible prompt at a time. The header shows progress; **next** requires an answer, **back** revisits a question, and **resume** within the form returns to the last answered prompt. **Complete submission** appears when all visible questions are answered. Both forms require first and last name. Burden also requires organization and respondent role (describe **Other** if selected); domain spectrum requires email.

On completion of a partner burden form, the [save function](../supabase/migrations/20260530132000_fix_partner_capacity_completed_sync_perform.sql) uses the **highest numeric answer per normalized code** that matches `atlas.z_codes` to update the partner's burden and capability records. It skips unscored codes rather than writing zeroes over prior scores. For draft recovery and station commissioning, see the [persistence reference](./SINGLEPANE_PERSISTENCE_MATRIX.md) and [partner guide](./users/partner-guide.md).


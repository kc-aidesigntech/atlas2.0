# Run an Atlas pilot

Use a disposable, non-production Atlas project with synthetic people and encounters. Test each role with its **own sign-in**. A Coordinator can preview another workspace layout, but the preview still uses the Coordinator's database identity. It is not a test of another person's Row-Level Security (RLS).

## Set up the workspace

1. Use the project's normal [identity setup](docs/it/auth-and-identity.md). Have a tier manager set the staff test accounts to Peer Navigator (`t3a`), Supervisor (`t4`), and Coordinator (`t4plus`). Give the partner test account the `partner` role and link it to its test organization as a contact. New sign-ups default to Candidate, not partner.
2. In the assignment tools, give the Peer Navigator a test enrollment and put that navigator on the Supervisor's roster. Keep a second enrollment outside their scope for comparison. Check the [tier and permission reference](docs/tiers.md) if a menu opens but an action does not.
3. For local sign-in, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for **that test project** in `.env.local` (`VITE_SUPABASE_ANON_KEY` is the older key name). Set `VITE_ENABLE_SINGLEPANE_SUPABASE_BOOTSTRAP=true`, restart `npm run dev`, and open `/app` on the address Vite prints. The public referral form is at `/`.
4. Use a fresh browser profile or private session for each identity, so a saved session, local demo data or a privileged preview cannot stand in for the account being tested.

### Two different kinds of pilot data

- **People, not logins:** the [pilot roster migration](supabase/migrations/20261218200000_pilot_roster.sql) marks seven mock tier holders and three enrollees with `people.is_pilot`. The three enrollees are assigned to the mock Peer Navigator. These rows create **no passwords**; a test login with a similar name is a different identity.
- **Legacy test logins:** [pilot_setup.sql](verification/pilot_setup.sql) describes four fixed test identities, a shared test password, and the following claims, which Atlas still accepts. It is not a provisioner for the current schema:

  | Login | Claim | Current role |
  |---|---|---|
  | `pilot.admin@atlas.test` | `administrator` | Coordinator (`t4plus`) |
  | `pilot.navigator@atlas.test` | `navigator` | Peer Navigator (`t3a`) |
  | `pilot.supervisor@atlas.test` | `supervisor` | Supervisor (`t4`) |
  | `pilot.partner@atlas.test` | `partner` | Partner |

  The fixture deletes and recreates data in one transaction. It joins **retired role rows** to assign staff and build the supervisor roster. Its name-only supervision session also lacks the participant identifiers required by the [current record rules](supabase/migrations/20261220194810_privacy_navigator_records.sql); the session insert can abort the transaction. Use steps 1–2 above and submit a fresh encounter and session through the test accounts. Do not re-create legacy roles or weaken record rules to run the fixture. Never run this script or [demo_partner_setup.sql](verification/demo_partner_setup.sql) against production.

## Walk through the pilot

| Sign in as | Action | What to check |
|---|---|---|
| Public visitor | Submit a synthetic referral at `/`, then check **Leads** as an eligible staff member. | Submission confirms receipt and opens an unowned lead. The visitor does not receive a lead identifier, intake history or an enrollment. A partner inquiry is outreach, not a lead for admission. |
| Peer Navigator | In **My Wallet**, open assignments with **+** and inspect the assigned test enrollee. Use a wallet card to save feedback or a self-reflection, then reopen its history. Press the wallet load chart and confirm the largest-gap rails show two markers, then each spoke lists competency moving averages. Open the enrollee page and confirm the load chart follows that person's documented Z-codes (external-cause / social-need codes) on habitat, work, and social networks. | The enrollee is in scope; an unrelated enrollment's clinical record is not. Seeing a limited pickup card is not access to the full record. Enrollee chart averages stay hidden until ten encounter submissions. Use the [navigator guide](docs/users/navigator-guide.md) for lead admission and [journey guide](docs/users/journey-phases.md) for the regulation, load-chart, and route-planning checks. |
| Supervisor | In **My Wallet**, open the assignments control, confirm the navigator on your roster, then open a review or supervision task for that person. | The roster and records follow the supervisory relationship. A supervisor title alone does not make every enrollee a supervised case. |
| Partner | Submit a test capacity survey and return to `/app`. Check the survey history and commission **My Station** using the [partner guide](docs/users/partner-guide.md). Confirm the station load chart shows this organization's Z-code service capacity on habitat, work, and social networks. | The station unlocks only when its organization and latest completed burden survey qualify. The partner role alone does not grant the staff caseload or clinical assessments. |
| Coordinator | Check the active people and enrollments in Admin controls, confirm tier standing, the enrollment–navigator link, the supervisor roster, and partner contacts. | Reload after a change, then sign in as the affected person to verify the result. Warehouse exports are not an end-user surface, even for this account. |

For a warm-line exercise use a test conferencer and a caller: the [agent procedure](docs/prayphone/interaction-procedures.md) distinguishes queue, ring and connected media. A T2B Peer Resident can practice lead pickup and the warm line without receiving an enrollee caseload.

## Read-scope replay and teardown

[pilot_verify.sql](verification/pilot_verify.sql) runs selected reads as the four **fixed identities above** and as an anonymous visitor. It simulates their claims and rolls each block back. With a connection to the disposable fixture database that can set those roles:

```sh
psql "$PILOT_DATABASE_URL" -v ON_ERROR_STOP=1 -f verification/pilot_verify.sql
```

Inspect `ok`, the count, and any error for each named read. A permitted query returning zero scoped rows is different from a denied relation. Compare with the assignments actually made; old sample counts are not pass criteria. This replay does not sign in through the browser, exercise writes, or test all seven tiers. For logins with different identifiers, verify with those sessions rather than claiming the fixed replay covered them.

For repeatable checks without a hosted login, run `node scripts/test-partner-my-station-debut.mjs` for the station menu gate or `npm run test:calendar` for scheduling and feed rules. With local PostgreSQL server tools, `python3 scripts/test-privacy-referral.py` exercises submission, retry and pickup, and `python3 scripts/test-navigator-record-privacy.py` checks participant-bound encounter and supervision records. Both database runners create disposable, socket-only clusters. These checks do not establish that a particular account or site is commissioned.

Discard the disposable pilot project or test database when finished. If retaining the environment, retire the test logins and their fixture relationships separately from the roster. The Coordinator's `atlas.fn_disable_pilot_roster()` inactivates **all marked people**, cancels their active enrollments and ends their assignments; it does not delete Authentication accounts. Section A of [prod_commission_verify.sql](verification/prod_commission_verify.sql) checks that pilot/demo logins are absent before [production go-live](docs/production-go-live-hard-gates.md).

## Role handouts

Text handouts for [Coordinator](pilot-decks/Atlas-Pilot-01-Administrator.pptx), [Peer Navigator](pilot-decks/Atlas-Pilot-02-Navigator.pptx), [Supervisor](pilot-decks/Atlas-Pilot-03-Supervisor.pptx) and [Partner](pilot-decks/Atlas-Pilot-04-Partner.pptx) follow this walkthrough and its linked field guides; filenames retain their established names. They contain no credentials or deployment certification. From the repository root, run `python3 pilot-decks/generate_pilot_decks.py` to regenerate all four with the installed `python-pptx` package. The handouts record exercise steps; access and site commissioning still need the checks described above.

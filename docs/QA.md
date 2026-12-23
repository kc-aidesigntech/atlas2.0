# Quality assurance (QA)

Run the local checks from the repository root with the locked dependencies installed (`npm ci`). The calendar suite uses Node.js 22.6 or newer for TypeScript type stripping.

```sh
npm run test:route-ranking
npm run test:calendar
npm run check:repo-organization
npm run build
```

The [route-ranking fixture](../scripts/test-route-ranking.js) checks the three-station example for Elena Rodriguez; it does not query a deployed database. The calendar suite checks shift rules, availability editing, feed rendering and request handling.

## Check a workflow

- **Calendar interface:** `npm run test:calendar:browser` drives the real notebook against an offline fixture. The [browser walkthrough](../verification/calendar-browser.md) lists prerequisites, scenarios and outputs.
- **Calendar database:** `npm run test:calendar:database` starts a disposable local PostgreSQL cluster and runs the scheduling migrations and [lifecycle checks](../verification/calendar-local.md), including simultaneous claims.
- **Assignments and identity:** use the [integration scenarios](./assignment-identity-continuity-integration-scenarios.md) with separate signed-in identities. A change of menu or role view is not a test of another user's database permissions.
- **Saved records and account settings:** use the [persistence checks](./SINGLEPANE_PERSISTENCE_MATRIX.md) to compare a save with what the same account reads in a fresh session.
- **Partner and staff workflows:** use the [pilot walkthrough](../PILOT.md) in a non-production environment. For a real site, follow the [production gates](./production-go-live-hard-gates.md) and [partner checklist](./partner-go-live-checklist.md).
- **Privacy suites:** the [privacy evidence packet](./it/privacy-evidence-and-recovery.md#reproducible-local-rehearsal) lists the navigator, referral, profile-media, case-record and processor checks. Those runners use disposable clusters or simulated services.

## Measure workspace startup

Open `/app` with a signed-in test account. Once the workspace is usable, inspect the browser's performance measures:

```js
performance.getEntriesByType('measure')
  .filter(({ name }) => name.startsWith('workspace-open:'))
  .map(({ name, duration }) => [name, Math.round(duration)])
```

Compare `workspace-open:time-to-first-usable` between cold opens and refreshes of the same tab, using the same account and environment. Compare the median of three runs of each. `time-to-auth-ready`, `time-to-workspace-chunk` and `bootstrap-duration` under the same prefix distinguish session lookup, code download and data loading. The marks are defined in [workspaceLoadMetrics.ts](../src/features/atlas2026/singlepane/workspaceLoadMetrics.ts).

Session bootstrap loads menus, permissions, tier, account settings, and warm-line capability. Enrollee domain loads, the referral queue, Coordinator survey history, and journey-marker prefetch wait until a screen that needs them is open. Opening `/app/my-wallet` should not download the strip-map or admin chunks, and wallet first usable should not wait on those records. The [screen registry](../src/features/atlas2026/shell/screenRegistry.ts) is the client map from a menu to its path and lazy screen.

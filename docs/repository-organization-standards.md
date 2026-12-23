# Repository Organization Standards

## Scope

This standard defines canonical paths and naming conventions for Atlas 2026 assets, shared contracts, and documentation.

## Canonical Paths

- **Feature-local shipped assets**
  - `src/features/<product>/<feature>/assets/**`
  - Use when assets are owned by one feature surface only.
- **Product-shared shipped assets**
  - `src/features/atlas2026/assets/**`
  - Use for shared product visuals (branding, icons, reusable imagery).
- **Product-shared contracts and theme**
  - `src/features/atlas2026/shared/contracts.ts`
  - `src/features/atlas2026/shared/theme.ts`
  - `src/features/atlas2026/shared/roleCapabilityPolicy.ts`
- **Workspace shell and screen registry**
  - `src/features/atlas2026/shell/**`
  - The registry is the only client map from a menu id to a path, data needs, and lazy screen.
- **Workspace feature modules**
  - `src/features/atlas2026/wallet/**`
  - `src/features/atlas2026/calendar/**`
  - `src/features/atlas2026/leads/**`
  - `src/features/atlas2026/cohorts/**`
  - `src/features/atlas2026/sponsorships/**`
  - `src/features/atlas2026/competency-cards/**`
  - `src/features/atlas2026/respite/**`
  - `src/features/atlas2026/secondment/**`
  - `src/features/atlas2026/enrollee-journey/**`
  - `src/features/atlas2026/partner-station/**`
  - `src/features/atlas2026/referral/**`
  - `src/features/atlas2026/team-burden/**`
  - `src/features/atlas2026/admin/**`
- **Reference-only material**
  - `references/**`
  - Keep design/reference artifacts here when they are not shipped to runtime bundles.
- **Documentation**
  - [Documentation index](./README.md), [Information Technology (IT) runbooks](./it/README.md) and [user guides](./users/README.md).
  - The root [README](../README.md) covers setup; [PILOT.md](../PILOT.md) covers the non-production walkthrough. Retired guides remain available in Git history.

## Naming Conventions

- Use kebab-case for new markdown filenames in `docs/`.
- Use descriptive asset filenames that communicate intent, owner, and motif.
- Do not add generic names such as `1.svg`, `Line 1.svg`, or `Ellipse 1.svg`.
- Keep product-shared asset subfolders explicit (for example `branding`, `icons`, `portraits`).

## Import Boundary Rules

- Shared or cross-surface modules must import from `src/features/atlas2026/shared/*`.
- Do not import shared contracts/theme/policy from `singlepane` internal paths.
- If a new shared contract is introduced, place it in `shared/contracts.ts` first and consume from there.
- A workspace feature may import `shared` and `shell` public helpers. A feature must not import another feature's internals. Cross-screen jumps use `openScreen` from `src/features/atlas2026/shell/openScreen.ts`.

## Pull Request (PR) Expectations

- Verify new docs are under `docs/`.
- Verify new shared assets are under `src/features/atlas2026/assets/` (or feature-local assets stay in that feature).
- Verify no new generic asset filenames are introduced.
- Verify no shared module imports from `singlepane` internal theme/contracts paths.

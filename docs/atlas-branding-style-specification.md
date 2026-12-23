# Atlas visual design reference

The public pages, single-pane workspace and admin screens use dark surfaces, short labels and a small set of signals. A navigator should be able to tell what happened and what to do next without interpreting a color alone.

## Color has a context

| What the color describes | Mapping | Implementation |
|---|---|---|
| Workspace surfaces and text | Near-black surfaces, light text, subdued borders. Shared neutral values include black `#000000`, panel `#050505`, surface `#0d0d0d`, border `#2a2a2a`, white `#ffffff`, muted `#bcc2c8` and steel `#808183`. Shell surfaces and text use `--surface-*` and `--foreground-*` rather than hard-coding these values. | [Shared theme](../packages/shared/src/atlas2026/theme.ts) · [global styles](../src/index.css) |
| Shell accent and controls | Lucid green (`#81bc36`) is the shell accent, not the default button fill. An unaccented shared button, button-style link or filled status pill is white with black lettering. Active admin navigation uses the same contrast. Explicit operational accents and muted, unselected controls retain their own treatment. | [Button and pill primitives](../src/features/atlas2026/components/AtlasPrimitives.tsx) |
| Journey phase and work status | Regulation = red, Readiness = yellow, Renewal = deep green. Planned = steel, active = orange, completed = deep green, blocked = red. Pair the color with the phase, state or action it describes. | [Phase and status maps](../packages/shared/src/atlas2026/theme.ts) |
| Z-code family | `Z55` yellow, `Z56` orange, `Z57` red, `Z58` green, `Z59` deep green, `Z60` blue, `Z62` purple, `Z63` brown, `Z64` green, `Z65` steel, `Z75` white. Use the same parent lookup on badges, charts and timeline markers. | [Z-code colors and contrast helpers](../packages/shared/src/atlas2026/zCodeColors.ts) |
| Residency position | Candidate white, Apprentice yellow, Peer Resident red, Travel Peer green, Peer Navigator blue, Supervisor purple, Coordinator black. The first three use black lettering; the others use white. The Coordinator circle has a steel edge on black surfaces. These fills identify a position, not a phase or permission. | [Position artwork](../src/features/atlas2026/assets/color-coding-of-positions.png) · [wallet badge tokens](../src/features/atlas2026/shared/theme.ts) |

The [Atlas mark](../src/features/atlas2026/assets/branding/ATLAS_LOGO_simple_lucidGreenBlue4.png) is the teal globe with a green figure and black outlines. Use the mark itself for branded forms and cards. For navigation, use the [shared directional arrow](../src/features/atlas2026/components/AtlasArrowIcon.tsx); for codes, use the [Z-code badge](../src/features/atlas2026/components/ZCodeBadge.tsx).

## Type, spacing and surfaces

- The [global Cascading Style Sheets (CSS)](../src/index.css) set Helvetica, Arial, sans-serif for body and headings; base size is `17px`, line height `1.65`. The default body treatment renders text lowercase. Preserve source casing for names and external data; use an explicit display exception where casing carries meaning.
- Use `atlas-h1` for the page title, `atlas-h2` for major sections, `atlas-h3` / `atlas-panel-title` for panels and `atlas-h4` for cards. `atlas-subtitle` / `atlas-panel-copy` introduce a panel; `atlas-body` is normal copy. Use `atlas-meta` for facts, `atlas-caption` for help and `atlas-overline` / `atlas-utility` for short tracked labels. Keep important instructions at a readable size and contrast.
- The spacing unit is `4px`; `atlas-shell-edge-buffer` supplies horizontal gutters of `clamp(0.25in, 5vw, 0.75in)`. The global header-height token is `96px`; it is not the measured height of every header. Keep related fields together and leave a larger gap between sections. At narrow widths, stack secondary columns without hiding the task's action or status.
- Use `atlas-surface-raised` for inset content, `atlas-surface-panel` for a panel or drawer and `atlas-surface-shell` for large containers. `atlas-divider` separates content within a surface. The shared `--atlas-radius-*` values are `14px` for controls, `16px` for cards, `24px` for panels and `30px` for shells. Subtle tonal changes and borders communicate nesting without heavy shadows.

## Controls and interaction

- Compose the [shared primitives](../src/features/atlas2026/components/AtlasPrimitives.tsx): `AtlasPanel`, `AtlasInsetCard`, `AtlasStatusPill`, `AtlasTextButton`, `AtlasTextLink`, `AtlasIconButton`, `AtlasPlusButton` and `AtlasCloseButton`. Text buttons use the sign-line motif; icon-only buttons omit the line and need an accessible name. Use `--button-border-color` for an existing semantic accent. Put a label or icon alongside critical state changes.
- Standard fields use `atlas-input`, `atlas-select` or `atlas-textarea`; existing admin forms also use `atlas-admin-input`. They are dark, light-lettered fields with subtle borders. Focus turns the border and ring white. Buttons have a visible keyboard focus outline; disabled actions must not depend on hover to explain why they are unavailable.
- A capacity slider has a light thumb on a quiet track. Show the selected number and provide numeric entry alongside pointer input. Keep input, selection and navigation usable by keyboard.
- Button transitions take `150ms`; enabled sign buttons brighten by a default factor of `1.18` on hover or press. Use movement for feedback, not to delay actions. The weekly regulation review badge suppresses its pulse when reduced motion is requested.

For a rendered contrast check after building the web app, [the offline control-color test](../scripts/test-site-control-colors.py) covers default controls, active admin navigation, the Coordinator badge, a semantic action and field focus.

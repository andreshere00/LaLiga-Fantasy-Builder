# Design system contract

The visual layer every UX decision must be expressed through. Source of truth:
`frontend/src/styles/` and `frontend/src/components/ui/`. If this file and the code disagree, the
code wins; update this file.

## Contents

- Foundations: colour tokens, typography, shape, spacing, motion
- Primitives and when to use them
- Layout and responsive behaviour
- Copy and localisation
- Accessibility baseline

## Foundations

### Colour tokens (`design-system.css`)

Use roles, not hex values. Every role below has a dark-theme value under
`:root[data-theme="dark"]`, so using the token gives you dark mode for free.

| Token | Role |
|-------|------|
| `--fb-primary` | Brand red-coral. Primary action fill, active nav/tab underline, current page. Use sparingly |
| `--fb-on-brand` / `--fb-ink-on-status` | Black text on primary/status fills |
| `--fb-coral` / `--fb-on-coral` | Hover and selected surfaces (`--fb-selected`, `--fb-selected-text`) |
| `--fb-secondary` | Body text |
| `--fb-tertiary` | Headings and strongest text |
| `--fb-muted` | Helper text, metadata, placeholders |
| `--fb-bg`, `--fb-bg-start` | Page background (gradient start) |
| `--fb-surface` | Panels, cards, dialogs, popovers, inputs |
| `--fb-subtle` | Secondary buttons, table headers, row hover |
| `--fb-line` | Hairline borders and separators |
| `--fb-control-line` | Input and outline-button borders |
| `--fb-focus` | Focus outline (black in light, white in dark) |
| `--fb-success`, `--fb-warning`, `--fb-failure` | Status; always paired with text or icon |
| `--fb-cyan`, `--fb-purple` | Accents (switch on, scrollbar, charts); not for actions |

shadcn semantic aliases (`--primary`, `--muted-foreground`, `--border`, `--ring`, `--radius:0`, …)
map onto these tokens, so ported shadcn code resolves to house colours. Prefer the `--fb-*` names in
new CSS.

### Typography

- **Anton** (display): `h1–h3`, `.fb-title` (24–32px, fluid), `.fb-section-title` (20px). Always
  uppercase, weight 400, `letter-spacing:.03em`, colour `--fb-tertiary`. Fallback
  `"Arial Narrow", sans-serif`.
- **LALIGA Text** (body, forms, buttons, tooltips, chart labels): `var(--fb-font-body)`. The file is
  a static Regular face; bold/italic are browser-synthesized, so use weight changes sparingly
  (500–600 for labels/buttons is the established maximum).
- Base size `--fb-font-size-body` scales 14→16px; line height 1.5.
- Small type: `.fb-label` (12px uppercase), `.fb-helper` (12px muted). 12px is the floor.
- Widget scale (fixtures, standings): `--fb-widget-font-title` 20px, `--fb-widget-font-body` 14px,
  `--fb-widget-font-meta` 12px, normal letter spacing.
- Numbers that are compared (points, money, metrics) use `font-variant-numeric: tabular-nums`.
- Buttons and nav labels: uppercase, 14px, `letter-spacing:.01em`.

### Shape and depth

- `border-radius:0` everywhere (buttons are enforced with `!important` globally). Circles are
  reserved for avatars, spinners and pulse rings.
- No `box-shadow`. Depth comes from `--fb-surface` on `--fb-bg` plus 1px `--fb-line` borders.
- Panels: `.fb-panel` (1px border, 20px padding). Dialog padding 24px (20px on phones).

### Spacing

Spacing follows multiples of 4px (4, 8, 12, 16, 20, 24). Gaps inside a group are smaller than gaps
between groups, which is how proximity grouping is expressed.

### Motion

- Tokens: `--fb-motion-fast` 120ms, `--fb-motion-base` 200ms, `--fb-motion-slow` 280ms,
  `--fb-ease-out` (enter), `--fb-ease-in` (exit), `--fb-color-duration` 160ms for colour changes.
- Enter with ease-out at base duration; exit shorter with ease-in.
- Route transitions animate opacity only; transforms would trap fixed/sticky children.
- `prefers-reduced-motion: reduce` zeroes all durations globally; never rely on motion to convey
  information.

## Primitives and when to use them

| Need | Use | Notes |
|------|-----|-------|
| Command | `Button` (`variant`: default/secondary/outline/ghost/destructive; `size`: sm/default/lg/icon) | `loading` + `loadingLabel` for pending; `aria-disabled` keeps it focusable for explanations |
| Navigation styled as a button | `buttonVariants()` on a React Router `Link` | Keeps link semantics |
| Modal decision or form | `Dialog` (`layout="dialog"` or `"sheet"`) | `title`, `description`, `initialFocus`, `busy`, `footer`; sheet becomes a bottom panel on phones |
| Form field | `Field`, `FieldLabel`, `FieldDescription`, `FieldError`, `Input`, `NativeSelect` | Wire `aria-describedby` and `aria-invalid` with stable IDs |
| Numeric amount | `NumericCounterField` | Steppers plus typed input |
| Short contextual help | `Help` (Base UI tooltip) | Works on hover, focus and Escape; not for essential info |
| Toast feedback | `notify(messageKey, "success" \| "error")`, `notifyEvent(id, key)` | Pass a translation key; it translates at render |
| Loading | `Skeleton` for layout-shaped placeholders, `PulseRing` for indeterminate waits | Both respect reduced motion |
| Tabular data | `Table*` primitives, `.fb-table` | Phones switch to labelled cards (see Market/Players) |
| Lists of comparable entities | `RichRow`, `ComparisonList.css` | Shared Market/Players row/card styling |
| Grouped key numbers | `.fb-metric-grid`, `ValueBox` | `dt` label + tabular `dd` value |
| Segmented choice | `ToggleGroup` / `.fb-toggle` | `aria-pressed`, selected shown beyond colour |
| Switch between peer views | `Tabs` / `.fb-tabs` | Base UI tabs; arrow keys move, active tab underlined |
| Pages of results | `NumberPagination` | Distinguish visible page from total matches |
| Progress toward a goal | `Progress`, `ProgressLabel` | |
| Section navigation | `.fb-section-tabs` | Sticky under the header; equal icon-over-label tabs on phones |
| Scroll container | `ScrollArea` | Bounded areas keep their headers visible |
| Club/competition crest | `BadgeImage` | Fallback candidates are handled for you |

## Layout and responsive behaviour

- Most-used width breakpoints: `max-width` 600, 700, 800, 1000 and 1100px (plus 640px for section
  tabs and `max-height:500px` for landscape phones). Reuse these instead of adding new one-off
  values. The Playwright suite checks 375, 800, 1024 and 1440px widths in both themes.
- ≤1000px: main navigation (Lineup, Market, Players, Teams) is a bottom bar honouring safe-area
  insets; toasts lift above it. Tables become labelled cards.
- Sticky layers: app header, then page titles/section tabs beneath it using
  `--app-header-height`. Menus and dialogs sit above sticky layers.
- Phones: no horizontal page scroll except deliberate, bounded table scrollers with pinned
  identity columns.

## Copy and localisation

- All user-visible strings: `t("English source message", params?)` with matching keys in
  `src/i18n/en.json` and `src/i18n/es.json`. Components that render copy call `useTranslation()`.
- Primitives render the labels they are given; the feature owns its copy.
- Club, player and manager names are never translated.
- Spanish uses Fantasy vocabulary: plantilla, jornada, puja, titularidad, cláusula.
- Spanish strings run ~20–30% longer: layouts must wrap, not truncate critical text.
- Action labels are verbs naming the effect ("Place bid", "Send offer", "Withdraw player").

## Accessibility baseline

- 44 × 44px minimum targets; focus outline `2px solid var(--fb-focus)` offset 3px.
- Native elements first; Base UI supplies ARIA for composite widgets.
- Selected/active state uses underline or border in addition to colour; `forced-colors` handled
  for toggles.
- Dialogs: deliberate initial focus, focus returns to the trigger, Escape/backdrop disabled while
  `busy`.
- Live feedback: toasts are announced; pending buttons expose `aria-busy`.

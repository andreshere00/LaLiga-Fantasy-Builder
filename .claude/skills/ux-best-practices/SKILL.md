---
name: ux-best-practices
description: >-
  UX rules for every frontend change in LaLiga Fantasy Builder (`frontend/`): apply the Laws of UX
  (lawsofux.com) through this repo's React 19 + TypeScript + Vite stack, its shadcn-style components
  built on Base UI, plain-CSS `fb-` design system, Anton/LALIGA Text fonts, light/dark tokens and
  en/es copy. Use whenever you create, change or review a page, component, dialog, form, table,
  widget, style, copy string or interaction under `frontend/src`, even when the request does not
  mention UX, and when asked for a UX review, critique, accessibility, responsive or performance
  audit of the frontend (heuristic walkthrough, WCAG 2.2 AA, severity-ranked report).
---

# UX best practices for LaLiga Fantasy Builder

Every frontend implementation in this repo follows the [Laws of UX](https://lawsofux.com/),
expressed through the house design system. The laws decide *what* the interface should do for
people; the design system decides *how* it looks and which primitive builds it. When both apply,
satisfy the law using the existing primitive and tokens, never by inventing a new visual language.

People using this app are Fantasy managers making time-pressured, money-like decisions (bids,
clause payments, sales, lineups before kickoff) on phones and desktops, in Spanish or English.
Optimise for fast, confident, reversible-where-possible decisions.

## Stack you are designing within

- React 19 + TypeScript + Vite (Bun). TanStack Query for server state, React Router 7, i18next.
- **shadcn-style components, ported to `@base-ui/react`** (not Radix) and styled with **plain CSS**
  (no Tailwind, no CSS-in-JS). Local primitives live in `frontend/src/components/ui/`.
- Design tokens and component classes: `frontend/src/styles/design-system.css`; fonts:
  `fonts.css`; base type and theme: `tokens.css`, `global.css`, `theme.ts`.
- Feature code lives in `frontend/src/features/<domain>/` with a co-located `.css` file.

Read [references/design-system.md](references/design-system.md) before touching styles or building
a new component. Read [references/laws-of-ux.md](references/laws-of-ux.md) for the full set of 30
laws with repo-specific "do / don't" guidance; the summary below covers what bites most often.
When asked to audit, critique or review (not to build), follow
[references/audit.md](references/audit.md) instead of improvising a review.

## Workflow for any frontend change

1. **Reuse first (Jakob's Law, Law of Similarity).** Look in `components/ui/`, `components/` and the
   sibling feature folder for an existing primitive or pattern (`Button`, `Dialog`, `Field*`,
   `Help`, `Table`, `Card`, `ToggleGroup`, `NumberPagination`, `Skeleton`, `PulseRing`, `notify`,
   `ValueBox`, `ComparisonList.css`, `.fb-section-tabs`, `.fb-metric-grid`). Extend it before
   creating a new one. A new primitive goes in `components/ui/` following the shadcn file shape:
   wrap the `@base-ui/react` part, named function export, `className = ""` passthrough, an `fb-`
   class, its own co-located `.css` import, and the "Adapted from shadcn/ui … (MIT). See
   shadcn-LICENSE.md." header when the code derives from shadcn.
2. **Name the user goal and the primary action** of the screen or dialog. There is one visually
   primary action per view (Von Restorff); everything else is secondary/outline/ghost.
3. **Check the laws** in the checklist below against the change. For non-trivial UI, state in your
   summary which laws drove the design decisions.
4. **Build with tokens only.** No hex colours, ad-hoc font stacks, border radii, shadows or
   durations in feature CSS; use the `--fb-*` variables and `fb-` classes.
5. **Cover both languages and both themes.** Every user-visible string goes through `t()`, with
   entries in `src/i18n/en.json` and `src/i18n/es.json`. Verify light and dark.
6. **Verify** from `frontend/`: `bun run lint`, `bun run test`, `bun run build`, and
   `bun run test:browser` when layout, focus or interaction changed (the suite runs both themes at
   375/800/1024/1440px). Add or extend a Vitest/Playwright test for new interactive behaviour.
7. **Document** visible behaviour changes in `docs/frontend.md` (and refresh the affected
   screenshots/captions in the same change, as that doc requires).

## Checklist (apply to every change)

**Decide fast — Hick's Law, Choice Overload, Miller's Law, Cognitive Load, Chunking**
- [ ] Few visible choices; long option sets are filtered, searched, grouped or progressively
      disclosed (disclosure uses the shared ▸/▾ marker). Sensible defaults pre-selected.
- [ ] Dense data is chunked into labelled groups (caption headings, `fb-metric-grid`, cards on
      phones) rather than one long undifferentiated list or row.
- [ ] Constraints the user needs (bid limits, budget, squad size, deadlines) are visible next to
      the control that uses them, never only on another panel (Working Memory).

**Reach easily — Fitts's Law**
- [ ] Every command target is at least 44 × 44px (enforced globally; do not override it smaller).
      Radio/checkbox/switch use their enclosing `<label>` as the target.
- [ ] Primary actions sit where the thumb/pointer already is: dialog footers right-aligned,
      phone navigation at the bottom, no tiny icon-only actions crowded together.
- [ ] Destructive or costly actions are spatially separated from frequent safe ones.

**Respond fast — Doherty Threshold, Flow**
- [ ] Feedback within 400 ms: pressed/hover state immediately, `Button loading` + specific
      `loadingLabel` + `aria-busy` for mutations, `Skeleton`/`PulseRing` for loads.
- [ ] Keep previous data visible while refetching (TanStack `staleTime`/placeholder data)
      instead of flashing to an empty state; closing dialogs keep their content while fading out
      (`useRetained`).
- [ ] No unnecessary interruptions: avoid modals for information, keep filters/drafts intact
      across language/theme switches and navigation.

**Look like what it is — Jakob's Law, Mental Model, Similarity, Prägnanz, Aesthetic-Usability**
- [ ] Standard web conventions: links navigate, buttons act, native semantics (`<button>`,
      `<a>`, `<label>`, `<table>`) before ARIA. Use Fantasy vocabulary users already know.
- [ ] Same thing, same look everywhere: identical meaning → identical component, colour and
      position across Lineup, Market, Players and Teams.
- [ ] Simple, square, flat shapes: `--radius:0`, 1px `--fb-line` borders, no shadows, no
      decorative gradients beyond the existing page background.

**Group visually — Proximity, Common Region, Uniform Connectedness**
- [ ] Related controls are close; unrelated groups separated by spacing, hairline separators or
      a bordered `fb-panel`, not by adding colour.
- [ ] A label, its description, its control and its error form one `Field` unit.

**Guide attention — Von Restorff, Selective Attention, Serial Position**
- [ ] Only the primary action uses `--fb-primary`; emphasis is rare so it stays meaningful.
- [ ] Status is never colour-only: pair colour with text, icon, underline or border
      (selected tabs/pagination use underline + border).
- [ ] Most important items first and last (nav order, row actions, key metrics leading a card).

**Forgive and protect — Postel's Law, Tesler's Law, Peak-End Rule**
- [ ] Inputs accept reasonable variants (either thousands separator and spaces in amounts via
      `parseIntegerAmount`, decimal comma in percentages, accents and case in search via
      `normalizeSearchText`) and normalise them; outputs are formatted consistently
      (`api/format.ts`).
- [ ] The app absorbs complexity (computing max profitable bid, deadlines, eligibility) rather
      than pushing it onto the user; explain why an action is unavailable instead of hiding it.
- [ ] Money/irreversible actions are user-confirmed in a `Dialog` whose confirm button names the
      effect ("Place bid", "Pay release clause"), with initial focus on Cancel for destructive
      flows and dismissal blocked while `busy`.
- [ ] Success and failure end on a clear, specific `notify()` message; errors say what happened
      and what to do next, never raw upstream text.

**Finish what was started — Goal-Gradient, Zeigarnik, Parkinson's Law**
- [ ] Multi-step flows show progress (selection counts, `Progress`, step state) and remember
      drafts so interrupted work can be resumed.
- [ ] Time-boxed actions (market expiry, kickoff, bid deadlines) show the remaining time
      (`useNow`) so the user can plan, without manufactured urgency.

**Keep it lean — Occam's Razor, Pareto, Paradox of the Active User, Cognitive Bias**
- [ ] Remove anything that does not serve the user goal; optimise the 20% of flows used 80% of
      the time (lineup editing, market scanning, bidding).
- [ ] Help is inline and contextual (`Help` tooltip, `FieldDescription`, empty-state copy), not
      a manual. Users start without reading.
- [ ] Do not exploit biases: no dark patterns, fake scarcity, pre-checked costly options or
      misleading anchoring of amounts.

## Non-negotiable house rules

These are enforced by global CSS or existing tests; do not work around them.

- Rectangular corners on every button and button-styled link, including portaled overlays.
- Links never show underlines; focus stays visible (`2px solid var(--fb-focus)`, offset 3px).
- Headings use Anton, uppercase, weight 400, `letter-spacing:.03em`; body/actions use
  `var(--fb-font-body)` (LALIGA Text). Never load another font or use other weights for Anton.
- Primary buttons: coral/red `--fb-primary` with black `--fb-on-brand` text; hover is coral.
- Light is default; dark via `:root[data-theme="dark"]`. Every new colour must come from tokens
  that already have a dark value, and portaled content must follow the theme.
- `prefers-reduced-motion` zeroes motion; use `--fb-motion-*` and `--fb-ease-*` tokens, and
  animate opacity (not transforms) on containers holding fixed/sticky descendants.
- Phones (≤1000px) use the bottom navigation; content must not be covered by it or by sticky
  headers (use `--app-header-height`).
- Market mutations (bids, clauses, sales, shields) happen only on explicit user confirmation.
- All copy through `t()`; club, player and manager names stay verbatim; Spanish copy uses
  Fantasy terms (plantilla, jornada, puja, titularidad, cláusula).

## Reporting

When you finish a frontend change, include a short "UX notes" line in your summary listing the
laws that shaped the change and any deliberate trade-off (for example, "Hick's Law: moved
rare filters behind a disclosure; Fitts's Law: kept 44px targets in the dense table"). When asked
for a UX review of a diff, report findings grouped by law, each with the file and line, the user
impact, and the concrete fix using the existing primitives. For a flow or full audit, use the
severity-ranked report in [references/audit.md](references/audit.md): audit the mocked app, stop
at every Fantasy confirmation dialog, and never confirm a write.

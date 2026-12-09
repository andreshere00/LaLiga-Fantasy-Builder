# UX audit procedure

Use this when asked to audit, critique or review the frontend (a screen, a flow, a PR, or the whole
app). It complements the build-time checklist in `SKILL.md`: the checklist stops problems being
introduced, this procedure finds the ones already there. Heuristics and automated checks predict
problems; they do not measure real users. Say so in the report.

## Contents

- Choose a mode
- Safe setup (read this first)
- Task flows to walk
- Pass 1: heuristic walkthrough
- Pass 2: accessibility (WCAG 2.2 AA)
- Pass 3: performance and responsive (including phone-specific checks)
- Severity and effort
- Evidence and report

## Choose a mode

Keep critique and technical checks separate, then merge them into one report.

| Mode | Scope | Passes |
|------|-------|--------|
| **PR review** | Files changed in the diff only | Checklist in `SKILL.md`, then Pass 1 and 2 on the touched screens |
| **Flow audit** | One task flow end to end | Pass 1, 2 and 3 on that flow |
| **Full audit** | Every flow below | All passes; slow, so ask before starting |

## Safe setup (read this first)

- Audit against the **mocked app**, not production: Playwright with `mockApplication` from
  `frontend/e2e/fixtures.ts` (dev server on `127.0.0.1:3100`), or the built-in browser on the
  local dev app (`bun run dev:all`, `http://localhost:3000`). Never sign in to production with the
  user's real LaLiga account and never enter credentials.
- **Stop at the confirmation dialog** for every Fantasy write (bid, clause, sale, offer, shield,
  armed auto-market rule). Review the dialog, then cancel. Never confirm a write, even against the
  local stack.
- Screenshots and traces go to the scratchpad or `frontend/test-results/` (git-ignored). Do not
  commit them. Only product captures refreshed on purpose go to `docs/images/`.
- Do not install third-party audit skills, plugins or MCP servers during an audit. Their criteria
  are already folded in below; if a missing tool would help, propose it in the report.

## Task flows to walk

The user is a Fantasy manager under time pressure, on a phone first (375px) and desktop second,
in Spanish or English. Walk these in priority order (Pareto):

1. **Set the lineup before kickoff** — `/`: pick formation, place and swap players, read fixtures
   and weather, save.
2. **Scan the market and bid** — `/market`: filter, read value and clause, open the bid dialog,
   check limits and cash, reach the confirm button (then cancel).
3. **Find and compare a player** — `/players` then `/players/:playerId`: search with accents,
   filter, open detail, read form, radar, news and injuries, including a partial
   `segment_errors` result.
4. **Scout a club** — `/teams` and `/teams/:clubId`: dossier, predicted lineup, favourites and
   alerts dialog (`?scouting=`).
5. **Arm an auto-market rule** — the auto-market tabs: read the confirmation text, which names the
   write it authorises.
6. **First run and recovery** — sign-in, LaLiga pairing, access gates, `needs_reauth`, signed-out
   deep links.
7. **Switch language and theme mid-task** — drafts and filters must survive.

For each flow, check the states, not only the happy path: loading, empty, error with retry,
partial data, expired session, offline, long Spanish strings, and an empty squad or full budget.

## Pass 1: heuristic walkthrough

Run each flow at **375px and 1440px**, in **light and dark**, in **es and en**. For every finding,
name the heuristic and the law from `laws-of-ux.md` that explains it.

| Nielsen heuristic | Check in this app | Related laws |
|-------------------|-------------------|--------------|
| 1. Visibility of system status | Pending buttons show `loadingLabel` and `aria-busy`; skeletons on load; remaining time on expiring items; save state of the lineup | Doherty, Flow |
| 2. Match with the real world | Fantasy vocabulary (plantilla, jornada, puja, cláusula); money formatted like Fantasy; no raw API terms | Mental Model, Jakob |
| 3. User control and freedom | Cancel on every dialog, Escape works unless `busy`, drafts survive navigation, undo or clear reset where possible | Postel, Peak-End |
| 4. Consistency and standards | Same meaning → same component, colour and position across Lineup, Market, Players, Teams | Similarity, Jakob |
| 5. Error prevention | Limits shown beside the control, confirm button names the effect, costly options never pre-checked | Tesler, Working Memory |
| 6. Recognition over recall | Constraints visible where used, filter state visible, labels over icon-only actions | Working Memory, Miller |
| 7. Flexibility and efficiency | Search, favourites, prefetch, keyboard path for the 20% of flows used 80% of the time | Pareto, Paradox of the Active User |
| 8. Aesthetic and minimalist design | One primary action per view, no decorative extras, rare emphasis | Occam, Von Restorff |
| 9. Help users recover from errors | Message says what happened and what to do next, never raw upstream text; retry present | Peak-End, Tesler |
| 10. Help and documentation | Inline `Help`, `FieldDescription`, empty-state copy; no manual needed | Paradox of the Active User |

Also run a short **cognitive walkthrough** per flow: at each step ask whether the user will notice
the right control, connect it to their goal, and understand the feedback. A "no" is a finding.

## Pass 2: accessibility (WCAG 2.2 AA)

Automated tools catch roughly 30–50% of WCAG failures, so the manual checks below are required,
not optional. `@axe-core/playwright` is not a dependency of this repo; if the user wants automated
scans, propose adding it as a devDependency instead of adding it during the audit.

- **Keyboard only**: every control reachable and operable in a logical order; no traps outside
  dialogs; dialogs trap focus, set deliberate initial focus and return focus to the trigger.
- **Focus visible and not obscured** (2.4.7, 2.4.11): the `--fb-focus` outline is never hidden
  under the sticky header or the phone bottom navigation.
- **Target size** (2.5.8): the house minimum of 44 × 44px is stricter than WCAG's 24px; flag any
  target below it (see the exact exceptions under the phone-specific checks).
- **Contrast** (1.4.3, 1.4.11): body text 4.5:1, large text and UI boundaries 3:1, in both
  themes. Check coral fills with black text, `--fb-muted` helper text, placeholders, disabled and
  selected states, and status colours on both backgrounds.
- **Not colour-only** (1.4.1): status, selection and deltas have text, icon, underline or border.
- **Names, roles, values** (4.1.2): icon-only buttons have accessible names, form controls have
  labels, errors are associated with their inputs, tables keep header semantics when they become
  cards on phones.
- **Announcements** (4.1.3): `notify()` toasts and async results are announced; `aria-busy` is set
  while pending.
- **Reflow and zoom** (1.4.10, 1.4.4): no horizontal page scroll at 320px or 200% zoom, except the
  bounded table scrollers; text resizes without clipping, especially long Spanish strings.
- **Motion** (2.3.3): `prefers-reduced-motion` stops all non-essential movement.
- **Language** (3.1.1): `document.documentElement.lang` follows the selected language.
- **Consistent help and redundant entry** (3.2.6, 3.3.7): help is in the same place on every
  screen; filters and drafts are not asked for twice.
- **Forced colours**: toggles and selected states stay distinguishable.

## Pass 3: performance and responsive

- Widths 375, 800, 1024 and 1440px, both themes (the `responsive-audit` and `design-system` e2e
  specs already cover several of these; run them, do not rewrite them).
- Landscape phone (740 × 360): sticky and fixed chrome covers at most 40% of the viewport.
- Core Web Vitals on the main routes: LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1. Typical culprits here:
  crests and portraits without reserved size, late-loading tables shifting layout, long lists
  without pagination, chunks loaded on first click instead of warmed by `useRoutePrefetch`.
- Check `bun run build` output for oversized chunks on the routes users open first.
- Lighthouse or DevTools traces are optional; use them only if a connected browser tool is already
  available, and report the numbers with the device profile used.
- SEO is out of scope: the app is behind sign-in.

### Phone-specific checks

This is a responsive web app, not a native one, so Apple HIG and Material 3 do not apply as
rules; only WCAG, the house design system and browser behaviour do. The 44px house target already
covers the iOS (44pt) and Android (48dp) guidance closely enough; do not flag 44–47px targets as
failures on that basis.

- **Widths**: 320, 375 and 768px with no horizontal page scroll (the e2e suite already runs 320
  and 375; add 768 when auditing the tablet layout). Layout must change when content needs it, not
  for named devices.
- **Target size, exact rules** (WCAG 2.5.8): 24 × 24 CSS px at AA, or smaller with enough spacing
  (a 24px circle centred on the target touches no other target). Inline links in text and
  browser-native controls are exempt. Targets inside a dialog opened by interaction are not
  exempt once it is on screen. 44px (2.5.5, AAA) stays the house rule.
- **Safe areas**: content, bottom navigation, toasts and sheet dialogs clear the notch and home
  indicator (`env(safe-area-inset-*)`). Check landscape too, where insets move to the sides.
- **Viewport units**: `100vh` on the page shell (`global.css` `body`, `.app-shell`) ignores the
  collapsing mobile address bar; prefer `dvh`/`svh` where a full-height layout depends on it.
  `index.html` must never gain `maximum-scale` or `user-scalable=no`.
- **Keyboard over forms**: with the virtual keyboard open, the focused field, its error and the
  confirm button stay reachable (bid amount, filters, search). Fields use the right `inputMode`,
  `autoComplete` and `enterKeyHint`.
- **Text size**: sizes in relative units; layouts survive 200% text zoom and larger system font
  size without clipped or overlapping text (1.4.4), especially long Spanish strings.
- **Overlays**: no accidental dismissal. Tapping outside or swiping must not discard a draft bid
  or filter; dialogs that are `busy` ignore Escape and backdrop taps. Prefer a dialog over a
  second stacked overlay.
- **Back gesture and browser Back**: closing a dialog, leaving a tab or a deep link returns to
  the previous state instead of leaving the app; `?scouting=` and filter state survive reload.
- **No hover-only information**: anything revealed on hover (tooltips, `Help`, row actions) has
  a tap and keyboard equivalent. `:hover` styles in `design-system.css` are decoration only.
- **Tables and long lists**: phone cards keep the identity column and the key metric first;
  pagination is preferred to infinite scroll for lists people compare or return to.
- **Network and orientation**: throttle to a slow connection and check skeletons, retry and
  cached data; rotate to landscape (740 × 360 is covered by an e2e test).
- **Real devices**: browser emulation is a first pass only. Repeat flows 1 and 2 on at least one
  real iPhone and one real Android phone, because keyboard, gestures, address-bar behaviour and
  performance differ. If no device is available, say so in the report as not covered.

## Severity and effort

Rate each finding on both axes, then order by severity, then by lowest effort.

| Severity | Meaning |
|----------|---------|
| **Blocker** | Prevents completing a flow, risks a wrong money action, loses data, or locks out keyboard or screen-reader users |
| **Major** | Completed with real difficulty, or a likely wrong decision (hidden limit, ambiguous confirm text) |
| **Minor** | Friction or inconsistency that people recover from quickly |
| **Polish** | Cosmetic or an improvement with no user cost today |

| Effort | Meaning |
|--------|---------|
| **S** | Copy, token or one-component change using existing primitives |
| **M** | A feature folder change plus tests |
| **L** | New primitive, flow redesign, or backend support |

## Evidence and report

Every finding carries evidence, so it can be reproduced and fixed without re-auditing:

- `file:line` of the cause when it is in code (link it), or the route and element otherwise.
- Viewport, theme and language where it appears, and the screenshot path if one was taken.
- The heuristic and law it breaks, and the WCAG criterion for accessibility findings.
- The user impact in one sentence.
- The fix using an existing primitive or token, with its severity and effort.

Use this structure and produce **one** report, not one per pass:

```markdown
# UX audit — <scope> — <date>

**Mode / flows covered / what was not covered** (be explicit; say what stayed manual)

## Summary
Counts per severity, the three fixes with the best value, and the overall verdict.

## Blockers
### <short title> — S/M/L
- Where: `path:line` · route · 375px · dark · es
- Breaks: Heuristic 5 (error prevention), Tesler's Law, WCAG 3.3.4
- Impact: <one sentence>
- Fix: <existing primitive or token>

## Major / Minor / Polish
(same shape)

## Passed
Short list of what was checked and is fine, so it is not re-checked next time.

## Validate with people
The 2–3 findings worth testing with about five real managers, since this audit predicts problems
but does not measure them.
```

Do not fix findings during the audit unless the user asks. After approval, fix in atomic commits
following the `commit` skill and the build-time checklist in `SKILL.md`.

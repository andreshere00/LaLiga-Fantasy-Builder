# Laws of UX applied to LaLiga Fantasy Builder

All 30 laws from [lawsofux.com](https://lawsofux.com/), in the site's order. Each entry gives the
law in one line, then how it applies to this app's React + Base UI + `fb-` design system.

## Contents

1. Aesthetic-Usability Effect · 2. Choice Overload · 3. Chunking · 4. Cognitive Bias ·
5. Cognitive Load · 6. Doherty Threshold · 7. Fitts's Law · 8. Flow · 9. Goal-Gradient Effect ·
10. Hick's Law · 11. Jakob's Law · 12. Law of Common Region · 13. Law of Proximity ·
14. Law of Prägnanz · 15. Law of Similarity · 16. Law of Uniform Connectedness · 17. Mental Model ·
18. Miller's Law · 19. Occam's Razor · 20. Paradox of the Active User · 21. Pareto Principle ·
22. Parkinson's Law · 23. Peak-End Rule · 24. Postel's Law · 25. Selective Attention ·
26. Serial Position Effect · 27. Tesler's Law · 28. Von Restorff Effect · 29. Working Memory ·
30. Zeigarnik Effect

---

### 1. Aesthetic-Usability Effect
People perceive attractive design as more usable, and tolerate minor issues in it.
- **Do:** keep the house look intact: Anton uppercase headings, LALIGA Text body, square flat
  surfaces, consistent spacing, crisp crests and portraits (`BadgeImage`, 84 × 112px portraits).
- **Don't:** use polish to hide usability problems; a beautiful screen still needs to pass the
  rest of this list. Don't add one-off visual flourishes that break consistency.

### 2. Choice Overload
Too many options at once overwhelm people.
- **Do:** pre-select sensible defaults (builder recommendations start checked; dependent options
  start off), offer search and filters for the player catalogue and market, paginate large sets.
- **Don't:** show every filter, column and option at once on a phone.

### 3. Chunking
Break information into meaningful groups.
- **Do:** group by captions (Preferences / League / Account), `fb-metric-grid` rows for score,
  cash, squad size and value, labelled cards on phones, formatted amounts (`formatEuro`).
- **Don't:** render long unbroken rows of numbers or paragraphs of instructions.

### 4. Cognitive Bias
Systematic thinking errors affect perception and decisions.
- **Do:** present amounts neutrally and in context (market value next to a bid, loss shown for
  immediate sales), label averages explicitly ("season average"), keep costly options opt-in.
- **Don't:** use dark patterns: fake urgency, confirmshaming, pre-checked paid actions, anchoring
  a bid on an inflated number, or hiding the downside of an action.

### 5. Cognitive Load
The mental effort an interface demands should be as low as possible.
- **Do:** one primary task per view, persistent labels (no placeholder-only fields), inline
  validation next to the field, consistent iconography (`NavIcon`, `currentColor` icons).
- **Don't:** require users to remember data across screens or decode unexplained abbreviations;
  add a `Help` tooltip or a column label instead.

### 6. Doherty Threshold
Interaction under ~400 ms keeps people engaged.
- **Do:** instant hover/press states (160 ms colour transitions), `Button loading` with a specific
  `loadingLabel` for mutations, `Skeleton` shaped like the final layout, cached queries with
  `staleTime`, route prefetching (`useRoutePrefetch`), optimistic local drafts for lineup edits.
- **Don't:** block the whole page with a spinner for a partial refresh, or leave a click without
  visible acknowledgement.

### 7. Fitts's Law
Target acquisition time depends on distance and size.
- **Do:** ≥44 × 44px targets (global CSS), whole-label hit areas for checkbox/radio/switch,
  clickable table headings for filters, bottom navigation on phones, primary dialog action at the
  footer end.
- **Don't:** shrink targets in dense tables, place a destructive action next to a frequent one,
  or rely on tiny icon-only buttons without a label or tooltip.

### 8. Flow
Energised focus is fragile; avoid breaking it.
- **Do:** keep filters, drafts and scroll position across language/theme changes and
  navigation; keep Build/Close outside scrolling builder content; use non-blocking toasts for
  confirmations of completed actions.
- **Don't:** open modals for purely informational messages, auto-dismiss something the user is
  still reading, or reset form state on a background refetch.

### 9. Goal-Gradient Effect
Motivation increases as people near a goal.
- **Do:** show progress and remaining steps: selection counts in the builder, `Progress` bars,
  "X of Y" pagination, lineup slots filled vs needed, budget remaining at kickoff.
- **Don't:** hide how close the user is to completing a lineup or reaching a valid state.

### 10. Hick's Law
Decision time grows with the number and complexity of choices.
- **Do:** limit top-level navigation to the four destinations; use progressive disclosure (the
  ▸/▾ disclosure marker) for advanced options; highlight the recommended choice.
- **Don't:** put many equally weighted buttons side by side; split them into primary + overflow.

### 11. Jakob's Law
Users expect your app to work like the others they know.
- **Do:** follow the official LaLiga Fantasy and common web conventions: tabs look like tabs,
  links navigate, Escape closes dialogs, the logo returns home, tables sort/filter from headers,
  native `<select>` on mobile when appropriate.
- **Don't:** invent novel interaction patterns or re-skin a standard control so it no longer
  looks like itself.

### 12. Law of Common Region
Elements inside a shared boundary are seen as a group.
- **Do:** use `fb-panel`/`Card` borders, `.fb-input-group`, table rows and dialog sections to
  bind related content.
- **Don't:** nest bordered boxes inside bordered boxes; one level of region is usually enough
  (prefer captions and hairlines inside a panel).

### 13. Law of Proximity
Things close together are seen as related.
- **Do:** keep label → control → helper → error within one `Field` (8px gap) and put larger gaps
  (16–24px) between groups; keep an avatar beside its manager name.
- **Don't:** separate an action from the item it affects, or space unrelated items evenly with
  related ones.

### 14. Law of Prägnanz
People interpret complex visuals in the simplest form.
- **Do:** simple geometric forms: square controls, single-weight hairlines, clear pitch
  formation layout, uncluttered charts (Recharts) with direct labels.
- **Don't:** add decorative layers, overlapping badges or ambiguous icons that need decoding.

### 15. Law of Similarity
Similar-looking elements are perceived as related.
- **Do:** same function → same component and style across Lineup, Market, Players and Teams
  (shared `ComparisonList.css`, `Button` variants, status colours). Positions, status badges and
  money values look identical wherever they appear.
- **Don't:** style a link like a button unless it uses `buttonVariants`, or give two different
  actions the same look.

### 16. Law of Uniform Connectedness
Visually connected elements are seen as more related.
- **Do:** connect related items with shared rows, lines and section tabs; tie a tooltip or popover
  to its trigger with positioning offset; keep form-history chips in one strip.
- **Don't:** visually connect unrelated items (e.g., a continuous line that spans two different
  data sets).

### 17. Mental Model
Users act on what they believe the system does.
- **Do:** use the Fantasy vocabulary and flow the user already knows (jornada, puja, cláusula,
  titularidad); make lineup PUT semantics feel like "save my whole lineup"; distinguish clearly
  between market value, bid and release clause.
- **Don't:** expose internal identifiers or backend concepts (`playerTeamId`, segment errors) in
  the UI.

### 18. Miller's Law
Working memory holds roughly 7 ± 2 items; organise content accordingly.
- **Do:** keep groups to a handful of items (four main nav tabs, compact metric rows), chunk long
  lists with headings and pagination.
- **Don't:** treat "7" as a hard limit to cut useful content; chunk instead.

### 19. Occam's Razor
Prefer the simplest solution that works.
- **Do:** reuse an existing primitive, remove redundant labels and duplicate information (e.g.,
  value details shown once, not under both Value and Actions), prefer native elements.
- **Don't:** add a new component, state store or animation when an existing one does the job.

### 20. Paradox of the Active User
Users don't read manuals; they start using the software immediately.
- **Do:** make the UI self-explanatory: empty states explain the next step, disabled controls say
  why (keep them focusable with `aria-disabled`), `FieldDescription` sits under the field, `Help`
  explains jargon in place.
- **Don't:** rely on onboarding tours, separate help pages or docs to make a feature usable.

### 21. Pareto Principle
~80% of effects come from ~20% of causes.
- **Do:** prioritise speed and polish for the core loops: set lineup, scan market, bid/sell,
  check player form. Put the most-used data in the first visible columns and card lines.
- **Don't:** spend equal space and attention on rarely used options.

### 22. Parkinson's Law
Tasks expand to fill the time available.
- **Do:** shorten tasks: autofill and defaults (bid at market value or max profitable bid),
  remembered preferences (`lfb-theme`, `lfb-language`), one-step confirmation dialogs with the
  amount pre-filled and focused, visible deadlines (`useNow`).
- **Don't:** add extra steps, confirmation chains or required fields that do not protect the user.

### 23. Peak-End Rule
Experiences are judged by their peak and their end.
- **Do:** make the high-stakes moments (placing a bid, paying a clause, saving a lineup, builder
  results) and the final state feel clear and reassuring: specific success toast, updated data
  immediately, focus returned to where the user was.
- **Don't:** end a flow with a vague message, a raw error, or a silent no-op.

### 24. Postel's Law
Be liberal in what you accept and conservative in what you send.
- **Do:** accept either grouping convention (`1.000.000` / `1,000,000`) and spaces in amounts
  (`parseIntegerAmount`), a decimal comma in percentages (builder minimum return),
  accent/case-insensitive search (`normalizeSearchText`), varied upstream
  data with graceful fallbacks (missing photo → person icon, missing crest → fallback). Output
  consistently formatted values.
- **Don't:** reject input for formatting the app could normalise, or show `undefined`/`NaN`/empty
  cells; render "–" or an explained empty state.

### 25. Selective Attention
People filter out what isn't relevant to their goal (banner blindness).
- **Do:** put critical warnings inline next to the affected action (e.g., immediate-sale loss,
  sealed-bid warnings), use the `fb-field-error` left border for errors, keep notices short.
- **Don't:** style important information like ads or banners, or bury it in a tooltip only.

### 26. Serial Position Effect
People best remember the first and last items in a series.
- **Do:** place the most important nav destinations and actions at the start and end, lead cards
  with the player identity and key number, put the primary action last in dialog footers.
- **Don't:** hide the key action in the middle of a long toolbar.

### 27. Tesler's Law
Some complexity is irreducible; the system, not the user, should carry it.
- **Do:** compute in the app what users would otherwise compute in their heads: max profitable
  bid, projected cash at kickoff, eligibility, fixture difficulty, remaining time.
- **Don't:** over-simplify by removing controls power users need; disclose them progressively.

### 28. Von Restorff Effect
The item that differs is the one remembered.
- **Do:** one `--fb-primary` action per view; highlight only what truly needs attention
  (immediate sales, current fixture, warnings). Pair the difference with text or an icon.
- **Don't:** highlight many things at once, or rely on colour alone (colour-blind users,
  forced-colours mode).

### 29. Working Memory
Temporary storage for information needed to complete a task.
- **Do:** keep needed information on screen at decision time: bid limits next to the amount,
  player summary inside the bid dialog, selection count persistent while searching, column
  headers visible in bounded scroll areas.
- **Don't:** make users switch tabs or close dialogs to look up a number they need right now.

### 30. Zeigarnik Effect
Unfinished tasks are remembered better than completed ones.
- **Do:** signal incomplete state (lineup positions needed, pending bids, unsaved drafts) with
  clear, non-nagging indicators, and preserve drafts so the user can resume.
- **Don't:** turn incomplete-state indicators into anxiety-inducing nags or fake progress.

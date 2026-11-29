# Session log — 2026-11-30 — the D13/D14 `@bug` repairs (interpolate)

## 1. Initial Prompt

> Fix for scenarios tagged "@bug" in [interpolate.feature](e2e/features/interpolate.feature).

## 2. What The Agent Understood

Eight scenarios carry `@bug` tags, four `@D13` and four `@D14`. Both defects sit in one place:
`emitInterpolate` in `src/compile.ts`, whose lowering `u = (x - a) / (b - a)` takes a sign or a
NaN that the handbook's end rule does not. The scenarios already state the required behaviour
and `e2e/CASES.md` question 7 had asked whether the compiler or the handbook should move; the
order answers it — the compiler moves. No RFC (R8 conditions: the fork is closed by the
scenarios + the handbook rule; direct imperative), same pattern as the nine `@bug` repairs of
the same day.

## 3. What The Agent Did

- Worked the case table first: enumerated every NaN-`u` configuration and the required value
  for each, then verified the new shape against all 46 pinned rows of `interpolate.feature`
  before editing. Two constraints shaped it: six frame slots per form (INT-38 pins 60 of 64,
  and vitest asserts 12 slots for two forms), and existing ops only (the interpolate plan
  lowers to existing ops; no `R` `V` `E`).
- **The fix** (`src/compile.ts`, `emitInterpolate`): the end rule now runs before the division.
  `a == b` (`Eq` on the bound slots) is a step on `x < a` directly (`Lt`) — `-0 == 0`, so
  `+0..-0` no longer rides on `b - a` being `-0` (D13). Then `x == a` (`Eq`) gives `c`
  exactly, which the division cannot see at an infinite `a`, where `x - a` is NaN (D14). Then
  `u` and its two tests exactly as before — every silent path is bit-identical, because the
  only NaN sources left past the two rule tests are a NaN bound and Inf/Inf inside an
  infinite range. Kept: the five operands stored in reading order before any branch (INT-07),
  six slots, the spring call shape, the helper emission.
- `e2e/features/interpolate.feature`: dropped `@bug @D13`/`@bug @D14` and the `Fails with:`
  lines; rewrote the two defect comments as behaviour comments.
- `docs/02-language.md`: the lowering block now shows the rule-first shape, and the case table
  gains rows for `a == b` from `+0` to `-0`, `x == a` at an infinite `a`, and NaN `u`.
- `e2e/CASES.md`: dropped the `**Defect D13/14**` notes; folded the repair into the rule
  paragraph; cited INT-41/INT-43 plainly in the traceability rows; replaced the "8 `@bug`
  scenarios fail" line; answered and deleted open question 7 (the compiler changed).
- Board: D13/D14 moved from open to repaired, with the shape of the fix and its scope.
- Gate: `npm run check` green — 142 vitest, 826 scenarios / 5027 steps, vocabulary current,
  220 rows, expected-failures 29 (0 `@bug`, 29 `@must-fail`), runtime 39 + 1 doctest. Then
  `npm run build` + `node scripts/differential.mjs` (the emitted bytecode changed; four
  examples swept, `interpolate.moveby` 205 instructions) + `npm run test:runtime` green.

## 4. What The Owner Changed Manually

Nothing. No manual edits this session.

## 5. The Correct Understanding

Where a rule and the arithmetic that usually implements it disagree, the emitted code can test
the rule on the operands directly instead of deriving everything from one quotient. The
`interpolate` end rule costs two `Eq`/`Lt` comparisons on already-stored slots — no extra
frame, no new op — and buys exactness at `+0..-0` and at an infinite `a`. The repair rule from
the board held: D14's fix had to keep `-Infinity..-Infinity` at `-Infinity` giving `d` (INT-42),
which the step branch does (`-Inf < -Inf` is false).

## 6. Miscommunication

None. The tags, the board's defect list, the CASES.md question, and the scenarios agreed; the
only open fork (question 7) was closed by the order itself.

## 7. Next Steps

- D8 (draw with too many state values shifts statics), D10 (parser state after a throw), D12
  (exponential parse time) are still open and untested — the deepest front-end faults left.
- INT-26 gap (compile accepts past `MAX_FRAME`/`MAX_CALLS`) and INT-45 gap (three spring
  curves reach no example, so Rust never runs them) are open.
- The INT-04 ruling (NaN input gives `d`) is still the owner's to confirm.
- T9 on `state-to-outputs`, `cucumber-e2e`, `interpolate` waits on the booked comprehension
  debts. Nothing in this repair changes any of those.

## 8. What Worked

Deriving the complete required-value table for every infinite/NaN configuration before writing
the branch, then checking the chosen shape against all pinned rows by hand — the single
candidate shape passed every row on the first run, and the gate confirmed it with no
iteration. Reusing `Eq`/`Lt` on the operand slots kept the fix inside the interpolate plan's
"lowers to existing ops" commitment and left `runtime/src` untouched, so no proof or
evaluator work was owed.

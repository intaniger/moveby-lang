# Session log — 2026-11-30 — the methodology walk over every feature area

## 1. Initial Prompt

> Apply [METHODOLOGY.md](e2e/METHODOLOGY.md) to formulates a full tests, covering edges,
> positives, negatives cases on each feature under [features](e2e/features) .

## 2. What The Agent Understood

Walk `e2e/METHODOLOGY.md` (four tables, the matrix, the case rules, defects, the vitest overlap,
the closing notes) for each feature file. `interpolate.feature` had been walked the same day, so
leave it. Repair no code (method §5): a defect gets a board id and a `@bug` scenario, or a pinned
row where no source settles the value. Commit nothing, because no commit was asked for.

## 3. What The Agent Did

- Probed every candidate cell in a scratch process, through `src/` with `tsx`, Node 22 from the
  mise shims. Measured the Rust side in a scratch copy of `runtime/` with a generated test.
- Advisor before writing: D15 needs a program inside every verifier ceiling (4-way × 9, not
  2-way × 17); `^` goes pinned, not `@bug`; every `Expecting` outline needs a good twin; plan the
  negative controls.
- Restored `not @bug and not @must-fail` in `e2e/cucumber.mjs` (lost again in `de55060`).
- Added rows and scenarios area by area, the gate run after each: OUT-12..13, OBJ-08..12,
  RD-11..17, WHEN-15..16, IN-14..15, NUM-09..11, OP-07..09, JUX-05, LET-05, FN-11, DIAG-20..24,
  PURE-06..08, LIM-06..08; extended about thirty more; retired GAP-06 into DIAG-22.
- DIAG-08 now holds every reserved word in all fourteen name slots, 196 rows, each with a twin.
- Found **D15** (LIM-06 `@bug`) and **D16** (OP-07 pinned, owner question 8). Recorded both on the
  board.
- Seven negative controls in `src/`, each reverted; `git status src/` empty after.
- Gate: 142 vitest, 1337 scenarios, 257 rows, 1 `@bug` + 29 `@must-fail` failing as stated,
  39 runtime + 4 differential + 1 doctest.

## 4. What The Owner Changed Manually

Nothing during the session.

## 5. The Correct Understanding

- A probe that conforms still needs its expected value from a source. Most cells conformed; the
  rows cite §02–§09, §10 or IEEE 754-2019.
- A good twin is the only thing that stops an `Expecting` row from passing on a typo. It caught one
  of this session's own rows (a DIAG-09 `WHEN` twin).
- A cache check must read the cached value in the frame after the one that filled it. A `WHEN`
  that overrides the reader hides the cache (PURE-01).
- Handbook part 4 names `f32::powf` for `Pow`; part 2 says nothing of `^`'s special cases. Two
  parts of the handbook plus a plan can disagree, and the owner rules.

## 6. Miscommunication

None.

## 7. Next Steps

1. Ask the owner to rule question 8 (`^`, D16) → `e2e/CASES.md`, then OP-07 becomes plain or `@bug`.
2. Ask the owner whether to commit the fifteen changed files, as one test commit.
3. Plan the D15 repair (`src/evaluate.ts`): the reference evaluator must not reject a program the
   verifier accepts.
4. Add an example that sweeps `^` at its special operands, so the differential harness sees D16.

## 8. What Worked

- Generating the slot × word table with a script, with an ordinary-name twin per row.
- Measuring the Rust side from a scratch copy of `runtime/`, so a "runtime gives X" claim on the
  board is a measurement, not a reading of the source.
- A fault kept per compiled program (not global) isolates the "cache outlives a draw" class; the
  global version broke 68 unrelated scenarios and proved nothing.

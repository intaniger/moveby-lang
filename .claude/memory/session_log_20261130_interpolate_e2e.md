# Session log — 2026-11-30 — interpolate behaviour rows, completed by the methodology

## 1. Initial Prompt

> Follows [METHODOLOGY.md](e2e/METHODOLOGY.md) to write a complete [e2e](./e2e) tests on
> [interpolate.md](.claude/tasks/interpolate.md)

## 2. What The Agent Understood

The build already had `INT-01..26`, written while `e2e/METHODOLOGY.md` appeared mid-build. The
order is to walk the whole procedure for the form: four tables, the matrix, the rules, defects,
the vitest overlap, the closing notes. Close every hole. Repair no code (§5 of the method).
Commit nothing, because no commit was asked for.

## 3. What The Agent Did

- Probed every candidate cell in its own process (scratchpad). Values came from an oracle outside
  the compiler: the lowering with `Math.fround`, and the closed form in `f64`.
- Found **D13** (`+0..-0`, and `k..-k` at `k = 0`, runs the step backward) and **D14** (an input
  at the infinite `a` of a non-empty range, and `+Infinity..+Infinity`, give `d`). Both break
  ticked Requirements.
  Advisor: two board ids, one `@bug` scenario per symptom, a plain twin for the correct cells.
- Found that `ecca4c7` had dropped `not @bug` from `e2e/cucumber.mjs`, so any `@bug` scenario
  turned `test:e2e` red. Restored it, in line with `CLAUDE.md` §10.
- Extended INT-02, 04, 07, 09, 12, 14, 15, 17, 19, 21, 22, 23. Made INT-25 a scenario
  (`frames … are equal` against a plain program). Added INT-27..46.
- Negative controls in `src/compile.ts`, each reverted: slots from 0, rotated helper bodies, a
  short `fpDelta`, the line as `Mix`. Each turned the intended scenarios red.
- Updated the board (D13, D14, interpolate note), the plan's Status, and untick two Requirements.
- Gate: 142 vitest, 818 scenarios, 220 rows, 8 `@bug` + 29 `@must-fail` failing as stated,
  39 runtime, 4 differential, 1 doctest.

## 4. What The Owner Changed Manually

During the session, another writer committed the interpolate build onto `main` (`b9e6231`,
`55af18c`, `5d141be`, `eef2efa`) and edited the board. The agent did not write those commits.

## 5. The Correct Understanding

- The handbook states the form twice: a rule (the ends and the `a == b` step) and the lowering.
  Where the rule speaks, it gives the expected value. Where it is silent, the lowering gives it.
- A `@bug` scenario holds only assertions that fail today, with one `Fails with:` symptom.
  An outline whose rows fail differently cannot share one symptom.
- A structural case (slots, links, frame offsets) proves itself only by a fault injected into
  `src/`, not by a wrong expected value.

## 6. Miscommunication

None.

## 7. Next Steps

1. Ask the owner to rule question 7 (D13, D14) and question 6 (INT-04) → `e2e/CASES.md`.
2. Ask the owner to confirm the `not @bug` restore in `e2e/cucumber.mjs`.
3. Ask whether to commit the five changed files, one commit for the behaviour rows.
4. Decide whether to add `wobbly`, `stiff` and `noWobble` to `examples/interpolate.moveby` (INT-45).

## 8. What Worked

- `frames "a" and "b" are equal` across two programs proves that a key is absent, even one that
  the path form cannot spell.
- One program with all four curves caught a fault that every single-curve test missed.

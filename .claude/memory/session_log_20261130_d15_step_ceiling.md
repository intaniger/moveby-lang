# Session log — D15 repair: the step ceiling comes off `src/evaluate.ts`

Date: 2026-11-30. Branch `e2e-methodology-walk`, on top of `c27a279`. No commit was ordered.

## 1. Initial Prompt

> Fix `@bug` at [limits.feature](e2e/features/limits.feature)

The only `@bug` in the suite sat on LIM-06: defect D15.

## 2. What The Agent Understood

LIM-06 pins a legal program — a call fan-out, 4 wide and 9 deep, through a function **with an
argument** — and demands `y` is 262144. `draw` threw `step limit exceeded` instead, because
`runLeaf` in `src/evaluate.ts` counted steps against a fixed `LIMIT = 1_000_000`. The program's
work grows with the path count of its call graph (~3.1M interpreted steps), so any fixed ceiling
fires on some legal program, which breaks §10 commitment 8 (no draw-time error). D11's memo only
covers zero-argument calls, so it could not save this shape.

## 3. What The Agent Did

- Measured the landscape before proposing anything: the Rust twin has no ceiling
  (`runtime/src/eval.rs:14` — termination proven from forward jumps + an acyclic graph, after
  `Verified::new`); a vitest test pinned the ceiling's one real job (stopping hand-built
  bytecode, `test/compile.test.ts:896`); `docs/06-runtime.md:261` recorded the guarded-vs-proven
  split.
- Framed the fork as three options — remove the ceiling / replace it with init-time structural
  checks / extend D11's memo to argument calls — and asked the owner (the previous session had
  said "the repair needs a plan"; the D13/D14 precedent of owner-ordered no-RFC repairs held, so
  the fork went to a menu instead of an RFC).
- Owner picked **remove the ceiling**, and said to **keep** their own uncommitted `cucumber.mjs`
  edit (filter at `not @must-fail`).
- Removed `steps` / `LIMIT` / the throw from `src/evaluate.ts`; replaced the guard comment with
  the trust argument and the D15 reference.
- Deleted the vitest test `the step ceiling stops bytecode that did not come from the compiler`
  — its subject is gone, and a hang cannot be asserted.
- Stripped `@bug @D15` and its `Fails with:` line from LIM-06; reworded LIM-03's comment (it
  still said the ceiling "does not fire").
- Updated `e2e/CASES.md` (coverage row, stage-pair note, defects paragraph, harness section) and
  `docs/06-runtime.md` (table row + a dated note); corrected the stale `evaluate.ts` citations in
  the `cucumber-e2e` plan (§8).
- Board: D15 bullet replaced by a repair record; filter decision recorded ("do not restore
  `not @bug` again"); counts updated.
- Ran the full gate (`npm run check`) and, because the evaluator changed, the owed differential
  sequence (`npm run build && node scripts/differential.mjs && npm run test:runtime`). All green.
- Same session, second ruling: the owner answered question 8 — **`1`**. `src/evaluate.ts`
  (`Pow`) now special-cases ±1 to a NaN or infinite power (the five cells where `Math.pow` gives
  NaN but `f32::powf` gives 1); `@OP-07` asserts `1` and its title dropped "today"; CASES.md
  row, OP-09 note, §3.11 gap note, disagreements paragraph and question 8 all closed; the
  wasm-backend plan's `Pow` bullet carries the same special case for its ph4; the handbook
  (`docs/04-bytecode.md:143`) already named `f32::powf`, so it stands. Gate + differential
  re-run, green.

## 4. What The Owner Changed Manually

`e2e/cucumber.mjs`, uncommitted on top of `c27a279`: `tags: "not @bug and not @must-fail"` →
`tags: "not @must-fail"`. Asked, the owner said to keep it. That edit is now the intended state,
recorded on the board and in `feedback_e2e_tag_filter.md`.

## 5. The Correct Understanding

The reference evaluator must mirror the runtime's error surface, not add to it: at draw, only the
too-short-state error is allowed. Termination on the TypeScript side is **trusted from the
compiler** — forward jumps only, calls acyclic — the same two facts `runtime/src/verify.rs`
proves; if hand-built bytecode ever becomes a real consumption path, the answer is the proofs,
not a magic step number. A `@bug` scenario is a stop-work order on that behaviour: repair it, then
strip the tag, the `Fails with:` line and every defect note (board, CASES.md, docs) in the same
session.

## 6. Miscommunication

None. The prompt was terse but unambiguous; the one genuine fork (what replaces the ceiling's
guard role) was surfaced and answered before any code moved.

## 7. Next Steps

- Commit the session's work on the owner's word (branch `e2e-methodology-walk`, uncommitted):
  the D15 repair, the D16 closure, the tag-filter decision, the memory files.
- The wasm-backend plan (still `proposed`) carries the `Pow` special case in its ph4 bullet —
  nothing to build until it reaches T3.

## 8. What Worked

Measuring both sides before framing the fork — the Rust runtime verifies the fan-out (depth 10 of
16, stack 4) and returns 262144, while the TS side threw past 1 000 000 steps — turned the repair
into a deletion plus honest comments, with no new machinery, and made the three-option menu a
one-round-trip decision for the owner.

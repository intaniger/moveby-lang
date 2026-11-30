# Fold constants, exactly

## Status — latest (2026-11-30)

**`implemented`**, five phases and the verification stage, on the owner's executive order (R8,
standing deferral). Nothing is committed: no commit was ordered. The work sits in the working
tree on top of `b594a19`.

**What shipped.** Stage 5b, `src/fold.ts` (476 lines): an analysis and a synthesis over the
emitted code of each function, between emit and link. It computes constants with the arithmetic
of `src/evaluate.ts`, propagates them through `let` bindings, `interpolate` slots, calls with
constant arguments and constant outputs, removes dead arms, dead stores and functions with no
caller, and applies the five exact identities. No instruction changed. `runtime/src/` did not
change. `link` did not change. Commitment 7 has its new text in `CLAUDE.md` §10.

**Measured.** The six examples: `interpolate` 205 → 131 instructions, `oscillate` 50 → 48, the
other four unchanged. They are written with few literal constants, so the fold's effect on them
is small. `interpolate 5: 0..10 -> 0..100` is 56 → 2 instructions. The differential's sample grid
from both compilers: 5,213 cells, 0 mismatches, at every phase. The identities: 0 mismatches on
1,000,020 TypeScript values and 1,000,016 Rust values. The gate at the end: 268 TS + 1503
scenarios + 377 rows + 33 expected failures + 55 runtime + 12 differential + 1 doctest.

**Where the build diverged from the plan below.** The phase text is as planned. These are the
differences:

1. The differential file is git-ignored, so "the committed sample values" is no check. Each
   phase compared the grid from the folded and the unfolded compiler instead.
2. "Each example is shorter" became "no example is longer". `examples/delta.moveby` holds no
   constant subexpression.
3. The worked example's constant condition gives `Push 5`, not `Push 6`.
4. The rows: the identities are `FOLD-15`–`17`, the matrix walk added `FOLD-18`–`35`, and
   `FOLD-36`–`43` are `n/a` rows. `GAP-06` is new.
5. The test `two arms reach one join at the same height` is in `fold: constants` (phase 1), not
   in the phase-2 list.
6. The analysis is condition-sensitive: a `JumpIfFalse` on a known value propagates one path.
   The plan said the synthesis drops the arm; the analysis must not reach it, or Proof A rejects
   the result. `compact` also drops a jump that lands on itself.
7. `1 * x` applies by a one-instruction look-ahead. A compound right operand keeps its `Mul`.
8. One defect in the agent's own analysis was found by a smoke run before any gate: the result of
   a function began as `UNKNOWN`, the value that also means "no `Ret` reached yet", so no call
   folded. The phase-3 tests pin it.

**Open.** T8 and T9 wait on the owner. Five comprehension questions are in the debt `D` on the
board.

## Summary

Today the compiler emits a constant expression as the author wrote it. `out field value = 4 + 3`
is `Push 4, Push 3, Add` (`src/compile.ts:1613`–`1623`). `CLAUDE.md` §10, commitment 7, forbids
a change to the arithmetic. The owner lifted the rule on 2026-11-30 and asked for constant
folding and the optimizations a compiler usually adds to it. This plan adds one compiler stage,
**5b fold**, between emit and link. The stage computes each arithmetic, comparison and builtin
operation whose operands are known at compile time. The five transcendentals stay instructions:
`sin`, `cos`, `sqrt`, `exp` and `^` are not folded (Decision). The stage computes in `f32`, with
the arithmetic of `src/evaluate.ts`, one instruction at a time. A result moves through `let`
bindings, through calls with constant arguments, and from a constant output into the outputs that
read it. A branch, a store or a function that becomes dead leaves the program. An identity applies
only when IEEE 754 makes it exact. Nothing is reassociated. The costs: the bytecode no longer
mirrors the source line by line; each test that pins an instruction sequence is pinned again once;
and a constant `interpolate` keeps its call and its spring helper.

## Context

### The emit stage copies the shape of the source

Stage 5 walks each body to postfix (`src/compile.ts:1570`–`1686`). A number is one `Push`
(`:1571`–`1573`). A binary expression emits its left side, then its right side, then the
operation (`:1613`–`1623`). Emit does not read the value of an operand.

Measured at `1e4d698`: `out field value = 4 + 3` gives `[Push 4, Push 3, Add, Ret]`.
`out field value = -(3 - 5)` gives five instructions. The six examples in `examples/` are 382
instructions. 71 of the instructions are a `Push`.

```
  source                    today                with stage 5b
  ──────                    ─────                ───────────────
  out field value = 4 + 3   Push 4               Push 7
                            Push 3               Ret
                            Add
                            Ret
```

### The space between emit and link is where code can change

```
  AST ─► 1 collect ─► 2 resolve ─► 3 acyclic ─► 4 check ─► 5 emit ─► 5b fold ─► 6 link ─► Bytecode
                                                                        │
        per function: its code, jump targets              reads and     │
        relative to the function, each Call holding      writes only    ▼
        the callee's index into linkOrder                this shape   a shorter array per function
```

- Jump targets are relative to the function until link adds the entry of the function
  (`src/compile.ts:963`–`965`). So the fold can shorten one function, and link rebases its jumps.
- A `Call` holds the index of its callee into `linkOrder` (`src/compile.ts:966`–`974`,
  `:1440`–`1447`). So the fold knows the name of the callee before link.
- Emit has already lowered `interpolate` (`src/compile.ts:1486`–`1568`) and the spring helper
  (`:262`–`282`). The fold runs that code with constants. It does not write a second copy of the
  lowering.

### What the runtime demands from new code

- Proof A rejects an instruction that no path reaches (`runtime/src/verify.rs:315`–`320`, code
  `unreachable`). A dead arm leaves the code. No rule leaves a dead arm in place.
- Proof A compares the stack height of each path at a jump target (`runtime/src/verify.rs:253`–`277`,
  code `height_mismatch`).
- The last instruction of a function is `Ret`, and `Ret` finds one value
  (`runtime/src/verify.rs:287`–`289`, `:425`–`432`).
- A `Call` carries the frame size of its caller (`runtime/src/verify.rs:417`–`419`). The fold copies
  it unchanged.

### Values that cannot occur in bytecode today

`NUMBER` is an unsigned decimal (`src/moveby-lang.langium:181`). `-0` is `Push 0, Neg` today. So a
`Push` holds an unsigned decimal, `pi`, `tau` or a spring coefficient. After the fold, a `Push`
can hold `-0`, `NaN`, `Infinity` or `-Infinity`: `1 / -0` is `-Infinity`. The one tool that turns a
`Push` into another language writes it by bits (`scripts/differential.mjs:33`–`59`), so no value is
lost. `src/wasm.ts` is not in the tree. The `wasm-backend` plan is `proposed`.

### What already guards the change

- The behaviour suite checks values, not instructions (`e2e/VOCABULARY.md:13`–`27`). Its scenarios
  were pinned before the fold. A fold that changes one value turns a row red.
- `NUM-03` pins a round at each step, with no reassociation (`e2e/CASES.md:255`). `NUM-09` pins
  `-0` and `NaN` through each construct (`e2e/CASES.md:261`).
- The differential test runs the folded examples through both proofs and the Rust evaluator
  (`scripts/differential.mjs:1`–`11`).

### Measured on 2026-11-30, Node 24.11.1

- Identities, over 1,000,020 exact `f32` values (19 special values and 1,000,000 random finite
  values): `x * 1`, `1 * x`, `x / 1`, `x - 0` and `-(-x)` give `x` in every case. `x + 0` differs
  from `x` at one value, `-0`.
- `16777216 + 1 + 1` is `16777216` from left to right. It is `16777218` from right to left. `f32`
  rounds `2^24 + 1` to `2^24` at the first `Add`.
- `interpolate 5: 0..10 -> 0..100` is 56 instructions, all of them constant. The same form on
  `[gentle]` is 74 instructions with its helper. Both are legal programs today.

## Decision

The owner answered the three Open Questions on 2026-11-30 (T1). The agent folded them in (T2).
Open Questions is empty. The plan awaits T3.

- **The scope is the exact set** (OQ1 a). Five phases: constant expressions, bindings, dead arms,
  calls with constant arguments, constant outputs, dead functions and the five identities.
- **One new stage.** Stage 5b lives in a new file, `src/fold.ts`. It rewrites the code of each
  function after emit and before link. `link` does not change.
- **The fold is exact** (OQ3 a). It computes a constant only with the arithmetic of
  `src/evaluate.ts`, in `f32`, in the order of the instructions. So the constant is the value the
  evaluator gives for the same bits. The instruction set does not change. `runtime/src/` does not
  change. The new text of commitment 7 is: "The compiler changes code only into code that gives
  the same bits for every input. Stage 5b computes in `f32`, one instruction at a time, with the
  arithmetic of `src/evaluate.ts`. It never reassociates, distributes or cancels. The gate of each
  new optimization is a bit-for-bit comparison of both paths over every example."
- **The fold is arithmetic only** (OQ2 b). The fold's table holds the 19 operations whose results
  are bit-exact between the two evaluators. `sin`, `cos`, `sqrt`, `exp` and `^` are not in it, so
  `2 ^ 10` stays `Push 2, Push 10, Pow`. Cost: a constant spring `interpolate` keeps its `Call`
  and its helper, and hosts can still differ in the last bit at a transcendental.
- **The fold is always on.** A host gets no option. The tests get one switch, to compare both
  paths (Architecture, option F).

The alternative was a fold inside emit, over the syntax tree (Architecture, option B). It lost.
It must evaluate `interpolate` and the spring helper again, beside the lowering that emit already
holds. Two homes for one lowering drift.

## Architecture

### Two passes over the code of one function

```
  analysis: nothing is emitted          synthesis: the new code
  ──────────────────────────────        ─────────────────────────────────────
  walk the instructions in order        walk the reachable instructions in order
  a stack slot: known or unknown        pending = the known values that are not
  a frame slot: known or unknown                on the stack yet, on top
  every jump goes forward, so           rule 1  an unknown push flushes pending
  one walk fills each join              rule 2  an operation on pending only: compute
                                        rule 3  an operation on an unknown: flush, emit
  out, for each instruction:            rule 7  a join of two paths: flush
    reachable, and what is known        rule 8  Ret: flush
                                        out: shorter code, jump targets renumbered
```

**The analysis.** A value on the stack or in a frame slot is a known `f32` or *unknown*.
`LoadState` gives unknown. An operation on known values gives a known value, by the arithmetic of
the evaluator. An operation on an unknown value gives unknown. At a jump target, two paths agree
when they hold the same bits (`Object.is`). Else the value is unknown. Every jump goes forward,
so each target is complete when the walk reaches it. One walk fills each instruction. The
analysis also counts the paths that reach each index.

**The synthesis.** It reads three facts from the analysis, for each instruction: is it reachable,
how many paths reach it, and what is known in each frame slot on entry. It tracks the operand
stack itself, as the `pending` list. The rules, in the order the pass applies them:

1. **An unknown value goes onto the stack.** First each pending constant goes onto the stack,
   bottom first. So `(2 + 3) + x` is `Push 5, LoadState 0, Add`. A stack machine has no swap. A
   constant cannot go below a value that is on the stack.
2. **An operation with only pending operands is computed, when the operation is in the fold's
   table.** Its result is pending. `Push 2, Push 3, Add` leaves nothing. `Push 0, Sin` pushes its
   operand and emits `Sin`: the transcendentals are not in the table (Decision).
3. **An operation with an unknown operand pushes its pending operands, then itself.**
   `x + 2 * 3` is `LoadState 0, Push 6, Add`.
4. **A `StoreLocal` of a pending value leaves the code.** The analysis knows the slot from that
   point.
5. **A `LoadLocal` of a known slot becomes pending.** Any other `LoadLocal` is copied.
6. **A `JumpIfFalse` on a pending value leaves the code, and so does the arm that does not run.**
   A `Jump` to the next instruction leaves the code.
7. **A join of two or more paths gets each pending constant as a `Push`.** Each path then reaches
   the join at the same height, and Proof A accepts.
8. **`Ret` gets each pending constant as a `Push`.**
9. **A `Call` with only pending arguments runs the callee through the analysis, with those
   arguments in its frame.** A known result becomes pending. Any other `Call` is copied, with its
   frame size.

Rule 4 is safe because each slot has exactly one store. A `let` binding takes a fresh slot
(`src/compile.ts:1216`), and `interpolate` stores each of its six slots once (`src/compile.ts:1496`–`1499`,
`:1554`). The one store is before each load of the slot.

**Worked example.** `state { x } out field y = (2 + 3) * (if x > 0 then 1 else 2)`:

```
  emit, 12 instructions        fold, 10 instructions
  ─────────────────────        ──────────────────────
  Push 2                       Push 5                 rule 1: LoadState 0 comes next
  Push 3                       LoadState 0
  Add                          Push 0
  LoadState 0                  Gt
  Push 0                       JumpIfFalse L7
  Gt                           Push 1                 rule 7
  JumpIfFalse L9               Jump L8
  Push 1                       L7: Push 2             rule 7
  Jump L10                     L8: Mul
  Push 2                       Ret
  Mul
  Ret
```

With a constant condition, `out field y = (2 + 3) * (if 1 > 0 then 1 else x)` is `Push 5, Ret`.
Rule 6 removes the `JumpIfFalse` and the arm with `x`. The join then has one path, so rule 7 does
not apply, and rule 2 computes `5 * 1`.

### Constants across functions

Rule 9 is recursive: the callee can call another function with known arguments. The analysis keeps
one result per callee and per argument bits. The call graph is acyclic (commitment 5), so the
recursion ends. The table of results matters. A chain of functions that two readers call is a
diamond, and without the table the analysis runs each level twice. D15 was that growth at run time
(`_index.md`, Known defects).

A leaf is a function with no parameter. When the analysis of a leaf ends in a known value, each
`Call` to the leaf in a reader becomes a `Push`. The leaf stays in the output table.

### What the fold computes, and what it leaves

| the code | the fold | reason |
|----------|----------|--------|
| `4 + 3`, `-(3 - 5)`, `clamp(5, 0, 1)`, `abs(-2)`, `sign(-0)` | computed | the arithmetic of the evaluator, in `f32` |
| `sin(0)`, `cos(1)`, `sqrt(2)`, `exp(1)`, `2 ^ 10` | kept as an instruction | not in the fold's table (Decision); the operands are materialized |
| `x * 1`, `1 * x`, `x / 1`, `x - 0`, `-(-x)` | the operand | measured: exact on 1,000,020 values |
| `x + 0`, `0 + x` | kept | `-0 + 0` is `+0` (IEEE 754-2019 §6.3) |
| `0 - x` | kept | `0 - 0` is `+0`, and `Neg 0` is `-0` |
| `x * 0` | kept | `Infinity * 0` is `NaN` |
| `(a + b) + c` | kept, in that order | `f32` addition does not associate |

A folded `max`, `min` or `clamp` with a `NaN` operand gives `NaN`, the value of `evaluate`. The
Rust runtime gives the other operand today (D1). So the fold closes D1 at a constant site.

### Options considered

| option | what | verdict |
|--------|------|---------|
| **A. One pass over the emitted code, before link** | as above | **chosen** |
| B. A fold inside emit, over the syntax tree | `walk` returns a constant, or pushes a value | lost: it evaluates `interpolate` and the spring helper again, beside `emitInterpolate` and `springFunction`. It must also hold the code of an operand in a buffer when a constant is on the left of an unknown value. |
| C. One module for the arithmetic of the operations | move the functions of `src/evaluate.ts` into a new `src/ops.ts`. The evaluator and the fold import it. | lost: it rewrites the dispatch loop of the evaluator, a surface that `leaf-memo` holds now. The fold keeps a table of 19 functions, and a test compares the table with the evaluator bit for bit. The Rust evaluator is checked the same way. |
| D. A fold over the linked code | change the one `code` array after link | lost: each jump and each `Call` is rebased a second time. `link` already does that work. |
| E. Identities that are not exact, and reassociation | `x * 0` is `0`. `(a + b) + c` is `a + (b + c)`. | lost (the rule of 2026-11-30): `NUM-03` and `NUM-09` go red, and the Rust runtime and `evaluate` disagree by design. |
| F. A switch for the tests | `compile(ast, { fold: false })` | **chosen.** It is the instrument the roadmap names: "a bit-for-bit comparison of both paths over every example" (`docs/09-roadmap.md:311`). Cost: one optional parameter on `compile`. `compileSource` does not pass it (`src/index.ts:80`–`94`). |
| G. Inlining a call with unknown arguments. A shared subexpression inside a leaf. | more code, fewer calls | lost (Non-goals): the code grows against `MAX_CODE` = 4096 (`runtime/src/verify.rs:29`). No benchmark shows a gain. `leaf-memo` removes the repeated work across leaves. |

## Implementation Plan

Each phase is one commit (`feedback_commit_by_feature.md`). The gate of every phase is
`npm run check` on Node 22 (`project_node_22_required.md`). Each vitest `-t` string below is a
`describe` block name in `test/compile.test.ts`.

Each phase regenerates the differential test, because the examples change:
`npm run build && node scripts/differential.mjs && npm run test:runtime`. The generated file is not
in version control (`.gitignore`), so git cannot show whether a value moved. The check reads the
two compilers instead: the sample grid of the differential, computed from the folded and from the
unfolded compiler, must agree, `Object.is` per value. A phase is not `verified` while one sample
differs.

### Phase 1 — constant expressions

Build:

- `src/fold.ts`: the analysis and the synthesis. Rules 1, 2, 3, 7 and 8. A `Call` is copied.
- Stage 5b in `compile`, on each entry of `emitted` before link (`src/compile.ts:941`–`947`).
- `compile(ast, { fold })`. `compileSource` does not pass it.
- `export function applyOp(op, args)` in `src/fold.ts`, for the test of the table.
- The comment at `src/compile.ts:14`–`18`, and the comment at `src/compile.ts:728`.
- `CLAUDE.md` §10: the text of commitment 7 (Decision), and `src/fold.ts` in surface `C`.
- Each test that pins a code array is pinned again. Its value assertion does not change.

Tests, in `describe('fold: constants')`:

- `4 + 3 is one Push`.
- `a constant on the left of an input is pushed first: (2 + 3) + x`.
- `a constant above an input folds: x + 2 * 3`.
- `-(3 - 5) is Push 2`.
- `the fold keeps the instruction order: 16777216 + 1 + 1 is 16777216`.
- `-0, NaN and the infinities travel as Push values: 1 / -0, 0 / 0, 1 / 0`.
- `the table of the fold equals the evaluator, bit for bit`. Every operation in the table. A grid
  of `±0`, `NaN`, `±Infinity`, `±1`, the largest and the smallest finite `f32`, a subnormal, and
  2,000 random finite `f32` values. `Object.is` per result.
- `a transcendental stays an instruction: sin(0) is Push 0, Sin`.
- `every example gives the same values without the fold, bit for bit`. 200 seeded frames per
  example. The values come from `0`, `-0`, `NaN`, `±Infinity` and random finite `f32` values.
- `no example is longer with the fold, and some are shorter`.
- `a jump keeps a forward target: if x > 0 then 1 else 2`.

`e2e/features/fold.feature` and a `## Constant folding` section in `e2e/CASES.md`:

| row | program | required | source of the value |
|-----|---------|----------|---------------------|
| `FOLD-01` | `out field value = 4 + 3` | `7` | arithmetic |
| `FOLD-02` | `out field value = 16777216 + 1 + 1` | `16777216` | `f32` rounds `2^24 + 1` to `2^24` at the first `Add` (`NUM-03`) |
| `FOLD-03` | `out field value = 1 / -0` | `-Infinity` | the sign of zero (`NUM-09`) |
| `FOLD-04` | `out field value = 0 / 0` | `NaN` | the default result of an invalid operation |
| `FOLD-05` | `object box = thing(1) { x = 2 ^ 10, y = 4 + 3 }` | `x` is `1024`, `y` is `7` | arithmetic, in a property and under a call kind |
| `FOLD-06` | `out field value = clamp(2 + 3, 0, 4)` | `4` | arithmetic, through a builtin |

Test gate: `npx vitest run test/compile.test.ts -t "fold: constants"`, then `npm run build && node
scripts/differential.mjs && npm run test:runtime`, then `npm run check`.

Comprehension gate topic: for `(2 + 3) + position`, is `Push 5` before or after `LoadState 0`?
Which rule forces the order?

### Phase 2 — bindings and dead arms

Build: rules 4, 5 and 6.

Tests, in `describe('fold: bindings')`:

- `a let of a constant folds into its body: let k = 4 + 3 in k * 2`.
- `a let of an input stays: let k = position * 2 in k + 1`.
- `a constant condition keeps one arm: if 1 > 0 then position else 0`.
- `a WHEN that always holds: WHEN 1 > 0 { y = 5 }`.
- `a dead arm is not in the code: if 0 > 1 then 1 / 0 else position`.
- `a constant interpolate is one Push: interpolate 5: 0..10 -> 0..100`.
- `an interpolate with one input keeps its branches`.
- `two arms reach one join at the same height: (2 + 3) * (if x > 0 then 1 else 2)`. The code is
  the listing in Architecture.

Rows `FOLD-07`–`FOLD-10`:

| row | program | required |
|-----|---------|----------|
| `FOLD-07` | `state { s } WHEN 1 > 0 { y = 4 + 3 } out field y = s` | `7` at `s = 0` and at `s = 50` |
| `FOLD-08` | `out field y = let k = 4 in k + 3` | `7` |
| `FOLD-09` | `out field y = interpolate 5: 0..10 -> 0..100` | `50`, the handbook rule for `interpolate` |
| `FOLD-10` | `state { s } out field y = 0 WHEN s > 5 { y = if 0 > 1 then delta s else s }` | at `s = 10`, `y` is `10`, and `snapshots()` holds `s = 10`. A dead arm that uses `delta` changes no snapshot. |

Test gate: `npx vitest run test/compile.test.ts -t "fold:"`, then the differential, then
`npm run check`.

Comprehension gate topic: in `let k = 4 + 3 in k * 2`, the `StoreLocal` leaves the code. What makes
that safe? What breaks when one binding can store twice?

### Phase 3 — calls and constant outputs

Build: rule 9 with the run of the callee. One result per callee and per argument bits. A `Call`
to a constant leaf.

Tests, in `describe('fold: calls')`:

- `a call with constant arguments folds: let f x = x * 2, then f(3)`.
- `a call of a call: let g x = x + 1, let f x = g(x) * 2, then f(3)`.
- `a call with an input argument stays: f(position)`.
- `a function that reads an input never folds: let f x = x + position, then f(3)`.
- `a constant spring keeps its call: interpolate 5: 0..10 -> 0..100 [gentle]`. The constant bounds
  fold, `u` becomes one `Push`, and the `Call` to `$spring_gentle` stays. The value equals the
  value of `evaluate` on the program of today at `x = 5`: `99.9082260131836`, measured 2026-11-30.
  (The transcendentals are not folded, Decision.)
- `a constant output folds into its reader: out field k = 4 + 3, out field y = k * 2`. `y` is
  `Push 14`. `k` is `Push 7`.
- `an output that reads an input is not folded into a reader`.
- `a WHEN on an output stops the fold into a reader`.

Rows `FOLD-11`–`FOLD-13`: the constant spring, a constant output with two readers, a `let` with
constant arguments that reads another output.

Test gate: `npx vitest run test/compile.test.ts -t "fold:"`, then the differential, then
`npm run check`.

Comprehension gate topic: `let f x = x * 2`, then `f(position)`. Why does the call stay?

### Phase 4 — the five exact identities

Build: `Mul(x, 1)`, `Mul(1, x)`, `Div(x, 1)` and `Sub(x, 0)` give `x`. `Neg(Neg(x))` gives `x`.

Tests, in `describe('fold: identities')`:

- Each of the five, on the code shape.
- `x + 0, 0 + x, 0 - x and x * 0 stay as written`. The values at `-0`, at `0` and at `Infinity`:
  `-0 + 0` is `+0`. `0 - 0` is `+0`. `Infinity * 0` is `NaN`.

One measurement, recorded on the board and not kept as a test: the same five identities over the
same grid, in `f32`, on the Rust side. IEEE 754 fixes the result of `*`, `/`, `-` and negation, so
the measurement confirms the toolchain and guards nothing after it.

Rows `FOLD-14`–`FOLD-16`: `x * 1` at `x = -0` is `-0`. `x - 0` at `x = -0` is `-0`. `x + 0` at
`x = -0` is `+0`.

Test gate: `npx vitest run test/compile.test.ts -t "fold:"`, then the differential, then
`npm run check`.

Comprehension gate topic: `x + 0` stays. Name one value of `x` for which `x + 0` is not `x`.

### Phase 5 — dead functions, the catalogue, the handbook

Build:

- A function with no `Call` from an output or from a block condition leaves `linkOrder`. The
  `Call` placeholders of the other functions are numbered again.
- The `e2e/METHODOLOGY.md` walk, §1 to §7: `FOLD-01`–`NN` closed, the gaps ranked, the negative
  controls run.
- `docs/03-compiler.md`: stage 5b in Fig 1 and in the stage table. The section at `:68`–`81`
  becomes "Stage 5b folds, exactly". `docs/04-bytecode.md:64`, when the listing changes.
  `docs/09-roadmap.md:311`: the row says what is built, and that reassociation stays out.
  `README.md:51`, `:77`, `:189`. `src/index.ts:3`–`4`.
- `.claude/tasks/leaf-memo.md` (Constraints, the line on commitment 7) and `.claude/tasks/wasm-backend.md`
  (Constraints, item 7, and the `binaryen` row) cite the new rule.

Tests, in `describe('fold: dead functions')`:

- `a let with no caller left leaves the program: let f x = x * 2, then f(3)`.
- `the spring helper of a constant spring interpolate stays: its call survives (Decision)`.

Test gate: `npx vitest run test/compile.test.ts -t "fold:"`, then the differential, then
`npm run check`.

Comprehension gate topic: a program has one `let`, called once with a constant argument, and
nothing else calls it. Which function leaves `funcs`, and why does no index in `outputs` move?

## Requirements

Functional:

- [ ] `out field value = 4 + 3` compiles to `Push 7, Ret`.
- [ ] The fold computes in the order of the instructions. `16777216 + 1 + 1` is `16777216`.
- [ ] `-0`, `NaN`, `Infinity` and `-Infinity` travel as `Push` values.
- [ ] A known value moves through a `let` binding, an `interpolate` slot, a call with constant
      arguments, and a read of a constant output.
- [ ] An `if` with a known condition emits one arm. No instruction in the code is unreachable.
- [ ] A binding of a known value emits no `LoadLocal`.
- [ ] A function with no caller among the outputs and the block conditions is not in `funcs`.
- [ ] The five identities apply. `x * 0`, `x + 0`, `0 + x`, `0 - x` and a regrouped sum stay as
      written.
- [ ] For every example, `evaluate` gives the same numbers with and without the fold, `Object.is`
      per number, over 200 seeded frames.
- [ ] The table of the fold equals the evaluator for every operation in its table, bit for bit.
- [ ] `sin`, `cos`, `sqrt`, `exp` and `^` on constants stay instructions. A constant spring
      `interpolate` keeps its `Call`.
- [ ] Each value the behaviour suite pinned before the fold is the same. `NUM-03` and `NUM-09`
      pass with no edit.
- [ ] The Rust runtime verifies and runs the folded examples. The regenerated differential passes,
      and its sample grid gives the same values from the folded and the unfolded compiler.
- [ ] Rows `FOLD-01`–`NN` are in `e2e/CASES.md`, with one scenario per row. `e2e/VOCABULARY.md`
      gains no sentence.

Non-functional:

- [ ] No instruction changes. `runtime/src/` does not change.
- [ ] `link` does not change.
- [ ] The fold adds no diagnostic and no throw. A value is known or unknown.
- [ ] No example is longer with the fold than without it. `examples/delta.moveby` holds no
      constant subexpression, so it keeps its length.
- [ ] A host gets no option. Only the tests pass `fold: false`.

## Non-goals

- **Reassociation, distribution, cancellation, and the identities that are not exact.** The rule
  of 2026-11-30 keeps them out.
- **Inlining a call with unknown arguments. A shared subexpression inside a leaf. Strength
  reduction.** No benchmark shows a gain, and the code grows against `MAX_CODE`.
- **A smaller frame.** A slot with no instruction keeps its place in `Func.frame`. `fpDelta` stays
  as emit set it.
- **The block table of `delta`.** A block with a known-false condition keeps its entry and its
  slots. It never turns on, as today.
- **An option for a host.** Only the tests get `fold: false`.
- **A timing benchmark.** The gate counts instructions.
- **A report of what the fold changed.** The handbook states the rules. A reader gets that and no
  listing.

## Open Questions

None. OQ1–3 were answered on 2026-11-30 and folded into Decision.

## Constraints

- **Commitments 1 and 2, the runtime.** `runtime/src/` does not change. Only the generated
  `runtime/tests/differential.rs` changes.
- **Commitment 3, both proofs.** The fold runs in the compiler. Its output is bytecode like any
  other, and the Rust runtime proves it again before it runs. The fold computes with constants at
  compile time. It evaluates no program before a proof.
- **Commitments 4 and 5, first-order and acyclic.** Each `Call` names its callee, and the run of
  the callee in rule 9 ends. The premise is the one Proof B has.
- **Commitment 6, forward jumps.** The synthesis walks forward, and it numbers each target forward.
  A jump to the next instruction leaves the code.
- **Commitment 7.** Replaced, by the rule of 2026-11-30 (Decision).
- **Commitment 8, no error at draw time.** The fold adds no diagnostic and no throw. A value is
  known or unknown.
- **Proof A demands no dead code.** Rule 6 removes an arm. No rule leaves one in place.
- **§10, Numbers.** The arithmetic, comparison, branch and call operations are bit-exact between
  the two evaluators. A folded constant of one of them is exact on both hosts. The transcendentals
  are not folded (Decision), so no transcendental constant enters the bytecode, and the tolerance
  of the differential is unchanged.
- **`leaf-memo`.** `readsOf` reads the linked code (`.claude/tasks/leaf-memo.md`, Phase 1). The
  fold removes `LoadState` instructions only from arms that do not run, so a read-set can only get
  smaller. `stats()` counts the entries through a `Call`. A folded `Call` is counted nowhere. Both
  hold with no change.

## References

- **R1 (Tier 2)** — IEEE 754-2019 §6.3, the sign bit. The sum of two operands of opposite signs,
  exactly zero, has the sign of `+0` under each rounding direction but `roundTowardNegative`. So
  `-0 + 0` is `+0`. The difference of two operands of the same sign, exactly zero, is also `+0`,
  and a sum of two equal zeros keeps the sign of its operands, so `-0 - 0` is `-0`. `*`, `/`, `+`,
  `-` and negation round the exact result (Clause 4 and Clause 5), so `x * 1`, `x / 1` and `x - 0`
  give `x` when the result is representable. Measured, see R8.
- **R2 (Tier 2)** — ECMA-262 §21.3.1. `Math.exp`, `Math.pow`, `Math.sin` and `Math.cos` return "an
  implementation-approximated value". So the value can differ between engines and between
  releases.
- **R3 (Tier 3)** — the emit stage: `src/compile.ts:1570`–`1686`, `:1613`–`1623`. Link:
  `:941`–`979`. `emitBranch`: `:1459`–`1469`. `emitInterpolate`: `:1486`–`1568`. The spring helper:
  `:262`–`282`. One store per `let` slot: `:1216`. The rule that changes: `:14`–`18`, `:728`. Line
  numbers are at commit `1e4d698`. `leaf-memo` is in progress in the same files, so they move.
- **R4 (Tier 3)** — the evaluator: `src/evaluate.ts:245` (`Push` rounds through `f32`),
  `:261`–`342` (the operations), `:391`–`404`. At `1e4d698`.
- **R5 (Tier 3)** — the proofs: `runtime/src/verify.rs:253`–`277`, `:287`–`289`, `:315`–`320`,
  `:417`–`432`. The limits: `:29`–`37`.
- **R6 (Tier 3)** — the differential writes a `Push` by bits: `scripts/differential.mjs:33`–`59`.
- **R7 (Tier 3)** — `NUM-03` and `NUM-09`: `e2e/CASES.md:255`, `:261`, at `1e4d698`. The vocabulary
  has no step that reads an instruction: `e2e/VOCABULARY.md:13`–`27`. The rule in prose:
  `docs/03-compiler.md:68`–`81`, `docs/09-roadmap.md:311`, `CLAUDE.md` §10 commitment 7.
- **R8 (Tier 3)** — the measurements of this plan. Node 24.11.1, 2026-11-30. The script is in the
  session log `session_log_20261130_fold_plan.md`.
- **R9 (Tier 3)** — D1: `runtime/src/eval.rs:284`–`293` against `src/evaluate.ts:301`–`302`. D3 and
  D15: `.claude/tasks/_index.md`, Known defects.

# Stack form for the module's math

## Status — latest (2026-12-06)

`implemented` (T7): the one phase built and verified, then the verification stage closed. The
board row holds the state; the deferred comprehension question sits in the board's debt `D`,
and T8/T9 wait on the owner.

What shipped: `stackify` in `src/wasm.ts` (`:851`), the six-condition rule exactly as
Architecture states it; `encodeMath` (`:1021`) calls it first and its comment states the rule;
`wasm: stackify` in `test/wasm.test.ts` (10 tests, one hand-built list per condition, 20,000
seeded patterns per function, the size ceilings); the example digests re-recorded (`delta.moveby`
identical, the other five changed); `math-exhaustive.mts` in sample mode (its stride argument)
with the result file replaced; CASES rows MATH-04 reworded, MATH-08 the sample, MATH-10 new; the
§10 Numbers sentence amended as the Constraints propose. `src/math.ts` did not change.

Measured: `mathModule` of sinf and cosf 12,190 → 6,135 bytes, expf 1,472 → 1,204, powf
5,114 → 2,668, modf 1,512 → 1,512 — the prototype's numbers to the byte. The gate green at
every boundary (522 TS + 1734 scenarios ×2 backends + 540 rows (412 covered) + 43 expected
failures + 16 vocabulary). The sample, on the final `src/wasm.ts` and Node 22.23.5: every
special pattern and every 64th pattern of the rest, 100,139,008 inputs per function,
**0 differences**, 0.16 h (`test/proofs/math-exhaustive.result.txt`).

Divergences from the plan: none in the rule or the tests. Two build facts the plan did not
state: the condition-5 test's first list was also refused by condition 6 (the arm now leaves a
value that does not read the written local — folded in before the gate); and the proof driver's
workers need a Node whose tsx resolution reaches them (22.18.0 fails, 22.23.5 and 24.11.1 work —
D24 on the board; the sample ran on 22.23.5, the full run's node). The verification stage filed
owner question 17: four doc lines outside the write-set still state the old "one list of exact
steps on both" mechanism.

## Summary

A module that calls `sin`, `cos` or `^` is mostly math library. `cosf` alone is 11,359 of the
12,521 bytes of `examples/ramp.moveby`. The cause is the form of the math lists: every value
goes to a fresh local, so the code is mostly `local.set` and `local.get`. This plan adds one
rewrite to `encodeMath`. A value that the list writes once and reads once moves to its read
and stays on the operand stack. `src/math.ts` does not change, and `evaluate` still runs the
proven list. The prototype halves `sinf`, `cosf` and `powf`, and it gives 0 bit differences on
200,000 random inputs per function. The accepted cost: the module no longer runs the list
operation for operation in the list's order. It runs the same operations on the same operand
values, so §10's Numbers rule needs one amended sentence. The exhaustive 2^32 check of the new
encoding becomes a sample: every special pattern, and every 64th pattern of the rest.

## Context

### Where the bytes of a module go

Measured on 2026-12-02 at `d694e20`, Node 22.23 (R1). A module holds each math function that
the program calls, once:

| function | body bytes | used by |
|---|---:|---|
| `sinf` | 11,359 | `sin` |
| `cosf` | 11,359 | `cos` |
| `powf` | 4,282 | `^` |
| `%` (`MODF`) | 680 | `%` |
| `expf` | 641 | `exp`, and the spring of `interpolate` |

So a small program pays about 11 KB for each of `sin` and `cos`. `ramp` is 12,521 bytes, and
`cosf` is 11,359 of them. A large program pays for its leaves instead. In the corpus scene
`full.beat4`, `$fill` is 56 KB and the host table is 23 KB. This plan does not address the
large-program cost (Non-goals).

### Why the math is large

The lists are SSA. The `Builder` writes each constant and each result to a fresh local
(`src/math.ts:311`–`433`):

```
b.pure('f64.mul', z, w)        emits     local.get z
                                         local.get w
                                         f64.mul
                                         local.set t      t is fresh, written once
```

`encodeMath` (`src/wasm.ts:1021`–`1153`) encodes the list op for op. So the module does the
same. In `cosf`, 1,002 of the 1,205 `local.set` write a local that the list reads exactly
once. 412 of those reads come at the very next op. A `local.set`/`local.get` pair costs 4 to 6
bytes and holds no information that the stack does not already hold.

### What an optimizer buys, and why this plan does not use one

Binaryen's `wasm-opt` (R2) measures the ceiling. LLVM does not apply: `toWasm` writes wasm
directly, and `wasm-opt` is the size optimizer that LLVM toolchains run on wasm.

| module | raw | `wasm-opt -Oz` | `-Oz`, inlining off | this plan (estimate) |
|---|---:|---:|---:|---:|
| ramp | 12,521 | 4,616 | 4,751 | ~6,466 |
| interpolate | 29,220 | 9,860 | 10,169 | ~14,396 |
| 12.chaos | 45,014 | 26,906 | 28,108 | ~32,636 |
| algorithm | 53,438 | 31,335 | 33,099 | ~38,614 |
| full.beat4 | 148,578 | 117,629 | 124,177 | ~133,754 |

The last column subtracts the prototype's per-function savings (R1). Phase 1 measures the real
sizes.

`wasm-opt` cannot run in `src/wasm.ts`, because commitment 1 forbids the package. It can run
in the host build, after `toWasm` (`moveby/packages/moveby-build/src/scene.ts:126`). There it
breaks commitment 3. `toWasm` computes the `depth` refusal from its own frames. `-Oz` merges
the 805 functions of `full.beat4` into 26, so the bound no longer describes the module that
ships. With inlining off, the functions stay, but every frame changes, and nothing checks the
new frames. The owner chose this plan over a post-pass on 2026-12-02 (option (c) of three).

## Decision

1. `src/wasm.ts` gets one function, `stackify(fn: MathFunction): MathFunction`.
   `encodeMath` calls it first. So `toWasm` and `mathModule` both encode the rewritten list.
2. `stackify` applies one rule (Architecture, "The rule"). A value that the list writes once and
   reads once moves to its read. Then each local that no op names leaves the list.
3. `src/math.ts` does not change. `evaluate` runs the list as `define` builds it.
4. The depth bound needs no change. `encodeMath` measures the locals and the operand height of
   the code it emits, so the bound describes the rewritten code.
5. The 2^32 run is not done again. Phase 1 runs `math-exhaustive.mts` in a sample mode: every
   special pattern, and every 64th pattern of the rest. The result file and MATH-08 state this
   coverage. MATH-07, the proof of the reduction, still holds, because `src/math.ts` does not
   change. The owner picked this on 2026-12-06 (OQ1, option c).

The cost: the module no longer runs "the steps `evaluate` runs" (`src/wasm.ts:813`–`814`). It
runs the same operations on the same operand values. Some operations run later than in the
list, and some do not run at all (a value read only in an arm that does not run). `CLAUDE.md`
§10, Numbers, gets one amended sentence (Constraints).

## Architecture

### Where the rewrite sits

```
src/math.ts                      src/wasm.ts
──────────────                   ──────────────────────────────────────────────
SINF, COSF, … ──────────────┬──► encodeMath(fn) ──► stackify(fn) ──► bytes
(the definition, unchanged) │                       (new)
                            │
                            └──► runMath / evaluate   (unchanged: the oracle)

test/wasm.test.ts:1044, :1056, test/proofs/math-exhaustive.mts:
    runMath(list)  ==  module(stackify(list))      bit for bit
```

A fault in `stackify` gives a module value that differs from `evaluate`. The tests that exist
today compare exactly these two. If the rewrite ran in `src/math.ts`, both sides would run the
rewritten list, and those tests would compare it with itself.

### The rule

The **expression** of a write `local.set t` is the shortest run of ops just before it, in the
same list, that leaves one value on the stack. The pass counts the operand counts of a `pure`
op from `PURE` (`src/wasm.ts`), the table the encoder uses.

The pass moves the value of `t` when all six conditions hold:

1. `t` is not a parameter.
2. The list writes `t` exactly once, with `local.set`. A `local.tee` counts as a write that
   cannot move.
3. The list reads `t` exactly once.
4. The read comes after the write: later in the same list, or inside an arm of a later `if` of
   that list, at any depth.
5. The expression writes no local.
6. Each local that the expression reads is a parameter that the list never writes, or a local
   that the list writes exactly once, at a place before the expression, in the same list or in
   a list that encloses it.

To move the value, the pass deletes the expression and the `local.set t`, and it puts the
expression in place of the `local.get t`. It walks the list forward, so an expression can hold
moved expressions. After the walk, the pass deletes each local that no op names, and numbers
the rest again.

```
before                           after
─────────────────────            ─────────────────────
f64.const 0.5                    local.get x
local.set c       c: 1 write,    local.get x
local.get x          1 read      f64.mul
local.get x                      f64.const 0.5
f64.mul                          f64.mul
local.set z       z: 1 write,
local.get z          1 read
local.get c
f64.mul
```

`f64.const 0.5` now runs after `f64.mul`, not before. The product is the same, because each
operation depends on its operands only.

### Why the bits do not change

- **Each op is a function of its operands.** A math list has no state but its locals and the
  read-only tables. No op traps in the interpreter, and an op traps in the module only on a
  load outside the memory.
- **A moved expression gets the same operands.** Condition 6 says that no local it reads
  changes between its old place and its new place.
- **A moved expression runs no more often than before.** Conditions 3 and 4 put it at the one
  read, at the same depth or deeper. So it runs once where the read runs, and not at all where
  the read does not run. No load runs that did not run before, so no new trap can occur.
- **The other ops do not see the move.** Condition 5 says that the expression writes no local.
- **The stack stays balanced.** The expression leaves one value, and so does the
  `local.get t` it replaces.

### Why each condition is needed

Condition 1 keeps the signature. A caller passes each parameter by its position, so a
parameter cannot leave the declarations. Conditions 2 to 6 each have a hand-built test in
Phase 1. Each test gives a wrong value if its condition is removed.

| condition | without it |
|---|---|
| 2 (`tee`) | the pass deletes a `local.tee` that leaves a value on the stack, so the stack goes out of balance |
| 3 (read twice) | the second read finds the default `0` |
| 4 (read after the `if`) | a value written in one arm moves out of the arm. On the other path the read found `0`, and now it finds the value |
| 5 (the expression writes) | a write inside the expression moves past a read of that local |
| 6 (operand written twice, or a written parameter) | the expression reads the operand's later value |
| 6 (operand written after the expression) | the expression read the default `0`, and now it reads the written value |

### What the prototype measured

A prototype of the rule (R1) applied conditions 1 to 6 exactly, with condition 4 checked
before the walk. On the lists of `src/math.ts`, condition 4 keeps no value, condition 5 keeps 12
in `sinf`, and condition 6 keeps 5. Per function, through `mathModule`:

| function | body bytes | locals (4-byte units) | operand height | frame cost |
|---|---|---|---|---|
| `sinf`, `cosf` | 11,359 → 5,304 | 1,801 → 308 | 3 → 5 | 7,248 → 1,292 |
| `powf` | 4,282 → 1,836 | 665 → 92 | 3 → 7 | 2,704 → 444 |
| `expf` | 641 → 373 | 138 → 25 | 2 → 4 | 588 → 152 |
| `%` | 680 → 680 | 11 → 11 | 5 → 5 | 104 → 104 |

Frame cost is `20 + 4·(units + 2·height)` bytes (`src/wasm.ts:623`–`630`, `:1145`–`1151`). The pass
trades locals for operand height, and the trade is in favour of the bound: `sinf`'s frame
falls by a factor of 5.6.

### Options considered

| option | what | verdict |
|---|---|---|
| **A. `stackify` in `encodeMath`** | as above | **chosen.** `math.ts` and its proofs stay as they are. The existing tests check the rewrite. Cost: the module runs a rewrite of the list, so the §10 sentence changes. |
| B. `stackify` in `src/math.ts` | `define` returns the rewritten list. `evaluate` and the module run it. | lost: the tests then compare the rewritten list with itself, so a fault in the rewrite is invisible. Proof MATH-07 covers the list before the rewrite. |
| C. A new `Builder` that emits trees | a value knows its readers before it is emitted | lost: it rewrites the four definitions (about 1,000 lines of `src/math.ts`) and their proofs, for the same bytes. |
| D. `wasm-opt` after `toWasm`, in the host build | Context | lost: a package for the host, and the depth bound no longer describes the module (commitment 3). The owner chose against it on 2026-12-02. |
| E. A shared `__rem_pio2` function for `sinf` and `cosf` | one copy of the reduction, called twice | not in this plan (Non-goals). It saves bytes only when a program uses both, and it adds a call edge to Proof B. |

## Implementation Plan

One phase. It is one commit (`feedback_commit_by_feature.md`). The gate is `npm run check` on
Node 22 (`project_node_22_required.md`).

### Phase 1 — the rule, its tests, the new digests

Build:

- `src/wasm.ts`: `stackify`, as Architecture states it. `encodeMath` calls it before the
  encode. Export it for the tests, beside `mathModule`.
- `src/wasm.ts:1012`–`1020`: the comment of `encodeMath`. It states the rule and the reason the
  bits do not change. It no longer says "one to one".
- `test/fixtures/example-module-digests.json`: record the digests again. `delta.moveby` holds
  no math, so its digest stays. The other five change. The two tests that read the file
  (`test/compile.test.ts:533`, `:624`) get one line in their comment that names this plan.
- `e2e/CASES.md`: MATH-04, "one list of exact steps on both sides" becomes "the same operations
  on the same operands on both sides". New row MATH-10: the rule, `n/a`, naming the vitest
  tests below. MATH-08 states the sample: every special pattern, every 64th pattern of the
  rest, 0 differences, stack-form encoding.
- `test/proofs/math-exhaustive.mts`: a sample mode. It runs every pattern whose exponent field
  is 0 or 255: the zeros, the subnormals, the infinities, the NaNs. It runs every 64th pattern
  of the rest. The full space stays the default, and the header states both modes.
- `test/proofs/math-exhaustive.result.txt`: the output of the sample run replaces it, with its
  coverage and its date.
- `CLAUDE.md` §10, Numbers: the sentence at `CLAUDE.md:844`–`845` (Constraints).

Tests, in `describe('wasm: stackify')` in `test/wasm.test.ts`. Each hand-built list goes
through `mathModule`, and each result must equal `runMath` on the unchanged list, bit for bit:

- `a value written once and read once moves to its read`. The encoded function declares fewer
  locals than the list.
- `a value read twice stays a local` (condition 3).
- `a value written by local.tee stays` (condition 2).
- `a value written in an arm and read after the if stays` (condition 4). The test takes the
  path where the arm does not run.
- `an expression that writes a local stays` (condition 5).
- `an operand written twice keeps the expression in place` (condition 6).
- `a parameter the list writes keeps the expression in place` (condition 6).
- `an operand written after the expression keeps it in place` (condition 6).
- `sin, cos, exp, pow and % give the interpreter's bits after the rewrite`: 20,000 seeded
  32-bit patterns per argument, through `mathModule`, against `runMath`.
- `the rewrite shrinks sin, cos and pow, and grows no math function`. `mathModule(SINF)` and
  `mathModule(COSF)` at most 7,000 bytes. The prototype measured 6,135, and 12,190 before.
  `mathModule(POWF)` at most 3,200: measured 2,668, and 5,114 before. The margins (14% and
  20%) allow for differences between the prototype and the code of Phase 1. `EXPF` and `MODF` are at most their size before the rewrite.

The tests that exist today run on the rewritten encoding with no edit:
`sin, cos, exp and pow agree with evaluate bit for bit` (`test/wasm.test.ts:1044`),
`each operation of the list gives the same bits in wasm as in the interpreter` (`:1056`),
`$mod gives the bits of JavaScript % in the interpreter too` (`:1171`), the opcode walker
(`:1212`), the example sweeps, and `e2e/features/math.feature`. The feature pins one input of
each reduction path, including one of the 28 inputs that recompute with two terms
(`e2e/features/math.feature:14`–`16`).

Negative controls, each run once and then reverted: remove each of conditions 2 to 6 in turn.
The matching test goes red.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: stackify"`, then `npm run check`.

After the gate, with `src/wasm.ts` final, run the sample once:
`npx tsx test/proofs/math-exhaustive.mts 6`, about 12 minutes. Expected: 0 differences. The
run sits outside the gate, as the full run did. After it, no edit to `src/wasm.ts` or
`src/math.ts` in this plan, so the result file describes the module that ships.

Comprehension gate topic: a list writes `t` from an expression that reads `v`, then writes `v`
a second time, then reads `t` once. Which condition keeps `t` in a local? What does the module
return for `t` if the pass moves it anyway?

## Requirements

Functional:

- [ ] `encodeMath` encodes `stackify(fn)`. `mathModule` and `toWasm` both go through it.
- [ ] A value written once with `local.set` and read once moves to its read when conditions 1
      to 6 hold. In every other case, it stays a local.
- [ ] Each local that no op names after the moves leaves the function's declarations.
- [ ] `sin`, `cos`, `exp`, `^` and `%` give the bits of `evaluate` in the module: the existing
      tests at `test/wasm.test.ts:1044`, `:1056` and `:1171` pass with no edit.
- [ ] Each hand-built list of Phase 1 gives the bits of `runMath`.
- [ ] Every example gives the same values on both paths. The sweeps of `test/wasm.test.ts` and
      `e2e/features/examples.feature` pass with no edit.
- [ ] The sample run gives 0 differences: every special pattern, and every 64th pattern of the
      rest, through `runMath` and through `mathModule` on the rewritten list. The result file
      and MATH-08 state this coverage.

Non-functional:

- [ ] `src/math.ts` does not change.
- [ ] No module holds a `loop`, an import or a `memory.grow` (`test/wasm.test.ts:1212`).
- [ ] `mathModule(SINF)` and `mathModule(COSF)` are at most 7,000 bytes. `mathModule(POWF)` is
      at most 3,200. No math module grows.
- [ ] The depth bound changes no line. `encodeMath` reports the locals and the height of the
      code it emits.
- [ ] `src/wasm.ts` adds no package.

## Non-goals

- **The cost of a large program: `$fill` per leaf, and the host table.** For `full.beat4` they
  are 56 KB and 23 KB. Another plan can take them, with its own measurements.
- **A shared `__rem_pio2` for `sinf` and `cosf`** (option E). It needs a call edge in Proof B,
  and it saves bytes only when a program uses both.
- **More rules than one.** `local.tee` for a value read twice, a constant emitted again at each
  read, and the move of an expression that holds an `if`. Condition 5 keeps every `if` with a
  local in its arms in place, and the value of a typed `if` stays a local. None of these is
  measured. Each can be a later rule, with the same tests.
- **A rewrite of the program's own functions.** The compiler's bytecode is already stack code.
  Only the math lists are SSA.
- **`wasm-opt`, and brotli for transfer.** The host decides how it serves a module.
- **The full 2^32 run on the new encoding.** The owner chose the sample (2026-12-06, OQ1 (c)).
  The sample keeps every special pattern and reaches every branch path, so the gap is the
  patterns between its samples. The full mode of the script stays, so a later run can close the
  gap. `^` has no exhaustive run under either form: it takes two arguments, so it has 2^64
  input pairs.

## Open Questions

None. OQ1 — the 2^32 run on the new encoding — was answered on 2026-12-06: option (c), the
sample. Decision 5 and Phase 1 hold the answer.

## Constraints

- **Commitment 1, no package.** `stackify` is about 80 lines of TypeScript in `src/wasm.ts`.
  The module gets no import, and its memory does not change.
- **Commitment 2, no parser in the module.** No change.
- **Commitment 3, the verifier first.** No change. `toWasm` runs the verifier, then encodes. The
  depth bound reads the locals and the height that `encodeMath` measures on the emitted code.
  The depth-bound test (`test/wasm.test.ts:665`) builds program frames only, and none of them
  calls math. So its boundary does not move.
- **Commitments 4 and 5, first-order and acyclic.** No call is added or removed.
- **Commitment 6, forward jumps.** The pass adds no branch and no `loop`. An `if` keeps its
  arms, and a move goes only into a later arm.
- **Commitment 7, the same bits.** The commitment governs the compiler. This plan changes the
  encoder, and it keeps the rule: its gate is a bit comparison of `evaluate` and the module.
- **Commitment 8, no error at draw time.** The pass runs in `toWasm`. It adds no diagnostic.
  If a list breaks the shape the rule reads, that is a compiler bug, and `stackify` throws
  `WasmError`, as `encodeMath` does today (`src/wasm.ts:1033`, `:1128`).
- **§10, Numbers — one sentence changes.** Today: "`evaluate` runs that list, so it is the
  oracle for every other backend that runs the same list, and a comparison with such a backend
  is exact." Proposed: "`evaluate` runs that list, so it is the oracle for every other backend
  that runs the same operations on the same operands, and a comparison with such a backend is
  exact. The module runs the list in stack form (`stackify` in `src/wasm.ts`)." The owner
  approves this text at T3.
- **`project_standalone_wasm_math.md`.** The module keeps its own math, with no import.
  `evaluate` still runs the same algorithm.
- **The board.** Collides with `publish-package` (`proposed`) on the comments of `src/**`
  (its Q7) and on `CLAUDE.md` §10. Collides with `instance-memory` (`proposed`) and
  `publish-package` on `T`. Neither collision is live while both plans are `proposed`.

## References

- **R1 (Tier 3)** — the measurements of this plan, 2026-12-02, Node 22.23, at `d694e20`. The
  section and function breakdown, the `wasm-opt` table, the prototype pass and its numbers are
  in `.claude/memory/session_log_20261202_math_stackify_plan.md`.
- **R2 (Tier 2)** — Binaryen, `wasm-opt`, version 123.0.0 (npm package `binaryen`). Used only
  to measure the ceiling. Nothing in this repository depends on it.
- **R3 (Tier 3)** — the list and its builder: `src/math.ts:52`–`101` (`MathType`, `MathOp`,
  `MathFunction`), `:311`–`433` (`Builder`), `:436`–`445` (`define`), `:654` (`runOps`), `:705`
  (`runMath`).
- **R4 (Tier 3)** — the encoder: `src/wasm.ts:757`–`763` (`MATH_LISTS`), `:851` (`stackify`),
  `:1021`–`1153` (`encodeMath`), `:1175` (`mathModule`), `:1462` (the call in `toWasm`),
  `:611`–`630` (the frame-cost model).
- **R5 (Tier 3)** — the tests that hold the module's math against the interpreter:
  `test/wasm.test.ts:1044`, `:1056`, `:1171`, `:1212`; `e2e/features/math.feature:14`–`16`;
  `test/proofs/math-exhaustive.mts`, `test/proofs/math-exhaustive.result.txt`; CASES rows
  MATH-04 and MATH-08 (`e2e/CASES.md:1403`, `:1407`).
- **R6 (Tier 3)** — commitments 1, 3, 6, 7 and the Numbers rule: `CLAUDE.md` §10
  (`CLAUDE.md:844`–`845` for the sentence that changes).
- **R7 (Tier 3)** — the host build, where `toWasm` runs:
  `moveby/packages/moveby-build/src/scene.ts:126`.

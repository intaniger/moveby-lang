# Retire the Rust crate `runtime/`

## Status — latest (2026-12-01)

`implemented`. All ten phases are built and passed their test gates, by the owner's executive
order (R8) with a standing deferral of the comprehension gate: ten questions wait in the board's
debt `D`. The verification stage is done (`e2e/CASES.md`, "The verifier and the retired crate").
T8 and T9 wait on the owner. Nothing is committed.

The owner answered OQ1 to OQ8 before the build:

| settled by the owner, 2026-12-01 | |
|---|---|
| OQ1 (b) | Port Proof A and Proof B to TypeScript. Run them before `toWasm`. |
| OQ2 (a) | `evaluate` stays the reference and a public export. |
| OQ3 (a) | Rewrite handbook parts 5 and 6 for the wasm path. |
| OQ4 (a) | A short input record gives the stable code `input_too_short`. |
| OQ5 (c) | The three deferred questions about the Rust crate are void. |
| OQ6 (a) | The Rust size limits do not come across. `toWasm` keeps its depth bound, and adds only a bound that a module itself needs. |
| OQ7 (a) | The verifier also checks the fields that the Rust verifier never had. |
| OQ8 (a) | `init` and `evaluate` run the verifier too. |

**What shipped.** `src/verify.ts` (27 codes in `VERIFY_CODES`, `verify`, `VerifyError`), run first
by `toWasm` (a diagnostic of kind `verify`), `init` and `evaluate` (`VerifyError`). `toWasm`
refuses `too_many_params`, `too_many_locals`, `body_too_long` and `bad_branch_shape` with a
diagnostic; D19 is repaired. `EvaluateError` carries `input_too_short` and is exported. `runtime/`,
`scripts/differential.mjs`, `test:runtime` and `build:wasm` are deleted; `tsc --noEmit` is the
first step of `npm run check`. `CLAUDE.md` §10, the plans, the memory leaves, the handbook, the
README and the user guide name no crate. Two new sentences: `Then the module is refused with code
{string}` and `Then evaluate on a record of {int} number(s) fails with code {string}`.

**Where the build left the plan.**

- `modules` landed in `0834744`, after this text's base `7ae59ae`, and added the `computed` kind
  argument. The agent applied OQ7 (a) to it with existing codes: `output_out_of_range`,
  `output_arity`, and `bad_slot` for a read of a slot that is not `using`. The agent also added
  `bad_input_path`. The owner can remove these rules (CASES.md owner question 20).
- Phase 4: the fold puts the body of a `let` called with constants only in place of the call, so
  WASM-14 passes a dynamic argument. A module of 49,999 leaves was not built in the gate: its first
  `draw` takes minutes (VER-11). The boundary is the frame instead: 50,000 locals load, 50,001 do
  not. `body_too_long` got a vitest test at its boundary (7,654,317 and 7,654,323 bytes).
- Phase 5: the tests the plan named changed as it said. No other test broke.
- Phase 7: BR-06 is new, and five verifier facts got a vitest test.
- Phase 10 also corrected `guide/troubleshooting.md` and `guide/running.md`, which the plan did
  not name. Removing the root `dist/` line of `.gitignore` un-ignored `editors/vscode/dist/`; it
  has its own line now.
- `math: the definition` (4.2 s alone, 5 s default) timed out once beside the new tests, and
  got an explicit 30 s limit.

**Measured.**

| | before phase 1 | after phase 10 |
|---|---|---|
| `npm run check` | 21.6 s, with `cargo` | 22.6 s, with `tsc` and the new tests |
| vitest | 460 tests | 512 tests |
| scenarios | 1,726 × 2 | 1,734 × 2 |
| catalogue | 519 rows | 539 rows |
| expected failures | 37 | 43 |

`verify` takes 1.45 ms on the largest program of the suite (5,602 instructions, `interpolate`
two hundred deep) and 1.1 µs on `Push 1; Ret` (Node 22.23). `npm test` took 5.96 s before
phase 5 and 6.05 s after it.

## Summary

The project has three implementations of one instruction set: `src/evaluate.ts`, the WebAssembly
module that `toWasm` writes, and the Rust crate `runtime/`. No host and no test path needs the
Rust crate now, except the gate. This plan first ports the Rust verifier to TypeScript. The new
verifier guards `toWasm`, `init` and `evaluate`, and it checks more than the Rust verifier did.
Then the plan deletes `runtime/` and the differential harness. Then it rewrites the binding text
and the handbook. **The accepted cost:** the project loses its only evaluator that is written
apart from the TypeScript side. The repository also gains a verifier in TypeScript that it must
maintain, and each stateless `evaluate` call pays for one check.

## Context

### What exists today

```
                          src/compile.ts
                          (one compiler)
                                 │ Bytecode (a TypeScript object)
          ┌──────────────────────┼─────────────────────────────┐
          ▼                      ▼                             ▼
   src/evaluate.ts          src/wasm.ts toWasm            runtime/ (Rust)
   the reference            one .wasm per program         verify.rs: Proof A + B
   evaluator                the delivery path             eval.rs:  the dispatch loop
          │                      │                             ▲
          └── e2e on both ───────┘                             │
              exact, every scenario                            │
          │                                                    │
          └── scripts/differential.mjs ── writes Rust literals ┘
              runtime/tests/differential.rs (generated, git-ignored)
```

- `npm run check` ends with `npm run test:runtime`, which is `cargo test` on `runtime/`
  (`package.json`, the `check` script).
- `runtime/src/verify.rs` is 509 lines. It rejects a program with one of 27 stable codes. The
  handbook says 25 (`docs/05-verification.md`, "The twenty-five errors"). The handbook is stale.
- `runtime/tests/runtime.rs` holds 55 tests. Of these, 26 check what the evaluator computes, and
  29 check what the verifier rejects or reports.
- `scripts/differential.mjs` compiles each example, samples it 400 times, and writes the
  TypeScript results into a Rust test (`scripts/differential.mjs:1`–`11`).
- Nothing reads bytecode from a file or from a network. No wire format exists
  (`docs/09-roadmap.md` §05 item 1).
- `../moveby` does not use this crate. Its engine is its own crate, `packages/wasm-engine`.
- The Rust oracles in `experiments/` are their own code
  (`experiments/beats-corpus/translate.mjs:2`).

### What happens today to bytecode that this compiler did not write

Measured on `7ae59ae` with hand-built `Bytecode` objects, on Node 22.23.

| hand-built bytecode | `init` and `draw` | `toWasm` and the module |
|---------------------|-------------------|-------------------------|
| A `LoadInput` past the record | no number, no error | The module loads. `draw` throws `RuntimeError: memory access out of bounds`. |
| A `LoadLocal` past the frame window | no number, no error | `CompileError` from the engine |
| A stack underflow | no number, no error | `toWasm` throws `WasmError`, with no stable code |
| A `reads` slot past the record | the first value, for each frame | `CompileError` |
| An output `func` past the function table | `TypeError` | `CompileError` |
| A `Jump` back to instruction 0 | `draw` does not return. A timeout stopped the probe. | `toWasm` throws (`test/wasm.test.ts:465`) |

The engine's validator therefore does not replace a verifier. It does not see a read past the
record until a frame runs.

### Where a wrong value hides

A wrong value with no error needs one fact that the bytecode states twice, with two copies that
disagree:

- a leaf's code and its `reads`;
- a slot and the part of the record that it must be in;
- a slot and the name or path beside it;
- the input counts and the record width;
- a kind's `id` and the kind names.

The compiler writes no disagreement. Measured on `7ae59ae`: 1,302 programs, 1,973 leaves, 28
block fields, 282 objects and 26 `using` arguments give no disagreement.

| what the bytecode states wrongly | what happens today |
|----------------------------------|--------------------|
| `reads` leaves out a slot that the code reads | A stale value, in a frame where that slot changes and no listed slot changes |
| A block's `snap` or `slot` | A wrong value. In one case `init` and the module give different wrong values. |
| A `using` argument's slot | A wrong `$args` value. For a slot past the record, `init` and the module differ. |
| A kind's `id` | A wrong `$kind` |
| One input name is missing, and the record width stays | The missing input reads as 0 |
| An input path appears twice | A wrong value |
| One input path is a prefix of another (`a`, `a.x`) | `draw` throws `dynamic_missing`, which blames the host |

A `reads` with an extra slot gives a right value. The stateless `evaluate` has no leaf cache, so a
false `reads` has no effect there.

Some wrong values agree with the rest of the file, and no check can see them. Two input names in
the wrong order are one example: `['b', 'a']` makes `a - b` give `b - a`. Measured: `-7` for `7`.

### A defect that compiler output can hit today (D19)

`wasm-backend` has this fault. The compiler accepts each program below, and `toWasm` returns a
module. Then `loadWasm` throws `CompileError` with no stable code.

| program | result at load (Node 22.23) |
|---------|-----------------------------|
| 1,000 dynamic inputs, `using` inputs, or parameters of one `let` | loads |
| 1,001 of any of these | `param count of 1001 exceeds internal limit of 1000` |
| 49,000 `out field` leaves | loads |
| 50,000 `out field` leaves | `local count too large` |

The `let` with 1,001 parameters runs on `init`. The limits are the engine's: 1,000 parameters, and
50,000 locals that include the parameters [WASM-JS]. A hand-built frame of 2^32 makes `toWasm`
itself throw `WasmError: LEB128 value out of range`.

### What the crate does that nothing else does

| fact | where it lives today | after this plan |
|------|----------------------|-----------------|
| Proof A and Proof B on bytecode from any source | `runtime/src/verify.rs` | `src/verify.ts` |
| An evaluator written apart from the TypeScript side | `runtime/src/eval.rs` | Gone. `evaluate` and the module both run the output of `src/compile.ts`, and both use `src/math.ts`. |
| Size limits | `runtime/src/verify.rs:29`–`40`, `runtime/src/op.rs` | Dropped (OQ6) |
| Read-sets computed from the code, `Verified::reads` | `runtime/src/eval.rs` | `src/verify.ts` compares them with `outputs[].reads`. Today `toWasm` and `evaluate` trust that field (`src/wasm.ts:1194`–`1195`, `src/evaluate.ts:296`, `:302`). |
| A comparison of the compiler's read-sets with read-sets that Rust computes apart, for each example | `scripts/differential.mjs`, `readsTest` | `src/verify.ts` makes the same comparison for each program that it checks |
| A stable code for a short input record, `input_too_short` | `runtime/src/eval.rs:41` | `EvaluateError` (phase 6) |
| The defect D1: `max`, `min` and `clamp` ignore a NaN | `runtime/src/eval.rs` | Closed with the crate |
| The tolerance on `sin`, `cos`, `exp`, `pow` | the header of the generated `differential.rs` | Gone. Every remaining comparison is exact. |

### Why this is a separate plan

`wasm-backend` chose to keep `runtime/` and named this plan as its follow-up
(`.claude/tasks/wasm-backend.md:252`–`253`, `:947`–`956`).

## Decision

Port the checks of `runtime/src/verify.rs` to a new file, `src/verify.ts`, and add checks for the
fields that the Rust verifier never had. `toWasm`, `init` and `evaluate` run the verifier first. A
refusal carries a stable code. The Rust size limits do not come across. `toWasm` also refuses a
program that a module cannot hold, which closes D19. Give a short input record the code
`input_too_short`. Then delete `runtime/`, `scripts/differential.mjs`, `npm run test:runtime` and
`npm run build:wasm`, and rewrite `CLAUDE.md` §10, the plans that name the crate, the handbook and
the README. **The cost:** a fault that `src/compile.ts` gives to both evaluators shows in neither
of them, unless the fault breaks a rule of the verifier.

## Architecture

### After this plan

```
        src/compile.ts            bytecode from another source
              │ Bytecode                     │
              └───────────────┬──────────────┘
                              ▼
                     src/verify.ts  ──── refuses ──► a stable code
                     Proof A · Proof B
                     tables · fields
                      │              │
           ┌──────────┘              └──────────┐
           ▼                                    ▼
   src/evaluate.ts                       src/wasm.ts toWasm ── refuses ──► a diagnostic:
   init · evaluate                       module-only rules                 branch shape,
                                                │                          limits, depth
                                                ▼
                                          .wasm module ──► engine validator
```

A host that holds a `.wasm` file from another source gets no new guard. The verifier reads
bytecode. `loadWasm` reads a module (`src/wasm.ts:23`).

### The owner's choices

| choice | cost | what lost, and why |
|--------|------|--------------------|
| Port the verifier to TypeScript (OQ1) | TypeScript to write, test and maintain, for a caller that does not exist yet | Accept the loss: foreign bytecode could trap, hang or give wrong values. Keep `verify.rs`: `cargo` stays in the gate. |
| Keep `evaluate` as it is public (OQ2) | Two evaluators to keep equal | Remove or delete it: a breaking change, or no comparison of any kind |
| Check the fields that Rust never had (OQ7) | More code than a plain port. A harmless difference in `reads` is also refused. | Only the Rust checks: most rows of the table above stay silent. Also check JavaScript types: no wire format defines them. Ignore `reads` and compute it: no second walk compares with the compiler. |
| `init` and `evaluate` verify (OQ8) | Each `evaluate` call pays one pass over the program | Only `toWasm`, or only `init`: `draw` could still run with no end |
| No Rust size limits (OQ6) | A very large program from another source can make a path use much time and memory, or end with no stable code | Port the limits: they refuse programs that run today. Limits on request: two modes. |

The size limits would refuse programs of the behaviour suite. Measured on `7ae59ae`:

| scenario | what it needs | the Rust limit |
|----------|---------------|----------------|
| `INT-37`, interpolate twenty deep | a frame of 120 | 64 |
| `INT-37`, interpolate two hundred deep | 5,602 instructions, a frame of 1,200 | 4096, 64 |
| `LIM-07`, a right-nested form two hundred deep | a frame of 200, an operand stack of 201 | 64, 32 |

### What the verifier refuses

`verify(bytecode)` returns success, or one code and a message.

| group | codes | count |
|-------|-------|-------|
| Per function (Proof A) | `func_out_of_range`, `missing_ret`, `bad_state_index`, `bad_local_index`, `bad_jump_target`, `backward_jump`, `height_mismatch`, `unreachable`, `stack_underflow`, `not_one_result`, `bad_call_target`, `arity_mismatch`, `frame_delta_mismatch` | 13 |
| The call graph (Proof B) | `no_functions`, `call_graph_cycle` | 2 |
| The output and block tables | `output_out_of_range`, `output_arity`, `block_out_of_range`, `block_arity`, `block_slot`, `block_order` | 6 |
| What the Rust types gave for free | `unknown_op`, `bad_operand` (an index or a count that is not a non-negative integer; a `Push` value is any number) | 2 |
| The fields that Rust never had | `read_set_mismatch`, `bad_slot`, `bad_kind_id`, `bad_input_path` | 4 |

The first three rows are 21 of the 27 Rust codes. The other six were size limits:
`too_many_functions`, `code_too_long`, `stack_overflow`, `frame_overflow`,
`call_depth_overflow`, `too_many_blocks`.

The rules of the fields:

- `read_set_mismatch`: a leaf's `reads` is not the list of slots that its code reads, ascending,
  each slot once.
- `bad_slot`: a block field's `slot` is not a dynamic slot, or its `snap` is not a snapshot slot.
  Or `dynamicFields[slot]` is not the field's `name`. Or a `using` argument's slot is not the
  `using` slot of its `path`. Or the record width is not the inputs plus the snapshot slots.
- `bad_kind_id`: a kind's `id` is not the index of its name in the sorted kind names.
- `bad_input_path`: one input path appears twice, or one path is a prefix of another.
- A `computed` kind argument names a function as an output does. A function index past the table
  gives `output_out_of_range`, and a function with parameters gives `output_arity`. Its function,
  and each function that it calls, reads only `using` slots. Another slot gives `bad_slot`.
  `evaluate` runs that function in each frame, and `$init` runs it once.

The checks of the fields run after the ported checks. A program with two faults gets the ported
code.

### What only `toWasm` refuses

A module has rules that an interpreter does not have. These refusals are diagnostics of `toWasm`,
as the depth bound is today (`src/wasm.ts:73`–`75`). The program still runs on `evaluate`.

| code | rule |
|------|------|
| `bad_branch_shape` | A jump is legal only in the shape that the compiler writes. |
| `too_many_params` | No function of the module has more than 1,000 parameters. `$fill` takes the dynamic inputs, and `$init` takes the `using` inputs. |
| `too_many_locals` | No function has more than 50,000 locals, its parameters included. |
| `body_too_long` | No function body is longer than 7,654,321 bytes. |

### The technical choices

| choice | rejected alternative, and why it lost | cost of the choice |
|--------|----------------------------------------|--------------------|
| The verifier is its own file, `src/verify.ts` | Inside `src/wasm.ts`. That file is the translator, and `init` needs the verifier too. | One more module. |
| The verifier walks the code for read-sets with its own function | Reuse `readSets` of `src/compile.ts`. On compiler output a reused walk always agrees with itself. | About 30 lines that say the same thing as `readSets`. |
| The walks of the verifier use no recursion | Recursion, as in Rust. `MAX_FUNCS` bounded the Rust depth. With no limit, a long chain overflows the JavaScript stack. | Explicit stacks, which are longer to read. |
| `toWasm` returns a diagnostic. `init` and `evaluate` throw a new class, `VerifyError`, with the code | Reuse `InitError` or `EvaluateError`. Their codes speak of the input values of a call, not of the program. | One more exported class. |
| No cache of a verification result | A cache by object identity. A host can change the object between two calls. | Each `evaluate` call pays one pass. |
| The module rules live in `toWasm`, not in the verifier | In the verifier. `init` and `evaluate` would then refuse programs that run today. | Two places refuse a program. |
| Each `switch` over `Op` ends in a `never` check, and `npx tsc --noEmit` joins `npm run check` | A `default` arm. A new instruction would pass the verifier with no stack effect. | The gate runs the type check too. It passed on 2026-12-01. |

## Implementation Plan

Ten phases, in dependency order. The `file:line` citations are of `7ae59ae`. Before phase 1, check
each one against the commit that the build starts from.

### Phase 1 — Proof A in TypeScript

Build: `src/verify.ts` with `verify(bytecode)`. It holds `unknown_op`, `bad_operand` and Proof A
for each function. Nothing calls it yet. Add `npx tsc --noEmit` to `npm run check`. The first
tests are the hand-built cases of Context.

Test gate:

```
npx vitest run test/verify.test.ts -t "verify: proof A"
npm run check
```

- `a backward jump gives backward_jump`
- `a jump out of its function gives bad_jump_target`
- `two jumps that disagree at one target give height_mismatch`
- `unreachable code gives unreachable`
- `a stack underflow gives stack_underflow`
- `a function that leaves two values gives not_one_result`
- `a missing Ret gives missing_ret`
- `a read past the record gives bad_state_index`
- `a read past the frame window gives bad_local_index`
- `a bad call gives bad_call_target, arity_mismatch or frame_delta_mismatch`
- `an unknown instruction gives unknown_op`
- `an index that is not a non-negative integer gives bad_operand`
- `a negative Push value passes`
- `it accepts every program of the examples and the behaviour suite that compiles`

The last test compiles each example and each `Given the program:` block of `e2e/features`, with
each row of an outline.

Comprehension gate topic: why the verifier records a height at each jump target and does not keep
one running total.

### Phase 2 — Proof B and the tables

Build: the call graph, the cycle check, the output table and the block table, with no recursion.

Test gate:

```
npx vitest run test/verify.test.ts -t "verify: tables"
npm run check
```

- `a call cycle and a self call give call_graph_cycle`
- `a program with no function gives no_functions`
- `a bad output gives output_out_of_range or output_arity`
- `a bad block table gives block_out_of_range, block_arity or block_slot`
- `a read of its own or a later snapshot gives block_order, also through a call`
- `a chain of 100,000 functions does not overflow the stack`
- `each code is distinct`

Comprehension gate topic: which functions the block-order check reads for one block.

### Phase 3 — the fields that Rust never had

Build: the four rules of the fields.

Test gate:

```
npx vitest run test/verify.test.ts -t "verify: fields"
npm run check
```

- `a read-set that differs from the code gives read_set_mismatch`
- `a block slot in the wrong part, or with another name, gives bad_slot`
- `a using argument whose slot disagrees with its path gives bad_slot`
- `a record width that is not the inputs plus the snapshot slots gives bad_slot`
- `a kind id that disagrees with the names gives bad_kind_id`
- `a repeated input path, or a prefix of another, gives bad_input_path`
- `a computed argument out of range, with parameters, or that reads a dynamic slot is refused`
- `it accepts every program of the examples and the behaviour suite that compiles`

Comprehension gate topic: which frame shows a stale value for a `reads` that leaves out one slot,
and which frame hides it.

### Phase 4 — `toWasm` refuses what a module cannot hold (D19)

Build: `too_many_params`, `too_many_locals` and `body_too_long`. `toWasm` checks the parameter and
local counts first: before it encodes anything, and before its depth bound. It checks each body
before it writes the module.

Add one step that states a refusal of the module, with its scenarios and their rows in
`e2e/CASES.md`, and run `npm run vocabulary`. The step calls `toWasm` itself, so it gives the same
result on both profiles. Its scenarios compile and do not initialise, because only the
initialisation depends on the backend (`e2e/support/backend.ts:34`–`36`). No tag is needed.

Test gate:

```
npx vitest run test/wasm.test.ts -t "toWasm limits"
npm run check
```

- `1,001 dynamic inputs give too_many_params`
- `1,001 using inputs give too_many_params`
- `a let with 1,001 parameters gives too_many_params`
- `1,000 parameters give a module that loads`
- `50,000 leaves give too_many_locals`
- `a frame of 50,000 gives too_many_locals, not depth`
- `a frame of 2^32 gives too_many_locals`

Comprehension gate topic: which two functions of a module take the input counts as parameters,
and what the `init` of `src/evaluate.ts` does with a program that `toWasm` refuses here.

### Phase 5 — the verifier guards the three entry points

Build:

- `toWasm`, `init` and `evaluate` call `verify` first. `toWasm` returns a diagnostic of kind
  `verify`. `init` and `evaluate` throw `VerifyError`. Export the class from `src/index.ts`.
- The branch-shape refusals of `toWasm` become the diagnostic `bad_branch_shape`.
- Change these tests, which break a new rule:
  - `test/wasm.test.ts:465`, `:477` and `:744` expect a throw. Expect the diagnostic. The
    program of `:477` holds code that no path reaches, so it gives `unreachable`.
  - The `chain` helper (`test/wasm.test.ts:667`) builds an output leaf that takes a parameter and
    states `reads: [0]` with no `LoadInput`. Rebuild the chain so that it still finds the depth
    bound.
  - The `step` helper (`test/compile.test.ts:2860`) gives each condition `reads: []`, and the
    condition reads inputs. State the true list.

Test gate:

```
npx vitest run test/verify.test.ts -t "verify: guards"
npm run check
```

- `toWasm gives a diagnostic with the code and does not throw`
- `init and evaluate throw VerifyError with the code`
- `a forward jump outside the branch shape gives bad_branch_shape`
- `each hand-built case is refused before it runs`
- `an example with one changed instruction or field is refused, or it runs to the end`

The last test changes one value to another value of the same type. It runs the result on `init`,
`evaluate` and the module. It allows a stable code. It allows no other throw, no trap and no
endless run.

`npm run check` runs each scenario through `init` and through `toWasm`. A verifier that refuses
compiler output therefore turns the gate red. Measure `npm test` before and after this phase:
one fold test calls `evaluate` more than 380,000 times (`test/compile.test.ts:3208`, `:3241`).

Comprehension gate topic: what a host gets from `init` for a backward jump, before and after this
phase.

### Phase 6 — `input_too_short`

Build: a flat array stays only in `evaluate(bytecode, input)` (`src/evaluate.ts:356`). Give
`EvaluateError` the code `input_too_short` there. Export `EvaluateError` from `src/index.ts`. This
is a behaviour change. Add a scenario and its row in `e2e/CASES.md`. If no step reaches the call,
add one step and run `npm run vocabulary`.

Test gate:

```
npx vitest run test/compile.test.ts -t "input_too_short"
npm run check
```

- `evaluate on a short record throws input_too_short`
- `the package exports EvaluateError`

Comprehension gate topic: which call can still meet a short record, and what `draw` gives for a
missing value.

### Phase 7 — map the 55 Rust tests

Build:

- Add a table `## Test map` to this plan. Write one row per test in `runtime/tests/runtime.rs`:
  the Rust test name, the fact it checks, the TypeScript test or e2e id that checks the same fact,
  or "dropped" and the reason. A verifier test maps to a test of `test/verify.test.ts`. A test of
  a size limit is dropped (OQ6).
- Add an e2e scenario for each evaluator fact with no scenario, with its row in `e2e/CASES.md`.
- Add a TypeScript test for each verifier fact that still has none.

Test gate: `npm run check`. Then this command gives 55, one map row per Rust test. It gives 0
before this phase.

```
awk '/^## Test map/{f=1;next} /^## /{f=0} f' .claude/tasks/retire-runtime.md \
  | grep -cE '^[|] `[a-z_0-9]+` [|]'
```

An example of why the map matters. A change from `<` to `<=` in the Rust `step` once passed the
differential test, and only a unit test caught it (`docs/01-overview.md`, "The duplicate the
differential harness does not catch").

Comprehension gate topic: pick one row marked "dropped". Name the Rust error it gave, and say why
the TypeScript side cannot meet the same input.

### Phase 8 — delete the crate and its gate step

Build:

- Delete `runtime/` and `scripts/differential.mjs`.
- In `package.json`: delete `test:runtime` and `build:wasm`. Delete `&& npm run test:runtime`
  from `check`.
- In `.gitignore`: delete the lines for `runtime/target/` and `runtime/tests/differential.rs`.
- Rewrite the source comments that name the crate, in `src/`, `test/` and `e2e/`. The greps below
  find them. Change comments only. Change no code.
- On the board, close the three void questions (OQ5) and the defect D1.

Test gate: `npm run check`. Then both commands give no line. The second command allows one kind of
hit: a comment that names Rust as the source of a constant.

```
grep -rnE "runtime/|cargo|differential[.](mjs|rs)" src test e2e scripts package.json .gitignore
grep -rn "Rust" src test e2e | grep -vE "rem_euclid|std::f32::consts"
```

Comprehension gate topic: after this phase, which command in `npm run check` fails first when a
new instruction has no stack effect in the verifier.

### Phase 9 — the binding text and the other plans

Build:

- `CLAUDE.md` §10:
  - Commitment 1: the rule moves to the module and to its writers. `src/wasm.ts`, `src/math.ts`
    and `src/verify.ts` add no npm package. A module has no imports, and its memory has a fixed
    size and never grows.
  - Commitment 2: "the runtime never parses" becomes "the module holds no parser".
  - Commitment 3: "Nothing is translated or evaluated until the verifier passes." State that a
    foreign `.wasm` file is not checked.
  - Commitment 5: the ban is checked three times: the compiler, `src/verify.ts` and `toWasm`.
  - Commitment 6: the verifier and `toWasm` check it.
  - Commitment 7: "both paths" becomes `evaluate` and the module. Remove the reason "the two
    evaluators can differ in the last bit". The rule itself stays (Non-goals).
  - Commitment 8: name `EvaluateError` with `input_too_short` in place of
    `EvalError::InputTooShort`, and name `VerifyError` beside `InitError` and `DrawError`.
  - Surfaces: remove `R`, `V`, `E` and `D`. Add `P`, which is `src/verify.ts`. A new instruction
    touches `C`, `P`, `F` and `W`.
  - Test commands: remove the runtime, differential and wasm-build lines. State that
    `npm run check` runs `tsc`.
  - Review procedure: remove the differential regeneration.
  - Craft rules: the Rust list becomes the verifier rules: a `never` check, no `default`, and one
    distinct code for each rule. In "Numbers", remove the two Rust lines.
- `.claude/tasks/wasm-backend.md`: change the non-goals that say "until a follow-up plan retires
  it" to state that this plan retired it.
- `.claude/tasks/fold.md`: its "What the runtime demands from new code" section and its per-phase
  differential step. Cite `src/verify.ts`.
- `.claude/tasks/modules.md`: remove the line about the ceilings of the interpreter path. Reword
  the lines that say "the runtime". Remove `D` from its board write-set.
- `.claude/tasks/nested-inputs.md`: reword the lines that name the Rust crate.
- `.claude/tasks/instance-memory.md`: remove phase 2. Its OQ3 asks about a Rust limit of 256
  slots, which no longer exists: remove it. Its board row loses `E` and `D`.
- The memory leaves that name the crate: `project_standalone_wasm_math.md`,
  `feedback_commit_by_feature.md`. Correct the lines that state current fact.

Test gate: `npm run check`. Then this command gives no line:

```
grep -nE "runtime/|cargo|EvalError|Rust" CLAUDE.md .claude/tasks/modules.md \
  .claude/tasks/nested-inputs.md .claude/tasks/instance-memory.md .claude/tasks/fold.md
```

The plans with status `implemented` keep their history in their status sections. This gate does
not check them, except `fold.md`, whose rules stay binding.

Comprehension gate topic: a new instruction `Floor` arrives. Name the four surfaces it touches,
and the check that tells you when one of them misses it.

### Phase 10 — the handbook and the README

Build (OQ3):

- Part 5 (`docs/05-verification.md`): Proof A and Proof B stay. They now run in `src/verify.ts`.
  Rewrite the citations and the code list. Add the checks of the fields, what the engine's
  validator checks, and the fact that a foreign `.wasm` file is not checked.
- Part 6 (`docs/06-runtime.md`): replace the Rust dispatch loop (§01–07) with `$init`, `$fill`,
  the memory layout and the host table. State the module rules. Keep §08–10.
- `docs/README.md`, `docs/01-overview.md`, `docs/04-bytecode.md` §09, `docs/07-testing.md` §01,
  §03, §04, `docs/09-roadmap.md`, `README.md`.

Test gate: `npm run check`. Then this command gives no line:

```
grep -rnE "runtime/|cargo|differential|Rust" docs README.md
```

Comprehension gate topic: a reader asks why a `.wasm` file from an unknown source is not safe to
run, although the repository has a verifier. Name the section that answers.

## Test map

One row per test of `runtime/tests/runtime.rs`, as it stood before phase 8 deleted it. An
evaluator fact maps to a scenario id or a vitest test. A verifier fact maps to a test of
`test/verify.test.ts`. A test of a size limit or of a bound is dropped (OQ6).

| Rust test | fact | where the same fact is checked now |
|-----------|------|------------------------------------|
| `arithmetic` | `2 + 3 * 4` in postfix gives 14 | OP-01, OP-02 |
| `the_rest_of_the_arithmetic` | `Sub`, `Div`, `Pow`, `Neg`; the top of the stack is the right operand | OP-01, OP-02 |
| `mod_is_the_euclidean_remainder` | `%` is the Euclidean remainder for each sign of `a` and `b` | OP-10 |
| `mod_edges` | `x % 0`, `-0 % 3`, `Infinity % 3`, `±5 % Infinity`, `-1e-10 % 1` | OP-10 |
| `mod_verify_pops_two_pushes_one` | Proof A gives `Mod` the binary stack effect | `test/verify.test.ts`, `each operation takes its operands, Mod among them; one fewer gives stack_underflow` |
| `the_other_builtins_keep_their_published_meaning` | `abs`, `sqrt`, `exp`, `sin`, `cos`, `max`, `min`, `clamp`, `select` | BIF-01, BIF-02 |
| `reads_named_state_fields` | `LoadInput` reads the slot of the named field | IN-01, IN-02 |
| `step_and_mix_keep_their_published_meaning` | `step` below, at and above its edge; `mix` at 0, 1 and 0.5 | BIF-01, BIF-07 |
| `sign_of_zero_is_zero` | `sign(0)` is 0, not 1 | BIF-01 |
| `comparison_yields_one_or_zero` | `<` and `>=` give 1 or 0 | OP-03 |
| `the_other_three_comparisons_yield_one_or_zero` | `>`, `<=`, `==` give 1 or 0 | OP-03 |
| `branches_take_exactly_one_arm` | an `if` takes one arm | BR-01, BR-02 |
| `local_binding_is_computed_once_and_read_twice` | a binding is stored once and read twice: the value. Its stack bound of 2: dropped, no bound is reported (OQ6) | LET-01 |
| `direct_call_passes_arguments_through_the_frame` | a call passes its arguments in the callee's frame: the value. The frame and call bounds: dropped (OQ6) | FN-01 |
| `a_caller_reads_its_own_locals_after_a_call` | `Ret` restores the frame pointer, so the caller reads its own locals | FN-01 (calls from bodies with locals) |
| `the_frame_bound_and_the_call_bound_can_come_from_different_paths` | the value through two call paths. The two bounds: dropped (OQ6) | FN-01 |
| `four_arm_piecewise_function` | each arm of a four-arm chain is taken on its own interval | BR-02; `test/wasm.test.ts`, `a four-arm piecewise chain agrees with evaluate on every interval` |
| `a_branchless_blend_and_a_branch_agree_bit_for_bit` | `mix(a, b, step(edge, s))` and the branch give the same bits | BR-06 (new in phase 7) |
| `bounds_report_the_program_not_the_ceiling` | Proof A and B report the program's bounds | dropped: the verifier reports no bound, because no size limit reads one (OQ6) |
| `rejects_a_backward_jump` | `backward_jump` | `test/verify.test.ts`, `a backward jump gives backward_jump` |
| `rejects_a_jump_out_of_its_own_function` | `bad_jump_target` | `test/verify.test.ts`, `a jump out of its function gives bad_jump_target` |
| `rejects_two_jumps_that_disagree_at_one_target` | `height_mismatch` at a target | `test/verify.test.ts`, `two jumps that disagree at one target give height_mismatch` |
| `rejects_arms_that_leave_different_heights` | `height_mismatch` at a join | `test/verify.test.ts`, `two jumps that disagree at one target give height_mismatch` (the arms leave 2 and 1) |
| `rejects_a_call_graph_cycle` | `call_graph_cycle`, two functions | `test/verify.test.ts`, `a call cycle and a self call give call_graph_cycle` |
| `rejects_self_recursion` | `call_graph_cycle`, one function | `test/verify.test.ts`, `a call cycle and a self call give call_graph_cycle` |
| `rejects_reading_past_the_state_record` | `bad_state_index` | `test/verify.test.ts`, `a read past the record gives bad_state_index` |
| `rejects_reading_past_the_frame_window` | `bad_local_index` | `test/verify.test.ts`, `a read past the frame window gives bad_local_index` |
| `rejects_a_stack_underflow` | `stack_underflow` | `test/verify.test.ts`, `a stack underflow gives stack_underflow` |
| `rejects_a_stack_overflow` | `stack_overflow` above 32 values | dropped: a size limit (OQ6). LIM-07 needs an operand stack of 201 |
| `rejects_a_function_that_does_not_leave_exactly_one_value` | `not_one_result` | `test/verify.test.ts`, `a function that leaves two values gives not_one_result` |
| `rejects_a_missing_ret` | `missing_ret` | `test/verify.test.ts`, `a missing Ret gives missing_ret` |
| `rejects_a_call_to_a_non_entry_point` | `bad_call_target` | `test/verify.test.ts`, `a bad call gives bad_call_target, arity_mismatch or frame_delta_mismatch` |
| `rejects_an_arity_mismatch` | `arity_mismatch` | `test/verify.test.ts`, `a bad call gives bad_call_target, arity_mismatch or frame_delta_mismatch` |
| `rejects_a_call_whose_frame_delta_is_not_the_caller_frame` | `frame_delta_mismatch` | `test/verify.test.ts`, `a bad call gives bad_call_target, arity_mismatch or frame_delta_mismatch` |
| `rejects_unreachable_code` | `unreachable` | `test/verify.test.ts`, `unreachable code gives unreachable` |
| `rejects_an_empty_program` | `no_functions` | `test/verify.test.ts`, `a program with no function gives no_functions` |
| `every_error_has_a_distinct_code` | each code is distinct | `test/verify.test.ts`, `each code is distinct`. The six size codes: dropped (OQ6) |
| `rejects_a_state_record_that_is_too_short` | a short record gives `input_too_short`; the full width gives a value | IN-22; `test/compile.test.ts`, `evaluate on a short record throws input_too_short` |
| `output_index_out_of_range_is_rejected` | `output_out_of_range` | `test/verify.test.ts`, `a bad output gives output_out_of_range or output_arity` |
| `output_with_parameters_is_rejected` | `output_arity` | `test/verify.test.ts`, `a bad output gives output_out_of_range or output_arity` |
| `every_output_evaluates_from_its_own_function` | each output runs its own function, whatever the layout order | OUT-02; `test/verify.test.ts`, `the verifier's read-set follows calls and both arms; a constant leaf reads nothing` (three outputs, three values) |
| `new_error_codes_are_distinct` | the output codes differ from `input_too_short` | `test/verify.test.ts`, `each code is distinct` |
| `reads_follow_calls_and_both_arms` | a read-set holds the slots of both arms and of each callee | `test/verify.test.ts`, `the verifier's read-set follows calls and both arms; a constant leaf reads nothing`; MEMO-04, MEMO-07, MEMO-24 |
| `reads_of_a_constant_leaf_is_empty` | a constant leaf reads no slot | `test/verify.test.ts`, `the verifier's read-set follows calls and both arms; a constant leaf reads nothing` |
| `reads_reach_the_fourth_word_of_the_set` | slot 200 is in the fourth word of a bit set | dropped: a fact of the Rust bit set. `src/verify.ts` keeps a read-set as a list of numbers |
| `step_takes_a_snapshot_on_the_rising_edge` | the rising edge copies the field; an on-frame keeps the snapshot | DELTA-01 |
| `step_drops_it_on_the_falling_edge` | a falling edge drops the flag; the next rise takes a new snapshot; `reset` | DELTA-02, DELTA-20 |
| `step_treats_nan_as_on_and_minus_zero_as_off` | `NaN` is on, `-0` is off | DELTA-03 |
| `step_updates_blocks_in_table_order` | the second block reads this frame's snapshot of the first | DELTA-13, DELTA-14 |
| `step_rejects_a_short_record` | the step refuses a short record | IN-22 (`evaluate`); NA-04: `draw` reads the host's object by path and never sees a flat record (`test/compile.test.ts`, `draw skips unchanged leaves`, D18) |
| `step_verify_rejects_a_bad_block_table` | `block_out_of_range`, `block_arity`, `block_slot` (four shapes). `too_many_blocks`: dropped (OQ6) | `test/verify.test.ts`, `a bad block table gives block_out_of_range, block_arity or block_slot` |
| `step_verify_rejects_a_read_of_a_later_snapshot` | `block_order`, a later block | `test/verify.test.ts`, `a read of its own or a later snapshot gives block_order, also through a call` |
| `step_verify_rejects_a_read_of_a_later_snapshot_through_a_call` | `block_order` through a call | `test/verify.test.ts`, `a read of its own or a later snapshot gives block_order, also through a call` |
| `step_verify_rejects_a_read_of_its_own_snapshot` | `block_order`, its own snapshot | `test/verify.test.ts`, `a read of its own or a later snapshot gives block_order, also through a call` |
| `the_new_error_codes_are_distinct` | the block codes are distinct | `test/verify.test.ts`, `each code is distinct` |

## Requirements

Functional:

- [x] `src/verify.ts` refuses a program that breaks one of its rules, with a distinct stable code.
- [x] `toWasm`, `init` and `evaluate` run the verifier before anything else.
- [x] The verifier accepts what the compiler writes for each example and each scenario that
      compiles.
- [x] For an example with one changed value, no path throws without a stable code, traps or runs
      with no end.
- [x] `toWasm` gives a diagnostic, and no module, for a program that a module cannot hold.
- [x] A short record gives `input_too_short`, and the package exports `EvaluateError`.
- [x] `runtime/` and `scripts/differential.mjs` do not exist.
- [x] `npm run check` runs no `cargo` command, and it is green.
- [x] Each of the 55 Rust tests has a row in the test map.
- [x] No file in `src`, `test`, `e2e`, `docs`, `CLAUDE.md` or `README.md` names `runtime/`.

Non-functional:

- [x] No program that the compiler writes gives a different value. `npm run test:e2e` and
      `npm run test:e2e:wasm` pass with no edit to a value in a scenario. The only programs that a
      path newly refuses are those that `loadWasm` cannot load today.
- [x] `src/verify.ts` adds no npm package.
- [x] Measure the time of `verify` on the largest program of the suite and on a program of one
      instruction.
- [x] Measure `npm run check` before phase 1 and after phase 8, and write both times in the
      status.

## Non-goals

- **Check a `.wasm` file from another source.** The verifier reads bytecode. The only check on a
  foreign module is the engine's validator.
- **A wire format for bytecode.** The verifier takes a `Bytecode` object.
- **Check the JavaScript type of every field.** A value of the wrong shape can give a `TypeError`.
- **Find a wrong value that agrees with the rest of the file.** The verifier compares what the file
  states. It does not know what the source said.
- **Check the `path` of a `computed` kind argument.** It names a leaf of the moved file, and the
  bytecode holds no list of those names.
- **A rule on the order of snapshot slots.** It would refuse two swapped snapshot slots. The
  picked option of OQ7 does not hold it.
- **Guard a host that changes the bytecode after `init`.** The verifier reads it at `init` only.
- **The other engine limits.** A million functions or a module of one gigabyte is outside this
  plan.
- **Add size limits to the compiler.**
- **Fold `sin`, `cos`, `sqrt`, `exp` and `^`.** Commitment 7 keeps these five out of the fold. The
  owner ruled this on 2026-11-30. A later plan can revisit the rule, with its own bit-for-bit
  gate.
- **Change what `evaluate` or a module computes.**
- **Rename `src/wasm.ts` or `npm run test:e2e:wasm`.** The names stay true.

## Open Questions

None.

## Constraints

Each §10 commitment, and how this plan treats it:

1. **No dependencies, no allocator — kept, moved.** `src/verify.ts` adds no npm package. The rule
   about memory now speaks of the module: a fixed size that never grows.
2. **The runtime never parses — kept, reworded.** The module holds no parser.
3. **Both proofs before evaluation — kept, moved.** The proofs run in TypeScript on both paths.
4. **First-order — kept.** No change.
5. **Recursion checked more than once — kept, three times.** The compiler, the verifier, `toWasm`.
6. **Forward-only jumps — kept.** The verifier and `toWasm` check it.
7. **Same bits — kept.** This plan changes no code that computes.
8. **Errors as codes — kept.** Two paths do not obey it today for some programs: foreign bytecode
   can trap during a frame, and D19 gives an engine error at load.

Other constraints:

- `npm run check` is green at every phase boundary (`CLAUDE.md` §10).
- A behaviour change adds a scenario and its `e2e/CASES.md` row (`CLAUDE.md` §10). A refusal of
  hand-built bytecode has no scenario: the behaviour suite starts from source, and `test/` holds
  those cases.
- `nested-inputs` landed in `7ae59ae`. It changed the shape of `Bytecode` and what `draw`
  accepts. This plan is written against that shape.
- This plan rewrites text that `wasm-backend` amended (commitments 3, 5 and 6). `wasm-backend` is
  `implemented` and waits on T8 and T9.

## References

- [WASM-VAL] WebAssembly Core Specification, §3 Validation. Tier 2. The validator checks the
  operand stack at each block boundary. `wasm-backend.md` uses the same citation.
- [WASM-JS] WebAssembly JavaScript Interface, §8 "Implementation-defined Limits". Tier 1, read
  on 2026-12-01 in the Editor's Draft of 30 November 2026
  (https://webassembly.github.io/spec/js-api/#limits). The published version,
  https://www.w3.org/TR/wasm-js-api-2/, was not read.
- Tier 3, verified on 2026-12-01 at `7ae59ae`:
  - `runtime/src/verify.rs` — the checks, the codes, the limits (`:29`–`40`).
  - `runtime/src/op.rs` — the operand types. `runtime/tests/runtime.rs` — 55 tests.
  - `src/wasm.ts:23`, `:73`–`75`, `:1194`–`1195` — the trust rule, the diagnostic, the read-sets.
  - `src/evaluate.ts:296`, `:302`, `:356`, `:516`–`517` — the read-sets, the short record, the
    premise of termination.
  - `test/wasm.test.ts:465`, `:477`, `:667`, `:744`, `test/compile.test.ts:2860`, `:3208`,
    `:3241` (re-checked at `0e08146`).
  - `e2e/support/backend.ts:34`–`36`.
  - `.claude/tasks/wasm-backend.md:252`–`253`, `:947`–`956` — the follow-up plan.
  - `scripts/differential.mjs`, `package.json`.
- Measurements of 2026-12-01 on Node 22.23, on `7ae59ae`: the hand-built cases and the endless
  `draw`, the wrong fields, the size limits, the compiler's consistency, the repeated and prefix
  paths, the swapped names and D19. The probe scripts are not in the repository. Phases 1 to 5
  turn the cases into tests.

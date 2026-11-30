# `delta` under `WHEN`

## Status — latest (2026-11-30)

**`implemented` (T7).** Built on the owner's executive order (R8, standing deferral) in one
continuous run: `proposed → in-progress:1 → … → verified:6 → implemented`, then the
`e2e/METHODOLOGY.md` walk. Every phase ran its test gate and `npm run check`; each
comprehension question was posed at the boundary and is booked into the board's debt `D` —
six questions, none answered, so **T9 waits on the owner**. No commit was ordered; the tree
is uncommitted. Final gate: 182 front-end tests + 1444 scenarios (302 catalogue rows, 29
`@must-fail`) + 29 expected failures + 52 runtime tests + 6 differential tests + 1 doctest,
with `cases:check` and `vocabulary:check` green. Four negative controls run and reverted;
the last test run of each phase is in the board's executive-order note.

Where the build diverged from the plan:

- `delta` reservedness is enforced by the grammar, not by the compiler. The lexer emits the
  word as a keyword everywhere, so a name slot gives a parse diagnostic (DIAG-08's class)
  and the compiler-side name check the plan implied would have been dead code. It was not
  built.
- The grammar takes `delta`'s operand as `operand=Primary`, not the drafted `operand=Ref` —
  a Langium action type is not an assignment target. The compiler still checks the operand
  shape and gives its own message, which is what the plan requires.
- `BlockEntry` carries `when`, the block's file position, so `snapshots()` can report file
  order while the table runs in dependency order. The Rust `Block` does not need it.
- DELTA-13 and DELTA-14 were strengthened during the verification walk: their first drafts
  could not catch a table left in file order (see CASES.md, test-design findings 1).
- The differential's one-field exit moved behind the frame-sequence branch: `stateArity`
  includes the snapshot slots, so the width check is on `stateFields.length`.

## Summary

A program cannot say "how much did this value change since the block turned on". The host must
store each start value, pass it as a state field, and clear it on scroll-back. This plan adds
`delta f`, legal only in a `WHEN` block value. `f` is a state field. The value is `f` now minus
`f` at the frame the block turned on. The instance keeps that snapshot. The cost is that a frame of
a program that uses `delta` also depends on the frames drawn before it. The Rust runtime gets the
same snapshot step, so the rules exist two times.

## Context

### What exists today

- A `WHEN` block is a pure gate. The compiler folds each block into the leaf of each target, as a
  nested `if` (`src/compile.ts`, `resolveUnit`). The condition stays inline in that leaf.
- `init(bytecode, statics)` returns an instance. Its `draw(state)` appends the static values and
  calls `evaluate` (`src/evaluate.ts:61`). The instance stores nothing between calls.
- A condition is false only at `0.0`. A `NaN` condition counts as true (`docs/02-language.md` §02).
- `CLAUDE.md` §10 says "no state carried between calls". `e2e/features/purity.feature` pins that.
- On 2026-11-29 the owner dropped `since` from `WHEN`, and with it every stored timestamp
  (`.claude/memory/session_log_20261129_moveby_handoff.md`).

### Why it is not enough

A walker that starts on arrival, and keeps walking while the page stands still, needs a start
time. Today the host stores one value for each trigger and each field. The host also repeats the
trigger condition in JavaScript. The two copies can drift.

## Decision

Add the expression `delta f`. The word `delta` becomes reserved.

- **Meaning.** `delta f` is the value of state field `f` now, minus its value at the rising edge of
  the enclosing block. The rising edge is the first frame on which the condition holds after a frame
  on which it did not. The first `draw` with a true condition is a rising edge.
- **Reset.** A falling edge drops the snapshot. The next rising edge takes a new one.
- **Where.** Only in a `WHEN` target value. Not in a condition, a field, a property or a `let`
  declaration. A helper takes the number as an argument: `walk(delta time)`.
- **On what.** Only a state field.
- **Syntax.** `delta` sits at the `Primary` level, so `1.5 * delta time` and `2delta time` are
  products. A `let … in` inside a block value can hold it.
- **Low-level call.** The record of the exported `evaluate(bytecode, input)` includes the snapshot
  slots. A shorter record gives the same width error as today.
- **Order.** A condition can read an output that uses `delta` from another block. The instance
  updates the blocks in dependency order. A loop is already a compile error (Architecture).
- **State.** The TypeScript instance holds the snapshots. `evaluate` and the Rust `eval` stay pure
  functions of their input record. No new instruction.
- **Warning.** The compiler warns when `delta f` names a field that the same block's condition
  reads. "Reads" includes each `let` and output that the condition reaches. The program still
  compiles. Both results, success and failure, carry a `warnings` list.
- **Host.** `instance.reset()` drops every snapshot. `instance.snapshots()` returns a copy: one
  entry `{ index: 1, values: { time: 2 } }` for each block that is on, in file order. The
  `index` is the block's position in its source file (owner ruling, 2026-12-01, OQ18 of
  `wasm-backend`: both paths report it, and no report holds a `file:line`; the manifest maps the
  index to the line). The host cannot write, save or restore a snapshot.
- **Rust.** `Program` gets the block table. `verify` checks its bounds and its dependency order.
  A new `step` function does the snapshot step on memory that the host holds.

The costs:

- A program that uses `delta` gives different frames for the same `state`, by history. A page that
  jumps from 0 to 300 turns every block on in one frame. A reload restarts every clock.
- Each condition of a block that uses `delta` runs again in each target leaf.
- The compiler gets a second kind of diagnostic.
- `delta` can no longer be a name.
- The shape of `snapshots()` becomes API. A block has no name, so its file index is its key
  (owner ruling, 2026-12-01: no report holds a `file:line`; two blocks on one line give two
  entries with two indices).
- A warning can come from a read that does not decide the trigger.
- The edge, reset and order rules exist in TypeScript and in Rust. The runtime that gets them is
  due to be retired.

## Architecture

### One call of `draw`

```
state ──┐
        ▼
  record = [ state fields | static inputs | snapshot slots ]
        │
        │ 1  for each block that uses delta, in dependency order:
        │      c = run cond_k(record)            on = (c !== 0)
        │      rising edge  → copy each field into its snapshot slot
        │      falling edge → forget the block is on
        ▼
  2  run every output leaf on the record, as today
        delta f   ⇒   LoadState(f) − LoadState(snapshot k,f)
```

`on` uses the language's truth rule, `c !== 0`. A `NaN` condition is on. JavaScript truthiness
gives the wrong answer for `NaN`.

On the rising edge, `delta f` is 0. A `NaN` field gives `NaN`. An infinite field gives `NaN` on the
rising edge, because `∞ − ∞` is `NaN`.

A block that a later block overrides stays on. Its clock continues, because its condition holds.

### The grammar

```
Primary infers Expression:
    {infer Delta} 'delta' operand=Ref  |  …
```

The operand takes the dotted form too. So `delta tree_1.z` parses, and the compiler rejects it with
its own message, not a parse error.

### Step 1 and the leaf agree

A leaf must not read a snapshot slot of a block that step 1 found off. Both run the same condition.
The condition of `k` reads only slots of blocks that sort before `k`, so those slots are final.
`c !== 0` is the test that `JumpIfFalse` uses: `NaN` is on, and `-0` is off.

### Bytecode

- One new function for the condition of each block that uses `delta`, named with a `$`.
- One new table, `Bytecode.blocks`, in dependency order. Each entry holds the condition function,
  the `at` of the `WhenDecl`, and one `(field name, field slot, snapshot slot)` entry for each
  field the block names with `delta`.
- Each pair of block and field has one slot. Two blocks do not share a slot.
- `stateArity` is the width of the whole record.
- A block with no `delta` is not in the table.

`draw` must take exactly the declared state fields from `state`. Today it appends the static values
after the whole array, so one extra element moves every later slot (defect D17). The snapshot slots
cannot sit behind that.

### Why a loop between blocks needs no new check

Block `k` depends on block `j` when the condition of `k` reads, directly or through other units, a
target of `j` that uses `delta`. The compiler folds the condition of `k` into the leaf of each
target of `k`. So each dependency is also a call edge from every target of `k`. A loop of
dependencies is therefore a loop of calls. Stage 3 already rejects it as recursion.

Measured on 2026-11-30 on the current compiler, Node 22.18: a two-block loop, a self loop and a loop
across two targets of one block each give "is recursive". A chain with no loop compiles.

The order is then a topological sort of the blocks. File order breaks ties.

### The condition stays inline

- **Inline (chosen).** Each target leaf runs the condition again. The call edges stay, so the
  argument above holds.
- **A stored "on" slot (rejected).** The leaf reads `on` from the record. It saves one evaluation.
  It removes the call edges, so a loop of snapshots would pass stage 3. It then needs its own check.

### The memo

`evaluate` stores zero-argument calls once for each frame. Step 1 changes snapshot slots between
conditions. Dependency order makes a stored value safe, because a leaf reads only slots that are
final. Step 2 still starts with an empty memo, so step 1 cannot leak a value into the frame.

### The warning walk

The walk starts at the condition. It visits each `let` and output that the condition reaches,
also the conditions that are folded into those outputs. A `delta f` in a visited output is a read
of `f`. The walk keeps a visited set, because a failed compile can give it a recursive graph.

`warnings` is a required list on both results. It is empty when the compile stops before names are
resolved, for example on a parse error.

### The Rust step

```
host:  record = [ state | static | room for snapshot slots ]
       v.step(&mut record, &mut snaps)     // snaps: Snapshots, the host keeps it between frames
       v.eval(output, &record)             // as today, one output per call
```

- `Program` gets `blocks`: for each one, the condition function and its `(field slot, snapshot
  slot)` pairs.
- `Snapshots` is a new type with fixed arrays: the stored values and one "on" flag for each block.
  Its fields are private. It has `reset()` and read accessors. `step` allocates nothing.
- For each block in table order, `step` runs the condition. The test is `!= 0.0`, as at
  `JumpIfFalse` (`runtime/src/eval.rs:282`). It then updates `snaps` and writes the slots.
- The only new failure is a short record, which is `StateTooShort`.
- `verify` checks the table after both proofs, as it checks the output table. Each error gets a
  stable code and a line in `every_error_has_a_distinct_code`.
- Proof A and Proof B already cover each function, so the conditions need no new proof.

| code | `verify` rejects |
|------|------------------|
| `too_many_blocks` | more blocks than `Snapshots` holds (`MAX_FUNCS`) |
| `block_out_of_range` | a condition function that does not exist |
| `block_arity` | a condition function with a parameter |
| `block_slot` | a slot out of range, a snapshot slot listed two times, or a field slot that is also a snapshot slot |
| `block_order` | a condition that can read a snapshot slot of its own block or of a later block |

**The order check.** For each block, `verify` visits the condition function and each function that
it calls, directly or indirectly. It uses the call edges that Proof B builds
(`runtime/src/verify.rs`, `verify_call_graph`). Each `LoadState` of a snapshot slot must belong to
an earlier block. The check reads each instruction, so it covers both arms of each `if`. This is
the same static relation that gives the compiler its order. The two rules in `block_slot` give each
snapshot slot one owner.

**Options for the memory.** A flat buffer from the host was the other choice. It needs a length
check for the "on" flags, which is a new runtime error. The host can also write it. The
`Snapshots` type needs neither.

### The mechanism, options

- **Snapshots as extra inputs (chosen by the owner).** Above.
- **Snapshot instructions in the evaluator (rejected).** The evaluator would write memory. Two
  instructions would go through `R`, `V` and `E`.
- **The host keeps each start value (rejected).** No language change. The host repeats each
  condition.

## Implementation Plan

Each vitest `-t` string is a `describe` block name in `test/compile.test.ts`. Behaviour rows go in
`e2e/CASES.md` and `e2e/features/delta.feature`. The existing step sentences draw frame sequences.

### Phase 1 — one block

Build: `delta` in the grammar, then `npm run langium:generate`. The placement and field checks. The
lowering, the condition functions and the block table. The snapshot step in `draw`. The D17 repair.
A temporary diagnostic for a condition that reads an output that uses `delta`.

Test gate: `npx vitest run test/compile.test.ts -t "delta: one block"`, then `npm run check`.

- `delta is 0 on the rising edge and the difference after it`.
- `a falling edge drops the snapshot`.
- `a NaN condition is on, and -0 is off`.
- `delta inside a let … in of a block value is legal`.
- `1.5 * delta time and 2delta time are products`.
- `delta tree_1.z is a compiler diagnostic, not a parse error`.
- `two blocks keep separate snapshots`.
- `delta outside a WHEN value is a diagnostic`.
- `delta of a static input, an output or a local is a diagnostic`.
- `a let takes delta as an argument`.
- `delta is a reserved word`.
- `a state array longer than declared does not move a static input`.

Comprehension gate topic: what `delta time` gives on the second frame after a falling edge.

### Phase 2 — dependency order

Build: the topological sort of the block table. Remove the temporary diagnostic.

Test gate: `npx vitest run test/compile.test.ts -t "delta: order"`, then `npm run check`.

- `a condition reads an output of a later block in the file, in the same frame`.
- `a chain of three blocks turns on in one frame`.
- `a loop between blocks is a recursion diagnostic`.

Comprehension gate topic: which block runs first when the second block in the file feeds the first.

### Phase 3 — the Rust step

Build: `Program.blocks`, the five `verify` errors, `Snapshots` and `step`. Add `blocks: vec![]` at
each `Program` literal in `runtime/tests/runtime.rs` and in the generator. Add a frame-sequence
mode to `scripts/differential.mjs`, past the one-field exit at `:115`. It records the frames of
`init`/`draw`, and the Rust test replays them with `step` and `eval`. Add `examples/delta.moveby`
with exact operations only in its conditions, and its pins in `e2e/features/examples.feature`. In
that file, a later block feeds an earlier block, so `verify` runs on a compiler order that differs
from file order.
Then `npm run build && node scripts/differential.mjs`.

Test gate: `cargo test --manifest-path runtime/Cargo.toml step_`, then `npm run test:runtime`,
then `npm run check`.

- `step_takes_a_snapshot_on_the_rising_edge`.
- `step_drops_it_on_the_falling_edge`.
- `step_treats_nan_as_on_and_minus_zero_as_off`.
- `step_updates_blocks_in_table_order`.
- `step_rejects_a_short_record`.
- `step_verify_rejects_a_bad_block_table`, one case for each of the first four codes.
- `step_verify_rejects_a_read_of_a_later_snapshot`, also through a call.
- `step_verify_rejects_a_read_of_its_own_snapshot`.
- `differential_delta`, generated from `examples/delta.moveby`.

Comprehension gate topic: which slots `step` writes for a block that is off.

### Phase 4 — the warning

Build: `warnings` on both branches of `CompileResult`, on each failure path in `compile.ts` and
`src/index.ts`, also the deep-stack worker. The reach walk.

Test gate: `npx vitest run test/compile.test.ts -t "delta: warning"`, then `npm run check`. If a
new step sentence is necessary, run `npm run vocabulary`.

- `delta of a field the condition reads gives a warning and compiles`.
- `a read through a let and through an output gives the warning`.
- `delta of another field gives no warning`.
- `a failed compile also carries the warning`.
- `a recursive program reports the recursion and the walk stops`.

Comprehension gate topic: why `position - 50` and `delta position` differ under `position > 50`.

### Phase 5 — `reset` and `snapshots`

Build: `instance.reset()` and `instance.snapshots()`.

Test gate: `npx vitest run test/compile.test.ts -t "delta: host"`, then `npm run check`.

- `after reset, the next true frame is a rising edge`.
- `snapshots lists only blocks that are on, in file order`.
- `snapshots is empty before the first draw and after reset`.
- `a write to the returned copy does not change a snapshot`.
- `two blocks on one line give two entries`.
- `a field named __proto__ is an own key in values`.

Comprehension gate topic: what `snapshots()` gives after a falling edge.

### Phase 6 — the documentation

Build: a `delta` section in `docs/02-language.md`, with the reserved word. `README.md`.
`docs/04-bytecode.md`, `docs/05-verification.md` and `docs/06-runtime.md`. In `CLAUDE.md` §10, replace "no state carried between calls" with: "the only
state carried between calls is the snapshot table, held by the instance". Narrow the purity wording
in `purity.feature` and the memo comment in `evaluate.ts` to programs with no `delta`.

Test gate: `npx vitest run test/compile.test.ts -t "docs"`, then `npm run check`.

- `every delta example in docs/02-language.md compiles`.

Comprehension gate topic: which two frames of one program can differ for the same `state`.

## Requirements

Functional:

- [x] `delta f` gives `f` minus its value at the rising edge of its block.
- [x] A falling edge drops the snapshot.
- [x] Each placement and operand that Decision excludes gives a diagnostic that states the rule.
- [x] Blocks update in dependency order within one frame.
- [x] The warning appears for a field that the condition reads, also through a `let` or an output.
- [x] `verify` rejects a block table that is out of bounds or out of dependency order.
- [x] Both compile results carry `warnings`.
- [x] `reset()` turns every block off.
- [x] `snapshots()` returns a copy of each block that is on.
- [x] Rust `step` and `eval` give the frames of `draw` for `examples/delta.moveby`.
- [x] A program with no `delta` gives the same bytecode as before, and the same frames for a
      state array of the declared length.

Non-functional:

- [x] No new instruction and no new runtime error.
- [x] The runtime gets no dependency, and `step` allocates nothing.
- [x] `npm run check` is green at every phase.

## Non-goals

- Save and restore of snapshots.
- `delta` of an output, a static input or an expression.
- A latch that keeps the first snapshot.
- A difference from the previous frame.
- A way to silence the warning.
- The `delta` step of the wasm backend. `wasm-backend` owes it in its host wrapper.
- A repair of D1 in `runtime/`. A condition that gives `max` or `min` a `NaN` can turn on in one
  runtime only.

## Open Questions

None.

## Constraints

- **Commitment 1.** `step` uses fixed arrays. It adds no crate and no allocation.
- **Commitment 3.** Nothing runs before both proofs and the table check pass.
- **Commitment 5 and stage 3.** The loop argument needs the recursion check and an inline
  condition (`CLAUDE.md` §10). `verify` checks the block order a second time, as it does for the
  recursion ban.
- **Commitment 7.** The compiler does not move a condition out of its leaf.
- **Commitment 8.** `draw` and `step` get no new error. A short record stays `StateTooShort`.
- **The numeric rule.** A transcendental in a condition can differ in the last bit between the two
  runtimes (`CLAUDE.md` §10, Numbers). At the boundary, their snapshot histories then differ.
- **"No state carried between calls"** (`CLAUDE.md` §10). This plan changes that sentence. The
  owner accepted the change on 2026-11-30.
- **The closed step vocabulary** (`e2e/VOCABULARY.md`).

## References

- Tier 3 — `src/compile.ts` `resolveUnit` and stage 3: the fold of a `WHEN` and the cycle check.
- Tier 3 — `src/evaluate.ts:61`–`135`: `init`, `draw` and the memo.
- Tier 3 — `docs/02-language.md` §02: the `WHEN` rules and the truth rule.
- Tier 3 — measurements, 2026-11-30, Node 22.18: the four loop and chain programs, and D17
  (`state { s } static input { k } out field y = k`, `k = 10`: `draw([1])` gives 10 and
  `draw([1, 99])` gives 99).
- Tier 3 — `runtime/src/verify.rs`: `VerifyError`, and the output-table check as the model.
- Tier 3 — `runtime/src/eval.rs`: `Verified::eval`, and `JumpIfFalse` at `:282`.
- Tier 3 — `scripts/differential.mjs:115`: the one-field exit.
- Tier 3 — the `delta` decision queue, owner picks of 2026-11-30:
  https://claude.ai/artifact/QXoqVGdTEDdJf4Vx4vBJ9F

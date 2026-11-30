# Skip a leaf whose reads did not change

## Status — latest (2026-11-30)

**`implemented` (T7).** Built on the owner's executive order (R8, standing deferral) in one
continuous run: `proposed → in-progress:1 → verified:1 → in-progress:2 → verified:2 →
in-progress:3 → verified:3`, then the `e2e/METHODOLOGY.md` walk. The pre-flight ran twice. It
stopped at 21:14 on a live collision with `delta`. The owner cleared it: "`delta` is
implemented, go." Every phase ran its test gate and `npm run check`. Each comprehension question
was posed at the boundary and is booked into the board's debt `D`: three questions, none
answered, so **T9 waits on the owner**. No commit was ordered. The work is uncommitted on
`1e4d698`, which is the owner's commit of `delta`. Final gate: 206 front-end tests + 1468
scenarios (333 catalogue rows, 33 `@must-fail`) + 33 expected failures + 55 runtime tests + 12
differential tests + 1 doctest. `cases:check` and `vocabulary:check` are green. `npm run build
&& node scripts/differential.mjs && npm run test:runtime` is green. Seven negative controls ran
and were reverted.

Where the build diverged from the plan:

- The step sentence is `Then {path} has {int} run(s), {int} skip(s) and {int} call(s)`. Cucumber's
  optional plural lets one sentence state "1 run", which the plan's own rows require.
- Every `MEMO` scenario reads its totals as well as its values. A value alone cannot show that a
  leaf was skipped.
- `draw` refuses a short record before the step runs. The plan said "first, as today". The old
  check came after the step. In a `delta` program with a block on, that let a short state
  through. That is defect D18, measured and closed.
- `calls` counts the entry that a `delta` block's condition makes (MEMO-23). This is owner
  question 9 in `e2e/CASES.md`.
- The order of the change test and the step matters after `reset()` only. No sentence resets an
  instance, so that test is in vitest and not in a scenario.
- The phase 1 comprehension topic named `MEMO-07`. Its slot sits on the fall-through path, so a
  walk that kept only that path loses nothing there. `MEMO-24` was added for the arm at the jump
  target.
- The third test of `draw reads stored leaves` is a diamond of reads. The sweep over every
  example in phase 1 carries the examples.
- `readSets` gives the read-set of every function. A leaf's set is its function's. The Rust walk
  names every `Op` variant, so a new variant is a compile error there too.
- Phase 2 also changed the sentence of state in `CLAUDE.md` §10, which `delta` phase 6 wrote.
- The catalogue grew to `MEMO-01`..`24` and `HARN-20`. Rows `NA-12`..`17` name the vitest tests
  that own the cells no sentence can reach.

## Summary

Before this plan, `draw` ran every output leaf in every frame, also when no input it reads
had changed. This plan gives each leaf a **read-set**: the input slots its code can read. The
compiler derives it from the linked bytecode. `draw` then keeps the last frame's input and leaf
values. It runs a leaf again only when a slot in its read-set changed. Otherwise it returns the
stored value. This is the `useMemo` rule, with dependencies that the compiler derives and the
author never writes. A host reads three totals per leaf from `Instance.stats()`: `runs`, `skips`
and `calls`. The behaviour suite pins them. The Rust runtime gives the same read-set from
`Verified::reads`. The cost is one compare per input slot, one set test per leaf and one count
per leaf in every frame. A program whose leaves all read the same changing slot gains nothing
and pays that cost.

## Context

### The per-field split exists already

The owner's request is "divide each field's bytecode (or machine)". Most of that split was in
the tree before this plan:

- Each output value is its own **leaf function**. `Program.outputs` names one function per
  output value (`runtime/src/op.rs`). The compiler lays out one leaf per field and one per
  object property (`src/compile.ts`, stage 6).
- The Rust runtime already evaluates **one output per call**: `Verified::eval(output, input)`.
  A Rust host can skip an output now. It only lacks the fact that says when a skip is safe.
- Only the TypeScript `evaluate` runs every output in one call. `Instance.draw` called it once
  per frame.

```
  before this plan, one frame
  ───────────────────────────
  draw(state)
    └─► evaluate(bytecode, state ++ statics)
          for each leaf, in output order:
              runLeaf(leaf.entry)  ──► zero-argument call memo, this frame only (D11)
          └─► a fresh record
        nothing is kept: the next frame starts from zero
```

So the new work is not a new evaluation model. It is two things: a read-set per leaf, and a
cache that outlives one frame.

### Why the read-set is a static fact

A leaf reads an input only through `LoadState` (`src/compile.ts:1599`, `1671`–`1672`). Every call is direct,
because the language is first-order (`CLAUDE.md` §10, commitment 4). The call graph is acyclic
(commitment 5). So a walk over the bytecode finds every `LoadState` a leaf can reach, and the
walk ends:

```
  out field camera_y = ramp(10, 20)          let ramp a b = clamp((position - a) / (b - a), 0, 1)

  leaf camera_y ──Call──► ramp ──LoadState 0──► slot 0 = position

  reads(camera_y) = { 0 }
```

A `WHEN` override is lowered into its target leaf (`src/compile.ts:1431`, emitted by
`emitBranch`). So the condition's reads are in the leaf's read-set with no extra rule. A spring
helper reads no input (`src/compile.ts:275`).

### Why the cache must compare bits, not values

IEEE 754 equality says `+0 = -0` and `NaN ≠ NaN`. Neither answer is safe here:

- `-0` is observable in this language. `1 / position` gives `+Infinity` at `+0` and `-Infinity`
  at `-0`. D13 (`.claude/tasks/_index.md`, `INT-41`) was a fault that came from this sign. A
  cache that compares with `===` returns the `+0` frame's value for a `-0` frame.
- With `===`, a `NaN` slot always looks changed. That is safe, but no leaf that reads it is
  ever skipped.

React's `useMemo` compares each dependency with `Object.is` (References, R1). `Object.is`
separates `+0` from `-0` and treats `NaN` as equal to `NaN`. The Rust form of the same test is
`a.to_bits() == b.to_bits()`.

### What the suite already guards

`e2e/features/purity.feature` holds `PURE-01`..`08` (`e2e/CASES.md:774`–`781`). `PURE-06`..`08`
fail if a remembered value reaches a frame whose inputs differ. A cross-frame cache is exactly
such a remembered value. So those rows stay, unchanged, and every phase keeps them green.

## Decision

The owner picked these on 2026-11-30:

- **The split is logical.** One code array, as today. Each output keeps its leaf entry and gains
  a read-set.
- **The read-set is static.** The compiler derives it from the linked bytecode and records it in
  `Bytecode`.
- **The skip is always on.** `Instance.draw` keeps the last input record and the last value of
  each leaf. It runs a leaf only when one slot in the leaf's read-set changed under `Object.is`.
  There is no option to turn this off.
- **A host can read the counts.** `Instance` gains a public `stats()`. It holds three totals
  per leaf since `init`: `runs`, `skips` and `calls`. No call resets them.
- **The behaviour suite pins `stats()`.** One new step sentence, and rows `MEMO-09`..`11`.
- **Rust gets the read-set.** `Verified::reads(output)` derives it from the verified code. Rust
  gets no cache.

A changed leaf that reads an unchanged leaf takes the stored value and does not run it.
`evaluate` stays stateless. It is the oracle that the cached `draw` must match, bit for bit.

The costs:

- Every frame pays one pass over the input slots, also for a host that gains no skip.
- The `Instance` holds one number per slot, and one number and its counts per leaf.
- `stats()` is public API to keep stable, with three names. `draw` counts also when no host
  reads the counts.
- The step vocabulary grows by one sentence.
- `Verified::reads` is a second derivation of the read-set. The follow-up plan that retires
  `runtime/` can delete it.

## Architecture

### The frame, with the cache

```
  compile, once                         draw, every frame
  ─────────────                         ─────────────────
  link ──► bytecode                     record  = state ++ statics; then the step writes the snapshot slots
              │                          changed = [ !Object.is(record[i], last[i]) ]     after the step
              ▼                          for each leaf:
  readSets(code, funcs)                    first frame, or changed[r] for some r in reads(leaf)
     per function: LoadState slots,          ├─ yes ─► run the leaf; store its value
     closed over Call targets                └─ no  ─► take the stored value
              │                          last = record
              ▼                          └─► a fresh record, built from the values
  Bytecode.outputs[*].reads
```

`readSets` scans each function once for `LoadState` and `Call`. Then it takes the union of each
function's own slots and its callees' sets. The graph is a DAG, so a memoized walk visits each
function once.

The set is a union over every branch. A slot that only the untaken arm reads still marks the
leaf as changed. This is safe, and it costs some skips.

### The meeting with `delta`

The `delta` plan adds snapshot slots to the input record. A step writes them before
the leaves run. A leaf reads such a slot with `LoadState`, so its read-set holds the slot. The
cache needs one rule: `draw` builds `changed` after the step writes the slots. This plan lands
second: `delta` reached `implemented` first, and the owner committed it as `1e4d698`. So phase 1
builds `changed` after the step, and owes that order its test.

The order matters in one case. A block's condition is in the read-set of every leaf that reads
the block's slot. So when the step writes a snapshot slot, an input slot of those leaves has
already changed, and the leaf runs in either order. `reset()` is the exception. It turns every
block off. So the next frame takes a new snapshot while no input changed. The order's test is
in `test/compile.test.ts` (`after reset, each frame equals the frame of a fresh instance`),
because no step sentence resets an instance.

### Options considered

| option | what | verdict |
|--------|------|---------|
| **A. Read-set from linked bytecode, cache in `Instance`** | as above | **chosen** |
| B. Read-set from the resolved names (`ResolvedUnit`) | walk the resolver's `input` targets and `callees` | lost: it is a second derivation beside the code that runs. A future lowering that adds a `LoadState` the resolver did not see gives a stale value. The bytecode is what runs, so the set comes from it. |
| C. One `Program` per output, physically split | each field gets its own code array and its own verify | lost, owner's pick: a `let` that two fields call is duplicated into both. `MAX_CODE` (`runtime/src/verify.rs:29`) applies to each copy. A field that reads another field must inline it or call across programs. The logical split gives the same skip with none of that. |
| D. Cache inside `evaluate` | `evaluate` keeps state between calls | lost: `evaluate` is then no longer a pure function of its arguments. The equivalence test needs a stateless oracle, and `evaluate` is the one the tree has. |
| E. Read-set recorded at run time | mark each `LoadState` the last run executed | lost, owner's pick: it is more precise, because an untaken arm adds nothing. But every `LoadState` pays a write in both evaluators. The set is then not a fact of the program, so `Bytecode` cannot carry it and `wasm-backend` cannot compile it in. |
| F. Compare with `===` | IEEE equality | lost: it treats `+0` and `-0` as one value (Context). |
| G. One read-set per object, not per property | coarser grain | lost: the property leaf is the unit that already exists. A coarser set skips less and saves no code. |
| H. Opt-in skip | `init(…, { memo: true })` | lost, owner's pick: a new option and two `draw` paths to test. |
| I. Nothing in Rust now | the Rust API is already one output per call | lost, owner's pick: a Rust host then cannot learn the read-set, and no test compares two derivations. |
| J. A cache inside the Rust runtime | a host-owned `Memo` passed to `eval` | lost, owner's pick: the runtime then carries state between calls. |
| K. A counter that only tests import | no public API | lost, owner's pick: a host cannot see the skips. |
| L. Each frame names the changed outputs | in the result or beside it | lost, owner's pick: it changes the result shape. |

## Implementation Plan

Each vitest `-t` string is a `describe` block name in `test/compile.test.ts`. Every listed test
goes inside it. Each phase is one commit (`feedback_commit_by_feature.md`). The gate for every
phase is `npm run check` on Node 22 (`project_node_22_required.md`).

### Phase 1 — skip a leaf whose reads did not change

Build:

- `readSets` in `src/compile.ts`, after link: the read-set of every function, by its index. A
  `reads: number[]` on `FieldOutput` and on
  `ObjectPropertyLeaf`, in ascending slot order.
- In `src/evaluate.ts`: `init` keeps `last` (the input record) and one value per leaf. `draw`
  refuses a short record before the step runs, before anything is counted or stored. Then it
  steps, builds `changed` and runs or skips each leaf. It builds a fresh record every frame,
  with fresh `$args` arrays. (Before this plan the check sat in `evaluate`, after the step. In
  a `delta` program with a block on, the step's write grew a short record to full width, and
  `draw` returned a frame on a misaligned record. That is defect D18 on the board.)
- A public `stats()` on `Instance`, and its type exported from `src/index.ts`. It returns a
  fresh record with one entry per leaf, under the leaf's `{path}`. Each entry holds three
  totals since `init`. `runs` counts the frames in which `draw` ran the leaf. `skips` counts
  the frames in which `draw` took the stored value. `calls` counts the entries through a
  `Call` into the leaf that miss the per-frame memo. A `WHEN` condition that reads the leaf
  enters it before the frame's leaves run, and that entry counts too. So `runs + skips` is the
  number of frames, and `runs + calls` is the number of times the leaf's code ran. Phase 2
  needs `calls` apart from `runs`. With `runs` alone, the phase 2 test passes before phase 2
  exists.
- `draw` and `evaluate` share one internal run function. Only `draw` gives it the counts. The
  signature of `evaluate` does not change.
- `last` is a copy of the input record, never the host's array.
- `e2e/features/memo.feature` and a `## Skipped leaves` section in `e2e/CASES.md`, rows
  `MEMO-01`..`10`. Every row reads its totals through one new sentence: `Then {path} has {int}
  run(s), {int} skip(s) and {int} call(s)`. The `(s)` is Cucumber's optional plural: the plan's
  own rows say "1 run", which `runs` cannot match. Rows `01`..`08` check values through `Then
  in frame {string}, {path} is {literal}` and also read the totals, because a value alone
  cannot show that a leaf was skipped, and `NaN` is `NaN` either way. `{int}` is a built-in
  parameter type, so the vocabulary grows by that one row (R7). Run `npm run vocabulary`
  after it.

Test gate: `npx vitest run test/compile.test.ts -t "leaf reads"`, then
`npx vitest run test/compile.test.ts -t "draw skips unchanged leaves"`, then `npm run check`.

`leaf reads`:

- `a field reads the slots of every function it calls`.
- `a WHEN condition adds its slots to the target leaf`.
- `a slot read only in an untaken arm is in the set`.
- `a leaf that reads no input has an empty set`.
- `a static input is a slot like a state field`.
- `a spring helper adds no slot`.

`draw skips unchanged leaves`:

- `the first frame runs every leaf`.
- `a frame with the same input runs no leaf and gives the same record`.
- `a change in one slot runs only the leaves that read it`. The leaves in this test read no
  other leaf.
- `a host that mutates one state array in place between draws gets the new value`.
- `+0 to -0 is a change; NaN to NaN is not`.
- `a short state still throws, also after a cached frame, and changes no count`.
- `stats gives a fresh copy that a later draw does not change`.
- `a call from another leaf adds to calls, not to runs`.
- `each frame is a fresh record; mutating one changes no later frame`.
- `over every example, 200 seeded frames equal a fresh evaluate, bit for bit`. Each frame
  changes a random subset of slots. The values come from `0`, `-0`, `NaN`, `±Infinity`, and
  random finite numbers. Equal means `Object.is` per number.

`e2e/features/memo.feature`. Each row checks values through `Then in frame {string},
{path} is {literal}` and its totals through the new sentence. The plan fixes the totals:

| row | frames | required |
|-----|--------|----------|
| `MEMO-01` | `1 / s` at `s = 0`, then `s = -0` | `Infinity`, then `-Infinity` |
| `MEMO-02` | a leaf of `s` at `s = NaN` twice | `NaN` both times |
| `MEMO-03` | two leaves, of `a` and of `b`; only `b` changes | `a`'s leaf keeps its value, `b`'s follows |
| `MEMO-04` | a field reads a field of the changed slot | the reader follows |
| `MEMO-05` | a `WHEN` whose condition reads a slot the body does not | the override starts and stops |
| `MEMO-06` | `let g a = a + t`, `out field y = g(1)`; only `t` changes | `y` follows `t` |
| `MEMO-07` | `if a > 0 then b else 0`: change `b` in the else arm, then flip `a` | the then arm shows the new `b` |
| `MEMO-08` | a property of `object` reads a sibling of the changed slot | it follows |
| `MEMO-09` | the same state two times | each leaf has 1 run, 1 skip, 0 calls |
| `MEMO-10` | two leaves, of `a` and of `b`; only `b` changes | `a`'s leaf has 1 run and 1 skip; `b`'s has 2 runs |

Comprehension gate topic: for `MEMO-24` (`if a > 0 then 0 else b`), which slots are in the leaf's
read-set, and which frame goes stale if `readSets` scanned only the fall-through path and skipped
the arm at the jump target.

### Phase 2 — a changed leaf takes an unchanged leaf's stored value

Build:

- In `src/evaluate.ts`: before a frame runs, seed the per-frame memo with each unchanged leaf's
  stored value, keyed by its entry. A `Call` to that leaf then costs one read
  (`src/evaluate.ts:511`–`521`).
- `docs/06-runtime.md` and `docs/04-bytecode.md`: the read-set, the rule, `stats()`, and the
  cost. Also the one sentence of state in `CLAUDE.md` §10, which `delta` phase 6 wrote: the
  instance now holds the leaf values beside the snapshot table.
- Row `MEMO-11`: `out field a = s` and `out field b = a + t`; only `t` changes. `a` has 1 run, 1
  skip and 1 call. The one call is from the first frame.

Test gate: `npx vitest run test/compile.test.ts -t "draw reads stored leaves"`, then
`npm run check`.

- `a changed field that reads an unchanged field does not run it`.
- `a changed property that reads an unchanged sibling does not run it`.
- `the seeded value equals what a fresh run gives` (a diamond of reads, 200 seeded frames). The
  sweep over every example in phase 1 runs the same `draw`, so it carries the examples.

Comprehension gate topic: in which frame a seeded value would be wrong if the seed ran before
`changed` was built, and which `PURE` row would catch it.

### Phase 3 — the Rust runtime derives the same read-set

Build:

- `Verified::reads(output: OutputId) -> SlotSet` in `runtime/src/eval.rs`, with a `pub use` of
  `SlotSet` in `runtime/src/lib.rs`. `SlotSet` is a `[u64; 4]`, because a slot index is a `u8`.
- The walk uses two fixed `[u64; 4]` sets over `MAX_FUNCS`: functions to visit, and functions
  visited. It does not recurse and it allocates nothing.
- The walk reads the verified code only. The runtime never accepts a read-set from outside,
  because the bytecode is untrusted (`runtime/src/verify.rs:1`–`5`).
- `scripts/differential.mjs` emits, for each example, the TypeScript read-set of each leaf. The
  generated `runtime/tests/differential.rs` asserts that `Verified::reads` gives the same set.

Test gate: `npm run build && node scripts/differential.mjs && npm run test:runtime`, then
`npm run check`.

- `runtime/tests/runtime.rs`: `reads_follow_calls_and_both_arms`, `reads_of_a_constant_leaf_is_empty`,
  and `reads_reach_the_fourth_word_of_the_set` for the bitset's fourth word.
- `runtime/tests/differential.rs` (generated): one `reads_<example>` test per example.

Comprehension gate topic: why `Verified::reads` must walk the code instead of taking a set from
the `Program`, and what a wrong set would return.

## Requirements

Functional:

- [x] Each field and each object property in `Bytecode.outputs` carries `reads`: every input
      slot its leaf can reach through `LoadState`, in either arm of every branch.
- [x] `draw` returns, in every frame, the record that `evaluate(bytecode, state ++ statics)`
      returns, bit for bit (`Object.is` per number).
- [x] `draw` runs a leaf only on the first frame, or when one slot in its read-set changed
      under `Object.is`.
- [x] A change from `+0` to `-0`, or back, runs the leaves that read the slot.
- [x] A state that is too short throws `EvaluateError`, cached frame or not.
- [x] `last` is a copy. A host that mutates one state array in place between draws still
      triggers the change test.
- [x] Each frame is a fresh record. A host that mutates one frame changes no later frame.
- [x] `PURE-01`..`08` stay green with no edit.
- [x] `stats()` returns a fresh record with one entry per leaf, under the leaf's `{path}`. Each
      entry holds `runs`, `skips` and `calls` since `init`. No call resets them. `runs + skips`
      is the number of frames that `draw` completed.
- [x] Phase 2: a changed leaf that reads an unchanged leaf takes the stored value. The `calls`
      count of the unchanged leaf does not rise in that frame.
- [x] Phase 3: `Verified::reads` equals the TypeScript `reads` for every leaf of every example.
- [x] Rows `MEMO-09`..`11` check the totals through `Then {path} has {int} runs, {int} skips
      and {int} calls`. `e2e/VOCABULARY.md` gains no other sentence.

Non-functional:

- [x] `evaluate` keeps no state between calls.
- [x] The instructions do not change. `Bytecode.outputs` gains `reads`. The regenerated
      differential test differs only by the new `reads_*` tests.
- [x] No new error code and no new throw path in `draw`.

## Non-goals

- **A timing benchmark.** The gate counts leaf runs, not milliseconds. A count is exact and
  stable across machines. A timing test is neither.
- **A result that says which outputs changed.** It is useful to a host that redraws only what
  moved. The owner picked public counts instead (2026-11-30).
- **A cache in the Rust runtime.** Rust gets the read-set only (Architecture, option J).
- **A cross-frame cache for `let` functions.** Only leaves are cached. A zero-parameter `let`
  keeps its per-frame memo (D11).
- **D8** (a long state shifts the statics). The cache compares the composed record that
  `evaluate` sees, so D8 behaves the same with and without the cache. `delta` phase 1 repaired
  it on 2026-11-30.
- **The skip inside a wasm module.** `wasm-backend` phase 7 (under its OQ1 a) turns `reads` into
  constant code inside `$fill`. It depends on this plan's phase 1. This plan does not touch
  `src/wasm.ts`.

## Open Questions

None.

## Constraints

- **Commitment 1, no allocator in the runtime** (`CLAUDE.md` §10). Phases 1–2 do not touch
  `runtime/`. Phase 3 computes into fixed `[u64; 4]` sets and allocates nothing.
- **Commitment 3, nothing runs before both proofs.** Phase 3 derives the set from a `Verified`
  only. It never takes a set from the `Program`.
- **Commitments 4 and 5, first-order and acyclic.** They are the premise of `readSets` and of
  `Verified::reads`: every
  `Call` target is known, and the walk ends. A plan that adds indirect calls must revisit it.
- **Commitment 7, exact optimization only** (its text of 2026-11-30, `fold.md`). A skip returns
  the value that the same code computed from the same bits. Nothing is reassociated. The
  equivalence test checks this bit for bit. Stage 5b (`src/fold.ts`) removes a `LoadState` only
  from an arm that does not run, so a read-set can only get smaller.
- **Commitment 8, no draw-time error.** The cache adds no throw. The only throw stays the short
  state, checked before the cache.
- **§10, "no state carried between calls".** The language stays a pure function. The state
  lives in `Instance`, which already holds the static values (`src/evaluate.ts:113`–`124`).
  The counts of `stats()` live there too. `evaluate` stays stateless.
- **§10, Numbers.** The transcendentals are not bit-identical between the evaluators. This
  plan compares a cached TypeScript frame with a fresh TypeScript frame, so the comparison is
  exact. Phase 3 compares sets of slots, not numbers.

## References

- **R1 (Tier 1)** — React, `useMemo` reference, https://react.dev/reference/react/useMemo,
  read 2026-11-30. *Parameters*, `dependencies`: "React will compare each dependency with its
  previous value using the Object.is comparison." *Returns*: on the initial render it calls
  `calculateValue`; later it returns the stored value "if the dependencies haven't changed".
  *Parameters*, `calculateValue`: "It should be pure, should take no arguments". *Caveats*: the
  cache is "a performance optimization", and React may throw it away.
- **R2 (Tier 2)** — IEEE 754-2019 §5.11: comparisons ignore the sign of zero, and `NaN` is
  unordered with every value, itself included.
- **R3 (Tier 2)** — ECMA-262, `Object.is` and the SameValue operation: `+0` and `-0` differ,
  and `NaN` equals `NaN`.
- **R4 (Tier 3)** — the per-output leaf: `runtime/src/op.rs:135`, `runtime/src/eval.rs:120`,
  `src/compile.ts:1036`. The frame runner: `src/evaluate.ts:319`. The per-frame memo:
  `src/evaluate.ts:511`–`546`. `WHEN` lowering: `src/compile.ts:1431`, `1475`. The read-set:
  `src/compile.ts:1737`, `runtime/src/eval.rs:135`. Line numbers are in the working tree after
  this build, on `1e4d698` (2026-11-30).
- **R5 (Tier 3)** — `-0` is observable: D13 and `INT-41` (`.claude/tasks/_index.md`, Known
  defects).
- **R6 (Tier 3)** — the purity rows `PURE-01`..`08`, `e2e/CASES.md:774`–`781`.
- **R7 (Tier 1)** — `{int}` is a built-in parameter type: `@cucumber/cucumber-expressions`
  20.1.0, `dist/defineDefaultParameterTypes.js:8`. The tree defines three custom types
  (`e2e/support/grammar.ts:58`–`74`), and the vocabulary lists only those
  (`e2e/scripts/vocabulary.mjs:73`–`75`). Read 2026-11-30.

# Behaviour case catalogue

Every behaviour the end-to-end suite answers for, and every one it cannot reach. `npm run
cases:check` keeps this file and the feature files in step: a covered row has a scenario that
carries its id as a tag, and every scenario carries the id of one row.

Every scenario runs twice in the gate: on `evaluate` (`npm run test:e2e`) and on the WebAssembly
module (`npm run test:e2e:wasm`). A row covered by a feature file holds on both backends. The
wasm run builds the module with `toWasm`, loads it with `loadWasm`, and checks each scenario's
own expected values against the module's frames. It compares nothing with `evaluate`.

A row's expected value comes from the handbook (`docs/02-language.md`), from the architectural
commitments in `CLAUDE.md` §10, or from an owner ruling. It never comes from running the program
under test. Where none of these says what should happen, the row says **pinned**: the scenario
records today's behaviour, and the question is the owner's.

The last column holds one of:

- a feature file in `e2e/features/`;
- `n/a` and the reason, with the test that owns the case when one does;
- `gap` and a priority. **P1** is a fault that can give a host a wrong answer, or stop it, with nothing to catch it.

## Outputs and the frame

| id | case | expected | covered by |
|----|------|----------|------------|
| OUT-01 | a constant field | the value, under the field's name | outputs.feature |
| OUT-02 | several fields | side by side at the top level | outputs.feature |
| OUT-03 | an object | a record of its properties | outputs.feature |
| OUT-04 | a property's name at the top level | absent | outputs.feature |
| OUT-05 | dynamic inputs, using inputs and `let` functions in the frame | absent | outputs.feature |
| OUT-06 | `$kind` and `$args` on a field | absent | outputs.feature |
| OUT-07 | names a plain object inherits | absent from the frame | outputs.feature |
| OUT-08 | an output named like an object built-in | present with its value | outputs.feature |
| OUT-09 | an output named `__proto__` | present with its value | outputs.feature |
| OUT-10 | a property named `__proto__` | present with its value | outputs.feature |
| OUT-11 | names that start like a keyword, and lowercase `when` | ordinary names | outputs.feature |
| OBJ-01 | a call kind | `$kind` is the number of the call name, `$args` the values, numbers as `f32` | outputs.feature |
| OBJ-02 | quotes, commas, comment marks, non-ASCII, spaces in a kind string | carried unchanged | outputs.feature |
| OBJ-03 | a backslash in a kind string | **pinned**: read as an escape | outputs.feature |
| OBJ-04 | a `using` argument | the bound value in `$args`, beside `$kind` as the number | outputs.feature |
| OBJ-05 | a `using` argument's value at its extremes | rounded to `f32`, `-0`, `NaN`, infinities carried | outputs.feature |
| OBJ-06 | two objects of one `using` argument | each has the value and its own properties | outputs.feature |
| OBJ-07 | a call name that repeats a builtin or a function | not checked; the number follows the name order | outputs.feature |
| OUT-12 | a frame of a program with inputs, functions, bindings and a `WHEN` | equal to the frame of a program of constants with the same outputs (§03) | outputs.feature |
| OUT-13 | an object named like an object built-in | present, with its `$kind`, and a dotted read reaches it | outputs.feature |
| OBJ-08 | a call kind named like an object built-in | `$kind` is the number | outputs.feature |
| OBJ-09 | a bare kind | a parse diagnostic: the call's own paren is what the parser asks for | outputs.feature |
| OBJ-10 | a line break inside a kind string | carried unchanged (§01: "carried literally") | outputs.feature |
| OBJ-11 | a kind number below half the smallest `f32`, at the smallest, at the largest | `0`, `2^-149`, `f32` max | outputs.feature |
| OBJ-12 | a kind number above the `f32` range | **pinned** with NUM-02: infinity, no diagnostic | outputs.feature |
| KIND-01 | the kind enum: the manifest lists the names in name order, and a name's index is its number | two kinds give two numbers, in name order | outputs.feature |
| KIND-02 | a kind with no argument | `$args` is `[]` | outputs.feature |
| KIND-03 | a dynamic input as a kind argument | refused: the value must be fixed for the life of an instance | outputs.feature |

## Reads and name resolution

| id | case | expected | covered by |
|----|------|----------|------------|
| RD-01 | a field, a property or a `let` read by name, in either declaration order | the value | reads.feature |
| RD-02 | a bare sibling name, before or after its declaration | the sibling's value | reads.feature |
| RD-03 | a dotted read of the object's own property | the value | reads.feature |
| RD-04 | a sibling with the name of a `let` or a field | the sibling wins | reads.feature |
| RD-05 | a sibling with the name of a dynamic input or a using input | the sibling wins | reads.feature |
| RD-06 | a call of a shadowed zero-parameter `let` | reaches the function | reads.feature |
| RD-07 | a `let` body that names a sibling's spelling | reads the top level | reads.feature |
| RD-08 | a local with the name of a sibling or an input | the local wins | reads.feature |
| RD-09 | a dotted read beside a local of the object's name | the object's property | reads.feature |
| RD-10 | one output read by several readers | the same value for each | reads.feature |
| RD-11 | `g` beside `g()`, a bare sibling beside its dotted name, in one frame | the same value (§02, §07) | reads.feature |
| RD-12 | a call where a parameter, a binding or a sibling has the function's name | the function; the bare name reads the local or sibling (§07) | reads.feature |
| RD-13 | a parameter with its own function's name: read, and called in the body | the parameter; the call is recursion | reads.feature |
| RD-14 | a property with the name of another object, or of its own object | the bare name is the sibling, the dotted name the object | reads.feature |
| RD-15 | a property, a parameter, a binding named like an object built-in; a dotted read of an inherited name | read by name; no such property | reads.feature |
| RD-16 | a function with parameters, an object, a builtin read bare in an object block, a `WHEN`, a `let` body | the first-order error, "is an object", unknown name (§07 step 3) | reads.feature |
| RD-17 | a binding with the name of a field, a zero-parameter `let` or an object | the binding; `g()` and `o.v` still reach theirs | reads.feature |

## WHEN

| id | case | expected | covered by |
|----|------|----------|------------|
| WHEN-01 | below, at and above each edge, one `f32` step to each side, with `NaN` and infinities | the override applies only while the condition holds | when.feature |
| WHEN-02 | the condition turns true, then false | the rest value returns | when.feature |
| WHEN-03 | the condition value, with both infinities and the smallest `f32` | only `0` and `-0` are false, `NaN` is true | when.feature |
| WHEN-04 | several blocks on one target | the later block in the file wins | when.feature |
| WHEN-05 | one block that names a target twice | **pinned**: the later entry wins | when.feature |
| WHEN-06 | a bare name in a `WHEN` | the top-level name, not the sibling | when.feature |
| WHEN-07 | a dotted sibling read in a `WHEN` | the sibling | when.feature |
| WHEN-08 | readers of an overridden output, before and after it in the file | see the override, and the rest value when it is off | when.feature |
| WHEN-09 | a binding in a condition or value | stays in its expression | when.feature |
| WHEN-10 | an override on an object with a `using` argument | the property changes, `$kind` and `$args` do not | when.feature |
| WHEN-11 | a target that is not an output: a function, an input, an object, an inherited name, a missing property | a diagnostic that names the target | when.feature |
| WHEN-12 | a `WHEN` that reads its own target, directly or through a reader or a sibling | a cycle diagnostic | when.feature |
| WHEN-13 | a bare property name in a condition | unknown name | when.feature |
| WHEN-14 | an empty or incomplete block; a target with no value, two dots, or `$kind` | a parse or lexer diagnostic | when.feature |
| WHEN-15 | a condition and a value that read a using input, a field, another object's property | their values, on each side of the edge | when.feature |
| WHEN-16 | a target named like an object built-in, a field and a property | the override applies | when.feature |

## Delta

`delta <dynamic input>` sits in a `WHEN` block value. It gives the field now minus the field at
the frame the block turned on (the rising edge). A falling edge drops the snapshot. The form
is new (`delta.md`, 2026-11-30); its rows are written phase by phase with the build, as the
interpolate section was.

| id | case | expected | covered by |
|----|------|----------|------------|
| DELTA-01 | the rising edge and the frames after it | `0` at the rising edge, the difference after | delta.feature |
| DELTA-02 | a falling edge, then the next frame that holds | the snapshot drops; the next rising edge gives `0` again | delta.feature |
| DELTA-03 | the truth edge of the block's condition, with `NaN` and `-0` | `NaN` is on, `-0` is off (handbook §02) | delta.feature |
| DELTA-04 | `delta` inside a `let … in` of a block value | legal, its value | delta.feature |
| DELTA-05 | `1.5 * delta time` and `2delta time` | products: the form sits at the Primary level (§04, §05) | delta.feature |
| DELTA-06 | `delta` of an object's property, `delta o.v` | a diagnostic that names the rule, not a parse error | delta.feature |
| DELTA-07 | two blocks that name one field | separate snapshots, one slot per pair of block and field | delta.feature |
| DELTA-08 | `delta` in a field, a condition, an object property, a function body | a diagnostic that names the rule | delta.feature |
| DELTA-09 | `delta` of a using input, an output, a local | a diagnostic that names the rule | delta.feature |
| DELTA-10 | a `let` takes the `delta` as an argument, `walk(delta time)` | the value through the call | delta.feature |
| DELTA-11 | `delta` in a name slot, each of the eight; a bare read | a parse diagnostic, DIAG-08's class: the word is a grammar keyword | delta.feature |
| DELTA-12 | a state array longer than declared, with a `delta` program bound | **repaired** (defect D8, 2026-11-30): the extra values are dropped, the static slot stays | n/a: the draw step sends exactly the declared fields. `test/compile.test.ts`, `delta: one block` |
| DELTA-13 | a condition that reads an output of a later block in the file | the table steps the dependency first; the read sees this frame's value | delta.feature |
| DELTA-14 | a chain of three blocks, each value offset past the next threshold | the table runs the chain's tail first, and all three rise in one frame | delta.feature |
| DELTA-15 | a loop between blocks, each condition reading the other's target | the recursion diagnostic, from the call edges the folding already made | delta.feature |
| DELTA-16 | `delta` of a field the condition reads | a warning that names the field and the block's line, and the program compiles | n/a: no sentence reads a warning. `test/compile.test.ts`, `delta: warning` |
| DELTA-17 | the read through a `let`, and through an output the condition reads | the same warning: the read relation reaches | n/a: no sentence reads a warning. `test/compile.test.ts`, `delta: warning` |
| DELTA-18 | `delta` of another field; a program with no `delta` | no warning; `warnings` is present and empty on every result | n/a: no sentence reads a warning. `test/compile.test.ts`, `delta: warning` |
| DELTA-19 | a failed compile; a recursive program; a parse error | the failure carries `warnings` — the reach walk stops on a recursive graph; a compile that stops before names are resolved carries an empty list | n/a: no sentence reads a warning. `test/compile.test.ts`, `delta: warning` |
| DELTA-20 | after `reset()`, the next frame that holds is a rising edge | `0`, then the difference from that frame | n/a: no sentence resets an instance. `test/compile.test.ts`, `delta: host` |
| DELTA-21 | `snapshots()` with blocks on and off, in a program whose table runs the file's second block first | one entry per on-block, in file order, each with its file `index` and stored values | n/a: no sentence reads a snapshot. `test/compile.test.ts`, `delta: host`; `test/wasm.test.ts`, `wasm: delta` |
| DELTA-22 | `snapshots()` before the first draw and after `reset()` | empty | n/a: no sentence reads a snapshot. `test/compile.test.ts`, `delta: host` |
| DELTA-23 | a write into the returned entries | changes nothing the instance holds | n/a: no sentence reads a snapshot. `test/compile.test.ts`, `delta: host` |
| DELTA-24 | two blocks on one line, both on | two entries with two indices | n/a: no sentence reads a snapshot. `test/compile.test.ts`, `delta: host`; `test/wasm.test.ts`, `wasm: delta` |
| DELTA-25 | a field named `__proto__` under `delta` | an own key in `values`, with its value | n/a: no sentence reads a snapshot. `test/compile.test.ts`, `delta: host` |
| DELTA-26 | a `NaN` field and an infinite field under `delta` | IEEE 754 through the difference: `NaN − NaN` is `NaN`, `∞ − ∞` is `NaN`, `5 − ∞` is `−∞`, no error | delta.feature |
| DELTA-27 | the sign of zero through the difference, each combination of `0` and `-0` as the field and as the snapshot | IEEE 754-2019 §6.3; at the rising edge the sign always dies: `x − x` is `+0` for either sign of `x` | delta.feature |
| DELTA-28 | names that start like the keyword, and its other case: `deltaX`, `Delta` | ordinary names (§3.2) | delta.feature |
| DELTA-29 | a record wider than a one-byte `LoadInput` index: enough blocks and fields | n/a: closed with the crate (`retire-runtime`). `evaluate`, the verifier and the module take any width; only the retired crate had a one-byte index |
| DELTA-30 | the same state drawn twice, with nothing else between | two different frames, by history — the cost the Decision states | delta.feature |
| DELTA-31 | a `delta` fault beside an earlier stage's: a duplicate beside it, a parse error beside it, a cycle beside it | the earlier stage answers, as DIAG-22 and DIAG-23 rule; a cycle reports alone, and hides the resolve-stage fault | delta.feature |

### How the Delta rows were derived

By `METHODOLOGY.md` §1→§7, across the six phases of `.claude/tasks/delta.md`, built on the
owner's executive order (R8, standing deferral), 2026-11-30. Rows and scenarios were written
together, phase by phase, as the interpolate section was; the matrix walk of §3 closed the
set (DELTA-26..31). Values come from the plan's Decision, from handbook §02 (the WHEN truth
rule, now with `delta`), from `CLAUDE.md` §10 (IEEE 754 arithmetic, bit-exact), and, for
EX-10, from the source formula evaluated step by step with `Math.fround` outside the
compiler. No expected value was copied from a run of the code under test.

**Coverage.** The §3 matrix, over every surface the plan touched — the grammar, the
compiler's placement, slots, order and warning walks, both evaluators' snapshot step, the
block table and its five verify codes, the differential's frame-sequence mode, the example:

- §3.1 numbers: DELTA-26 (a `NaN` field, an infinite field, finite minus infinite),
  DELTA-27 (the sign of zero, each combination of `0` and `-0` as the field and as the
  snapshot; the rising edge always gives `+0`). The `f32` rounding of the difference is one
  `Sub`, NUM-03's class; the two evaluators agree on it bit for bit, NA-06's class.
- §3.2 names: DELTA-11 (the keyword in eight name slots and as a bare read), DELTA-28
  (`deltaX`, `Delta`), DELTA-25 (`__proto__` as an own key in `values`). The inherited names
  in the declaring slots are DIAG-08's class, which `delta` joined.
- §3.3 syntax: DELTA-11's bare-read row (`delta` with no operand).
- §3.4 edges: DELTA-01..03 (the rising edge, the falling edge, the truth edge with `NaN` and
  `-0`), DELTA-14 (each threshold crossed in the ignition frame).
- §3.5 size: DELTA-29, a gap row — the compiler accepts a record wider than the runtime's
  one-byte `LoadInput` index.
- §3.6 host input: DELTA-12 (extra state values, repaired with D8), DELTA-20..25 (the
  snapshot table as host-facing API, vitest-owned).
- §3.7 lifecycle and purity: DELTA-30 (the same state twice, different frames — the cost the
  Decision states). The per-frame memo is untouched for `delta` programs: step 2 starts from
  an empty memo, and PURE-06..08 hold the class.
- §3.8 stage order: DELTA-31 (a duplicate, a parse error and a cycle, each beside a `delta`
  fault; the cycle reports alone).
- §3.9 result contract: the snapshot slots and `$when` functions add no frame key. The
  frame-value rows assert each declared output; OUT-05 holds the class of what stays absent.
  No sentence names a positional slot, so no row pins one.
- §3.10 and §3.11: DELTA-13 and DELTA-14 (a condition reading a `delta` output, a chain in
  dependency order); EX-10 and `differential_delta` carry the two-evaluator comparison over
  a frame sequence.
- §3.12: the form reserves one word. No program in the tree used `delta` as a name, so no
  old scenario changed; the whole suite ran green at every phase gate. All six examples were
  swept after the change, and the seventh example, `delta.moveby`, was added with its pins.

**Traceability to the plan's Requirements** (`.claude/tasks/delta.md`).

| requirement | rows |
|-------------|------|
| `delta f` gives `f` minus its value at the rising edge; a falling edge drops the snapshot | DELTA-01, 02, 03, 30 |
| each excluded placement and operand gives a diagnostic that states the rule | DELTA-06, 08, 09 |
| blocks update in dependency order within one frame | DELTA-13, 14 |
| the warning, through a `let` or an output | n/a: vitest `delta: warning` (DELTA-16..19) |
| `verify` rejects a table out of bounds or out of dependency order | n/a: then the retired crate's `step_verify_rejects_*`; now `test/verify.test.ts`, `verify: tables` |
| both compile results carry `warnings` | n/a: vitest `delta: warning` |
| `reset()` turns every block off; `snapshots()` returns a copy of each on-block | n/a: vitest `delta: host` (DELTA-20..25) |
| the retired crate's `step` and `eval` give the frames of `examples/delta.moveby` | EX-10, `differential_delta` (generated) |
| a program with no `delta` gives the same bytecode and the same frames | n/a: vitest `delta: one block`; the whole prior suite, which stayed green |
| no new instruction, no new runtime error, no dependency, `step` allocates nothing | n/a: the diff of the retired crate's sources showed no new `Op`, `EvalError` unchanged, its manifest untouched |
| `npm run check` green at every phase | each phase's gate; the final gate in the change notes |

**Gaps.** DELTA-29 is new (P3). INT-26, INT-45 and GAP-02..05 stand as they were; GAP-01
closed with the D8 repair and its row is gone.

**Defects.** None found by this walk. D8/D17 were repaired inside phase 1, on the plan's
order; their rows and gap notes are gone.

**Disagreements.** None. The handbook, the plan and the code agree on every edge cell,
including the sign of zero at the rising edge, where the handbook's IEEE rule and the
snapshot copy agree by construction.

**Negative controls**, each put into `src/` and then reverted; the files matched the
pre-control bytes after the last one.

| fault | red |
|-------|-----|
| the rising-edge copy dropped (`src/evaluate.ts`) | seven scenarios: DELTA-01's "next is 1" gave 3, DELTA-02's rise gave 3, and the rest of the sequence rows behind them |
| the block table left in file order (`src/compile.ts`, the sort skipped) | DELTA-13: `walk is 1, expected 0` at time 3 — only after the scenario gained the `+ 1` clock (see findings) |
| the on-test as `c > 0` (`src/evaluate.ts`) | three scenarios: DELTA-03's `NaN` rows turned the block off |
| `snapshots()` returning one persistent array (`src/evaluate.ts`) | vitest `delta: host`, three failures: the copy test, the empty-after-reset test, the file-order test |

**Test-design findings.**

1. DELTA-13 and DELTA-14 originally could not fail on their title: with the table left in
   file order, the misordered rise re-converged on the same pinned frames, because every
   leaf re-checks its condition with final snapshot values. DELTA-13 now gives the clock a
   `+ 1`, so the stale read crosses a frame early, and DELTA-14 pins a frame at time 1,
   before the ignition, where the stale snapshots part from the true ones. Control 2 above
   is the proof: red with the fault in, green with it out.
2. A `--name "delta"` filter is not a delta suite: the scenario titles do not all carry the
   word. The controls above were first run against 28 scenarios that happened to match, and
   two of them passed for that reason alone. The controls now run the whole suite.
3. The bare-read row of DELTA-11 asserts `but found`, not `but found `delta``: at the end of
   the input the parser reports the empty token.

**Faults seen in the tree, not caused by this change.** The README's Status counts (142
front-end tests, 39 runtime) were already stale before this change; the recorded decision of
the earlier walks leaves them, and this walk does too.

## Skipped leaves

`Instance.draw` keeps the value of each leaf and the record of the frame before. It runs a leaf
again only when a slot in its read-set changed under `Object.is`: `+0` and `-0` differ, and
`NaN` equals `NaN`. The compiler derives the read-set from the linked code. `stats()` gives
three totals per leaf since `init`: `runs`, `skips` and `calls`. The behaviour is new
(`leaf-memo.md`, 2026-11-30); its rows are written phase by phase with the build, as the delta
rows were.

| id | case | expected | covered by |
|----|------|----------|------------|
| MEMO-01 | `+0` to `-0` in a slot a leaf reads | a change: the leaf runs again, and `1 / s` gives `-Infinity` | memo.feature |
| MEMO-02 | `NaN` to `NaN` in a slot a leaf reads | no change: the leaf is skipped, and still gives `NaN` | memo.feature |
| MEMO-03 | a change in one slot, beside a leaf that does not read it and two that do | the first is skipped and keeps its value; the others run and follow | memo.feature |
| MEMO-04 | a field that reads a field of the changed slot | the reader's read-set holds the slot through the call, so it runs and follows | memo.feature |
| MEMO-05 | a `WHEN` whose condition reads a slot the body does not | the condition's slot is in the read-set: the override starts and stops | memo.feature |
| MEMO-06 | a `let` that reads a slot the field's own expression does not; a slot no leaf reads | the field follows the `let`'s slot; a slot no leaf reads runs nothing | memo.feature |
| MEMO-07 | a slot read only in the `then` arm, changed while the `else` arm runs, then a flip | the `then` arm shows the new value: the set is a fact of the code, not of the run | memo.feature |
| MEMO-08 | a property that reads a sibling of the changed slot | it runs and follows; the same state skips it | memo.feature |
| MEMO-09 | the same state twice | each leaf has 1 run, 1 skip and 0 calls | memo.feature |
| MEMO-10 | two leaves, of `a` and of `b`; only `b` changes | `a`'s leaf has 1 run and 1 skip; `b`'s has 2 runs | memo.feature |
| MEMO-11 | a changed leaf that reads an unchanged leaf | it reads the stored value: the unchanged leaf has 1 run, 1 skip and 1 call, and the call is from the first frame | memo.feature |
| MEMO-12 | a skipped leaf and the sign of zero: `s * 0` at `-2`, drawn twice, then at `2` | the skip gives back the stored `-0`; the next change gives `0` | memo.feature |
| MEMO-13 | the same infinity twice, then the other infinity, then `NaN` | the same infinity is not a change; neither infinity is the other; `NaN` is a value like any other | memo.feature |
| MEMO-14 | a field named `constructor`, a field named `__proto__`, and a property named `__proto__`, read through `stats()` | each is an own key in `stats()` with its totals, beside its value in the frame (§3.2) | memo.feature |
| MEMO-15 | a `WHEN` on a bare slot: `NaN` three times, then `-0`, then `0` | `NaN` is on, and the same `NaN` is skipped; `-0` and `0` are off, and the two are a change (handbook §02; DELTA-03) | memo.feature |
| MEMO-16 | fifty leaves of one slot and one of another; the other slot changes | the fifty are skipped and the one runs; the totals of the first and the last of the fifty say so | memo.feature |
| MEMO-17 | a state seen before, with a different frame between | the leaf runs again: the cache compares with the frame before only | memo.feature |
| MEMO-18 | a second `init` of the same program, after a skipped frame | every leaf runs in the new instance's first frame, and the totals start again | memo.feature |
| MEMO-19 | a frame in which an object's property is skipped | the object is there with its `$kind` and `$args`, and the frame equals the one before | memo.feature |
| MEMO-20 | a field that reads a field declared after it in the file | it follows the source: the read-set does not depend on the file order | memo.feature |
| MEMO-21 | a reader of an overridden output, in frames that select each arm | it follows the arm each frame selects, and is skipped when nothing changes | memo.feature |
| MEMO-22 | a `delta` leaf whose condition reads another slot: its block off and on again, with a change between | skipped while its slots hold, and follows its block off and on again. The order of the change test and the step is vitest's, after `reset()` (NA-15) | memo.feature |
| MEMO-23 | a `delta` block's `WHEN` condition that reads a leaf, in a frame that skips the leaf | the step enters the leaf for the condition, and `calls` counts it: `runs + calls` is the number of times the leaf's code ran | memo.feature |
| MEMO-24 | a slot read only in the `else` arm, the arm at the jump target | in the set: a change runs the leaf while the `then` arm is selected, and shows in the value once the `else` arm is | memo.feature |

### How the Skipped-leaves rows were derived

By `METHODOLOGY.md` §1→§7, across the three phases of `.claude/tasks/leaf-memo.md`, built on
the owner's executive order (R8, standing deferral), 2026-11-30, after `delta` reached
`implemented`. Rows `MEMO-01`..`11` were written with the phases; the matrix walk of §3 closed
the set (`MEMO-12`..`24`). Values come from the plan's Decision and Requirements (the totals and
the read-set rule) and from the handbook's arithmetic, the `WHEN` truth rule (§02) and IEEE 754
through the operators. No expected value was copied from a run of the code under test; two
first drafts were wrong and were corrected from the sources (see findings 1 and 2).

**Coverage.** The §3 matrix, over every surface the plan touched — the compiler's read-set, the
instance's cache and counts, the new sentence, the retired crate's walk and the differential:

- §3.1 numbers: MEMO-01 and MEMO-12 (the sign of zero: a change in a slot, and a stored `-0`
  given back), MEMO-13 (the two infinities and `NaN` as slot values), MEMO-02 (`NaN` equals
  `NaN`), MEMO-15 (the truth edge with `NaN`, `-0` and `0`). The `f32` rounding edge cannot
  reach the cache through a table, because the table rounds to `f32`; that cell is NA-14.
- §3.2 names: MEMO-14 (`constructor` and `__proto__` as fields, `__proto__` as a property, each
  an own key in `stats()`, the one new table a name reaches).
- §3.3 syntax: no row. The plan adds no language form; the grammar and `src/generated` are
  byte-identical to `1e4d698`.
- §3.4 edges of a choice: MEMO-05 (a `WHEN` whose condition's slot crosses its edge), MEMO-07
  and MEMO-24 (a slot read in one arm only: the arm on the fall-through path, and the arm at
  the jump target), MEMO-15, MEMO-21 and MEMO-22 (each arm selected in turn).
- §3.5 size: MEMO-16 (fifty leaves skipped by a change in another slot). The verifier's
  ceilings are not reached, as before.
- §3.6 host input: every row sends every declared value. A missing value is NA-04, an extra
  one and a sub-`f32` change are NA-14, and a value of the wrong type is closed at the API by
  this plan (GAP-04; NEST-14/15 in vitest).
- §3.7 lifecycle and purity: MEMO-17 (one frame deep), MEMO-18 (a second `init`), MEMO-19 (a
  fresh frame), MEMO-09 (the same state twice), and PURE-01..08 unchanged. The cache gets its
  own cases, as the section asks of a cache: its scope is one instance and one frame back.
  `reset()` is NA-15, and a host that writes into its arrays is NA-13.
- §3.8 stage order: no row. The plan adds no stage.
- §3.9 result contract: MEMO-19 and MEMO-14 (a skipped output is in the frame with its value),
  HARN-20 (a path that is not a leaf is refused, beside a leaf that is read).
- §3.10 values from other values: MEMO-04, MEMO-20 (the reader before the source and after
  it), MEMO-21 (a reader of an overridden output), MEMO-08 (a sibling), MEMO-06 (through a
  `let`), MEMO-11 (a stored value read through a call). A chain and a diamond of reads are in
  vitest (`draw reads stored leaves`); the cycle shapes stay with `no recursion`.
- §3.11 two ways to one result: `draw` against `evaluate` is NA-16 (vitest); the two evaluators
  stay with the differential, NA-06, which now also compares the read-sets.
- §3.12 a form added to the language: none. No reserved word, so no old program changed; the
  whole suite stayed green at every phase gate.

**Traceability to the plan's Requirements** (`.claude/tasks/leaf-memo.md`).

| requirement | rows |
|-------------|------|
| each field and property carries `reads`: every slot it reaches, in either arm | MEMO-04, 05, 06, 07, 08, 24; the shape of `reads`: NA-17 |
| `draw` gives the record `evaluate` gives, bit for bit | NA-16; the values of MEMO-01..08, 12, 13, 19..22; PURE-01..08 |
| a leaf runs only on the first frame, or when a slot of its read-set changed | MEMO-03, 06, 09, 10, 16, 17 |
| `+0` to `-0` is a change | MEMO-01, 12, 15 |
| a short record throws, cached frame or not | NA-04 |
| `last` is a copy; each frame is a fresh record | NA-13; PURE-02; MEMO-19 |
| `PURE-01`..`08` stay green with no edit | the gate: `git diff 1e4d698 -- e2e/features/purity.feature` is empty |
| `stats()`: a fresh record per leaf, three totals since `init`, no reset, `runs + skips` is the frames | MEMO-09..11, 14, 18, 23; a fresh copy: NA-12 |
| phase 2: a changed leaf reads an unchanged leaf's stored value, and its `calls` do not rise | MEMO-11 |
| phase 3: `Verified::reads` equals the TypeScript `reads` for every leaf of every example | NA-06 (`reads_<example>`) and the crate's `reads_follow_calls_and_both_arms`, both retired; now `read_set_mismatch` in `test/verify.test.ts` |
| rows `MEMO-09`..`11` read the totals through one sentence; the vocabulary gains no other | MEMO-09..11; `vocabulary:check`: fourteen registrations |
| `evaluate` keeps no state | NA-16; PURE-06, 07 |
| the instructions do not change; the regenerated differential differs only by the `reads_*` tests | measured: 0 lines removed, 543 added |
| no new error code and no new throw path in `draw` | NA-04: the same `EvaluateError`, the same message |

**Gaps.** None new. INT-26, INT-45 and GAP-02..05 stand as they were. Four cells the vocabulary
cannot reach are vitest's, and their rows say so: NA-12..17.

**Defects.** **D18**, found by a probe during phase 1 and closed by the plan's own order: in a
`delta` program with a block on, a short record was not refused, because the step's write grew
the record to full width before `evaluate` checked its length. `draw` returned a frame on a
misaligned record, and stored a wrong snapshot. Measured before the build: `dynamic { time, a }`
with `WHEN time > 1 { y = delta a }`, `draw([5])` returned `{ y: 0 }` and stored `a: 0`; the next
`draw([5, 7])` gave `y = 7`, where a clean instance gives `0`. The plan says the length is
checked first; the build does that, and NA-04's test pins that a refused frame now leaves the
instance as it was.

**Disagreements.** None between the handbook, the plan and the code. The plan's text was wrong
in three places, and was corrected in place: its sentence said `runs, skips and calls` while its
own rows say "1 run"; it said the length check was "first, as today", and today's came after the
step (D18); and it asked which frame of `MEMO-07` goes stale when the walk keeps only the
fall-through path, and the answer is none, because that row's slot sits on that path (finding 3).

**Negative controls**, each put into `src/` or into the retired crate's sources and then reverted; the three files
matched their pre-control hashes after the last one. Each ran the whole suite and the vitest file.

| fault | red |
|-------|-----|
| the change test with `===` (`src/evaluate.ts`) | MEMO-01 (`inv is Infinity, expected -Infinity`), MEMO-02 (2 runs, 0 skips), DELTA-27; three vitest sweeps |
| `changed` built before the step (`src/evaluate.ts`) | no scenario; vitest `delta: host` and `after reset, each frame equals the frame of a fresh instance` (finding 4) |
| the walk stops at the first jump (`src/compile.ts`) | MEMO-07 on its totals (2 runs, 2 skips), MEMO-24 on a value (`y is 7, expected 9`), MEMO-22, three `delta` rows; six vitest |
| the walk does not follow `Call` (`src/compile.ts`) | MEMO-04, 06, 08, 20, 21, PURE-06, PURE-08, a `WHEN` row; three vitest sweeps |
| the seed covers changed leaves too (`src/evaluate.ts`) | PURE-01 (frame "c" holds the `o.v` of frame "b"), MEMO-04, 08, 20, 21, PURE-06, PURE-08, a `WHEN` row, DELTA-14; three vitest |
| the seed removed (`src/evaluate.ts`) | MEMO-11 alone, on `calls` (2, expected 1); two vitest count tests |
| the retired crate's walk ignores `Call` (its `eval.rs`) | `reads_delta` (`[0, 1]` against `[0, 1, 2]`), `reads_scene`, and `reads_follow_calls_and_both_arms` |
| the totals sentence (`e2e/steps/checks.steps.ts`), kept in the suite | HARN-20: a wrong runs, a wrong skips, a wrong calls, and a path that is not a leaf, each `@must-fail` |

**Test-design findings.**

1. MEMO-19's first draft expected `$kind` to be `"o"` and `$args` to be `[1]`. The rule (OBJ-01)
   is the call name and its literals: `text("o", 1)` gives `"text"` and `["o", 1]`.
2. MEMO-23's first draft expected 2 calls. The step enters `a` once per frame (2), and the
   first frame runs `y`, whose own code holds the same condition (1 more): 3.
3. MEMO-07 cannot go stale on a walk that keeps only the fall-through path, because its slot
   sits on that path. It goes red on that fault through its totals, and MEMO-24 was added for
   the arm at the jump target, where the fault shows in a value.
4. The order of the change test and the snapshot step matters in one case only: `reset()` turns
   every block off, so the next frame takes a new snapshot while no input changed. No sentence
   resets an instance, so no scenario can see the order (NA-15). It is pinned in vitest, by
   delta's `after reset` test and by the one added here; the control above shows both red.
5. MEMO-15's first draft had two `NaN` frames and a second `0` frame. Under `===`, `NaN` looks
   changed and `-0` looks like `0`, and the two errors cancelled in its totals. A third `NaN`
   frame ends that: the control is red on it now.
6. The third test of `draw reads stored leaves` is green without the seed. It compares values,
   which a missing seed does not change. It catches a wrong seed (control 5); MEMO-11 and the
   two count tests catch a missing one (control 6).
7. A value alone cannot show that a leaf was skipped. Every scenario that names a skip also
   reads its totals through the new sentence, including the rows the plan described as value
   rows.

**Faults seen in the tree, not caused by this change.** `docs/04-bytecode.md` §01 lists a
`Program` of "three fields" with four, and without `outputs`, which the retired crate's `op.rs` had
carried since `state-to-outputs`. The README's Status counts were stale before this change, as
the earlier walks recorded. The crate's test runner stopped at the first failing target, so a red
differential hides the unit tests of that run; the control above ran the unit test on its own.

## Constant folding

Stage 5b (`src/fold.ts`, `fold.md`, 2026-11-30) computes a constant in `f32`, one instruction at
a time, with the arithmetic of `src/evaluate.ts`, and never regroups an expression. The suite
cannot read an instruction, so each row pins a value at an edge where a fold that took a shortcut
would give another number. The code shapes are in vitest, `test/compile.test.ts`, in the blocks
named `fold:`. The rows are written phase by phase with the build, as the delta rows were.

| id | case | expected | covered by |
|----|------|----------|------------|
| FOLD-01 | `4 + 3`, a constant expression | `7` | fold.feature |
| FOLD-02 | `16777216 + 1 + 1`: `f32` rounds `2^24 + 1` to `2^24` at the first `Add` | `16777216`. A fold that added from the right would give `16777218` (`NUM-03`) | fold.feature |
| FOLD-03 | `1 / -0`: a folded `-0` in a `Push`, which no literal can spell | `-Infinity`, the sign of the zero (`NUM-09`) | fold.feature |
| FOLD-04 | `0 / 0`: a folded `NaN` | `NaN` | fold.feature |
| FOLD-05 | `2 ^ 10` and `4 + 3` in two properties of an object with a call kind | `x` is `1024` (not folded: `^` stays an instruction), `y` is `7`, `$kind` and `$args` as declared | fold.feature |
| FOLD-06 | `clamp(2 + 3, 0, 4)`: a builtin on a folded argument | `4` | fold.feature |
| FOLD-07 | a `WHEN` whose condition folds to true (`1 > 0`) | the override's value, `7`, at every state | fold.feature |
| FOLD-08 | `let k = 4 in k + 3`: a binding of a constant | `7` | fold.feature |
| FOLD-09 | `interpolate 5: 0..10 -> 0..100`: a constant `interpolate` is one `Push` | `50`, the handbook rule (`u = 0.5`, `c + (d - c) * u`) | fold.feature |
| FOLD-10 | a dead arm that uses `delta` (`if 0 > 1 then delta s else s` in a `WHEN` value) | `y` is `0` while the block is off and `s` when it is on. The arm never ran. The snapshot after the rising edge is pinned in vitest (`fold: bindings`): no sentence reaches `snapshots()` | fold.feature |
| FOLD-11 | `interpolate 5: 0..10 -> 0..100 [gentle]`: a constant spring. The call to the helper stays (`exp cos sin` are not folded) | the same frame as `interpolate x: … [gentle]` at `x = 5`. No handbook number settles a spring mid-move, so the oracle is the other spelling of one meaning (§3.11) | fold.feature |
| FOLD-12 | `interpolate 15: 0..10 -> 0..100 [gentle]`: a constant spring past `b`. The arm with the spring is dead | exactly `100`, `d` (handbook, Curves) | fold.feature |
| FOLD-13 | a constant output with two readers (`k = 4 + 3`, `y = k * 2`, `z = k + 1`) | `7`, `14`, `8` | fold.feature |
| FOLD-14 | a `let` with constant arguments that reads a constant output (`let f x = x + k`, `f(1)`) | `8` | fold.feature |
| FOLD-15 | `x * 1` at `x = -0`: an exact identity keeps the sign of the zero | `-0` (IEEE 754-2019 §6.3, `NUM-09`) | fold.feature |
| FOLD-16 | `x - 0` at `x = -0`: `-0 - 0` is `-0` | `-0` | fold.feature |
| FOLD-17 | `x + 0` at `x = -0`: not an identity. `-0 + 0` is `+0`, so the operation stays | `0` | fold.feature |
| FOLD-18 | §3.1 overflow of a constant product: a decimal above the range of `f32`, times 2 | `Infinity` (IEEE 754, default overflow result; `NUM-05`) | fold.feature |
| FOLD-19 | §3.1 underflow of a constant quotient: below the smallest subnormal | `0`, the sign of a positive numerator | fold.feature |
| FOLD-20 | §3.1 underflow of a negative constant quotient | `-0`: the sign survives the underflow (`NUM-09`) | fold.feature |
| FOLD-21 | §3.1 and §3.4, the truth edge of a folded condition: `0 / 0` | `NaN` is true: the arm for true (`DELTA-03`) | fold.feature |
| FOLD-22 | the truth edge: `1 - 1`, a folded `+0` | false: the arm for false | fold.feature |
| FOLD-23 | the truth edge: `-0` | false: the arm for false | fold.feature |
| FOLD-24 | §3.4, a `WHEN` whose condition folds to false, with a `delta` block | the override never applies: `y` keeps its base value. The block keeps its table entry and stays off (`fold.md`, Non-goals). That it never reports a snapshot is in vitest | fold.feature |
| FOLD-25 | §3.6, a using input in a constant context (`k * 2`), then a second init | a using input is a slot, not a constant: `6`, then `8` after the new init | fold.feature |
| FOLD-26 | §3.7, the same state twice on a folded program | the same frame; and `42` | fold.feature |
| FOLD-27 | §3.8 stage order: an unknown name inside an arm the fold would drop, with its good twin beside it | the good twin gives `1`; the bad one fails with `unknown name` | fold.feature |
| FOLD-28 | §3.8 stage order: a cycle whose calls all have constant arguments, with an acyclic twin beside it | the twin gives `8`; the cycle fails with `is recursive` | fold.feature |
| FOLD-29 | §3.10 a reader declared before its constant source | `y` is `14`, `k` is `7` | fold.feature |
| FOLD-30 | §3.10 a chain of three constant outputs | `5`, `10`, `11` | fold.feature |
| FOLD-31 | §3.10 a reader of an overridden output with a constant base | the reader keeps its call: `y` is `6` when the block is on and `5` when it is off | fold.feature |
| FOLD-32 | §3.5 width: five hundred constant terms | `500` | fold.feature |
| FOLD-33 | §3.4 `interpolate 0: 0..10 -> 0..100`: a constant input at `a` | exactly `c`, `0` (handbook, Interpolate) | fold.feature |
| FOLD-34 | `interpolate 10: 0..10 -> 0..100`: at `b` | exactly `d`, `100` (handbook) | fold.feature |
| FOLD-35 | `interpolate -5: 0..10 -> 0..100`: below `a` | `c`, `0` (handbook) | fold.feature |
| FOLD-36 | the code shapes: each rule of `fold.md`, a `Push` per constant, a dead arm, a dead store, a dead function, each jump forward | the listings in `fold.md` | n/a: no sentence reads an instruction. `test/compile.test.ts`, `fold: constants`, `fold: bindings`, `fold: calls`, `fold: identities`, `fold: dead functions` |
| FOLD-37 | the fold's arithmetic against the evaluator, operation by operation, on a grid with `±0`, `NaN`, the infinities and the edges of `f32` | bit for bit | n/a: a value through the API covers one program, not the table. `test/compile.test.ts`, `fold: constants` |
| FOLD-38 | both paths over every example, and the differential's own sample grid from the folded and the unfolded compiler | `Object.is` per value | n/a: the suite cannot compile with the fold off. `test/compile.test.ts`, `fold: constants`; the grid script is in the session log |
| FOLD-39 | `snapshots()` after a dead `delta` arm, and for a block that never turns on | the snapshot of the rising edge, and none | n/a: no sentence reaches `snapshots()`. `test/compile.test.ts`, `fold: bindings` |
| FOLD-40 | §3.5 depth: a chain of 300 calls with constant arguments; a diamond of 24 levels | compiles, and gives the value | n/a: a timing case. `test/compile.test.ts`, `fold: calls` |
| FOLD-41 | §3.11 the limit of `1 * x`: a compound right operand (`1 * (x + y)`, `1 * -x`) | the `Mul` stays | n/a: a code shape. `test/compile.test.ts`, `fold: identities` |
| FOLD-42 | the five identities in the retired crate, by bits | 0 mismatches on 1,000,016 values (rustc 1.94.1, 2026-11-30) | n/a: a one-off measurement, recorded on the board. IEEE 754 fixes the result of `*`, `/`, `-` and negation |
| FOLD-43 | §3.2 names: no row | — | n/a: the fold adds no name and reads no table keyed by a name. Its results are kept in an array, by callee and argument values |

### How the Constant-folding rows were derived

By `METHODOLOGY.md` §1→§7, across the five phases of `.claude/tasks/fold.md`, built on the
owner's executive order (R8, standing deferral), 2026-11-30, after `leaf-memo` reached
`implemented`. Rows `FOLD-01`–`17` were written with the phases; the matrix walk of §3 closed the
set (`FOLD-18`–`35`) and named what the suite cannot reach (`FOLD-36`–`43`). The fold adds no
language form: the grammar and `src/generated` are untouched, so the form card (§2.1), the syntax
rows (§3.3) and §3.12 have no row. The stage order (§2.2) and the name resolution (§2.4) do not
change: the fold runs after every check and reads no name table. Values come from the handbook's
arithmetic and its rules for `WHEN`, `interpolate` and the truth edge, from `CLAUDE.md` §10 (one
number type, per-step `f32`) and from IEEE 754 through the operators. No expected value was
copied from a run of the code under test. Where no source settles a number — a spring in the
middle of its move — the row compares two spellings of one meaning (`FOLD-11`), as `INT-25` does.

**Coverage.** The §3 matrix, over the one surface the plan touched, a constant in each construct
the compiler lowers:

- §3.1 numbers: `FOLD-01`, `02` (the rounding edge, at the first `Add`), `03`, `04`, `19`, `20`
  (`-0`, `NaN`, and a zero from underflow with each sign), `18` (overflow), `21`–`23` (the truth
  edge of a folded condition: `NaN` is true, both zeros are false).
- §3.2 names: `FOLD-43`. The fold keeps its results in an array, so an inherited name reaches no
  new table.
- §3.3 syntax: no row. No form was added.
- §3.4 edges of a choice: `FOLD-07` (a `WHEN` that always holds), `10` (a dead arm that uses
  `delta`), `24` (a `WHEN` that never holds), `12`, `33`–`35` (`interpolate` with a constant
  input at `a`, below `a`, at `b`, past `b`), `21`–`23`.
- §3.5 size: `FOLD-32` (width: five hundred terms). Depth is `FOLD-42`.
- §3.6 host input: `FOLD-25` (a using input is a slot, not a constant; a second init).
- §3.7 lifecycle and purity: `FOLD-26`. The fold adds no state; the `PURE` rows and `MEMO` rows
  stay green with no edit.
- §3.8 stage order: `FOLD-27` (an unknown name inside an arm the fold would drop), `28` (a cycle,
  though each call has a constant argument). Each has its good twin in the same scenario.
- §3.9 the result contract: `FOLD-05` (`$kind`, `$args`, two properties). The fold changes no
  key.
- §3.10 values from other values: `FOLD-13`, `14`, `29` (the reader before its source), `30` (a
  chain), `31` (an overridden source is not constant).
- §3.11 two ways to one result: `FOLD-11`.
- §3.12 a form added: no row.

**Traceability.** Each requirement of `fold.md` and the rows that prove it: `4 + 3` is one
`Push` (`FOLD-01`, `36`); the instruction order (`FOLD-02`, `36`); `-0`, `NaN` and the infinities
as `Push` values (`FOLD-03`, `04`, `19`, `20`); a constant through a `let`, an `interpolate`
slot, a call and a constant output (`FOLD-08`, `09`, `11`, `13`, `14`, `29`, `30`, `33`–`35`);
one arm for a known condition and no unreachable instruction (`FOLD-07`, `21`–`24`, `36`, and
the retired crate's differential, which rejected an unreachable instruction); no `LoadLocal` for a binding of
a constant (`FOLD-36`); a function with no caller leaves (`FOLD-36`); the five identities and the
four forms that stay (`FOLD-15`–`17`, `39`, `41`); both paths over every example and over the
differential's grid (`FOLD-38`); the table against the evaluator (`FOLD-37`); each value pinned
before the fold is the same (`NUM-03` and `NUM-09`, green with no edit); the retired crate
verifies and runs the folded examples (the differential, 12 tests, and `FOLD-38`); no sentence
added (the vocabulary is unchanged, 14 registrations). Each scenario carries one row id, and
`npm run cases:check` reads both directions.

**Gaps.** `GAP-06` is new: a catalogue row whose id is not of the form `XX-99` is skipped by
`cases:check` with no report (`e2e/scripts/cases.mjs:14`, `:22`). Eight `n/a` rows of this walk
were invisible to the count until they were numbered. P3: a row that names a feature file is still
caught through its scenario. Not repaired here: the checker is outside the RFC.

**Defects.** None in the compiler or the runtime from this walk. One in the agent's own analysis
was found before any gate, by a smoke run: `result` began as `UNKNOWN`, the value that also means
"no `Ret` reached yet", so `meet` answered unknown for every function and no call folded. The
phase-3 tests pin it now. No board id: the defect never reached a commit.

**Disagreements** between the RFC and the tree, each with the source that won:

1. The RFC asked that each example be shorter. `examples/delta.moveby` holds no constant
   subexpression and keeps its 28 instructions. The tree won; the RFC now asks that no example is
   longer, and that some are shorter.
2. The RFC asked that the regenerated differential keep its committed sample values. The file is
   git-ignored (`.gitignore:12`) and was never committed. The check now reads the grid from both
   compilers (`FOLD-38`).
3. The RFC's worked example said `Push 6` where `(2 + 3) * (if 1 > 0 then 1 else x)` is `5`.
   Arithmetic won; corrected.
4. The RFC numbered the identity rows `FOLD-14`–`16`. The constant spring took two rows, so they
   are `FOLD-15`–`17`.

**Negative controls**, each run once, each red where it had to be, each reverted (the stage file
compared equal to its saved copy afterwards):

- NC1, `Add` without its round: `the fold keeps the instruction order` and the table test, red.
- NC2, the pending constant pushed after the unknown: the rule-1 shape and the two-arm join, red.
- NC3, the analysis not condition-sensitive: seven `fold: bindings` tests, red.
- NC4, `x + 0` taken for an identity: the stay-as-written test, red.
- NC5, no flush at a join of two paths: the forward-jump test, the two-arm join, and the sweep
  over every example, red.
- NC6 and NC7, the helpers: `expectForwardJumps` throws on a backward jump; `theCall` fails on a
  wrong callee and on a wrong arity (a temporary test, since removed).
- NC8, `FOLD-02` with `16777218` in place of `16777216`: the scenario fails with "value is
  16777216, expected 16777218".
- NC9, NC5's fault through the retired crate's differential: six tests red, three examples rejected with
  `height_mismatch`.
- NC10, the look-ahead of `1 * x` widened to the quotient: red on `1 / x` — only once that case
  was in the test (finding 1).
- NC11, only the roots kept: four `fold: dead functions` tests, red.
- NC12, a callee run that ignores its frame: five `fold: calls` tests, red.

**Test-design findings.**

1. A presence beside an absence. The first run of NC10 passed: no test pinned `1 / x` staying,
   so a wrong look-ahead was invisible. `1 / x` joined the stay-as-written cases.
2. Values that are not `f32`. A test used `1e-45` and `16777217` as edge values. The evaluator
   rounds a state value through `f32`, so each differed from itself before any identity applied.
   The test now rounds its values first.
3. An expected array that a stack machine cannot produce. A hand-written listing put a constant
   below an operand emitted later. The stage was right and the listing wrong.
4. `toEqual` and `-0`. `toEqual` compares primitives with `Object.is`, so it tells `-0` from `0`;
   `toBeCloseTo` would not. The fold tests use `toEqual` on whole arrays for this reason.
5. The checker's silence (GAP-06).

**Faults in the tree that this change did not cause.** D10, D12, `INT-26`, `INT-45` and
`GAP-01`–`05` stand as before.

## Inputs and init

| id | case | expected | covered by |
|----|------|----------|------------|
| IN-01 | state rows in any order | bound by name | inputs.feature |
| IN-02 | dynamic and using inputs together | each in its own slot | inputs.feature |
| IN-03 | using inputs and no dynamic input | runs | inputs.feature |
| IN-04 | a state value at the edges of `f32` | the nearest `f32`, overflow to infinity, underflow to zero | inputs.feature |
| IN-05 | one of two using inputs missing | `using_missing` | inputs.feature |
| IN-06 | no static value at all | `using_missing` | inputs.feature |
| IN-07 | a declared using input that nothing reads | still required | inputs.feature |
| IN-08 | one instance over several frames | the static values stay | inputs.feature |
| IN-09 | a second init | new values, old frames unchanged | inputs.feature |
| IN-10 | a dynamic input named like an object built-in | read | inputs.feature |
| IN-11 | a supplied using input named like an object built-in | read | inputs.feature |
| IN-12 | a missing using input named like an object built-in | `using_missing` | inputs.feature |
| IN-13 | an empty or malformed input declaration: no braces, no close, a wrong separator, a second list | a parse or lexer diagnostic | inputs.feature |
| IN-14 | a using value at the edges of `f32` | the nearest `f32`, overflow to infinity, underflow to zero | inputs.feature |
| IN-15 | an init after a refused init | binds the program | inputs.feature |
| IN-16 | the old spellings declare nothing: `state { … }`, `static input { … }`, and the hybrid `using input { … }` | a parse diagnostic; the good twin `dynamic { … }` / `using { … }` compiles beside each | inputs.feature |
| IN-17 | the old words are ordinary names: `state`, `static` and `input` name inputs, outputs, objects and functions and read like any name | the declared value | inputs.feature |
| IN-18 | a second `dynamic` declaration, or a second `using` declaration | `more than one \`dynamic\` declaration`, or the `using` message — the collect stage, not the parse | inputs.feature |
| IN-19 | an input's name is not a key of the frame | absent, beside a present output | inputs.feature |
| IN-20 | the editor highlights, completes and hovers the new keywords | the sync test: every word literal of the Langium grammar is highlighted, hovered and completed | n/a: no sentence reads a TextMate rule or a hover table. `test/editor.test.ts`, `editor extension` |
| IN-21 | every example gives the same `toWasm` bytes before and after the rename | the SHA-256 digest of each example's module bytes, recorded before the first edit at `6fc695d` (`test/fixtures/example-module-digests.json`) | n/a: no sentence reads a module. `test/compile.test.ts`, `rename: keywords` and `rename: api` |
| IN-22 | `evaluate` on a flat record shorter than the program's: no number, one short of the dynamic inputs and the using inputs, one short of the snapshot slots; the full width as the control | `EvaluateError` with the stable code `input_too_short`; the full width gives a frame (`retire-runtime` OQ4, commitment 8) | inputs.feature |

## Nested inputs — groups of keys (`nested-inputs.md`, phase 1)

| id | case | expected | covered by |
|----|------|----------|------------|
| NEST-01 | a group's leaves are read by path, each from its own slot | the value the table gives each path | nested.feature |
| NEST-02 | a path of three levels reads its own leaf | the leaf's value | nested.feature |
| NEST-03 | `delta camera.x` measures the leaf's own slot across a rising edge | 0 on the edge, the difference after it | nested.feature |
| NEST-04 | a group under `using` binds its leaves by path | the value bound at init | nested.feature |
| NEST-05 | a bare group names no value | `…is a group of inputs, so it cannot be used as a value`, beside the good twin's leaf read | nested.feature |
| NEST-06 | a group and an object with one name | `…is declared more than once` — the one top-level namespace | nested.feature |
| NEST-07 | a path that names no leaf: a member the group does not hold, a step past a leaf, a step past a property | `names no leaf of the group`, or the leaf/property message | nested.feature |
| NEST-08 | an empty group | a parse diagnostic — a group holds at least one member | nested.feature |
| NEST-09 | one slot per leaf, depth first; the dotted names in the bytecode and the manifest | `dynamic` = `["position", "camera.x", "camera.y"]`, `using` = `["anchor", "atlas.tree", "atlas.oak"]` | n/a: no sentence reads a slot table. `test/compile.test.ts`, `nested: source` |
| NEST-10 | a program without a group gives the same bytecode as before | the same `toWasm` bytes for every example, against the digests recorded before the first edit | n/a: no sentence reads a module. `test/compile.test.ts`, `rename: api` |
| NEST-11 | the editor outline shows a group, with its members nested, and completes a leaf by its path | the sync test: the scan names every ID of a group, the outline nests it, completions carry the dotted path | n/a: no sentence reads an outline. `test/editor.test.ts`, `editor core` |
| NEST-12 | the snapshot report of a block that measures a group leaf | keyed by the path: `values["camera.x"]` | n/a: no sentence reads `snapshots()`. `test/compile.test.ts`, `nested: source` |
| NEST-13 | `init` takes one nested object for the using leaves, shaped as the declaration is | the bound value, reached through the group; the object shape is vitest's `nested: host` | nested.feature |
| NEST-14 | a leaf that is missing, or holds anything but a number, at `draw` | `dynamic_missing`, with the leaf's path; a refused frame leaves the instance as it was | n/a: the dynamic table refuses a short or mistyped row (NA-04). `test/compile.test.ts`, `nested: host` |
| NEST-15 | a using leaf that is not a number, at `init` | `using_missing`, with the leaf's path | n/a: the using table sends numbers only. `test/compile.test.ts`, `nested: host` |
| NEST-16 | a key that the program does not declare, at either call | ignored, and never read: a getter on it does not run | n/a: the steps refuse an undeclared name. `test/compile.test.ts`, `nested: host` |

### How the nested-inputs rows were derived (`nested-inputs.md`, built 2026-12-01)

**Coverage.** The §3 matrix for the two new forms.

- *Form cards (§2.1).* `dynamic { … }` / `using { … }` — grammar `InputField`/`InputGroup`
  (`src/moveby-lang.langium:94-101`), empty group refused at parse (NEST-08, IN-13's family);
  meaning: docs/02 §02, leaf order is the wire order, depth first; lowering: stage 1 flattens
  to dotted leaf paths (NEST-09, vitest), the module and the retired crate saw flat slots;
  result: no frame key (OUT-05); diagnostics: NEST-05, 06, 07, 14, IN-18; no new reserved word.
  `object = kind(args)` — grammar `CallKind` only, an argument is a literal or a path; a bare
  kind is refused at parse (OBJ-09), an expression argument too (DIAG-05); meaning: docs/02
  §02, the name is any identifier and unchecked, an argument is a literal or a `using` path;
  lowering: the enum in `manifest.kinds`, `$kind` is the index (KIND-01), a using argument
  reads its slot at frame build (OBJ-04); result: `$kind` number, `$args` values (OBJ-01);
  diagnostics: DIAG-04, KIND-03; no new reserved word.
- §3.1 numbers — OBJ-05 (a using argument at the `f32` extremes: `-0`, `NaN`, the infinities,
  the `16777217` rounding edge), OBJ-11/12 (a literal at the small end and over the range).
  The slot values re-pin IN-04. The truth edge does not apply: no new comparison.
- §3.2 names — IN-10..12 re-pin the inherited names through the new paths: a dynamic input
  named `constructor` or `__proto__` is an own key at `draw`, and the draw step builds it
  with `defineProperty`. KIND-03 and DIAG-04 probe the argument table. The kind name itself
  reaches no table: OBJ-07/08.
- §3.3 syntax — IN-13 gained the group rows (an empty group, an unclosed group, a missing
  comma inside a group), DIAG-05 the argument rows, DIAG-07 keeps the malformed object rows.
  The empty argument list left DIAG-07: `text()` is legal now (KIND-02).
- §3.4 choice edges — the enum has no threshold; its order is KIND-01. Path depth is unbounded:
  NEST-02 pins three levels, and the parse was measured to depth 64 and width 200 in a fresh
  process (a test-design finding below), with no D12-shaped growth.
- §3.5 size — the measurement above. D12 (parse time of nested calls) was probed on its new
  sibling, the declaration rules, and does not reproduce there at the sizes measured.
- §3.6 host input — every scenario sends every declared value. A missing dynamic leaf is
  NEST-14 and cannot be sent: the step refuses a short table (NA-04). A missing using leaf is
  IN-05/06/12. An extra key is NEST-16 (vitest). A wrong-typed leaf stays GAP-04. The API reads
  by path, not by position, so the order cell has no case.
- §3.7 lifecycle — IN-08/09 re-pin (a second init with a nested table). The memo's change test
  now compares `f32` slots, because the plan writes `f32` to each slot: the sub-`f32` pin in
  `test/compile.test.ts`, `draw skips unchanged leaves`, was rewritten (a requirement change,
  not a defect), and NA-14's table-rounding note stands.
- §3.8 stage order — DIAG-23/24 re-pin with the new argument check in the collect stage;
  OBJ-09 shows the parse hiding it.
- §3.9 result contract — OBJ-01/04, KIND-02, OUT-06/13. `$kind` is never a string now: the
  harness case that checked a number against a string `$kind` was rewritten to check it
  against a string `$args` (HARN-14's scenario; a requirement change).
- §3.10 values from values — no new read shape; RD rows stand.
- §3.11 two ways to one result — every scenario runs on both backends; NEST-01..13 pass
  identically on `evaluate` and on the module. `draw` against `evaluate` stays NA-16.
- §3.12 form added — rows first per phase, the whole suite green at each boundary, no new
  reserved word, and the examples untouched (they already used call kinds). The example
  module digests were re-recorded at the phase-2 boundary: the kind entry became a call with
  a number and the host table's format moved to version 2. From that boundary the bytes are
  a regression pin (NEST-10), and the regenerated differential is byte-identical.

**Traceability.** Each Requirement of the plan, to its rows:

| requirement | rows |
|-------------|------|
| a declaration can hold groups to any depth | NEST-01, 02, 13; the slot order: NEST-09 |
| a path reads one leaf; a bare group is a diagnostic | NEST-01, 05, 07 |
| `init` and `draw` take nested objects on both paths | NEST-04, 13; both backends: every scenario |
| a missing leaf, or a leaf that is not a number, throws a stable code with the path | NEST-14 (vitest; the suite cannot send one) |
| every object kind is a call; a bare kind is a diagnostic | OBJ-01, 09; the argument check: DIAG-04, KIND-03 |
| the manifest gives the number of each kind name | KIND-01; the manifest shape: vitest `kinds: calls` |
| an argument can name a `using` leaf; `$args` holds its value | OBJ-04, 05, 06, KIND-02 |
| the module and the retired crate see flat slots | NEST-10; the differential byte-identical |
| a program without a group gives the same `toWasm` bytes as before | NEST-09 (bytecode, vitest); the module digests re-pinned at the phase-2 boundary (above) |
| `draw` reads only the paths of the plan, once per frame | NEST-16 (vitest) |

**Gaps.** No new gap. GAP-04 (a wrong-typed leaf the steps cannot send) stands, and now names
NEST-14 as its vitest owner.

**Defects.** None found in the compiler, the evaluator or the module. No `@bug` scenario.

**Disagreements.** `e2e/METHODOLOGY.md` §3.9 said `$kind` is "a number for a name kind and a
string for a call kind" — fork O′'s rule, which this plan reverses. The plan wins (the
owner's decision of 2026-12-01); the bullet now states the number rule. The handbook's kind
sections and the README host contract were rewritten to the same decision in phase 2 and 3.

**Negative controls**, each red where it had to be, then restored:
NC1 — NEST-01's `y is 456` flipped to `457` ("y is 457, expected 456"); NC2 — KIND-01's two
numbers swapped (red on both assertions); NC3 — OBJ-04's `[17]` flipped to `[18]`; NC4 —
NEST-03's delta `y is 3` flipped to `4`; NC5 — one module digest perturbed (both byte-identity
tests red), then restored, and the regenerated differential checked byte-identical.

**Test-design findings.**
1. HARN-14's "number where the frame holds a string" could not survive the reversal: no frame
   value is a string any more except inside `$args`. The scenario now checks a number against
   `$args`, which is where the one string lives. Its `Fails with:` line moved with it.
2. The draw step refuses a short dynamic table (NA-04) while the init step passes a short
   using table through, so `using_missing` stays checkable from a scenario (IN-05). The
   asymmetry is the design: a draw refusal has no stable code a scenario could reach, because
   the table cannot produce one.
3. The boundary now rounds to `f32` ("write `f32` to each slot"), so the leaf-memo pin "a
   value that differs only below `f32` precision runs the leaf again" reversed: the slot is
   the `f32` value, and an indistinguishable change is no change. The pin was rewritten, not
   deleted, and its new form bounds the cache from below (it must not re-run on no change).
4. The declaration rules parse a 64-level group and a 21-segment kind argument in
   milliseconds; D12's growth is specific to nested call expressions and does not reproduce
   on its new sibling at the sizes measured.

### The rename of 2026-12-01 (`inputs-rename.md`)

**Coverage.** The §3 matrix for the two declaration forms: numbers (3.1) — no numeric edge
added or changed; IN-04 and IN-14 re-pin the `f32` edge tables through the new spellings.
Names (3.2) — reserved words are DIAG-08, which gained `dynamic` and `using` blocks (13 words
× 14 slots = 182 rows) and lost the `state`/`static`/`input` blocks, whose words are ordinary
names now (IN-17). Syntax shape (3.3) — IN-13's malformed rows and IN-16. Stage order (3.8) —
IN-18 shows the collect refusal beside the parse refusal; DIAG-22/23 hold the general order.
Result contract (3.9) — IN-19. Host input (3.6), lifecycle (3.7), values from values (3.10),
two backends (3.11) — untouched; the whole suite passes on `evaluate` and on the module.
3.12 — rows first, whole suite green, each reserved word breaking the programs that used it
as a name, examples re-pinned by the byte digests (IN-21). Size (3.5) and choice edges (3.4)
have no row: the rename adds no threshold and no comparison.

**Traceability.** `dynamic { … }` / `using { … }` declare what the old spellings declared:
IN-01..04, IN-08..18, IN-13, DIAG-08, vitest `rename: keywords`. The API spellings:
vitest `rename: api` (manifest, bytecode, both stable codes, the short-record message),
WASM-03, NA-02..04. The editor: IN-20. Byte identity: IN-21. No expected **value** in any
existing row changed — every number in the suite's edge tables held.

**Negative controls**, each red where it had to be, then restored: NC1 — IN-16's `state { a }`
demanding the ID message instead of the EOF one; NC2 — IN-17's `y is 3` flipped to `4`
("y is 3, expected 4"); NC3 — IN-18's `using` case demanding the `dynamic` message (the two
collect refusals are told apart); NC4 — IN-19's absence flipped to `k is 4` ("frame "f" has
no k"); NC5 — one fixture digest perturbed ("delta.moveby: the module bytes changed").

**Defects:** none found. **Disagreements:** `docs/03-compiler.md` §Stage-rules still carries a
"`main` has no parameters" row whose quoted message no rule emits — a stale line from an older
grammar, left as written (the code wins; the row names no live behaviour). **Test-design
finding:** `test/wasm.test.ts`'s `featureCases` harvests scenario programs by matching the
step sentence text, so a sentence rename must update the harvester in the same change — its
`replayed > 8` floor is what caught the silent zero, not a value mismatch. **Overlap (§6):**
IN-16 and vitest `rename: keywords` test the same rule through the same entry; both stay —
vitest holds the exact Langium wording, the suite holds the refusal beside its good twin.
`static_input_missing` → `using_missing` moved IN-05, IN-06, IN-12, the HARN traps' symptoms
and the WASM-03/NA citations; no row id moved.

## Numbers

| id | case | expected | covered by |
|----|------|----------|------------|
| NUM-01 | literals | decimals, rounded to `f32` | numbers.feature |
| NUM-02 | a literal above the `f32` range | **pinned**: infinity, no diagnostic | numbers.feature |
| NUM-03 | rounding at each step, and grouping | per-step `f32`, not reassociated | numbers.feature |
| NUM-04 | division by zero and invalid operations | IEEE 754 values, no error | numbers.feature |
| NUM-05 | `NaN`, infinities and overflow through arithmetic | IEEE 754 values | numbers.feature |
| NUM-06 | exponent, bare point, sign, separator | a diagnostic | numbers.feature |
| NUM-07 | `1e6` with `e6` that takes a parameter | the first-order error | numbers.feature |
| NUM-08 | `1e6` with a zero-parameter `e6` | `1 * e6`. The handbook §09 says otherwise | numbers.feature |
| NUM-09 | `-0` and `NaN` through a field read, a parameter, a `let`, `g()`, a binding, an `if` arm, a `WHEN` value, a sibling and a dotted read | unchanged (§10: bit-exact; commitment 7) | numbers.feature |
| NUM-10 | the sign of a zero sum, difference, product and quotient | IEEE 754-2019 §6.3 | numbers.feature |
| NUM-11 | a literal below half the smallest `f32`, at the smallest, at the largest, the largest doubled | `0` (or `-0`), `2^-149`, `f32` max, infinity | numbers.feature |

## Operators and implicit multiplication

| id | case | expected | covered by |
|----|------|----------|------------|
| OP-01 | each arithmetic operator, `%` now among them, with the edges of `^`: a `-0` base, `NaN ^ 0`, an infinite power, overflow | its value; where `f32::powf` (part 4) and `Math.pow` agree. Each cell measured in the retired crate 2026-11-30: the same value | operators.feature |
| OP-02 | precedence, associativity, grouping | handbook §05 | operators.feature |
| OP-03 | five comparisons below, at and above, and with `NaN` | `1` or `0` | operators.feature |
| OP-04 | `-0 == 0`, `NaN == NaN`, two values that round together | `1`, `0`, `1` | operators.feature |
| OP-05 | a chain, or an operator the language has not | a diagnostic | operators.feature |
| OP-06 | an incomplete or unbalanced expression | a parse diagnostic | operators.feature |
| OP-07 | `1 ^ NaN`, `1 ^ ±Infinity`, `-1 ^ ±Infinity` | `1` — IEEE `pow`; owner ruling 2026-11-30 (question 8 closed) | operators.feature |
| OP-08 | five comparisons of `-0` with `0`, of the infinities, and with `NaN` | IEEE 754: `-0 == 0`, `NaN` unordered | operators.feature |
| OP-09 | `^` in the retired crate at the cells of OP-07 | n/a: retired with the crate (`retire-runtime`). Measured 2026-11-30 in a scratch copy: `1.0` for each — the value the owner ruled (question 8) |
| OP-10 | `%` at the edges of its definition: each sign of `a` and of `b`, `NaN` and both infinities through either operand, `x % 0`, `-0 % 3`, `5 % Infinity`, `-5 % Infinity`, `-1e-10 % 1`, the `f32` rounding edge `16777216 % 3` | the Euclidean remainder, always in `[0, |b|)`; the edge table of `.claude/tasks/mod-pi-tau.md`, measured against `f32::rem_euclid` 2026-11-30. No trap on a zero divisor (commitment 8) | operators.feature |
| OP-11 | `%` beside every other operator | handbook §05 level 6: `7 % 4 * 2` is 6, `1 + 7 % 4` is 4, `17 % 10 % 4` is 3, `2x % 3` groups the product, `2^3 % 5` the power, `7 % 4 == 3` compares | operators.feature |
| JUX-01 | a term next to a term | their product | operators.feature |
| JUX-02 | juxtaposition against unary minus, power and division | juxtaposition binds tightest | operators.feature |
| JUX-03 | `2 -3` | a subtraction | operators.feature |
| JUX-04 | a number name next to parentheses | the first-order error | operators.feature |
| JUX-05 | a dotted read next to a number, a dotted read or parentheses | their product: a call needs a bare name (§04) | operators.feature |

## Builtins

| id | case | expected | covered by |
|----|------|----------|------------|
| BIF-01 | the exact builtins, at and across their edges, one `f32` step to each side, at the infinities and at `-0` | handbook §06; `-0` below `+0` in `max`, `min`, `clamp` by IEEE 754-2019 §9.6, the rule the D1 ruling adopted | builtins.feature |
| BIF-02 | `sqrt`, `sin`, `cos`, `exp` | the value to six decimals | builtins.feature |
| BIF-03 | arguments outside the domain, `-0` and both infinities | IEEE 754 values, no error | builtins.feature |
| BIF-04 | `NaN` into `max`, `min`, `clamp` | `NaN` (owner ruling) | builtins.feature |
| BIF-05 | `NaN` into `step`, `select` and `mix` | the comparison is false; an unchosen `NaN` arm is dropped; `mix` by its formula | builtins.feature |
| BIF-06 | `clamp` with `lo > hi` | **pinned**: `hi` | builtins.feature |
| BIF-07 | `mix` rounding of `1 - t` | per-step `f32` | builtins.feature |
| BIF-08 | one argument too few or too many, all twelve | an arity diagnostic | builtins.feature |
| BIF-09 | a function with the name of a builtin | a compile error that states the rule (owner ruling) | builtins.feature |
| BIF-10 | a dynamic input, a using input, a property, a binding, a field, an object or a parameter named like a builtin | legal; the call still reaches the builtin | builtins.feature |
| BIF-11 | a builtin read as a value in a field | unknown name. In the other positions: RD-16 | builtins.feature |

## Constants `pi` and `tau`

A bare `pi` or `tau` reads as the `f32` constant before every other name, and no declaration
may take either name (OQ1 (a), owner, 2026-11-30, `.claude/tasks/mod-pi-tau.md`).

| id | case | expected | covered by |
|----|------|----------|------------|
| CONST-01 | `pi` and `tau` as a field's value | the `f32` values `0x40490FDB` and `0x40C90FDB` | numbers.feature |
| CONST-02 | `2 * pi` beside `tau` in one frame, and `2pi` beside `2 * pi` | the same bits: a product by 2 is exact; the same bytecode | numbers.feature |
| CONST-03 | the bytecode of a bare constant | one `Push`, no call, no second function | n/a: bytecode shape is vitest's. `test/compile.test.ts`, `constants` |
| CONST-04 | `pi` or `tau` in each of the eight declaration slots, one site per program | one diagnostic that names the slot and states the rule | diagnostics.feature |
| CONST-05 | `pi(…)` and `tau()` | a diagnostic that states the first-order rule | diagnostics.feature |
| CONST-06 | names beside the constants: `pin`, `pi_2`, `PI`, `TAU`, `tau_x` | ordinary names: the constant wins only for the exact lower-case spelling | numbers.feature |
| CONST-07 | a name a JavaScript object inherits in a declaring slot, read bare | ordinary: the constant table is own-key, as BIF-10 is for builtins | numbers.feature |
| CONST-08 | a constant in a `let` body, a branch arm, a function body, an object property, a `WHEN` value, a call argument | the constant's value in each position | numbers.feature |
| DOC-01 | every `%` and constant example in `docs/02-language.md` and `docs/08-recipes.md` compiles | compiles; four blocks, three in the handbook and the recipe's program | n/a: no sentence reads a doc file. `test/compile.test.ts`, `docs` |

### How the remainder and constant rows were derived

By `METHODOLOGY.md` §1→§7, on 2026-11-30, for `.claude/tasks/mod-pi-tau.md`, built on the
owner's executive order (R8, standing deferral). Values came from the plan's edge table — each
cell measured against `f32::rem_euclid`, and a sample re-derived for the pinned pairs — from
handbook §04–§05, from `CLAUDE.md` §10, and, for `examples/oscillate.moveby`, from an oracle
outside the compiler: the source formula step by step, `Math.fround` at every operation. No
expected value was copied from a run of the code under test.

**Coverage.** The §3 matrix, over every surface the plan touched — the grammar, the compiler,
both proofs, both evaluators, the example:

- §3.1 numbers: OP-01, OP-10 — `0` and `-0` apart, `NaN` and both infinities through either
  operand, the `f32` rounding edge `16777216 % 3`, overflow `10000000000 % 3`, underflow
  `-1e-10 % 1`.
- §3.2 names: CONST-04 (each reserved name at each slot), CONST-05 (the call), CONST-06
  (near-names), CONST-07 (the inherited names — the new `CONSTANTS` table is own-key).
- §3.3 syntax: OP-06 gained `%` rows. `%` takes no new word, so no DIAG-08 row changes.
- §3.4 edges: OP-10. The fold's edges are the wave's: EX-07 stands at a zero crossing, the peak
  and the trough, with the phase carrying half the crossings below zero.
- §3.5 size: no new nesting form. `%` is binary like `/`; a constant takes no operand.
- §3.6 host input: none of its own; `time` is IN-01 and IN-04's class.
- §3.7 lifecycle: no cache and no state added; PURE-01..04 cover the class.
- §3.8 stage order: the constant check joins collect (CONST-04's last row, DIAG-24's rule) and
  resolve (CONST-05, ahead of the first-order reports). No new stage pair.
- §3.9 result contract: no new frame key; OUT-05 covers what stays absent.
- §3.10 and §3.11: CONST-08 reads the constants in every expression position; `2 * pi`, `tau`
  and `2pi` agree (CONST-02); the two evaluators meet in the regenerated differential
  (`examples/oscillate.moveby`, 401 samples over `[-10, 10]`, both leaves).
- §3.12: rows and scenarios were written together, phase by phase — the plan orders the
  behaviour cases inside each phase's build, not ahead of it. The whole suite ran green at every
  gate. The one scenario the requirement turned red (`5 % 2` in OP-05) was fixed by removing the
  row, not tagged `@bug`. `%` reserves no word; `pi` and `tau` reserve theirs, and no program in
  the tree used them as names — phase 2's gate was green with no other change.

**Traceability to the plan's Requirements** (`.claude/tasks/mod-pi-tau.md`).

| requirement | rows |
|-------------|------|
| `a % b` parses at the level of `*` and `/`, left to right | OP-01, OP-11 |
| `a % b` gives the Euclidean remainder, with the edge values | OP-10, EX-07 |
| the retired crate and TS give the same bits on every pinned pair | n/a: the suite did not reach the crate. The pairs are pinned in `test/compile.test.ts` (`operators: remainder`), and the regenerated differential sweeps the example (NA-06) |
| `pi` and `tau` read as `0x40490FDB` and `0x40C90FDB` | CONST-01, CONST-02 |
| each of the eight declaration sites rejects the names, with the rule | CONST-04 |
| `examples/oscillate.moveby` holds both oscillators, and the differential sweeps them | EX-07, EX-08, EX-09 |
| Proof B unchanged | n/a: the diff of the retired crate's `verify.rs` showed one line, in Proof A's binary group |
| no dependency, no allocation | n/a: the retired crate's manifest and evaluator arrays untouched |
| `npm run check` green at every phase | each phase's gate; the final gate in the change notes |

**Gaps.** None new. INT-26, INT-45 and GAP-01..05 stand as they were.

**Defects.** None found by this walk. The probes were oracle computations and negative controls,
not faults in the tree.

**Disagreements.** None. The handbook, the plan and the code agree on every edge cell, including
`-1e-10 % 1` giving `1`, where the documentation of `rem_euclid` and the fix branch agree by construction.

**Negative controls**, each put into `src/` or the tests and then reverted. `git status src/ test/`
was clean after the last.

| fault | red |
|-------|-----|
| the fix branch dropped from the TS `Mod` arm — a truncated remainder | OP-10, four rows: `-1 % 3` gave −1, `-1 % -3` gave −1, `-5 % Infinity` gave −5, `-1e-10 % 1` gave −1e-10; and EX-07 at time 0: `bobber.y is -6, expected 2` — the escaped amplitude the plan describes |
| `tau` poisoned to `pi`'s value | EX-09 (four rows), CONST-01 (the `tau` row), CONST-02 (`turn`) |
| the parameter-site check removed | CONST-04's `let f tau = tau` row, alone |
| one pinned bit off in `test/compile.test.ts` | `% matches the pinned Rust rem_euclid bits` |

**Test-design findings.**

1. The first EX-08 draft put the step keyword in a value column. An outline substitutes one
   step, so it split into EX-08 (`is`, the exact zeros) and EX-09 (`is about`) — the file's own
   EX-01/EX-02 pattern.
2. The vitest docs gate first guessed a floor of five example blocks; the true count is four.
   It now asserts the count, as `every interpolate example` does.

**Faults seen in the tree, not caused by this change.** The README's Status counts (142
front-end tests, 39 runtime) were already stale before this change; this walk leaves them. The
§08 note in `docs/04-bytecode.md` cited `verify.rs:206-330` and `evaluate.ts:47-157`, already
looser than the code before this change; the citations this change made wrong are corrected.

## Branches

| id | case | expected | covered by |
|----|------|----------|------------|
| BR-01 | the condition value | only `0` and `-0` take `else` | branches.feature |
| BR-02 | a chain at each edge, one `f32` step to each side, at the infinities and `NaN` | one arm | branches.feature |
| BR-03 | a branch in a condition, an operand, an argument, an arm, a binding | its value | branches.feature |
| BR-04 | branches between operands, taken and not | the operands stay in order | branches.feature |
| BR-05 | a missing or extra part, or a bare `if` as an operand | a parse diagnostic | branches.feature |
| BR-06 | a branchless blend `mix(a, b, step(edge, s))` beside `if s < edge then a else b`, below, at and above the edge, with values that are not exact in `f32` | the same value from each: `step` gives exactly `0` or `1`, and `mix` at those is `1·a + 0·b` or `0·a + 1·b`, exact in `f32` (handbook §06 `step`, `mix`; the test map of `retire-runtime`) | branches.feature |

## Interpolate

| id | case | expected | covered by |
|----|------|----------|------------|
| INT-01 | below, at, inside, at and above the input range | `c` before `a`, `d` after `b`, the `f32` line between | interpolate.feature |
| INT-02 | a reversed input range, a reversed output range, at each end and one `f32` step to each side | runs backward, runs down; `c` at and beyond `a`, `d` at and beyond `b` | interpolate.feature |
| INT-03 | `a == b` | `c` before `a`, `d` from `a` onward | interpolate.feature |
| INT-04 | the infinities and `NaN` as the input, for every curve | an end value at each infinity. **pinned**: `NaN` gives `d` | interpolate.feature |
| INT-05 | the right edge | reaches as far as it can; parentheses end the form | interpolate.feature |
| INT-06 | an input and bounds that read a sibling, another object and a `let` | the value | interpolate.feature |
| INT-07 | an `interpolate` inside each of the five operands of another, and a spring inside a spring | the outer values stand | interpolate.feature |
| INT-08 | in a `WHEN` condition and value | applies like any expression | interpolate.feature |
| INT-09 | `interpolate` in each name slot of the grammar | a parse error | interpolate.feature |
| INT-10 | each spring preset inside the range | the stretched closed form | interpolate.feature |
| INT-11 | each curve at and outside the ends of the range | exactly `c`, exactly `d` | interpolate.feature |
| INT-12 | `wobbly` at its peak, and 0.02 to each side | 20.79% of the move past `d`, lower on both sides | interpolate.feature |
| INT-13 | `[linear]` beside no curve | the same values | interpolate.feature |
| INT-14 | an unknown curve: a near spelling, another case, a builtin, a name an object inherits, the helper's name without `$` | a diagnostic that names the curve and lists the five curves | interpolate.feature |
| INT-15 | a curve name, a name that starts like `interpolate` or is its other case, as an ordinary name | legal | interpolate.feature |
| INT-16 | an operator after the curve clause | a parse error | interpolate.feature |
| INT-17 | `NaN` and infinite bounds and ends, a `-0` end on either side | the end rule's value; where it is silent, the IEEE 754 value of the lowering; no error | interpolate.feature |
| INT-18 | two bounds that round to one `f32` value | the step of INT-03 | interpolate.feature |
| INT-19 | a part missing or out of place, a split or extra token, a string bound, an unparenthesised form in a slot, an unterminated comment | a parse error | interpolate.feature |
| INT-20 | one curve at two inputs in one frame, a frame drawn twice | two values, equal frames | interpolate.feature |
| INT-21 | a read cycle through each operand, a sibling, a dotted read, two outputs, a `WHEN`, a function | the recursion diagnostic | interpolate.feature |
| INT-22 | an unknown curve beside a second fault; a duplicate beside a cycle or a parse error | parse, then duplicates, then the cycle report first; name, arity and first-order faults report with the curve | interpolate.feature |
| INT-23 | a bound that reads an overridden output; readers before and after the source | the override, one value for each reader | interpolate.feature |
| INT-24 | each spring just before `b` | at most 0.01% of the move left | interpolate.feature |
| INT-25 | a curve helper or a frame slot in the frame | absent: the frame equals one whose outputs are the same numbers | interpolate.feature |
| INT-26 | more frame slots or call depth than the verifier allows | n/a: the verifier has no size limit (`retire-runtime` OQ6), so `compile`, the verifier and `evaluate` accept it. The module's own bound is the depth bound, WASM-04 |
| INT-27 | a curve clause that is not one name: a number, a dotted name, a list, two clauses, a call, an expression, a character outside `ID` | a parse or lexer diagnostic | interpolate.feature |
| INT-28 | each reserved word as the curve | a parse diagnostic | interpolate.feature |
| INT-29 | a curve clause beside a program name of the same spelling | the clause names the curve, the name keeps its value; a declared `wobly` is still no curve | interpolate.feature |
| INT-30 | every curve in one program | each gives its own value | interpolate.feature |
| INT-31 | an `interpolate` in a function whose parameters come in another order than the operands | the parameters' values | interpolate.feature |
| INT-32 | in a call argument, the three parts of `if`, both parts of `let … in`, a function body | its value | interpolate.feature |
| INT-33 | operands that read a local, a sibling, a dynamic input, a using input, a `let`, a builtin call and a dotted name; a bare name in a `WHEN` | handbook §07: the sibling wins in the block, the top level in the `WHEN` | interpolate.feature |
| INT-34 | a chain and a diamond of reads through `interpolate`, a reader before its source | the values | interpolate.feature |
| INT-35 | the line and `u` at values that round | per-step `f32` in the lowering's order, not `mix` and not one rounding | interpolate.feature |
| INT-36 | a range or a move longer than the `f32` range | IEEE 754 values: `c` inside, `d` at `b`, infinity on the line | interpolate.feature |
| INT-37 | `interpolate` 20 and 200 deep, and the compile after it | compiles, never throws, gives the value; the next program is unaffected | interpolate.feature |
| INT-38 | ten `interpolate` side by side in one output | the value | interpolate.feature |
| INT-39 | a compile after a refused `interpolate` program | not affected | interpolate.feature |
| INT-40 | an empty range at zero, with either sign on each end except `+0..-0` | the step of INT-03 | interpolate.feature |
| INT-41 | an empty range from `+0` to `-0`, also `k..-k` at `k = 0` | the step of INT-03: `c` before `a`, `d` after | interpolate.feature |
| INT-42 | infinite bounds, at and outside the ends, and inside an infinite range | the end value; inside, the value of the lowering | interpolate.feature |
| INT-43 | an input at the infinite `a` of a range that is not empty; `+Infinity..+Infinity` at a finite input | `c` | interpolate.feature |
| INT-44 | comments and line breaks between the form's tokens | ignored; a line comment can hide the curve clause | interpolate.feature |
| INT-45 | `wobbly`, `stiff` and `noWobble` in the retired crate | n/a: retired with the crate (`retire-runtime`). The module runs every curve that a scenario of `interpolate.feature` names |
| INT-46 | a curve helper in the manifest | n/a: no sentence reads the manifest. `test/compile.test.ts`, `interpolate: curves` |

### How the Interpolate rows were derived

By `METHODOLOGY.md`, on 2026-11-30. The values come from handbook §04, §05 and §07, from the
plan's Requirements (`.claude/tasks/interpolate.md`), and from `CLAUDE.md` §10. An oracle outside
the compiler computed them: the lowering with `Math.fround` at each step, and the closed form in
`f64`. A probe only chose the cells.

**One rule decides between the handbook's two statements of the form.** The handbook gives a
rule (exactly `c` at and before `a`, exactly `d` at and after `b`, and a step when `a == b`). It
also gives the lowering that implements the rule. Where the rule speaks, the rule gives the
expected value. Where the rule is silent (a `NaN` bound, the inside of an infinite range), the
lowering gives it. D13 and D14 were the cells where the two disagreed; the compiler now tests
the rule before it lowers (repaired 2026-11-30, owner order), and the two agree everywhere.

**Form card.**

| part | `interpolate x: a..b -> c..d [curve]` |
|------|---------------------------------------|
| grammar | `Interpolate`, between `LetIn` and `IfElse`. Five `Additive` operands and an optional `'[' ID ']'`. It rejects a missing part, a comparison, `if`, `let` or `interpolate` in an operand with no parentheses, anything after `]`, and a curve that is not one `ID` |
| meaning | handbook §04 |
| lowering | resolve takes six fresh frame slots and checks the curve. Emit stores the five operands in reading order, then `u`, then two nested branches, and one `Call` of `$spring_<curve>` on a spring |
| result | one number under the output's name. No key for a helper or a slot |
| diagnostics | `unknown curve`; parse and lexer errors; the cycle, name, arity and first-order faults of an operand |
| reserved | `interpolate`. The tokens `:` `..` `->` `[` `]` are new. Outside a string or a comment, each one was a parse error before, so no old program breaks |

**Stage pairs** (§3.8). Parse before collect, collect before acyclic, acyclic before resolve:
INT-22. Resolve and check report together: INT-22. Emit, link and draw have no user fault. The
form adds no init fault: a using input in a bound is read like any other (IN-05).

**Lifecycle** (§2.3, §3.7). A refused compile, a parse error and a lexer error leave the next
compile unaffected: INT-39. So does a compile on the deep-stack path: INT-37. No probe made the
compiler throw. GAP-02 keeps that class. A draw stores all six slots before it reads one, and
each leaf call has a fresh frame, so no value crosses frames: INT-20, PURE-01..04. The helper takes
an argument, so the zero-argument cache never holds it: INT-20.

**Name resolution** (§2.4). The form resolves each operand in the scope it sits in. These cells
have a case: sibling, dotted read and `let` (INT-06); local, sibling over field, state, static,
builtin call and the `WHEN` top level (INT-33); parameters (INT-31); field (INT-23); unknown
(INT-22). The other cells hold the general rows RD-01..10, WHEN-06, FN-04 and BIF-11. A curve is
not a name read: INT-29.

**Matrix cells with no case of their own.**

- §3.1 underflow: a state value that underflows is IN-04. The form rounds nothing before `u`.
- §3.4 "only one arm runs": a pure arm cannot show whether it ran. The emitted shape is a vitest
  concern.
- §3.5 time: measured in a cold process, linear in depth and width (INT-37). A width of 1000 forms
  is 6000 slots in 198 ms, but it is past the runtime's 64 slots: INT-26.
- §3.6 host input: the form takes none of its own.
- §3.11: `[linear]` and no curve agree (INT-13). The differential harness compares the evaluators
  for one linear form and `gentle` (EX-06). The other three curves are INT-45.
- §3.12: no scenario outside `interpolate.feature` changed, and all of them still pass. Inside
  it, INT-09 and INT-21 now give each row its own good twin, and INT-15 reads more names (its
  value went from 31 to 1023). INT-19's `[if]` row moved to INT-28, which holds every reserved
  word. The suite now runs 818 scenarios that must pass.

**Traceability to the plan's Requirements.**

| requirement | rows |
|-------------|------|
| parses in every expression position | INT-05, INT-06, INT-08, INT-32, INT-44 |
| exactly `c` at and before `a`, exactly `d` at and after `b`, every curve | INT-01, INT-02, INT-04, INT-11, INT-42, INT-43 |
| `a == b` is a step, in both evaluators | INT-03, INT-18, INT-40, INT-41 |
| each curve matches its stretched closed form | INT-10, INT-12, INT-30 |
| within 0.01% of the move just before `b` | INT-24 |
| a nested form leaves the outer values | INT-07 |
| an unknown curve is a diagnostic that names the curves | INT-14, INT-27, INT-28 |
| a curve name stays a legal name | INT-15, INT-29 |
| the retired crate's sources do not change | n/a: their diff, then empty |
| one helper per curve used | n/a: vitest `two uses of one curve emit one helper` |
| no helper in the result or the manifest | INT-25, INT-46 |
| the differential covers one linear and one spring form | EX-06, and the differential harness, now retired. INT-45 for the rest |

**Overlap with vitest** (§6). Both copies stay. The plan's phase gates name the vitest blocks
`interpolate: linear` and `interpolate: curves`, so a removal would empty a gate, and that is the
owner's call. Vitest alone checks the bytecode: the frame size, the order of the helpers, `[linear]`
bytecode equal to no curve, and exactly one diagnostic. One assertion was in vitest only, and is
now here too: the two sides of the `wobbly` peak (INT-12).

**Negative controls**, each in `src/compile.ts`, each reverted. `git diff src/` was empty after.

| fault | red |
|-------|-----|
| every form's slots start at 0 | INT-07 (both scenarios), INT-31 (three rows) |
| each helper gets the next curve's body | INT-07 spring in spring, INT-30. Before this change, nothing caught it: vitest 142 of 142 and the 91 old scenarios were green |
| `fpDelta` six slots short | INT-07 spring in spring. Vitest also catches it |
| the line written as `Mix` | INT-01, INT-02, INT-35, INT-36, INT-40 |

D13 and D14 were repaired 2026-11-30 on the owner's order; their 8 scenarios pass and carry no
`@bug` tag. The rule now runs before the lowering (`src/compile.ts`, `emitInterpolate`).

**Test-design findings.** Before this change, each spring program used one curve, so a helper
wired to the wrong body passed everything (INT-30 fixes it). INT-17's comment named the lowering
as the source of every value, and it now defers to the rule. INT-09 and INT-21 shared one good
twin across their rows, and now each row has its own.

**Faults seen in the tree.** `e2e/cucumber.mjs` lost `not @bug` from its tag filter in `ecca4c7`,
in the same commit as a reformat. A `@bug` scenario then turned `test:e2e` red, against
`CLAUDE.md` §10. This change restores the filter.

## Bindings and functions

| id | case | expected | covered by |
|----|------|----------|------------|
| LET-01 | binding, reuse, nesting, shadowing, a value that reads the outer name | the value | bindings.feature |
| LET-02 | a read after a binding's body | the outer value | bindings.feature |
| LET-03 | a bound name after its body | unknown name | bindings.feature |
| LET-04 | a binding named in another output | unknown name | bindings.feature |
| LET-05 | a binding with a part missing, two names, a list, or as a bare operand | a parse diagnostic | bindings.feature |
| FN-01 | arguments by position, nested calls, calls from bodies with locals | the value | bindings.feature |
| FN-02 | a parameter with the name of an input or output | the parameter wins | bindings.feature |
| FN-03 | a body that reads inputs and outputs | their values | bindings.feature |
| FN-04 | a function mentioned without a call | the first-order error | bindings.feature |
| FN-05 | a call of something that is not a function, also a target's property in a `WHEN` | a diagnostic that names what it is | bindings.feature |
| FN-06 | a user call with a wrong argument count | an arity diagnostic | bindings.feature |
| FN-07 | a function named like an object built-in | callable | bindings.feature |
| FN-08 | a call of an undeclared object built-in name | unknown function | bindings.feature |
| FN-09 | a zero-parameter one read by name | its value | bindings.feature |
| FN-10 | a lambda or a curried form | a parse diagnostic | bindings.feature |
| FN-11 | a declaration with a part missing, a number for a name or a parameter, no `let` | a parse diagnostic | bindings.feature |

## Diagnostics

| id | case | expected | covered by |
|----|------|----------|------------|
| DIAG-01 | no output | a diagnostic | diagnostics.feature |
| DIAG-02 | each duplicate declaration | a diagnostic that names it | diagnostics.feature |
| DIAG-03 | one name in two top-level declarations, each pair | the one-namespace diagnostic, with its rule | diagnostics.feature |
| DIAG-04 | a kind argument that names no `using` leaf: nothing by that path, a dynamic input, a `let`, an output | a diagnostic that states the rule, with `file:line` | diagnostics.feature |
| DIAG-05 | a call-kind argument that is no literal: an expression, a stray comma, a call | a parse diagnostic. An empty argument list is legal (KIND-02), and a bare path is a legal shape — its leaf is checked at DIAG-04 | diagnostics.feature |
| DIAG-06 | an unterminated string, an escaped quote, two kinds of quote | a lexer diagnostic | diagnostics.feature |
| DIAG-07 | a malformed object: no kind, no `=`, no name, a property with no value, a dotted property, no block, no close | a parse diagnostic | diagnostics.feature |
| DIAG-08 | each reserved word in each of the fourteen name slots | a parse diagnostic. `interpolate`: INT-09 | diagnostics.feature |
| DIAG-09 | a name outside the `ID` terminal, in each declaring slot | a lexer or parse diagnostic | diagnostics.feature |
| DIAG-10 | a property named `$kind` or `$args` | a lexer diagnostic | diagnostics.feature |
| DIAG-11 | an unknown name, property or object; a dotted read of a field, input or function; a property's bare name outside its block | a diagnostic that names it | diagnostics.feature |
| DIAG-12 | two unknown names | both reported | diagnostics.feature |
| DIAG-13 | each shape of recursion, through functions, fields, properties, `WHEN` | a diagnostic that names the cycle and the rule | diagnostics.feature |
| DIAG-14 | a diamond of reads | compiles | diagnostics.feature |
| DIAG-15 | a duplicate and an unknown name together | the duplicate is reported | diagnostics.feature |
| DIAG-16 | a call of an imported name | the function's value (`modules.md`, Decision) | diagnostics.feature |
| DIAG-17 | an unused import of functions its file declares | no effect | diagnostics.feature |
| DIAG-18 | comments and white space between tokens | ignored | diagnostics.feature |
| DIAG-19 | an unterminated block comment | a parse diagnostic | diagnostics.feature |
| DIAG-20 | a field with a part missing, doubled or extra | a parse diagnostic | diagnostics.feature |
| DIAG-21 | an import with an empty list, no `from`, no string, a trailing comma | a parse diagnostic | diagnostics.feature |
| DIAG-22 | a parse or lexer error beside a semantic fault; a lexer error beside a parse error | the syntax error; both syntax errors | diagnostics.feature |
| DIAG-23 | one fault of each of two stages, where the earlier one stops: collect before the cycle, the cycle before resolve | the earlier stage's message | diagnostics.feature |
| DIAG-24 | two faults of one stage: collect, or resolve with check | both reported | diagnostics.feature |

## Purity, examples and limits

| id | case | expected | covered by |
|----|------|----------|------------|
| PURE-01 | the same state again, after other frames | the same frame | purity.feature |
| PURE-02 | an earlier frame after a later draw | unchanged | purity.feature |
| PURE-03 | a second init with the same values | the same frame | purity.feature |
| PURE-04 | a second compile | the same frame | purity.feature |
| PURE-05 | a compile after a refused program | not affected | purity.feature |
| PURE-06 | a zero-argument value remembered in one frame, read in the next frame | the next frame's own value | purity.feature |
| PURE-07 | a zero-argument value remembered by one instance, read after a second init | the second instance's own value | purity.feature |
| PURE-08 | an overridden output read by two readers, in frames that select each arm | each frame's own arm | purity.feature |
| EX-01 | `ramp`, arms of plain arithmetic, both sides of a breakpoint | the source formula | examples.feature |
| EX-02 | `ramp`, the cosine arm | the source formula | examples.feature |
| EX-03 | `projectile`, before, at the ends and after | `2` | examples.feature |
| EX-04 | `projectile`, on the arc | the source formula | examples.feature |
| EX-05 | `scene`, both objects and the read between them | the source formula | examples.feature |
| EX-06 | `interpolate`, before, inside and after both ranges | the source formula | examples.feature |
| EX-07 | `oscillate`, a triangle oscillator through the `%` fold, at a negative and a positive time | the source formula, from the oracle outside the compiler; the amplitude holds where the truncated fold would leave it | examples.feature |
| EX-08 | `oscillate`, the sine's exact zeros, one through `-0` | `is`, from the oracle: time −1 gives `-0` (the fold leaves `m = -0`), time 7 gives `0` | examples.feature |
| EX-09 | `oscillate`, the sine on its arms, a transcendental on each | `is about`, from the oracle with `Math.fround` at every step: `amp · sin(tau · u)` | examples.feature |
| EX-10 | `delta`, two blocks in dependency order, a walker's clock | the source formula over a frame sequence: `clock` is `time - 2` from its rise, `walk` is `time - 4` from its own | examples.feature |
| LIM-01 | a chain of twenty-one functions | runs | limits.feature |
| LIM-02 | a read fan-out of sixteen levels | runs | limits.feature |
| LIM-03 | a read fan-out of twenty levels | runs, in one pass per level | limits.feature |
| LIM-04 | parentheses twenty deep | compiles | limits.feature |
| LIM-05 | parentheses two hundred deep | compiles, and never throws | limits.feature |
| LIM-06 | a call fan-out through a function with an argument, 4 wide and 9 deep, inside every verifier ceiling | `262144` (commitment 8) | limits.feature |
| LIM-07 | an `if` chain, a `let … in` chain, unary minus, `^`, a `WHEN` condition, each 200 deep; and the compile after it | compiles, never throws, gives the value; the next program is unaffected | limits.feature |
| LIM-08 | 2000 terms in a sum and in a product; 100 fields, 100 properties, 100 `WHEN` blocks on one target | the value | limits.feature |

### How the rows of the other areas were derived

By `METHODOLOGY.md`, on 2026-11-30, for every feature file but `interpolate.feature`. That file
was walked the same day; its own section above holds its tables. The values come from handbook
§02–§09, from `CLAUDE.md` §10, from the owner rulings on the board, and from IEEE 754-2019 where a
row names it. A probe in a scratch process chose the cells. No expected value was copied from a
run.

**Coverage.** Every area gained rows, except two. `examples.feature`: no form changed and no
example was added, so §3.12 does not apply, and INT-45 stays the one open example gap.
`harness.feature`: no step and no helper was added, so no harness rule is new.

| area | new rows | extended rows |
|------|----------|---------------|
| outputs and objects | OUT-12, OUT-13, OBJ-08..12 | — |
| reads | RD-11..17 | DIAG-11 |
| `WHEN` | WHEN-15, WHEN-16 | WHEN-01, 03, 08, 11, 12, 14, FN-05 |
| inputs | IN-14, IN-15 | IN-04, IN-13 |
| numbers | NUM-09..11 | NUM-06 (twin) |
| operators | OP-07, OP-08, OP-09, JUX-05 | OP-01, OP-05, OP-06 (twins) |
| builtins | — | BIF-01, 03, 05, 09, 10, 11 |
| branches and bindings | LET-05, FN-11 | BR-01, BR-02, BR-05, FN-10 (twin) |
| diagnostics | DIAG-20..24 | DIAG-03..09, DIAG-13, DIAG-19 |
| purity and limits | PURE-06..08, LIM-06..08 | LIM-03 (comment) |

**Form card** (§2.1), one line per form. The handbook section holds the meaning.

| form | grammar rejects | diagnostics | result |
|------|-----------------|-------------|--------|
| `dynamic`, `using` | IN-13, DIAG-08, DIAG-09 | DIAG-02, DIAG-03 | absent: OUT-05, OUT-12 |
| `out field` | DIAG-20, DIAG-08 | DIAG-01..03 | OUT-01, 02, 08..11 |
| `object` and its kind | DIAG-05..07, DIAG-10 | DIAG-02..04, OBJ-09 | OUT-03, 04, 13, OBJ-01..12 |
| `let` | FN-10, FN-11 | DIAG-02, BIF-09, FN-04..06 | absent: OUT-05 |
| `let … in` | LET-05 | LET-03, LET-04 | LET-01, 02, RD-17 |
| `if` | BR-05 | — | BR-01..04 |
| `WHEN` | WHEN-14 | WHEN-11..13 | WHEN-01..10, 15, 16 |
| `import` | DIAG-21 | DIAG-16 | DIAG-17 |
| call, dotted read, juxtaposition | OP-06 | FN-05, FN-06, DIAG-11 | FN-01, RD-03, JUX-01..05 |

No form is new, so no word is newly reserved (§3.12).

**Stage pairs** (§3.8). Parse beside collect, and lexer beside parse: DIAG-22. Collect beside
the cycle, and the cycle beside resolve: DIAG-23. Two faults of collect, and of resolve with
check: DIAG-24 and DIAG-12. Emit and link have no user fault. Init beside draw: IN-05..07, IN-15.
Draw has no fault a legal program can reach (D15's ceiling is gone).

**Lifecycle** (§2.3). The harness refuses a step out of order (HARN-01, 02, 05), so those cells
are its rows.

| state ↓ · action → | compile | init | draw | compile again | init again |
|--------------------|---------|------|------|---------------|------------|
| compile refused | PURE-05, DIAG-01 twins | HARN-02 | HARN-02 | PURE-05, INT-39 | HARN-02 |
| compiled | — | IN-01..07 | HARN-01 | PURE-04 | IN-09, PURE-03 |
| init refused | — | IN-15 | HARN-02 | — | IN-15 |
| initialised | — | — | every frame | PURE-04 | IN-09, PURE-07 |
| after a compiler throw | GAP-02 (D10) | — | — | GAP-02 | — |

The per-frame cache (§3.7): PURE-06 (a second frame), PURE-07 (a second instance), PURE-08 (a
`WHEN` arm that another state selects), LIM-03 (the size where it matters).

**Name resolution** (§2.4). The rows are where a bare read sits. Each cell names its row.

| read in ↓ · name is → | local | sibling | state | static | field | `let` 0 | `let` n | object | builtin | unknown |
|-----------------------|-------|---------|-------|--------|-------|---------|---------|--------|---------|---------|
| an object block | RD-08 | RD-02 | PURE-01 | BIF-10 | RD-10 | RD-06 | RD-16 | RD-16 | RD-16 | DIAG-11 |
| a `WHEN` | WHEN-09 | WHEN-06, 13 | WHEN-01 | WHEN-15 | WHEN-15 | WHEN-06 | RD-16 | RD-16 | RD-16 | WHEN-13 |
| a `let` body | FN-01 | RD-07 | FN-03 | FN-03 | FN-03 | LIM-01 | RD-16 | RD-16 | RD-16 | DIAG-11 |
| a field | LET-01 | DIAG-11 | IN-01 | IN-03 | RD-01 | RD-01 | FN-04 | DIAG-11 | BIF-11 | DIAG-11 |

A `let … in` body reads as the position it sits in, plus its binding (§04): LET-01, LET-02,
LET-03, RD-08, RD-17. So it has no row of its own.

Two declarations that compete: sibling over field and `let` (RD-04), over state and static
(RD-05), over another object's name (RD-14); local over sibling and inputs (RD-08), over field,
`let` and object (RD-17), over the function's own name (RD-13). The call form `name(…)`: a call
always names a function (RD-06, RD-12, RD-13), else the message names what the name is (FN-05).
The dotted form: in every scope (RD-03, RD-09, WHEN-07, RD-14), and a dotted read of what is no
object (DIAG-11). The inherited names (§3.2), table by table: outputs OUT-07..10, objects OUT-13,
kinds OBJ-08, OBJ-09, properties OUT-10, RD-15, WHEN targets WHEN-11, WHEN-16, state and static
IN-10..12, functions FN-07..09, parameters and bindings RD-15, builtins FN-08, curves INT-14.

**Matrix cells with no case of their own.**

- §3.1: `NaN` and the infinities cannot be written as a literal, so they enter through the state
  (NUM-05, NUM-09). `-0` cannot be a kind argument: `cell(-0)` does not parse (DIAG-05).
- §3.2: every reserved word in every name slot is DIAG-08, 182 rows. A name that starts like a
  keyword was probed in the field slot only (OUT-11): the lexer treats every slot alike, and
  DIAG-08 shows that it does for keywords.
- §3.5: only nested calls grew faster than linear (GAP-03, D12). Measured in a cold process,
  one run per point: an `if` chain 33 ms at depth 20, 43 ms at 100, 614 ms at 1000; `let … in`,
  unary minus and `^` 32–46 ms at 200, 273–460 ms at 1000, 0.4–1.5 s at 3000. The step past
  depth 200 includes the deep-stack path. Juxtaposed groups, an `if` as a condition, a `let` as
  a value, `-(…)` and `o.v(…)` stayed flat, 25–33 ms, from depth 6 to 12. Parentheses in a `WHEN`
  were measured at depth 200 only: 290 ms.
- §3.6: an extra, a missing and a wrong-type host value are NA-03, NA-04 and GAP-04.
- §3.11: the differential harness has no example with `^` at the cells of OP-07 (OP-09). The gap
  hid D16; the disagreement is closed by the owner's ruling, so it hides nothing now.

**Negative controls**, each a fault put into `src/` and then reverted. `git status src/` was
empty after the last one.

| fault | red |
|-------|-----|
| the zero-argument cache kept per program, so it outlives one draw | PURE-06, PURE-07, PURE-08, the new WHEN-08 scenario. Nothing else: before this change, no row caught it |
| a call reaches a local or a sibling before the function | RD-12 (five scenarios), RD-13, RD-17, RD-06 |
| collect does not stop after its faults | DIAG-23 (two rows), INT-22. DIAG-15 stays green |
| the builtin table read through the prototype | FN-07, FN-08 |
| a `WHEN` property target accepted when an empty object inherits it | WHEN-11 (`o.constructor`, `o.__proto__`) |
| `^` with the `f32::powf` special cases | OP-07 (five rows); OP-01 stays green, as its source says |
| the step ceiling a thousand times higher | `test:expected-failures`: LIM-06 passed, so the run went red |

**Test-design findings.**

1. Before this change, no scenario caught a cache that outlives a draw. PURE-01 draws the second
   state where a `WHEN` masks the cached read. PURE-06..08 now read a cached value in the frame
   after the one that filled it.
2. DIAG-15 cannot fail on its title: with no stop after collect, the duplicate still reports.
   The stop was proven by INT-22 alone. DIAG-23 now proves it for every pair.
3. Fourteen outlines and scenarios matched only `Expecting` or `unexpected character`, with no
   good twin, so a typo in a row passed for the wrong reason: DIAG-05..10, DIAG-19, OP-05,
   OP-06, FN-10, NUM-06, BR-05, IN-13, WHEN-14. Each now compiles a twin first. During this walk
   the DIAG-09 twin caught such a typo in its own `WHEN` row.
4. DIAG-03, DIAG-04, DIAG-13 and BIF-09 matched a part of the message that states no rule. BIF-09
   matched the word `builtin`. Each now also matches the rule (§3.9).
5. LIM-03's comment said that the step ceiling never fires on a legal program. LIM-06 shows that
   it does. The comment now names LIM-06.
6. BIF-01 asserted `max(-0, 0)` and `min(0, -0)` with no source. The source is IEEE 754-2019
   §9.6, where `-0` is below `+0`: the D1 ruling chose that standard's `maximum`
   (`.claude/tasks/wasm-backend.md`). Measured 2026-11-30: the retired crate gave the same four values.

**Traceability to the Requirements of `state-to-outputs`** (`.claude/tasks/state-to-outputs.md`,
the plan that added outputs, objects, using inputs, reads and `WHEN`). No Requirement and no
folded answer settles a pinned row: none speaks of a backslash (OBJ-03), a doubled target
(WHEN-05), a literal above the range (NUM-02, OBJ-12) or `clamp` with `lo > hi` (BIF-06). Its
Decision says that a kind number is rounded to `f32`: OBJ-01, OBJ-11. No row contradicts a
Requirement.

| requirement | rows |
|-------------|------|
| one record per frame: fields at the top level, objects as records | OUT-01..05, OUT-12 |
| `init` throws `using_missing`, with the path | IN-05..07, IN-12; the path: NA-02 |
| a bare read of a using input, a dynamic input, a field, a zero-parameter `let`; a dotted read | IN-01..03, RD-01, RD-03, RD-11 |
| a bare kind is refused; a kind argument names a `using` leaf | OBJ-09, DIAG-04 |
| a bare property name in its block reads the sibling | RD-02, RD-04, RD-05, RD-14 |
| `$args` on every object, in every frame: literals and `using` values | OBJ-01, OBJ-04..06, KIND-02, OUT-06 |
| a bare name in a `WHEN` reads a local or a top-level name, never a sibling | WHEN-06, WHEN-09, WHEN-13, WHEN-15 |
| `$kind` on every object: the number of its call name | OBJ-01, OBJ-04..08, KIND-01 |
| a cycle through leaves names the cycle in source terms | DIAG-13, WHEN-12 |
| the later of two holding `WHEN` blocks sets the value | WHEN-04 |
| the manifest | n/a: NA-01 |
| the retired crate agrees with `evaluate` on every example | n/a: NA-06, retired |
| the non-functional five (no new op, no dependency, `EvalError`, codes, the gate) | n/a: the diff of the retired crate, `package.json`, its test runner |

The Requirements of `cucumber-e2e` describe the harness, not the language. HARN-01..19 and the
gate hold them. None asks for a behaviour row.

**Disagreements.** None left from this walk: question 8 closed 2026-11-30, the owner ruled `1`,
the handbook stands, and `evaluate` was repaired to match (D16). NUM-08 keeps its disagreement
with handbook §09.

**Defects.** D16 (OP-07 pinned, OP-09 n/a): `evaluate` and the retired crate disagreed on `^`. D15
(LIM-06) was repaired 2026-11-30; see the harness section below.

**Faults seen in the tree, not caused by this change.**

- `e2e/cucumber.mjs` lost `not @bug` from its tag filter a second time, in `de55060`: the filter
  read `" not @must-fail"`. A `@bug` scenario would then turn `test:e2e` red. This change
  restores `not @bug and not @must-fail`.
- A literal of many digits is rounded twice, to `f64` and then to `f32`. A 39-digit literal just
  below the midpoint above the largest `f32` gives `Infinity`. IEEE 754 demands a correctly
  rounded conversion only for about 20 digits or fewer, so this has no row.

**Overlap with vitest** (§6). Every new row reads behaviour through the public API. No vitest
case tests the same rule through the same entry point, so none was removed.

## The editor and the links

The extension reads the compiler's `links` — one entry per resolved name: the read's span
(`ref`), what the name resolved to (`kind`, `path`), and the declaration's span (`target`,
null when the name has none in this file). No sentence of the vocabulary can read a link, a
span or a provider, so every row here is `n/a` and names the vitest block that owns it.

| id | case | expected | covered by |
|----|------|----------|------------|
| EDT-01 | one link per resolved name, in walk order: outputs and their WHEN pieces before `let` functions, a call's arguments before its callee | the IDs' own spans, 0-based, half-open | n/a: no sentence reads spans. `test/compile.test.ts`, `links` |
| EDT-02 | a resolve fault: an unknown name, a wrong arity, a missing property | the names that resolved still link; the faulty read does not | n/a: no sentence compiles a broken program on purpose. `test/compile.test.ts`, `links` |
| EDT-03 | a fault before the resolve stage, or a parse error | `links` is empty | n/a: no sentence reads a compile result. `test/compile.test.ts`, `links` |
| EDT-04 | a cycle | the resolved names still link, beside the cycle error | n/a: no sentence reads a compile result. `test/compile.test.ts`, `links` |
| EDT-05 | a dynamic input read and a using input read | kind `input`, each targeting its own declaration | n/a: no sentence reads spans. `test/compile.test.ts`, `links` |
| EDT-06 | a parameter and a `let … in` binding | kind `local`, targeting the binding's own ID | n/a: no sentence reads spans. `test/compile.test.ts`, `links` |
| EDT-07 | a builtin call, the curve of an `interpolate`, a bare `pi` or `tau` | kind `builtin`, `curve` or `constant`, target null | n/a: no sentence reads spans. `test/compile.test.ts`, `links` |
| EDT-08 | a dotted read | two links: the object half kind `object`, the property half kind `leaf` | n/a: no sentence reads spans. `test/compile.test.ts`, `links` |
| EDT-09 | a sibling over a same-spelled dynamic input, a local over a same-spelled field (§07 priority) | each read links its own declaration, not the shadowed one | n/a: no sentence reads spans. `test/compile.test.ts`, `links` |
| EDT-10 | a name a JavaScript object inherits, in every declaration table | it links its own declaration like any name (§3.2) | n/a: no sentence reads spans. `test/compile.test.ts`, `links` |
| EDT-11 | a `delta` operand, a spring curve, an unknown curve | the operand links its dynamic input; the curve links with target null; the unknown links nothing | n/a: no sentence reads spans. `test/compile.test.ts`, `links` |
| EDT-12 | a WHEN target's two names | no link: a write is not a read | n/a: no sentence reads spans. `test/compile.test.ts`, `links` |
| EDT-13 | go-to-definition | a read goes to its declaration; a builtin or a constant goes nowhere; a declaration is not a read | n/a: no sentence clicks. `test/editor.test.ts`, `editor navigation` |
| EDT-14 | find-references | from the declaration, from any read, and from a `let` binding the compiler alone tracks: the declaration, then every read; a name with neither gives nothing | n/a: no sentence clicks. `test/editor.test.ts`, `editor navigation` |
| EDT-15 | the scanner and the compiler agree on declaration spans, over every example | every non-`local` target is a span the scanner names | n/a: no sentence reads spans. `test/editor.test.ts`, `editor navigation` |
| EDT-16 | the extension loads the bundle | `main` is `dist/extension.js`, built by esbuild with the compiler in it, the worker copied beside it | n/a: no sentence reads a manifest. `test/editor.test.ts`, `editor navigation` |
| EDT-17 | the caret resting just after a name still names it | the end position touches the span, like VS Code's word at a caret | n/a: no sentence clicks. `test/editor.test.ts`, `editor navigation` |
| EDT-18 | go-to-definition on an imported name, its alias, and the import list | the `let` in the file that declares it | n/a: no sentence clicks. `test/editor.test.ts`, `editor navigation across files` |
| EDT-19 | references of a `let` from its declaration or from a call in an importing file | the declaration, and each read in every file | n/a: no sentence clicks. `test/editor.test.ts`, `editor navigation across files` |
| EDT-20 | go-to-definition on each segment of a child output path | the `as` name, then the object and the property in the moved file | n/a: no sentence clicks. `test/editor.test.ts`, `editor navigation across files` |
| EDT-21 | an open document that differs from the disk | the open text wins; a missing file is a diagnostic | n/a: no sentence clicks. `test/editor.test.ts`, `editor navigation across files` |
| EDT-22 | a file of functions | its one diagnostic, and links all the same | n/a: no sentence clicks. `test/modules.test.ts`, `modules: files` |
| EDT-23 | `move`, `with` and `as` in the extension | highlighted, with a hover line and a completion item | n/a: no sentence clicks. `test/editor.test.ts`, `editor extension` and `editor core` (the sync tests) |

### How the editor rows were derived

**No language form was added or changed**, so §2.1 and §3.12 have no card: the grammar, the
bytecode, the evaluator and the retired crate are untouched, and the differential needed no
regeneration — its 12 tests stayed green through every gate.

The §3 matrix walk, per surface the RFC touched (`C` `F` `S` `T`):

- §3.1 numbers: links carry integer spans only; every value-level suite stayed green
  unchanged, so no row.
- §3.2 names: the inherited-name class probed in the link tables (EDT-10), after the
  methodology's warning that this class finds the most defects. No new reserved word, so
  that class has no row.
- §3.3 syntax shape: the parse-error row (EDT-03), beside the collect-fault row.
- §3.4, §3.9: no comparison, threshold, frame key or diagnostic message changed.
- §3.5 size: the one fault of the build was here — the first span walk read a node's whole
  subtree, which is quadratic in nested `interpolate`, and the gate caught it
  (`interpolate two hundred deep` timed out at 5 s against a sub-second baseline). The walk
  now reads only the rule's own tokens; 200-deep measures ~250 ms. No timing assertion joins
  the gate — the cucumber scenario is the guard, as for D12.
- §3.6, §3.7: host input untouched; a second compile gives the same links, which the
  exact-order assertions pin.
- §3.8 stage order: EDT-03 and EDT-04 are the pairs (collect, resolve, acyclic).
- §3.10, §3.11: values unchanged (differential green); the two spellings `g` and `g()`, and
  the bare and dotted sibling, link to one target, as RD-11 says at the value level.

Traceability: phase 1's outline, hover and completion stay owned by the `vscode-extension`
vitest blocks; phase 2 maps to EDT-01..12; phase 3 maps to EDT-13..17. `cases:check` holds
these rows in the `n/a` direction only — no scenario can carry an EDT id.

Recorded limitations, not gaps: go-to-definition and find-references on a WHEN target's
name (a write) give nothing, because the plan scopes links to the resolve walk, where
writes never appear; the bundle's load in a real extension host was verified once,
in-session, by a `vscode`-stubbed smoke of `dist/extension.js` (five providers, definition
and references answers, the deep-stack worker through the CJS `import.meta` shim) — the
vitest gate stays hermetic and cannot run esbuild, so the README's build step is the
instruction.

Disagreements: none — the handbook says nothing about links, and the plan's `Link` shape is
the source. Defects: none filed; D10 and D12 stand untouched.

Negative controls, each verified to fail and then reverted: NC1, a one-character change to
an expected span in the full-program links test; NC2, a wrong definition target in the
navigation suite; NC3, the agreement test run strict, with no `local` excuse — it failed on
`interpolate.moveby`'s `let t` binding, which is how the compiler-only rule for locals was
found and stated; NC4, the manifest's `main` pointed back at the unbundled entry.

## The language's math and the WebAssembly module

| id | case | expected | covered by |
|----|------|----------|------------|
| MATH-01 | `sin` and `cos` of a huge argument: `1e30`, the largest `f32`, the first input of the large path (`421657440`), an input that recomputes with one more term of 2/π, one of the 28 that recompute with two | the sine and cosine of the `f32` input. The definition is musl's (`CLAUDE.md` §10, Numbers), whose reduction is exact; oracle `Math.sin`, `Math.cos` in f64, rounded once; `is about` (a transcendental) | math.feature |
| MATH-02 | `exp` at the edges of the `f32` range: a large finite result, the overflow, a small normal, the smallest subnormal, the underflow | `e^x` rounded once to `f32`; oracle `Math.exp` in f64. Infinity and `0` are settled by the range alone, so `is`. `exp(-103)` is the oracle's correctly rounded `2^-149`, 0.32 units from the true value, also `is`: `is about` cannot state a subnormal tolerance | math.feature |
| MATH-03 | `^` off its exact cells, near the top of the `f32` range, at the overflow and the underflow | `a^b` rounded once to `f32`; oracle `Math.pow` in f64. The exact cells are OP-01 and OP-07 | math.feature |
| MATH-04 | `sin`, `cos`, `exp` and `^` give the same bits in `evaluate` and in the module | the same bits, or both NaN: the same operations on the same operands on both sides — the module runs the list in stack form (`stackify` in `src/wasm.ts`, math-stackify) | n/a: no sentence runs the module. `test/wasm.test.ts`, `sin, cos, exp and pow agree with evaluate bit for bit` |
| MATH-05 | each operation of the list gives the IEEE 754 bits, in the interpreter and in the module; the list calls no `Math` function but `fround`, `floor`, `trunc` and `sqrt` | the bits IEEE 754 defines for each operation; a source scan finds no other `Math` call (plan Requirements) | n/a: no sentence reads the list. `test/compile.test.ts`, `math: the definition`; `test/wasm.test.ts`, `each operation of the list gives the same bits in wasm as in the interpreter` |
| MATH-06 | each function stays under one unit in the last place, over 100,000 seeded samples in every binade | at most one ulp against `Math.*` in f64 (plan, phase 7) | n/a: a measurement, not a value. `test/compile.test.ts`, `math: the definition`. Measured 2026-12-01: sin 0.5009, cos 0.5008, exp 0.5007, pow 0.5019 ulps |
| MATH-07 | the reduction equals musl's `__rem_pio2_large` on every input of the large path, 834,072,613 of them, the 167,772,586 that recompute included | the same quadrant and the same remainder bits (plan, phase 7) | n/a: outside the gate, about 12 minutes. `test/proofs/rem-pio2-list.mts`: 0 differences, 2026-12-01 |
| MATH-08 | the `f32` inputs of `sin`, `cos` and `exp`, through the interpreter and through the module on the list in stack form: every pattern with an exponent field of 0 or 255 — the zeros, the subnormals, the infinities, the NaNs — and every 64th pattern of the rest | 0 differences (math-stackify, Decision 5, the owner's pick of OQ1 (c)). The sample is a check, not a proof: a fault on a pattern between its samples can ship. The full 2^32 run on the plain encoding, 2026-12-01, gave 0 differences; the full mode of the script stays, so a later run can close the gap | n/a: outside the gate, about 12 minutes on 6 workers. `test/proofs/math-exhaustive.mts` with its stride argument: 0 differences, 2026-12-06, on Node 22.23.5 — 100,139,008 inputs per function (33,554,432 specials + 66,584,576 strided), 0.16 h; the workers need a Node whose tsx resolution reaches them (22.18.0 fails, D24) |
| MATH-09 | `%` gives the bits of `evaluate` in the module, over the pair classes of OP-10 and seeded pairs in every binade | the same bits: the truncated remainder is exact (plan, Why the tests may use exact equality) | n/a: no sentence runs the module. `test/wasm.test.ts`, `% agrees with evaluate bit for bit`. The value itself is OP-10 |
| MATH-10 | the module's math in stack form: a value the list writes once with `local.set` and reads once moves to its read when the six conditions hold, and each local that no op names leaves the declarations; `sinf`, `cosf` and `powf` shrink, no math function grows | the same operations on the same operands, so the same bits as the unchanged list (math-stackify, Architecture, "Why the bits do not change"); the size ceilings are the plan's Requirements | n/a: no sentence reads a module's bytes or its locals. `test/wasm.test.ts`, `wasm: stackify`: one hand-built list per condition of the rule, 20,000 seeded patterns per function, and the size ceilings |
| WASM-01 | every example over 400 samples, and every scenario program of `delta.feature` and `memo.feature` over its own frames, through the module | the oracle's frames, bit for bit: `evaluate`, or a fresh `init().draw` for `delta` (plan Requirements) | n/a: no sentence compares the module with its oracle. The wasm run checks each scenario's own values on the module. `test/wasm.test.ts`, `every example agrees with its oracle on 400 samples`, `wasm: delta`, `wasm: skip unchanged leaves` |
| WASM-02 | an output named `fill`, `init`, `reset` or `memory`; no output name among the exports | compiles, validates and draws (plan Requirements) | n/a: no sentence runs the module. `test/wasm.test.ts`, `wasm: fields and arithmetic` |
| WASM-03 | a short record; a missing using input | the `evaluate` message; `InitError` with code `using_missing` (commitment 8) | n/a: the steps always send every dynamic input, so no sentence draws a short record. On the wasm run, IN-05 and IN-06 reach the module's `using_missing`. `test/wasm.test.ts`, `wasm: dynamic inputs and branches`, `wasm: using inputs and objects` |
| WASM-04 | a backward jump, a jump outside the `if/else` shape, a call cycle, each in hand-built bytecode; a legal call path over the stack bound | a diagnostic and no module: kind `verify` with the verifier's code (`backward_jump`, `call_graph_cycle`), `bad_branch_shape` for a sound jump outside the shape, `depth` with the path named (`retire-runtime` Requirements; commitment 8) | n/a: no sentence builds bytecode. `test/wasm.test.ts`, `wasm: dynamic inputs and branches`, `wasm: functions and reads`; `test/verify.test.ts`, `verify: guards` |
| WASM-05 | the module: no import section, one memory that never grows, no `loop`, no `memory.grow`, every address a constant below the memory size | plan Requirements (non-functional) | n/a: no sentence reads a module. `test/wasm.test.ts`, `the module validates and has one memory that never grows`, `the module of every example has no import section`, `no module holds a loop or a memory.grow, and every address is a constant below the memory` |
| WASM-06 | the host table: a round trip for every example; no `file:line`; a missing section or an unknown version | the same table; `LoadError` | n/a: no sentence reads a module. `test/wasm.test.ts`, `wasm: fields and arithmetic`, `wasm: using inputs and objects` |
| WASM-07 | `$fill` runs a leaf only after `$init` or when a slot it reads changed bits: `+0` to `-0`, a host write into `in[]`, a rising edge that stores the old value again | the rules of `Instance.draw` (plan, What `$fill` does) | n/a: no sentence runs the module. `test/wasm.test.ts`, `wasm: skip unchanged leaves` |
| WASM-08 | the debug build's `stats()` against `Instance.stats()`; the release build | equal over every example and every `memo.feature` program; the release code is the debug code with the increments removed, and has no `stats()` | n/a: no sentence compares the two builds or reads the release build's surface. The wasm run checks the `memo.feature` and `harness.feature` totals on the debug build, and its frames on the release build. `test/wasm.test.ts`, `wasm: skip unchanged leaves` |
| WASM-09 | `snapshots()` on the module | the entries of `evaluate`, `{ index, values }`, the same index every frame (DELTA-21, DELTA-24) | n/a: no sentence reads a snapshot. `test/wasm.test.ts`, `wasm: delta` |
| WASM-10 | a host that writes into `out[]`, the memo or the math tables | a later value changes, with no error. The module may not trap, so it cannot refuse the write; `README.md` states the contract | gap P3: by design nothing catches it. `test/wasm.test.ts`, `a leaf whose reads did not change is not run`, shows the effect |
| WASM-11 | an engine whose stack is smaller than Node's, such as JavaScriptCore, on a program near the depth bound | the bound is half of Node's measured budget (owner, OQ12, OQ17): such an engine can trap during a frame | gap P2: an accepted cost. No engine but Node runs in the tree |
| WASM-12 | 1,001 dynamic inputs; the twin of 1,000 | `toWasm` refuses with `too_many_params`, and gives no module; the twin draws its value: `$fill` takes the dynamic inputs, and the engine takes 1,000 parameters (WebAssembly JS API §8; `retire-runtime` Requirements; defect D19) | wasm-limits.feature |
| WASM-13 | 1,001 using inputs; the twin of 1,000 | `too_many_params`; the twin draws its value: `$init` takes the using inputs (as WASM-12) | wasm-limits.feature |
| WASM-14 | a `let` of 1,001 parameters, called with a dynamic argument; the twin of 1,000 | `too_many_params`; the twin draws its value (as WASM-12). With constant arguments only, the fold puts the body in place of the call | wasm-limits.feature |
| WASM-15 | 50,000 leaves; a frame of 50,000 and of 2^32; the most locals, 50,000 | `too_many_locals` before anything is encoded, not `depth` and no encoder throw; 50,000 locals load (WebAssembly JS API §8: locals include the parameters) | n/a: a program of 50,000 leaves is a megabyte of text, and no source writes a frame. `test/wasm.test.ts`, `toWasm limits` |
| WASM-16 | a function body over 7,654,321 bytes, and the longest under it | `body_too_long`; the longest loads (WebAssembly JS API §8) | n/a: the body needs about 2.5 million instructions, a program text of megabytes. `test/wasm.test.ts`, `toWasm limits`: 7,654,323 bytes refused, 7,654,317 bytes load |

### How the math and module rows were derived

By `METHODOLOGY.md` §1→§7, on 2026-12-01, for `.claude/tasks/wasm-backend.md`, after its nine
phases.

**Sources (§1).** MATH-01..03 take their values from an oracle outside the compiler: `Math.sin`,
`Math.cos`, `Math.exp` and `Math.pow` in f64 on the `f32` input, rounded once with
`Math.fround`. The rule they check is the definition in `CLAUDE.md` §10, Numbers. The written
digits of each `is about` leave at least one `f32` step on each side of the oracle inside the
tolerance, so the rows hold for any result within an ulp. The plan's Requirements settle the
WASM rows.

**The four tables (§2).** No form card: the plan adds no language form and no grammar rule.
The stage order does not change: `toWasm` runs after `compile`, and no sentence reaches it.
The lifecycle of a module instance (`toWasm` → `loadWasm` → `init` → `draw`) is owned by
`test/wasm.test.ts`: two instances share no memory, a second `$init` runs every leaf. The
name-resolution tables do not change: no name is added or resolved differently.

**The matrix (§3), per surface the plan touched.**

- `F`, the definition of `sin`, `cos`, `exp`, `pow`. §3.1 numbers: `0`, `-0`, `NaN` and the
  infinities through each function are BIF-03, OP-01 and OP-07, unchanged and green under the
  new definition; the range edges are MATH-02 and MATH-03; the huge arguments, where the new
  reduction does its work, are MATH-01. §3.4 edges of a choice: the large path's first input
  and the two recompute counts are MATH-01's rows. Every other §3 row does not apply: no name,
  no syntax, no size and no host input changes.
- `F`, `snapshots()` reports `{ index, values }`: DELTA-21 and DELTA-24, changed in phase 5.
- `C`, `manifest.blocks`: NA-18.
- `W`, the module: no sentence runs it, so every case is an `n/a` row that names its test
  (WASM-01..09, MATH-04, MATH-09), or a gap (WASM-10, WASM-11). §3.11 applies: the module and
  `evaluate` are two evaluators of one result, and `test/wasm.test.ts` owns their comparison.

**Traceability (§7).** Each Requirement of the plan, and the rows that prove it:

| Requirement | rows |
|-------------|------|
| `toWasm` output validates for every test program and example | WASM-05 |
| the `loadWasm` record equals the oracle's | WASM-01 |
| `loadWasm(bytes)` draws every example with no `Bytecode` | WASM-01 |
| a short record; a missing static value | WASM-03 |
| the refusals and the depth bound | WASM-04 |
| an output named `fill`, `init`, `reset`, `memory` | WASM-02 |
| no output name is an export | WASM-02 |
| `delta`, `reset()`, `snapshots()` with the file index | WASM-01, WASM-09, DELTA-21, DELTA-24 |
| `manifest.blocks` | NA-18 |
| `max(sqrt(-1), 1)` is NaN in both | BIF-04 (`evaluate`); `test/wasm.test.ts`, `max, min and clamp give NaN for a NaN input` |
| a folded `Push` of `-0`, `NaN`, `±Infinity` | NUM-09 (`evaluate`); `test/wasm.test.ts`, `a folded Push of -0, NaN and ±Infinity keeps its value` |
| `pow` of ±1 to NaN or ±Infinity is `1` | OP-07 (`evaluate`); `test/wasm.test.ts`, `pow of ±1 to NaN or ±Infinity is 1` |
| `%` gives `evaluate`'s bits | MATH-09, OP-10 |
| no import section | WASM-05 |
| `sin`, `cos`, `exp`, `pow` give the same bits | MATH-04, MATH-07, MATH-08 |
| `src/math.ts` calls no `Math` function but four | MATH-05 |
| `$fill` runs a leaf only after `$init` or on a changed slot | WASM-07 |
| the debug build's `stats()`; the release build | WASM-08 |
| `README.md` states the host contract | WASM-10, WASM-11 (the contract's two risks) |
| no new dependency; one memory, no `grow`, no `loop`; constant addresses | WASM-05; `package.json` lists `langium` only |
| `npm run check` green at every boundary | the board, `.claude/tasks/_index.md` |
| the status section records sizes, the bound, the recompute count | `.claude/tasks/wasm-backend.md` |

Each new scenario carries one row id: `math.feature` holds MATH-01..03 and nothing else.

**The wasm run (owner, 2026-12-01, after the verification stage).** The owner asked for the
`e2e/` suite to run on the compiled module. The `wasm` profile in `e2e/cucumber.mjs` runs every
scenario with the world parameter `backend: "wasm"`. `e2e/support/backend.ts` then replaces
`init` with `toWasm` → `loadWasm` → `init`. It builds two modules. The release build gives the
frames, and the debug build gives `stats()`. Each frame draws on both, and the step fails when
the two frames differ. The run never falls back to `evaluate`: a `toWasm` refusal fails the
step. No sentence, no expected value and no row id changed. The text above, "no sentence
reaches it", describes the sentences. It is still true: no sentence names a backend.

**Coverage.** 21 new rows, NA-18 included: 3 covered by 14 scenarios, 16 `n/a`, 2 gaps. Areas this change does
not touch keep their rows: Outputs, Reads, WHEN, Constant folding, Inputs, Branches,
Interpolate, Bindings, Diagnostics, the editor rows. The suite ran unchanged at 1503 scenarios
through phases 7–9: the new definition moved no pinned value.

**Gaps.** WASM-11 is new (P2, an accepted cost: the owner chose Node only). WASM-10 is new (P3,
by design). GAP-02..06, DELTA-29, INT-26 and INT-45 stand as they were.

**Defects.** None found by the new rows. One fault of this plan's own phase 7 was found and
repaired during phase 8, and is not a defect of the tree: the list lacked musl's second pass of
the reduction, and its proof driver fed the reduction the wrong input. The board records it.

**Disagreements.** None between the handbook, the plan and the code. The handbook names `sin`,
`cos` and `exp` and does not define their last bits; `CLAUDE.md` §10 now does.

**Negative controls, each run and reverted.** MATH-01, MATH-02, MATH-03: one wrong expected
value each (`-0.0000077520`, `2.802596928649634e-45`, `about 1.41431`): 3 of 14 red, each
message naming the value. The walker of WASM-05: `end` taken out of its known opcodes, red.

**Test-design findings.** Two Requirements had no test: "no `loop` and no `memory.grow`" and
"every address a constant below the memory size". `test/wasm.test.ts` now walks every
instruction of every example module, release and debug, for both. The `wasm: state and
branches` test of a 200-deep `if` chain called `parse` directly, which overflows the test
worker's stack; it now goes through `compileSource`, the D9 path.

**Faults seen in the tree that this change did not cause.** The shell's default Node is v18,
below `engines` (`>=22`): `Object.groupBy` is missing and Langium fails to construct, so 41 wasm
tests went red before Node 22 was selected. A `parse` that overflows leaves the shared parser
broken for the next compile in the same process (D10, GAP-02), seen again here. The `README.md`
Status section still says that nothing delivers bytecode to a host.

**The math-stackify walk (2026-12-06).** By `METHODOLOGY.md` §1→§7, for
`.claude/tasks/math-stackify.md`, after its one phase. The plan rewrites the math lists into
stack form inside the encoder (`stackify` in `src/wasm.ts`); `src/math.ts` does not change.

**Sources (§1).** MATH-04's rule is `CLAUDE.md` §10, Numbers, which this plan amended to "the
same operations on the same operands" — the owner approved that text with the plan. MATH-08's
coverage is the owner's OQ1 (c) ruling of 2026-12-06: every special pattern and every 64th
pattern of the rest. MATH-10's expectation is the plan's Architecture, "Why the bits do not
change", and its Requirements. No expected value comes from a run of the code under test: the
module's bits are compared with the interpreter's, never pinned from the module.

**The four tables (§2).** No form card: the plan adds no language form and no grammar rule; the
surface it touches is the encoder. The stage order, the lifecycle table and the name-resolution
tables do not change: no stage, state or name is added or moved.

**The matrix (§3), per surface the plan touched.** `W`, the encoder: no sentence runs the
module, so every case is an `n/a` row that names its vitest test — MATH-10 is new, and MATH-04
now says "the same operations on the same operands" where it said "one list of exact steps".
§3.1 numbers: the specials and every binade through the rewrite are MATH-04's vitest test
(4,000 binade values, 14 specials, every special pair for `^`), and MATH-09's for `%`; the range
edges are MATH-02 and MATH-03, unchanged and green on the rewritten module; the huge arguments
are MATH-01. §3.5 size: the module's own limits (WASM-12..16) do not move, and the shrink the
plan buys is MATH-10's size ceiling. §3.11 applies: the module and `evaluate` are two evaluators
of one result, and `test/wasm.test.ts` owns their comparison (MATH-04, MATH-09, MATH-10). `T`,
the tests: no scenario reaches them; MATH-10 names the `wasm: stackify` block. `A` and
`CLAUDE.md` §10: the amended Numbers sentence is the source MATH-04 cites.

**Traceability (§7).** Each Requirement of the plan, and the rows that prove it:

| Requirement | rows |
|-------------|------|
| `encodeMath` encodes `stackify(fn)`; `mathModule` and `toWasm` both go through it | MATH-10; `test/compile.test.ts`, the re-recorded digests |
| a value written once with `local.set` and read once moves when the six conditions hold; in every other case it stays a local | MATH-10 (one hand-built list per condition) |
| each local that no op names leaves the declarations | MATH-10 |
| `sin`, `cos`, `exp`, `^` and `%` give the bits of `evaluate` in the module, with no test edit | MATH-04, MATH-09; MATH-05, MATH-07 hold on the unchanged list |
| each hand-built list of Phase 1 gives the bits of `runMath` | MATH-10 |
| every example gives the same values on both paths | WASM-01 |
| the sample run gives 0 differences, and the result file and MATH-08 state the coverage | MATH-08 |
| `src/math.ts` does not change | MATH-05, MATH-07 (the interpreter's side is the unchanged list) |
| no module holds a `loop`, an import or a `memory.grow` | WASM-05 |
| `mathModule(SINF)` and `mathModule(COSF)` at most 7,000 bytes, `POWF` at most 3,200, no math module grows | MATH-10 |
| the depth bound changes no line | WASM-04; the RFC's Constraints state why the bound describes the emitted code |
| `src/wasm.ts` adds no package | WASM-05 |

No new scenario: all three rows are `n/a`, and the vocabulary holds at 16 sentences. The suite
ran unchanged at 1734 scenarios on both backends — the rewritten module moved no pinned value.

**Gaps.** None new. The patterns between the sample's strides are MATH-08's stated cost, the
owner's pick (OQ1 (c)); the full mode of the script stays, so a later run can close the gap.

**Defects.** None found by the new rows. **D24** was found by running the sample itself: the
worker threads of `test/proofs/math-exhaustive.mts` cannot resolve the TypeScript imports on
Node 22.18.0 (tsx's resolution does not reach them), while 22.23.5 and 24.11.1 work. The
script's header states this; the sample and the smoke ran on 22.23.5, the node of the 2026-12-01
full run. No `@bug` scenario: no step or vitest test runs the proof driver.

**Disagreements.** Four doc lines still state the mechanism this plan amended in `CLAUDE.md` §10
only: `README.md` ("run one list of exact operations from `src/math.ts` on both"),
`docs/07-testing.md` ("run one list of exact steps … on both"), `docs/06-runtime.md` ("`evaluate`
runs that list, and `toWasm` encodes it into the module"), and `docs/04-bytecode.md`'s `Pow` row
(the same). The bits claim is true; the mechanism claim is stale: the module now runs the list in
stack form. The docs are outside this plan's write-set, so the rewording is owner question 17.

**Negative controls, each run and reverted.** The digest re-pin: the old digests against the new
modules, 2 tests red at `interpolate.moveby`. The rule's conditions, each removed in turn:
condition 2 (`local.tee` movable) → the `tee` test red; condition 3 (a second read allowed) →
the read-twice test red and the real lists' bits test red; condition 4 (the read-after-write
check off) → the arm test red; condition 5 (an expression that writes may move) → the
writes-a-local test red; condition 6, three mutants (`written twice` allowed, `a written
parameter` allowed, `written after` allowed) → each condition-6 test red. Wrong values: the
move test's locals expectation, the bits test's oracle (`x + 1`), the size ceiling (100 bytes) —
each red with a message that names the value. The proof driver: its comparison sabotaged
(`wasm(x) + 1`) reported 1024 differences of 1024 inputs per slice with the offending bit
patterns named, then clean.

**Test-design findings.** The first form of the condition-5 test was blind: its expression read
the arm's written local, so condition 6 refused the same move and removing condition 5 alone
kept the test green. The arm now leaves a value that does not read `w`, so condition 5 is the
only refusal. A second finding, recorded on D24: the proof driver needs the worker threads to
inherit tsx's resolution, which the Node version decides.

**Faults seen in the tree that this change did not cause.** The four stale doc lines above
(they predate the plan; the plan amended `CLAUDE.md` §10 only). The `README.md` Status section
still says that nothing delivers bytecode to a host, as at the last walk.

## The harness itself

Each row is a way a check could pass on nothing. All of these scenarios must fail.

| id | case | expected | covered by |
|----|------|----------|------------|
| HARN-01 | a step before the step that fills its slot | fails, names the missing step | harness.feature |
| HARN-02 | a step after a failed stage | fails, names the failure | harness.feature |
| HARN-03 | a misspelled input name | fails | harness.feature |
| HARN-04 | a dynamic input left out | fails | harness.feature |
| HARN-05 | a check on an undrawn frame | fails | harness.feature |
| HARN-06 | a failure expected from a stage that succeeded | fails | harness.feature |
| HARN-07 | a failure that no `Then` checks | fails | harness.feature |
| HARN-08 | one name twice in a table | fails | harness.feature |
| HARN-09 | an empty expected text | fails | harness.feature |
| HARN-10 | `is about NaN` | fails | harness.feature |
| HARN-11 | one frame name drawn twice | fails | harness.feature |
| HARN-12 | a frame compared with itself | fails | harness.feature |
| HARN-13 | absence inside a missing object | fails | harness.feature |
| HARN-14 | `is` with a wrong number, type, list, sign of zero or path | fails | harness.feature |
| HARN-15 | `is about` just outside its tolerance | fails | harness.feature |
| HARN-16 | `is absent` on a present key | fails | harness.feature |
| HARN-17 | equality of two different frames | fails | harness.feature |
| HARN-18 | a compile failure with another message | fails | harness.feature |
| HARN-19 | an init failure with another code | fails | harness.feature |
| HARN-20 | the totals sentence with a wrong number of runs, of skips, or of calls; and on a path that is not a leaf | fails: each number is compared on its own, and a path that is not a leaf fails and names the leaves | harness.feature |
| HARN-21 | a check on a key that holds a dot: a wrong value of a field and of a property, absence of a present key, absence inside a dotted object that is not there | fails, and names the whole key | harness.feature |
| HARN-22 | the module-refusal sentence on a program that `toWasm` builds, with another code, and with an empty code | fails, and names what `toWasm` gave | harness.feature |
| HARN-23 | the short-record sentence on a record of the full width, with another code, and with an empty code | fails, and names what `evaluate` gave | harness.feature |

A `draw` that throws also fails its step. After D15's repair (2026-11-30) the step ceiling is
gone: a legal program's work grows with the path count of its call graph, so no fixed ceiling
spares every legal program, and commitment 8 permits no draw-time error. Termination is trusted
from the compiler, which emits only forward jumps over an acyclic call graph. `draw` raises no
fault a legal program can reach.

## Modules — `import`, `move`, `with` (`modules.md`)

| id | case | expected | covered by |
|----|------|----------|------------|
| MOD-01 | an imported function, and the same name from a second file under `as` | each call reaches its own file's function | modules.feature |
| MOD-02 | an import of a function that reads an input: directly, by a call, by a bare zero-parameter `let`, in a dead arm, a group leaf | refused, with the input and the file named; a parameter or a binding that shares an input's spelling imports | modules.feature |
| MOD-03 | an import of a function that reads an output of its file, a field and a property | **pinned** (owner question 10): refused; a function of the same file that reads nothing imports | modules.feature |
| MOD-04 | a helper of an imported function; two files and the importer each declare `helper` | each call reaches its own file's helper; the importer cannot call one it does not declare | modules.feature |
| MOD-05 | an imported name against a `let`, each input kind, a group, an output, an object, a second import, a builtin, a constant | refused; `as` gives the free name | modules.feature |
| MOD-06 | a name that the named file only imports | **pinned** (owner question 11): not a `let` of that file | modules.feature |
| MOD-07 | a missing file under `import` and under `move`; a missing name | a diagnostic that names the path, or the name and the file | modules.feature |
| MOD-08 | a cycle of files by `import`, by `move`, by one of each, a file that names itself; a diamond | a cycle is named in order; a diamond compiles | modules.feature |
| MOD-09 | a fault inside a named file: an unknown name, a duplicate, a syntax error, in a moved file, a recursion | the diagnostic names the file and the rule | modules.feature |
| MOD-10 | a path from a file in a subdirectory; a file with no `.moveby` extension | relative to the file that writes it; any extension | modules.feature |
| MOD-11 | a moved file's field and object, with `$kind` and `$args`; a parent reads them before and after the line | in the frame under their own names; both reads agree | modules.feature |
| MOD-12 | one output name from two moves, one file twice, and against each kind of the parent's names | refused; two moves are both named | modules.feature |
| MOD-13 | a moved `dynamic` where the root declares more, in another order, with and without a middle file | the root's input of the same path | modules.feature |
| MOD-14 | a moved `dynamic` that the root does not declare, also under another kind of name | refused, with both files named | modules.feature |
| MOD-15 | a `move` with no `with` of a file that declares a `using` input | refused with the two ways to give it | modules.feature |
| MOD-16 | two moved files and the root each declare `k`; a child that reads the parent's | each file reads its own; the child's read is an unknown name | modules.feature |
| MOD-17 | a `WHEN` of a moved file; two parent reads of its output, off and on | the override applies, and both readers see it | modules.feature |
| MOD-18 | two moved `delta` blocks over five frames with a falling edge | each measures from its own rising edge | modules.feature |
| MOD-19 | a root of moves alone; a moved file with no output; a program with no output in any file | a program; adds nothing (**pinned**, owner question 17); refused | modules.feature |
| MOD-20 | a cycle of reads through a moved output | `is recursive` | modules.feature |
| MOD-21 | a named move; two named levels; an unnamed level inside a named one; a named level inside an unnamed one | one prefix for each named level, none for an unnamed one; no key without it | modules.feature |
| MOD-22 | one file moved twice under two names, with two values | two sets of keys, each with its own values | modules.feature |
| MOD-23 | a child property by path from a field before the line, a property, a `WHEN` condition and value | its value | modules.feature |
| MOD-24 | a path to what is not an output: the move's name, an object, a `let`, an input, a missing name, too deep, a call | refused with the rule | modules.feature |
| MOD-25 | a parent `WHEN` on a child output: by a named path, unnamed field and property, three names | refused; three names do not parse (owner question 18); the parent overrides its own | modules.feature |
| MOD-26 | a move's name against each kind of name, another move, a moved output; `pi`, `tau`; a builtin's name | one namespace; a constant refused, a builtin free | modules.feature |
| MOD-27 | names a JavaScript object inherits as import, alias, move name, binding and output | ordinary; a missing one is refused | modules.feature |
| MOD-28 | `stats()` of a leaf behind two moves, over two draws | under the full path | modules.feature |
| MOD-29 | names that start like `move`, `with`, `as`, and their other cases | ordinary | modules.feature |
| MOD-30 | a directive with one part broken at a time | a parse or lexer diagnostic | modules.feature |
| MOD-31 | a `with` that sets `0.1`, `16777217`, `0`, `-0`, `NaN`, each infinity, an overflow, an underflow | the `f32` value, bit for bit | modules.feature |
| MOD-32 | a literal in `with` against the same text as a host value | equal frames | modules.feature |
| MOD-33 | values from a parent input, arithmetic, a `let` over a constant `let`, an imported function, a branch | the computed value | modules.feature |
| MOD-34 | a value that reads a dynamic: directly, a group leaf, by a `let`, by a bare `let`, in a dead arm; `delta` | refused, with the input named | modules.feature |
| MOD-35 | a bare name through three moves, and another input passed under it | the root's value at the leaf | modules.feature |
| MOD-36 | one value for each of two moves, and one passed down; a grandchild whose move names nothing | each file takes what its own move names; refused | modules.feature |
| MOD-37 | a group bare, set, part of it, with more keys, one leaf set beside one passed, nested | each declared leaf takes its leaf of the value | modules.feature |
| MOD-38 | a group value that lacks a key, is no group, or is not declared | refused, with the key named | modules.feature |
| MOD-39 | a `using` input left out: one name, one leaf of a group, a whole group | refused, with the name | modules.feature |
| MOD-40 | a bare name the parent does not declare as `using`: other name, `let`, field, dynamic, group | refused with the rule | modules.feature |
| MOD-41 | a binding the moved file does not declare, past a leaf, a dynamic set or passed, a file with no input | refused with the rule | modules.feature |
| MOD-42 | one input given twice, also as a group and its leaf | **pinned** (owner question 12): refused | modules.feature |
| MOD-43 | kind arguments bound to an expression, a root name, a literal; two inits and two frames | `$args` holds the value bound at init | modules.feature |
| MOD-44 | `delta` of a moved `using` input | refused: it names a `using` input | modules.feature |
| MOD-45 | host input of a program whose moved input is computed | `init` takes the root's names; a missing one is `using_missing` | modules.feature |
| MOD-46 | one state with frames between, a second init, a second compile, a refused compile between | equal frames; new values; unaffected | modules.feature |
| MOD-47 | two faults of different stages in one program | parse, then files, then collect, then the cycle | modules.feature |
| MOD-48 | a `with` that reads a dynamic beside an unknown name | both report | modules.feature |
| MOD-49 | paths in a chain and a diamond through two moves | each value | modules.feature |
| MOD-50 | two instances with computed values, a `WHEN` arm, three frames | each instance its own, in each arm | modules.feature |
| MOD-51 | call names declared in the root and a moved file | `$kind` from one sorted list | modules.feature |
| MOD-52 | a bare group, the group set to itself, and one leaf at a time | equal frames | modules.feature |
| MOD-53 | the worked example of the plan | its frame | modules.feature |
| MOD-54 | a moved program against the same program in one file, below and above a threshold | equal frames | modules.feature |
| MOD-55 | a parameter, a binding and a sibling that share a spelling with an imported name or a moved output | the local, then the sibling; a call reaches the function | modules.feature |
| MOD-56 | a `with` value that reads an output: directly, through a `let`, a moved one | **pinned** (owner question 13): refused, with the output named | modules.feature |
| MOD-60 | the key order of a frame | moved outputs in place of the `move` line | n/a: no sentence reads key order. `test/modules.test.ts`, `modules: move` |
| MOD-61 | the manifest of a program of files | `at` per file; `blocks` index and `instance`; an argument as `{ using: root path }`, a literal, or `{ computed }` | n/a: no sentence reads the manifest. `test/modules.test.ts`, `modules: move`, `modules: as`, `modules: with` |
| MOD-62 | the bytecode of a binding | a literal is one `Push` and no slot; a chain of bare names is the root's slot | n/a: no sentence reads bytecode. `test/modules.test.ts`, `modules: with` |
| MOD-63 | a computed kind argument on the debug module | `$init` computes it; the same record and counts | n/a: no sentence reads a module. `test/modules.test.ts`, `modules: with` |
| MOD-64 | `evaluate`, `Instance` and the module on one program of files, over frames | the same records | n/a: no sentence calls `evaluate`; the wasm run of this feature covers the module. `test/modules.test.ts`, `modules: the requirements no sentence states` |
| MOD-65 | the compiler core | imports no file module | n/a: a property of the source. `test/modules.test.ts`, `modules: the requirements no sentence states` |
| MOD-66 | no new instruction and no new proof | the retired crate's sources unchanged | n/a: nothing to run in a scenario. the regenerated differential, green |
| MOD-67 | a program with no `import` and no `move` | the same module bytes as before | n/a: no sentence reads a module. `test/compile.test.ts`, `rename: keywords` |
| MOD-68 | a named file too deep for the main stack | loads and compiles | n/a: the compile step gives no stack control. `test/modules.test.ts`, `modules: import` |
| MOD-69 | a draw that leaves out a `dynamic` only a moved file reads | `dynamic_missing` | n/a: the draw step refuses a short table. `test/modules.test.ts`, `modules: the requirements no sentence states` |
| MOD-70 | one `delta` block index over the combined program, on both paths | fixed at compile time, in output order | n/a: no sentence reads `snapshots()` or the manifest. `test/modules.test.ts`, `modules: move` |
| MOD-71 | one file under two spellings of its uri | one file: a cycle is found | n/a: a scenario cannot set the root's uri. `test/modules.test.ts`, `modules: files` |
| MOD-72 | 300 chained moves with a value at each | compiles and draws | n/a: 300 fixture files. `test/modules.test.ts`, `modules: the requirements no sentence states` |

### How the Modules rows were derived (`modules.md`, built 2026-12-01)

**Sources.** The expected values come from the Requirements and Decision of
`.claude/tasks/modules.md`, the owner's rulings (memory leaf `project_modules_import_move.md`),
`CLAUDE.md` §10 for the arithmetic, and the handbook as it stood before this change for scope
(§07), `delta`, `$kind` and `$args`. No value came from a run. The handbook text this change
added is not a source: it was written from the build.

**Form cards (§2.1).**

| form | grammar | lowering | result | diagnostics | reserved |
|------|---------|----------|--------|-------------|----------|
| `import` | `ImportDecl`, `ImportName` | loader, file graph, one lib unit per function | none | MOD-02..10 | `as` |
| `move` | `MoveDecl` | `src/modules.ts` instances; one view each | its outputs, in place | MOD-07, 08, 12, 14, 15, 20 | `move` |
| `as` | in both | a prefix on keys; a name in the namespace | `a.key` | MOD-24..26 | `as` |
| `with` | `WithBinding` | a slot alias, a constant, or a `$with…` function | `$args` | MOD-34, 36, 38..42 | `with` |

**Stage order (§2.2).** parse, then files (missing path, cycle), then collect (duplicates, names a
move brings, `WHEN` targets, moved inputs), then the call cycle, then resolve with the two read
rules. MOD-47 and MOD-48 hold the pairs. Parse against files is METHODOLOGY §2.2's own order.

**Lifecycle (§2.3).** The states are unchanged. A program of files adds no state: a refused
compile leaves nothing behind (MOD-46). A resolver that throws is a diagnostic (NA-09).

**Names (§2.4).** Inside a moved file the table is the file's own, unchanged (MOD-16, MOD-55).
A parent adds two columns: a moved output (bare when unnamed, by path when named) and a move's
name (no value, not callable: MOD-24). A child has no column for a parent's name.

**The §3 matrix.**

- §3.1 numbers — MOD-31, MOD-32 (the whole set through a `with`). No other place takes a number.
- §3.2 names — MOD-27 (inherited), MOD-29 (near keywords), MOD-30 (outside `ID`), DIAG-08 (each
  reserved word in each slot: 14 rows each for `move`, `with`, `as`), MOD-05, MOD-26 (builtins and
  constants).
- §3.3 syntax — MOD-30, DIAG-21 for `import`.
- §3.4 edges — no new comparison. MOD-17 and MOD-18 cross a moved `WHEN` threshold.
- §3.5 size — measured in fresh processes, 2026-12-01, Node 22.18: 12,000 chained moves compile
  in 11 s, 8,000 chained `with` values in 12 s, 12,000 chained imports in 31 s, 4,000 bindings
  on one move in 0.5 s. All compile or give a diagnostic; none throws. The time grows with the
  square of the depth (GAP-07). MOD-68, MOD-72.
- §3.6 host input — MOD-45, MOD-69. Extra values and wrong types are NA-03 and NEST-15.
- §3.7 lifecycle and purity — MOD-46. The value of a computed argument shares no memo with a
  frame; MOD-43, MOD-50.
- §3.8 stage order — MOD-47, MOD-48.
- §3.9 result — MOD-11, MOD-21, MOD-27, MOD-43, MOD-51.
- §3.10 values from values — MOD-11, MOD-17, MOD-20, MOD-23, MOD-49.
- §3.11 two spellings — MOD-32, MOD-52, MOD-54, DIAG-17. The differential compared the retired crate
  on `examples/` only, and no example is a program of files; the instruction set and
  the retired crate's sources are unchanged, so the harness gains no path (MOD-66).
- §3.12 — the three words broke two scenarios that used them as names: INT-15 (`with`) and
  INT-31 (`move`). Both were renamed. DIAG-16 changed with the requirement. DIAG-01, 08, 17, 21
  and INT-09 gained the files their imports name. No example uses a new form.

**Areas not touched.** Operators, builtins, constants, branches, interpolate, limits and the math
are unchanged: `src/math.ts`, the fold and the instruction set were not edited.

**Harness.** The compile step now gives a resolver over the disk: a scenario's paths name files of
`e2e/files/`, an example's paths files of `examples/`. No sentence changed. `{path}` takes a chain
of any depth, and a check reads a whole dotted key before it splits at the last dot (HARN-21).
One consequence: absence of a dotted key cannot be asked when no object has its head.

**Traceability.** Each Requirement of the plan:

| requirement | rows |
|-------------|------|
| `import` with `as`; no function that reads an input | MOD-01, 02, 04, 05 |
| `move`, with or without a name, in place | MOD-11, 21, 60 |
| a named move prefixes keys; two levels | MOD-21, 22, 28 |
| a parent reads by path; no `WHEN` on a child | MOD-23, 24, 25 |
| a moved `dynamic` reads the root's slot | MOD-13, 14, 62, 69 |
| each `using` input from its own `move`; left out is an error | MOD-15, 35..41, 45 |
| what a `with` value reads | MOD-31..34, 56 |
| `move`, `with`, `as` reserved | DIAG-08, MOD-29, 30 |
| each excluding rule states the rule and the file | MOD-02, 09, 12, 14, 24..26, 34, 38..41, 56 (one gap: GAP-09) |
| one `delta` index over the program | MOD-18, 61, 70 |
| `evaluate`, `Instance` and the module agree | every row on both backends; MOD-64 |
| go-to-definition and references cross files | EDT-18..22 |
| no new instruction or proof | MOD-66 |
| the core reads no file | MOD-65 |
| a program with no directive keeps its bytecode | MOD-67 |
| no value reaches a file unless a `move` names it | MOD-36, 39 |

**Negative controls.** Each check of `modules.feature` was made to fail once: 172 one-line
mutants, 358 scenarios, every one failed on an assertion, none for another reason. The eight
`frames … are equal` checks were controlled by a changed input (MOD-32, 46, 52, 54), each red.
The file-read test of MOD-65 went red with `src/index.ts` added to its list. All reverted.

**Test-design findings.**

1. `frames … are equal` compares keys and values, not their order. Key order is vitest's
   (MOD-60).
2. `is absent` on a dotted path needs an object at its head, so a scenario cannot ask for the
   absence of a flat key such as `p1.y`. MOD-21 asks for the bare name instead.
3. `cases:check` still skips an id that is not `XX-99` (GAP-06).

**Defect.** **D20**, found by the phase-5 bundle smoke; it predates this plan (`HEAD`'s bundle
gives the same). No scenario can state it: GAP-08. No defect found in the compiler, the runtime
or the module.

**Disagreements.**

1. The plan reserves `as` in phase 3. A Langium keyword is reserved everywhere at once, so `as`
   is reserved from phase 1.
2. The plan says an imported function reads no *input*, and also that every `let` that reads no
   input is importable. The build refuses an output read too: nothing at the call has that
   output. Owner question 10.
3. The plan says each excluding rule gives a diagnostic that states the rule, and that a `WHEN`
   target keeps one dot. A target of three names gives the parser's message (GAP-09).
4. The plan names two first-dot splits in `e2e/`. A third limit was the `{path}` parameter type.

## The verifier and the retired crate (`retire-runtime.md`)

`retire-runtime` ported the crate's verifier to `src/verify.ts`, put it before `toWasm`, `init` and
`evaluate`, gave a module's limits their own refusals, and deleted the crate. The suite starts from
source, and the compiler writes no bytecode that the verifier refuses, so most of its rules are
reached only by hand-built bytecode in vitest. The rows of the module limits are WASM-12..16, the
short record of `evaluate` is IN-22, the blend that a test of the crate held is BR-06, and the two new
sentences have HARN-22 and HARN-23.

| id | case | expected | covered by |
|----|------|----------|------------|
| VER-01 | hand-built bytecode that breaks a rule of Proof A, or of the operands: each of the fifteen codes, each from a baseline that passes | the rule's code, and no other (Part 5 §06; `retire-runtime` Requirements) | n/a: no sentence builds bytecode. `test/verify.test.ts`, `verify: proof A` |
| VER-02 | a call cycle, an empty program, a bad output table, a bad block table, a block that reads its own or a later snapshot, also through a call; a chain of 100,000 functions | `call_graph_cycle`, `no_functions`, `output_*`, `block_*`; the chain passes and does not overflow the stack | n/a: no sentence builds bytecode. `test/verify.test.ts`, `verify: tables` |
| VER-03 | a fact stated twice that disagrees: a read-set, a block slot, a `using` slot, the record width, a kind id, an input path, a `computed` argument | `read_set_mismatch`, `bad_slot`, `bad_kind_id`, `bad_input_path`, `output_*` (RFC, What the verifier refuses) | n/a: no sentence builds bytecode. `test/verify.test.ts`, `verify: fields` |
| VER-04 | every program that the compiler writes, from the examples and from every scenario of this suite | accepted: no path newly refuses compiler output (RFC Requirements, non-functional). The suite's own runs on both backends pass with no value edited | n/a: a property of the whole corpus. `test/verify.test.ts`, `it accepts every program of the examples and the behaviour suite that compiles` (1,600 texts, 710 compile, 77 of many files) |
| VER-05 | the three entry points on each hand-built fault | `toWasm` gives a diagnostic of kind `verify` with the code and does not throw; `init` and `evaluate` throw `VerifyError` with the code (OQ8) | n/a: no sentence builds bytecode. `test/verify.test.ts`, `verify: guards` |
| VER-06 | an example with one value changed: an operand, an op name, a function field, a slot, a path | refused with a stable code, or runs to the end on `init`, `evaluate` and the module, with no other throw and no trap (RFC Requirements) | n/a: a sweep, 150 mutants per example. `test/verify.test.ts`, `an example with one changed instruction or field is refused, or it runs to the end`. Offline 2026-12-01: 18,000 mutants, 12,936 refused, 5,064 ran, 0 faults |
| VER-07 | two faults at once: a verifier rule beside a module limit; a module limit beside a jump outside the branch shape | the verifier answers first, then the limit, then the shape (RFC, What only `toWasm` refuses) | n/a: no sentence builds bytecode. `test/verify.test.ts`, `the order of the refusals` |
| VER-08 | a sound jump outside the shape the compiler writes for an `if` | `toWasm` gives `bad_branch_shape`; `evaluate` runs it | n/a: no sentence builds bytecode. `test/verify.test.ts`, `a forward jump outside the branch shape gives bad_branch_shape` |
| VER-09 | a `.wasm` file from another source; bytecode a host changes after `init`; two input names swapped | not checked: the engine's validator is a foreign module's only check; the verifier reads the bytecode at `init`; a fact stated once cannot disagree (RFC Non-goals) | gap P3: non-goals of `retire-runtime`, accepted with OQ1 |
| VER-10 | each of the 55 tests of the deleted crate | its fact is checked by a scenario or a vitest test, or it is dropped with the reason (size limits, bounds, the bit set) | n/a: `.claude/tasks/retire-runtime.md`, `## Test map` |
| VER-11 | the first `draw` of a module with many leaves | 1.2 s at 10,000 leaves, 6.6 s at 20,000, 33.5 s at 30,000 (measured 2026-12-01, Node 22.23): the engine compiles `$fill`, which holds one local per leaf, on its first call. `toWasm` takes 93 ms to 278 ms | gap P3: no sentence states a time. Not caused by `retire-runtime`; found while measuring WASM-15 |

### How the verifier rows were derived (`retire-runtime.md`, built 2026-12-01)

**Sources.** Every expected value comes from the RFC (its rules and Requirements, settled by the
owner in OQ1–OQ8), from the WebAssembly JavaScript Interface §8 for the three limits, and from the
handbook for the values of WASM-12..14, IN-22 and BR-06. None comes from a run.

**The four tables (§2).** No language form changed, so the form card, the stage order of the
compiler and the name-resolution table have no new cell. The lifecycle gained one arrow before
`init` and `toWasm`: a refusal by the verifier. Its cells are VER-05 (compile, then init or
`toWasm` refused) and VER-04 (every compiled program passes).

**The matrix (§3).** 3.1 numbers: the counts of the limits are integers, and each limit has the
cell at it and one past it (1,000 and 1,001 parameters; 50,000 and 50,001 locals; 7,654,317 and
7,654,323 bytes); IN-22 has 0, 1 and 2 of a width of 3, and the full width. 3.2 names: the tables
of the verifier are a `Set`, a `Map` and `indexOf`, never a plain object, and `KNOWN` reads own
keys only (`toString` is `unknown_op`, VER-01); the inherited-name scenarios of the suite (OUT-07..10,
IN-10..12, OBJ-08, DELTA-25) now pass through the verifier on both backends. 3.3 syntax: no new
syntax. 3.5 size: VER-02 (a chain of 100,000), WASM-12..16, VER-11. 3.6 host input: IN-22. 3.7
lifecycle: VER-05. 3.8 stage order: VER-07. 3.9 the result: a refusal gives no module, and the
step reads the code, not the message. 3.10, 3.11: the two paths are compared in vitest, not here
(§3.11). 3.12: no new form.

**Traceability.** RFC Requirements → rows:

| requirement | rows |
|-------------|------|
| a distinct stable code per rule | VER-01..03; `each code is distinct` |
| `toWasm`, `init` and `evaluate` verify first | VER-05, VER-07 |
| every program the compiler writes is accepted | VER-04 |
| one changed value: no other throw, no trap, no endless run | VER-06 |
| a module rule gives a diagnostic and no module | WASM-12..16, VER-08 |
| `input_too_short`; `EvaluateError` exported | IN-22, HARN-23 |
| the crate and the harness deleted; no command of the crate in the gate | the phase 8 greps (RFC); `package.json` |
| each test of the crate has a row in the map | VER-10 |
| no value of a compiler-written program changes | every scenario, unedited, on both backends |

**Defects.** None filed. D19 was repaired in phase 4, D1 closed with the crate in phase 8 (board).

**Disagreements.** The handbook said "the twenty-five errors" against 27 codes in the crate; Part 5 now
lists the 27 TypeScript codes. The RFC's two rules for `computed` arguments and its
`bad_input_path` are the agent's reading of OQ7 (a): owner question 20.

**Negative controls**, each put in and reverted, each red: the jump-to-itself case with `target <
pc` (VER-01); `bj > bi` in the block order (VER-02); a computed argument blind to dynamic slots
(VER-03); `MAX_LOCALS` + 1 (WASM-15: two tests); the verifier blinded to `bad_state_index` (three
guard tests); `toWasm` without the verifier (VER-06's sweep, with untyped throws); a wrong code and
a wrong value in `wasm-limits.feature`; the refusal sentence on a module that builds; a wrong code
and the full width in IN-22; a wrong value in BR-06. The two new sentences each have three
`@must-fail` scenarios (HARN-22, HARN-23).

**Test-design findings.** The sweep of VER-06 did not go red when only `bad_state_index` was
blinded: `read_set_mismatch` refuses the same mutants. A second control (the verifier removed from
`toWasm`) shows the sweep can fail. The corpus helper asserts its own size, so a resolver that
fails cannot shrink the corpus unseen. `math: the definition`, `each function stays under one
unit…` took 4.2 s alone against vitest's 5 s default, and timed out once beside the new tests: it
has an explicit 30 s limit now.

**Faults seen in the tree that this change did not cause.** VER-11. Removing the root `dist/` line
of `.gitignore` (the output of the deleted `build:wasm`) un-ignored the extension's bundle,
`editors/vscode/dist/`; it is ignored by its own path now.

## The npm package (`publish-package.md`)

`publish-package` made the package installable and publishable: the layout points at `out/src/…`,
the worker ships beside the entry, `guide/` ships beside the README with the generated `guide/api/`
reference inside it (Q8 (b), decision 116), the manifest names the license, and `prepublishOnly`
rebuilds before it checks. The suite starts from source and never runs `npm`, so every row here is
`n/a`: `test/package.test.ts` builds, packs, and unpacks the tarball into a scratch
`node_modules/@i7r.tech/moveby-lang`, with `langium` symlinked from the repository — no network —
and reads the package as a user's install would. Expected values come from the plan's phases and
decisions 90–96 and 116; npm's own rules are Tier 2 (`npm docs`, "package.json", "files",
`npm publish`).

| id | case | expected | covered by |
|----|------|----------|------------|
| PKG-01 | the packed file list | every path is in the allowed set (`README.md`, `LICENSE`, `package.json`, `src/**`, `out/src/**`, `guide/**`), and the three fixed files ship (plan ph2 step 4) | n/a: no sentence runs `npm`. `test/package.test.ts`, `package: the file list is the allowed set` |
| PKG-02 | the manifest a user installs | `name` is `@i7r.tech/moveby-lang`, `license` is `Apache-2.0`, `engines.node` is `>=22.0.0`, `description` is the named-outputs text (decisions 91–93; plan ph2 step 1) | n/a: no sentence runs `npm`. `test/package.test.ts`, `package: package.json names a license, the engines and a current description` |
| PKG-03 | the built package loads by its name on Node | `compileSource` compiles, `init(...).draw({})` gives `{ y: 2 }` (plan ph1 step 4; D21 closed) | n/a: no sentence runs `npm`. `test/package.test.ts`, `package: the built package loads by name on node` |
| PKG-04 | a program nested 60 deep, from the package | compiles — the worker file sits beside `out/src/index.js` (plan ph1; the pre-fix symptom was the missing-module diagnostic) | n/a: no sentence runs `npm`. `test/package.test.ts`, `package: a program nested 60 deep compiles from the package` |
| PKG-05 | every relative link in the packed README | resolves to a file inside the package; absolute URLs are a reader's business (plan ph2 step 2, Q4 b) | n/a: no sentence reads the packed README. `test/package.test.ts`, `package: every relative link in the packed README resolves inside the package` |
| PKG-06 | no packed file cites a private path | no packed file's text contains `.claude` (plan ph2 step 3, Q7 b: the comments say the rule, not the source) | n/a: no sentence runs `npm`. `test/package.test.ts`, `package: no packed file cites a .claude path` |
| PKG-07 | the public surface, pinned | the built `out/src/index.js` exports exactly the 24 pinned names, none missing, none extra (plan ph3 step 1; a name removed after the first publish is a breaking change) | n/a: no sentence runs `npm`. `test/package.test.ts`, `package: the export names are the pinned list` |
| PKG-08 | the publish guard | `prepublishOnly` runs `npm run build`, then `npm run docs:api`, then `npm run check`, in that order — a stale `out/` or a stale `guide/api/` cannot reach the registry (plan ph4 step 1; Q8 b, decision 116) | n/a: no sentence runs `npm`. `test/package.test.ts`, `package: the publish script rebuilds before it checks` |
| PKG-09 | the shipped types | resolve for a strict consumer (`skipLibCheck` off, `lib: ES2022`), under `nodenext` and under `bundler` (plan ph1 test gate; the RFC's Context measurement) | n/a: no sentence runs `tsc`. `test/package.test.ts`, `package: the types resolve for a nodenext consumer with skipLibCheck off` |
| PKG-10 | a missing using value, from the package's `init` | `InitError` with `code: 'using_missing'`, the leaf's path in `path`, and `name` at the default `Error` (decision 95; D22 closed) | n/a: the steps read the code only. `test/compile.test.ts`, `init: a missing using value gives an InitError with path`; `test/wasm.test.ts`, the wasm twin; NA-02 |
| PKG-11 | `prepublishOnly` actually runs — the whole chain, on a real publish | the publish aborts when any of its three steps fails (plan ph4; Q8 b) | gap P3: the chain is minutes, and no sentence runs `npm`. The owner's checklist step 3 (`npm publish --dry-run`, read the file list) is the human check; `prepublishOnly` runs it for real at publish. PKG-08 holds the script's shape |

Derivation notes, `publish-package`:

- **No sentence was added.** The vocabulary stays at sixteen: the suite drives `src/` through the
  public API, and every case of this area starts at `npm pack`. A sentence for one area is the
  thing §04 forbids.
- **Positive controls.** Each refusal-side test in the area is paired inside the same test file
  with a passing state: PKG-01's allowed set is read off a tarball that also proves PKG-03 loads;
  PKG-06's scan runs over the same packing that PKG-01 whitelists; PKG-07's pin asserts both
  directions (no extra, none missing) beside the loads-by-name control.
- **`is` vs `is about`.** No frame is drawn in this area; the one numeric expectation (PKG-03's
  `{"y":2}`) is exact `f32` arithmetic on both backends, so `is` holds.
- **What the suite keeps owning.** `guide.test.ts` stays the guard of the guide's truth (every
  `file:` block byte-identical, every `output:` block what the example prints, every relative link
  resolvable) — the packed-README test (PKG-05) covers the shipped copy, not the repository's.

Traceability, `publish-package` — each phase's test gate maps to its rows:

| the plan says | rows |
|---------------|------|
| ph1: the layout, the worker beside `out/src/index.js`, no private path, types resolve | PKG-01, PKG-03..05, PKG-09; D21 closed (board) |
| ph2: the contents — name, license, description, `guide/` + `guide/api/` ship, links resolve, comments clean | PKG-01, PKG-02, PKG-05, PKG-06; Q4/Q7/Q8 b (decisions 93, 96, 116) |
| ph3: the public surface — the 24 names pinned, D22 fixed | PKG-07, PKG-10, NA-02; decision 95 |
| ph4: the publish guard, the §10 test table | PKG-08; the test table in `CLAUDE.md` §10 |
| D23 (a browser entry point) | non-goal, stays open (board; guide B5) |

Negative controls, run once red and then restored (the fault is named; the test that caught it):

| # | the fault | the test that went red |
|---|-----------|------------------------|
| NC1 (ph1) | the build's worker copy pointed back at `out/` | `a program nested 60 deep` — D21's exact symptom; also proves 60 deep engages the worker in plain node |
| NC2 (ph1) | `exports` default back at `./out/index.js` | `the built package loads by name on node` |
| NC3 (ph1) | `.claude` added to `files` | `the packed file list holds no private path` (the phase-1 test, since replaced by PKG-01) |
| NC4 (ph1) | a shipped `.d.ts` naming `WebAssembly`, which does not ship | the consumer check — `Cannot find namespace 'WebAssembly'` with `skipLibCheck` off |
| NC5 (ph2) | `CLAUDE.md` added to `files` | `the file list is the allowed set` |
| NC6 (ph2) | the old description restored | `package.json names a license, the engines and a current description` |
| NC7 (ph2) | a dangling `guide/` link in the README | `every relative link in the packed README resolves` |
| NC8 (ph2) | a `.claude` citation injected into `src/fold.ts` | `no packed file cites a .claude path` |
| NC9 (ph3) | a bogus export added to `src/index.ts` | `the export names are the pinned list` (`no export outside the pin`) |
| NC10 (ph3) | the constructor flipped back to `readonly name` | `init: a missing using value gives an InitError with path` |
| NC11 (ph4) | `check` moved before `build` in `prepublishOnly` | `the publish script rebuilds before it checks` |

Test-design findings, `publish-package`:

- A wrong `exports["."].types` pointer is masked: TypeScript falls through to the `default`
  condition's sibling `.d.ts`. PKG-09 therefore pins the shipped `.d.ts` files themselves, not the
  pointer (found at ph1's NC4 design).
- A subclass that never sets `name` keeps `'Error'`, not the class name — the D22 test first
  expected `'InitError'` and went red against correct code. `DrawError` already showed the shape.
- NC8's injected line survived its restore (the control script backed up two of the three files it
  touched); the packed-file scan itself caught the residue on the next run. The later controls
  back up every file they touch.

Gaps, `publish-package`: **PKG-11** (P3), in the table above. No other gap: the suite never
touches `npm`, so nothing else here can be a scenario.

Disagreements: the handbook (`docs/02-language.md:114`) already said `InitError` carries "the
leaf's path" while the code carried it in `name` — resolved in the code's favour by decision 95
(`publish-package` ph3). The guide's `troubleshooting.md` said the opposite (B2); its row is
corrected and the known-issue entry removed.

## Not reached by this suite

The vocabulary is sixteen registrations. A case it cannot express stays out of Gherkin.

| id | case | covered by |
|----|------|------------|
| NA-01 | the content of the manifest | n/a: no sentence reads it. `test/compile.test.ts`, `manifest` |
| NA-02 | the missing path that `InitError` carries | n/a: the steps read the code only. `test/compile.test.ts`, `init:` — `path` names the leaf, and `name` stays the default `Error` (D22 fixed before the first publish, `publish-package` ph3; decision 95) |
| NA-03 | `init` ignores a value that the program does not declare | n/a: the input step refuses unknown names. `test/compile.test.ts`, `using inputs` |
| NA-04 | a record that is too short, through `draw` | n/a: the draw step always sends every field; IN-22 sends a short record to `evaluate`. `test/compile.test.ts`, `draw skips unchanged leaves`: a short record throws, also after a cached frame, and in a `delta` program it leaves the instance as it was (defect D18) |
| NA-05 | a cycle suppresses the later diagnostics | n/a: no sentence asserts that a message is missing. `test/compile.test.ts`, `no recursion` |
| NA-06 | the retired crate gives the same values, and the same read-sets | n/a: retired with the crate (`retire-runtime`). The verifier compares each `reads` with its own walk (`read_set_mismatch`, `test/verify.test.ts`) |
| NA-07 | defect D1, `NaN` in the retired crate's `max` and `min` | n/a: closed with the crate (`retire-runtime`). BIF-04 holds the rule on both backends |
| NA-08 | the size ceilings of the verifier | n/a: the verifier has none (`retire-runtime` OQ6). The module's limits are WASM-12..16 |
| NA-09 | a compile with no resolver, and a resolver that throws or returns a promise | n/a: the compile step always gives a resolver over the disk. `test/modules.test.ts`, `modules: import` |
| NA-10 | concurrent `compileSource` calls | n/a: parsing is synchronous. Probed once, 200 calls, no cross-talk |
| NA-11 | anything that needs input and output, an identity or a clock | n/a: a program is a pure function of its inputs |
| GAP-02 | a compile that throws spoils the next compile. **Defect D10** | gap P1: the throwing step ends the scenario. No test in the tree |
| GAP-03 | parse time doubles and more with each level of nested calls. **Defect D12** | gap P1: no sentence states a time. No test in the tree |
| GAP-04 | a static value of the wrong type, such as `null` or a string — closed at the API by `nested-inputs`: `init` refuses a leaf that is not a number (`using_missing`), as `draw` refuses one (`dynamic_missing`); NEST-14/15 hold it in vitest | gap P3: the steps cannot send one, so no scenario exercises it |
| GAP-05 | the `at` of a diagnostic | gap P3: no sentence reads it |
| GAP-06 | a catalogue row whose id is not of the form `XX-99`: `cases:check` skips it and reports nothing (`e2e/scripts/cases.mjs:14`, `:22`) | gap P3: found 2026-11-30, when eight `FOLD-N` rows were invisible to the count. A row that names a feature file is still caught, through its scenario; an `n/a` or `gap` row of another shape is not. No test for the checker |
| GAP-07 | compile time grows with the square of the depth of a chain of files (12,000 chained moves: 11 s; imports: 31 s), and two named moves at each level double the program at each level (17 levels: 65,536 outputs, 3 s). No ceiling and no diagnostic | gap P3: no sentence states a time. Measured 2026-12-01 |
| GAP-08 | the extension's bundle has no deep-stack thread: a file too deep for the main stack gives no links and no navigation. `dist/parse-worker.mjs` imports `./index.js`, which the build does not write (`editors/vscode/package.json`, `build`; `src/parse-worker.mjs`). **Defect D20** | gap P1: no sentence drives the editor. No test anywhere |
| GAP-09 | a `WHEN` target of three names (`a.board.alpha`) gives the parser's message, which states no rule | gap P3: MOD-25 pins the parse diagnostic |
| NA-12 | `stats()` is a fresh copy, and a later `draw` does not change it | n/a: no sentence writes into a record. `test/compile.test.ts`, `draw skips unchanged leaves` |
| NA-13 | a host that writes into its state object between two draws, or into a frame it was given | n/a: no sentence writes into a record. `test/compile.test.ts`, `draw skips unchanged leaves` |
| NA-14 | a state value that changes only below `f32` precision; an extra state value that changes | n/a: the state table rounds to `f32`, and sends exactly the declared fields. `test/compile.test.ts`, `draw skips unchanged leaves` |
| NA-15 | `reset()` with the leaf cache: the change test is built after the snapshot step | n/a: no sentence resets an instance. `test/compile.test.ts`, `draw skips unchanged leaves` and `delta: host` |
| NA-16 | `draw` against the stateless `evaluate`: 200 seeded frames of every example, bit for bit | n/a: no sentence calls `evaluate`. `test/compile.test.ts`, `draw skips unchanged leaves` and `draw reads stored leaves`. |
| NA-17 | the shape of `reads` on the bytecode: ascending, each once, through every call | n/a: no sentence reads bytecode. `test/compile.test.ts`, `leaf reads` |
| NA-18 | `manifest.blocks`: each `delta` block's file index beside its `file:line`, in file order; `[]` with no block | n/a: no sentence reads the manifest. `test/compile.test.ts`, `the manifest maps each block's index to its file:line, in file order`; `test/wasm.test.ts`, `wasm: delta` |

## Open questions for the owner

Each of these is a **pinned** row, or a place where two sources disagree.

1. OBJ-03: is a backslash in a kind string an escape, or a plain character?
2. WHEN-05: should one block that names a target twice be an error?
3. NUM-02: should a literal above the `f32` range be a diagnostic?
4. BIF-06: what should `clamp` give when `lo > hi`?
5. NUM-08: the handbook §09 says that a declared `e6` gives the first-order error. A
   zero-parameter `e6` does not. Which should change?
6. INT-04: `interpolate` of a `NaN` input gives the output end `d`, so a fault in the input is hidden.
   Should it give `NaN`, like `max`, `min` and `clamp`?
7. Closed 2026-11-30: D13 and D14 were repaired, and the handbook stands.
8. Closed 2026-11-30: the owner ruled `1`. IEEE `pow` and the retired crate stand; `evaluate`
   special-cases ±1 to a NaN or infinite power; OP-07 asserts `1`.
9. MEMO-23: a `delta` block's condition enters a leaf it reads once per frame, and `calls`
   counts it, so `runs + calls` is the number of times a leaf's code ran. The plan defines
   `calls` as every entry through a `Call` that misses the memo, and the step's entry is one.
   Confirm, or exclude the step's entries from the count.
10. MOD-03: an imported function that reads an **output** of its file is refused. The plan names
    inputs only. Confirm, or say what such a read would mean.
11. MOD-06: `import` brings only the `let`s the named file declares, not the names it imports.
    Confirm, or allow a file to pass a name on.
12. MOD-42: one input given twice is refused, also `atlas, atlas.tree = oak`. Should a leaf
    override its group?
13. MOD-56: a `with` value may not reach an output, directly or through a `let`, also one whose
    value never changes. OQ8 says "a `let` with no `dynamic`
    read"; the Decision says a value "cannot read a value of the frame". Confirm the stricter one.
14. MOD-61: what the manifest shows for a kind argument of a moved file. The build lists the
    root's path (`{ using }`) for a passed leaf, the number for a literal, and
    `{ computed: <leaf of the moved file> }` for an expression. No source settles the third.
15. A computed kind argument adds no host-table form: tag `0x02` names a memory word, which can
    now lie past the input record (`given[]`). The version stays 2, and an older `loadWasm` reads
    it correctly. A host that looks the slot up in its own list of using values would not. Bump
    the version?
16. Two unnamed moves whose files each hold `move … as p` are refused, also when no key is
    equal: one namespace holds every move name. Confirm.
17. math-stackify amended `CLAUDE.md` §10, Numbers, to "the same operations on the same
    operands", and the module now runs the list in stack form (`stackify` in `src/wasm.ts`).
    Four doc lines still state the old mechanism — `README.md` ("run one list of exact
    operations from `src/math.ts` on both"), `docs/07-testing.md` ("run one list of exact
    steps … on both"), `docs/06-runtime.md` ("`evaluate` runs that list, and `toWasm` encodes
    it into the module"), and `docs/04-bytecode.md`'s `Pow` row (the same). The bits claim
    holds; the mechanism claim is stale. The docs were outside the plan's write-set. Reword
    them to match §10?
17. MOD-19: a moved file with no output is accepted in silence. Should it be a diagnostic?
18. MOD-25 and GAP-09: should a `WHEN` target of three names parse, so that the compiler can
    state the rule?
19. `Manifest.blocks[].instance` is new: the prefix without its dot, and absent for a block of
    the root or of an unnamed move. Confirm the shape.
20. `retire-runtime`: the agent read OQ7 (a) to cover the `computed` kind argument (its function
    is in range, takes no parameter, and reads only `using` slots) and to add `bad_input_path`.
    Confirm, or remove the rules.

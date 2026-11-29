# Behaviour case catalogue

Every behaviour the end-to-end suite answers for, and every one it cannot reach. `npm run
cases:check` keeps this file and the feature files in step: a covered row has a scenario that
carries its id as a tag, and every scenario carries the id of one row.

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
| OUT-05 | state, static inputs and `let` functions in the frame | absent | outputs.feature |
| OUT-06 | `$kind` and `$args` on a field | absent | outputs.feature |
| OUT-07 | names a plain object inherits | absent from the frame | outputs.feature |
| OUT-08 | an output named like an object built-in | present with its value | outputs.feature |
| OUT-09 | an output named `__proto__` | present with its value | outputs.feature |
| OUT-10 | a property named `__proto__` | present with its value | outputs.feature |
| OUT-11 | names that start like a keyword, and lowercase `when` | ordinary names | outputs.feature |
| OBJ-01 | a call kind | `$kind` is the call name, `$args` the literals, numbers as `f32` | outputs.feature |
| OBJ-02 | quotes, commas, comment marks, non-ASCII, spaces in a kind string | carried unchanged | outputs.feature |
| OBJ-03 | a backslash in a kind string | **pinned**: read as an escape | outputs.feature |
| OBJ-04 | a name kind | `$kind` is the static value, no `$args` | outputs.feature |
| OBJ-05 | the static value of a name kind at its extremes | rounded to `f32`, `-0`, `NaN`, infinities carried | outputs.feature |
| OBJ-06 | two objects of one static kind | each has the value and its own properties | outputs.feature |
| OBJ-07 | a call name that repeats a builtin or a function | not checked | outputs.feature |

## Reads and name resolution

| id | case | expected | covered by |
|----|------|----------|------------|
| RD-01 | a field, a property or a `let` read by name, in either declaration order | the value | reads.feature |
| RD-02 | a bare sibling name, before or after its declaration | the sibling's value | reads.feature |
| RD-03 | a dotted read of the object's own property | the value | reads.feature |
| RD-04 | a sibling with the name of a `let` or a field | the sibling wins | reads.feature |
| RD-05 | a sibling with the name of a state field or static input | the sibling wins | reads.feature |
| RD-06 | a call of a shadowed zero-parameter `let` | reaches the function | reads.feature |
| RD-07 | a `let` body that names a sibling's spelling | reads the top level | reads.feature |
| RD-08 | a local with the name of a sibling or an input | the local wins | reads.feature |
| RD-09 | a dotted read beside a local of the object's name | the object's property | reads.feature |
| RD-10 | one output read by several readers | the same value for each | reads.feature |

## WHEN

| id | case | expected | covered by |
|----|------|----------|------------|
| WHEN-01 | below, at and above each edge, with `NaN` and infinities | the override applies only while the condition holds | when.feature |
| WHEN-02 | the condition turns true, then false | the rest value returns | when.feature |
| WHEN-03 | the condition value | only `0` and `-0` are false, `NaN` is true | when.feature |
| WHEN-04 | several blocks on one target | the later block in the file wins | when.feature |
| WHEN-05 | one block that names a target twice | **pinned**: the later entry wins | when.feature |
| WHEN-06 | a bare name in a `WHEN` | the top-level name, not the sibling | when.feature |
| WHEN-07 | a dotted sibling read in a `WHEN` | the sibling | when.feature |
| WHEN-08 | a reader of an overridden output | sees the override | when.feature |
| WHEN-09 | a binding in a condition or value | stays in its expression | when.feature |
| WHEN-10 | an override on an object with a name kind | the property changes, `$kind` does not | when.feature |
| WHEN-11 | a target that is not an output | a diagnostic that names the target | when.feature |
| WHEN-12 | a `WHEN` that reads its own target | a cycle diagnostic | when.feature |
| WHEN-13 | a bare property name in a condition | unknown name | when.feature |
| WHEN-14 | an empty or incomplete block | a parse diagnostic | when.feature |

## Inputs and init

| id | case | expected | covered by |
|----|------|----------|------------|
| IN-01 | state rows in any order | bound by name | inputs.feature |
| IN-02 | state and static inputs together | each in its own slot | inputs.feature |
| IN-03 | static inputs and no state | runs | inputs.feature |
| IN-04 | a state value at the edges of `f32` | the nearest `f32`, overflow to infinity | inputs.feature |
| IN-05 | one of two static inputs missing | `static_input_missing` | inputs.feature |
| IN-06 | no static value at all | `static_input_missing` | inputs.feature |
| IN-07 | a declared static input that nothing reads | still required | inputs.feature |
| IN-08 | one instance over several frames | the static values stay | inputs.feature |
| IN-09 | a second init | new values, old frames unchanged | inputs.feature |
| IN-10 | a state field named like an object built-in | read | inputs.feature |
| IN-11 | a supplied static input named like an object built-in | read | inputs.feature |
| IN-12 | a missing static input named like an object built-in | `static_input_missing` | inputs.feature |
| IN-13 | an empty or malformed input declaration | a parse diagnostic | inputs.feature |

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

## Operators and implicit multiplication

| id | case | expected | covered by |
|----|------|----------|------------|
| OP-01 | each arithmetic operator, with the edges of `^` | its value | operators.feature |
| OP-02 | precedence, associativity, grouping | handbook §05 | operators.feature |
| OP-03 | five comparisons below, at and above, and with `NaN` | `1` or `0` | operators.feature |
| OP-04 | `-0 == 0`, `NaN == NaN`, two values that round together | `1`, `0`, `1` | operators.feature |
| OP-05 | a chain, or an operator the language has not | a diagnostic | operators.feature |
| OP-06 | an incomplete or unbalanced expression | a parse diagnostic | operators.feature |
| JUX-01 | a term next to a term | their product | operators.feature |
| JUX-02 | juxtaposition against unary minus, power and division | juxtaposition binds tightest | operators.feature |
| JUX-03 | `2 -3` | a subtraction | operators.feature |
| JUX-04 | a number name next to parentheses | the first-order error | operators.feature |

## Builtins

| id | case | expected | covered by |
|----|------|----------|------------|
| BIF-01 | the exact builtins, at and across their edges | handbook §06 | builtins.feature |
| BIF-02 | `sqrt`, `sin`, `cos`, `exp` | the value to six decimals | builtins.feature |
| BIF-03 | arguments outside the domain | IEEE 754 values, no error | builtins.feature |
| BIF-04 | `NaN` into `max`, `min`, `clamp` | `NaN` (owner ruling) | builtins.feature |
| BIF-05 | `NaN` into `step` and `select` | the comparison is false | builtins.feature |
| BIF-06 | `clamp` with `lo > hi` | **pinned**: `hi` | builtins.feature |
| BIF-07 | `mix` rounding of `1 - t` | per-step `f32` | builtins.feature |
| BIF-08 | one argument too few or too many, all twelve | an arity diagnostic | builtins.feature |
| BIF-09 | a function with the name of a builtin | a compile error (owner ruling) | builtins.feature |
| BIF-10 | a number name that repeats a builtin | legal | builtins.feature |
| BIF-11 | a builtin read as a value | unknown name | builtins.feature |

## Branches

| id | case | expected | covered by |
|----|------|----------|------------|
| BR-01 | the condition value | only `0` and `-0` take `else` | branches.feature |
| BR-02 | a chain at each edge | one arm | branches.feature |
| BR-03 | a branch in a condition, an operand, an argument, an arm, a binding | its value | branches.feature |
| BR-04 | branches between operands, taken and not | the operands stay in order | branches.feature |
| BR-05 | a missing part, or a bare `if` as an operand | a parse diagnostic | branches.feature |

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
| INT-26 | more frame slots or call depth than the verifier allows | gap P2: `compile` and `evaluate` accept the program, `runtime/` rejects it. No test for `interpolate` |
| INT-27 | a curve clause that is not one name: a number, a dotted name, a list, two clauses, a call, an expression, a character outside `ID` | a parse or lexer diagnostic | interpolate.feature |
| INT-28 | each reserved word as the curve | a parse diagnostic | interpolate.feature |
| INT-29 | a curve clause beside a program name of the same spelling | the clause names the curve, the name keeps its value; a declared `wobly` is still no curve | interpolate.feature |
| INT-30 | every curve in one program | each gives its own value | interpolate.feature |
| INT-31 | an `interpolate` in a function whose parameters come in another order than the operands | the parameters' values | interpolate.feature |
| INT-32 | in a call argument, the three parts of `if`, both parts of `let … in`, a function body | its value | interpolate.feature |
| INT-33 | operands that read a local, a sibling, a state field, a static input, a `let`, a builtin call and a dotted name; a bare name in a `WHEN` | handbook §07: the sibling wins in the block, the top level in the `WHEN` | interpolate.feature |
| INT-34 | a chain and a diamond of reads through `interpolate`, a reader before its source | the values | interpolate.feature |
| INT-35 | the line and `u` at values that round | per-step `f32` in the lowering's order, not `mix` and not one rounding | interpolate.feature |
| INT-36 | a range or a move longer than the `f32` range | IEEE 754 values: `c` inside, `d` at `b`, infinity on the line | interpolate.feature |
| INT-37 | `interpolate` 20 and 200 deep, and the compile after it | compiles, never throws, gives the value; the next program is unaffected | interpolate.feature |
| INT-38 | ten `interpolate` side by side in one output | the value | interpolate.feature |
| INT-39 | a compile after a refused `interpolate` program | not affected | interpolate.feature |
| INT-40 | an empty range at zero, with either sign on each end except `+0..-0` | the step of INT-03 | interpolate.feature |
| INT-41 | an empty range from `+0` to `-0`, also `k..-k` at `k = 0` | the step of INT-03: `c` before `a`, `d` after. **Defect D13** | interpolate.feature |
| INT-42 | infinite bounds, at and outside the ends, and inside an infinite range | the end value; inside, the value of the lowering | interpolate.feature |
| INT-43 | an input at the infinite `a` of a range that is not empty; `+Infinity..+Infinity` at a finite input | `c`. **Defect D14** | interpolate.feature |
| INT-44 | comments and line breaks between the form's tokens | ignored; a line comment can hide the curve clause | interpolate.feature |
| INT-45 | `wobbly`, `stiff` and `noWobble` in the Rust runtime | gap P3: no program in `examples/` uses them, so the differential harness never runs them. One line per curve in `examples/interpolate.moveby` closes it |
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
lowering gives it. D13 and D14 are the cells where the two disagree.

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
form adds no init fault: a static input in a bound is read like any other (IN-05).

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
| exactly `c` at and before `a`, exactly `d` at and after `b`, every curve | INT-01, INT-02, INT-04, INT-11, INT-42. Broken by D14: INT-43 |
| `a == b` is a step, in both evaluators | INT-03, INT-18, INT-40. Broken by D13: INT-41 |
| each curve matches its stretched closed form | INT-10, INT-12, INT-30 |
| within 0.01% of the move just before `b` | INT-24 |
| a nested form leaves the outer values | INT-07 |
| an unknown curve is a diagnostic that names the curves | INT-14, INT-27, INT-28 |
| a curve name stays a legal name | INT-15, INT-29 |
| `runtime/src` does not change | n/a: `git diff runtime/src` |
| one helper per curve used | n/a: vitest `two uses of one curve emit one helper` |
| no helper in the result or the manifest | INT-25, INT-46 |
| the differential covers one linear and one spring form | EX-06, `scripts/differential.mjs`. INT-45 for the rest |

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

The 8 `@bug` scenarios of D13 and D14 fail with their stated symptoms.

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
| FN-01 | arguments by position, nested calls, calls from bodies with locals | the value | bindings.feature |
| FN-02 | a parameter with the name of an input or output | the parameter wins | bindings.feature |
| FN-03 | a body that reads inputs and outputs | their values | bindings.feature |
| FN-04 | a function mentioned without a call | the first-order error | bindings.feature |
| FN-05 | a call of something that is not a function | a diagnostic that names what it is | bindings.feature |
| FN-06 | a user call with a wrong argument count | an arity diagnostic | bindings.feature |
| FN-07 | a function named like an object built-in | callable | bindings.feature |
| FN-08 | a call of an undeclared object built-in name | unknown function | bindings.feature |
| FN-09 | a zero-parameter one read by name | its value | bindings.feature |
| FN-10 | a lambda or a curried form | a parse diagnostic | bindings.feature |

## Diagnostics

| id | case | expected | covered by |
|----|------|----------|------------|
| DIAG-01 | no output | a diagnostic | diagnostics.feature |
| DIAG-02 | each duplicate declaration | a diagnostic that names it | diagnostics.feature |
| DIAG-03 | one name in two top-level declarations, each pair | the one-namespace diagnostic | diagnostics.feature |
| DIAG-04 | a bare kind that is no static input | a diagnostic | diagnostics.feature |
| DIAG-05 | a call-kind argument that is no literal, or none | a parse diagnostic | diagnostics.feature |
| DIAG-06 | an unterminated string, or an escaped quote | a lexer diagnostic | diagnostics.feature |
| DIAG-07 | a malformed object | a parse diagnostic | diagnostics.feature |
| DIAG-08 | each reserved word as a name | a parse diagnostic | diagnostics.feature |
| DIAG-09 | a name outside the `ID` terminal | a diagnostic | diagnostics.feature |
| DIAG-10 | a property named `$kind` or `$args` | a lexer diagnostic | diagnostics.feature |
| DIAG-11 | an unknown name, property or object | a diagnostic that names it | diagnostics.feature |
| DIAG-12 | two unknown names | both reported | diagnostics.feature |
| DIAG-13 | each shape of recursion, through functions, fields, properties, `WHEN` | a diagnostic that names the cycle | diagnostics.feature |
| DIAG-14 | a diamond of reads | compiles | diagnostics.feature |
| DIAG-15 | a duplicate and an unknown name together | the duplicate is reported | diagnostics.feature |
| DIAG-16 | a call of an imported name | unknown function | diagnostics.feature |
| DIAG-17 | an unused import | no effect | diagnostics.feature |
| DIAG-18 | comments and white space between tokens | ignored | diagnostics.feature |
| DIAG-19 | an unterminated block comment | a parse diagnostic | diagnostics.feature |

## Purity, examples and limits

| id | case | expected | covered by |
|----|------|----------|------------|
| PURE-01 | the same state again, after other frames | the same frame | purity.feature |
| PURE-02 | an earlier frame after a later draw | unchanged | purity.feature |
| PURE-03 | a second init with the same values | the same frame | purity.feature |
| PURE-04 | a second compile | the same frame | purity.feature |
| PURE-05 | a compile after a refused program | not affected | purity.feature |
| EX-01 | `ramp`, arms of plain arithmetic, both sides of a breakpoint | the source formula | examples.feature |
| EX-02 | `ramp`, the cosine arm | the source formula | examples.feature |
| EX-03 | `projectile`, before, at the ends and after | `2` | examples.feature |
| EX-04 | `projectile`, on the arc | the source formula | examples.feature |
| EX-05 | `scene`, both objects and the read between them | the source formula | examples.feature |
| EX-06 | `interpolate`, before, inside and after both ranges | the source formula | examples.feature |
| LIM-01 | a chain of twenty-one functions | runs | limits.feature |
| LIM-02 | a read fan-out of sixteen levels | runs | limits.feature |
| LIM-03 | a read fan-out of twenty levels | runs, in one pass per level | limits.feature |
| LIM-04 | parentheses twenty deep | compiles | limits.feature |
| LIM-05 | parentheses two hundred deep | compiles, and never throws | limits.feature |

## The harness itself

Each row is a way a check could pass on nothing. All of these scenarios must fail.

| id | case | expected | covered by |
|----|------|----------|------------|
| HARN-01 | a step before the step that fills its slot | fails, names the missing step | harness.feature |
| HARN-02 | a step after a failed stage | fails, names the failure | harness.feature |
| HARN-03 | a misspelled input name | fails | harness.feature |
| HARN-04 | a state field left out | fails | harness.feature |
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

A `draw` that throws also fails its step. The step ceiling is the one fault a draw can still
raise, and it is covered by a unit test, not a scenario:
`test/compile.test.ts`, `the step ceiling stops bytecode that did not come from the compiler`.

## Not reached by this suite

The vocabulary is thirteen registrations. A case it cannot express stays out of Gherkin.

| id | case | covered by |
|----|------|------------|
| NA-01 | the content of the manifest | n/a: no sentence reads it. `test/compile.test.ts`, `manifest` |
| NA-02 | the missing name that `InitError` carries | n/a: only the code is read. `test/compile.test.ts`, `static input` |
| NA-03 | `init` ignores a value that the program does not declare | n/a: the input step refuses unknown names. `test/compile.test.ts`, `static input` |
| NA-04 | a state record that is too short | n/a: the draw step always sends every field. `test/compile.test.ts` |
| NA-05 | a cycle suppresses the later diagnostics | n/a: no sentence asserts that a message is missing. `test/compile.test.ts`, `no recursion` |
| NA-06 | the Rust runtime gives the same values | n/a: nothing delivers bytecode to it. `scripts/differential.mjs` |
| NA-07 | defect D1, `NaN` in Rust `max` and `min` | n/a: the suite does not reach `runtime/` |
| NA-08 | the size ceilings of the verifier | n/a: `runtime/tests/runtime.rs` |
| NA-09 | files an `import` names | n/a: not built |
| NA-10 | concurrent `compileSource` calls | n/a: parsing is synchronous. Probed once, 200 calls, no cross-talk |
| NA-11 | anything that needs input and output, an identity or a clock | n/a: a program is a pure function of its inputs |
| GAP-01 | `draw` with too many state values shifts the static inputs. **Defect D8** | gap P1: the draw step sends exactly the declared fields. No test in the tree |
| GAP-02 | a compile that throws spoils the next compile. **Defect D10** | gap P1: the throwing step ends the scenario. No test in the tree |
| GAP-03 | parse time doubles and more with each level of nested calls. **Defect D12** | gap P1: no sentence states a time. No test in the tree |
| GAP-04 | a static value of the wrong type, such as `null` or a string | gap P3: the TypeScript types forbid it, and `init` does not check it |
| GAP-05 | the `at` of a diagnostic | gap P3: no sentence reads it |
| GAP-06 | a parse error beside a semantic fault: which is reported | gap P3 |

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
7. INT-41, INT-43 (D13, D14): the handbook's lowering gives `d` in three places where its end rule
   and its `a == b` row give `c`. The places are `+0..-0`, an input at the infinite `a` of a
   range that is not empty, and `+Infinity..+Infinity`. The suite follows the rule. Should the
   compiler change, or should the handbook state the exceptions?

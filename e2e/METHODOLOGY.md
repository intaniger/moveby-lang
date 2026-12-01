# How to derive the behaviour cases

This file says how to build and extend [`CASES.md`](CASES.md), the case catalogue of the behaviour
suite. It holds procedure only. The state lives elsewhere, and this file points to it:

| fact | its one home |
|------|--------------|
| the cases, the gaps, the owner questions | [`CASES.md`](CASES.md) |
| the step sentences | [`VOCABULARY.md`](VOCABULARY.md), generated from the step files |
| the defects and their ids | the board, `.claude/tasks/_index.md` |
| what the language means | the handbook, `docs/02-language.md`, and `CLAUDE.md` §10 |
| what the other suites protect | `docs/07-testing.md` |

Work in this order. Each step is a section below.

```
1 sources ─► 2 four tables ─► 3 walk the matrix ─► 4 write each case ─► 5 defects ─► 6 close
   where        before any       one row at a        by the rules        tag, never     coverage,
   expected     case row         time, per form      for every case      repair here    gaps, map
   values come
```

---

## 1 · Where an expected value comes from

Take each expected value from the first source in this list that settles it:

1. the handbook, `docs/02-language.md`;
2. the architectural commitments and the numeric craft rules, `CLAUDE.md` §10;
3. an owner ruling, recorded on the board or in a memory leaf;
4. the Requirements of the plan that adds the behaviour, `.claude/tasks/<plan>.md`.

**Never take an expected value from a run of the code under test.** A run records today's
behaviour, defects included. A value copied from a run turns a defect into a requirement.

Where no source settles a case, the row says **pinned**. The scenario records today's behaviour,
a comment says that no source settles it, and the question goes to the list of owner questions at
the end of `CASES.md`. An owner ruling later turns the pinned row into a plain row.

When two sources disagree, write the case as the higher source says. Record the disagreement
under the owner questions. A handbook sentence that the code contradicts is a finding even when
the code is right.

**Compute a value from a formula with an independent oracle.** For a program in `examples/`, write
the source formula step by step with `Math.fround` at every operation, outside the compiler. Use
`is about` only where the arm has a transcendental, `sqrt` or `^` in it. Use `is` everywhere else,
because §10 makes the arithmetic, comparison, branch and call instructions bit-exact.

---

## 2 · Four tables to build before the first case row

Write these four tables into the working notes of the change, or into `CASES.md` when they are
stable. Each cell of each table becomes a case, or carries a note that says why not. A cell with
neither is a hole.

### 2.1 The form card

One card per language form that the change adds or changes:

| part | what it holds |
|------|---------------|
| grammar | the rule in `src/moveby-lang.langium`, and what it rejects at parse time |
| meaning | the handbook paragraph that defines it |
| lowering | which compiler stage handles it, and what it emits |
| result | what the frame shows for it: a key, a value, or nothing |
| diagnostics | every message it can give, with the rule each one states |
| reserved words | every word it takes from the name space |

### 2.2 The stage order

A program can fail in several stages. The diagram shows the order in which they report, which is
not the order in which they run: `resolve` runs before `acyclic`, but a cycle is reported first.
An earlier report can hide a later one:

```
parse ─► collect ─► acyclic ─► resolve + check ─► emit, link ─► init ─► draw
 Langium   duplicates,  one cycle,    names, arity,       (no user         InitError   (only an
 errors    namespace,   then stop     first-order          faults)         code        internal
           kinds, WHEN                                                                 fault)
```

The compiler states this order in its header comment, `src/compile.ts`. Read it there, because it
can change.

### 2.3 The lifecycle table

The rows are the states of one scenario's program. The columns are the actions. Each cell says
what the action gives in that state.

| state ↓ · action → | compile | init | draw | compile again | init again |
|---------------------|---------|------|------|---------------|------------|
| no source | | | | | |
| compile refused | | | | | |
| compiled | | | | | |
| init refused | | | | | |
| initialised | | | | | |
| after a compiler throw | | | | | |

The last row matters. A throw inside the shared parser can change the answer to the next compile,
for an unrelated program.

### 2.4 The name-resolution table

This is the table with the most value in this domain. The rows are where a bare name sits. The
columns are what the name is declared as.

| read sits in ↓ · name is → | local | sibling | state | static | field | `let`, 0 params | `let`, params | object | builtin | unknown |
|-----------------------------|-------|---------|-------|--------|-------|-----------------|---------------|--------|---------|---------|
| an object block | | | | | | | | | | |
| a `WHEN` condition or value | | | | | | | | | | |
| a `let` body | | | | | | | | | | |
| a field | | | | | | | | | | |
| a `let … in` body | | | | | | | | | | |

Add a second table for a name with two declarations that compete: a sibling and a field with one
spelling, a local and a dynamic input, and the rest. Then repeat both tables for the call form
`name(…)` and for the dotted form `object.property`. Section 07 of the handbook gives the rules.

---

## 3 · The matrix

For each form on the form card, go through the rows of this matrix one by one. When a row does
not apply, say why in the change notes. The note stops the next reader from adding it.

### 3.1 Numbers

Every place that takes or gives a number gets this set, one value at a time:

- `0` and `-0`, apart. A check that `-0` stays `-0` needs `is -0`.
- `NaN`, `Infinity`, `-Infinity`.
- the `f32` rounding edge: `16777216` and `16777217`, `0.1`.
- overflow from a finite input: `3e38 * 2`, and a literal above the `f32` range.
- a value that underflows to zero: `1e-50` as a state value.

Where the number is a condition, add the truth edge. Only `0` and `-0` are false. `NaN` is true.

### 3.2 Names

Every place that declares or reads a name gets these classes:

- an ordinary name, as the positive control;
- a name that starts like a keyword (`inx`, `iff`), and the lowercase twin of an uppercase keyword
  (`when`);
- each reserved word, which must fail to parse;
- each builtin name;
- each name that a JavaScript object inherits: `constructor`, `toString`, `valueOf`,
  `hasOwnProperty`, `__proto__`;
- a character outside the `ID` terminal: `$`, a non-ASCII letter, a leading digit.

**The inherited names are the class that finds the most defects here.** The compiler and the
evaluator keep their tables in plain JavaScript objects and maps. Probe every table that a name
reaches: outputs, properties, using inputs, dynamic inputs, functions, builtins and frame keys.
A defect found in one table is probed in all the others, and each one is a separate row.

### 3.3 Syntax shape

For each form, start from one valid program. Then break it one way at a time:

- a missing part (no `else`, no value, no closing brace);
- an empty list where the grammar needs one item (`dynamic { }`, `text()`);
- a trailing separator, and a missing separator;
- a token of the wrong class in a slot (an expression where a literal must stand);
- an unterminated string and an unterminated block comment;
- a keyword in a name slot.

A syntax error comes back as a diagnostic. A throw from `compileSource` on any input is a compiler
bug (§10, TypeScript craft rules).

### 3.4 The edges of a choice

Every comparison, branch, `WHEN` condition and builtin with a threshold gets values just below,
at, and just above its edge. Also give it `NaN`, and both infinities. For a chain of arms, test
both sides of every breakpoint, and check that only the arm for that interval runs.

### 3.5 Size

Size has two axes. **Depth** is nesting: parentheses, calls, `if` chains, `let … in`, unary minus
and power. **Width** is length: terms in a sum, declarations, properties, `WHEN` blocks.

- Measure each threshold before you write a case near it. Measure in a fresh process, because a
  process that has already run code has more stack left and overflows later.
- Measure the time too. A parse that grows by a constant factor per level is a defect before it is
  a crash.
- A legal program of any size compiles, or fails with a diagnostic. It never throws.
- The verifier has no size limit. A module has the engine's limits: `wasm-limits.feature`
  reaches the parameter limit, and `test/wasm.test.ts` (`toWasm limits`) the others.

### 3.6 Host input

`init` takes the static values, and `draw` takes the state. For each one, cover:

- every declared value present, as the positive control;
- one declared value missing, for each value in turn;
- an extra value that the program does not declare;
- a value of the wrong type (where the steps cannot send one, this is a gap row);
- the order of the values, where the API reads them by position;
- a value with an inherited name (3.2).

The steps refuse a misspelled or missing name on purpose. So a case about extra or missing host
input belongs in vitest, and its row says so.

### 3.7 The lifecycle and purity

From the lifecycle table (2.3):

- the same state drawn twice, with other frames between: the same frame;
- a frame drawn earlier does not change when a later frame is drawn;
- a second init with new static values: new frames, old frames unchanged;
- a second compile of the same program: the same frames;
- a compile after a refused compile, and after a compiler throw: unaffected.

**A cache added to the evaluator gets its own cases.** The evaluator memoizes the value of a call
with no arguments during one draw (`src/evaluate.ts`). Its scope is the reason for each case: it
must not reach a second frame, a second instance, or another arm of a `WHEN` that a different
state selects. A read fan-out that was too slow without the cache needs a case at a size where the
cache matters.

### 3.8 Stage order

For each pair of stages that are next to each other in 2.2, write one program that fails both.
Assert which stage answers. A stage that stops the compile (a duplicate, a cycle) hides the faults
of the later stages, and a case can show that only by the message that does come back.

A pair that cannot fail together has no case. Write the reason.

### 3.9 The result contract

The frame is the language's output. Check its shape, not only its values:

- each field at the top level, each object beside them, each property inside its object;
- no key that the program did not declare, and no inherited key;
- `$kind` on every object, the number of its call name; `$args` beside it, always present
- a key that is absent means nothing on its own. In the same frame, check a key that is present:
  `o.v` present, beside `x` absent.

A diagnostic says what is wrong and what the rule is (§10, TypeScript craft rules). Match the part
of the message that names the rule. An init error is checked by its stable code, never by its
message.

### 3.10 Values that come from other values

An output can read another output, and a `WHEN` folds into the leaf it overrides. For each read:

- the reader before the source and after it in the file;
- a reader of an overridden output sees the override;
- two readers of one source get the same value;
- a chain of reads, and a diamond of reads (not a cycle);
- each cycle shape: through a field, a property, a sibling, a dotted read, a `WHEN` condition and a
  `WHEN` value.

### 3.11 Two ways to one result

Where the language gives two spellings for one meaning, the two must agree. A zero-parameter `let`
reads as `g` and as `g()`. A sibling reads by its bare name and by the dotted name. Write one case
that compares both spellings in the same frame.

Where two evaluators give one result, `test/wasm.test.ts` owns the comparison of their frames, and
this suite does not repeat it. The suite runs on two backends, `evaluate` and the WebAssembly
module, and checks each scenario's expected values on each one. It never compares one backend's
frame with the other's. Every comparison of the two paths is exact (`CLAUDE.md` §10, Numbers): the
arithmetic is IEEE in `f32` on both, and the transcendentals run one list of exact steps on both. A
behaviour that no example in `examples/` exercises is not checked by the sweeps
(`docs/07-testing.md` §05). Add an example, or write a scenario that pins the behaviour on both
backends.

### 3.12 A form added to the language

A new form changes programs that already work. Before the build:

- write its rows in `CASES.md` first, then its scenarios;
- run the whole suite, and check that every existing scenario still answers the same;
- each word the form reserves breaks the old programs that used it as a name: one case per word;
- each example in `examples/` that the form touches gets new expected values, from the oracle (1).

A scenario that goes red because the requirement changed is fixed, not tagged `@bug`.

---

## 4 · Rules for every case

These rules hold for every row in every area.

- **Vary one thing from a working baseline.** Each case changes one input of a program that
  works, so only one rule can fire.
- **Put a positive control beside a negative.** Before a refusal, compile the good twin of the bad
  program. A refusal with no control can pass for a reason the case did not intend.
- **Put a presence beside an absence.** "No `$args`" proves nothing on an object that is missing.
- **Tell two refusals apart by the rule they name.** When two rules give the same kind of failure,
  match the message part that names the rule, not a word that both messages share.
- **Use `is` unless a tolerance has a reason.** `is about` takes its tolerance from the digits
  written. Its only reason is a transcendental, `sqrt` or `^` on the arm.
- **A check must be able to fail.** Give each new step or helper one deliberately wrong expected
  value. It must fail with a clear message. Then restore the right value. A harness rule that a
  case relies on gets a `@must-fail` scenario in `features/harness.feature`.
- **Use the closed vocabulary.** A case that the sentences in `VOCABULARY.md` cannot express is an
  `n/a` row that names the test that owns it. Do not add a sentence for one case.
- **Trace both ways.** A scenario exists because one row asks for it, and carries that row's id as
  its tag. A row names the feature file that covers it. `npm run cases:check` checks both
  directions.
- **A probe finds candidates. A source makes them cases.** A probe can show a behaviour that no
  source settles. Write it as a pinned row or a gap row, never as a scenario that asserts a guess.

---

## 5 · A defect that a case finds

This suite does not repair code. A plan repairs code (`CLAUDE.md` §3.1). Record the defect so that
its repair cannot pass unseen:

1. Give it the next id on the board, under Known defects, with the line, the stage and a one-line
   repro.
2. Write the scenario that states the required behaviour, tagged `@bug` and the board id.
3. Add one `Fails with:` line to its description, with the symptom it shows today.
4. Probe the same defect on every sibling: every table, every form, every caller that reaches the
   same code. Each sibling is its own row.

`npm run test:expected-failures` runs each `@bug` scenario in its own process and demands that it
fails with its stated symptom. A repair makes the scenario pass, that run goes red, and the person
who repaired it removes the tag and the `Fails with:` line.

A defect that the vocabulary cannot express gets a gap row with priority P1, and names the code
line. Say "no test anywhere" when vitest does not have one either.

**Run a probe that may throw in a process of its own.** A throw can leave the shared parser in a
bad state, and the next probe in the same process then gives a wrong answer.

---

## 6 · When vitest and this suite cover one case

`test/compile.test.ts` and this suite overlap. Compare them case by case:

- **Two cases are the same** when they test one rule, with one input class, through one entry
  point. A new value or a new title alone does not make a second case.
- **Choose the home by what the case reads.** A bytecode shape, an `at` position and a manifest
  belong in vitest. A behaviour through the public API belongs here. Before you delete the weaker
  copy, copy into the kept case each assertion that only the weaker copy makes.
- **Record each removed case** in the change notes. Say whether it was a duplicate or was merged,
  and name the test that holds it now.

---

## 7 · Close the catalogue

A change to `CASES.md` is complete when it records:

- the coverage of each area, and each area that the change does not touch, with the reason;
- traceability: each requirement of the plan maps to the rows that prove it, and each scenario maps
  to one row;
- the gaps, ranked P1 to P3 as `CASES.md` defines the ranks. When a sentence joins the
  vocabulary, read the gaps again: some of them can now be scenarios;
- the defects, with their board ids;
- the disagreements between the handbook, the plan and the code, each with the source that won,
  or the owner question it opened;
- the negative controls that were run, each verified to fail and then reverted;
- the test-design findings: a check too weak to prove its title, with a fix or a reason;
- the faults seen in the tree that the change did not cause.

Then run the gate:

```
npm run vocabulary    # after a change to a step registration
npm run check         # tsc, vitest, the suite, the vocabulary, the catalogue, the expected failures
```

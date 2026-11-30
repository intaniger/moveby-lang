# Cucumber — end-to-end behaviour specifications

## Status — latest (2026-11-30)

All four phases are built and pass their test gates. The board holds the state.

On 2026-11-30 the owner ordered the suite into the root folder `e2e/`, in this repository, with
no submodule. That order replaces the location fork (OQ5). The code is on local `main`. It is not
pushed. The phase text below uses the paths as they are now.

The owner ordered the build with a standing deferral of the comprehension gates (R8). The owner
also removed one precondition: this plan did not wait for the approval of `state-to-outputs`. The
order added one goal: the catalogue covers every edge case that the agent can find.

**What shipped:** 13 registrations, `e2e/CASES.md` with 173 rows, 552 scenarios that must
pass, 29 `@bug` scenarios and 29 `@must-fail` scenarios. `npm run check` takes about 11 seconds.

**Where the build differs from the first plan:**

- The catalogue, the traceability check and the expected-failure run are new (Architecture).
- `e2e/cucumber.mjs` holds no `strict` key. The 13.3.0 default already fails an undefined step.
- The step files gained two helpers, `e2e/support/inputs.ts` and `path.ts`.
- Four more "fails loudly" rows exist.
- A `draw` that throws has no `@must-fail` scenario. The `@bug @D11` scenario shows that rule,
  because only a defect makes `draw` throw.
- The suite found nine new defects, D4 to D12 (board). It repairs none.
- D8, D10 and D12 have no test. The vocabulary cannot express them.

## Summary

Today every test in the project is a unit test or a differential test. No test reads like a
statement of the language's behaviour that the owner can check without the code. This plan adds
Cucumber (`@cucumber/cucumber`) as an end-to-end test system. A feature file states one behaviour
in Gherkin: a program, its inputs, and the expected outputs or diagnostic. The plan fixes a small
closed **step vocabulary**. Each step does one thing: it moves one arrow of the program lifecycle,
or it reads one value. Scenarios compose the steps through Gherkin (`Background`,
`Scenario Outline`), not through step code. TypeScript step definitions drive the public API in
`src/`. The suite joins `npm run check`. The scenarios use the output forms that
`state-to-outputs` built.

**The accepted cost:** a second test runner in the gate, two new devDependencies (`@cucumber/cucumber`
and `tsx`), and a second place that pins the language's behaviour next to the vitest suite, and a generator script
for the vocabulary file. Every
scenario spells out the lifecycle, so a short scenario still has four or five steps. The suite did
not exist during the `state-to-outputs` rewrite.

## Context

### What exists today

`state-to-outputs` is `implemented` (board, 2026-11-29). Its build replaced the single entry with
named outputs. The pipeline in the tree:

```
source ─► compileSource ─┬─► Diagnostic[]                                     a compile error
src/index.ts:78          └─► bytecode + manifest                              src/compile.ts:159-161
                                  │
                                  └─► init(bytecode, statics by name) ─┬─► InitError static_input_missing
                                      src/evaluate.ts:61               └─► instance
                                                                              │
                              state as number[] ─► instance.draw(state) ──────┴─► one frame:
                              src/evaluate.ts:49-52    { camera_y: 2, hello: { $kind: "text", $args: ["HELLO"], alpha: 1 } }

                  ┌──────────── node scripts/differential.mjs && cargo test ─────────────┐
examples/*.moveby │  Bytecode ─► Rust source literals ─► runtime/ evaluator              │
                  └──────────────────────────────────────────────────────────────────────┘

                  ✗  no CLI · no bytecode wire format · `build:wasm` exports nothing
                     (board: "Known gap")
```

The steps stand on these facts about the tree:

- `src/index.ts:20-28` exports `compileSource`, `init`, `InitError` and `evaluate`.
- A program declares `out field <name> = …` and `object <name> = <kind> { … }`. `static input { … }`
  adds inputs that the host supplies once, at `init`.
- `init` takes the static values by name. It ignores a value that the program does not declare
  (`src/evaluate.ts:53-66`).
- `InitError` carries the stable `code` `static_input_missing` and the missing `name`
  (`src/evaluate.ts:41-47`).
- `draw` takes the state as a `number[]`, in declaration order (`src/evaluate.ts:49-52`). The
  manifest lists the `state` names and the `static` names in that order (`src/compile.ts:153-157`).
  So a step maps each named cell to its index through the manifest.
- `draw` throws only `EvaluateError`, which has no code (`src/evaluate.ts:20`). It throws on a
  record that is too short (`src/evaluate.ts:88-92`) and on an unknown instruction (`:282`); the
  latter is an internal fault. The step limit is gone (D15, 2026-11-30): a legal program's work
  is unbounded, so there is no ceiling. The steps always pass every declared field.
- One frame is a record. Fields are at the top level, objects beside them. Each object carries
  `$kind`: a number for a name kind, a string for a call kind. A call kind also carries `$args`.
  A name kind has no `$args` key (`src/evaluate.ts:26-29`).

These facts bound what "end-to-end" can mean:

- Nothing delivers bytecode to `runtime/`. `scripts/differential.mjs` bridges the two by writing
  Rust source literals. That bridge is a test, not a delivery path (board, "Known gap").
- No CLI exists. So an end-to-end test cannot run a binary on a file.
- `test/compile.test.ts` already drives this API end to end. A Cucumber suite on the same API
  overlaps it.
- The suite therefore reaches the TypeScript front end and the TypeScript evaluator. **It does not
  reach the Rust runtime.** This plan does not claim that it does.

### The plan this one waits for

`state-to-outputs` is `implemented`, not `approved`. It owes eight deferred comprehension
questions (board, debt `D`). OQ4 first put this plan after its approval. On 2026-11-29 the owner
removed that precondition. **Cost:** a change from that approval can force a change here.

### The tool

- `@cucumber/cucumber` 13.3.0 is the latest release. It requires Node `22 || 24 || >=26`
  [NPM-CUKE]. The project pins Node 22 (`.nvmrc`, `package.json` `engines`). The two agree.
- Cucumber finds features at `e2e/**/*.{feature,feature.md}` by default [CUKE-CONF].
- ESM support code loads through the `import` option, not `require` [CUKE-ESM]. This project is
  ESM (`package.json` `"type": "module"`).
- For TypeScript support code under ESM, the documentation suggests `tsx`. A small register file
  calls `register()` from `tsx/esm/api`. The `import` option loads that file before the step
  definitions [CUKE-TS].
- A config file can be `e2e/cucumber.mjs`, `cucumber.json` or four other names at the project root
  [CUKE-CONF]. Once any `import` option is set, Cucumber stops loading its default support paths
  [CUKE-CONF].

### What an example catalogue teaches

The owner supplied a step catalogue from another project on 2026-11-29. It is held outside the
repository. It shows four failure patterns at scale:

- A sentence named after one feature. It cannot serve a second feature, so the next feature adds
  its own copy.
- A sentence that does three things: it creates data, it signs in, and it stores an alias. A
  scenario cannot use one part without the others.
- Two spellings for one meaning. Each spelling then needs its own warning in the catalogue.
- A check that passes on nothing. A quoted alias scans for the literal text and always passes.

It also shows two patterns that work: one shared result slot that every action writes and every
check reads, and a rule that forbids a second sentence for a meaning that already has one.

## Decision

Add Cucumber as a third runner, with its own command, `npm run test:e2e`, and add that command to
`npm run check`. The feature files live in `e2e/features/`. The step definitions are TypeScript in
`e2e/steps/`, loaded through `tsx`, and they import `src/index.ts` directly.

The vocabulary has eleven sentences, in thirteen registrations. A **sentence** is one meaning. A
**registration** is one Cucumber expression in a step file. Each sentence does one thing:

- A `Given` states an input: the program text.
- A `When` moves one arrow of the lifecycle: compile, init, or draw one frame.
- A `Then` reads one value: a diagnostic, an init error code, one key of one frame, or the
  equality of two frames.

Steps share state only through five named slots. A frame always has a name, so no sentence reads
"the last frame". The feature files never assert bytecode or a frame layout.

The vocabulary's single home is `e2e/VOCABULARY.md`. A script generates it from the doc
comment on each registration. `npm run check` fails when the file differs from a fresh export.

The owner closed seven forks on 2026-11-29 (Architecture › The forks the owner closed).

## Architecture

### What the suite drives

| option | verdict | reason |
|--------|---------|--------|
| **The public API in `src/`** | **chosen** | It is the whole path a host uses. **Cost:** it overlaps the vitest suite. |
| The bytecode shape | lost | That is a unit concern. `test/compile.test.ts:847` already pins one. A feature file that asserts opcodes is not a behaviour statement. |
| The Rust runtime | lost | No delivery path exists (Context). The suite would need its own copy of the differential bridge. |
| A CLI on a file | lost | No CLI exists. Building one is a separate plan (board, "Known gap"). |

### The forks the owner closed (2026-11-29)

**What the steps drive, and their language** (OQ1 and OQ2, coupled).

| option | verdict | reason |
|--------|---------|--------|
| **TypeScript steps on `src/`, through `tsx`** | **chosen** | The steps are type-checked by `npx tsc --noEmit`. A run tests the current source, with no build step. **Cost:** `tsx` is a second devDependency and a second TypeScript transform next to vitest's own. `tsconfig.json` `include` gains `e2e/**/*`. `npm run build` then emits the steps into `out/features/`. It already emits `out/test/` in the same way. |
| `.mjs` steps on the built `out/` | lost | No type check on the steps. Every run needs `npm run build` first. A stale `out/` passes on old code. |

**The gate** (OQ3).

| option | verdict | reason |
|--------|---------|--------|
| **The suite joins `npm run check`** | **chosen** | A phase cannot be `verified` with a red feature file. **Cost:** every plan's test gate grows by one runner. `CLAUDE.md` §10 changes, and every later phase depends on it. |
| A separate command only | lost | A phase could pass the gate while a behaviour statement fails. |

**The timing** (OQ4).

| option | verdict | reason |
|--------|---------|--------|
| **After `state-to-outputs` reaches `approved`** | **chosen** | We write each scenario once. The two write-sets never run at the same time. **Cost:** no e2e suite exists during that rewrite. |
| Now, all phases | lost | `state-to-outputs` forces a rewrite of the whole catalogue. The write-sets collide on `T` and `X` (`CLAUDE.md` §3.4). |
| Now, Phase 1 only | lost | The runner works. Its one scenario uses `let main`, so `state-to-outputs` forces a rewrite of it too. |

**The location** (OQ5).

| option | verdict | reason |
|--------|---------|--------|
| **`e2e/`** | **chosen** (owner, 2026-11-30) | One root folder holds the whole suite. **Cost:** the config is not at the default location, so the scripts name it with `--config`. |
| `features/` | replaced | The Cucumber default location [CUKE-CONF]. **Cost:** a new top-level directory and a new surface, `A`, in the §10 legend. |
| `test/features/` | lost | It needs explicit paths in the config. Surface `T` grows, so it collides with more plans. |

**The vocabulary's home** (OQ6).

| option | verdict | reason |
|--------|---------|--------|
| **Generated from the doc comments, and checked in the gate** | **chosen** | The code is the one source. The file is a view of it, and the gate detects drift. **Cost:** `e2e/scripts/vocabulary.mjs` to write and keep, and one more step in `npm run check`, for eleven sentences. |
| The doc comments only | lost | A reader opens TypeScript to learn the vocabulary. |
| A hand-written `features/README.md` | lost | A second copy beside the code. Nothing detects drift between the two. |

**What `is about` permits** (OQ7).

| option | verdict | reason |
|--------|---------|--------|
| **Half a unit of the last written digit** | **chosen** | The feature file shows the precision. **Cost:** few digits give a loose check. `is about 350` passes for `350.4`. |
| A fixed relative tolerance, for example `1e-5` | lost | The author must write about six significant digits. The reader cannot see the tolerance in the feature file. |

### The files

```
e2e/cucumber.mjs                         config: paths, import, strict
e2e/support/register.js         register() from tsx/esm/api — loaded first
e2e/support/world.ts            the five slots, the After hook
e2e/support/compare.ts          the exact, `is about` and equality rules
e2e/support/inputs.ts           a `name | value` table against the declared names
e2e/support/path.ts             one value of a frame, own keys only
e2e/support/grammar.ts          the {f32}, {path} and {literal} parameter types, one parser each
e2e/steps/lifecycle.steps.ts    the Given and When sentences
e2e/steps/checks.steps.ts       the Then sentences
e2e/features/*.feature                   the behaviour catalogue
e2e/VOCABULARY.md               generated: one row per registration — never edit by hand
e2e/CASES.md                    the case catalogue, written by hand
e2e/scripts/vocabulary.mjs               --write regenerates VOCABULARY.md · --check compares it
e2e/scripts/cases.mjs                    --check: the catalogue and the feature files agree
e2e/scripts/scenarios.mjs                every scenario, as Cucumber parses it
e2e/scripts/expected-failures.mjs        runs each @bug and @must-fail scenario; each must fail
```

The config sets `import: ['e2e/support/register.js', 'e2e/support/**/*.ts',
'e2e/steps/**/*.ts']`. That replaces Cucumber's default support paths [CUKE-CONF].
`e2e/support/register.js` is plain JavaScript, so `tsc` does not check it. It holds two lines.

### The design rules

1. **One sentence, one thing.** A `When` moves exactly one arrow of the lifecycle diagram (Context).
   A `Then` reads exactly one value. No sentence creates an input and also checks a result.
2. **The domain names the sentence, never a feature.** A sentence says "program", "frame",
   "static input" or "compilation". No sentence names `WHEN`, `ramp`, or a feature file. A new
   language form then needs new scenarios and no new sentence.
3. **One spelling per meaning.** A second sentence for an existing meaning is a defect. Cucumber
   reports a step that matches two definitions as ambiguous. Phase 1 confirms that this fails the
   run on 13.3.0.
4. **Composition lives in Gherkin.** `Background` holds the shared program and lifecycle steps.
   `Scenario Outline` with `Examples` holds a sweep of inputs. No sentence loops over a table of
   frames.
5. **The subject is explicit.** Every frame has a name, given where it is drawn and repeated where
   it is read. This follows memory `feedback-explicit-forms-over-name-conventions`. **Cost:** one
   quoted word per step.
6. **No check passes on nothing.** Each failure mode in the next sections fails loudly.

### The world: five slots

Steps share state only through these slots. Cucumber builds a new world for each scenario.

| slot | holds | written by |
|------|-------|-----------|
| `source` | the program text | `the program:`, `the example …` |
| `compiled` | the bytecode and the manifest | `the program is compiled` |
| `instance` | the result of `init` | `the program is initialised …` |
| `frames` | a map from a frame name to one frame record | `frame … is drawn …` |
| `failure` | the stage (`compilation` or `initialisation`), the diagnostics or the error, and an `asserted` flag | the `When` that failed |

### The vocabulary

`f` is a frame name. `<path>`, `<literal>` and `<f32>` are defined in **The grammar**.

| # | sentence | does | reads | writes | first used by |
|---|----------|------|-------|--------|---------------|
| 1 | `Given the program:` + a doc string | stores the text | — | `source` | `outputs.feature` |
| 2 | `Given the example "<name>"` | reads `examples/<name>.moveby` | — | `source` | `examples.feature` |
| 3 | `When the program is compiled` | calls `compileSource` | `source` | `compiled` or `failure` | `outputs.feature` |
| 4 | `When the program is initialised` | calls `init` with no static input | `compiled` | `instance` or `failure` | `outputs.feature` |
| 5 | `When the program is initialised with static input:` + a `name \| value` table | calls `init` with those values | `compiled` | `instance` or `failure` | `inputs.feature` |
| 6 | `When frame "f" is drawn` | draws one frame with no state | `instance` | `frames[f]` | `outputs.feature` |
| 7 | `When frame "f" is drawn with state:` + a `name \| value` table | draws one frame with that record | `instance` | `frames[f]` | `inputs.feature` |
| 8 | `Then compilation fails with "<text>"` | one diagnostic message contains the text | `failure` | `failure.asserted` | `diagnostics.feature` |
| 9 | `Then initialisation fails with code "<code>"` | the `InitError` has that code | `failure` | `failure.asserted` | `inputs.feature` |
| 10 | `Then in frame "f", <path> is <literal>` | exact equality, by the rule below | `frames[f]` | — | `outputs.feature` |
| 11 | `Then in frame "f", <path> is about <f32>` | equality to the written digits, by the rule below | `frames[f]` | — | `examples.feature` |
| 12 | `Then in frame "f", <path> is absent` | the key does not exist | `frames[f]` | — | `outputs.feature` |
| 13 | `Then frames "f" and "g" are equal` | the two records have the same keys and equal values, by the exact rule | `frames[f]`, `frames[g]` | — | `purity.feature` |

Rows 4 and 6 are the bare forms of rows 5 and 7. Gherkin cannot attach an empty table, so the bare
form stands for an empty record. Each pair shares one function. That gives eleven sentences and
thirteen registrations.

A scenario reads like this:

```gherkin
Feature: WHEN overrides an output while its condition holds

  Background:
    Given the program:
      """
      state { position }
      object hello = text("HELLO") { alpha = 0 }
      WHEN position > 20 { hello.alpha = 1 }
      """
    When the program is compiled
    And the program is initialised

  Scenario Outline: alpha follows the condition, frame by frame
    When frame "f" is drawn with state:
      | position | <position> |
    Then in frame "f", hello.alpha is <alpha>

    Examples:
      | position | alpha |
      | 10       | 0     |
      | 20       | 0     |
      | 21       | 1     |
```

### The grammar

The feature-file grammar is the test's grammar, not the language's. The language's `NUMBER` cannot
spell `-1`, `NaN` or `Infinity`. A frame can hold all three, so a check must be able to spell them.
`e2e/support/grammar.ts` holds one parser for each type. The parameter types and the table
cells use the same parser.

| type | accepts | example |
|------|---------|---------|
| `{f32}` | a decimal with an optional sign and exponent, `NaN`, `Infinity`, `-Infinity` | `-0`, `350.1`, `1.5e-3`, `NaN` |
| `{path}` | an output name, or an object name, a dot, and a property, `$kind` or `$args` | `camera_y`, `hello.alpha`, `hello.$kind` |
| `{literal}` | an `{f32}`, a double-quoted string, or a list of literals in `[ ]` | `2`, `"text"`, `["HELLO"]` |

A path has no array index. A check compares `$args` as one list.

### The comparison rules

**Exact (`is`).** A number compares with `Object.is(actual, Math.fround(expected))`. So:

- the expected decimal first becomes the `f32` nearest to it. `0.1` matches the frame's `f32` `0.1`;
- `NaN` equals `NaN`. The branches feature needs this for a NaN condition;
- `-0` does not equal `0`. A check on `0 * -1` writes `is -0`.

A string compares with `===`. A list compares item by item with the same rules, and the lengths
must match. A number never equals a string. §10 says the arithmetic, comparison, branch and call
instructions are bit-exact, so this rule is exact for them.

**To the written digits (`is about`).** `is about 349.29` passes when the actual value lies within
half a unit of the last written digit: `|actual − 349.29| ≤ 0.005`. The author states the precision
by the digits they write. `is about 350` allows `0.5`. `is about NaN` fails as a misuse. Use `is
NaN`. **Cost:** few digits give a loose check (OQ7, closed).

This rule serves the transcendentals. ECMA-262 lets each engine approximate `Math.cos`
[ECMA-262], so an exact check on a `cos` result can fail on a different Node version. The
differential harness uses a relative `1e-5` (`scripts/differential.mjs:76`). That number compares
two evaluators. This step compares one evaluator with a decimal that the author wrote, so the
harness value does not apply here.

### What fails loudly

| situation | result |
|-----------|--------|
| A `When` needs an earlier slot that is empty | The step fails, and names the missing step. |
| A `When` needs an earlier slot, and that stage failed | The step fails, and names the stage and its diagnostics or error. |
| An input table names a field that the manifest's `state` or `static` list does not hold | The step fails, and lists the declared names. `init` would ignore the value, so a typo would pass silently. |
| A state table leaves out a declared state field | The step fails, and names the field. A missing field can reach the program as an undefined value. |
| `compileSource`, `init` or `draw` throws anything other than `InitError` | The step fails as a compiler bug (§10, TypeScript craft rule). An `EvaluateError` from `draw` lands here. |
| A `Then` reads a frame name that no step drew | The step fails, and lists the drawn names. |
| `compilation fails …` or `initialisation fails …` runs when that stage succeeded | The step fails. |
| A scenario ends with a `failure` whose `asserted` flag is false | The After hook fails the scenario. |
| An input table names one field twice | The step fails, and names the field. |
| `compilation fails with` or `initialisation fails with code` gets an empty text | The step fails. An empty text matches every message. |
| `is about` gets `NaN` or an infinity | The step fails, and says to use `is`. |
| One frame name is drawn twice | The step fails. |
| `frames "f" and "f" are equal` | The step fails. The check proves nothing. |
| `object.key is absent`, and the object does not exist | The step fails. |
| A value is written that is no number, string or list | The step fails. |

A value that the steps cannot reach stays in vitest. The steps cannot reach a short input record,
because they always supply every declared field. The steps cannot state "`init` ignores an extra
value", because an extra name fails the input step.

### The case catalogue

`e2e/CASES.md` lists every case before the suite proves it. Each row has an id, the case, the
expected behaviour, and its cover. The cover is one of three:

- a feature file, and a scenario in that file carries the id as a tag;
- `n/a`, with the reason, and the test that owns the case when one does;
- `gap`, with a priority.

`e2e/scripts/cases.mjs --check` proves the two directions. Each covered row has a scenario, and each
scenario names a row. The expected value of a row comes from the handbook and from the
`state-to-outputs` Requirements. It never comes from a run of the program under test.

The vocabulary stays at thirteen registrations. A case that the thirteen cannot express is an `n/a`
row. **Cost:** the manifest, a diagnostic's `at`, and the name inside `InitError` stay in vitest.

### A defect that the suite finds

This plan does not change `src/`. A defect gets a scenario that asserts the required behaviour. The
scenario carries `@bug` and the defect's board id. Its description holds one `Fails with:` line, the
symptom that the defect shows today.

`npm run test:e2e` does not run `@bug` scenarios. `e2e/scripts/expected-failures.mjs` runs each one in
its own process, and each one must fail with its stated symptom. A repair of the defect turns that
check red, and the person who repairs it removes the tag. The same script runs the `@must-fail`
scenarios. **Cost:** the gate is green while known defects exist.

| option | verdict | reason |
|--------|---------|--------|
| **An expected-failure run** | **chosen** | The defect stays visible, and a repair cannot pass unseen. |
| Repair the defects here | lost | It changes behaviour in surface `C` and `F`. That needs its own plan (`CLAUDE.md` §3.1). |
| Assert today's wrong behaviour | lost | The suite then states a defect as a requirement. |
| Leave a red gate | lost | `test ✓` is never deferrable. |

## Implementation Plan

Each phase is one end-to-end step (memory: `feedback-commit-by-feature`).

**Both gates apply to every phase.** The test gate is the named command **and** `npm run check`.
The comprehension gate names only a topic. The agent writes the exact question, three lines or
shorter, at the phase boundary, so the owner cannot predict it.

**Before Phase 1:** re-verify every Tier 3 citation in this plan. If the API in Context changed
after 2026-11-29, stop and re-plan (T10) before you add a sentence.

### Phase 1 — the runner, the world, and one scenario

Build:

- the devDependencies `@cucumber/cucumber` `~13.3.0` and `tsx`, at the versions current then;
- `e2e/cucumber.mjs`, `e2e/support/register.js` and `e2e/support/world.ts`;
- `e2e/**/*` in `tsconfig.json` `include`;
- the `test:e2e` script, run as `cucumber-js`;
- the `{f32}`, `{path}` and `{literal}` parameter types, numbers only in `{literal}` for now;
- vocabulary rows 1, 3, 4, 6 and 10;
- `e2e/features/outputs.feature`, with one scenario named `a constant output`:
  `out field total = 2 + 3 * 4` gives `total` 14 in frame `"f"`.

Test gate:

- `npm run test:e2e -- --name "a constant output"` passes.
- The same command with the expected value changed to 15 fails. Revert that change before the gate.
- A scenario with an undefined step fails the run. Set `strict` in the config if the 13.3.0
  default does not already do this.
- A step text that matches two definitions fails the run.
- `npx tsc --noEmit` is clean.

Comprehension gate topic: which slot each of those five rows reads and writes.

### Phase 2 — the full vocabulary and the behaviour catalogue

Build:

- vocabulary rows 2, 5, 7, 8, 9, 11, 12 and 13, and strings and lists in `{literal}`;
- every row of **What fails loudly**, and the After hook;
- `e2e/features/inputs.feature`: a state field by name, a static input by name, a missing static
  input (`static_input_missing`);
- `e2e/features/outputs.feature`: a field, an object property, `$kind` for a name kind and for a call
  kind, `$args` for a call kind, no `$args` for a name kind, one output that reads another;
- `e2e/features/when.feature`: an override, the later block that wins where two hold, and the reset
  when the condition is false;
- `e2e/features/branches.feature`: `if/then/else`, the five comparisons, a NaN condition, `-0`;
- `e2e/features/diagnostics.feature`: an unknown name, recursion, a function used as a value, a cycle
  through two outputs;
- `e2e/features/examples.feature`: each file in `examples/` at three points, with `Scenario Outline`
  and `Examples` tables;
- `e2e/features/purity.feature`: draw `"a"`, then a frame with another state, then `"c"` with the
  state of `"a"`. Frames `"a"` and `"c"` are equal.

- `e2e/CASES.md`, `e2e/scripts/cases.mjs` and `e2e/scripts/expected-failures.mjs`.

Test gate:

- `node e2e/scripts/cases.mjs --check` passes.
- `node e2e/scripts/expected-failures.mjs` passes.
- `npm run test:e2e` passes, and its summary reports no undefined and no pending step.
- A count of the registrations in `e2e/steps/` gives 13, one for each row of the vocabulary
  table.
- Each row of **What fails loudly** has a scenario tagged `@must-fail`. A second config profile
  runs only those, and each one fails with its row's message. `npm run test:e2e` excludes them.

Comprehension gate topic: what one example's `is about` value permits, and what the same digits
under `is` would demand.

### Phase 3 — the generated vocabulary

Build:

- a doc comment on each registration, with three tags: `@does`, `@reads` and `@writes`;
- `e2e/scripts/vocabulary.mjs`. It reads `e2e/steps/*.ts` with the TypeScript compiler API, which
  `typescript` already provides as a devDependency. It finds each `Given`, `When` and `Then` call and
  its doc comment. It writes one row per registration: the expression, the three tags, and
  `file:line`;
- the `vocabulary` script (`node e2e/scripts/vocabulary.mjs --write`) and the `vocabulary:check` script
  (`node e2e/scripts/vocabulary.mjs --check`);
- `e2e/VOCABULARY.md`, generated.

The script fails when a registration has no doc comment, or a doc comment lacks one of the three
tags. So a new registration cannot ship without its entry.

Test gate:

- `npm run vocabulary:check` passes, and `e2e/VOCABULARY.md` has 13 rows.
- An edit to one `@does` tag, with no regeneration, makes `npm run vocabulary:check` fail. Revert
  that edit before the gate.
- A registration with its doc comment removed makes `npm run vocabulary` fail. Revert that edit
  before the gate.

Comprehension gate topic: what happens when a contributor adds a registration and runs only
`npm run test:e2e`.

### Phase 4 — the gate and the binding text

Build:

- `npm run check` becomes
  `npm run test && npm run test:e2e && npm run vocabulary:check && npm run cases:check &&
  npm run test:expected-failures && npm run test:runtime`;
- `CLAUDE.md` §10: the new commands in **The test command**, and surface `A` in **Surfaces**
  (`e2e/**`);
- `README.md`: one paragraph on how to run and add a feature, and on `npm run vocabulary` after a
  new registration.

Test gate: `npm run check` passes, and its output shows the Cucumber summary line and the
vocabulary check. A deliberately
failing scenario makes `npm run check` exit non-zero. Revert that scenario before the gate.

Comprehension gate topic: what a contributor must run after an edit to `src/moveby-lang.langium`
before `npm run test:e2e` is meaningful.

## Requirements

Functional:

- [x] `npm run test:e2e` runs every `.feature` file and exits non-zero on a failing scenario.
- [x] An undefined step, and an ambiguous step, fails the run.
- [x] `npm run check` runs the Cucumber suite, and fails when the suite fails.
- [x] The step files hold exactly the thirteen registrations of the vocabulary table.
- [x] Every sentence appears in at least one feature file.
- [x] `e2e/VOCABULARY.md` is generated, and `npm run check` fails when it is stale.
- [x] A registration without a doc comment fails `npm run vocabulary`.
- [x] A feature file can state a program inline, or name a file in `examples/`.
- [x] A feature file supplies a state field and a static input by name.
- [x] A scenario can assert an exact value, a value to the written digits, an absent key, the
      equality of two frames, a compile diagnostic, and an init error code.
- [x] Every row of **What fails loudly** has a scenario that fails as stated. One row,
      a value with no valid form, is checked by the parser and has no scenario.
- [x] Every file in `examples/` has at least three checked points.

Non-functional:

- [x] The plan adds no runtime dependency. `dependencies` in `package.json` stays `langium` only.
- [x] `npx tsc --noEmit` checks the step definitions, and stays clean.
- [x] `npm test` (vitest) does not pick up the step definitions or the feature files.
- [x] The suite needs no network, no build step and no Rust toolchain.

## Non-goals

- **No test of the Rust runtime.** No delivery path reaches it. The differential harness keeps
  that job.
- **No CLI.** A CLI is its own plan (board, "Known gap").
- **No manifest sentence.** No Phase 2 scenario reads the manifest. moveby's build consumes it,
  and vitest can pin its shape. A later plan adds a sentence if a scenario needs one.
- **No whole-frame sentence.** A check reads one key, or compares two frames. A frame's full key
  set stays in vitest.
- **No draw-time error sentence.** `draw` throws only `EvaluateError`, with no code. The steps
  cannot reach a short record, and the other two throws are internal faults. Each one fails the
  step loudly (What fails loudly).
- **No short-record and no extra-value scenario.** The steps cannot reach either (What fails
  loudly). Both stay in vitest.
- **No alias store, and no sentence that loops.** Named frames and `Scenario Outline` cover every
  Phase 2 scenario.
- **No move of the vitest suite into Gherkin.** Gherkin states behaviour only.
- **No HTML or JSON report.** The console summary is enough until a CI exists.
- **No scenario for a form that `state-to-outputs` did not ship.**

## Open Questions

None.

## Constraints

Each §10 architectural commitment, and how this plan treats it:

1. **No dependencies in the runtime — kept.** The plan adds devDependencies to the root
   `package.json` only. `runtime/Cargo.toml` stays unchanged.
2. **The runtime never parses — kept.** The suite does not touch `runtime/`.
3. **Both proofs before evaluation — not touched.** The suite runs the TypeScript evaluator only.
4. **First-order — not touched.** The plan adds no language form.
5. **Recursion checked twice — kept.** `e2e/features/diagnostics.feature` asserts the compiler's half.
6. **Forward-only jumps — not touched.**
7. **No simplification — not touched.**
8. **Errors are compile-time or verify-time — kept.** The steps read diagnostics from the result.
   A throw other than `InitError` fails the scenario as a compiler bug (§10, TypeScript craft rule).

Other rules this plan must not break:

- **The open decision on `int` stays open.** `{f32}` parses every number as an `f32`.
- **The arithmetic stays bit-exact in the checks** (§10, Numbers). `is` compares the `f32` value
  exactly.
- **A tolerance states its reason** (§10, Numbers). `is about` takes its tolerance from the digits
  in the feature file. The comparison rules above give the reason.
- **Node 22 stays the floor** (`.nvmrc`, memory: `project-node-22-required`). Cucumber 13 accepts
  it [NPM-CUKE].
- **The grammar and `src/generated/` stay unchanged.** No phase edits `src/moveby-lang.langium`.
- **The gate change binds every later plan.** Phase 3 edits §10. No plan may reach `verified` on a
  red feature file after it.
- **No private material enters the repository** (memory: `project-public-origin-private-sources`).
  This plan takes lessons from the owner's example catalogue, and quotes none of it.

## References

**Tier 1 — opened on 2026-11-29.**

- [NPM-CUKE] `npm view @cucumber/cucumber@13.3.0 engines`: `{ "node": "22 || 24 || >=26" }`.
  `npm view @cucumber/cucumber dist-tags`: `latest` is 13.3.0.
- [CUKE-CONF] cucumber-js `docs/configuration.md`, "Files", "Finding your features" and
  "Finding your code". <https://github.com/cucumber/cucumber-js/blob/main/docs/configuration.md>
- [CUKE-ESM] cucumber-js `docs/esm.md`, "ES Modules (experimental)".
  <https://github.com/cucumber/cucumber-js/blob/main/docs/esm.md>
- [CUKE-TS] cucumber-js `docs/transpiling.md`, "ESM": `tsx` through `tsx/esm/api` `register()`,
  loaded by the `import` option.
  <https://github.com/cucumber/cucumber-js/blob/main/docs/transpiling.md>

These pages are on the `main` branch. The configuration page warns that `main` can describe
unreleased features. Phase 1's test gate is the check that the documented setup works on the
released version. The ambiguous-step behaviour is not cited. Phase 1's gate measures it.

**Tier 2 — named, not opened here.**

- [ECMA-262] ECMA-262, §21.3.2, Function Properties of the Math Object: the functions are
  implementation-approximated. (Also cited by `wasm-backend.md`.)

**Other — held outside the repository.**

- An example step catalogue that the owner supplied on 2026-11-29. The lessons in Context come
  from it. No part of it is quoted.

**Tier 3 — verified against the tree at `df70fb7` on 2026-11-29. Re-verify before Phase 1.**

- `src/index.ts:20-28, 78` · `src/evaluate.ts:20, 26-29, 41-47, 49-52, 53-66, 84-88, 137, 242` ·
  `src/compile.ts:153-161` · `test/compile.test.ts:847` · `scripts/differential.mjs:76` ·
  `package.json` (`type`, `engines`, `scripts`) · `tsconfig.json` (`include`) · `vitest.config.ts`
  (`include`) · `.claude/tasks/_index.md` (the `state-to-outputs` row, "Known gap").

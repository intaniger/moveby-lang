# moveby-lang

A small pure functional language over numbers.

A program declares its inputs and its results. The inputs are a dynamic record, which the host
supplies every frame, and `using` values, which the host supplies once, at init. The
results are **named outputs**: numeric `out field` values, and `object` records of numeric
properties. Evaluating a program yields **one record per frame** — each output under its name,
each object carrying `$kind`, the number of its call name. Strings appear only as a call
kind's literal arguments, carried into the result untouched; there are no other strings, no
collections, and no effects. A
`WHEN` block value can measure a dynamic input with `delta`, which is the one thing that makes a
frame depend on the frames drawn before it — the instance holds that one snapshot table, and
everything else stays a pure function of its inputs.

One program can be many files. `import` brings functions from a file, and `move` puts a file's
outputs into the program, under a name with `as` and with its `using` inputs given by `with`.
Both disappear at compile time, and the host reads the files
(`compileSource(text, uri, { resolve })`). Part 2 §02 states the rules.

```moveby-lang
dynamic { position }
using { tree, road_width }

let ramp a b = clamp((position - a) / (b - a), 0, 1)

out field camera_y = 2

object tree_1 = image(tree) {
    x = road_width / 2, y = 0, z = 20,
    scale = 1 + 0.2 sin(0.7 position)
}

object hello = text("HELLO") {
    x = 0, y = 6, z = tree_1.z + 30,
    alpha = 0, height = 3 ramp(20, 35),
    lateral = interpolate position: 20..35 -> -13..-14 [gentle]
}

WHEN position > 20 { hello.alpha = 1 }
WHEN position > 30 { hello.alpha = 0.5, camera_y = 3 }
WHEN position > 40 { hello.height = 3 ramp(20, 35) + delta position }
```

This is **not** an animation system and not a renderer. It computes numbers. A host that wants
to animate something evaluates it per frame and does the animating itself.

## Documentation

**[`guide/`](guide/README.md) is the user guide**: installation, a quick start, how to run a
program and read its frames, and the API reference (`npm run docs:api`).

**[`docs/`](docs/README.md) is the handbook** — nine parts that take a reader with no context to
the point of contributing safely. Start at [`docs/README.md`](docs/README.md).

| Part | For |
|------|-----|
| [1 Overview](docs/01-overview.md) | the map, the three lifecycle bands, the drift-risk table |
| [2 Language](docs/02-language.md) | declarations, outputs, objects, `WHEN`, `delta`, `interpolate`, grammar, precedence, the twelve builtins |
| [3 Compiler](docs/03-compiler.md) | the stages, the exact fold, frame layout, the diagnostic contract |
| [4 Bytecode](docs/04-bytecode.md) | all 32 instructions, the block table, and their stack effects |
| [5 Verification](docs/05-verification.md) | Proof A, Proof B, the block-table check, the twenty-five error codes |
| [6 Runtime](docs/06-runtime.md) | the dispatch loop, the snapshot step, a traced frame, the four guarantees |
| [7 Testing](docs/07-testing.md) | the gate, the hostile suite, the differential harness |
| [8 Recipes](docs/08-recipes.md) | add an instruction, end to end |
| [9 Roadmap](docs/09-roadmap.md) | done, missing, and the order to build it in |

## Why it looks like this

Four properties are load-bearing. Each one buys a guarantee the runtime depends on.

| property | what it buys |
|----------|--------------|
| **first-order** — a function is never a value | every call is direct and saturated, so there is no closure to allocate; and implicit multiplication (`15exp(-x)`) is unambiguous, because application is always `f(a, b)` |
| **strict** — call by value | the reading order is the evaluation order |
| **no recursion** — the call graph is acyclic | the frame array can be sized at compile time |
| **total branches** — every `if` has an `else` | both arms leave the stack at the same height |

Breaking any of them invalidates a proof in `runtime/src/verify.rs`.

## Layout

```
src/                     the compiler — Langium front end, TypeScript
  moveby-lang.langium           the grammar; the header states the invariants
  compile.ts             collect, resolve, acyclic, check, emit, link
  fold.ts                stage 5b: the exact fold — constants, dead code, five identities
  evaluate.ts            a reference evaluator, plus init/draw for using inputs
  math.ts                the definition of sin, cos, exp and pow: musl's f32 algorithms as one list
  wasm.ts                bytecode to one WebAssembly module per program, and its loader
  index.ts               parse + compile; the only call a host needs
  generated/             Langium output — committed, never hand-edited
runtime/                 the runtime — Rust, no dependencies, compiles to WASM
  src/op.rs              the instruction set
  src/verify.rs          Proof A (operand stack) and Proof B (frames, call depth)
  src/eval.rs            the dispatch loop, on three fixed arrays
test/                    front-end tests
e2e/                     behaviour scenarios (Cucumber), their steps and the case catalogue
examples/                programs the differential harness sweeps
scripts/differential.mjs generates a Rust test from the TS evaluator's output
```

The compiler and the runtime are deliberately separate processes with one artifact between
them: bytecode. The runtime never parses, which is what lets it ship with no dependencies.

## The two proofs

Bytecode can reach the runtime without passing through the compiler, so nothing is evaluated
until both proofs pass. `Verified` cannot be built any other way, and the evaluator accepts
nothing else — it indexes its arrays with no run-time guard, because the proofs are the guard.

**Proof A — the operand stack, per function.** A single accumulating scan over the instruction
array is sound only for straight-line code: it assumes the next instruction always runs after
this one, and a jump breaks that. So Proof A keeps a height table and checks it *at each jump
target* rather than accumulating. Two jumps to one target must agree. This is the rule a
WebAssembly validator applies at a block boundary, and it is sound here only because jumps are
forward-only.

**Proof B — frames and call depth.** Proof A bounds one function; it says nothing about how many
frames are live at once. The language forbids recursion, so the call graph is acyclic — and
`verify` is where that stops being a convention and becomes a checked fact. With no cycle the
graph is a DAG, so the frame bound is the heaviest root-to-leaf path and the call-depth bound is
the longest one.

## Getting started

```bash
npm install
npm run langium:generate     # after any edit to src/moveby-lang.langium
npm run check                # every check — the gate
```

| command | what it does |
|---------|--------------|
| `npm test` | front-end tests (vitest) |
| `npm run test:runtime` | runtime tests (cargo) — needs no network and no npm |
| `npm run test:e2e` | behaviour scenarios (Cucumber), on `evaluate` |
| `npm run test:e2e:wasm` | the same scenarios on the WebAssembly module `toWasm` builds |
| `npm run test:expected-failures` | each known defect and each harness trap still fails as stated |
| `npm run cases:check` | the case catalogue and the scenarios agree |
| `npm run vocabulary` | regenerate `e2e/VOCABULARY.md` from the step doc comments |
| `npm run check` | all of the above and the runtime; the gate the lifecycle depends on |
| `npm run langium:generate` | regenerate the parser and AST from the grammar |
| `npm run build` | generate, then compile TypeScript |
| `npm run build:wasm` | compile the runtime to wasm — **builds, but exports nothing yet; see Status** |

### Behaviour scenarios

A file in `e2e/features/` states behaviour in Gherkin: a program, its inputs, and the frame or the
diagnostic you expect.

```gherkin
@OUT-01
Scenario: a constant output
  Given the program:
    """
    out field total = 2 + 3 * 4
    """
  When the program is compiled
  And the program is initialised
  And frame "f" is drawn
  Then in frame "f", total is 14
```

The sentences are a closed set, listed in [`e2e/VOCABULARY.md`](e2e/VOCABULARY.md). To
add a case, add a row to [`e2e/CASES.md`](e2e/CASES.md) and a scenario tagged with the
row's id. `is` is exact in `f32`. `is about 404.175` allows half a unit of the last written digit,
for `sin`, `cos`, `exp`, `pow` and `sqrt`. After a change to a step registration, run
`npm run vocabulary`. The suite drives `src/` directly, so it needs no build, but a grammar edit
still needs `npm run langium:generate` first. It does not reach the Rust runtime.

A scenario tagged `@bug` states the required behaviour for a known defect. `npm run test:e2e`
leaves it out, and `npm run test:expected-failures` demands that it still fails.

### The differential harness

There are two implementations of one instruction set, and two implementations of anything drift.
`scripts/differential.mjs` compiles every example with the front end, records what the
TypeScript evaluator returns, and writes those samples into a Rust test as literals.

```bash
npm run build && node scripts/differential.mjs && npm run test:runtime
```

It uses a relative tolerance rather than exact equality, for one stated reason: the arithmetic,
comparison, branch and call instructions are bit-exact across both evaluators, but the
transcendentals are not. The language defines `sin`, `cos`, `exp` and `pow` as musl's `f32`
algorithms, written once as a list of exact operations in `src/math.ts`; `evaluate` runs that
list, while Rust's `f32::cos` and its siblings use their own, so the two can differ in the last
bit. The tolerance
absorbs that and nothing larger — a wrong branch or a wrong frame slot moves the result by
orders of magnitude.

## A host of the WebAssembly module

`toWasm(bytecode)` gives one `.wasm` file per program. It has no imports, one fixed memory, and
a custom section `moveby.host` with the table a host needs: the dynamic and using leaf paths in
order, the `out[]` offset, each leaf's path, each object's kind and each `delta` block. In
JavaScript, `loadWasm(bytes).init(values).draw(values)` gives the same records as `evaluate`,
bit for bit — both calls take one nested object shaped as the declaration is, and a missing
leaf throws a stable code (`using_missing` at init, `dynamic_missing` per frame). A host in
another language writes that wrapper again from the table, and keeps
this contract, which the module cannot enforce because it never traps:

- Call `$init` once, with the using inputs in the table's order, before the first `$fill`.
  If not, every using input reads as `0`.
- A kind argument tagged `0x02` names a memory word: the `f32` at byte `4·slot`. Read it after
  `$init`. It is a using slot, or a word that `$init` computed for a `with` expression, so do not
  look it up in your own list of using values.
- Call `$fill` once per frame, with the dynamic inputs in the table's order, as `f32`. Then read
  each value from `out[]`.
- Do not write into `out[]`, the computed kind arguments, the memo or the math tables. A write
  there changes later values with no error. Read `out[]` and the words a kind argument names.
- Give the module enough stack. `toWasm` refuses a program whose costliest call path is over
  half the stack Node gives a module. That bound is measured on Node only: an engine with a
  smaller stack, often JavaScriptCore, can still trap during a frame.

## One decision is open

**The language has one number type.** Adding a separate `int` is a one-way door, and it is not
settled: `f32` division by zero yields an infinity, but `i32.div_s` *traps*, so `int` would
introduce a trap path into code that must not panic. `CLAUDE.md` §10 states the three available
answers. Until one is chosen, the language stays single-type.

## Status

A scaffold, and green: 142 front-end tests, 39 runtime tests, 4 differential tests, 1 doctest.
The grammar, the compiler stages and the fold, both proofs, the evaluator and the differential harness
are in place. A program states its results as outputs — fields and objects — with `using`
values bound at init, dotted reads across outputs, `WHEN` overrides, and `delta f` in a
block value: the change of a dynamic input since the block turned on, with the snapshot table
held by the instance; `compileSource` returns a manifest beside the bytecode and a `warnings`
list on every result.

**The one real gap is the seam between the two halves.** The compiler emits a TypeScript
object; the runtime consumes a Rust struct; nothing serialises between them. Today the only
bridge is `scripts/differential.mjs`, which writes Rust *source literals* — fine as a test, not
a delivery mechanism. So `npm run build:wasm` compiles (362 bytes) but exports nothing, because
the crate carries no `#[wasm_bindgen]` surface yet.

Three things follow from that, in order:

1. **A bytecode wire format**, with a writer in the compiler and a reader in the runtime. The
   reader is untrusted input, so it runs both proofs before anything is evaluated — that is
   already what `Verified::new` requires.
2. **The `#[wasm_bindgen]` surface**: load bytes, run both proofs, evaluate against a STATE
   record written into linear memory once per call.
3. **A CLI** to compile a `.moveby` file to that format.

Not started, and not needed to evaluate the design: no language server.

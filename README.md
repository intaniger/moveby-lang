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

**[`docs/`](https://github.com/intaniger/moveby-lang/blob/main/docs/README.md) is the handbook** — nine parts that take a reader with no context to
the point of contributing safely. Start at [`docs/README.md`](https://github.com/intaniger/moveby-lang/blob/main/docs/README.md).

| Part | For |
|------|-----|
| [1 Overview](https://github.com/intaniger/moveby-lang/blob/main/docs/01-overview.md) | the map, the three lifecycle bands, the drift-risk table |
| [2 Language](https://github.com/intaniger/moveby-lang/blob/main/docs/02-language.md) | declarations, outputs, objects, `WHEN`, `delta`, `interpolate`, grammar, precedence, the twelve builtins |
| [3 Compiler](https://github.com/intaniger/moveby-lang/blob/main/docs/03-compiler.md) | the stages, the exact fold, frame layout, the diagnostic contract |
| [4 Bytecode](https://github.com/intaniger/moveby-lang/blob/main/docs/04-bytecode.md) | all 32 instructions, the block table, and their stack effects |
| [5 Verification](https://github.com/intaniger/moveby-lang/blob/main/docs/05-verification.md) | Proof A, Proof B, the tables, the fields, the twenty-seven codes |
| [6 Runtime](https://github.com/intaniger/moveby-lang/blob/main/docs/06-runtime.md) | the module: `$init`, `$fill`, the memory, the module rules; the snapshot step; the leaf cache |
| [7 Testing](https://github.com/intaniger/moveby-lang/blob/main/docs/07-testing.md) | the gate, the hostile suite, the two paths compared |
| [8 Recipes](https://github.com/intaniger/moveby-lang/blob/main/docs/08-recipes.md) | add an instruction, end to end |
| [9 Roadmap](https://github.com/intaniger/moveby-lang/blob/main/docs/09-roadmap.md) | done, missing, and the order to build it in |

## Why it looks like this

Four properties are load-bearing. Each one buys a guarantee the verifier and the paths depend on.

| property | what it buys |
|----------|--------------|
| **first-order** — a function is never a value | every call is direct and saturated, so there is no closure to allocate; and implicit multiplication (`15exp(-x)`) is unambiguous, because application is always `f(a, b)` |
| **strict** — call by value | the reading order is the evaluation order |
| **no recursion** — the call graph is acyclic | every run ends, and a module's stack use can be bounded |
| **total branches** — every `if` has an `else` | both arms leave the stack at the same height |

Breaking any of them invalidates a proof in `src/verify.ts`.

## Layout

```
src/                     the compiler — Langium front end, TypeScript
  moveby-lang.langium           the grammar; the header states the invariants
  compile.ts             collect, resolve, acyclic, check, emit, link
  fold.ts                stage 5b: the exact fold — constants, dead code, five identities
  verify.ts              the verifier: Proof A, Proof B, the tables, the fields
  evaluate.ts            the interpreter: evaluate, and init/draw with the leaf cache
  math.ts                the definition of sin, cos, exp and pow: musl's f32 algorithms as one list
  wasm.ts                bytecode to one WebAssembly module per program, and its loader
  index.ts               parse + compile; the only call a host needs
  generated/             Langium output — committed, never hand-edited
test/                    front-end tests
e2e/                     behaviour scenarios (Cucumber), their steps and the case catalogue
examples/                programs that test/wasm.test.ts sweeps on both paths
```

The compiler and the paths that run a program are deliberately separate, with one artifact
between them: bytecode. A module holds no parser, which is what lets it ship with no imports.

## The two proofs

A `Bytecode` object can reach a path without passing through the compiler, so nothing is
translated or evaluated until the verifier passes: `toWasm`, `init` and `evaluate` each run
`verify` first, and a refusal is one stable code. The paths index with no run-time guard,
because the verifier is the guard. A `.wasm` file from another source is not checked.

**Proof A — the operand stack, per function.** A single accumulating scan over the instruction
array is sound only for straight-line code: it assumes the next instruction always runs after
this one, and a jump breaks that. So Proof A keeps a height table and checks it *at each jump
target* rather than accumulating. Two jumps to one target must agree. This is the rule a
WebAssembly validator applies at a block boundary, and it is sound here only because jumps are
forward-only.

**Proof B — the call graph.** Proof A checks one function; it says nothing about the calls
between functions. The language forbids recursion, so the call graph must be acyclic — and
`verify` is where that stops being a convention and becomes a checked fact. With forward jumps
and no cycle, every run ends, and `toWasm`'s depth bound can price the costliest path through the
DAG.

The verifier also checks each fact the bytecode states twice — a leaf's code and its read-set, a
slot and its part of the record, a kind's id and the kind names — and refuses a disagreement with
its own code (`docs/05-verification.md`).

## Getting started

```bash
npm install
npm run langium:generate     # after any edit to src/moveby-lang.langium
npm run check                # every check — the gate
```

| command | what it does |
|---------|--------------|
| `npm test` | front-end tests (vitest) |
| `npm run test:e2e` | behaviour scenarios (Cucumber), on `evaluate` |
| `npm run test:e2e:wasm` | the same scenarios on the WebAssembly module `toWasm` builds |
| `npm run test:expected-failures` | each known defect and each harness trap still fails as stated |
| `npm run cases:check` | the case catalogue and the scenarios agree |
| `npm run vocabulary` | regenerate `e2e/VOCABULARY.md` from the step doc comments |
| `npm run check` | `tsc --noEmit` and all of the above; the gate the lifecycle depends on |
| `npm run langium:generate` | regenerate the parser and AST from the grammar |
| `npm run build` | generate, then compile TypeScript |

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

The sentences are a closed set, listed in [`e2e/VOCABULARY.md`](https://github.com/intaniger/moveby-lang/blob/main/e2e/VOCABULARY.md). To
add a case, add a row to [`e2e/CASES.md`](https://github.com/intaniger/moveby-lang/blob/main/e2e/CASES.md) and a scenario tagged with the
row's id. `is` is exact in `f32`. `is about 404.175` allows half a unit of the last written digit,
for `sin`, `cos`, `exp`, `pow` and `sqrt`. After a change to a step registration, run
`npm run vocabulary`. The suite drives `src/` directly, so it needs no build, but a grammar edit
still needs `npm run langium:generate` first.

A scenario tagged `@bug` states the required behaviour for a known defect. `npm run test:e2e`
leaves it out, and `npm run test:expected-failures` demands that it still fails.

### The two paths

There are two implementations of one instruction set — the interpreter and the module — and two
implementations of anything drift. The behaviour suite runs every scenario on both, and
`test/wasm.test.ts` sweeps every example through both, bit for bit. Every comparison is exact:
the arithmetic is IEEE in `f32` on both, and `sin`, `cos`, `exp` and `pow` run one list of exact
operations from `src/math.ts` on both.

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
introduce a trap path into code that must not trap. `CLAUDE.md` §10 states the three available
answers. Until one is chosen, the language stays single-type.

## Status

Green: 511 vitest tests, 1,734 behaviour scenarios on each backend, 526 catalogue rows and 37
expected failures (2026-12-01). The grammar, the compiler stages and the fold, programs of many
files, the verifier, the interpreter, the WebAssembly module and its loader, and the editor
extension are in place. A program states its results as outputs — fields and objects — with
`using` values bound at init, dotted reads across outputs, `WHEN` overrides, and `delta f` in a
block value: the change of a dynamic input since the block turned on, with the snapshot table
held by the instance; `compileSource` returns a manifest beside the bytecode and a `warnings`
list on every result.

A compiled program reaches a host as a `.wasm` module with its host table, so no bytecode wire
format is needed for delivery. What is open:

1. **A check of a `.wasm` file from another source.** The verifier reads bytecode, and a module
   from elsewhere has only the engine's validator.
2. **A CLI** to compile a `.moveby` file to a module.
3. **A bytecode wire format**, only for a host that wants bytecode rather than a module.

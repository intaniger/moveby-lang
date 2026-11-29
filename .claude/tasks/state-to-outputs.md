# State to outputs — a program declares its results

## Summary

Today a moveby-lang program maps one STATE record to one number. This plan changes the language
so that a program maps its inputs to a set of named outputs. A program declares two inputs: `state`,
which the host supplies every frame, and `static input`, which the host supplies once, at init. It
declares two kinds of output: a numeric field, and an object, which is a record of numeric
properties. One output can read another. A top-level `WHEN` block overrides an output while its
condition holds. The compiler also returns a manifest, which moveby's build uses to validate the
program against moveby's own rules. The language stays generic: it knows no moveby kind and no
moveby property.

**The accepted cost:** the surface grows by five forms, and every existing test and example is
rewritten. A result is no longer numbers only: each object carries a `$kind` entry in every frame.
For a call kind, `$kind` is a string, and `$args` carries the call's literal arguments. The interpreter in `runtime/` keeps its ceilings, so it cannot run a corpus-scale scene.
The revised `wasm-backend` plan carries that scale (decision H).

## Context

### What exists today

```
source.moveby ─► parse ─► compile ──────────────────────► Bytecode ─► evaluate(state) ─► one f32
                          src/compile.ts:120                          src/evaluate.ts:28
                          entry = `let main`, funcs[0]                runtime/src/eval.rs:91
```

The single-entry rule lives in these places:

- `ENTRY_NAME` and its checks: `src/compile.ts:116`, `:141–149`.
- The link order puts the entry first: `src/compile.ts:179–180`. The call placeholder uses the
  same order: `src/compile.ts:243–245`.
- Both evaluators start at `funcs[0]`: `src/evaluate.ts:41`, `runtime/src/eval.rs:91`.
- `Program` documents `funcs[0]` as the entry: `runtime/src/op.rs:107–109`.

These facts constrain the design:

- A bare name resolves to a local slot, then to a state field (`src/compile.ts:254–265`). A name
  that is a function is an error, by the first-order rule (`src/compile.ts:266–276`).
- Proof B already takes every function as a root. The loop over all functions is at
  `runtime/src/verify.rs` (`verify_call_graph`, `for i in 0..n`). So a run that starts at any
  function is inside the proven bounds.
- `LoadState(u8)` reads one slot of the input slice. `state_arity` bounds the index
  (`runtime/src/op.rs:25`, `:115`; `runtime/src/verify.rs:232`).
- The interpreter ceilings are `MAX_CODE 4096` and `MAX_FUNCS 256` (`runtime/src/verify.rs:29–37`).
  The committed `track.bin` holds 193 objects with 7 properties each, so its leaves alone exceed
  256 (`.claude/docs/animation-language-gap-20261129.md`, G10 and G2).
- `npm run check` runs `vitest run` and then `cargo test` (`package.json:26`). Each phase must leave
  both green.

### Why it is not enough

A moveby scene needs many values in each frame: 584 animated channels in the corpus
(`animation-language-gap-20261129.md`, G1). One number per program cannot carry them. The owner set
the target on 2026-11-29: "the language should turn from `number` -> `number` to `State Object` ->
`Objects with properties`", and "`object` means an output".

## Decision

Replace the single entry with an output table. Each field and each object property compiles to its
own function, called a **leaf**. A static input is appended to the input record and is read with the
existing `LoadState`. `WHEN` lowers into the leaf as nested `if` expressions. So the plan adds no
instruction. The Rust runtime gains an output table and two verify checks.

The forms, with the owner's decisions of 2026-11-29 folded in:

```
state { position, time }                     // per frame
static input { tree, road_width }            // once per init (A: readable, like a state field)

let ramp x a b = clamp((x - a) / (b - a), 0, 1)
let spot_z = 20                              // E: reads as `spot_z`, a value

out field camera_y = 2                       // a numeric output (`export` stays free for files)

object tree_1 = tree {                       // `tree` must be a static input (J)
  x = road_width / 2, y = 0, z = spot_z,
  scale = 1 + 0.2 sin(7.854 time)
}

object hello = text("HELLO") {               // a call kind: literal arguments, not checked (J)
  x = 0, y = 6, z = tree_1.z + 30,           // D: one output reads another
  alpha = 0,
  height = 3 ramp(position, 20, 35)
}

WHEN position > 20 { hello.alpha = 1 }       // L: a top-level override of an output
WHEN position > 30 { hello.alpha = 0.5 }     // M: where both hold, the later block wins
WHEN position > 50 { camera_y = 3 }          // N: a WHEN may set a field
```

The result for one frame is a record. Fields are at the top level, beside the objects (E3). Each
object also carries `$kind` (O). An object with a call kind carries `$args` too:

```
{ camera_y: 2,
  tree_1: { $kind: 17, x: …, y: 0, z: 20, scale: … },
  hello:  { $kind: "text", $args: ["HELLO"], x: 0, y: 6, z: 50, alpha: …, height: … } }
```

More choices, with their costs:

- **Inside an object block, a bare property name reads the sibling property.** It shadows a
  top-level name with the same spelling. The cost: moving a property to another object can change
  what a name means.
- **`static`, `input`, `out`, `field`, `object` and `WHEN` become reserved words.** The cost: no
  program can use one of them as a name.
- **A bare name inside a `WHEN` block reads the top-level name.** A sibling is written
  `hello.height` there. The cost: one bare name reads two things in an object block and in `WHEN`.
- **A call argument is a literal: a `NUMBER` or a `STRING` terminal.** `$args` holds the arguments
  as an array. A number there is rounded to `f32`. The cost: `-1` is not a literal, so
  `cell(-1)` is a parse error.
- **A name kind has no `$args` key.** The cost: a page checks that the key exists before it reads
  it.
- **`spot_z()` stays legal.** It is a call of a zero-parameter function. The cost: one name has two
  spellings at a read.
- **`WHEN` keeps the owner's capital spelling.** The other keywords are lowercase. The cost: one
  keyword breaks the case pattern.

## Architecture

### The pipeline after

```
source.moveby ─► parse ─► compile ─┬─► Bytecode { code, funcs, outputs, inputs }
                                   │       │
                                   │       ├─► init(statics) ── missing? ──► InitError static_input_missing
                                   │       │        │
                                   │       │        └─► draw(state) ─► { camera_y, tree_1: {$kind, …}, hello: {$kind, $args, …} }
                                   │       │
                                   │       └─► runtime/  Verified::outputs() ─► eval(output, input) per leaf
                                   │
                                   └─► Manifest ─► moveby's build validates kinds and properties (C, I)
```

### Where a run starts

| option | verdict | reason |
|--------|---------|--------|
| **1. An output table: one leaf function per output value** | **chosen** | Proof A is per function, so it holds unchanged. Proof B already bounds a run from any function. A read of another output is a plain `Call`. **Cost:** one function per property, so a large scene reaches `MAX_FUNCS` fast. |
| 2. One entry function that writes every value | lost | It needs a store-to-output instruction. That touches `R`, `V` and `E`, and it gives the host no way to evaluate one value alone. |
| 3. Keep one entry and pack the outputs into one number | lost | It is not a record. It breaks E3. |

### Where a static input lives

| option | verdict | reason |
|--------|---------|--------|
| **1. Append it to the input record, after the state fields. Read it with `LoadState(n + j)`** | **chosen** | No new instruction. Proof A and the index check at `runtime/src/verify.rs:232` cover it unchanged. **Cost:** the host passes the static values on every call. `init` keeps them in one array and appends them. The Rust field name `state_arity` now under-describes: it is the width of the whole input record. |
| 2. A new `LoadStatic(u8)` instruction and a second slice | lost | It touches `R`, `V`, `E`, `evaluate` and the differential for a gain that option 1 already gives. |

### Name resolution

One namespace holds every top-level name: state fields, static inputs, `let` functions, fields and
objects. Two top-level declarations with one name are a compile error. A bare name resolves in this
order:

1. A local slot: a parameter, or a `let … in` binding. It shadows everything else, as today.
2. Inside an object block only: a property of that object. It gives a `Call` to that leaf.
3. The top-level namespace. A state field or a static input gives `LoadState`. A zero-parameter
   `let` or a field gives a `Call` to its function. A `let` with parameters keeps today's
   first-order error.

A dotted name, `tree_1.z`, resolves to the leaf of property `z` of object `tree_1`. It is legal
everywhere, also inside `tree_1`'s own block.

A `WHEN` condition and a `WHEN` value are outside every object block. Step 2 does not apply to
them. In `WHEN position > 20 { hello.alpha = height }`, `height` is the top-level `height`. The
sibling is written `hello.height`.

The sibling rule has these effects:

- A property that reads its own bare name is a cycle. `x = x + 1` does not read a top-level `x`.
- A shadowed zero-parameter `let` stays reachable as `name()`. A call always names a function.
- A shadowed state field, static input or field has no spelling inside that block.
- A `let` function body never sees a sibling. The rule follows the position in the source.
- The kind slot is not a read. It always names a static input or a call.

The reserved words after this plan are: `state`, `static`, `input`, `out`, `field`, `object`,
`WHEN`, `let`, `in`, `if`, `then`, `else`, `import`, `from`.

### Leaf names

The leaf of property `z` of `tree_1` is named `tree_1.z` in `Func.name`. The `ID` terminal cannot
spell a dot (`src/moveby-lang.langium`, `terminal ID`). So a user `let tree_1_z` never collides with
a leaf, and the plan needs no rule for lowered names. A field's leaf has the field's own name.

### The `$kind` and `$args` entries

The page has no manifest (I). So the bytecode holds what `draw` needs. Its output table keeps, for
each object, the object name, the leaf of each property, and the kind. The kind is a static input
slot, or a call name with its literal arguments.

| option | verdict | reason |
|--------|---------|--------|
| **1. The TypeScript result builder adds `$kind` and `$args`** | **chosen** | A name kind reads the static value that `init` already holds. A call kind copies the call name and its arguments. No function and no instruction is added. No string reaches a leaf or the Rust runtime. **Cost:** `runtime/` alone gives neither entry. |
| 2. One extra leaf per object | lost | A leaf returns one `f32`, so it cannot give a string. It also adds one function per object under `MAX_FUNCS`. |

The result carries `$kind` in every frame. For a name kind it is a number, the static input's
value. For a call kind it is a string, the call name: `"text"` for `text("HELLO")`. A call kind
also gives `$args`, the array of its literal arguments: `["HELLO"]`. The language knows no call
name. No property and no expression can spell `$kind` or `$args`, because the `ID` terminal
(`/[_a-zA-Z][\w_]*/`) has no `$`. So neither key collides.

### `WHEN` lowering

```
object hello = text("HELLO") { …, alpha = 0 }         rest value r
WHEN c1 { hello.alpha = v1 }                          first in the file
WHEN c2 { hello.alpha = v2 }                          later in the file

leaf `hello.alpha` =  if c2 then v2 else if c1 then v1 else r
```

One leaf then holds expressions from two places. Each expression keeps its own scope:

| part of the leaf | where the author wrote it | a bare name can read |
|------------------|---------------------------|----------------------|
| `r` | inside the object block | a local, a sibling, a top-level name |
| `c1`, `v1`, `c2`, `v2` | in a `WHEN` block | a local, a top-level name |

The scope travels with the expression, not with the leaf. The compiler resolves each expression
before it joins them. A `let … in` binding in one of them never reaches another. Today one `slots`
map serves a whole body (`src/compile.ts:233–260`), and a binding stays in it (D3). So the lowering
must give each expression its own map.

The compiler gathers every `WHEN` that targets one output, in file order. The last one is
outermost, so it wins where both conditions hold (M). The condition is false only when it is
`0.0`. A NaN condition is true. That is the existing `JumpIfFalse` rule
(`runtime/src/op.rs:75–76`). A `WHEN` value that reads its own target is a cycle. The acyclic stage
rejects it by name.

### Reads and cycles

A read of another output is a `Call` to its leaf. Each leaf is pure, so no execution order exists.
Nothing caches a value inside one frame. If ten objects read `tree_1.z`, the leaf runs eleven times
in that frame.

Today the acyclic stage walks only call syntax, by name (`src/compile.ts:151–166`, `:443`). That
is not enough after this plan. A bare name can now be a call, and one spelling can have two targets.
In the leaf `hello.alpha`, `height` in the rest value is `hello.height`. `height` in a `WHEN` value
is the top-level `height`.

So name resolution becomes its own step:

```
parse ─► collect ─► resolve (per expression, with its scope) ─► acyclic (resolved edges) ─► emit
```

The resolve step gives each name one target. The acyclic stage and the emit stage both use that
target. A cycle diagnostic names the source terms, for example `a.x → b.x → a.x`. Proof B checks
the cycle again.

### The Rust runtime

- `Program` gains `outputs: Vec<u32>`: function indices, in output order.
- `verify` gains two checks, each with a distinct `code()`. `OutputOutOfRange`
  (`output_out_of_range`): an index is not below `funcs.len()`. `OutputArity` (`output_arity`): an
  output function takes a parameter.
- `Verified::outputs()` gives one `OutputId` for each entry. An `OutputId` can be built only from a
  `Verified`, so it is proven in range. `Verified::eval(output, input)` starts the run at that
  function. `StateTooShort` stays the only `EvalError`.

### The manifest

`compileSource` returns the manifest beside the bytecode (I). The page and the module never see it.

```json
{
  "state": ["position", "time"],
  "static": ["tree", "road_width"],
  "outputs": [
    { "name": "camera_y", "type": "field", "at": "scene.moveby:8" },
    { "name": "tree_1", "type": "object", "kind": { "name": "tree" },
      "properties": ["x", "y", "z", "scale"], "at": "scene.moveby:10" },
    { "name": "hello", "type": "object", "kind": { "name": "text", "args": ["HELLO"] },
      "properties": ["x", "y", "z", "alpha", "height"], "at": "scene.moveby:15" }
  ]
}
```

`at` comes from the Langium CST position of each declaration. Properties keep declaration order.

### Init

`init(bytecode, statics)` takes the static values by name. It throws `InitError` with the code
`static_input_missing` and the name, when a declared static input has no value. It ignores a value
that the program does not declare. It returns an instance, and `instance.draw(state)` returns the
result record. `evaluate(bytecode, input)` stays the low-level reference twin of
`Verified::eval`. It takes the full input record and returns the result record.

## Implementation Plan

Each phase is one end-to-end step: a program that failed before runs after it (memory:
`feedback-commit-by-feature`).

**Both gates apply to every phase.** The test gate is the named command **and** `npm run check`.
The comprehension gate names only a topic. The agent writes the exact question, three lines or
shorter, at the phase boundary, so the owner cannot predict it. This follows `wasm-backend.md`.

Each vitest `-t` string below is the name of a `describe` block in `test/compile.test.ts`. Every
test that a phase lists goes into that block. The Rust tests of Phase 1 go into a module named
`outputs` in `runtime/tests/runtime.rs`.

A phase that changes the bytecode shape regenerates the differential in the same phase:
`npm run build && node scripts/differential.mjs && npm run test:runtime`.

### Phase 1 — field outputs replace the single entry

Build:

- the grammar rule `out field name = expression`, then `npm run langium:generate`;
- the output table in `compile.ts`, and the removal of the single-entry rule at the lines that
  Context lists;
- `evaluate` returns the result record;
- `Program.outputs`, the two verify checks, `OutputId`, `Verified::eval(output, input)`, and the
  doctest in `runtime/src/lib.rs`;
- `scripts/differential.mjs` writes one case set per output, and `runtime/tests/differential.rs` is
  regenerated;
- both examples and every test rewritten with outputs.

Test gate: `npx vitest run test/compile.test.ts -t "outputs: fields"` and
`cargo test --manifest-path runtime/Cargo.toml outputs::`

- `a field output returns its value under its name`.
- `two fields return in declaration order`.
- `a program with no output is rejected`.
- `out and field are reserved words`.
- `output_index_out_of_range_is_rejected`, `output_with_parameters_is_rejected`,
  `every_output_evaluates_from_its_own_function`, `new_error_codes_are_distinct`.
- The existing `every_error_has_a_distinct_code` also lists the two new variants.

Comprehension gate topic: what replaces `funcs[0]` as the start of a run, and why Proof B needs no
change.

### Phase 2 — `static input` and init

Build: the `static input { … }` rule; static inputs appended to the input record; the one-namespace
rule for top-level names; `init` and `InitError`; `draw`.

Test gate: `npx vitest run test/compile.test.ts -t "static input"`

- `a static input is read like a state field`.
- `a static input takes the slot after the last state field`.
- `init stops on a missing static input and names it`.
- `init ignores a value the program does not declare`.
- `a static input and a state field with one name are rejected`.
- `static and input are reserved words`.

Comprehension gate topic: which `LoadState` index a static input gets, and what the host passes on
each call.

### Phase 3 — objects

Build: `object name = kind { property = expression, … }`; the name kind and the call kind with
literal arguments; one leaf per property, named `object.property`; the nested result; the kind
check against `static input` (J); duplicate property and namespace errors.

Test gate: `npx vitest run test/compile.test.ts -t "objects"`

- `an object returns a record of its properties`.
- `a bare kind must be a declared static input`.
- `a call kind takes literal arguments and is not checked`.
- `a duplicate property is rejected`.
- `object is a reserved word`.
- `an object and a let with one name are rejected`.
- `a let named tree_1_z does not collide with the leaf of tree_1.z`.

Comprehension gate topic: why the leaf name `tree_1.z` cannot collide with a user name.

### Phase 4 — reads

Build: the dotted read `tree_1.z`; a field read by its name; a zero-parameter `let` read by its
name (E); the bare sibling read inside an object block; the resolve step; the acyclic stage over
resolved edges, with source-term names.
One example in `examples/` reads across objects, so the differential covers it.

Test gate: `npx vitest run test/compile.test.ts -t "reads"`

- `one object reads another object's property`.
- `a field is read by its name`.
- `a zero-parameter let is read by its name`.
- `a zero-parameter let can still be called`.
- `a read of an unknown property names the object and the property`.
- `a cycle between two properties is rejected and named`.
- `a property that reads its own bare name is a cycle`.
- `a bare sibling name reads the sibling property`.
- `a sibling shadows a top-level let of the same name`.
- `a local let binding shadows a sibling`. The test reads the name only inside the `let … in`
  body, so D3 cannot change its result.

Comprehension gate topic: the call graph of one cross-object read, and where the cycle check sees
it.

### Phase 5 — `WHEN`

Build: the `WHEN condition { target = expression, … }` rule; targets `object.property` and
`field`; the lowering into nested `if`; unknown-target errors.

Test gate: `npx vitest run test/compile.test.ts -t "when"`

- `a WHEN sets a property while its condition holds`.
- `the rest value applies when the condition is false`.
- `a NaN condition counts as true`.
- `the later of two WHEN blocks wins where both hold`.
- `a WHEN sets a field`.
- `a WHEN on an unknown target is rejected`.
- `a WHEN value that reads its own target is a cycle`.
- `WHEN is a reserved word`.
- `a bare name in a WHEN value reads the top-level name, not the target's sibling`.
- `in the same leaf, the rest value still reads the sibling`.
- `a WHEN value and the rest value with one bare name resolve to different targets, and neither is
  a cycle`.
- `a let in a WHEN condition does not reach the rest value`.

Comprehension gate topic: the shape of a leaf with two `WHEN` blocks, for one given input.

### Phase 6 — the manifest

Build: the `Manifest` type, its construction in `compile`, and its return from `compileSource`.

Test gate: `npx vitest run test/compile.test.ts -t "manifest"`

- `the manifest lists both inputs in declaration order`.
- `each output has its type, kind, properties and line`.
- `a call kind's literal arguments appear in the manifest`.

Comprehension gate topic: where an entry's `at` comes from, and what moveby does with it.

### Phase 7 — the `$kind` and `$args` entries

Build: the kind of each object, with its literal arguments, in the output table; the result builder
of `evaluate` and `draw` adds `$kind`, and `$args` for a call kind.

Test gate: `npx vitest run test/compile.test.ts -t "kind entry"`

- `a name kind's $kind is its static input's value in every frame`.
- `a call kind's $kind is the call name as a string`.
- `a call kind's $args holds its literal arguments in every frame`.
- `a name kind has no $args`.
- `$kind as a property name is a parse error`.
- `$args as a property name is a parse error`.

Comprehension gate topic: where `$kind` and `$args` come from, and why Rust gives neither.

### Phase 8 — the documentation

Build: `CLAUDE.md` §10 ("What moveby-lang is", its example, and commitment 8); the header of
`src/moveby-lang.langium`, then `npm run langium:generate`; `docs/02-language.md`; `README.md`.

Test gate: `npx vitest run test/compile.test.ts -t "docs"`

- `every moveby block in docs/02-language.md compiles`.

Comprehension gate topic: the §10 sentence that changed, and the commitment it amends.

## Requirements

Functional:

- [ ] A program with fields and objects returns one record per frame: fields at the top level,
      objects as records of their properties.
- [ ] `init` throws `static_input_missing`, with the name, when a declared static input has no
      value.
- [ ] An expression reads a static input, a state field, a field and a zero-parameter `let` by its
      bare name, and an object property as `object.property`.
- [ ] A bare-name kind that is not a declared static input is a compile error.
- [ ] Inside an object block, a bare property name reads the sibling property.
- [ ] A call kind's `$args` is in every result, and a name kind has no `$args`.
- [ ] A bare name in a `WHEN` block reads a local or a top-level name, never a sibling.
- [ ] Every object in every result carries `$kind`: a number for a name kind, the call name for a
      call kind.
- [ ] A cycle through leaves is a compile error that names the cycle in source terms.
- [ ] Where two `WHEN` blocks on one output both hold, the later one sets the value.
- [ ] `compileSource` returns a manifest with the inputs, and per output its name, type, kind,
      properties and `file:line`.
- [ ] `Verified::eval` gives the same value as `evaluate` for every leaf of every example, within
      the differential tolerance.

Non-functional:

- [ ] No new instruction. `runtime/src/op.rs` keeps its `Op` variants.
- [ ] No new npm or Cargo dependency.
- [ ] `EvalError` keeps one variant.
- [ ] Every new `VerifyError` has a distinct `code()`.
- [ ] `npm run check` is green at every phase boundary.

## Non-goals

- **The 17 wall-clock channels (G).** The owner plans a future `delta` keyword. It snapshots a state
  value at run time and gives the difference from the current value. It is outside this plan.
- **The camera.** The owner parked it: "ignore it for now". The plan adds no camera form. An object
  always takes a kind, so a kind-less object waits for the camera decision.
- **A repeat form.** The output set is fixed at compile time (K).
- **`import` resolution and file visibility.** `export` stays free for that work (B). Every `let`
  stays importable.
- **D1, D2 and D3.** D3 sits in the same `walk` code (`src/compile.ts:308–319`), but it needs its
  own plan.
- **`fill`, the memory layout and the wasm module.** The revised `wasm-backend` plan carries them,
  after this plan (H). That plan also decides how its loader adds `$kind` and `$args`. The
  module's own values stay `f32`.
- **Raise the interpreter ceilings.** A scene above `MAX_FUNCS` or `MAX_CODE` fails verification
  with `TooManyFunctions` or `CodeTooLong`. The wasm path has no such ceiling.
- **moveby's validation.** moveby reads the manifest and owns its own rules: required properties,
  sign properties, asset records. The language checks none of them (C).
- **A cache for repeated reads.** Each read runs its leaf.
- **Units and precedence (G8, G12).** They are separate gaps.

## Open Questions

None.

## Constraints

Each §10 architectural commitment (`CLAUDE.md` §10), and how this plan treats it:

1. **No dependencies, no allocator — kept.** The output table is a `Vec` built once, at load. A run
   still uses the three fixed arrays. The host passes the input slice and reads one value per call.
2. **The runtime never parses — kept.** The manifest and the names stay in TypeScript. The Rust
   runtime sees only function indices.
3. **Nothing is evaluated until both proofs pass — kept.** `OutputId` comes only from a
   `Verified`. Proof A is per function. Proof B already bounds a run from any function
   (`runtime/src/verify.rs`, `verify_call_graph`).
4. **First-order — kept.** A field, an object and a property are never values passed to a function.
   A zero-parameter `let` read by its name is a direct `Call`. Juxtaposition stays unambiguous: a
   function with parameters still cannot appear as a value.
5. **Recursion is checked twice — kept.** The acyclic stage covers leaves and value reads. Proof B
   checks the cycle again.
6. **Jumps are forward-only — kept.** `WHEN` lowers to the existing `if/else` shape
   (`src/compile.ts:321–337`).
7. **No simplification — kept.** The lowering copies each expression as the author wrote it.
8. **Every error is a compile-time or verify-time error, except `StateTooShort` — amended.**
   `static_input_missing` is a second call-time error. It is a property of the init call, not of the
   program. It lives in the TypeScript API (surface `F`), with a stable code. Phase 8 writes the
   amendment into §10.

Other rules this plan must not break:

- **The open decision on `int` stays open** (`CLAUDE.md` §10). Every input and every leaf stays
  `f32`. A result can hold two things that are not one number: a call kind's `$kind` string, and
  its `$args` array. No expression can read them.
- **The compiler returns diagnostics and never throws on bad input** (`CLAUDE.md` §10, TypeScript
  craft rules). `init` throws `InitError` on a bad call, which is host input, not source.
- **`src/generated/` is regenerated after every grammar edit** (`CLAUDE.md` §10, the test command).
- **`verify.rs` matches stay exhaustive with no wildcard** (`CLAUDE.md` §10, Rust craft rules).
- **The old entry form is removed and is not offered again** (memory:
  `feedback-old-entry-form-is-gone`).

## References

**Tier 3 — code, read on 2026-11-29 (renamed tree, uncommitted).**

- `src/compile.ts:116`, `:120–222`, `:151–166`, `:179–180`, `:243–245`, `:254–276`, `:308–337`.
- `src/evaluate.ts:28–41`; `src/index.ts`; `src/moveby-lang.langium` (`StateDecl`, `Primary`,
  `terminal ID`, `terminal STRING`).
- `runtime/src/op.rs:25`, `:75–76`, `:107–116`; `runtime/src/eval.rs:35–41`, `:76–91`;
  `runtime/src/verify.rs:29–37`, `:232`, `verify_call_graph`.
- `package.json:26` (`check`); `scripts/differential.mjs`; `test/compile.test.ts` (69 tests).

**Tier 3 — documents.**

- `.claude/docs/moveby-lang-redesign-20261129.md` §7: every decided fork and every open one.
- `.claude/docs/asset-binding-design-20261129.md`: the kind binding and the `text("…")` kind.
- `.claude/docs/animation-language-gap-20261129.md`: G1, G2, G3, G10.
- `.claude/tasks/wasm-backend.md`: the module layout that the revision changes (H).
- `~/works/interactive-resume/docs/engine-library/10-decisions.md`, rows 36, 40.

**Tier 3 — the owner's answers, 2026-11-29.** In chat and on the decision-queue page
(https://claude.ai/artifact/4N5J2fty9BUyJMiVbop2xT): the result as outputs, E1–E3, C, F, I, L,
`static input`, A, O, B, D, E, K, I′, J, M, N, H, G ("delta", out of scope), and the RFC's OQ1–OQ6:
`out field`; the `$kind` key; `$kind` in every frame; a call kind's `$kind` is the call name; a
bare sibling read shadows; `static` and `input` are reserved. Then OQ7 and OQ8: `$args` carries a
call kind's literal arguments; a bare name in a `WHEN` block reads the top-level name.

# Nested inputs: groups of keys, and kinds as calls

## Summary

An input is a flat list of names today. A host that has a camera with two values must declare
`camera_x` and `camera_y`, and must pass an array in wire order every frame. This plan lets a
declaration hold groups, `camera { x, y }`. The host then passes nested objects to `init` and to
`draw`. The nesting exists only in the source and in the TypeScript API. The compiler gives each
leaf its own slot, and the loader maps each path to its slot once, at load. The WebAssembly module
and the Rust runtime see flat slots, as today. The cost: `Instance.draw` takes an object instead
of an array, which breaks every host, and each frame walks a list of paths.

The plan also makes every object kind a call: `image(<a using leaf>)`, `text("SUN")`. The bare
name kind leaves the language. The call names form an enum, and the manifest gives the number of
each name. The cost: every bare kind in the tests, the features and the documents is rewritten, and
every `$kind` assertion changes.

## Context

A program declares its inputs as flat lists (`src/moveby-lang.langium`, `StateDecl` and
`StaticDecl`). Each name gets one slot of the record, in declaration order (`src/compile.ts`,
stage 1).

The two host calls take the inputs in two shapes (`src/evaluate.ts:113-150`):

```
  init(bytecode, { anchor: 380 })      init values: an object, by name
  instance.draw([405, 0, 2])           frame values: an array, in wire order
```

A host must know the wire order to call `draw`. The order is in the manifest, but a host that
reorders a declaration gets wrong values with no error.

This plan builds on [inputs-rename](inputs-rename.md): `dynamic` and `using` below are the names
that plan introduces. [modules](modules.md) builds on this plan.

An object kind has two forms today (`src/moveby-lang.langium:75-87`):

```
  object tree_1 = tree { … }          name kind: `tree` is a using input
                                      $kind = the using value, a number   (src/evaluate.ts:371)
  object sun = text("SUN") { … }      call kind: literal arguments only
                                      $kind = "text", a string; $args = ["SUN"]   (:373)
```

The name kind does two jobs. It says which asset the object binds, and it is the only thing a host
can read to know what the object is. A host cannot tell an image from a mesh by `$kind`. A host
also reads `$kind` as a number for one form and as a string for the other. The host table in the
module carries the two forms under two tags (`src/wasm.ts:338-340`).

## Decision

The owner decided these on 2026-12-01:

- Inputs support nested keys. The nesting is an abstraction of the TypeScript API. The loader turns
  each path into a slot position before a value reaches the module. The compiled module does not
  know any key.
- Both input kinds take groups: `dynamic` and `using`.
- A declaration writes a group with braces: `dynamic { position, camera { x, y } }` (N1 a).
- `draw` takes a nested object: `draw({ position: 405, camera: { x: 0, y: 2 } })` (N2 a).
- A missing key at `draw` is an error with a new stable code that names the path (N3). The code is
  `dynamic_missing`, beside `using_missing` (OQ1 (a)).
- A leaf that holds anything but a number is a missing leaf, with the same code: a string, an
  object, `undefined`. `NaN` and the infinities are numbers (OQ2 (b)).
- Inputs are nested, and outputs stay flat with dotted keys (N5 a).
- This is its own plan, between `inputs-rename` and `modules` (N6).
- A `with` can replace a whole group. That rule belongs to [modules](modules.md) (N4).

The owner also decided these on 2026-12-01:

- Every object kind is a call. `NameKind` leaves the grammar. An asset is an argument of the call:
  `object tree_1 = image(<a using leaf>) { … }`. OQ6 holds how the argument names the leaf.
- The call names of a program form an enum. The compiler gives each name a number, and the
  manifest returns the numbers. The language stays generic (fork C of
  `.claude/docs/moveby-lang-redesign-20261129.md`): it knows no kind name. moveby checks the names.

OQ3–OQ8 hold the rules this leaves open.

## Architecture

```
  source      dynamic  { position, camera { x, y } }
              using    { anchor, atlas { tree, oak } }

  compile     slot 0 position   1 camera.x   2 camera.y   3 anchor   4 atlas.tree   5 atlas.oak
              manifest.dynamic = ["position", "camera.x", "camera.y"]
              manifest.using   = ["anchor", "atlas.tree", "atlas.oak"]

  load        plan = [ ["position"] → 0,  ["camera","x"] → 1,  ["camera","y"] → 2 ]   once

  draw({ position: 405, camera: { x: 0, y: 2 } })
              walk the plan, write f32 to each slot  ──►  module: in[0..3)
```

### The source

- A group holds names and groups, to any depth. A group holds at least one member.
- The slots follow the declaration, depth first. Two programs with the same declaration have the
  same slots.
- A read names a leaf by its path: `camera.x`. `delta camera.x` works as for any `dynamic` leaf.
- A bare `camera` is a compile error. The language is first-order, and a group is not a number.
- A group name is in the one top-level namespace with every other name. So `camera.x` has one
  reading, and a group and an object cannot share a name.
The grammar changes in three places: `InputField` can hold a group, `Ref` takes a path of any
depth, and `ObjectKind` becomes `CallKind` only (phase 2). `delta` already takes a `Primary` in the
grammar. The compiler check of its operand accepts only a bare name today (`src/compile.ts`,
`nameDeltaFields`), so the check changes. `modules` also needs the path in `Ref`. This plan builds
it first.

### The kinds

```
  source      using { moveby { asset { tree } } }
              object tree_1 = image(moveby.asset.tree) { x = 4, … }
              object sun    = text("SUN")              { x = 0, … }

  compile     kinds = ["image", "text"]                 the index is the number   (OQ3)
              manifest.kinds = ["image", "text"]
              manifest.outputs[tree_1].kind = { name: "image", id: 0,
                                                args: [{ using: "moveby.asset.tree" }] }

  draw        { tree_1: { $kind: 0, $args: [17],    x: 4, … },                    (OQ4, OQ5)
                sun:    { $kind: 1, $args: ["SUN"], x: 0, … } }
```

- A kind is `name(arg, …)`. The name is any identifier. It is not a declared name, and it shares no
  namespace with the program's names.
- An argument that names a `using` leaf gives the value bound at init. The compiler checks that the
  path is a `using` leaf, with `file:line`. This check takes the place of fork J's rule for a bare
  kind.
- The host table in the module keeps one kind form. An argument gets a second tag beside the
  literal: "the value of `using` slot `i`".
- `$kind` is a constant of each object. Fork O′ sends it in every frame. That stays (OQ8).

The answers to OQ3–OQ8 can change this section. The diagram above shows the agent's recommended
option for each.

### The host

- `init(bytecode, values)` takes a nested object.
- `Instance.draw(dynamics)` takes a nested object. It no longer takes an array.
- The loader builds the plan once per instance from the dotted names. A frame then follows the
  plan and does not walk the keys of the host's object. Both `init` (`src/evaluate.ts`) and
  `loadWasm` (`src/wasm.ts`) use one helper, so the two paths cannot disagree.
- A missing leaf throws at `draw` with `dynamic_missing` and its path, for example `camera.y`. A
  leaf that is not a number is missing too, so each frame runs one type test per leaf. A key that
  the program does not declare is ignored, as an extra array element is ignored today.
- `init` applies the same rule to `using` leaves, with `using_missing`.
- `evaluate(bytecode, input)` keeps its flat array. It is the stateless oracle on the record, and it
  has no names. The Rust runtime does not change.

The `moveby.host` section already stores each input name as a string, so it stores `camera.x` with
no change of format.

### Options that were rejected

- **Dotted names in the declaration** (`camera.x, camera.y`). The owner chose braces. Dotted names
  would repeat the group name and allow its members to be spread over the list.
- **A writable view**, `scene.input.camera.x = 3` and then `draw()`. The owner chose an object,
  which matches `init`. A view would avoid the walk and the garbage of an object made per frame.
- **Both an object and an array at `draw`.** Two ways to pass one frame.
- **Nested output records.** The owner kept the outputs flat.
- **Keep the name kind, and give it a path** (`object t = atlas.tree { … }`). This was the plan
  before the owner chose calls. It keeps two kind forms, and `$kind` keeps two types.
- **A kind enum declared by the host.** The language stays generic, so the program cannot depend on
  a list that only moveby holds. OQ3 (c) is the form where the program declares the list.

## Implementation Plan

Each vitest `-t` string is a `describe` block name in `test/compile.test.ts`. Behaviour rows go in
`e2e/CASES.md` (new ids `NEST-01`…) and a new `e2e/features/nested.feature`.

### Phase 1 — groups in the source

Build: the grammar, then `npm run langium:generate`. The depth-first slots and the dotted names in
the bytecode and the manifest. Paths in `Ref` and under `delta`. The diagnostics for a bare group,
an empty group, a group that shares a name, and a path that names no leaf. The editor outline shows
a group. `Instance.draw` still takes the array in this phase. A bare object kind still names a
top-level `using` input in this phase.

Test gate: `npx vitest run test/compile.test.ts -t "nested: source"`, then `npm run check`.

- `a group gives one slot per leaf, depth first`.
- `camera.x reads its own slot`.
- `a path of three levels reads its slot`.
- `delta camera.x is legal`.
- `a bare group is a diagnostic that states the first-order rule`.
- `a group and an object with one name are a diagnostic`.
- `a program without a group gives the same bytecode as before`.

Comprehension gate topic: which slot a given leaf of a two-level group gets.

### Phase 2 — every kind is a call

Build: `ObjectKind` becomes `CallKind` only, then `npm run langium:generate`. The kind enum in the
compiler and in the manifest. A `using` path as an argument. The kind check. `ObjectKind` in
`src/compile.ts`, `buildFrame` in `src/evaluate.ts`, and the host table in `src/wasm.ts` keep one
form. Rewrite each bare kind: 25 in `test/compile.test.ts`, 2 in `test/wasm.test.ts`, 25 lines in
`e2e/features/`, `docs/02-language.md`, `README.md`, and the example in `CLAUDE.md` §10. Rewrite each
`$kind` assertion: 24 in `test/compile.test.ts`, 3 in `test/wasm.test.ts`, 29 in `e2e/features/`.
Counts are from 2026-12-01. The test names below follow the recommended options of OQ3–OQ8.

Behaviour rows in `e2e/CASES.md`, scenarios in `e2e/features/outputs.feature` and
`diagnostics.feature`:

- Change OBJ-01 (`$kind` is the number; `$args` as today) and OBJ-08 (a call named like an object
  built-in).
- Replace OBJ-04, OBJ-05, OBJ-06, OBJ-11 and OBJ-12 (the name kind and its value) with rows for a
  `using` argument: its value in `$args`, at the extremes of `f32`.
- Replace OBJ-09 and DIAG-04 (fork J's check, "is not a declared using input") with "a bare kind is a
  diagnostic" and "an argument that names no `using` leaf is a diagnostic". Rewrite the two
  `diagnostics.feature` table rows that use `object o = k { … }`.
- Change WHEN-10 to an object with a `using` argument.
- New rows `KIND-01`…: the manifest's kind list, a kind with no argument, a `dynamic` argument.

Test gate: `npx vitest run test/compile.test.ts -t "kinds: calls"`, then `npm run check` (it runs
`cases:check` and the expected failures).

- `a bare kind is a diagnostic that shows the call form`.
- `the manifest lists the kind names in name order, and the index is the number`.
- `$kind is the number of the object's call name in every frame`.
- `a using path argument gives the value bound at init in $args`.
- `an argument that names no using leaf is a diagnostic with file:line`.
- `a dynamic input as an argument is a diagnostic`.
- `a kind with no argument parses`.
- `the wasm path and evaluate give the same $kind and $args`.

Comprehension gate topic: which number `$kind` holds for a given object after a program gains a new
kind name.

### Phase 3 — nested objects at the host

Build: the plan helper, `init` and `draw` on both paths, the new stable code. Change the e2e
support (`e2e/support/inputs.ts`, `toStateRecord`) to build the nested object from the `| name |
value |` table, where a name can be a path. Change every `draw([…])` call in `test/` to an object:
96 in `test/compile.test.ts` and 39 in `test/wasm.test.ts` on 2026-12-01. Change commitment 8 in
`CLAUDE.md` §10, the handbook and `README.md`.

Test gate: `npx vitest run test/compile.test.ts -t "nested: host"`, then `npm run check`.

- `draw takes a nested object and gives the frame of the array record`.
- `a missing leaf throws the new code with its path`.
- `a group that holds a number is a missing leaf`.
- `a string or an object at a leaf is a missing leaf`.
- `NaN and Infinity at a leaf are values`.
- `init refuses a using leaf that is not a number`.
- `a key that the program does not declare is ignored`.
- `init takes a nested object for using inputs`.
- `the wasm path and evaluate give the same frames for one nested object`.
- `a frame does not read a key that the plan does not hold` (a getter on an undeclared key does
  not run).

Comprehension gate topic: what a host gets for a frame that leaves out one leaf of a group.

## Requirements

Functional:

- [ ] A declaration can hold groups to any depth.
- [ ] A path reads one leaf. A bare group is a diagnostic.
- [ ] `init` and `draw` take nested objects on both paths.
- [ ] A missing leaf, or a leaf that is not a number, throws a stable code that names the path.
- [ ] Every object kind is a call. A bare kind is a diagnostic.
- [ ] The manifest gives the number of each kind name.
- [ ] An argument can name a `using` leaf, and `$args` holds its value.

Non-functional:

- [ ] The module and the Rust runtime see flat slots, as today.
- [ ] A program without a group gives the same `toWasm` bytes as before.
- [ ] `draw` reads only the paths of the plan, once per frame.

## Non-goals

- Nested output records. The owner kept outputs flat.
- A writable view of the inputs.
- An array form of `draw`.
- A group as a value, or a group as a parameter of a `let`.
- A replacement of a group in `with`. See [modules](modules.md).
- A timing benchmark of the walk.
- A check of a kind name or of its arguments' count. The language stays generic. moveby checks
  both from the manifest (fork C).

## Open Questions

OQ1 (the code's name) and OQ2 (a leaf of the wrong type) were answered on 2026-12-01: (a) and (b).
Decision states both. The rejected options: one `input_missing` code for both kinds, which makes a
host read the kind as well, and `Math.fround` on any value, which lets a host error pass as `NaN`.

The six questions below are open. Each one is a decision the owner owes.

**OQ3 — how does a kind name get its number?**

- (a) **Sort the names.** `image` is 0 and `text` is 1 in every program that uses both. The number
  does not depend on the file order or the import order. Cost: a new name, such as `box`, moves the
  numbers of the names after it. A host must read the numbers from the manifest. Agent's
  recommendation.
- (b) **First use in the file.** Cost: moving one object in the file can change the numbers. With
  `modules`, the import order changes them too.
- (c) **The program declares the list**, `kinds { image, text }`. The declaration order gives the
  numbers, and a name not in the list is a compile error. Cost: a new form and a new reserved word.
  moveby's manifest check already finds a wrong name.

**OQ4 — what does `$kind` hold in a frame?**

- (a) **The number.** Every value of a frame is a number, except the string literals in `$args`.
  Cost: a host that reads a frame without the manifest cannot read the kind. This reverses fork
  O′ (2026-11-29), which made a call kind's `$kind` the call name as a string. Agent's
  recommendation.
- (b) **The call name, `"image"`.** The number is in the manifest only. Cost: `$kind` stays a
  string, and the enum gives the frame nothing.

**OQ5 — what can an argument be?**

- (a) **A literal or a `using` path.** `$args` is fixed for the life of an instance. Agent's
  recommendation.
- (b) **An expression that reads no `dynamic` input**, such as `image(atlas.base + 2)`. Its value is
  also fixed at init. Cost: an argument needs code and a leaf, and the host table cannot carry it as
  a slot.
- (c) **Any expression.** Cost: an argument then changes per frame, so it is a property under
  another name.

**OQ6 — how does an argument name a `using` leaf in a group?**

- (a) **By its full path**, `image(moveby.asset.tree)`, like every other read (Architecture, "a
  read names a leaf by its path"). Agent's recommendation.
- (b) **By its last name when that name is unique**, `image(tree)`. Cost: one name has two
  readings, and adding a second `tree` leaf breaks the first one.

**OQ7 — can a kind have no argument?**

- (a) **Yes**, `marker()`. Agent's recommendation. A kind with no asset and no literal needs it.
- (b) **No.** The grammar keeps one argument or more, as today. Cost: such a kind must invent an
  argument.

**OQ8 — does `$kind` stay in every frame?**

- (a) **Yes**, as fork O′ decided. Cost: one constant per object per frame. Agent's recommendation.
- (b) **No.** The kind and the literal arguments go to the host table only. Cost: this reopens O′,
  and a host must join two sources to read one object.

## Constraints

- Commitment 2: the runtime never parses. Paths exist in the TypeScript front end and the loader
  only (`CLAUDE.md` §10).
- Commitment 4: the language stays first-order. A group is not a value.
- Commitment 8: the new error leaves as a stable code. The list in `CLAUDE.md` §10 grows by one.
- `MAX_SLOTS` 256 counts leaves (`runtime/src/verify.rs:40`). A group adds one slot per leaf.
- A host index is fixed at compile time (memory leaf `feedback_absolute_indices_for_hosts.md`). The
  slot of a leaf follows the declaration, not the host's object.
- `instance-memory` (`proposed`) writes `src/evaluate.ts` and tests. The two plans cannot build at
  the same time (`CLAUDE.md` §3.4).
- Fork C: the language is generic and knows no kind name
  (`.claude/docs/moveby-lang-redesign-20261129.md` §7).
- `modules` (`proposed`) shows a bare kind at `modules.md:95` and `$kind: 8` at `modules.md:160`.
  Rewrite both after OQ3–OQ8 are folded in.
- This plan replaces fork J, and with OQ4 (a) it reverses part of fork O′. Amend both rows of
  `.claude/docs/moveby-lang-redesign-20261129.md` §7 after OQ3–OQ8 are folded in.

## References

Tier 3, verified on 2026-12-01 at `6fc695d`:

- `src/moveby-lang.langium` — `StateDecl`, `StaticDecl`, `NameKind`, `Ref`, `Delta`.
- `src/compile.ts` — stage 1, `Manifest`, `Bytecode`.
- `src/evaluate.ts:113-150` — `Instance.draw`, `init`.
- `src/wasm.ts` — `encodeHostTable` (names as strings), `initInstance`.
- `e2e/support/inputs.ts` — `readInputs`, `toStateRecord`.
- `src/moveby-lang.langium:75-87` — `ObjectKind`, `NameKind`, `CallKind`, `KindArg`.
- `src/compile.ts:109-112` — `ObjectKind`; the kind check in stage 4.
- `src/evaluate.ts:354` — `buildFrame`, which writes `$kind` and `$args`.
- `src/wasm.ts:338-340` — the two kind tags of the host table.
- `.claude/docs/moveby-lang-redesign-20261129.md` §7 — forks C, J, O′.
- Memory leaf `project_modules_import_move.md` — the owner's decisions of 2026-12-01.
- Decision page for this plan and its companions: https://claude.ai/artifact/RzNkFnKyZ2Ej6VWmMCZN1a

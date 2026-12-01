# Modules: `import`, `move` and `using`

## Summary

One moveby-lang program is one file today. A large scene is then one large file, and two files
cannot share a function. This plan adds `import`, which brings functions from another file, and
`move`, which instantiates another file. Each `move` names every `using` input of the file it
moves: it sets a value, or it passes the parent's value by name. No value reaches a file unless
someone wrote it on that `move`, so a forgotten binding is always a compile error. Both directives
disappear at compile time. The cost: one word per group and per value on every `move`, a resolver
for files in the compiler and the editor, three more reserved words, and interpreter ceilings that
do not grow.

## Context

The grammar already parses `import { a } from "path"` and the compiler ignores it
(`docs/09-roadmap.md`, "Multi-file `import`"). A call of an imported name is an unknown function
(case DIAG-16). A copy of each shared function in each file is the only reuse.

There is no way to use another program as a part. Two authors who want the same object name in one
scene must rename by hand. A study of a private corpus on 2026-12-01 found output names that occur
in more than one file.

A host often has values that every file needs, for example the index of a sprite in the host's
atlas. Other values differ for each part, for example the place where a part starts.

This plan builds on [inputs-rename](inputs-rename.md) and [nested-inputs](nested-inputs.md). The
two input kinds, `dynamic` and `using`, come from the first. Groups of keys, `atlas { tree }`, and
paths of any depth in `Ref` come from the second. Groups keep the explicit binding short: one word
passes a whole group.

## Decision

The owner decided these on 2026-12-01.

**Two directives.**

- `import { f, g as h } from "<path>"` brings `let` functions into the file. `as` renames one in
  the importing file (OQ2). A function that reads an input, directly or through a call, cannot be
  imported: the compiler rejects the import (OQ1).
- `move "<path>" [as <name>] [with { … }]` instantiates the file. The outputs of that file become
  outputs of the program.
- `as <name>` is optional. `with { … }` is optional, and a `move` can leave it out only when the
  moved file declares no `using` input.
- One file is one program. A file has no sections (OQ5).
- `move`, `with` and `as` are reserved words in every name slot, as every grammar word is (OQ9).

**The result is flat.** A named `move` puts its name and a dot before each output key of the file.
The key `"a.board"` holds one object record. The result keeps its two levels at any depth of
`move`, for example `"act.a.board"`. Without `as`, the keys do not change, and two equal keys are
a compile error.

- The outputs of a moved file take the place of its `move` line among the parent's outputs (OQ4).
- A parent can read an output of a child by its path. A parent cannot override it: a `WHEN` names
  only outputs of its own file (OQ3).
- A `delta` block has one index over the combined program, counted in output order. The manifest
  maps the index to the instance and to its `file:line` (OQ6).

**Two input kinds.** The owner removed `static`. The third kind of the design thread, first named
`implicit`, is spelled `using`.

| kind | known | who supplies it | how a moved file gets it |
|---|---|---|---|
| `dynamic` | each frame | the host, at the root | by name. `with` cannot bind it. |
| `using` | at init | the host, at the root | from its `move` only: every hop is written (OQ13) |

- **Every `move` names every `using` input that the moved file declares** (OQ13). `anchor = …`
  sets a value. A bare `anchor` passes the parent's `anchor`, and the parent must declare it. A
  bare group name, `atlas`, passes the whole group. A name that the `move` leaves out is a compile
  error at the `move` line. A value never reaches a file by itself.
- A `with` can set a whole group, `atlas = forest`, or one leaf, `atlas.tree = oak`.
- A file can declare part of a group (OQ14). A group value, bare or set, gives the moved file the
  leaves it declares. The value must hold each of those keys, and it may hold more.
- An input name holds no `$`. A host passes plain keys, `{ moveby: { asset: { … } } }` (OQ15).
- A `with` names only inputs that the moved file declares (OQ12). A `with` cannot bind a
  `dynamic`.
- A `with` expression can call a `let` whose read-set holds no `dynamic` slot (OQ8).
- The root declares the `using` inputs that it reads or passes, and the host gives exactly those
  (OQ11).

`dynamic` keeps its fill by name. It has one source, the host, and nothing can replace it, so a
value found by name cannot be the wrong one.

**Files.** `compileSource(text, uri, { resolve })` takes a resolver from the host. `resolve` gets a
path and the importing file, and returns the text, or a promise of it. A cycle of files is an
error (OQ7). Go-to-definition and references cross files (OQ10).

These follow from the decisions:

- **A `with` value reads literals, the `using` inputs of the parent, and the `let` functions that
  read no `dynamic`.** A `using` value is known at init, so it cannot read a value of the frame. It
  must also read arithmetic: a part that starts 75 m after its parent writes
  `anchor = anchor + 75`.
- **A `using` input is a number like any input.** A placement such as `anchor` takes part in
  arithmetic, so a `using` input cannot be limited to the kind of an object. An object kind is a
  call, and a `using` leaf is its argument: `image(atlas.tree)` ([nested-inputs](nested-inputs.md)).
- **A middle file declares each name it passes**, also when it does not read it. That is OQ12, and
  the pass is written on its own `move` lines.

## Architecture

### The shape

```
  scene.moveby  (root: the host contract)
    dynamic { position }      using { atlas { tree, oak }, start }
      │                          │
      │ by name                  │ with { atlas, anchor = start + 380 }    written on the move
      ▼                          ▼
    move "./act.moveby" as act ── dynamic { position }  using { atlas { tree, oak }, anchor }
      │                          │
      │ by name                  │ with { atlas, anchor }                  written again
      ▼                          ▼
    move "./part.moveby" as p1 ── dynamic { position }  using { atlas { tree, oak }, anchor }
      │
      ▼  compile: one flat program
    outputs: "act.p1.board"      record: [ dynamic | using | snapshots ]
```

Every moved file reads the `dynamic` inputs of the root by name. The order of the root's
declaration is the wire order, so the root declares each `dynamic` that a file of the program
declares.

Each `using` input of a moved file gets its value from the `with` of its own `move`, and from
nothing else. A group value may hold more keys than the moved file declares (OQ14). A value travels one hop per `move`:

```
  root            using { tree }                          tree = host value 8
   ├─ move "./a.moveby" with { tree }                     a sees 8
   └─ move "./b.moveby" with { tree = oak }               b sees oak
        └─ move "./c.moveby" with { tree }                c sees oak, because b passed its own
```

### A worked example

```
// lib.moveby — a function that reads no input can be imported
let ramp a b x = clamp((x - a) / (b - a), 0, 1)

// part.moveby — it declares every input it reads
import { ramp } from "./lib.moveby"
dynamic { position }
using   { atlas { tree, oak }, anchor }

object board = image(atlas.tree) { x = 0, y = 0, z = anchor + 25, scale = ramp(anchor, anchor + 10, position) }

// scene.moveby
dynamic { position }
using   { atlas { tree, oak }, start }

let lane n = start + n * 120       // reads no dynamic, so a with can call it

move "./part.moveby" as a with { atlas, anchor = lane(3) + 20 }

out field a_far = a.board.z + 30   // a parent reads a child output; it cannot override one
```

```ts
const scene = init(bytecode, { atlas: { tree: 8, oak: 9 }, start: 0 });
scene.draw({ position: 405 });   // { "a.board": { $kind: 0, $args: [8], x: 0, y: 0, z: 405, scale: 1 }, "a_far": 435 }
```

Each forgotten binding is a compile error:

```
move "./part.moveby" as a with { atlas }
scene.moveby:6  part.moveby declares `using anchor`, and this move does not give it.
                Write `anchor = …` to set it, or `anchor` to pass this file's value.

move "./part.moveby" as a with { atlas, anchor }
scene.moveby:6  `anchor` passes this file's value, and scene.moveby declares no `using anchor`.
```

### How the compiler combines files

The compiler resolves each file in its own scope. A name inside a file never reads a name of the
parent. Only outputs cross a file boundary, from the child to the parent. The compiler then makes
one program and runs the stages that exist today on it.

- A `let` of a file becomes a function with a name that the file's instance makes unique.
- A bare name in `with` reads the parent's slot of that name. A chain of bare names down to the
  root reads the root's slot.
- A value that is a literal is a constant. The fold computes it (`src/fold.ts`).
- A value that is any other expression becomes a hidden function with no parameter. A read of the
  input becomes a call. The runtime gets no new instruction.
- A call in a value is checked by the read-set that the compiler already computes for every
  function, through every call (`src/compile.ts`, `readSets`). A `dynamic` slot in it is an error
  at the `with` line that names the input.

A parent reads an output of a child by its path, for example `a.board.z`. `Ref` takes a path of
any depth after `nested-inputs`. `WhenTarget` keeps one dot, because a `WHEN` names only outputs
of its own file.

The names that `as` gives and the names of outputs share one namespace. A path therefore has one
reading.

### Files and the editor

The compiler core reads no file (`src/index.ts`, header). The front end calls the host's `resolve`
for each `import` and `move`, loads every file of the program first, and then compiles from that
set of texts. The deep-stack worker receives the texts, because a function cannot cross to a
worker (`src/parse-worker.mjs`).

Each `Link` carries the file of its target. The editor extension passes a resolver that reads the
open documents first and the disk second, and it answers go-to-definition and references across
files.

### Forks the owner closed, and why the other option lost

| fork | chosen | the other option and its cost |
|---|---|---|
| a name in `move` | optional | required: a name on every line, also where nothing clashes |
| the result | flat dotted keys | nested records: a recursive result type in every host |
| a per-part value | `using`, set in `with` | a separate `static` that each `move` must bind: a second word |
| `with` on a `dynamic` | never | a slower clock for one part |
| an imported function that reads an input (OQ1) | rejected | its inputs would bind by name, invisible at the call |
| `import` rename (OQ2) | `as` | two files with one function name could not both be imported |
| `WHEN` across files (OQ3) | no override of a child | parent-outside or text order: two precedence rules |
| output order (OQ4) | in place of the `move` line | parent first: no moved output between two own outputs |
| two programs per file (OQ5) | no | named sections: a second unit of composition |
| `delta` index (OQ6) | one ordinal | instance path: a new shape for `SnapshotEntry` and the host binary |
| files (OQ7) | resolver callback | a map of texts: each host parses the directives |
| calls in `with` (OQ8) | a `let` with no `dynamic` read | builtins only: a shared formula on every line |
| reserved words (OQ9) | all three | contextual words: the grammar's first, in fourteen slots |
| the editor (OQ10) | across files | one file: no jump to an imported function |
| the root (OQ11) | declares what it reads or passes | declares every name: the host passes values that no file reads |
| a name only a deeper file declares (OQ12) | the middle file declares and passes it | any name below: the moved file does not show what its `with` can set |
| every hop written (OQ13) | yes | a value from the nearest `move` above: a forgotten `with` takes it with no error |
| part of a group (OQ14) | allowed; a group value is checked by inclusion | all keys in every file: each file repeats the host's asset list |
| `$` in an input name (OQ15) | none; plain keys | a host namespace, declared or not: a lexer change, and `$` with two meanings |

### Where `using` comes from

The word comes from Scala 3, where a `using` parameter is filled from the caller's scope. Since
OQ13 nothing is filled by itself. A `using` input is now a named parameter of the file, and a bare
name in `with` is the shorthand of a JavaScript object literal: `{ atlas }` means
`{ atlas: atlas }`.

## Implementation Plan

Each vitest `-t` string is a `describe` block name in a new file `test/modules.test.ts`. Behaviour
rows go in `e2e/CASES.md` (new ids `MOD-01`…) and a new `e2e/features/modules.feature`.

### Phase 1 — files and `import`

Build: the `resolve` option of `compileSource`, the loader and the file set for the worker.
`import` of `let` functions, with `as`. The rejection of a function that reads an input. The file
name in each diagnostic. Change rows DIAG-16, DIAG-17 and NA-09.

Test gate: `npx vitest run test/modules.test.ts -t "modules: import"`, then `npm run check`.

- `an imported function is callable and gives the same bits as a local copy`.
- `import as renames a function in the importing file`.
- `an imported function that reads an input, also through a call, is a diagnostic`.
- `a helper of an imported function does not enter the importer's namespace`.
- `two files can each have a helper with one name`.
- `an import cycle is a diagnostic that names the cycle`.
- `a missing file and a missing name are diagnostics`.

Comprehension gate topic: which of two helpers with one name a given call reaches.

### Phase 2 — `move` without `as` and `with`

Build: `move` in the grammar, reserved in every name slot. The flat combination. The binding of
`dynamic` inputs to the root's slots. A `move` of a file that declares a `using` input needs a
`with`, so this phase moves only files without one. The clash and cycle diagnostics. The manifest
carries the file of each output and block. The `delta` index over the combined program. Rename the
function `move` in INT-31. Add `move` to the rows of DIAG-08.

Test gate: `npx vitest run test/modules.test.ts -t "modules: move"`, then `npm run check`.

- `a moved object appears in the result under its own name`.
- `the outputs of a moved file take the place of the move line`.
- `two moves with one output name are a diagnostic that names both files`.
- `a moved dynamic reads the root's slot`.
- `a dynamic that the root does not declare is a diagnostic`.
- `a move with no with of a file that declares a using input is a diagnostic`.
- `a move cycle is a diagnostic`.
- `move is a reserved word in each name slot`.
- `a moved delta block keeps its own snapshot`.
- `evaluate and the wasm module report one index for each block, in output order`.

Comprehension gate topic: the key order of a result with one `move` between two objects.

### Phase 3 — `as` and paths

Build: `as <name>` in `move` and `import`, reserved in every name slot. Flat keys. Reads of child
outputs by path. The diagnostic for a `WHEN` that names a child output. Two places in `e2e/` split
a path at the first dot: the helper `read` (`e2e/support/path.ts:11`) and the step `is absent`
(`e2e/steps/checks.steps.ts:87`). Each must try the whole path as a key first, and then split at
the last dot.

Test gate: `npx vitest run test/modules.test.ts -t "modules: as"`, then `npm run check`.

- `a named move prefixes every key`.
- `two named levels give two prefixes`.
- `an unnamed level inside a named level adds no prefix`.
- `one file moved twice under two names gives two sets of keys`.
- `a parent reads a child property through its path`.
- `a parent WHEN that names a child output is a diagnostic`.
- `as is a reserved word in each name slot`.
- `stats() reports a leaf under its full path`.

Comprehension gate topic: the key of one output behind a mix of named and unnamed moves.

### Phase 4 — `with`

Build: `with { … }`, reserved in every name slot. Set and pass, for a leaf and for a group. The
lowerings of a value, the read-set check of a call, and the diagnostics. Change INT-15, which uses
`with` as a name.

Test gate: `npx vitest run test/modules.test.ts -t "modules: with"`, then `npm run check`.

- `a literal value gives the same bits as a host value`.
- `a value computes from a using input of the parent`.
- `a value can call a let that reads no dynamic`.
- `a value that calls a let that reads a dynamic is a diagnostic that names the input`.
- `a bare name passes the parent's value`.
- `a bare group passes every leaf`.
- `a chain of bare names down three levels reads the root's slot`.
- `two instances of one file keep separate values`.
- `a value reaches only the file that its move names`.
- `a using input that the move leaves out is a diagnostic at the move line`.
- `a bare name that the parent does not declare is a diagnostic`.
- `a file can declare part of a group`.
- `a bare group passes only the leaves that the moved file declares`.
- `a group value that lacks a key of the moved file is a diagnostic that names the key`.
- `a group value with more keys than the moved file declares is legal`.
- `a with that names an input the moved file does not declare is a diagnostic`.
- `a value that reads a dynamic is a diagnostic`.
- `a binding of a dynamic is a diagnostic`.
- `with is a reserved word in each name slot`.

Comprehension gate topic: which line a leaf's `using` value comes from, two levels down.

### Phase 5 — the editor and the documents

Build: highlight and completion for the new words. `Link` carries the target's file. The extension
passes a resolver over open documents and the disk, and answers go-to-definition and references
across files. `docs/02-language.md`, `docs/03-compiler.md`, `docs/09-roadmap.md`, `README.md`,
`CLAUDE.md` §10 (what the language is, the surfaces).

Test gate: `npx vitest run test/editor.test.ts`, then `npm run check`.

- `go-to-definition on an imported name opens the other file at the let`.
- `references of a let include the calls in the files that import it`.
- `go-to-definition on a child output path opens the moved file at the property`.
- `an unsaved open document wins over the file on disk`.

Comprehension gate topic: which file the editor opens for a name that `import as` renamed.

## Requirements

Functional:

- [ ] `import` brings `let` functions from another file, with `as`. A function that reads an input
      cannot be imported.
- [ ] `move` adds the outputs of another file to the program, with or without a name, in place of
      its line.
- [ ] A named `move` prefixes keys. The result stays two levels deep.
- [ ] A parent reads a child output by path. A `WHEN` cannot name a child output.
- [ ] A `dynamic` of a moved file reads the root's slot.
- [ ] Every `using` input of a moved file gets its value from its own `move`: a value, or a bare
      name of the parent. A left-out name is a compile error.
- [ ] A `with` value reads literals, the parent's `using` inputs and `let` functions that read no
      `dynamic`.
- [ ] `move`, `with` and `as` are reserved words.
- [ ] Each rule in Decision that excludes a form gives a diagnostic that states the rule and the
      file.
- [ ] A host gets one `delta` block index over the combined program, fixed at compile time.
- [ ] `evaluate`, `Instance` and the wasm module give the same records.
- [ ] Go-to-definition and references cross files.

Non-functional:

- [ ] The runtime gets no new instruction and no new proof.
- [ ] The compiler core reads no file.
- [ ] A program with no `import` and no `move` gives the same bytecode as before.
- [ ] No `using` value reaches a file unless a `move` line names it.

## Non-goals

- An `export` word. Every top-level `let` of a file that reads no input is importable.
- A read of a child's `let` or input by the parent. Only outputs cross.
- An override of a child output by a parent `WHEN` (owner, OQ3).
- A read of a parent or a sibling instance by a child.
- A value that reaches a file without its `move` naming it (owner, OQ13).
- A binding of `dynamic` in `with`, for example a slower clock for one instance. The owner rejected
  it.
- Sections inside a file (owner, OQ5).
- A larger ceiling on the interpreter path. See Constraints.
- A package registry, or a path that is not a file the resolver returns.
- A host namespace marked with `$` (owner, OQ15). `$` stays out of every name, as DIAG-10 pins.

## Open Questions

None. OQ1 to OQ15 were answered on 2026-12-01. Decision states each answer, and Architecture names
the cost of each rejected option.

## Constraints

- Commitment 2: the runtime never parses. All file work is in the TypeScript front end
  (`CLAUDE.md` §10).
- Commitment 4: the language stays first-order. A file is not a value, and `move` is known at
  compile time.
- Commitments 5 and 6: the combined program has no recursion and only forward jumps. A file cycle
  is rejected before it can make a call cycle.
- Commitment 7: the fold computes only what gives the same bits. A literal value must give the
  same bits as the host value (`.claude/tasks/fold.md`).
- The interpreter path has ceilings that `move` does not raise: `MAX_CODE` 4096, `MAX_FUNCS` 256,
  `MAX_FRAME` 64, `MAX_CALLS` 16, `MAX_SLOTS` 256 (`runtime/src/verify.rs:29-40`). A combined
  program is as large as the same program in one file. Each `using` leaf takes one slot. Each level
  of an expression value can add one call level. The wasm path has no `MAX_CODE` and no
  `MAX_FUNCS`.
- A host index is fixed at compile time (memory leaf `feedback_absolute_indices_for_hosts.md`).

## References

Tier 2:

- Scala 3 Reference, "Contextual Abstractions": `using` clauses and `given` instances.
- ECMAScript, shorthand property names in an object literal.

Tier 3, verified on 2026-12-01 at `6fc695d`:

- `src/moveby-lang.langium` — `ImportDecl`, `Ref`, `WhenTarget`, the `ID` terminal.
- `src/compile.ts` — one top-level namespace in stage 1; the kind check; `fileOf`; `Manifest`;
  `readSets`.
- `src/index.ts`, `src/parse-worker.mjs` — `compileSource` and the worker message.
- `src/wasm.ts` — `initInstance` takes a property name as the text after `object.`, which is also
  correct for a name with dots.
- `editors/vscode/extension.js:59` — the one `compileSource` call of the editor.
- `runtime/src/verify.rs:29-40` — the ceilings.
- `e2e/support/path.ts:10-11` and `e2e/steps/checks.steps.ts:87` — the two first-dot splits.
- `e2e/CASES.md` — DIAG-08, DIAG-10, DIAG-16, DIAG-17, DIAG-21, NA-09, INT-09, INT-15, INT-31,
  DELTA-11, CONST-04.
- `docs/09-roadmap.md` — "Multi-file `import`".
- Memory leaf `project_modules_import_move.md` — the owner's decisions of 2026-12-01.
- Decision page for this plan and its companions: https://claude.ai/artifact/RzNkFnKyZ2Ej6VWmMCZN1a

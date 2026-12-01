---
name: project-modules-import-move
description: Owner's 2026-12-01 decisions on multi-file moveby-lang — `import`, `move "<path>" [as name] [with {…}]`, flat dotted keys, inputs renamed to dynamic / static / implicit (API too)
metadata:
  type: project
---

Multi-file design, decided by the owner on 2026-12-01, before any RFC exists:

- Two forms. `import { f, g } from "<path>"` brings `let` functions into scope. `move` makes an
  instance of another file: the parent binds its inputs, and its outputs join the result.
- Spelling: `move "./6.TA-duty.taDuty.moveby" as taDuty with { anchor = 380 }`. `as <name>` and
  `with { … }` are both optional. Without `as`, the child's outputs keep their own names in the
  parent's namespace, and a clash is a compile error.
- Result shape: **flat**. A named instance prefixes each key: `"taDuty.board"` is one key holding
  an object record. The result keeps its two levels at any depth (`"act2.taDuty.board"`).
- **Two input kinds** (owner, 2026-12-01; `static` removed after first being kept): `dynamic`
  (per frame, by name from the root, `with` never binds it — D1) and `using` (at init, was
  `static input`, then `implicit`; by name from the nearest `move` whose `with` replaces it, else the
  root). `with` can replace a `using` input or a whole group. Consequences: a replacement reads
  literals and the parent's `using` inputs (never a `dynamic`); a `using` input is a number like any
  input (A4 closed); a forgotten binding is silent (accepted). D2 is void. The root declares every
  `using` input — modules OQ11 asks whether to relax that so a forgotten binding becomes an error.
- **Nested keys for inputs** (owner, 2026-12-01, N1–N6): groups in braces
  (`dynamic { camera { x, y } }`); `init` and `draw` take nested objects; the loader maps each path
  to its slot once, and the module sees flat slots only; a missing leaf throws a new stable code;
  outputs stay flat (accepted asymmetry); a `with` can replace a whole group; own plan
  `nested-inputs`, between `inputs-rename` and `modules`. Whether `static` nests is its OQ1.
- **D3: the rename covers the API too**, not only the keywords: `StateTooShort`/`state_too_short`,
  `LoadState`, `stateFields`, `stateArity`, `static_input_missing`, `staticInputs`, the AST rules.
  Measured 2026-12-01: ~220 occurrences in ride (`src`, `runtime/src`, `e2e`, `docs`), 30 files
  with `state {`/`static input {`; none in `~/works/moveby` yet.

**Why:** the ported ride has 28 names that occur in more than one of its 19 beats, and assets
must reach every beat without a binding on every `move`.

**Round 1 answers (2026-12-01), folded into the plans:** inputs-rename OQ1 (a), OQ2 (a);
nested-inputs OQ1 (a) `dynamic_missing`, OQ2 (b) non-number leaf = missing; modules OQ1 (a) imports
read no input, OQ2 (a) `import as`, OQ3 (c) a parent cannot override a child output, OQ4 (a)
outputs in place of `move`, OQ5 (a) one program per file, OQ6 (a) one `delta` ordinal, OQ7 (a)
resolver callback, OQ8 (a) `with` may call a `let` with no `dynamic` read, OQ9 (a) `move`/`with`/`as`
reserved, OQ10 (b) editor crosses files, OQ11 (a) root declares only what reaches it, OQ12 (b) a
middle file declares what it passes. The owner also said "explicit act from whoever write it, no
silent failure" — then answered modules OQ13 (a): every `move` names every `using` input of the
moved file (`x = …` sets, bare `x` passes the parent's); nothing reaches a file by itself; a
left-out name is a compile error. `dynamic` keeps by-name (one source). Then OQ14 (a): a file may
declare part of a group (a group value is checked by inclusion); OQ15 (a): no `$` in an input name,
the host passes plain keys.

**Round 4 (2026-12-01): object kinds are calls**, folded into `nested-inputs` (new ph2). The bare
name kind leaves; an asset is an argument, `image(moveby.asset.tree)`. Call names form an enum:
OQ3 (a) number = index in the sorted `manifest.kinds`; OQ4 (a) `$kind` is that number (reverses
O′'s string); OQ5 (a) an argument is a literal or a `using` path; OQ6 (a) full path only; OQ7 (a)
`marker()` is legal; OQ8 (a) `$kind` still in every frame. Replaces fork J.

**How to apply:** the round-1 bullets above are the design as first stated; the plans are the
source and they supersede them (`static` and the "nearest `move`" fill are gone: every hop is
written). All three are built and `implemented` on 2026-12-01: `inputs-rename` (`410cfa3`),
`nested-inputs` (`7ae59ae`), `modules` (uncommitted when this was written). The board holds the
current state, and `e2e/CASES.md` questions 10–19 hold what `modules` left for the owner.
Decision page https://claude.ai/artifact/RzNkFnKyZ2Ej6VWmMCZN1a (republish after any plan edit,
[[feedback-artifact-tracks-plan]]). Link: [[feedback-moveby-lang-is-the-core-syntax]].

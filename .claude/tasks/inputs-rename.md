# Rename the inputs: `dynamic` and `using`

## Status — latest (2026-12-01)

`implemented` (T7). **T8, then T9 wait on the owner: two questions in `D`** (the board holds
them). Built in one continuous run on the owner's executive order (R8): standing deferral over
both phases, `npm run check` green at every boundary, both comprehension questions booked into
the board's debt, never answered. No design flaw — no T10.

What shipped: `dynamic { … }` and `using { … }` in the grammar and in every program; the API
table of Architecture, whole: `Bytecode.dynamicFields/.usingInputs/.recordWidth`,
`Manifest.dynamic/.using`, `HostTable.dynamic/.using`, `Op::LoadInput`,
`EvalError::InputTooShort` (`input_too_short`), `InitError` `using_missing`, `UsingValues`,
`DynamicDecl`/`DynamicField`/`UsingDecl`/`UsingField`; the two step sentences
(`initialised with using:`, `drawn with dynamic:`) and the regenerated vocabulary; the
short-record message ("input record has N value(s)…"); the editor's keywords, scanner and
hover tables; commitment 8 of `CLAUDE.md` §10. One commit on this plan's order: `410cfa3`
(`feat(lang)!`, 65 files).

Measured result: every example's `toWasm` bytes are bit-identical to the digests recorded
before the first edit (`test/fixtures/example-module-digests.json`, recorded at `6fc695d`).
Final gate: 366 TS + 1508 scenarios on `evaluate` + 1508 on the wasm module + 421 catalogue
rows (336 covered, 85 n/a or gap) + 33 expected failures + 12 differential + 55 runtime +
1 doctest, all green.

Where the build diverged from the plan: the RFC's reserved-slot row sketch became DIAG-08
blocks in the diagnostics outline instead of IN-16 rows (§6 of `e2e/METHODOLOGY.md`: one rule,
one entry — the outline is the established home; the outline gained `dynamic`/`using` and lost
the `state`/`static`/`input` blocks). The verification stage's walk is closed in `e2e/CASES.md`
under the Inputs area (rows IN-20/21 + the close-out note; five negative controls, no defect,
one test-design finding about the `featureCases` harvester, one stale `docs/03` row recorded).

## Summary

moveby-lang has two kinds of input: `state` and `static input`. The owner renamed them to `dynamic`
and `using`, in the source language and in the API. This plan does that rename and nothing else.
No value changes. The cost: every program and every host must change its spelling, and the old
spellings stop being declarations.

## Context

A program declares a `state` record that the host supplies every frame
(`src/moveby-lang.langium`, `StateDecl`). It declares `static input` values that the host supplies
once, at init (`StaticDecl`).

The next plans, [nested-inputs](nested-inputs.md) and [modules](modules.md), need the new words
first. A rename inside either plan would hide its new behaviour in the diff.

The two words are in these places:

```
  source          state { … }   static input { … }            30 files declare one of them
  compiler API    stateFields  staticInputs  stateArity  LoadState
  manifest        state  static
  host table      state  static                               src/wasm.ts, field names only
  host errors     static_input_missing                        src/evaluate.ts:41-43
  Rust            Op::LoadState  state_arity  EvalError::StateTooShort ("state_too_short")
  behaviour       "…drawn with state:"  "…initialised with static input:"
```

On 2026-12-01 the API names in the list occurred about 220 times in `src`, `runtime/src`, `e2e`
and `docs`. Three of the names do not mean "state":

- `LoadState` reads every slot of the record: state fields, static inputs and `delta` snapshots.
- `stateArity` is the width of that whole record (`src/compile.ts`, `Bytecode.stateArity`).
- `StateTooShort` also reports a short record from the low-level `evaluate`, which takes the
  whole record.

A word-for-word rename would give these three names a wrong meaning.

## Decision

The owner decided on 2026-12-01:

- `state { … }` becomes `dynamic { … }`.
- `static input { … }` becomes `using { … }`. The owner first renamed it to `static`, and then
  removed `static`. The input kind that the host supplies at init is `using`.
- The rename covers the API too, not only the keywords.
- The API takes the spellings of the table in Architecture (OQ1 (a)).
- The old spellings are removed. `state { … }` and `static input { … }` stop compiling (OQ2 (a)).

The behaviour does not change. In one file, `using` is what `static input` is today. What `using`
does across files is the subject of [modules](modules.md).

## Architecture

```
  before:  state { position }    static input { anchor }
  after:   dynamic { position }  using { anchor }

  record:  [ dynamic fields | using inputs | delta snapshots ]   same slots, same order
  module:  toWasm(program)                                       same bytes, before and after
```

The second line is the whole design: the record does not change. The third line is the test of
that claim. The `moveby.host` section stores values in a fixed order and stores no field name of
the TypeScript object (`src/wasm.ts`, `encodeHostTable`). A pure rename therefore gives the same
module bytes. The format version does not change.

The API spellings (owner, OQ1 (a)):

| today | after | note |
|---|---|---|
| `stateFields` | `dynamicFields` | `Bytecode` |
| `staticInputs` | `usingInputs` | `Bytecode` |
| `Manifest.state`, `Manifest.static` | `Manifest.dynamic`, `Manifest.using` | |
| `HostTable.state`, `HostTable.static` | `HostTable.dynamic`, `HostTable.using` | |
| `stateArity`, Rust `state_arity` | `recordWidth`, `record_width` | `initInstance` already uses `recordWidth` |
| `LoadState` | `LoadInput` | reads every slot |
| `StateTooShort`, `state_too_short` | `InputTooShort`, `input_too_short` | stable code |
| `static_input_missing` | `using_missing` | stable code |
| `StaticValues` | `UsingValues` | the type of `init`'s second argument |
| `StateDecl`, `StateField` | `DynamicDecl`, `DynamicField` | grammar |
| `StaticDecl`, `StaticField` | `UsingDecl`, `UsingField` | grammar |
| `…drawn with state:` | `…drawn with dynamic:` | step sentence |
| `…initialised with static input:` | `…initialised with using:` | step sentence |

The messages that say "state field" and "static input" change to "dynamic input" and "using
input".

## Implementation Plan

Each vitest `-t` string is a `describe` block name in `test/compile.test.ts`.

### Phase 1 — the keywords

Build: `dynamic` and `using` in the grammar, then `npm run langium:generate`. Edit every program:
`examples/`, `e2e/features/`, the program strings in `test/`, `docs/`, `README.md`, `CLAUDE.md`
§10. Change the keyword list of the TextMate grammar and of `editors/vscode/core.cjs`. Change the
diagnostic messages that quote the old spellings.

Before the first edit, record a SHA-256 digest of the `toWasm` bytes of every example.

Test gate: `npx vitest run test/compile.test.ts -t "rename: keywords"`, then `npm run check`.

- `dynamic and using declare the two input kinds`.
- `state { x } is a parse diagnostic`.
- `static input { x } is a parse diagnostic`.
- `state, static and input are ordinary names`.
- `every example gives the same module bytes as before the rename`.

Behaviour rows: new rows from IN-16 in `e2e/CASES.md`. No expected value in any existing row
changes.

Comprehension gate topic: which slot of the record a given name gets, and which declaration order
decides it.

### Phase 2 — the API names

Build: the spellings of the table, in `src/`, `runtime/src/`, `e2e/` and `docs/`. Rename the
two step sentences and run `npm run vocabulary`. Change rows IN-05, IN-06 and IN-12, which quote
an error code. Regenerate the differential test. Change commitment 8 in `CLAUDE.md` §10, which
quotes `StateTooShort` and `static_input_missing`. Commit with the `!` marker, because a host
sees the change.

Test gate: `npm run build && node scripts/differential.mjs && npm run test:runtime`, then
`npx vitest run test/compile.test.ts -t "rename: api"`, then `npm run check`.

- `a missing using input throws the new stable code`.
- `a short record gives the new message`.
- `the manifest and the bytecode carry the new names`.
- `every example gives the same module bytes as before the rename`.
- A search for each old name in `src`, `runtime/src`, `e2e`, `docs`, `README.md` and `CLAUDE.md`
  finds nothing. Plan documents and memory files keep their history.

Comprehension gate topic: which error a host gets for a given wrong call.

## Requirements

Functional:

- [x] `dynamic { … }` and `using { … }` declare what `state { … }` and `static input { … }`
      declared.
- [x] The API uses the spellings of the table in Architecture.
- [x] The editor highlights, completes and hovers the new keywords.

Non-functional:

- [x] Every example gives the same `toWasm` bytes before and after.
- [x] No expected value in `e2e/` changes.
- [x] The differential test is green after it is generated again.

## Non-goals

- What `using` does across files: the value from above, and the replacement in `with`. See
  [modules](modules.md).
- Groups of keys. See [nested-inputs](nested-inputs.md).
- A new `moveby.host` format version. The bytes do not change.
- Edits to the text of implemented plans and old session logs. They are history. The deferred
  comprehension questions on the board can quote old names.

## Open Questions

None. OQ1 (the API spellings) and OQ2 (the old spellings) were answered on 2026-12-01: (a) and
(a). Decision states both. The rejected options: word-for-word names such as `LoadDynamic`, which
say "dynamic" about the whole record, and aliases for one release, which give two spellings for
one thing.

## Constraints

- Commitment 3: `verify` still runs both proofs. The rename of `Op::LoadState` is a compile error
  in `verify.rs` until its match arm changes (`CLAUDE.md` §10, "The coupling that matters most").
- Commitment 7: the fold does not change.
- Commitment 8: errors leave as stable codes. Two codes change spelling (`CLAUDE.md` §10).
- `src/generated/` is generated. Run `npm run langium:generate` after the grammar edit
  (`CLAUDE.md` §10).
- `instance-memory` (`proposed`) writes `src/evaluate.ts`, `runtime/src/eval.rs` and tests. The two
  plans cannot build at the same time (`CLAUDE.md` §3.4).

## References

Tier 3, verified on 2026-12-01 at `6fc695d`:

- `src/moveby-lang.langium` — `StateDecl`, `StaticDecl`.
- `src/compile.ts` — `Bytecode`, `Manifest`, stage 1 (collect).
- `src/evaluate.ts:41-43` — `InitError` and `static_input_missing`.
- `src/wasm.ts` — `hostTableOf`, `encodeHostTable`, `initInstance`.
- `runtime/src/op.rs`, `runtime/src/eval.rs:35-41` — `LoadState`, `StateTooShort`.
- `e2e/CASES.md` — "Inputs and init", IN-01..15.
- Memory leaf `project_modules_import_move.md` — the owner's decisions of 2026-12-01.
- Decision page for this plan and its companions: https://claude.ai/artifact/RzNkFnKyZ2Ej6VWmMCZN1a

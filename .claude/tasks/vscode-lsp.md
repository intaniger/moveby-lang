# vscode-lsp

> Prose only — the status lives on the board (`_index.md`). Written in ASD-STE100
> (`CLAUDE.md` §5).

## Status — latest (2026-11-30)

`implemented` (T7). T8, then T9, wait on the owner — three questions in the board's debt `D`,
none answered. Built under the second executive order of 2026-11-30 (R8): every phase in one
continuous run, then the verification stage. `npm run check` ran green at every phase
boundary and at the close; the test gate was never deferred.

What shipped: phase 1 (already `verified` before this run) gave the extension its outline,
hover and completion; phase 2 grew the compiler's resolve walk into a links side-output —
`CompileResult.links` on both the passing and the failing result, one `Link` per resolved
name, each `ref` the ID's own 0-based span and each `target` the declaration it names, or
null for a builtin, a constant or a curve; phase 3 wired the links into the extension —
`definitionAt` and `referencesAt` in `core.cjs`, a definition and a references provider in
`extension.js`, and the esbuild bundle that carries the compiler into the extension host
(`main` is `dist/extension.js`; the README install section states the build step).

Where the build diverged from the plan: the plan said nothing about which kinds a state
field read and a static input read carry (both resolve through the walk's input branch, so
both link as kind `input`, and the target tells which declaration); the curve's span comes
from the rule's `curve=` assignment, not from a token position; navigation on a WHEN
target's name gives nothing, because a write never enters the resolve walk. The build also
found and repaired its own fault before any boundary: the first span walk read a node's
whole subtree, which is quadratic in nested `interpolate` and tripped the 5-second gate on
`interpolate two hundred deep`; the walk now reads only the rule's own tokens, and the
200-deep case measures ~250 ms.

Measured result: the final gate reads 288 vitest tests, 1503 cucumber scenarios, 394
catalogue rows (329 covered, 65 n/a or gap), 14 vocabulary registrations, 33 expected
failures, 12 differential tests, 55 runtime tests, 1 doctest — all green. The verification
stage added the 17 `n/a` rows in `e2e/CASES.md` ("The editor and the links") and ran four
negative controls, each red where it had to be and then reverted. Committed on the owner's
order 2026-11-30 as four commits — `1bbc972` (the links map), `c34daeb` (the providers and
the bundle), `0de9c6e` (the EDT rows), `98726b3` (the docs) — and pushed to `origin/main`,
which departs from §4.3 R6 on that order, as the board records for the earlier builds.

## Summary

Give the extension real language features: an outline, hover and completion first; then
compiler-backed go-to-definition and find-references. The compiler's resolve stage stays the
one resolver. The extension never guesses a name's meaning; it reads what the compiler
resolved.

## Context

The extension today is declarative only (`editors/vscode/`, surface `S`). VS Code derives no
navigation from a TextMate grammar. The language's name rules live in one place: the resolve
walk, `src/compile.ts:1132-1223`. A dotted read resolves to an object property leaf
(`src/compile.ts:1136-1161`). A bare name resolves in priority order — constant, local,
sibling, input, field, function (`src/compile.ts:1164-1209`) — or it is unknown
(`src/compile.ts:1220`). Calls, curves and `delta` resolve further down
(`src/compile.ts:1282`, `1343-1413`). The walk visits every name with its AST node in hand,
and Langium carries source ranges on every node (`$cstNode.range`, read at
`src/compile.ts:384`, `1018`). A links map is therefore a low-cost side-output of code that
exists.

The public entry already anticipates an editor: `src/index.ts:3-5` — "the same entry point
serves a CLI, a test, and an editor with no disk."

Two bounds shape the scope. `Diagnostic.at` is a prose string (`src/compile.ts:167-171`), so
squiggles need a compiler-side range output at every push site — that is a separate plan. And
`import` is not followed across files (board, Known gap), so navigation is per-file.

## Decision

Option B, as the owner picked from the menu: the compiler grows a links map; the extension
bundles the compiler and reads it. Inside B, two shapes were weighed. A language server
process, or providers in the extension host. Providers win: one process less, the same
features for a per-file language. The cost is accepted: workspace-wide features wait until
the import gap closes. The scope is the two-step recommendation the pick accepted — symbols,
hover and completion first; links, go-to-definition and references second.

## Architecture

Phase 1 — no build step, no new dependency:

    editors/vscode/
      core.cjs        the scanner and the hover tables. No `vscode` import, so vitest
                      imports it directly. CommonJS: the folder has its own package.json.
      extension.js    thin wrappers: symbol, hover and completion providers over core.cjs
      package.json    gains "main": "./extension.js"

The scanner reads declarations line by line, with two continuations for multi-line blocks
(`state {`, `static input {`, `object N = kind {`). It returns both a symbol tree for the
outline and flat name lists for completion. The hover tables hard-code the reserved names —
the twelve builtins with arities (`src/compile.ts:210-223`), `pi` and `tau`
(`src/compile.ts:314-317`), `linear` plus the four springs (`src/compile.ts:243-257`) — and
the test syncs them the way the grammar test syncs keywords: it extracts the tables from
`src/compile.ts` and asserts a match, with exact counts so format drift turns red.

Phase 2 — the links map:

    Link = { ref: Range, kind, path, target: Range | null }

The resolve walk records one `Link` per resolved name, beside the `targets.set` calls it
already makes. Ranges are Langium `Range` objects (0-based line/character) taken from the
ID's own cst node, not the whole expression. `CompileResult` gains `links` on both sides: a
program with one unknown name still links the names that resolved. No instruction changes,
so the differential is untouched. `src/index.ts` re-exports the `Link` type.

Phase 3 — wiring:

The extension bundles `extension.js` with the compiler through esbuild, `main` moves to
`dist/extension.js`, and two providers read the links: `registerDefinitionProvider` and
`registerReferenceProvider`. The README install section gains the build step.

## Non-goals

- Rename. A wrong rename breaks programs. It waits until the links have proven out.
- Diagnostics with squiggles. `Diagnostic.at` is prose (`src/compile.ts:167-171`); carrying
  ranges means touching every diagnostic push site. A follow-up plan owns it.
- Cross-file navigation and workspace symbols. The compiler does not follow `import` (board,
  Known gap). Navigation is per-file.
- A language server process. Providers cover the features for a per-file language. Revisit
  if workspace scale arrives.

## Open questions

None. The owner picked B from the menu. The scope inside B is the recommendation the pick
accepted. The walls above state what the pick did not include.

## Constraints

- Commitment 2 (the runtime never parses): untouched. Links are front-end output; `runtime/`
  has no change.
- Commitment 8: untouched. Links are data on `CompileResult`; no new error path.
- The gate is `npm run check` at every phase boundary, with one collision rule: `fold`
  (`in-progress:1`) owns `C` and `test/compile.test.ts` in this tree right now. Phase 2
  begins only when fold reaches a boundary and `git status` shows `src/compile.ts` and
  `test/compile.test.ts` clean — or in a worktree on the owner's order. At any boundary, if
  the full check is red only in files fold owns, the phase gates on its own named command
  and the check re-runs at the next boundary.
- Surface `S` already exists in §10; no surface table change.

## Phases

| # | what | writes | test gate |
|---|------|--------|-----------|
| 1 | symbols, hover, completion: `core.cjs`, `extension.js`, manifest `main`, `core.d.cts`, the scanner and table tests | `S` `T` (`test/editor.test.ts`) | `npx vitest run test/editor.test.ts`, then `npm run check` under the collision rule |
| 2 | the links map: ranges recorded in the resolve walk, `CompileResult.links`, `Link` exported | `C` `F` `T` (`test/compile.test.ts`) | `npx vitest run test/compile.test.ts` (new `links` tests), then `npm run check` |
| 3 | definition + references providers, the esbuild bundle, README update | `S` `T` (`test/editor.test.ts`), `package.json` `package-lock.json` | `npx vitest run test/editor.test.ts`, then `npm run check` |

Comprehension gate: the question on the board row, debt `D`, posed at each phase boundary.
Deferred by the executive order (R3, R8).

## References

- Tier 3, `src/compile.ts:1132-1223` — the resolve walk; the one resolver.
- Tier 3, `src/compile.ts:1282`, `1343-1413` — curve and call resolution sites.
- Tier 3, `src/compile.ts:167-171` — `Diagnostic.at` is prose, not a range.
- Tier 3, `src/compile.ts:205-207` — `CompileResult`, both sides.
- Tier 3, `src/compile.ts:210-223`, `243-257`, `314-317` — builtins, curves, constants.
- Tier 3, `src/index.ts:3-5`, `82-96` — the editor entry point and its deep-stack path.
- Tier 2, VS Code extension API — documentSymbol, hover, completion, definition and
  reference providers.
- Tier 2, esbuild — the phase 3 bundler.

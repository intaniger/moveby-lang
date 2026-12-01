# Session log — inputs-rename build, 2026-12-01

## 1 · Initial Prompt

> **TAKE-OFF CLEARANCE + EXECUTIVE ORDER (@CLAUDE.md §4.3 R8):** build inputs-rename.md Do EVERY
> phase in one continuous run. Then do the VERIFICATION STAGE. Only then is the work done.
> … PRE-FLIGHT (OQ = ∅, no live collision) … T5 WAIVER (comprehension only; test ✓ never) …
> VERIFICATION STAGE (METHODOLOGY §1→§7) … DONE = cases:check ✓ · test:expected-failures ✓ ·
> check ✓ (+ differential triple for R/V/E) · board `implemented` · D lists every deferred
> question · no T8 · one consolidated RFC status · session log + MEMORY.md line · report.

## 2 · What The Agent Understood

A pure rename: `state { … }` → `dynamic { … }`, `static input { … }` → `using { … }`, in the
grammar, every program, the whole API table, the two step sentences, and the editor. No value
changes; the gate is byte identity of every example's `toWasm` output against digests recorded
before the first edit. Two phases: keywords first, API names second, then the METHODOLOGY walk.
The old-name search at the end covers `src`, `runtime/src`, `e2e`, `docs`, `README.md`,
`CLAUDE.md` §10 — plan documents and memory keep their history.

## 3 · What The Agent Did

1. Pre-flight: OQ = ∅; `instance-memory` `proposed` (not live); Node v24.11; baseline
   `npm run check` green (358 TS + 1517×2 + 415 rows + 33 + 12 + 55 + 1); digests recorded
   (`scratch/rename-digest.mts` → `test/fixtures/example-module-digests.json`). Board →
   `in-progress:1` on the order.
2. Phase 1: grammar (`DynamicDecl`/`UsingDecl`), `langium:generate`, programs everywhere
   (perl on the exact spellings `state {` / `static input {`), editor (tmLanguage, `core.cjs`,
   `core.d.cts`, `extension.js`, its README), compile diagnostics, the flipped reserved-word
   test, vitest `rename: keywords` (5 tests), CASES IN-16..19 + scenarios, DIAG-08 blocks
   swapped. Gate green. Board → `verified:1` (question into `D`) → `in-progress:2`.
3. Phase 2: the API table across `compile.ts` / `evaluate.ts` / `wasm.ts` / `index.ts` /
   `fold.ts` / `runtime/src/*` / `runtime/tests` / `scripts/differential.mjs` / e2e support;
   step sentences renamed, vocabulary regenerated; differential regenerated; CLAUDE.md §10
   commitment 8; vitest `rename: api` (4 tests); old-name search clean; commit `410cfa3`
   (`feat(lang)!`) on the RFC's order. Gate green. `verified:2` (question into `D`).
4. Verification stage: §3 matrix walked per surface; rows IN-20/21 (`n/a`, vitest-owned); the
   area close-out written into `e2e/CASES.md`; five negative controls, each red then restored;
   final full gate green. Board → `implemented` (T7). RFC status section + ticked Requirements.
   No T8.

## 4 · What The Owner Changed Manually

Nothing during this session. The tree carried uncommitted bookkeeping from the earlier
wasm-backend session (`MEMORY.md`, a session log, board rows, `wasm-backend.md`, one
`e2e/CASES.md` MATH-08 note) — left untouched; the MATH-08 note rode along inside the rename's
`CASES.md` commit because the file is shared.

## 5 · The Correct Understanding

The rename is one mechanical fact with three hard edges: (a) the reserved-word flip — `state`,
`static` and `input` stop being keywords and become legal names, so one vitest test asserts the
opposite of yesterday and must invert, not move; (b) every absolute span pin (editor links,
scan columns) shifts by the length difference (`dynamic` is 2 chars longer than `state`,
`using` 9 shorter than `static input`); (c) text harvesters that match step sentences
(`featureCases` in `test/wasm.test.ts`) break silently when a sentence is renamed — only their
sanity floor catches it. Byte identity holds because the binary host table is positional: the
TypeScript field names ride on nothing.

## 6 · Miscommunication

None. The one judgment call the order left open — whether the RFC's IN-16 sketch (reserved
slots per word) or the existing DIAG-08 outline owns that coverage — was settled by
METHODOLOGY §6 (one rule, one entry point: the outline is the home; IN-16 shrank to the
old-spelling diagnostics) and recorded in the catalogue close-out.

## 7 · Next Steps

- Answer the two questions in `D` (board) — owner, at review.
- `nested-inputs` depends on this rename and is next in the queue (`proposed`, OQ = ∅, no T3).
- `docs/03-compiler.md` still carries a stale "`main` has no parameters" row quoting a message
  no rule emits — a one-line docs fix for a future docs pass, recorded in `e2e/CASES.md`.
- The board's `D` questions quote `LoadInput` and `using_missing`: they describe current code.

## 8 · What Worked

- Recording the SHA-256 digests before the first edit made byte identity a test, not a claim;
  the same fixture served both phases' gates and negative control NC5.
- Doing the mechanical spellings with one exact-pattern pass per surface, then sweeping prose
  and identifiers in ordered passes (keywords → messages → API identifiers), kept ~220 sites
  from tangling.
- Running each negative control as a focused single-feature or single-`-t` run kept the
  red-then-restore cycle to seconds.

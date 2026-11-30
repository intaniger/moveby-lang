# Board

The single source of truth for scheduling state. Plan documents in `.claude/tasks/` hold prose
only — never a status. See `CLAUDE.md` §4 for the state machine and §3.4 for the write-set.

Surface ids are defined in `CLAUDE.md` §10 under **Surfaces**.

| plan | status | priority | phase | deps | writes | debt `D` |
|------|--------|----------|-------|------|--------|----------|
| [state-to-outputs](state-to-outputs.md) | `implemented` | 1 | 8 of 8 | — | `G` `g` `C` `F` `R` `V` `E` `T` `D` `X`; ph8 also `CLAUDE.md` §10 + `docs/02-language.md` + `README.md` | ph1: which `Program` field names the function a run starts from, and why Proof B needs no change · ph2: which `LoadState` index a static input gets, and what the host passes on each call · ph3: why the leaf name `tree_1.z` cannot collide with a user name · ph4: the call graph of one cross-object read, and where the cycle check sees it · ph5: the shape of a leaf with two `WHEN` blocks, for one given input · ph6: where an entry's `at` comes from, and what moveby does with it · ph7: where `$kind` and `$args` come from, and why Rust gives neither · ph8: the §10 sentence that changed, and the commitment it amends |
| [wasm-backend](wasm-backend.md) | `proposed` | 2 | 0 of 7 (6 under OQ1 b/c) | state-to-outputs; ph7 on `leaf-memo` ph1 | `W` `F` (`src/index.ts` + the record helper in `src/evaluate.ts`) `T`; ph6 also `CLAUDE.md` §10 + `README.md` | — |
| [cucumber-e2e](cucumber-e2e.md) | `implemented` | 3 | 4 of 4 | dep waived by owner 2026-11-29 | `A` (`e2e/**`) · `package.json` · `package-lock.json` · `tsconfig.json` · `CLAUDE.md` §10 · `README.md` | ph1 (`bdff09b`): a scenario compiles, then states a new `Given the program:`, then draws a frame — which slot is empty at the draw, and which message do you read? · ph2 (`a7f5a23`): `ramp` at s=400 says `is about 404.175` — which values pass, and what would `is 404.175` demand? · ph3 (`87125b5`): you add a registration with a full doc comment and run only `npm run test:e2e` — what passes, and which command goes red? · ph4 (`0b9829f`): you repair D3 in `compile.ts` and change no test — which `npm run check` step goes red, and why? |
| [interpolate](interpolate.md) | `implemented` | 4 | 3 of 3 | dep waived by owner 2026-11-30 | `G` `g` `C` `T` `X` `D` (regen) `A`; ph3 also `docs/02-language.md` + `README.md` | ph1: for `interpolate position: 20..20 -> 100..200` at position 20, what is `u`, which of the three arms runs, and why? · ph2: set `wobbly`'s `stretch` to 1: what does `0..1 -> 0..100 [wobbly]` give just before 1 and at 1, and which emitted test decides the second? · ph3: port `AT sign - 40m` … `SPRING(to 5) OVER 10m PRESET stiff` with `sign.s = 100`: which two input bounds do you write, and what moves differently if you leave the factor out? |
| [leaf-memo](leaf-memo.md) | `implemented` | 5 | 3 of 3 | — | `C` `F` `T` `A`; ph2 also `docs/06-runtime.md` + `docs/04-bytecode.md` + `CLAUDE.md` §10; ph3 `E` `D` + `runtime/src/lib.rs` | ph1: for `MEMO-24`'s `y = if a > 0 then 0 else b`, which slots are in `y`'s read-set, and which frame would show a stale `y` if `readSets` stopped at the first `JumpIfFalse`? · ph2: if the seed put every leaf's stored value into the memo, changed leaves too, what would `o.v` be in `PURE-01`'s frame "c", and which of its checks goes red? · ph3: `Verified::reads` walks the code and reads no set from `Program`. If its walk skipped `Call`, what would `reads(walk)` give for `examples/delta.moveby`, and what would a host that trusts it keep stale? |
| [mod-pi-tau](mod-pi-tau.md) | `implemented` | 6 | 3 of 3 | — | `G` `g` `C` `R` `V` `E` `F` `T` `A` `X` `D` (regen); ph3 also `docs/02-language.md` + `docs/04-bytecode.md` + `docs/08-recipes.md` + `README.md` | ph1: for `(time + phase) % period` below zero, which branch of the TS arm runs — and what does the triangle give if the arm returned `r` instead of fixing it? · ph2: what does a parameter named `tau` give, and why is its check not the builtin rule at `src/compile.ts:444`? · ph3: why is `-1 % 3` equal to 2, and which oscillator breaks if it were −1? |
| [delta](delta.md) | `implemented` | 7 | 6 of 6 | — | `G` `g` `C` `F` `T` `A` `R` `V` `E` `D` `X`; ph6 also `CLAUDE.md` §10 + `docs/02`, `04`, `05`, `06` + `README.md` | ph1: what `delta time` gives on the second frame after a falling edge · ph2: which block runs first when the second block in the file feeds the first · ph3: which slots `step` writes for a block that is off · ph4: why `position - 50` and `delta position` differ under `position > 50` · ph5: what `snapshots()` gives after a falling edge · ph6: which two frames of one program can differ for the same `state` |
| [vscode-extension](vscode-extension.md) | `implemented` | 8 | 1 of 1 | — | `S` `T` (`test/editor.test.ts` only); ph1 also `CLAUDE.md` §10 + `.gitignore` | ph1: in `moveby.tmLanguage.json`, the `builtins` rule sits before `function-call` — what color does `sin(30)` get, and which rule would win if the two swapped? |
| [vscode-lsp](vscode-lsp.md) | `verified:1` | 7 | 1 of 3 | ph2/ph3 on `fold` at a boundary (worktree only on the owner's order) | `S` `T` (`test/editor.test.ts`); ph2 `C` `F` `T` (`test/compile.test.ts`); ph3 also `package.json`+`package-lock.json` | ph1: the outline and completion both read `scanDeclarations` — clicking the outline entry for `bird` selects which characters, and which provider consumes `objects[].properties`? |

`vscode-extension`: written 2026-11-30 from the owner's request ("generate VS code extension +
syntax highlighting for `moveby` file + how to install"). OQ = ∅ — the fork (TextMate grammar vs
Langium LSP extension) is closed in the plan, the rejected option's cost named. **Executive order
2026-11-30 (R8):** T3+T4 compressed, standing deferral over the one phase; the comprehension
question is posed in the reply and booked into `D`. Phase 1 built 2026-11-30: `editors/vscode/`
(manifest `intaniger.moveby-lang` 0.1.0, language configuration, TextMate grammar
`source.moveby`, README with three install paths), the sync test `test/editor.test.ts` (keyword
literals extracted from the grammar file; builtins, constants, curves and operators asserted by
executing the rule regexes), surface `S` in §10, `*.vsix` ignored. Gate: `npx vitest run
test/editor.test.ts` 7/7 + `tsc` clean — after two assertion fixes, a T5' self-loop, the grammar
untouched — then one negative control (`delta` dropped from the keyword rule → the sync test
alone red → reverted), then `npm run check` green (213 TS + 1501 scenarios + 333 rows + 33
expected failures + cargo + 1 doctest). `verified:1` on the test gate alone (deferral), then
`implemented` (T7). **T8, then T9, wait on the owner: one question in `D`.** Committed on the
owner's order 2026-11-30 and pushed to `origin/main` (departs from R6 on that order, as before).
Collides with nothing live: this plan wrote new files and doc lines only; `fold`
(`in-progress:1`) touches none of them.

`vscode-lsp`: written 2026-11-30 from the owner's pick ("Go for B") of the A/B/C menu in the
thread. **Executive order 2026-11-30 (R8):** T3+T4 compressed, standing deferral over every
phase; questions booked into `D`. Pre-flight: `fold` is `in-progress:1` and was writing
`src/compile.ts` (mtime 22:35) — ph1 (`S` `T` only) is collision-free and ran in this tree;
ph2/ph3 wait on fold's boundary. Phase 1 built 2026-11-30: `editors/vscode/core.cjs` (the
scanner + the hover/completion tables), `extension.js` (symbol, hover, completion providers),
`core.d.cts`, manifest `main`, README features. Two T5' self-loops: single-line bodies lost the
comma tail (`x = 40 t, y = 0` → `['x']`) and one destructure bound the full match instead of
the groups. Gate: vitest editor 13/13 + `tsc` clean; one negative control (`mix` arity 3→2 →
the table-sync test alone red → reverted). Full `npm run check` red only in fold's files (3
failures in `test/compile.test.ts`, its WIP) — per the plan's collision rule the check re-runs
at fold's boundary. `verified:1` on the named gate. Committed on the owner's order 2026-11-30
(not pushed). One question in `D`.
`delta`: written 2026-11-30 from the owner's request (`delta <state field>` under `WHEN`). Queue
picks: snapshots as extra inputs · from the rising edge · reset · dependency order · block values
only · state fields only · warning · no save/restore, "snapshot can be read-only". OQ1–4 answered
2026-11-30 (T1), folded (T2): `snapshots()` copy · warning reaches through `let`s and outputs ·
Rust gets `step` · both results carry `warnings`. OQ5 answered (T1), folded (T2): `verify` checks the order. OQ = ∅.

**Executive order 2026-11-30 (R8), `delta`:** T3+T4 compressed, standing deferral over every
phase ("Do EVERY phase in one continuous run. Then do the VERIFICATION STAGE"). `proposed →
in-progress:1` on it. Each phase runs its test gate — never deferrable; each comprehension
question is posed at the boundary and booked into `D` above. No commit was ordered.
Phase 1 built 2026-11-30: `delta` in the grammar (`Primary`, `operand=Primary`), the block
table in file order, the snapshot step in `draw`, the D8/D17 repair, the temporary guard on a
condition that reads a `delta` output. Gate: vitest `delta: one block` 14/14, then
`npm run check` green (167 TS + 1428 scenarios + 282 rows + 29 expected failures + 42
runtime). `verified:1` on the test gate alone (deferral), then `in-progress:2`.
Phase 2 built 2026-11-30: the topological sort over the block dependencies (file order breaks
ties), the temporary guard removed. Gate: vitest `delta: order` 3/3, then `npm run check`
green (169 TS + 1431 scenarios + 285 rows + 29 expected failures + 42 runtime). `verified:2`
on the test gate alone, then `in-progress:3`.
Phase 3 built 2026-11-30: `Program.blocks`, the five `verify` codes (the order check walks
Proof B's call edges), `Snapshots` with fixed arrays and private fields, `Verified::step`,
the frame-sequence mode in `scripts/differential.mjs`, `examples/delta.moveby` (a later block
feeds an earlier one; exact conditions), EX-10. Differential regenerated: 6 tests. Gate:
`cargo test step_` 10/10, then `npm run check` green (169 TS + 1432 scenarios + 286 rows +
29 expected failures + 52 runtime + 6 differential + 1 doctest). `verified:3` on the test
gate alone, then `in-progress:4`.
Phase 4 built 2026-11-30: `warnings` on both compile results (also in `src/index.ts` and the
deep-stack worker), the reach walk with a per-unit memo and an in-progress guard. Gate:
vitest `delta: warning` 6/6, then `npm run check` green (175 TS + 1432 scenarios + 290 rows +
29 expected failures + 52 runtime + 6 differential). `verified:4` on the test gate alone,
then `in-progress:5`.
Phase 5 built 2026-11-30: `instance.reset()` and `instance.snapshots()` (file order, copies,
own keys); `BlockEntry.when` carries the file position. Gate: vitest `delta: host` 6/6, then
`npm run check` green (181 TS + 1432 scenarios + 296 rows + 29 expected failures + 52
runtime + 6 differential). `verified:5` on the test gate alone, then `in-progress:6`.
Phase 6 built 2026-11-30: `delta` in the handbook (§02, the reserved-words list, §05 level
10), the block table in `docs/04`, the five codes and the table check in `docs/05`, the
snapshot step in `docs/06` §09, `CLAUDE.md` §10's one sentence of state, the purity wording
and the memo comment narrowed to programs with no `delta`, README. Gate: vitest `docs` 4/4,
then `npm run check` green (182 TS). `verified:6` on the test gate alone.
**Verification stage, 2026-11-30 (T7):** the §1→§7 walk closed the catalogue — matrix rows
DELTA-26..31, the Requirements traceability table, four negative controls (rising copy
dropped; table left in file order; on-test as `c > 0`; `snapshots()` not a copy — each red,
then reverted), and two test-design findings recorded. Final gate: 182 TS + 1444 scenarios
+ 302 rows + 29 expected failures + 52 runtime + 6 differential + 1 doctest. **`implemented`
(T7). T8, then T9, wait on the owner: six questions in `D`.**
Priority 7 is the agent's proposal. Collides with: `wasm-backend` on `F` `T` (its wrapper owes
the snapshot step) · `leaf-memo` on `C` `F` `T` `A` `E` `D` · `mod-pi-tau` on
`G` `g` `C` `R` `V` `E` `T` `D` `X` `A` (until its T9) — none live: no other plan is mid-phase.
The owner committed this build as `1e4d698` (2026-11-30, 21:45), before the `leaf-memo` build.

`mod-pi-tau`: written 2026-11-30 from the owner's request ("`mod` and `pi` … to OSCILLATE like
beat lang"). Picks: `a % b` infix · Euclidean (`rem_euclid`) · `pi` + `tau` as constants ·
no `oscillate` form · `time` is a plain `state` field (a `delta` keyword under `WHEN` is planned,
separately). OQ1 answered 2026-11-30 (T1), folded (T2): option (a), no declaration site may take `pi`/`tau` — the compiler rejects the name at all eight. OQ = ∅. The build then began in another session: the row above is current, this note's pick list is not a status. One new instruction `Mod`, bit-exact (198,393 pairs measured).
Priority 6 is the agent's proposal. Collides with: `wasm-backend` on `F` `T` `D` (and it owes a
`Mod` lowering: wasm has no float remainder) · `leaf-memo` on `C` `F` `T` `A`.

**Executive order 2026-11-30 (R8), `mod-pi-tau`:** T3+T4 compressed, standing deferral over
every phase. Built in one continuous run: `proposed → in-progress:1 → verified:1 → in-progress:2
→ verified:2 → in-progress:3 → verified:3`, then the `e2e/METHODOLOGY.md` walk, then
`implemented` (T7). Each phase ran its gate — `cargo test mod_`, vitest `operators: remainder`,
vitest `constants`, vitest `docs`, and `npm run check` green at every boundary; each
comprehension question was posed at the boundary and booked into `D` above — three questions,
none answered, so **T9 waits on the owner**. One commit per phase on local `main`, not pushed:
remainder, constants, docs, verification closure. The bit-identity claim re-derived for the
build: 198,393 finite `f32` pairs, `rem_euclid` against the TS arm mirrored in `f64`, 0
mismatches. Final gate: 153 TS + 1403 scenarios + 271 catalogue rows + 42 runtime + 5
differential + 1 doctest, with `cases:check` and `test:expected-failures` green. Four negative
controls run and reverted. **T8, then T9, wait on the owner.**

`leaf-memo`: written 2026-11-30 from the owner's request (per-field dependency analysis, skip a
field whose deps did not change, "same concept to `useMemo`"). OQ1–5 answered 2026-11-30 (T1),
folded (T2): logical split · static read-set · always on · Rust `Verified::reads` (ph3 now
unconditional) · public `Instance.stats()`. OQ6–7 answered 2026-11-30 (T1), folded (T2): three
totals since `init` (`runs`/`skips`/`calls`) · the behaviour suite pins them (one new sentence,
`MEMO-09`..`11`). **OQ = ∅; T3 came with the executive order below.** Priority 5 is the agent's proposal.
Instructions unchanged; differential regen in ph3 only. Collides with: `wasm-backend` on `F`
(`src/evaluate.ts`) `T` `D` · `delta` on `C` `F` `T` `A` `E` `D` — no longer live: `delta` reached
`implemented` first and the owner committed it as `1e4d698` (21:45), so this plan's work sits
on a commit of its own base, uncommitted · `state-to-outputs` + `interpolate` on `C` `T` (until
their T9).
`wasm-backend` ph7 waits on this plan's ph1 (`reads`).

**Executive order 2026-11-30 (R8), `leaf-memo`:** T3+T4 compressed, standing deferral over every
phase, then the verification stage. **Stopped at the pre-flight, 21:14.** OQ = ∅ passes. The
`delta` collision fails it: `delta` is `in-progress:3` in this tree and wrote `runtime/src/lib.rs`
at 21:13, uncommitted on every shared surface. The row stays `proposed`; `in-progress:1` waits on
`delta` reaching a boundary, or on a worktree for `leaf-memo`. No code touched.
**Cleared by the owner, 2026-11-30: "`delta` is implemented, go."** Pre-flight re-run: OQ = ∅;
`delta` is `implemented`; nobody writing (newest mtime 21:32:57); baseline `npm run check` green
on Node 22.18.0 before any edit (182 TS + 1444 scenarios + 13 registrations + 29 expected
failures + 52 runtime + 6 differential + 1 doctest). `proposed → in-progress:1` (T3+T4
compressed). Standing deferral over every phase; `npm run check` at every boundary; each
comprehension question is booked into `D`. No commit ordered. `leaf-memo` lands second, so its
ph1 owes `changed` after the snapshot step, and that order's test.
Phase 1 built 2026-11-30: `reads` on every field and property leaf (`readSets` in
`src/compile.ts`, after link); the leaf cache and the counts in `Instance.draw` (`last`, one
stored value per leaf, `Object.is` per slot of the read-set, built after the step);
`draw` and `evaluate` share `runFrame`; public `Instance.stats()` (`LeafStats`, `Stats`);
`memo.feature` rows `MEMO-01`..`10` and the fourteenth sentence `Then {path} has {int} run(s),
{int} skip(s) and {int} call(s)`. Vitest `leaf reads` 7/7, `draw skips unchanged leaves`
10/10, then `npm run check` green (199 TS + 1454 scenarios + 14 registrations + 312 rows + 29
expected failures + 52 runtime + 6 differential + 1 doctest). `verified:1` on the test gate
alone (deferral), then `in-progress:2`. Two plan texts corrected in place: the sentence takes
Cucumber's optional plural, because the plan's own rows say "1 run"; the length check is
before the step, not "as today" (D18 below).
Phase 2 built 2026-11-30: before a frame runs, each unchanged leaf's stored value goes into
the frame's memo, so a reader's `Call` costs one read; `docs/06` §10 (the leaf cache), the
read-set paragraph in `docs/04` §01, and `CLAUDE.md` §10's sentence of state (the instance
holds the leaf values beside the snapshot table); row `MEMO-11`. Vitest `draw reads stored
leaves` 3/3, then `npm run check` green (202 TS + 1455 scenarios + 14 registrations + 313
rows + 29 expected failures + 52 runtime + 6 differential + 1 doctest). `verified:2` on the
test gate alone (deferral), then `in-progress:3`.
Phase 3 built 2026-11-30: `SlotSet` (`[u64; 4]`, `contains`, `is_empty`, `slots`) and
`Verified::reads(output)` in `runtime/src/eval.rs`, an iterative walk on two fixed sets; the
match names every variant, so a new one is a compile error there too; `pub use SlotSet` in
`lib.rs`; `scripts/differential.mjs` emits one `reads_<example>` test per example through one
`rustProgram` builder. Regenerated differential: 0 lines removed, 543 added — the existing
`differential_*` tests are byte-identical, as the plan requires. `langium:generate` left
`src/generated` byte-identical. Rust `reads` 3/3 (`reads_follow_calls_and_both_arms`,
`reads_of_a_constant_leaf_is_empty`, and `reads_reach_the_fourth_word_of_the_set` for the
bitset's fourth word). `npm run build && node scripts/differential.mjs && npm run test:runtime`
green (55 runtime + 12 differential + 1 doctest), then `npm run check` green (202 TS + 1455
scenarios + 14 registrations + 313 rows + 29 expected failures + 55 runtime + 12 differential +
1 doctest). `verified:3` on the test gate alone (deferral). The verification stage follows,
before `implemented` (T7).
**The ph1 question was re-pointed during the verification stage, before any answer:** it first
named `MEMO-07`, whose slot sits on the fall-through path, so a walk that kept only that path
loses nothing there and no frame of it goes stale. It names `MEMO-24` now (the slot in the arm
at the jump target), where the control is red on a value.
**Verification stage, 2026-11-30 (T7):** the §1→§7 walk mapped every Requirement to rows first,
then added `MEMO-12`..`24` (the sign of zero in a stored value, the infinities, inherited names
in `stats()`, the truth edge, fifty leaves, one frame deep, a second `init`, the frame of a
skipped object, a reader before its source, a reader of an override, a `delta` leaf, a
condition's entry in `calls`, the arm at the jump target), `HARN-20` (four `@must-fail`: a wrong
runs, skips and calls, and a path that is not a leaf), vitest NA-12..17 (a sub-`f32` change, an
extra state value, D18's refused frame, `reset()` with the cache), owner question 9, and the
traceability table. Seven negative controls run and reverted, the three source files back at
their pre-control hashes. Two findings changed the catalogue: no scenario can see the order of
the change test and the step, because it matters only after `reset()` and no sentence resets
(vitest holds it); and `MEMO-07` could not go stale on a fall-through-only walk, so `MEMO-24`
was added. Final gate on the final tree: `npm run build && node scripts/differential.mjs &&
npm run test:runtime` green (55 runtime + 12 differential + 1 doctest), then `npm run check`
green (206 TS + 1468 scenarios + 14 registrations + 333 rows + 33 expected failures + 55 runtime
+ 12 differential + 1 doctest). **`implemented` (T7). T8, then T9, wait on the owner: three
questions in `D`, none answered.** This is the boundary `fold` waits on.

`state-to-outputs`: written 2026-11-29 from `.claude/docs/moveby-lang-redesign-20261129.md` §7.
OQ1–6 answered 2026-11-29 (T1), folded (T2): `out field` · `$kind` key, every frame, call name as
string · bare sibling read shadows · `static`/`input` reserved. OQ7–8 answered 2026-11-29 (T1),
folded (T2): `$args` in the result · bare name in `WHEN` = top-level. OQ = ∅. Collides with:
`wasm-backend` on `F` `T` `D`.

**Read before T9 (found by `cucumber-e2e`, 2026-11-30):** `npm run check` was green at `df70fb7`,
but three defects sit in lines this plan added: **D5** (`3e894b6`), **D6** and **D8** (`ac4f7d0`).
See Known defects. D9, D10, D12 were measured identical at `76ebfe1`, so they predate it.
D5 and D6 were repaired 2026-11-30; D8 was repaired 2026-11-30 in `delta` ph1.

**Executive order 2026-11-29 (R8):** the owner compressed T3+T4 into one event and granted a
standing deferral over every phase. The board went `proposed → in-progress:1` on it. Each phase
still ran its test gate (`npm run check`, never deferrable); each phase's comprehension question
was posed at the boundary and is booked into debt `D` above — eight questions, none answered.
The build reached `implemented` on 2026-11-29 (T7). **T9 waits on the owner**: every booked
question must be answered (`D = ∅`) before the plan can be approved. One commit per phase:
`62af752` (fields) · `ac4f7d0` (static input) · `3e894b6` (objects) · reads (cross-object,
see `git log`) · `806af3f` (WHEN) · manifest · kind entry · docs. Final gate green: 119 TS +
39 runtime + 3 differential + 1 doctest.

`wasm-backend` also: its ph4 no longer owes the D2 fix — D2 was repaired 2026-11-30 outside
that plan (see Known defects), and `@bug @D2` is gone from BIF-07
(`e2e/features/builtins.feature`). Its `Pow` import owes the question-8 special case
(±1 to a NaN or infinite power → `1`), noted in the plan.

`wasm-backend`: OQ1–3 answered 2026-10-25 (T1) → NaN in/NaN out · host `Math` imports · delivery
path only. Folded in (T2). **Decision H (2026-11-29): no T3 until it is revised in place to the
`state-to-outputs` layout** (memory for `fill`, an init export, one export per leaf; module values
stay `f32`, the host wrapper adds `$kind` and `$args`). Depends on
`state-to-outputs`. Follow-up owed after it: retire `runtime/` (new plan).
**Revised in place 2026-11-30 (Decision H done), owner order "update the plan":** one fixed
memory (`in[]`, `out[]`), `$init(statics)`, `$fill(state)`, one export per leaf under its output
path; module exports start with `$` so an output named `fill` cannot collide; the `pow` ruling
(D16) lives in the module, not the import. Agent's reading of "init checks the asset set": the
wrapper's `init` throws `InitError`, `$init` only writes — owner may correct. New ph7: the
`leaf-memo` skip inside `$fill`. **OQ1–3 open** (skip in module / wrapper / not here · `out[]` as
the cache or a private `cache[]` · OQ3, added 2026-11-30: does the wasm instance have
`leaf-memo`'s public `stats()`), so no T3 yet. Priority inversion: ph7 (priority 2) waits on
`leaf-memo` ph1 (priority 5) — reported, not reordered. Collides with `mod-pi-tau` (second to
land owes the `Mod` lowering) and `leaf-memo` on `src/evaluate.ts`.

`cucumber-e2e`: written 2026-11-29. OQ1–5 answered (T1), folded (T2): TS steps on `src/` via
`tsx` · joins `npm run check` · after `state-to-outputs` · `features/`. OQ6–7 answered (T1),
folded (T2): vocabulary generated from doc comments + checked in the gate · `is about` = half a
unit of the last written digit. 11 sentences / 13 registrations, 5 world slots. Priority 3 is the
agent's proposal. Collides with: `wasm-backend` + `interpolate` on `README.md`, `wasm-backend` on
`CLAUDE.md` §10, `wasm-backend` ph4 on `A` (D2 fix), `interpolate` on `X`
(`e2e/features/examples.feature` pins example values), and every repair of D3–D12 on `A` (it must
drop the `@bug` tag + `Fails with:` line).

**Executive order 2026-11-29 (R8), `cucumber-e2e`:** T3+T4 compressed, standing deferral over
every phase, each comprehension question booked into `D`. The owner also waived the dependency:
"`state-to-outputs` does not need an approval before test, test it NOW". Tested at `df70fb7`,
Node 22.18: `tsc` clean, 119 TS + 39 runtime + 3 differential + 1 doctest green, differential
regenerated. `state-to-outputs` stays `implemented` — this was a test order, not a T9. Added
order: build the case catalogue from the owner's methodology, aim at every edge case.
**Built, `implemented` (T7), 2026-11-30.** Commits: `bdff09b` runner · `a7f5a23` catalogue ·
`87125b5` vocabulary · `0b9829f` gate · `1bd1721` doc fix · `f7e1e23` move to `e2e/` · `e55ba56`
lockfile. The first four each gated in a clean export. Catalogue: 173 rows, 610 scenarios (552
must pass, 29 `@bug`, 29 `@must-fail`).
**Owner order 2026-11-30:** the suite lives in the root folder `e2e/`, in this repository, no
submodule. So the branch was fast-forwarded into local `main` **before T8/T9** (departs from R6
on that order) and the worktree removed. Not pushed. This also replaces OQ5 (`features/`).
Status stays `implemented`: four questions in `D`, none answered. **T8, then T9, wait on the
owner.** Branch `worktree-cucumber-e2e` still exists, fully merged.

`interpolate`: written 2026-11-29 from the owner's interpolate proposal + decision page
(https://claude.ai/artifact/UkzGHnpN248BTjzhaocJjB). Picks I1 (a) no chains first · I2 (c) force
`d` at `b` · I3 (a) linear default · I4 (c) symbol form · I5 (b) = the existing D1 ruling, no new
work here. OQ1–2 answered 2026-11-29 (T1), folded (T2): curve = `[gentle]` · each spring stretched
to settle at `b` (factors 2.273 / 2.154 / 2.378 / 2.897). OQ = ∅.
**Executive order 2026-11-30 (R8):** the owner compressed T3+T4 into one event and granted a
standing deferral over every phase ("every phase continuously, no T5 interruption"). `proposed →
in-progress:1`. The order waives the dep on `state-to-outputs` `approved` (that dep was the
agent's proposal). Each phase still runs `npm run check`; each comprehension question is booked
into `D`. No commit was ordered. **Built, `implemented` (T7), 2026-11-30.** Committed on the owner's order, on branch
`interpolate` (not `main`, not pushed), one commit per phase, each gated in a clean export:
`b9e6231` linear · `55af18c` springs · `5d141be` docs + edge cases. Final gate: 142 TS + 678
scenarios + 200 rows + 39 runtime + 4 differential + 1 doctest. `runtime/src` untouched. Behaviour rows
`INT-01..26` + `EX-06`. Open: `INT-04` pinned (`NaN` input gives `d`; owner ruling wanted) ·
`INT-26` gap P2 (compile accepts past `MAX_FRAME`/`MAX_CALLS`). `e2e/METHODOLOGY.md` + the
`feedback_tests_from_a_case_catalogue.md` line came from another writer (`ff003e0`), not this build. **T8, then T9, wait on the
owner.** Lowers to existing ops: no `R` `V` `E`. Priority 4 + dep on `state-to-outputs` `approved` are the
agent's proposal. Collides with: `state-to-outputs` on `G` `g` `C` `T` `X` `D` (until T9) ·
`wasm-backend` on `T` · `cucumber-e2e` + `wasm-backend` on `README.md`. Since 2026-11-30 also owes
rows in `e2e/CASES.md` + scenarios (surface `A`); `e2e/features/examples.feature` pins `X` values.
**Behaviour rows completed 2026-11-30 by `e2e/METHODOLOGY.md`, uncommitted on `main`:** `INT-01..46`,
220 rows, 818 must-pass + 8 `@bug` + 29 `@must-fail` scenarios. Found **D13** (`INT-41`) and
**D14** (`INT-43`), both against ticked Requirements; owner question 7 in `e2e/CASES.md`. New gap
`INT-45` P3 (three curves in no example, so Rust never runs them). `e2e/cucumber.mjs` gets
`not @bug` back (dropped in `ecca4c7`). No `src/` change.

### Known defects, no plan written yet

**D18, found and closed 2026-11-30 by `leaf-memo` ph1** — a short state in a `delta` program
was not refused when a block was on. The step's write `record[f.snap] = …` grew the record to
full width before `evaluate` checked its length, so `draw` returned a frame on a misaligned
record and stored a wrong snapshot. Measured before the build, in a process of its own:
`state { time, a }`, `WHEN time > 1 { y = delta a }`, `draw([5])` returned `{ y: 0 }` and
stored `a: 0`; the next `draw([5, 7])` gave `y = 7`, where a clean instance gives `0`. The
RFC already ordered the length check first, so the build closes it: a refused frame now leaves
the instance as it was. Found by a probe, not by a case. The vocabulary cannot send a short
state (NA-04), so the pin is vitest, `draw skips unchanged leaves`.

Measured 2026-10-25, Node 22.18. Details + repro: `wasm-backend.md` §Context.

- **D1** `max`/`min`/`clamp` on NaN: `evaluate` → NaN, `runtime/` → other operand.
  `F` vs `E`. Rule = NaN propagates (owner, 2026-10-25); `F` already conforms. `E` keeps D1
  until the `runtime/` retirement plan.

**Repaired 2026-11-30 in `delta` ph1** — D17/D8, the same fault: `draw` now takes exactly
the declared state fields before it appends the static values (`src/evaluate.ts`), so an
extra element moves nothing. Test: `test/compile.test.ts`, `delta: one block` (DELTA-12).

**Fixed 2026-11-30** — owner order, no RFC; `npm run check` + regenerated differential green.
D2 `mix` rounds `1 - t` (`src/evaluate.ts`, `Mix`). D3 a fresh slot per `let`, the name
restored after its body (`src/compile.ts`, resolve). D4 a function may not take a builtin's
name (`src/compile.ts`, collect). D5 frame writes go through `defineProperty`
(`src/evaluate.ts`). D6 `init` reads own keys only (`src/evaluate.ts`). D7 builtin lookup by
own key (`src/compile.ts`, `builtinOf`). D9 `compileSource` catches the deep-parse
`RangeError`, resets the services, and re-runs parse+compile on a 128 MB-stack worker
(`src/index.ts`, `src/parse-worker.mjs`; `npm run build` copies the worker to `out/`). D11
zero-argument calls memoized per frame (`src/evaluate.ts`). Their `@bug` tags, `Fails with:`
lines and CASES.md defect notes are gone.

Found by `cucumber-e2e`, measured 2026-11-30, Node 22.18, `df70fb7` sources. Still open:

- **D10** after a deep-parse throw, the next compile of a valid program is rejected ("declares
  no output"): shared parser (`src/index.ts`). `F`. **No test anywhere.** D9's fix resets the
  services on the deep path, which covers the one throw it catches; the fault itself is
  untested.
- **D12** parse time of nested calls grows >2× per level: `abs` depth 8 = 61 ms, 12 = 1.1 s,
  14 = 5.3 s, then heap exhaustion. Same for user functions. `G`/`F`. **No test anywhere.**

Found by the `interpolate` behaviour rows, measured 2026-11-30, Node 22.18, `eef2efa` sources.
Both were the lowering's `u = (x - a) / (b - a)` taking a sign or a NaN that the end rule
does not (`src/compile.ts`, `emitInterpolate`). Both are linear and spring alike.

- **D13** an empty range from `+0` to `-0` runs its step backward: `b - a` is `-0`.
  `state { x, k } out field y = interpolate x: k..-k -> 1..2`, `k = 0`: `x = -1` → 2, `x = 1` → 1
  (handbook §04 `a == b` row: 1, 2). `C`. `@bug @D13` on `INT-41`.
- **D14** the input at the infinite `a` of a non-empty range gives `d`, as does
  `+Infinity..+Infinity` at a finite input: `x - a` or `b - a` is NaN. `interpolate x: a..0 ->
  1..2`, `a = x = -Infinity` → 2 (handbook: exactly `c` at `a`, so 1). `C`. `@bug @D14` on
  `INT-43`. Not `-Infinity..-Infinity` at `-Infinity`: that range is empty, and `d` is right
  there (`INT-42`), so a repair must keep it.

**Repaired 2026-11-30** — owner order ("fix the `@bug` scenarios of
`e2e/features/interpolate.feature`"), no RFC; the fork in CASES.md question 7 closed with it:
the compiler changed, the handbook stands. The end rule now runs before the lowering in
`emitInterpolate`: `a == b` is a step on `x < a` directly (`Eq` + `Lt`, still six slots per
form), then `x == a` gives `c` exactly, then `u` and its two tests as before. The rule's value
at an infinite `a` and at `+0..-0` no longer rides on the division, and every silent path is
bit-identical. `@bug @D13` / `@bug @D14`, their `Fails with:` lines and the CASES.md defect
notes are gone. No `src/` file but `compile.ts`, no `runtime/src` change.

Found by the `e2e/METHODOLOGY.md` walk of every area but interpolate, measured 2026-11-30,
Node 22.18, `3c5ea26` sources; the Rust side in a scratch copy of `runtime/`. **Nothing left
open.**

**D16 closed 2026-11-30** — the owner answered question 8: **`1`**. IEEE `pow` and `runtime/`
stand; the handbook needs no change. `src/evaluate.ts` (`Pow`) now special-cases ±1 to a NaN or
infinite power — `Math.pow` gives `NaN` at exactly those five cells; `@OP-07` asserts `1`, and
its title no longer says "today". The wasm-backend plan's `Math.pow` import owes the same
special case, noted in the plan. Gate + regenerated differential green.

**D15 repaired 2026-11-30** — owner order ("fix the `@bug` at `limits.feature`"), no RFC; the
repair fork went to the owner, who picked **remove the ceiling** over init-time structural
checks and over extending D11's memo to argument calls. `steps` / `LIMIT` and the throw are
gone from `src/evaluate.ts`: a legal program's work grows with the path count of its call
graph, so no fixed ceiling spares every legal program, and §10 commitment 8 permits no
draw-time error. Termination is trusted from the compiler (forward jumps only, acyclic calls —
the facts `runtime/src/verify.rs` proves). The vitest unit test that pinned the ceiling for
hand-built bytecode is deleted; `docs/06-runtime.md` and the CASES.md harness note reworded;
`@bug @D15` and its `Fails with:` line are off LIM-06. No `runtime/src` change.

**Tag filter, owner decision 2026-11-30: `e2e/cucumber.mjs` stays at `not @must-fail` — do not
restore `not @bug` again.** This supersedes the twice-recorded restore above (committed in
`c27a279`). With no `@bug` scenario left, both filters behave the same; if one is filed later,
the gate's main run includes it and goes red there. Counts after the repair: catalogue 257
rows, 1338 scenarios that must pass, 29 `@must-fail`, no `@bug`. Committed `f58333c` on
`e2e-methodology-walk`; fast-forwarded into local `main` on the owner's order, no PR (departs
from R6 as before, 2026-11-30). `origin/main` not pushed.

Same walk, 2026-11-30: `e2e/cucumber.mjs` had lost `not @bug` again (`de55060`, the filter read
`" not @must-fail"`); restored to `not @bug and not @must-fail`. Catalogue 257 rows, 1337
scenarios that must pass, 1 `@bug` + 29 `@must-fail`. No `src/` or `runtime/` change.
Committed `c27a279` on `e2e-methodology-walk`.

### Known gap, no plan written yet

> If `wasm-backend` reaches `accepted`, this gap stays open only for the Rust runtime. The wasm
> path ships a `.wasm` file and needs no bytecode wire format.

The compiler emits a TypeScript object and the runtime consumes a Rust struct. **Nothing
serialises between them.** `scripts/differential.mjs` bridges the two by writing Rust source
literals, which works as a test and not as a delivery path. So `npm run build:wasm` produces a
module with no exports.

The next plan should cover, in this order: a bytecode wire format (writer in `C`, reader in a
new runtime surface); the `#[wasm_bindgen]` entry points; then a CLI. The reader takes untrusted
input, so it must run both proofs before evaluating — which `Verified::new` already enforces.

Also unimplemented: `import` parses in the grammar (`G`) but the compiler (`C`) does not follow
it across files.

## Status values

`proposed` · `answered` · `accepted` · `in-progress:N` · `verified:N` · `implemented` ·
`in-review` · `approved`

`accepted` is the only state `begin` is defined from. `approved` is terminal, and shipping
happens after it.

## Notes

- The gate is `npm run check`. It must be green at every phase boundary (`CLAUDE.md` §9: the
  test gate is never deferrable).
- A change to the instruction set, the proofs or the evaluator also owes a regenerated
  differential test — see §10 **Review procedure**.

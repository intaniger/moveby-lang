# Memory index

One line per memory file. Loaded each session. Detail lives in the linked file, never here.

See `CLAUDE.md` §7.5 for what belongs in a memory leaf, and §7.6 for this index's rules.

## Session logs

- [2026-10-03 history by feature](session_log_20261003_horizontal_history.md) — rebuilt 5 vertical commits as 17 by feature
- [2026-10-04 tests per commit](session_log_20261004_tests_per_commit.md) — pinned each commit message's untested claims, then rewrote and force-pushed main
- [2026-10-04 VS Code on Node 22](session_log_20261004_vscode_node22.md) — the test panel ran Node 18; pinned 22 for the terminal and VS Code
- [2026-10-25 wasm backend plan](session_log_20261025_wasm_backend_plan.md) — owner chose B (one wasm module per program); OQs closed, plan `proposed`, awaiting T3; found defects D1–D3
- [2026-10-25 beats in moveby-lang](session_log_20261025_beats_to_moveby_lang.md) — rewrote 18.architecture and 10.languages-selection in moveby-lang, oracle vs engine, before/after page for the grammar redesign
- [2026-11-27 scene syntax review](session_log_20261127_scene_syntax_review.md) — re-based moveby doc 05 on moveby-lang; then aligned to decisions 23–24 (`.moveby`, `name = value` block, `cell(17)`)
- [2026-11-29 moveby scene hand-off](session_log_20261129_moveby_handoff.md) — Tiger set the result shape (a record, JSON-equivalent, grouped by entity) and `WHEN <expr> { … }` (reset when false; `since` dropped ⇒ a pure gate, no stored state, the wall-clock driver leaves the language); says two RFCs were written (`record-result.md`, `when-blocks.md`): they were never on disk (see the next line)
- [2026-11-29 rename to moveby-lang](session_log_20261129_rename_to_moveby_lang.md) — revamp kickoff; renamed ride → moveby-lang; then the decision queue page, `static input`, and the RFC `state-to-outputs` (`proposed`, OQ = ∅, awaiting T3)
- [2026-11-29 language redesign](session_log_20261129_language_redesign.md) — continues the rename thread: `state → outputs` (`object` always output, `export field`, no `let main`); `assets` required at init; E1–E3 closed; forks A–H open in `.claude/docs/moveby-lang-redesign-20261129.md`
- [2026-11-29 state-to-outputs built](session_log_20261129_state_to_outputs.md) — R8 executive order; all 8 phases implemented and gated, one commit per phase; 8 comprehension questions booked in debt `D`; T9 waits on the owner
- [2026-11-29 cucumber e2e plan](session_log_20261129_cucumber_e2e_plan.md) — RFC `cucumber-e2e` (`proposed`, OQ1–7 folded, awaiting T3): 11 single-purpose step sentences, 5 world slots, generated vocabulary; begins after `state-to-outputs` T9
- [2026-11-29 interpolate syntax](session_log_20261129_interpolate_syntax.md) — one form for beat EXPR/RANGE + SPRING; picks I1–I5 + OQ1–2 folded into RFC `interpolate` (`proposed`, OQ = ∅, awaiting T3); I5 was already D1
- [2026-11-30 cucumber e2e build](session_log_20261130_cucumber_e2e_build.md) — R8 order; `implemented`; suite in `e2e/` on local `main` (not pushed); 552 scenarios + 58 expected failures; found defects D4–D12; 4 questions in `D`
- [2026-11-30 bug repairs](session_log_20261130_bug_repairs.md) — owner order, no RFC: D2–D7, D9, D11 fixed, `@bug` tags gone, gate + differential green; own-key rule and deep-stack worker are the two new patterns
- [2026-11-30 D13/D14 repairs](session_log_20261130_d13_d14_repairs.md) — owner order, no RFC: the interpolate end rule now runs before the lowering (`Eq`+`Lt`, six slots, existing ops); CASES.md question 7 answered; gate + regenerated differential green
- [2026-11-30 interpolate build](session_log_20261130_interpolate_build.md) — R8 order; 3 phases, `implemented`, on branch `interpolate` (b9e6231..5d141be, not pushed); 3 questions in `D`; `NaN` input ruling owed (INT-04); nesting cases need distinct inner values
- [2026-11-30 interpolate e2e](session_log_20261130_interpolate_e2e.md) — METHODOLOGY walk: INT-27..46, D13 (`+0..-0`) + D14 (infinite `a`) as `@bug`; `not @bug` restored in `e2e/cucumber.mjs`; uncommitted on `main`
- [2026-11-30 e2e walk, all areas](session_log_20261130_e2e_all_areas.md) — METHODOLOGY over every feature but interpolate: 257 rows, 1337 scenarios; D15 (step ceiling on a legal fan-out, `@bug`) + D16 (`^` NaN vs 1, pinned, question 8); uncommitted
- [2026-11-30 leaf-memo plan](session_log_20261130_leaf_memo_plan.md) — RFC `leaf-memo`: OQ1–7 folded; `draw` skips leaves whose reads did not change; `stats()` = `runs`/`skips`/`calls`; `wasm-backend` revised, skip as its ph7 (OQ1–3 open)
- [2026-11-30 leaf-memo build](session_log_20261130_leaf_memo_build.md) — R8 order, one run: 3 phases + METHODOLOGY walk, `implemented` (T7), uncommitted on `1e4d698`; `readSets`, the cache in `Instance.draw`, `stats()`, Rust `Verified::reads`; MEMO-01..24 + HARN-20; D18 found and closed (a short state in a `delta` program); 7 negative controls; 3 questions in `D` + CASES question 9 (`calls` and a condition's entry)
- [2026-11-30 D15 repair](session_log_20261130_d15_step_ceiling.md) — owner order, no RFC: step ceiling removed (owner picked from a menu), ceiling unit test deleted, LIM-06 green at 262144; D16 closed — `^` follows IEEE `pow` (`1`); filter stays `not @must-fail`
- [2026-11-30 `%`, `pi`, `tau`](session_log_20261130_mod_pi_tau.md) — RFC `mod-pi-tau` (OQ1 answered+folded 2026-11-30: no declaration may take `pi`/`tau`; its three phases were built the same evening in another session, `e70cfa0`..`d7c7672`, state on the board): Euclidean `%` (new bit-exact `Mod`), `pi`/`tau` as constants, no `oscillate` form, `time` a state field
- [2026-11-30 wasm-backend review](session_log_20261130_wasm_backend_review.md) — RFC re-checked after mod-pi-tau/delta/leaf-memo/fold ph3: citations re-pinned, D8 non-goal dropped, new OQ4–7 (`Mod`, `delta`, `reset`/`snapshots`, per-frame memo); then took `instance-memory`'s layout (OQ8), then made the module standalone with its own math as the language's definition (OQ9–10), then a final review added OQ11–15 (host needs, depth bound, math as own plan); 2026-12-01 OQ1–17 answered and folded (9 phases, binary host table, Node-only depth bound), OQ18 both paths: `snapshots()` reports the file index on `evaluate` and wasm; OQ19 `index`; OQ20 `Manifest.blocks` in ph5; OQ = ∅, T3 waits on the owner; page v12 source unpublished; still `proposed`
- [2026-11-30 `%`/`pi`/`tau` build](session_log_20261130_mod_pi_tau_build.md) — R8 order, one run: 3 phases + METHODOLOGY walk, `implemented`, on local `main` (not pushed); OP-10/11, CONST-01..08, EX-07..09; bit-identity re-derived (198,393 pairs, 0 mismatches); 4 negative controls; 3 questions in `D`
- [2026-11-30 `delta` plan](session_log_20261130_delta_plan.md) — RFC `delta` (`proposed`, OQ = ∅, awaiting T3): snapshots held by the instance, dependency order covered by the existing cycle check; defect D17
- [2026-11-30 `delta` build](session_log_20261130_delta_build.md) — R8 order, one run: 6 phases + METHODOLOGY walk, `implemented`; DELTA-01..31 + EX-10, five verify codes, `Snapshots`/`step`, `warnings`, D8/D17 repaired; 4 negative controls (2 rows strengthened); 6 questions in `D`; uncommitted
- [2026-11-30 language redesign hand-off](session_log_20261130_language_redesign_handoff.md) — **read first**: the whole redesign in one place — the owner's rulings, what is built and awaits T8/T9 (incl. `%`/`pi`/`tau`, landed tonight), what is only proposed, the 25 open choices + the owed comprehension questions, the repo state, the rules for agents; as of 2026-11-30 19:57
- [2026-11-30 fold plan](session_log_20261130_fold_plan.md) — RFC `fold` (`proposed`, OQ1–3 open): owner lifted commitment 7 and ordered constant folding; stage 5b over the emitted code, before link; exact in `f32`, no reassociation; identities measured on 1,000,020 values before writing; waits on `leaf-memo`
- [2026-11-30 fold build](session_log_20261130_fold_build.md) — R8 order, one run: 5 phases + the verification stage, `implemented`, uncommitted on `b594a19`; `src/fold.ts` (analysis + synthesis, condition-sensitive); 49 vitest `fold:` tests, rows `FOLD-01`–`43`, `GAP-06`; twelve negative controls; examples shrink little (interpolate 205 → 131); 5 questions in `D`
- [2026-11-30 VS Code extension](session_log_20261130_vscode_extension.md) — R8 order; declarative TextMate extension in `editors/vscode/` (surface `S`), sync test in the gate extracts keywords from the grammar file; `implemented`, 1 question in `D`; install paths in `editors/vscode/README.md`
- [2026-11-30 vscode-lsp plan + ph1](session_log_20261130_vscode_lsp.md) — owner picked B ("Go for B"): compiler links map + bundled compiler; ph1 (outline/hover/completion, no build step) `verified:1` beside live `fold`; ph2/ph3 on fold's boundary; 1 question in `D`
- [2026-11-30 vscode-lsp build](session_log_20261130_vscode_lsp_build.md) — R8 order, one run: ph2 (the links map) + ph3 (definition/references providers, esbuild bundle) + METHODOLOGY walk, `implemented`; EDT-01..17; the quadratic span walk caught by the gate and repaired; 4 negative controls; 3 questions in `D`; uncommitted on `4580865`
- [2026-11-30 beats corpus review](session_log_20261130_beats_corpus_review.md) — gap document re-checked after the redesign (`.claude/docs/animation-language-gap-20261129-review.md`); the whole beat corpus ported at `1e4d698` (`experiments/beats-corpus/`, local): 27 programs, oracle 98,845 frames green; G1/G3/G4/G5 closed, decision 52 vs `delta` is decided twice, `MAX_FUNCS 256` rejects 3 ride beats and the ride; `scene-grammar` needs T10
- [2026-12-01 wasm-backend build](session_log_20261201_wasm_backend_build.md) — R8 order over three runs: 9 phases + METHODOLOGY walk, `implemented`, committed + pushed on the owner's order; phase 7's recompute proof was wrong (driver read bits as an integer), repaired in ph8 with one second pass per k and an exhaustive 834M-input proof; MATH-01..09, WASM-01..11; 9 questions in `D`; the 2³² run was still going at close

## Feedback

- [Tests from a case catalogue](feedback_tests_from_a_case_catalogue.md) — aim at every edge case; `n/a` or gap rows, two-way traceability
- [Commit by feature](feedback_commit_by_feature.md) — one working end-to-end step per commit, never by layer
- [Ask the purpose of an experiment](feedback_ask_purpose_of_experiment.md) — a design question wants one representative before/after, not full coverage
- [moveby-lang is the core syntax](feedback_moveby_lang_is_the_core_syntax.md) — one language (formerly ride); every scene value follows its rules; flag forms that break moveby-lang's rules; new-form spelling is Tiger's call
- [Explicit forms over name conventions](feedback_explicit_forms_over_name_conventions.md) — Tiger replaces magic names and prefix rules with explicit generic declarations
- [The old entry form is gone](feedback_old_entry_form_is_gone.md) — removed for good; never offer it as an option again
- [e2e tag filter](feedback_e2e_tag_filter.md) — `not @must-fail` only, the owner's call; never restore `not @bug`
- [Open questions on a decision page](feedback_open_questions_on_a_decision_page.md) — one page, lettered options, a copyable answer block; the owner answers in one pasted list of picks
- [Artifact tracks the plan](feedback_artifact_tracks_plan.md) — after any plan edit, republish its artifact in the same turn; never ask
- [Absolute indices for hosts](feedback_absolute_indices_for_hosts.md) — a host-facing index is a compile-time position, unchanged during a frame run; never a step order or a rank among what is on

## Project / reference

- [Node 22 required](project_node_22_required.md) — Node 18 and 20 fail on `Object.groupBy`; `.nvmrc` and the VS Code setting pin 22; an agent shell gets nvm 18, put the mise shim first
- [Standalone wasm math](project_standalone_wasm_math.md) — no imports in the module; its sin/cos/exp/pow are the language's definition, `evaluate` runs the same algorithm (owner, 2026-11-30)
- [Constant folding ordered](project_constant_folding_ordered.md) — 2026-11-30: commitment 7 replaced by "exact optimization only"; stage 5b built (`implemented`, uncommitted); `sin cos sqrt exp ^` are never folded; a catalogue row id must be `XX-99` (GAP-06)
- [Grammar redesign](project_grammar_redesign.md) — owner is redesigning a grammar (2026-10-25); the beats-in-moveby-lang page and `experiments/beats-to-moveby-lang/` are the evidence
- [Public origin, private sources](project_public_origin_private_sources.md) — moveby-lang is public; moveby/journey material stays local

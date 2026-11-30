# Session log — 2026-11-30 — the `delta` build

## 1 · Initial Prompt

> **TAKE-OFF CLEARANCE + EXECUTIVE ORDER (@CLAUDE.md §4.3 R8):** build [delta.md](.claude/tasks/delta.md) Do EVERY phase in one continuous run. Then do the VERIFICATION STAGE. Only then is the work done.
>
> # NOTAM (YOU)
>
> Keep these in mind the whole time: @PRINCIPLES.md · @CLAUDE.md §10 (commitments, craft rules) · the @.claude/FOUNDATIONS.md cards the RFC cites.
>
> # PRE-FLIGHT (if any check fails, STOP and report)
>
> - The RFC's Open Questions say *None* (R8.1). If not, STOP. Never pick an option yourself.
> - The RFC's board row has no live write-set collision. Set it to `in-progress:1`.
>
> # T5 WAIVER (comprehension only; §4.3 R3 + R8)
>
> - Standing deferral: do NOT pause for comp ✓. At each phase boundary, still WRITE the ≤3-line question into the board debt D. Never answer it yourself.
> - test ✓ is NEVER waived. `npm run check` must be green before every `verified:N`. If it is red, loop on T5' and fix it. Never skip it.
> - If you find a design flaw, STOP. Move the RFC back to `proposed` (T10) and report. Do not build around the flaw.
> - In every other case, do NOT stop and ask until the last phase AND the verification stage are done.
>
> # VERIFICATION STAGE (after phase K, before `implemented`)
>
> Follow @e2e/METHODOLOGY.md §1→§7 in order. Use ONLY the sentences in @e2e/VOCABULARY.md.
>
> 1. Map each RFC requirement to `e2e/CASES.md` rows FIRST. For a new language form, follow §3.12. Walk the §3 matrix for every surface the RFC touched.
> 2. Write one scenario per row, tagged with the row id. Apply the §4 rules: vary one thing from a working baseline, put a positive control beside each refusal, put a presence beside each absence, and use `is` unless a transcendental justifies `is about`.
> 3. Take each expected value from a §1 source, NEVER from today's output. If no source settles a value, write a gap row or an owner question, not a scenario.
> 4. If the vocabulary cannot express a case, write an `n/a` row that names the test that owns it. Do NOT add a sentence for one case.
> 5. Make each new check fail once with a wrong value, then restore the right value.
> 6. For a defect outside the RFC, follow §5: a board id, a `@bug` scenario and a `Fails with:` line. Do not repair it here.
> 7. Close the catalogue (§7): coverage, traceability, gaps P1–P3, defects, disagreements, and the negative controls you ran.
>
> # DONE =
>
> - These pass: `npm run cases:check` ✓ · `npm run test:expected-failures` ✓ · `npm run check` ✓. If you touched R/V/E, also run `npm run build && node scripts/differential.mjs && npm run test:runtime`.
> - The board says `implemented`, and D lists every deferred question. Do NOT open review (T8).
> - The RFC has one consolidated status section (§7.1). A session log and its `MEMORY.md` line are written.
> - Report: each phase, each command with its result, the new CASES rows and scenarios, the defects filed, and D.

## 2 · What The Agent Understood

`delta f` is a per-(block, field) snapshot taken at a WHEN block's rising edge, held by the
instance; `delta f` lowers to `LoadState(f) − LoadState(snap)`. The block table is a
compile-time artifact both runtimes consume; dependency order is a topological sort of the
relation "k's condition transitively reads a delta target of j", which is also a call-edge
relation, so the existing recursion check covers loops. Rust gets `Program.blocks`, five
verify codes, a fixed-array `Snapshots`, and a `step` the host calls per frame; the TS
instance does the same step inside `draw`. Warnings are a required list on both compile
results, computed by a reach walk with a memo. FOUNDATIONS.md does not exist — the RFC's
references are all Tier 3 code citations, which I verified against the tree instead.

## 3 · What The Agent Did

1. Pre-flight: OQ = ∅ ✓, no live collision ✓; board row `proposed → in-progress:1`.
2. Phase 1 — `delta` at `Primary` (`operand=Primary`), `langium:generate`; block table in
   file order with per-(block, field) slots; placement and operand diagnostics in resolve;
   `$when_<n>` condition functions folded into the unit list; the snapshot step in `draw`;
   the D8/D17 repair (record takes exactly the declared fields); a temporary guard on a
   condition that reads a delta output; vitest `delta: one block` (14), CASES DELTA-01..12,
   `e2e/features/delta.feature`. Gate: vitest then `npm run check` green.
3. Phase 2 — topological sort over the dependency edges (file order breaks ties), the
   temporary guard removed; vitest `delta: order` (3), DELTA-13..15. Gate green.
4. Phase 3 — `Program.blocks`, `Block`, `MAX_SLOTS`; five `VerifyError` variants + the table
   check (bounds → slots → order over Proof B's edges, adjacency now shared);
   `Snapshots` + `Verified::step`; `blocks: vec![]` in every Rust `Program` literal; the
   frame-sequence mode in `scripts/differential.mjs`; `examples/deta.moveby` (sic —
   `examples/delta.moveby`) with a later block feeding an earlier one; EX-10; differential
   regenerated (6 tests). Gate: `cargo test step_` (10) then `npm run check` green.
5. Phase 4 — `warnings` on both `CompileResult` branches (also `src/index.ts` and the
   deep-stack worker); the reach walk (per-unit memo + in-progress guard); vitest
   `delta: warning` (6), DELTA-16..19 n/a. Gate green.
6. Phase 5 — `reset()`, `snapshots()` (file order, copies, own keys), `BlockEntry.when`;
   vitest `delta: host` (6), DELTA-20..25 n/a. Gate green.
7. Phase 6 — `delta` in `docs/02` §02 + reserved words + §05 level 10; `docs/04` §01/§09;
   `docs/05` §05 → twenty-five errors + the table check; `docs/06` §09; `CLAUDE.md` §10's
   one sentence of state; purity wording + memo comment narrowed; README; vitest `docs`
   (+1). Gate green.
8. Verification stage — matrix rows DELTA-26..31 (+ one DELTA-11 row), Requirements
   traceability table, four negative controls (each red, then reverted to byte-identical
   files), two test-design findings; final `npm run check` green. Board → `implemented`
   (T7); RFC status section (§7.1); this log.

## 4 · What The Owner Changed Manually

Nothing this session. The owner's only input was the executive order itself.

## 5 · The Correct Understanding

`delta` measures a state field from the frame its block turned on. The instance — not the
evaluator — owns the snapshots, so `evaluate` and Rust `eval` stay pure; `step` is the one
new host call and `StateTooShort` its only failure. Reservedness of a new keyword is the
grammar's job, not the compiler's: `pi`/`tau` need a compiler check because they are not
keywords; `delta` is one, so `rejectDeltaName` would have been dead code. The dependency
order is unobservable through leaf values alone when every rise converges — a row that
claims to test it needs a stale read that crosses a threshold a frame early, or a
pre-ignition frame.

## 6 · Miscommunication

None by the owner. Two self-inflicted misreads, both caught by the gates:

- I wrote the reserved-word tests expecting compiler diagnostics; the lexer makes `delta` a
  keyword, so the slots give parse diagnostics. I deleted the compiler-side check I had
  built (dead code) and re-pointed the tests.
- My DELTA-14 chain math ignored that `delta time` is 0 at its own rising edge, so a plain
  chain cannot ignite in one frame; every chained value needs the offset.

## 7 · Next Steps

1. Owner: answer the six booked questions in `D` (board row `delta`), then T8/T9.
2. Owner: `wasm-backend` ph-wrapper owes the snapshot step in its host wrapper (board note).
3. Agent, next plan: the DELTA-29 gap (record width past the runtime's one-byte index) fits
   the wire-format plan the board already sketches.
4. Agent: `docs/03-compiler.md` and `docs/07-testing.md` predate `delta`; a small pass adds
   the warning to the stage diagram and the sequence mode to §05 of testing.

## 8 · What Worked

- Building rows and scenarios per phase (the interpolate pattern) kept `cases:check` green
  at every gate and made the verification walk a closure, not a scramble.
- The negative controls found a real hole: two behaviour rows passed with the sort disabled.
  The control protocol (inject → red → revert → byte-diff) caught it and the fix.
- Handing `verify`'s adjacency to the block-order check kept Proof B's edges the single home
  of the call graph — no second builder to drift.

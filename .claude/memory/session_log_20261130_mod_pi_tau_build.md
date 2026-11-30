# Session log — 2026-11-30 — `mod-pi-tau` build (`%`, `pi`, `tau`)

## 1 · Initial Prompt

The owner's words, verbatim:

> **TAKE-OFF CLEARANCE + EXECUTIVE ORDER (@CLAUDE.md §4.3 R8):** build mod-pi-tau.md Do EVERY
> phase in one continuous run. Then do the VERIFICATION STAGE. Only then is the work done.
>
> # NOTAM (YOU)
> Keep these in mind the whole time: @PRINCIPLES.md · @CLAUDE.md §10 (commitments, craft rules) ·
> the @.claude/FOUNDATIONS.md cards the RFC cites.
>
> # PRE-FLIGHT (if any check fails, STOP and report)
> - The RFC's Open Questions say *None* (R8.1). If not, STOP. Never pick an option yourself.
> - The RFC's board row has no live write-set collision. Set it to `in-progress:1`.
>
> # T5 WAIVER (comprehension only; §4.3 R3 + R8)
> - Standing deferral: do NOT pause for comp ✓. At each phase boundary, still WRITE the ≤3-line
>   question into the board debt D. Never answer it yourself.
> - test ✓ is NEVER waived. `npm run check` must be green before every `verified:N`. If it is
>   red, loop on T5' and fix it. Never skip it.
> - If you find a design flaw, STOP. Move the RFC back to `proposed` (T10) and report. Do not
>   build around the flaw.
> - In every other case, do NOT stop and ask until the last phase AND the verification stage are
>   done.
>
> # VERIFICATION STAGE (after phase K, before `implemented`) — METHODOLOGY §1→§7, VOCABULARY only.
> # DONE = cases:check ✓ · test:expected-failures ✓ · check ✓ (+ differential triple for R/V/E);
>   board `implemented`, D lists every deferred question; no review (T8); RFC one consolidated
>   status section; session log + MEMORY line; report phases, commands, rows, defects, D.

## 2 · What The Agent Understood

The RFC was ready for T3 (OQ = ∅, no live collision), so the order compressed T3+T4 and licensed
a degraded-mode build: every phase runs its test gate, no phase pauses for a comprehension
answer, every question is booked into `D`. `Mod` is one instruction through `R` `V` `E` plus the
TS mirror; the constants are a compiler resolve rule plus eight declaration rejections; docs and
the behaviour suite close it. The bit-identity claim (Rust `rem_euclid` vs the TS arm) is the
plan's load-bearing measurement and Phase 1 owes its re-derivation as a pinned test.

## 3 · What The Agent Did

1. Pre-flight: OQ = ∅ verified; colliding plans (`wasm-backend`, `leaf-memo`) both `proposed` —
   no live collision. Board → `in-progress:1`.
2. `FOUNDATIONS.md` does not exist anywhere in the tree (§1 makes it optional) and the RFC cites
   no foundation cards — the NOTAM item is vacuous; noted, not acted on.
3. Grounded the wave formulas at `experiments/beats-to-moveby-lang/oracle/src/spring.rs`
   (`eval_oscillation`): the fold, `sin(TAU·u)`, `1 − 4·|((u+0.25) rem 1) − 0.5|`, `amp·w`.
4. Phase 1: grammar `'%'` → `langium:generate`; `Mod` in `op.rs`; read `cargo build`'s two
   non-exhaustive-match errors (the mechanism); Proof A binary arm; `eval.rs` arm;
   `Nullary` + `ARITHMETIC` + `evaluate.ts` arm. Re-derived the bit-identity claim with a
   scratch Rust program (not committed): 198,393 finite LCG `f32` pairs, 0 mismatches; harvested
   pins. `examples/oscillate.moveby` (triangle), `RANGES['oscillate.moveby'] = [-10, 10]`,
   differential regenerated (401 samples). Rust tests `mod_*` (3). Vitest `operators: remainder`
   (5). e2e: OP-01 `%` rows, OP-10, OP-11, OP-05's `5 % 2` row removed; EX-07; CASES rows.
   Gate green; commit; `verified:1` → `in-progress:2`, question booked in `D`.
5. Phase 2: `CONSTANTS` (`pi` = `0x40490FDB`, `tau` = `0x40C90FDB`), bare-name resolve before
   every other name, rejection at all eight sites (six in collect, parameter in `resolveUnit`,
   local binding in `resolveExpr`), call diagnostic. Sine joined the example; differential
   regenerated. Vitest `constants` (6). e2e: CONST-01..06, EX-08/EX-09 (split after finding the
   step-keyword-in-value-column error), CASES rows. Gate green; commit; `verified:2` →
   `in-progress:3`, question booked.
6. Phase 3: handbook §04 (`a % b` + fold diagram + edge table; `pi`/`tau`), §05 level 6, Fig 1;
   `docs/04-bytecode.md` `Mod` row, binary row, 32 total, and the `op.rs`/`eval.rs` citations
   the insertion shifted; `docs/08-recipes.md` §06 recipe; README count. The plan's own stale
   citation (`compile.ts:398` → `:444`) corrected per the §8 triggers, board question amended to
   match. Vitest `docs` extended (4 example blocks, exact count). Gate green; commit;
   `verified:3`.
7. Verification stage: §3 matrix walked surface by surface; OP-10 widened (`NaN`, `±Infinity`
   through either operand, `16777216 % 3`, `1e10 % 3`), OP-06 gained `%` rows, CONST-04 gained
   the two-collect-faults row, new CONST-07 (inherited names) and CONST-08 (constants in every
   position). Four negative controls, each red then reverted: truncated `Mod` arm (OP-10 ×4 +
   EX-07: `bobber.y is -6, expected 2`), `tau` poisoned to `pi` (EX-09 ×4, CONST-01, CONST-02),
   parameter check removed (CONST-04's parameter row alone), one pinned bit off (vitest bits
   test). Catalogue closed in CASES.md. Final gates green; `implemented` (T7) on the board.
8. RFC consolidated status section written; this log; MEMORY line.

## 4 · What The Owner Changed Manually

Nothing during the build. The planning session (a separate concurrent session) amended the
board's `mod-pi-tau` note and `MEMORY.md` while the build ran, marking the row as the source of
truth and pre-updating the index line to reference the build's commits. Those edits were
preserved verbatim and committed as found.

## 5 · The Correct Understanding

The owner wanted the whole lifecycle driven in one session with the comprehension gate deferred
but never dropped: the questions must still be posed and booked, the test gate must still be
green at every boundary, and the work is not done until the METHODOLOGY walk has closed the
catalogue and the board reads `implemented` with `D` visible. Verification is a stage of the
build, not a phase of the plan — it runs after phase K and before T7.

## 6 · Miscommunication

Two self-inflicted, both caught by the gates before they could hide:

- The first EX-08 draft put `is about` inside a value column. A Scenario Outline substitutes one
  step, so the column cannot choose the step. Split into EX-08 (`is`) and EX-09 (`is about`).
- The vitest docs gate first asserted a floor of five example blocks without counting; the true
  count is four. It now asserts the exact count.

Also: the NOTAM's `FOUNDATIONS.md` reference does not resolve (no such file; the RFC cites no
cards). Reported, not treated as a stop condition — the pre-flight list does not include it.

None of these was a gap between the owner's words and the work; §1 is quoted verbatim above and
drove exactly what shipped.

## 7 · Next Steps

- Answer the three questions in debt `D` (board, `mod-pi-tau` row) — the owner's, at review.
- Open review (T8) on the owner's word; `wasm-backend` owes the `Mod` lowering when it lands
  (wasm has no float remainder) — its plan already notes it.
- Consider committing the planning session's untracked artifacts (`.claude/docs/`,
  `leaf-memo.md`, the `wasm-backend.md` revision) — left untouched by this build.
- Push local `main` when the owner orders it (R6: shipping is after `approved`; not pushed).

## 8 · What Worked

- Reading `cargo build`'s two errors before touching anything else — the recipe's step 2 —
  turned the Rust half into pure transcription.
- The independent oracle for the example pins (hand-written `Math.fround` pipeline) caught two
  hand-math traps before they reached the feature file: the signed zero at `time = -1` (the fold
  leaves `-0`, so the pin must say `-0`, not `0`) and the wrong `viaCall` value in CONST-08's
  first draft.
- The negative controls were run against the whole suite, not a targeted filter: the truncated
  `Mod` arm lit OP-10 and EX-07 with the exact symptom the plan's Architecture predicts
  (`-6` past a ±2 amplitude), which is the strongest possible confirmation that the rows bite.

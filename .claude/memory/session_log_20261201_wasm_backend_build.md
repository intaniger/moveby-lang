---
name: session-log-20261201-wasm-backend-build
description: RFC `wasm-backend` built on the owner's executive order across three runs (two stopped at a usage limit) — nine phases plus the verification stage, `implemented`, committed and pushed on a later owner order; phase 7's recompute proof was wrong and was repaired in phase 8 by exhaustion; 9 questions in `D`
metadata:
  type: project
---

# Session log 2026-12-01 — wasm-backend build

## 1. Initial Prompt

> **TAKE-OFF CLEARANCE + EXECUTIVE ORDER (@CLAUDE.md §4.3 R8):** build [wasm-backend.md](.claude/tasks/wasm-backend.md) Do EVERY phase in one continuous run. Then do the VERIFICATION STAGE. Only then is the work done.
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
> Follow @e2e/METHODOLOGY.md §1→§7 in order. Use ONLY the sentences in @e2e/VOCABULARY.md. […]
>
> # DONE = […]

Then, after the second usage-limit stop: "Continue where you left off."

Later the same day: "commit this session's changes in appropriate manner and push." Then:
"Could you add [e2e](./e2e) test that test on compiled wasm?"

## 2. What The Agent Understood

Phases 1–5 were built and verified in the earlier runs; the board said `in-progress:6`. The
resumed run read the tree as: phase 6 built, phase 7 (`src/math.ts`) built with two red tests,
phases 8–9 and the verification stage still owed. The red tests looked like test faults, and
the `src/math.ts` header's claim — "the recompute never fires, proved over every large-path
input" — was taken as a finished proof.

## 3. What The Agent Did

1. Found the shell on Node v18 (41 red wasm tests, `Object.groupBy`); installed Node 22 through
   nvm (the mise shim was there and was missed — see [[project-node-22-required]]).
2. Fixed three test faults: the 200-deep `if` test called `parse` directly (now `compileSource`,
   the D9 path); an i64 grid input `-1n` not in unsigned form; `Inf − Inf` and `ulp(0) = 0` in
   the ulp measure. Re-measured the ulp figures.
3. Phase 7 docs (`CLAUDE.md` §10 Numbers, surface `F`, docs 04/06, README); gate green →
   `verified:6`, `verified:7`.
4. Phase 8: `encodeMath`, `$sin $cos $exp $pow $mod`, tables as data segments, `MODF` (exact
   remainder in ten 28-bit steps), math nodes in the depth bound, `mathModule`. Found that
   `resultTypeOf` typed comparisons by operand family — invalid wasm, invisible to the interpreter.
5. Re-ran the recompute proof: it reported 176M recomputes, against the header. Asked the
   advisor (not a T10: the plan already said "unroll to the count"). Then found the driver itself
   was wrong (`Math.fround(bits)` for musl's `u.f`), and the port lacked musl's `ih ? -y : y`.
   Fixed both, measured 167,772,586 recomputes (k=1: 167,772,558; k=2: 28), unrolled one second
   pass per k in `src/math.ts`, and proved the list equal to the port on all 834,072,613
   large-path inputs through `mathModule`. Corrected the board's `verified:7` in a note.
6. Phase 8 gate green → `verified:8`. Started the 2³² interpreter-vs-module run, detached.
7. Phase 9: `$fresh`, per-slot change bits, skipped leaves seeded into the memo, the debug build
   with `counts[]` and `stats()`; the host table carries `countsOffset` in a debug build (a
   divergence: the loader cannot derive it). Gate green → `verified:9`.
8. Verification stage: MATH-01..09, WASM-01..11, NA-18 in `e2e/CASES.md`; `e2e/features/math.feature`
   (14 scenarios); a new opcode-walker test for two untested non-functional Requirements;
   negative controls; final gate green → T7 `implemented`. RFC status consolidated.

9. Later the same day, on the owner's order "commit this session's changes in appropriate manner
   and push": four commits on `main` (delta snapshot index, math, wasm, docs), built in a
   temporary worktree so the running exhaustive check kept its source files, each code commit
   gated there. Left out: `.claude/memory/project_modules_import_move.md` and its index line
   (another session's, from private sources; `origin` is public) and the untracked `scratch/`.

10. Then, on the owner's request "Could you add e2e test that test on compiled wasm?": the whole
   suite runs a second time on the module. A `wasm` profile in `e2e/cucumber.mjs` sets the world
   parameter `backend`. `e2e/support/backend.ts` swaps `init` for `toWasm` → `loadWasm` → `init`.
   The release build gives the frames, the debug build gives `stats()`, and both draw every
   frame. `npm run test:e2e:wasm` joins `npm run check`. 1517 of 1517 pass, and no scenario
   changed. Negative controls show that the run reads the module. Committed on the owner's order "commit and push".

## 4. What The Owner Changed Manually

None in this run.

## 5. The Correct Understanding

A proof script is code under test too. Before a comment says "proved by exhaustion", check that
the driver feeds the function what the C feeds it — here, musl reinterprets the bits of the
scaled input (`u.i = …; tx = u.f`), and the port read them as an integer. A green ulp test does
not show a list is musl's: the list without its second pass was still within one ulp. Only an
exhaustive compare against an independent port shows identity. The list now holds one second
pass per `k ≤ 2`, and `test/proofs/rem-pio2-list.mts` is the proof.

## 6. Miscommunication

None with the owner. The fault was the agent's own, from an earlier run: an unverified proof
recorded as fact in a code header, and a phase gated on tests that could not see it.

## 7. Next Steps

1. Read `test/proofs/math-exhaustive.result.txt` (copied there when the run exits; the live
   log is `/private/tmp/claude-501/-Users-intaniger-works-ride/be07eae3-4cca-45fb-b065-91145831bbcc/scratchpad/exhaustive.log`, pid 78523). It is done when each function reports 4,294,967,296 inputs, 0 differences, and the log has no `ERROR` line (a worker that fails to load drops its slice from the totals). Record it in the status section of
   `.claude/tasks/wasm-backend.md` and tick its Requirement — or file the differences. Do not
   edit `src/math.ts` or `src/wasm.ts` before the run ends: its workers load them per slice.
2. Owner: answer the nine questions in `D` on `.claude/tasks/_index.md`, then T8/T9.
3. Owner: the un-folded source-of-truth discussion (`evaluate`'s fate, one gate or two,
   `runtime/` retirement).
4. Update the `README.md` Status section, which still says nothing delivers bytecode to a host.

## 8. What Worked

- Asking the advisor before deciding T10 or repair: the plan's own "unroll to the count" made it a
  build gap, not a design flaw.
- Proving the list through `mathModule` (wasm, ~200× faster than the interpreter): 834M inputs
  in 12 minutes.
- A per-operation test catches a swapped opcode that the function-level agreement tests miss
  (`f64.trunc` → floor passed `%`, failed the per-op test).

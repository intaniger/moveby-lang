# Session log — 2026-12-06 — math-stackify built

## 1. Initial Prompt

> **TAKE-OFF CLEARANCE + EXECUTIVE ORDER (@CLAUDE.md §4.3 R8):** build
> [math-stackify.md](../tasks/math-stackify.md) Do EVERY phase in one continuous run. Then do
> the VERIFICATION STAGE. Only then is the work done.

With a standing T5 waiver: no pause for comprehension (each question still written into the
board debt `D`), `test ✓` never waived, and a stop-and-report rule on any design flaw.

## 2. What The Agent Understood

One phase: `stackify` in `src/wasm.ts`, called first by `encodeMath`, with the six-condition
rule exactly as the RFC states it; its tests; the re-recorded digests; the sample mode of the
exhaustive script and its result file; the three CASES rows; the amended §10 Numbers sentence.
`src/math.ts` must not change, so `evaluate` stays the oracle on the unchanged list. The
sample runs after the gate, with `src/wasm.ts` final, and nothing changes in `src/wasm.ts` or
`src/math.ts` after it.

## 3. What The Agent Did

1. Pre-flight: OQ = ∅ (OQ1 answered 2026-12-06, option (c)); no live collision (the colliding
   plans are `proposed`); baseline `npm run check` green on Node 22.18.0 (the mise shim) —
   512 TS + 1734 scenarios ×2 + 539 rows + 43 expected failures; measured the before sizes:
   mathModule sinf/cosf 12,190, expf 1,472, powf 5,114, modf 1,512. `proposed →
   in-progress:1` on the compressed T3+T4.
2. Built `stackify` (`src/wasm.ts:851`): a pre-order scan decides conditions 1–4 on the
   original list (read/write counts, the read in the write's list after the write, by place
   chains and sequence numbers); the forward walk carries a `pending` map (local index →
   expression) and a per-list write scope copied into each arm (condition 6); the expression
   is the shortest suffix of the emitted list that nets one value, with operand counts from
   `PURE`; after the walk, unnamed locals leave and the rest renumber. `encodeMath`
   (`:1021`) calls it first; its comment states the rule and why the bits do not change.
3. Measured: sinf/cosf 12,190 → 6,135, expf 1,472 → 1,204, powf 5,114 → 2,668, modf 1,512 →
   1,512 — the prototype's numbers to the byte. Smoke: 2,000 random patterns per function,
   0 differences.
4. Tests: `wasm: stackify` (10 tests) in `test/wasm.test.ts` — the move (locals shrink, bits
   equal), one hand-built list per condition of conditions 2–6, the interpreter's bits on
   20,000 seeded 32-bit patterns per argument, the size ceilings (7,000 / 7,000 / 3,200 /
   1,472 / 1,512).
5. Re-recorded the digests with a one-off script: `delta.moveby` identical, the other five
   changed; one math-stackify line in both digest tests' comments.
6. `math-exhaustive.mts`: a stride argument (default 1 = full); the sample runs every pattern
   with exponent field 0 or 255 and every Nth of the rest; the main thread prints the mode and
   the date; the header states both modes and the Node requirement.
7. CASES: MATH-04 reworded to "the same operations on the same operands", MATH-08 the sample,
   MATH-10 new. `CLAUDE.md` §10 Numbers amended as the Constraints propose.
8. Gate: `wasm: stackify` 10/10, then `npm run check` green (522 TS + 1734 ×2 + 540 rows +
   43 + 16). `verified:1` on the test gate alone (the standing deferral), the comprehension
   question booked into `D`.
9. Negative controls, each run and reverted: the old digests (2 tests red); conditions 2–6
   removed in turn (condition 6 by three mutants — written-twice, written-parameter,
   written-after), each matching test red, condition 3 also red on the real lists' bits test;
   wrong values in the locals check, the bits oracle (`x + 1`) and the size ceiling (100
   bytes), each red; the proof driver's comparison sabotaged (`wasm(x) + 1`) — differences
   reported with the offending bit patterns — then clean.
10. The sample, on the final `src/wasm.ts`, Node 22.23.5 (nvm), 6 workers: **0 differences**
    on 100,139,008 inputs per function (33,554,432 specials + 66,584,576 strided — the
    predicted count exactly), 0.16 h. The result file replaced it. A first launch was killed
    by a 10-minute shell timeout one slice short and restarted whole.
11. Verification stage (METHODOLOGY §1→§7, rows first): the traceability table maps every plan
    Requirement to rows; the §3 matrix walk per surface; no new scenario (all three rows are
    `n/a`); no new gap; D24 filed; owner question 17 filed; the controls recorded in the
    derivation note. Final gate green. `implemented` (T7). T8/T9 wait on the owner.

## 4. What The Owner Changed Manually

None. The tree at the start held only the plan's own planning documents (the RFC, the queue,
two memory logs), outside the write-set, unchanged by this build.

## 5. The Correct Understanding

The rewrite belongs in the encoder and nowhere else: with `stackify` inside `encodeMath`, the
existing tests compare the module's rewritten code against the interpreter's unchanged list,
so a fault in the rewrite shows as a bit difference. The rule is exactly the RFC's six
conditions; the second prototype's algorithm (pre-order scan for condition 4, pending map,
per-arm write scopes) reproduces the prototype's byte counts to the byte. A negative control
must remove ONE condition: a test list that a second condition also refuses proves nothing
(see §6).

## 6. Miscommunication

One test-design fault, caught and repaired before the gate: the first condition-5 test's
expression read the arm's written local through the arm's final `local.get`, so condition 6
refused the same move — removing condition 5 alone kept the test green. The arm now leaves a
value that does not read the written local, so condition 5 is the only refusal. The process
slip: the first condition-4 revert (a perl substitution) silently missed a space before the
semicolon and left the mutant in place; caught by the still-red test and re-applied with an
exact edit.

## 7. Next Steps

- Wait for T8/T9: the owner reviews, answers the one question in `D`, approves.
- Owner question 17 (CASES): reword the four stale doc lines (`README.md`, `docs/07-testing.md`,
  `docs/06-runtime.md`, `docs/04-bytecode.md`'s `Pow` row) to match the amended §10.
- D24 (the proof driver's Node requirement): repair when a plan takes it — workers that resolve
  under any Node ≥ 22, or module bytes passed in.
- Keep `src/wasm.ts` and `src/math.ts` unchanged after the sample: the result file describes
  the module that ships.

## 8. What Worked

- Deciding conditions 1–4 on the original list, before the walk, exactly as the RFC's
  Architecture states: no end-of-arm restores, and the walk stays one forward pass.
- Running each negative control against the whole `wasm: stackify` block, not just the one
  test: condition 3's mutant also reddened the real-lists bits test, which is evidence the
  condition is load-bearing on the real code.
- Re-measuring the module sizes immediately after the rewrite, before writing the size test:
  the numbers matched the prototype to the byte, so the ceilings could be pinned with their
  margins.
- The environment probes before the 12-minute run: the first launch's 10-minute timeout killed
  the run one slice short; the restarted run (25-minute timeout) completed cleanly.

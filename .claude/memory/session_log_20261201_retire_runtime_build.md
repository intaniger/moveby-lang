---
name: session-log-20261201-retire-runtime-build
description: R8 executive order, one run — retire-runtime built through 10 phases and the METHODOLOGY verification stage; implemented (T7), ten comprehension questions in D, nothing committed
metadata:
  type: project
---

# Session log — 2026-12-01 — `retire-runtime` built

## 1. Initial Prompt

> **TAKE-OFF CLEARANCE + EXECUTIVE ORDER (@CLAUDE.md §4.3 R8):** build [retire-runtime.md](.claude/tasks/retire-runtime.md) Do EVERY phase in one continuous run. Then do the VERIFICATION STAGE. Only then is the work done.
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

## 2. What The Agent Understood

Build the ten phases of `retire-runtime.md` without pausing for comprehension, with `npm run check`
green at each boundary, then walk the METHODOLOGY. `.claude/FOUNDATIONS.md` does not exist, so no
card applied. The RFC was written at `7ae59ae`; `modules` (`0834744`) landed after it and added the
`computed` kind argument, a field the RFC never named. The agent judged that this was not a design
flaw: OQ7 (a) already rules "check the fields the Rust verifier never had", and the three rules map
onto existing codes. A probe showed the compiler refuses a `with` value that reads a dynamic input,
so no rule refuses compiler output. The rules went into the RFC before phase 1, flagged for the
owner. The DONE line's differential command no longer applies once phase 8 deletes the script.

## 3. What The Agent Did

- Pre-flight: OQ = ∅; no plan mid-phase. Baseline gate green on Node 22.23 (21.6 s). The default
  `node` is 18.17.1; every npm call put v22.23.5 first on `PATH`.
- Ph1: `src/verify.ts` (operands, Proof A; a `Record` over `Op` names plus `never` arms),
  `test/corpus.ts` (every example and every `Given the program:` from a Cucumber dry run, with the
  `e2e/files/` resolver, size asserted), `tsc --noEmit` into `check`.
- Ph2: Proof B by an explicit-stack walk; output and block tables; `VERIFY_CODES`.
- Ph3: the field rules, the verifier's own read-set walk, the `computed` rules.
- Ph4: `moduleLimits` in `toWasm` (params, locals before encoding; body bytes before the
  sections); a new sentence for a module refusal; `wasm-limits.feature`. D19 repaired.
- Ph5: `verify` first in `toWasm`, `init`, `evaluate`; `VerifyError`; `bad_branch_shape`; the
  four tests the RFC named changed; a mutation sweep.
- Ph6: `EvaluateError.code = 'input_too_short'`, exported; a new sentence; IN-22.
- Ph7: the 55-row test map; BR-06; five verifier facts given vitest tests.
- Ph8: `git rm` of `runtime/` and `scripts/differential.mjs`; `package.json`, `.gitignore`; comments
  in `src`, `test`, `e2e` (CASES.md history notes say "the retired crate"); D1 and OQ5 closed.
- Ph9: `CLAUDE.md` §10, five plans, two board write-sets, two memory leaves.
- Ph10: handbook Parts 1–9 and both READMEs; also `guide/` (not in the RFC list).
- Verification: VER-01..11, HARN-22/23, owner question 20, the order-of-refusals test, VER-11
  (first `draw` of a many-leaf module) measured.
- Each new check failed once under a deliberate fault, then was restored. The list is in
  CASES.md, "How the verifier rows were derived".

## 4. What The Owner Changed Manually

None during the session.

## 5. The Correct Understanding

The build matched the RFC except where the build notes say otherwise (RFC Status, "Where the build
left the plan"). The verifier is the only thing between a `Bytecode` object and the paths; its
rules must accept every program the compiler writes (the corpus test enforces it) and refuse each
hand-built fault with its own code.

## 6. Miscommunication

None with the owner. Two agent slips, both caught and repaired in the session: a board note gave a
gate time before the time was read (corrected to the measured 20.8 s), and `git stash` (used to
time a test at `HEAD`) briefly restored `runtime/`, so editor tooling built `runtime/target/`
(deleted). Do not stash a tree with staged deletions to compare timings: use a worktree.

## 7. Next Steps

1. Answer the ten comprehension questions in the board's `D` for `retire-runtime` (`.claude/tasks/_index.md`).
2. Rule on CASES.md owner question 20: keep or remove the `computed` rules and `bad_input_path` (`src/verify.ts`, `checkFields`).
3. Open review (T8) when the owner asks, then T9.
4. Commit by feature when the owner orders it: verifier, guards, limits, `input_too_short`, deletion, docs (`feedback_commit_by_feature.md`).
5. Decide whether VER-11 (first `draw` of a large module) needs a plan (`e2e/CASES.md`).

## 8. What Worked

- Taking the corpus from Cucumber's own dry run, with the scenario resolver, and asserting its
  size: the verifier was proven against every compiled scenario program, many-file ones included.
- A boundary pair for each limit that loads a module at the limit and refuses one past it, with
  the limit raised as the negative control (the engine's own error confirmed the number).
- Two controls for the mutation sweep: one that a redundant rule hid, one that showed the sweep
  can fail.

Related: [[session-log-20261201-retire-runtime-plan]] · [[feedback-keep-the-guard-when-deleting]] · [[feedback-commit-by-feature]]

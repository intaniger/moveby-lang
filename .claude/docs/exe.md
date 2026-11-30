**TAKE-OFF CLEARANCE + EXECUTIVE ORDER (@CLAUDE.md §4.3 R8):** build @.claude/tasks/<RFC>.md. Do EVERY phase in one continuous run. Then do the VERIFICATION STAGE. Only then is the work done.

# NOTAM (YOU)

Keep these in mind the whole time: @PRINCIPLES.md · @CLAUDE.md §10 (commitments, craft rules) · the @.claude/FOUNDATIONS.md cards the RFC cites.

# PRE-FLIGHT (if any check fails, STOP and report)

- The RFC's Open Questions say _None_ (R8.1). If not, STOP. Never pick an option yourself.
- The RFC's board row has no live write-set collision. Set it to `in-progress:1`.

# T5 WAIVER (comprehension only; §4.3 R3 + R8)

- Standing deferral: do NOT pause for comp ✓. At each phase boundary, still WRITE the ≤3-line question into the board debt D. Never answer it yourself.
- test ✓ is NEVER waived. `npm run check` must be green before every `verified:N`. If it is red, loop on T5' and fix it. Never skip it.
- If you find a design flaw, STOP. Move the RFC back to `proposed` (T10) and report. Do not build around the flaw.
- In every other case, do NOT stop and ask until the last phase AND the verification stage are done.

# VERIFICATION STAGE (after phase K, before `implemented`)

Follow @e2e/METHODOLOGY.md §1→§7 in order. Use ONLY the sentences in @e2e/VOCABULARY.md.

1. Map each RFC requirement to `e2e/CASES.md` rows FIRST. For a new language form, follow §3.12. Walk the §3 matrix for every surface the RFC touched.
2. Write one scenario per row, tagged with the row id. Apply the §4 rules: vary one thing from a working baseline, put a positive control beside each refusal, put a presence beside each absence, and use `is` unless a transcendental justifies `is about`.
3. Take each expected value from a §1 source, NEVER from today's output. If no source settles a value, write a gap row or an owner question, not a scenario.
4. If the vocabulary cannot express a case, write an `n/a` row that names the test that owns it. Do NOT add a sentence for one case.
5. Make each new check fail once with a wrong value, then restore the right value.
6. For a defect outside the RFC, follow §5: a board id, a `@bug` scenario and a `Fails with:` line. Do not repair it here.
7. Close the catalogue (§7): coverage, traceability, gaps P1–P3, defects, disagreements, and the negative controls you ran.

# DONE =

- These pass: `npm run cases:check` ✓ · `npm run test:expected-failures` ✓ · `npm run check` ✓. If you touched R/V/E, also run `npm run build && node scripts/differential.mjs && npm run test:runtime`.
- The board says `implemented`, and D lists every deferred question. Do NOT open review (T8).
- The RFC has one consolidated status section (§7.1). A session log and its `MEMORY.md` line are written.
- Report: each phase, each command with its result, the new CASES rows and scenarios, the defects filed, and D.

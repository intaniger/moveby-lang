# Session log — 2026-11-30 — interpolate build

## 1. Initial Prompt

> You're now got a **TAKE OFF CLEARANCE with an EXECUTIVE ORDER to starts your works on
> [interpolate.md](.claude/tasks/interpolate.md) EVERY Phases CONTINUOUSLY WITHOUT T5 gates
> interruption.**
>
> Keep PRINCIPLES, DO AND DON'T, FOUNDATION in mind while implementing: @PRINCIPLES.md
>
> You're authorized and ORDERED to COMPLETE IMPLEMENTATION of an RFC without T5 LAYOVER (PAUSE).
> [...] You MUST CONTINUE IMPLEMENTS each increment and each sub-task WITHOUT STOP AND ASK until
> an EVERY PHASES IS IMPLEMENTED, GATED (TEST), and DONE.

## 2. What The Agent Understood

An R8 executive order: T3 and T4 at once, a standing deferral of the comprehension gate, test
gate still binding. No commit was ordered. `FOUNDATION` names no file in this repo; the Do and
Don't lists are inside `PRINCIPLES.md`.

## 3. What The Agent Did

- Board `proposed → in-progress:1 → … → implemented`; waived the agent's own dep on
  `state-to-outputs` `approved`; three comprehension questions booked into `D`.
- Phase 1: `Interpolate` grammar rule, linear lowering on six fresh frame slots, example, tests,
  `INT-01..09`, `EX-06`.
- Phase 2: `[curve]`, `SPRINGS` table beside `BUILTINS`, one `$spring_<curve>` helper per curve
  used, own-key lookup, `INT-10..16`.
- Phase 3: handbook section and precedence row, README, grammar header, docs test, handbook line
  citations recomputed from rule names.
- Applied `e2e/METHODOLOGY.md` (appeared mid-build): `INT-17..26`, good twin before each new
  refusal, size probe (nesting 40 deep parses in ~30 ms).
- Negative controls, each failed then reverted: `u < 1` → `u <= 1`; `wobbly` stretch 2.154 → 2.0;
  every occurrence on slot 0. The first slot-sharing fault passed the whole e2e suite, because the
  nesting cases used the same values inside and outside. Cases sharpened in both suites.
- Traceability to the plan's requirements: parses everywhere → INT-05/06/08; exact ends →
  INT-01/11; `a == b` → INT-03; closed form → INT-10/12; 0.01% before `b` → INT-24; nesting →
  INT-07; unknown curve → INT-14; curve name free → INT-15; runtime unchanged → empty
  `git diff runtime/src`; one helper per curve → vitest; differential → `examples/interpolate.moveby`.

- Phase trees, each gated in a clean export, held by no ref: ph1 `4ad98e05b224cbd2252408b86d4c33db9402724d`, ph2 `9fe5c19351d735751a6ddf9c4b1e2279ed3dd62c`,
  ph3 `6b2b510ee426e84637cd0ecb98508667f615c646` (ph3 differs from its gated form by one test comment). `ramp`, `projectile` and
  `scene` compile to the same bytecode as at `ecca4c7`.

- On "commit this session's changes": the three phase trees became commits on a new branch
  `interpolate`, laid over `ff003e0` (another writer's commit that landed mid-build) without
  touching its two files.

## 4. What The Owner Changed Manually

Unknown. During the build, `e2e/METHODOLOGY.md` appeared and one line changed in
`feedback_tests_from_a_case_catalogue.md`. The agent did not write either and did not touch them.

## 5. The Correct Understanding

- `interpolate x: a..b -> c..d [curve]` is built as the RFC `interpolate` states; its Status
  section lists the divergences.
- Expected spring values come from the closed form worked outside the compiler.
- A new nesting case must give the inner form different values from the outer one, or shared
  slots pass unseen.

## 6. Miscommunication

None.

## 7. Next Steps

1. Ask the owner to rule `INT-04` (`NaN` input) → `e2e/CASES.md`, `src/compile.ts`.
2. Merge branch `interpolate` (`b9e6231` `55af18c` `5d141be`) into `main` when the owner says; it is not pushed.
3. Wait for T8/T9 of `interpolate`; the three questions in `D` come first.
4. Decide whether the compiler should report the frame and call-depth ceilings (`INT-26`).

## 8. What Worked

- Recording each phase as a git tree through a temporary index: per-phase commits stay possible
  without committing, and each tree was gated in a clean export.
- Deliberate-fault runs after an all-green suite.

---
name: session-log-20261130-fold-build
description: RFC `fold` built in one run on the owner's executive order — five phases plus the verification stage, `implemented`, nothing committed; stage 5b in `src/fold.ts`; twelve negative controls; one defect in the agent's own analysis caught before any gate; GAP-06 filed
metadata:
  type: project
---

# Session log 2026-11-30 — fold build

## 1. Initial Prompt

The picks, then the executive order:

> fold picks
> OQ1 (scope): (a) the exact set
> OQ2 (transcendentals): (b) arithmetic only
> OQ3 (the rule): (a) exact only

> **TAKE-OFF CLEARANCE + EXECUTIVE ORDER (@CLAUDE.md §4.3 R8):** build
> [fold.md](.claude/tasks/fold.md) Do EVERY phase in one continuous run. Then do the
> VERIFICATION STAGE. Only then is the work done.
>
> # NOTAM (YOU)
>
> Keep these in mind the whole time: @PRINCIPLES.md · @CLAUDE.md §10 (commitments, craft rules) ·
> the @.claude/FOUNDATIONS.md cards the RFC cites.
>
> # PRE-FLIGHT (if any check fails, STOP and report)
>
> - The RFC's Open Questions say *None* (R8.1). If not, STOP. Never pick an option yourself.
> - The RFC's board row has no live write-set collision. Set it to `in-progress:1`.
>
> # T5 WAIVER (comprehension only; §4.3 R3 + R8)
>
> - Standing deferral: do NOT pause for comp ✓. At each phase boundary, still WRITE the ≤3-line
>   question into the board debt D. Never answer it yourself.
> - test ✓ is NEVER waived. `npm run check` must be green before every `verified:N`. If it is red,
>   loop on T5' and fix it. Never skip it.
> - If you find a design flaw, STOP. Move the RFC back to `proposed` (T10) and report. Do not
>   build around the flaw.
> - In every other case, do NOT stop and ask until the last phase AND the verification stage are
>   done.
>
> # VERIFICATION STAGE (after phase K, before `implemented`)
>
> Follow @e2e/METHODOLOGY.md §1→§7 in order. Use ONLY the sentences in @e2e/VOCABULARY.md.
>
> 1. Map each RFC requirement to `e2e/CASES.md` rows FIRST. For a new language form, follow §3.12.
>    Walk the §3 matrix for every surface the RFC touched.
> 2. Write one scenario per row, tagged with the row id. Apply the §4 rules: vary one thing from a
>    working baseline, put a positive control beside each refusal, put a presence beside each
>    absence, and use `is` unless a transcendental justifies `is about`.
> 3. Take each expected value from a §1 source, NEVER from today's output. If no source settles a
>    value, write a gap row or an owner question, not a scenario.
> 4. If the vocabulary cannot express a case, write an `n/a` row that names the test that owns it.
>    Do NOT add a sentence for one case.
> 5. Make each new check fail once with a wrong value, then restore the right value.
> 6. For a defect outside the RFC, follow §5: a board id, a `@bug` scenario and a `Fails with:`
>    line. Do not repair it here.
> 7. Close the catalogue (§7): coverage, traceability, gaps P1–P3, defects, disagreements, and
>    the negative controls you ran.
>
> # DONE =
>
> - These pass: `npm run cases:check` ✓ · `npm run test:expected-failures` ✓ · `npm run check` ✓.
>   If you touched R/V/E, also run `npm run build && node scripts/differential.mjs && npm run
>   test:runtime`.
> - The board says `implemented`, and D lists every deferred question. Do NOT open review (T8).
> - The RFC has one consolidated status section (§7.1). A session log and its `MEMORY.md` line
>   are written.
> - Report: each phase, each command with its result, the new CASES rows and scenarios, the
>   defects filed, and D.

## 2. What The Agent Understood

A build under R8: the plan is approved, every phase runs on the test gate alone, each
comprehension question is booked into the debt `D`, and the verification stage closes the
catalogue before `implemented`. The picks had one consequence to carry through the whole build:
`sin`, `cos`, `sqrt`, `exp` and `^` are never folded, so `2 ^ 10` stays an instruction and a
constant spring `interpolate` keeps its call.

## 3. What The Agent Did

- Pre-flight at 22:28. OQ = ∅. No live collision: `leaf-memo` had reached `implemented` and was
  committed (`b594a19`) while the agent read the tree; `vscode-extension` was `implemented`; the
  newest source write was `CLAUDE.md` at 22:27:42, one line. `.claude/FOUNDATIONS.md` does not
  exist, so the NOTAM's cards are none. Baseline `npm run check` on Node 22.18.0 through the mise
  shim: green, 213 TS + 1468 scenarios.
- **Phase 1.** `src/fold.ts`: the analysis (a value is a known `f32` or unknown; one walk fills
  every join because every jump goes forward) and the synthesis (rules 1, 2, 3, 7, 8; a `Call`
  copied), a table of 19 operations typed `Record<FoldOp, …>` so a name without an entry does not
  compile. Stage 5b in `compile`; `compile(ast, { fold })`; `export type Nullary`. Commitment 7
  and surface `C` in `CLAUDE.md`. Five tests that pin what emit does moved to the unfolded build.
  12 tests; rows `FOLD-01`–`06`.
- **Phase 2.** Rules 4, 5, 6. The analysis became condition-sensitive, which the plan had put on
  the synthesis: Proof A rejects an instruction that nothing reaches, so the analysis must not
  reach a dead arm. `compact` drops a jump that lands on itself. 11 tests; rows `FOLD-07`–`10`.
- **Phase 3.** Rule 9: a callee runs through the analysis with its arguments in its frame, on the
  code as emit wrote it; one result per callee and per argument values. A smoke run showed that
  no call folded: `result` began as `UNKNOWN`, which also meant "no `Ret` reached yet". Fixed
  before any gate. Five emit-shape tests moved to the unfolded build. 13 tests; rows `FOLD-11`–`14`.
- **Phase 4.** The five identities: three where the constant is the pending right operand, `1 * x`
  by a one-instruction look-ahead, `-(-x)` by a peephole. The Rust measurement with rustc 1.94.1
  in the temp dir: 1,000,016 values, 0 mismatches for the five. 6 tests; rows `FOLD-15`–`17`.
- **Phase 5.** A function that no root reaches leaves the layout; `Call` placeholders are numbered
  again on copies. The handbook: `docs/03-compiler.md`, `docs/09-roadmap.md`, `README.md`, the
  `src/index.ts` header, and the commitment-7 lines of `leaf-memo.md` and `wasm-backend.md`.
  7 tests.
- **Verification stage.** The §3 matrix over "a constant in each construct": rows `FOLD-18`–`35`,
  `n/a` rows `FOLD-36`–`43`, one new gap `GAP-06`, twelve negative controls (NC1–NC12), four
  test-design findings, all in `e2e/CASES.md` under "How the Constant-folding rows were derived".
- Every phase: vitest `-t "fold:"`, the differential regenerated and run, the grid script (the
  differential's own samples from both compilers), then `npm run check`. The counts are on the
  board.
- Wrote the status section at the top of `fold.md` (§7.1), the board notes, and this log.
  Nothing committed.

The grid script, `fold-diffcheck.mts`, in full (run with `npx tsx` from the repo):

```ts
import { compileSource, parse, compile, init } from '<repo>/src/index.js';
import { readdirSync, readFileSync } from 'node:fs';
const SAMPLES = 400;
const RANGES = { 'ramp.moveby': [0, 800], 'projectile.moveby': [0, 6], 'scene.moveby': [0, 10],
  'interpolate.moveby': [0, 60], 'oscillate.moveby': [-10, 10], 'delta.moveby': [0, 6] };
let cells = 0, mismatches = 0;
for (const file of readdirSync('<repo>/examples').filter((f) => f.endsWith('.moveby')).sort()) {
  const source = readFileSync('<repo>/examples/' + file, 'utf8');
  const on = (await compileSource(source, `file:///${file}`)).bytecode;
  const off = compile((await parse(source, `file:///${file}`)).ast, { fold: false }).bytecode;
  const labels = on.outputs.flatMap((o) => (o.type === 'field' ? [o.name] : o.properties.map((p) => `${o.name}.${p.name}`)));
  const read = (frame, label) => { const [o, p] = label.includes('.') ? label.split('.') : [label, undefined]; return p === undefined ? frame[o] : frame[o][p]; };
  const [lo, hi] = RANGES[file] ?? [0, 1];
  const a = init(on, {}), b = init(off, {});
  for (let i = 0; i <= SAMPLES; i++) {
    const s = Math.fround(lo + ((hi - lo) * i) / SAMPLES);
    const fa = a.draw([s]), fb = b.draw([s]);
    for (const label of labels) {
      cells++;
      const x = read(fa, label), y = read(fb, label);
      if (!(Number.isNaN(x) && Number.isNaN(y)) && !Object.is(x, y)) mismatches++;
    }
  }
}
console.log('cells', cells, 'mismatches', mismatches);
```

## 4. What The Owner Changed Manually

None. The owner's one input in the session was the picks and the order.

## 5. The Correct Understanding

The fold is exact by construction: a constant is what `src/evaluate.ts` gives for the same bits,
computed instruction by instruction. Everything else follows from that rule and the three
pickings. Three facts the next agent should hold:

- The analysis must be condition-sensitive. A dead arm has to be unreachable in the analysis, or
  the synthesis cannot drop it without Proof A rejecting the code.
- A known value can stay virtual only while it is the top run of the stack and nothing unknown
  is pushed above it. Rule 1 (flush before an unknown push) and rule 7 (flush at a join of two
  paths) are what keep the real stack heights equal on every path.
- The generated differential is not in version control. "The committed values" is not a check;
  compare the two compilers on the grid.

The examples shrink little (interpolate 205 → 131, oscillate 50 → 48, four unchanged) because
their authors wrote few literal constants. The fold pays where constants are: `interpolate
5: 0..10 -> 0..100` is 56 → 2 instructions.

## 6. Miscommunication

None with the owner. The plan's own errors, found by the build and written into the RFC's status
section: a requirement no exact fold can meet (each example shorter), a check git cannot answer
(the committed sample values), an arithmetic slip (`Push 6`), and the phase that owns the
condition-sensitive step.

## 7. Next Steps

- Wait for the owner's T8, then T9. Five questions are in the debt `D` on the board. The plan
  cannot reach `approved` until the owner answers them.
- Commit by plan when the owner orders it. The work is uncommitted on top of `b594a19`; the
  `vscode-extension` files are uncommitted in the same tree (`editors/`, `test/editor.test.ts`).
- Read `GAP-06` on the board before adding a row to `e2e/CASES.md`: its id must be `XX-99`, or
  `cases:check` skips it in silence.
- `docs/03-compiler.md` still describes the old entry form (`let main`, "main first") in §08 and
  the link figure, and `docs/04-bytecode.md` has a `main`/`double` listing. Pre-existing; this
  build did not touch it. A small docs plan can retire it.
- `docs/07-testing.md` may want the fold's two sweeps (the both-paths test, the grid script) in
  its map of what each suite protects.

## 8. What Worked

- A smoke script in the temp dir before the tests of each phase. It found the `result` sentinel
  defect in phase 3 and showed every listing before a test pinned it.
- The test-only `fold: false` switch. Thirteen tests that pin what emit or link does kept their
  original assertion on the unfolded build and gained the folded result beside them, so none of
  them lost what it was written to prove.
- Running the negative controls against a saved copy of the stage, and comparing the file back
  afterwards. NC10 passed at first, which showed that `1 / x` had no test: a presence beside an
  absence, found the way the methodology says it is found.
- Keeping the Rust measurement and the grid script out of the repo. They are recorded on the
  board and in this log, and nothing in the tree needs them to run again.

Related: [[session-log-20261130-fold-plan]], [[project-constant-folding-ordered]],
[[feedback-commit-by-feature]], [[feedback-tests-from-a-case-catalogue]]

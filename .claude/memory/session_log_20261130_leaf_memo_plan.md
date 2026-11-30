---
name: session-log-20261130-leaf-memo-plan
description: RFC leaf-memo written; wasm-backend revised in place with the leaf-memo skip as its ph7; two decision pages; owner answered leaf-memo OQ1–7 in two pasted pick lists, folded (OQ = ∅; executive order 2026-11-30 stopped at the pre-flight on the live `delta` collision; wasm-backend OQ1–3 open)
metadata:
  type: project
---

# Session log 2026-11-30 — leaf-memo plan

## 1. Initial Prompt

> I want to changes the runtime paradigm from combining all fields evaluation together, in
> sequential. To divides each field's bytecode (or machine). The objective of this question is
> that I want to add an internal functional dependencies analysis, i.e. each field depends on
> which state? So that an evaluation can be skipped if there is no dependencies changes.
>
> Same concept to https://react.dev/reference/react/useMemo

Second prompt, same session:

> What is wasm-backend.md ? Is it a task to compile `moveby` program to `.wasm`?

Third prompt:

> Update the wasm-backend.md plan, and is it possible to includes leaf-memo.md in compiled wasm at
> the same time?

Fourth and fifth prompts (the second one names `leaf-memo.md`):

> Please generates an artifacts stating what wasm-backend.md task is, an overview, etc.
> Especially Open Questions.
>
> Follows precedent artifact format: [File: Moveby Decision Queue (1).md]

Sixth prompt, the picks pasted from the leaf-memo page:

> leaf-memo picks
> OQ1 (the split): (a) logical
> OQ5 (static read-set): (a) static
> OQ2 (always on): (a) always on
> OQ3 (Rust): (b) Verified::reads
> OQ4 (observe a skip): (b) public stats

Seventh prompt. The provider stopped on its spend limit, and the thread moved to another
harness:

> Continue where you left off.

Eighth prompt, the picks of the second round:

> leaf-memo picks
> OQ6 (what stats() reports): (a)
> OQ7 (e2e rows for stats()): (a)

Ninth prompt, the executive order:

> **TAKE-OFF CLEARANCE + EXECUTIVE ORDER (@CLAUDE.md §4.3 R8):** build
> [leaf-memo.md](.claude/tasks/leaf-memo.md) Do EVERY phase in one continuous run. Then do the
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
> - The RFC has one consolidated status section (§7.1). A session log and its `MEMORY.md` line are
>   written.
> - Report: each phase, each command with its result, the new CASES rows and scenarios, the
>   defects filed, and D.

## 2. What The Agent Understood

A feature (behaviour change across `C` and `F`), so a plan comes first (§3.1). The owner
believes all fields run as one sequential program. The tree already has one leaf function per
output, and the Rust API already runs one output per call. Only TS `evaluate` loops. So the
real work is a read-set per leaf plus a cross-frame cache.

## 3. What The Agent Did

- Read `op.rs`, `eval.rs`, `verify.rs`, `compile.ts`, `evaluate.ts`, `index.ts`, the board.
- Ran the gate on Node 22 (mise shim; nvm's default is 18): green, 141 TS, 1338 scenarios,
  39 runtime + 4 differential + 1 doctest. Another writer had the D15 repair uncommitted in
  `src/evaluate.ts`, `test/compile.test.ts`, the board, `e2e/`. Lines moved during the session.
- Fetched the react.dev `useMemo` page: `Object.is` per dependency (Parameters).
- Wrote `.claude/tasks/leaf-memo.md` (`proposed`), board row priority 5. No code.
- Revised `.claude/tasks/wasm-backend.md` in place to Decision H: one fixed memory (`in[]`,
  `out[]`), `$init`, `$fill`, one export per leaf; `$`-prefixed module exports (an output may be
  named `fill`); `pow` ruling in the module; old entry form removed; 7 phases. Phase 7 = the
  leaf-memo skip inside `$fill` (bit compare via `i32.load`, OR chain per leaf from `reads`).
  OQ1 (skip in module / wrapper / not here) and OQ2 (`out[]` as cache or private `cache[]`) open.
  Board row, notes and leaf-memo cross-links updated.

- Published two private decision pages: https://claude.ai/artifact/JVqAoN3uKk9nvX8SsvgUrP
  (wasm-backend) and https://claude.ai/artifact/9KCe4kHyjU5TvgeX8JDdH2 (leaf-memo). The
  leaf-memo page first showed skips after a new `init`; fixed after the picks arrived. Neither
  page was viewed.
- Treated the picks as T1, folded them (T2). OQ3 (b) made ph3 unconditional. OQ4 (b) opened
  OQ6 (what `stats()` reports) and OQ7 (e2e rows), and added `wasm-backend` OQ3. Re-pinned the
  plan's citations to `694b988`: another session was building `delta` in the same tree.
- Continuation in another harness, after the rate limit. The run stopped after the edits and
  before its report. Checked every `file:line` in the plan against `694b988`: all twelve
  resolve. Read the memo write (`src/evaluate.ts:292`–`299`): a top-level `runLeaf` does not
  seed the per-frame memo, so the first `Call` into a leaf enters it. That is the fact behind the
  count unit and `MEMO-11`. Wrote the fold diff for the owner from the `before-fold/` copies.
  Added the `stats()` key to OQ6. Wrote
  [[feedback-open-questions-on-a-decision-page]].
- Treated the second picks as T1, folded them (T2): OQ = ∅. `stats()` returns a fresh record
  keyed by `{path}`, with `runs`, `skips` and `calls` since `init`. The behaviour suite pins them
  through one new sentence, `Then {path} has {int} runs, {int} skips and {int} calls`. Checked
  that `{int}` is a built-in parameter type (`@cucumber/cucumber-expressions` 20.1.0,
  `dist/defineDefaultParameterTypes.js:8`) and that the generator lists only the three custom
  types (`e2e/scripts/vocabulary.mjs:73`–`75`), so the sentence costs exactly one row.
- Found `delta` live in the same tree: `in-progress:2`, its phase 1 put the snapshot step into
  `draw`, uncommitted. Recorded on the board that `leaf-memo` cannot start in this tree.
- Ninth prompt, the executive order. Ran the pre-flight and stopped on it. OQ = ∅ passes. The
  `delta` collision fails: `delta` is `in-progress:3` in this tree and wrote `runtime/src/lib.rs`
  at 21:13 (the agent's clock read 21:14). No state change and no code. Recorded the stop on the
  board.

## 4. What The Owner Changed Manually

None this session.

## 5. The Correct Understanding

The owner's picks: read-set derived from the linked bytecode (`LoadState` closed over `Call`),
static, one code array, cache in `Instance.draw`, always on, `Object.is` change test (±0 is
observable, D13), `evaluate` stays the stateless oracle, public `Instance.stats()`, Rust
`Verified::reads` with no Rust cache.

The second picks: `stats()` returns a fresh record keyed by `{path}`, with `runs`, `skips` and
`calls` since `init` and no reset. The behaviour suite pins them in rows `MEMO-09`..`11`, through
one new sentence.

## 6. Miscommunication

None. The owner confirmed the logical split (OQ1 a).

## 7. Next Steps

- The executive order is in hand (T3+T4, standing deferral, then the verification stage). Start
  the build only when `delta` reaches a boundary in this tree, or when the owner gives
  `leaf-memo` its own worktree (`.claude/tasks/_index.md`, the `leaf-memo` note).
- Re-run the pre-flight first: read OQ in `.claude/tasks/leaf-memo.md`, then `git status` and
  the `delta` row on the board.
- At the build, settle the test that the `delta` order owes: `changed` comes after the snapshot
  step, and the phase 1 oracle for `examples/delta.moveby` is `evaluate` on the record after
  the step.
- Wait for the owner's answers to `wasm-backend` OQ1–3, and a check of the agent's reading of
  Decision H's "init checks the asset set" (wrapper throws `InitError`).

## 8. What Worked

- A decision page per plan, with lettered options and a copyable answer block. The owner
  answered all five leaf-memo questions in one pasted list
  ([[feedback-open-questions-on-a-decision-page]]).
- Answering "divide each field's bytecode" with what the tree already has (one leaf per output,
  one output per call in Rust), and naming the two missing parts. The owner confirmed the
  logical split (OQ1 a).

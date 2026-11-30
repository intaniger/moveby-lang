---
name: session-log-20261130-leaf-memo-build
description: leaf-memo built in one run on the owner's executive order (R8) — three phases verified on the test gate, the METHODOLOGY walk, implemented (T7); three questions in D, T9 waits; D18 found and closed; seven negative controls
metadata:
  type: project
---

# Session log 2026-11-30 — leaf-memo build

This log supersedes the next steps of [[session-log-20261130-leaf-memo-plan]]. That session
wrote the plan; this one built it.

## 1. Initial Prompt

Tenth prompt of the conversation, the executive order:

> **TAKE-OFF CLEARANCE + EXECUTIVE ORDER (@CLAUDE.md §4.3 R8):** build
> [leaf-memo.md](.claude/tasks/leaf-memo.md) Do EVERY phase in one continuous run. Then do the
> VERIFICATION STAGE. Only then is the work done.
>
> # NOTAM (YOU)
>
> Keep these in mind the whole time: @PRINCIPLES.md · @CLAUDE.md §10 (commitments, craft
> rules) · the @.claude/FOUNDATIONS.md cards the RFC cites.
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
> - test ✓ is NEVER waived. `npm run check` must be green before every `verified:N`. If it is
>   red, loop on T5' and fix it. Never skip it.
> - If you find a design flaw, STOP. Move the RFC back to `proposed` (T10) and report. Do not
>   build around the flaw.
> - In every other case, do NOT stop and ask until the last phase AND the verification stage
>   are done.
>
> # VERIFICATION STAGE (after phase K, before `implemented`)
>
> Follow @e2e/METHODOLOGY.md §1→§7 in order. Use ONLY the sentences in @e2e/VOCABULARY.md.
>
> 1. Map each RFC requirement to `e2e/CASES.md` rows FIRST. For a new language form, follow
>    §3.12. Walk the §3 matrix for every surface the RFC touched.
> 2. Write one scenario per row, tagged with the row id. Apply the §4 rules: vary one thing from
>    a working baseline, put a positive control beside each refusal, put a presence beside each
>    absence, and use `is` unless a transcendental justifies `is about`.
> 3. Take each expected value from a §1 source, NEVER from today's output. If no source settles
>    a value, write a gap row or an owner question, not a scenario.
> 4. If the vocabulary cannot express a case, write an `n/a` row that names the test that owns
>    it. Do NOT add a sentence for one case.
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

Eleventh prompt, after the pre-flight stopped on the live `delta` collision:

> `delta` is implemented, go.

## 2. What The Agent Understood

An R8 executive order. The pre-flight is the owner's own stop condition, so a failed check is a
stop even inside an order that says "do not stop". The first run of the order found `delta`
mid-phase in the same tree, on every surface `leaf-memo` writes, and stopped. The owner then
said `delta` is implemented: `leaf-memo` lands second, on top of it, in the same tree.

The standing deferral moves the comprehension gate into the board's debt `D`. The test gate
stays: `npm run check` at every boundary. The verification stage is `e2e/METHODOLOGY.md` §1→§7
after the last phase and before `implemented`. No commit is ordered.

Node 22 through the mise shim, as every earlier gate ran: `~/.local/share/mise/shims/npm`.

## 3. What The Agent Did

- Pre-flight, first run (21:14): OQ = ∅ passed. The collision failed: `delta` was
  `in-progress:3` and had written `runtime/src/lib.rs` at 21:13. Stopped. No state, no code.
  Recorded the stop on the board, in the plan log and in `MEMORY.md`.
- Pre-flight, second run (21:45): `delta` is `implemented`, nobody writing. Took a baseline
  gate before the first edit, in the background: green, 182 TS + 1444 scenarios + 29 expected
  failures + 52 runtime + 6 differential + 1 doctest. `proposed → in-progress:1`.
- Phase 1: `readSets` after link in `src/compile.ts`, and `reads` on every field and property
  leaf. In `src/evaluate.ts`: the cache in `Instance.draw` (`last`, one stored value per leaf,
  `Object.is` per slot of the read-set, built after the step), `runFrame` shared with
  `evaluate`, `LeafCounts`, public `stats()` (`LeafStats`, `Stats`, exported from
  `src/index.ts`). A probe found D18 before `draw` was written. The step sentence got Cucumber's
  optional plural. `memo.feature` `MEMO-01`..`10`, the catalogue section, `npm run vocabulary`.
  Gate green: 199 TS + 1454 scenarios + 14 registrations + 312 rows + 29 + 52 + 6 + 1.
- Phase 2: the seed of unchanged leaves into the frame's memo. `docs/06` §10, the read-set
  paragraph in `docs/04` §01, and `CLAUDE.md` §10's sentence of state. `MEMO-11`. Gate green:
  202 TS + 1455 + 14 + 313 + 29 + 52 + 6 + 1.
- Phase 3: `SlotSet` and `Verified::reads` in `runtime/src/eval.rs`, an iterative walk on two
  fixed `[u64; 4]` sets; the match names every `Op` variant. `scripts/differential.mjs` emits a
  `reads_<example>` test per example through one `rustProgram` builder. Regenerated: 0 lines
  removed, 543 added. `langium:generate` left `src/generated` byte-identical. Gate green:
  202 + 1455 + 14 + 313 + 29 + 55 runtime + 12 differential + 1.
- Verification stage: the map of Requirements to rows; `MEMO-12`..`24`; `HARN-20`; `NA-12`..`17`;
  owner question 9; the traceability table; seven negative controls, each red and reverted,
  with hashes taken before and after.
- Documents: the RFC's status section, its text corrected in place (sentence, "as today", the
  comprehension topic, `readSets`), its citations re-pinned to the working tree on `1e4d698`,
  its Requirements ticked. The board at every transition. This log.
- Mistakes of the agent's own, each caught inside the session:
  - An edit dropped the `},` that closes `draw`. Caught on the next read; repaired before any
    run.
  - Six edits went out without `path`, one with `oldString` and `newString` swapped, and four
    with an indentation that did not match. None applied; all redone.
  - `HARN-20` first held the pattern's spelling, `run(s)`, as step text. The harness script
    refused it as undefined.
  - `MEMO-19` and `MEMO-23` had wrong expected values. Both were re-derived from the rules.
  - Two claims in the plan were wrong, and the controls showed it: that a `delta` leaf reads
    only its snapshot slot, and that `MEMO-07` goes stale on a fall-through-only walk.
- Seen in the tree, not caused by this build: the owner committed `delta` as `1e4d698` at
  21:45:15, one minute after the baseline began. Another session wrote a `fold` plan between
  22:09 and 22:12 (`.claude/` and `experiments/`), `proposed`, its row waiting on this plan.

## 4. What The Owner Changed Manually

No edit to this build's files. Two actions in the tree:

- Committed `delta` as `1e4d698` at 21:45:15, while the baseline gate ran. From then on this
  plan's work sat on a commit of its own base.
- Started the `fold` session in the same tree at 22:09. It wrote `.claude/tasks/fold.md`, two
  memory files, two lines of `MEMORY.md` and its board row, and `experiments/beats-corpus/`.
  It touched no gated file.

## 5. The Correct Understanding

What the tree does now, for an agent who comes to it fresh:

- `Bytecode.outputs[*].reads` (fields) and `outputs[*].properties[*].reads` hold the read-set:
  every input slot the leaf can read, ascending, each once. `readSets` in `src/compile.ts`
  derives it from the linked code, one memoized walk over `LoadState` and `Call`.
- `Instance.draw` keeps `last` (its own record, never the host's array), one stored value per
  leaf, and three counters per leaf. A leaf runs on the first frame, or when a slot of its
  read-set differs from the frame before under `Object.is`. Otherwise the frame takes the
  stored value. Before the frame runs, each unchanged leaf's stored value goes into the frame's
  memo, so a reader's `Call` costs one read.
- `changed` is built after the snapshot step. This is load-bearing after `reset()` only.
- A short record is refused before the step, before any count or store (D18).
- `evaluate` is stateless and shares `runFrame` with `draw`. It is the oracle: the vitest sweep
  draws 200 seeded frames of every example and compares each with a fresh `evaluate`. For
  `delta.moveby` the oracle's record is stepped outside `draw`, from the rule in `docs/06` §09.
- `stats()` is keyed by leaf path, own keys (`constructor` and `__proto__` included). `runs +
  skips` is the frames. `runs + calls` is the number of times the leaf's code ran. A `delta`
  block's condition enters a leaf it reads once per frame, and that counts in `calls`
  (`MEMO-23`, owner question 9).
- The sentence is `Then {path} has {int} run(s), {int} skip(s) and {int} call(s)`. A feature
  file writes `1 run` or `2 runs`. It never writes `run(s)`.
- `Verified::reads(output)` in the Rust runtime gives the same set as a `SlotSet`. The
  differential's `reads_<example>` tests hold the two derivations together.
- Where tests live: behaviour in `e2e/features/memo.feature` (`MEMO-01`..`24`); the harness
  proof in `HARN-20`; bytecode shape, host writes into arrays, a sub-`f32` change, an extra
  state value, `reset()`, D18 and the sweeps in `test/compile.test.ts` (`leaf reads`, `draw
  skips unchanged leaves`, `draw reads stored leaves`); the Rust walk in `runtime/tests/
  runtime.rs` (`mod reads`) and `runtime/tests/differential.rs`.

## 6. Miscommunication

The plan was wrong in four places, and the build found all four. The owner's order was clear.
The fault is the plan's, written before `delta` landed and reasoning about `delta`'s step from
its design instead of its code:

- It said `delta f` makes a leaf read only the snapshot slot. `delta f` is `f` minus the
  snapshot, so the leaf reads `f` too. And a block's condition is folded into every leaf that
  reads its slot. So the step's writes never turn a skip into a run on their own. The order
  rule matters after `reset()`, which the plan predates.
- It asked which frame of `MEMO-07` goes stale on a fall-through-only walk. None does: the
  row's slot sits on that path. `MEMO-24` covers the arm at the jump target.
- Its sentence could not state its own rows ("1 run").
- It said the length check was "first, as today". Today's came after the step, and that let a
  short state through in a `delta` program (D18).

## 7. Next Steps

- Wait for T8 and T9 on `leaf-memo`. The owner answers the three questions in `D` and question
  9 of `e2e/CASES.md` (`calls` and a condition's entry).
- Decide the commit. None was ordered. The work is uncommitted on `1e4d698`: the files in
  `git status`, and `e2e/features/memo.feature`. One commit per phase is the leaf's rule
  ([[feedback-commit-by-feature]]), but the three phases share files, so that needs `git add
  -p` or one commit for the build.
- Expect `fold` to start on this boundary. Its row says it touches `src/compile.ts`, and the
  commitment-7 lines of `leaf-memo.md`.
- Tell the `delta` session, or fix, one stale line: `delta.md`'s status says the tree is
  uncommitted. The owner committed it as `1e4d698`. The board already says so.
- `wasm-backend` phase 7 can now read `Bytecode.outputs[*].reads`. Its OQ1–3 stay open.
- The README's Status counts are stale. Earlier walks recorded the decision to leave them.

## 8. What Worked

- A baseline gate before the first edit, in the background. Every later red was attributable.
- Expected values written before the run, from the rules. Two wrong drafts failed on first run.
- The negative controls, run one at a time with a hash before and after. A control that stayed
  green was the most useful result of the stage: it showed that the test the plan owed cannot
  be a scenario.
- Reading the harness's "did not run as one failed scenario" as a finding about the scenario
  text, not as noise.
- Re-reading the shared board and `MEMORY.md` right before each edit, once another session was
  writing them.
- One `rustProgram` builder in the differential script, with a snapshot of the generated file
  to prove the existing tests stayed byte-identical.

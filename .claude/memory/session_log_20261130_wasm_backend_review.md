---
name: session-log-20261130-wasm-backend-review
description: Reviewed RFC wasm-backend against the tree after mod-pi-tau, delta, leaf-memo and fold ph3 landed; re-pinned citations, dropped stale D8 non-goal, added OQ4–7 (Mod, delta, reset/snapshots, per-frame memo); 2026-12-01 OQ1–20 answered and folded into 9 phases (binary host table, Node-only depth bound, snapshots() by file index on both paths, Manifest.blocks in ph5); compile.ts citations re-pinned; OQ = ∅, T3 waits on the owner.
metadata:
  type: project
---

# Session log — 2026-11-30 — wasm-backend review

## 1. Initial Prompt

> Reviews [wasm-backend.md](.claude/tasks/wasm-backend.md) plan against latest implementation.

Then, after the review:

> Yes update the RFC, you don't have to show me diff

> Update artifact https://claude.ai/artifact/JVqAoN3uKk9nvX8SsvgUrP with latest content and Open Questions as well.

> Could you take [instance-memory.md](.claude/tasks/instance-memory.md) RFC, which designs memory layout optimization, to the [wasm-backend.md](.claude/tasks/wasm-backend.md) as well?

> > sin, cos, exp, pow	host imports from Math
>
> Do we have other options? I want wasm to be standalone executable

> The module has its own math, and it becomes the language's definition. `evaluate` runs the same algorithm in TS

> ALWAYS update the artifact to match the plan (RFC). Don't ask me again.

> Is there anything in [wasm-backend.md](.claude/tasks/wasm-backend.md) that needs something from host and prevent it from being "standalone"?

> Yes, please. Then do a final review on [wasm-backend.md](.claude/tasks/wasm-backend.md) if there any open questions / decisions should be asked. Write it. Also updates an artifact as well. Again, As a senior technical writer who experienced in documenting complex topic to simplified and intuitive please make an artifact contentful for human reading. Concise. Give sufficient context, along with necessary illustration (if needed) and simplified.

## 2. What The Agent Understood

Check every claim and `file:line` in the plan against the current tree (`f485f33` plus the
uncommitted `fold` phase 3). Report what is stale, what is a new fork, and what belongs to
another plan's write-set. Then fold the stale facts and add the forks as Open Questions,
without choosing any option.

## 3. What The Agent Did

- Confirmed `src/wasm.ts` does not exist. Seven commits landed after the plan's baseline
  `68fbc2a`: `mod-pi-tau`, `delta`, `leaf-memo`.
- Measured with a throwaway script (Node 24 via `~/.volta/bin`; PATH Node 18 fails on
  `Object.groupBy`): with the fold on, every function of the six examples keeps the
  `emitBranch` shape, one value per arm, one `Ret`. `delta.moveby`: `W=3 n=1 k=0 blocks=2`.
  `oscillate.moveby` uses `Mod`. Every phase-1 test program folds to `Push, Ret`.
- Edited `.claude/tasks/wasm-backend.md`: status section rewritten; citations re-pinned;
  Context gains the record layout with snapshot slots, the block step, the fold, the D11 memo;
  `Push` written by bits; `Mod` row points to OQ4; the call-path cost stated; phase 1 tests
  compile `{ fold: false }`; phase 6 example test depends on OQ4/OQ5; phase 7 dep marked met;
  D8 and `Mod` Non-goals removed; OQ1(a) cost updated; OQ3(b) notes the `calls` difference;
  new OQ4 (Mod: 5th import / exact in-module / refuse), OQ5 (delta: `$fill` steps / wrapper
  steps / refuse; oracle = fresh `init().draw`), OQ6 (`reset()` + `snapshots()`), OQ7 (per-frame
  memo of zero-argument calls). Recommendations marked, none chosen.
- Left fold-owned lines alone: Constraint 7, the `binaryen` row, the "Optimise" Non-goal
  (fold ph5 write-set).
- Board row and note updated. Status stays `proposed`.
- Republished the decision page (same URL, version 2): review section, OQ3–OQ7 cards (OQ3 had
  been missing from the page), memory map with snapshot slots.
- Took the `instance-memory` layout into `wasm-backend`: no `last[0…W)`; statics never compared;
  snapshot slots are `delta`'s store, change bit set at the rising-edge write; OQ5 (a) keeps only
  `on[]`. Raised OQ8: the exported `$memory` lets a host write `in[]`, so comparing a state slot
  with `in[i]` itself can go stale silently — (a) as `instance-memory`, (b) private `last[0…n)`,
  recommended. Noted that wasm compares post-`f32` bits while TS compares raw host values.
  Updated `instance-memory.md` Non-goal line and both board notes.
- Answered the standalone question with options A–D (imports / own math + tolerance / own math as
  the definition, `evaluate` runs it / both). Owner picked C. Folded it: no imports; new phase 6
  (the algorithm in TS, `src/math.ts`, §10 Numbers rule, docs, moved pins, differential regen);
  old 6→7, 7→8 (cross-refs fixed in board, `instance-memory.md`, `leaf-memo.md`); OQ4 (a) closed,
  (b) recommended; new OQ9 (musl f32 / fdlibm f64 / CORE-MATH) and OQ10 (one source / two
  copies); constraints: no trapping conversions (`trunc_sat`), loops unrolled, licence notice.
- Saved [[feedback-artifact-tracks-plan]]; republished the page (version 4).
- Host-dependency audit: the table (names, order, offsets, `$kind`/`$args`), the wrapper rules,
  a call-order/read-only contract, and engine stack depth. Owner approved adding OQ11/OQ12.
- Final review: new Architecture section "What a host still needs"; host contract into README in
  ph7 (Constraint 8 asked, no phase wrote it); requirements for OQ11/OQ12/contract. New OQ11
  (table in a custom section — reopens owner fork I, found in the redesign doc §7), OQ12 (depth:
  first drafted with Proof B's 16/64 recommended; corrected before reporting — `@LIM-03` pins a
  21-deep chain as legal and D15 declined structural checks, so a high measured bound is
  recommended and 16/64 is the costed alternative), OQ13 (the Decision-H reading, held as fact until now — a
  well-formedness defect), OQ14 (what a leaf export returns once `$fill` keeps state), OQ15
  (math as its own plan `language-math`, recommended). Board note added.
- Rewrote the decision page (version 5): one frame end to end, six settled items, fifteen
  questions in four groups (math · running a frame · skipping · what a host needs), compact
  option lists with cost lines, phase strip, "use every recommendation" button; old `C1` picks
  migrate to OQ13. The one-click button skips OQ9 (one-way door) and OQ11 (reopens fork I);
  lines that assumed OQ13 (a) are now tagged. Page version 6 matches the plan.

- Owner asked "Explain OQ10 more please". Checking the claims first found three errors in my own
  text: OQ10 (a) "cannot differ, by construction" (each op still twice), OQ9 (a) "a bounded loop"
  (`__rem_pio2_large` has a data-dependent `goto recompute`), and no mention that `expf`/`powf`
  need `u64`. Also a silently dropped fork, added as OQ10 (c). Measured drift on a toy kernel.
  Plan, board and page fixed.

- 2026-12-01: owner proposed wasm as the single source of truth for e2e ("อย่าเพิ่งแก้อะไร คุยกันก่อน").
  Discussed only, nothing written: baseline e2e 1503/1503; with sin/cos/exp/pow results moved
  1 ulp still 1503/1503 (pins don't fix last bits); with state rounded to f32, 1503/1503. Not
  folded yet. Explained OQ8 (added an unrecorded option: non-exported globals), OQ3 (debug build
  vs debug mode) and OQ11 (who opens the `.wasm` decides it).
- Owner: "Records OQ3 as debug build." Folded: Decision + closed-fork table (debug build chosen;
  debug mode, always-count, none lost), counts region, ph8 build + a test that release code =
  debug code minus increments, requirement; OQ3 removed from OQ list; board + page v8.

- 2026-12-01: explained OQ14. Found the plan's claim about moveby decisions 42/57 unsupported
  after opening the source rows, and that option (a) gives a wrong `delta` value (measured: 5 vs
  0). Owner: "OQ14 => (c)", then "write OQ14 to plan." Folded (Decision, closed-fork table,
  layout, host needs, ph1/ph3 tests and gate topic, requirements, OQ1 (b) closed, OQ7/OQ11
  text, OQ14 removed), board, page v9. Collapsed the plan's stacked Status paragraphs into one
  current-state section (§7.1).

- 2026-12-01: owner pasted the decision page's pick list (13 answers; OQ14 had been answered
  "no export per leaf" by another session the same morning, which also rewrote the plan's status).
  Folded by a full rewrite of the plan (copy before: scratchpad `wasm-backend.before-fold-20261201.md`):
  answers table in Architecture; 9 phases (new ph5 delta); host table section; `$fill` five steps
  with `draw`'s memo rules copied (cleared per condition and per leaf pass, skipped leaves seeded,
  own-turn run stores nothing — checked against `src/evaluate.ts:533–544` and `@MEMO-11`'s
  `1 call`); leaf memo value kept apart from `out[]` so a condition's call cannot write `out[]`;
  musl's `goto recompute` bound by exhaustion over finite f32 inputs (ph7). New OQ16 (table format)
  and OQ17 (depth-bound engines). Fork I note added to the redesign doc. Cross-refs ph8→ph9 in
  board, `instance-memory.md`, `leaf-memo.md`. Page v10: rewritten to "two questions left";
  first publish was refused because another session had published v9 — merged its OQ14 text.

- 2026-12-01: owner picked OQ16 (b) binary and OQ17 (b) Node only, both against the
  recommendation. Folded: the binary table layout (Architecture › The host table), a round-trip
  test in ph1, Node as the only engine for the depth bound (answers table, ph4, "What a host still
  needs", Constraint 8). Found two errors in my own OQ3/OQ12 text while folding: `counts[]` must
  sit last (a debug build shifts the addresses after it), and the bound measures a path's stack
  cost (locals + operand height), not its call count. Folding exposed a conflict the earlier fold
  had hidden — the table listed each block's `at` (a `file:line`) while claiming no `file:line` —
  so **OQ18** (table carries `at`, rec. weakly / report `when` / optional second input to
  `loadWasm`); checked `src/evaluate.ts:52`–`57` and that no `e2e` sentence reads `at`
  (`DELTA-21`, `DELTA-24` are `n/a`). Board note and page source (OQ18 card, OQ16/17 answered
  card) written; the run then stopped on a rate limit. Finished in the next session: four stale
  lines fixed in the plan ("each engine's budget" at "What `toWasm` refuses", a duplicated depth
  bullet under the contract, the ph3 `no file:line` test scoped to OQ18, the Summary's costs now
  name the Node-only bound), this log, and `MEMORY.md`. No artifact tool in that harness, so the
  page source is on disk, not republished.
- 2026-12-01: explained OQ18 with an ASCII of the two paths and a source-map bridge (owner asked
  for an illustration). Owner: "OQ18 => (b), an index must be absolute unchanged index during frame
  run." Folded (T2): OQ18 row in the answers table; `block = when:u fields:vec(field)`, no `at`;
  a paragraph "A block's index is absolute" (`src/compile.ts:1113`–`1123` sorts, `:1227` keeps
  `when`; `on[i]` follows the table, the report never shows `i`); the loader: each path hands the
  report helper its own block name; the ph3 `no file:line` test back to one line; ph5 gains
  `a block's index is its file position on every frame` on `examples/delta.moveby` (`walk` → `0`,
  `clock` → `1`, alone and together); the Requirement reworded; Open Questions = None, with a
  pointer to the source-of-truth discussion in Status. Decision: "No fork is open." Board note,
  page source (OQ18 card → answered, "no question left", `ORDER = ['T3']`), `MEMORY.md`. Saved
  [[feedback-absolute-indices-for-hosts]]. OQ = ∅; T3 waits on the owner. Page still unpublished.
- 2026-12-01, later: owner amended OQ18 — "`snapshots()` can be changed to ordinal index for both
  `wasm` and `evaluate`. Without `file:line`." Checked the readers of `at` first: `evaluate.ts:228`,
  `test/compile.test.ts:2115` (`DELTA-24`, two blocks on one line → one `at`) and `:2955`
  (`FOLD-39`, `at: expect.any(String)`), `CASES.md` `DELTA-21`/`DELTA-24`, `docs/02-language.md:205`
  –`207`, `delta.md:81`–`95`; `BlockEntry.at` is also copied at `compile.ts:1226` but the warning
  reads the compiler's own block (`:1030`), and Rust/differential read no `at`. Folded (T2) into
  **ph5** (where the helper is extracted; wasm has no `snapshots()` before it): OQ18 row rewritten
  (both paths; the "two reports differ" cost is gone), Decision + Status rows, the host-table
  paragraph, the loader, ph5 build + three tests (`evaluate and wasm report the same entries`,
  `two blocks on one line give two entries with two indices`, `no report holds a file:line`),
  the Requirement, a Non-goal that keeps `BlockEntry.at` on the `Bytecode`. The key's name is a
  fork the amendment opened → **OQ19** (`index`, rec. / keep `at` as a number / `when`). Board
  (ph5 write-set gains `A` + `docs/02` + `delta.md`), page source (OQ18 card "both paths", OQ19
  card, `ORDER = ['OQ19','T3']`). No T3.
- 2026-12-01, later: owner picked OQ19 (a) `index`, then asked "can manifest contain a mapping of
  block `file:line` with an index as well?" Checked: `Manifest { state, static, outputs[] }` with
  `at` per output (`compile.ts:199`–`203`, `docs/02-language.md:263`–`265`, redesign fork I′); no
  `blocks` — the map is only `Bytecode.blocks[k].{when, at}`. Folded OQ19 (answers row, Decision,
  Status, ph5 build + tests, Requirement, loader). Wrote **OQ20** (own one-phase plan
  `manifest.blocks = { index, at }[]`, rec. / in wasm ph5, which adds `C` / not now) — it is a new
  surface (`C`), so the owner picks where it lives. Board, page source (OQ19 card answered, OQ20
  card, `ORDER = ['OQ20','T3']`). No T3.
- 2026-12-01, later: owner picked OQ20 (b) — in wasm-backend ph5. Folded: answers row, Decision,
  Status row, ph5 build (`Manifest.blocks = { index, at }[]`: type `compile.ts:199`–`203`, builder
  `:1191`–`1212`, test, `docs/02-language.md:263`–`265`), ph5 test (`delta.moveby` →
  `[{ index: 0, at: "delta.moveby:17" }, { index: 1, at: "delta.moveby:18" }]`; no block → `[]`),
  a Requirement, the `BlockEntry.at` Non-goal, Open Questions = None; fork I′ note in the redesign
  doc; board row (ph5 write-set gains `C`, `Manifest` only) + note; page source ("no question
  left", OQ19/OQ20 answered, `ORDER = ['T3']`). **OQ = ∅. T3 waits on the owner.**
- 2026-12-01, then: re-pinned the `compile.ts` citations unasked (the Status named them as the
  last pre-T3 item, and §2 encourages a wrong `file:line` fixed without asking). Tree at
  `fdae529`, `compile.ts` clean, last changed by `1bbc972` (vscode-lsp ph2, the links map —
  +~230 lines above the fold stage, which moved every later pin). 13 pins: `emitBranch` `:1725`,
  one `Ret` `:1952`, spring helper `:315`–`335`, stage 5b `:1151`–`1153`, `inputWidth` `:715`,
  `snapshotCount` `:1213`, `stateArity` `:1221`, params-first `:1309`–`1312`, `compile()` `:690`,
  `reads` `:82`–`107`; the test that pins the shape moved to `test/compile.test.ts:1075`.
  Re-ran the `emitBranch` measurement with `npx tsx scratchpad/shape.mts` (Node's own type
  stripping cannot resolve Langium's extension-less `./generated/module` import): 0 bad
  functions over 6 examples + 2 probes, so the "phases 4 and 5 can change this" hedge is gone.
  `evaluate.ts` pins spot-checked line by line and hold. Status "Known to be stale" → "Citations".

## 4. What The Owner Changed Manually

None.

## 5. The Correct Understanding

A plan that sits in `proposed` while other plans land goes stale in its forks, not only in its
line numbers. A review must re-check each Context fact against new instructions (`Mod`), new
record slots (`delta`), new evaluator behaviour (D11 memo, leaf cache) and compiler stages
(fold). The owner waived the §2 show-the-diff step for this edit only.

## 6. Miscommunication

None.

## 7. Next Steps

- Keep the decision page in step with the plan on every edit ([[feedback-artifact-tracks-plan]]). Version 11 is the last publish. The page source on disk (`wasm-backend-decisions.html`: "one question left", OQ16/17 answered, OQ18 "both paths", OQ19 card) matches the plan and is **unpublished** — publish it as version 12 from a harness that has the artifact tool.
- Owner to record in `interactive-resume` that moveby decision 57's per-function exports are dropped.
- Fold the source-of-truth discussion once the owner decides its forks (evaluate's fate, gate on one or both backends, runtime/). It can reopen rows before T3.
- T3 is the owner's. OQ = ∅; citations re-pinned 2026-12-01. The source-of-truth discussion can still reopen rows.
- After fold ph5, check its edit of Constraint 7 and the `binaryen` row in `wasm-backend.md`.

## 8. What Worked

Splitting the review into three buckets — stale facts (agent fixes), new forks (OQs), lines
another plan's write-set owns (flag only) — let the owner approve the edit in one word.
Checking a new OQ against the owner's earlier decision docs (redesign §7) found that OQ11
reopens fork I; saying so in the question keeps the owner's earlier word visible.

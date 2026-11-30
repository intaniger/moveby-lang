---
name: session-log-20261130-wasm-backend-review
description: Reviewed RFC wasm-backend against the tree after mod-pi-tau, delta, leaf-memo and fold ph3 landed; re-pinned citations, dropped stale D8 non-goal, added OQ4–7 (Mod, delta, reset/snapshots, per-frame memo).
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

- Keep the decision page in step with the plan on every edit ([[feedback-artifact-tracks-plan]]); version 7 matches the plan after the OQ9/OQ10 correction.
- Ask the owner OQ1–OQ15 in `.claude/tasks/wasm-backend.md`; fold the answers in place. If OQ15 is (b), write `.claude/tasks/language-math.md`, move phase 6, OQ9 and OQ10 there, and renumber.
- Re-pin the `src/compile.ts` citations in `wasm-backend.md` when `fold` commits.
- After fold ph5, check its edit of Constraint 7 and the `binaryen` row in `wasm-backend.md`.

## 8. What Worked

Splitting the review into three buckets — stale facts (agent fixes), new forks (OQs), lines
another plan's write-set owns (flag only) — let the owner approve the edit in one word.
Checking a new OQ against the owner's earlier decision docs (redesign §7) found that OQ11
reopens fork I; saying so in the question keeps the owner's earlier word visible.

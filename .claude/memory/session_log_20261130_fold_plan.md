---
name: session-log-20261130-fold-plan
description: RFC `fold` written (`proposed`, OQ1–3 open) after the owner lifted commitment 7 and ordered constant folding; one pass over the emitted code between emit and link; measured the identities and the per-step example before writing; live collision with `leaf-memo` recorded
metadata:
  type: project
---

# Session log 2026-11-30 — fold plan

## 1. Initial Prompt

> Based on [leaf-memo.md](.claude/tasks/leaf-memo.md) , could you please check if the compiler do
> static values optimization, i.e. `4+3` is written as `7`?

Second prompt, same session:

> Disregards **architectural commitment 7**. I want constant folding optimization and similar
> optimization approaches that a good compiler would normally do as well.

## 2. What The Agent Understood

The first prompt is a question about the tree. The answer comes from the code, not from memory.
The second prompt changes what the compiler emits, so a plan comes first (`CLAUDE.md` §3.1). "And
similar optimization approaches" is a scope fork. The agent must not pick the scope in silence
(§3.5, §11.1), so the scope, the transcendental set and the text that replaces commitment 7 are
Open Questions.

## 3. What The Agent Did

- Answered the first prompt from the tree. `out field value = 4 + 3` gives
  `[Push 4, Push 3, Add, Ret]` (`src/compile.ts:1613`–`1623` at `1e4d698`). Stage 5 does not read
  an operand. Commitment 7 states the rule. No peephole or optimizer pass exists (`grep` over
  `src/`). The spring coefficients and `pi`/`tau` are lowering, not folding. A leaf with an empty
  read-set runs once under `leaf-memo`, which is the frame-level form of the same saving.
- For the second prompt, read `src/compile.ts` (the six stages, `emitFunction`, `emitBranch`,
  `emitInterpolate`, link), `src/evaluate.ts`, `runtime/src/verify.rs`, `runtime/src/op.rs`,
  `runtime/src/eval.rs`, `src/index.ts`, `scripts/differential.mjs`, the grammar, the board, the
  memory leaves, `docs/03-compiler.md` and `docs/09-roadmap.md`.
- Found the facts that shaped the design. Jump targets are function-relative until link
  (`src/compile.ts:963`–`965`), and a `Call` holds an index into `linkOrder` (`:966`–`974`), so a
  per-function pass fits between emit and link with no change to link. Proof A rejects unreachable
  code (`runtime/src/verify.rs:315`–`320`), so a dead arm must leave the code. Proof A compares
  heights at a jump target, so a join of two paths must get its constants as real `Push` values.
  Each `let` slot has one store (`src/compile.ts:1216`). `NUMBER` has no sign, so `-0`, `NaN` and
  the infinities are new as `Push` values; the differential writes a `Push` by bits
  (`scripts/differential.mjs:33`–`59`). `src/wasm.ts` is not in the tree.
- Measured before writing, on Node 24.11.1. Over 1,000,020 exact `f32` values (19 special values
  and 1,000,000 random finite values): `x * 1`, `1 * x`, `x / 1`, `x - 0` and `-(-x)` give `x`
  with 0 mismatches. `x + 0` differs at one value, `-0`. `0 - x` is not `-x` (`0 - 0` is `+0`).
  `16777216 + 1 + 1` is `16777216` from left to right and `16777218` from right to left. The six
  examples are 382 instructions, 71 of them a `Push`. `interpolate 5: 0..10 -> 0..100` is 56
  instructions, all constant; on `[gentle]` it is 74 with its helper. Each program of the plan's
  rows `FOLD-01`–`10` compiled, and each gave the value the row states. A first run used `0.1`,
  `0.2`, `0.3` and other `f64` decimals as "special values" and showed 8 false mismatches; the
  second run rounded each special value through `Math.fround`.
- Wrote `.claude/tasks/fold.md` (`proposed`): one new stage 5b in `src/fold.ts`, an analysis pass
  and a synthesis pass over the code of each function, nine rules, five phases, `FOLD-01`–`16`
  rows, OQ1–3 open. Added the board row (priority 6, the agent's proposal) and a note.
- Published the decision page in the thread (`html_preview`, then `html_render`). A copy sits at
  `/private/var/folders/lm/c7yzbd6s5lj28tsl52_hzc6c0000gn/T/opencode/fold-decisions.html`, which is
  not durable. The page is a view of `fold.md`.
- The tree changed during the session. Another session is building `leaf-memo` (`in-progress:3`)
  with uncommitted edits in `src/compile.ts`, `src/evaluate.ts`, `src/index.ts`,
  `test/compile.test.ts`, `e2e/`, the docs and `CLAUDE.md`. Every `file:line` in the plan is from
  the blob at `1e4d698` (`git show 1e4d698:<path>`), not from the working tree. The collision is
  on the board.

The measurement script, in full:

```js
const f = Math.fround;
const sp = [0, -0, NaN, Infinity, -Infinity, 1, -1, 2, -2, 0.5, 1e-45, -1e-45,
  1.1754943508222875e-38, 3.4028234663852886e38, -3.4028234663852886e38, 16777216,
  0.1, 0.2, 0.3, 8388608.5].map(f);
const buf = new ArrayBuffer(4), u32 = new Uint32Array(buf), f32 = new Float32Array(buf);
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0);
const rand = [];
while (rand.length < 1000000) { u32[0] = rnd(); const v = f32[0]; if (Number.isFinite(v)) rand.push(v); }
const all = [...sp, ...rand];
const same = (a, b) => (Number.isNaN(a) && Number.isNaN(b)) ? true : Object.is(a, b);
const count = (g) => all.filter(x => !same(g(x), x)).length;
for (const [name, g] of [['x*1', x => f(x*1)], ['1*x', x => f(1*x)], ['x/1', x => f(x/1)],
  ['x-0', x => f(x-0)], ['-(-x)', x => -(-x)], ['x+0', x => f(x+0)]]) console.log(name, count(g));
```

## 4. What The Owner Changed Manually

None this session.

## 5. The Correct Understanding

The owner wants the compiler to fold constants and to apply the optimizations a compiler usually
adds to it. Commitment 7 does not stand in the way: the owner lifted it. What stays is the
owner's call (OQ3): whether the new rule is "exact only" or allows reassociation.

The agent's proposal, in `fold.md`: the fold is exact. It computes with the arithmetic of
`src/evaluate.ts`, in `f32`, one instruction at a time, in the order of the instructions. It
propagates through `let` bindings, `interpolate` slots, calls with constant arguments and constant
outputs. It removes dead arms, dead stores and dead functions. It applies the five identities that
IEEE 754 makes exact. It never reassociates.

The picks of 2026-11-30 (T1, folded T2): OQ1 (a) the exact set, five phases. OQ2 (b) arithmetic
only — the table holds the 19 exact operations, `sin cos sqrt exp ^` stay instructions, `2 ^ 10`
is not folded, and a constant spring `interpolate` keeps its `Call`. OQ3 (a) exact optimization
only, and its text is the new commitment 7. OQ = ∅. The plan awaits T3.

A reader of a future build session must know this. `CLAUDE.md` §10 still carries the old
commitment 7 until phase 1 of `fold` replaces it. The old text is not a reason to refuse the
build. See [[project-constant-folding-ordered]].

## 6. Miscommunication

None. The first answer was right for the tree, and the owner then changed the rule.

## 7. Next Steps

- The picks arrived on 2026-11-30 and are folded (T2). OQ = ∅. The plan is `proposed`, awaiting
  T3. Build nothing until the owner approves, and not before `leaf-memo` is at a boundary in this
  tree, or in a worktree.
- At the build, re-derive every `file:line` in `fold.md` against the tree after `leaf-memo` lands.
  Re-run the measurement on Node 22 (`project_node_22_required`), the Node of the gate.
- At phase 1, replace commitment 7 in `CLAUDE.md` §10 with the "exact optimization only" text in
  the same commit as the code, and add `src/fold.ts` to surface `C`.

## 8. What Worked

- Measuring before writing. The first measurement showed that `0.1 + 0.2 + 0.3` gives the same
  bits whether it is reassociated or not, so it cannot pin the instruction order;
  `16777216 + 1 + 1` can. The same run removed `0 - x` from the identity list.
- Reading `runtime/src/verify.rs` before the design. The `unreachable` rejection decided that a
  dead arm leaves the code, and the height table decided rule 7.
- Pinning every citation to a commit (`git show 1e4d698:<path>`) when another session was editing
  the same files. The working tree moved by 55 lines in `src/compile.ts` during the session.

Related: [[session-log-20261130-leaf-memo-plan]], [[feedback-commit-by-feature]],
[[feedback-tests-from-a-case-catalogue]]

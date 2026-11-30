---
name: project-constant-folding-ordered
description: Since 2026-11-30 commitment 7 reads "exact optimization only". Stage 5b (`src/fold.ts`) folds constants, propagates them, drops dead code and applies five identities; `sin cos sqrt exp ^` are never folded. Plan `fold.md` is `implemented`, uncommitted.
metadata:
  type: project
---

On 2026-11-30 the owner ordered constant folding and the optimizations a compiler usually adds
to it, and replaced `CLAUDE.md` §10 commitment 7 ("the compiler does not simplify the
arithmetic") with **exact optimization only**: the compiler changes code only into code that
gives the same bits for every input. The plan is `.claude/tasks/fold.md`. Its build is
`implemented` and uncommitted, on top of `b594a19`.

What is true in the tree now:

- Stage 5b, `src/fold.ts`, runs between emit and link. It computes a constant in `f32`, one
  instruction at a time, with the arithmetic of `src/evaluate.ts`. It never reassociates.
- `sin`, `cos`, `sqrt`, `exp` and `^` are not in the fold's table (owner, OQ2 b). `2 ^ 10`
  stays `Push 2, Push 10, Pow`.
- The identities are the five IEEE 754 makes exact: `x * 1`, `1 * x`, `x / 1`, `x - 0`,
  `-(-x)`. `x + 0` is not one: `-0 + 0` is `+0`.
- `compile(ast, { fold: false })` is a switch for the tests only. `compileSource` does not
  pass it.

**Why:** the owner said, on 2026-11-30, "Disregards **architectural commitment 7**. I want
constant folding optimization and similar optimization approaches that a good compiler would
normally do as well", then picked (a) the exact set, (b) arithmetic only, (a) exact only.

**How to apply:** when a task touches the compiler's arithmetic, read `fold.md` (Decision,
Architecture, the status section) and `docs/03-compiler.md` §07, not an older text that says
the compiler does not simplify. A new optimization owes a bit-for-bit comparison of both paths
over every example, and the vitest block `fold:` shows how. Two traps of this tree: the
generated differential is git-ignored, so compare two compilers rather than a committed file;
and a row of `e2e/CASES.md` must have an id of the form `XX-99`, or `cases:check` skips it in
silence (`GAP-06`).

Related: [[session-log-20261130-fold-plan]], [[session-log-20261130-fold-build]]

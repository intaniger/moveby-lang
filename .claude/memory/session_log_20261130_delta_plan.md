---
name: session-log-20261130-delta-plan
description: RFC delta — `delta <state field>` under WHEN, snapshots held by the instance; proposed, OQ = ∅, awaiting T3; found D17
metadata:
  type: project
---

# Session log 2026-11-30 — `delta` under `WHEN`

## 1. Initial Prompt

"Let's discuss for a new syntax "delta" that would be only available under `WHEN` directive.
Proposed Syntax: `delta <state field>` … the controller (the page) will not have to stores multiple
"previous" state … not only "time", but also any states whatsoever, i.e. camera position."

## 2. What The Agent Understood

A snapshot taken when the block turns on; `delta f` = now − snapshot. This brings stored state back
after `since` was dropped, so it needed a decision queue before a plan.

## 3. What The Agent Did

- Built the decision queue page (artifact `QXoqVGdTEDdJf4Vx4vBJ9F`, local file in a session
  scratchpad); fixed a grid bug in its mechanism cards; explained D2.
- Probed the compiler: loops between `WHEN` blocks are already rejected as recursion.
- Found D17 (`draw` with an over-long state array).
- Wrote `.claude/tasks/delta.md` (`proposed`, 6 phases after the answers, OQ = ∅). Board row, priority 7.

## 4. What The Owner Changed Manually

None.

## 5. The Correct Understanding

Picks: D8 M1 (snapshots as extra inputs) · D0 rising edge · D5 reset · D6 dependency order ·
D2 block values only · D3 state fields only · D4 warning · D7 no save/restore, "but the snapshot
can be read-only" · D1 `delta time`.

Second round: `snapshots()` returns a read-only copy · the warning reaches through `let`s and
outputs · the Rust runtime gets `step` (owner overrode the recommendation) · `warnings` on both
compile results · Rust `verify` also checks the block order (OQ5 b).

The condition must stay inline in each leaf: that is what makes the existing cycle check cover
loops between snapshots.

## 6. Miscommunication

The queue's D6 card said two blocks could wait on each other and that dependency order needed a new
ordering error. Wrong: the compiler already rejects every such loop. The agent had not checked.

## 7. Next Steps

1. Ask the owner for T3 on `.claude/tasks/delta.md`.
2. After the other thread commits `.claude/tasks/wasm-backend.md`, record there that its wrapper owes the snapshot step.
3. Ask whether to file a `@bug @D17` scenario now.

## 8. What Worked

A frame-by-frame timeline made the edge semantics decidable. The owner overrode two
recommendations (D6, D4).

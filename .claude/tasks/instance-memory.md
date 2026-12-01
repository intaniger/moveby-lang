# Keep each instance value once

## Status — latest (2026-12-01)

`proposed`. `retire-runtime` retired the crate. Its phase 9 removed this plan's phase for that
crate (the "on" flags as a bit set) and OQ3 (the 256-slot limit of the crate), and renumbered the
documentation phase to 2. OQ1 and OQ2 stay open.

## Summary

A TypeScript `Instance` keeps some values two times between frames, and it builds two arrays
and up to 1 + B maps in every frame. This plan keeps one record between frames. The record holds
the state, the statics and the snapshots. The state part is also last frame's state, until `draw`
writes over it. The snapshot part is also `delta`'s store. The plan also stores each leaf value as
f32. No host can see a change: every record and every
`stats()` total stays the same, bit for bit. The cost is one rewrite of `draw`, and a reference
copy of today's `draw` in the tests.

## Context

### What an instance keeps today

`init` builds the instance (`src/evaluate.ts:113`). `draw` runs one frame (`src/evaluate.ts:139`).

```
 kept between frames                          made in every frame
 ───────────────────                          ───────────────────
 tail    : number[m]   the statics            record  : number[n+m+k]   state ++ tail ++ snaps
 snaps   : number[k]   delta's store          changed : boolean[n+m+k]  one per slot
 on      : boolean[B]  one per block          memo    : Map             seeded with skipped leaves
 stored  : number[L]   leaf-memo's values     B maps                    one per condition run
 last    : number[n+m+k]  the record of the frame before
 counts  : 3 × number[L]  the stats() totals
```

n is the state fields, m the static inputs, k the snapshot slots, B the `delta` blocks and L the
leaves.

### What is kept two times

- **`last`'s statics.** `tail` never changes after `init`. So `changed` is false for each static
  slot after the first frame, and `last` keeps a copy that no compare needs.
- **`last`'s snapshots.** `draw` appends all of `snaps` to `record` (`src/evaluate.ts:144`). The
  step writes the same values again for each block that is on. So the snapshot part of `record`
  always equals `snaps`, and `last` keeps a second copy of `S`.
- **`last`'s state.** `last` is the whole record of the frame before. A record that stays alive
  between frames holds the same state values until `draw` writes the new ones.

### Why `stored` can be f32

Each value that a leaf returns went through `Math.fround`: the `bin` and `un` helpers
(`src/evaluate.ts:556`–`563`), `Push` and `LoadState`. `select` returns one of its operands,
which are already f32. A `Float32Array` keeps each such value exactly, `-0` included.

## Decision

Rewrite the TypeScript instance to keep one record, `rec`, between frames. `draw` compares each
state value with `rec`, then writes it into `rec`. The step sets a snapshot slot's change bit at the
moment it writes the slot. Static slots get no compare. Leaf values go into a `Float32Array`. The
scratch arrays and the memo map are made once in `init`.

The costs:

- `draw` gets a new algorithm. The proof that it matches today's is a test against a reference
  copy of today's `draw`, which the tests must keep.
- `rec` is the instance's own memory. A future edit that hands `rec` to the host, or keeps a
  reference to the host's array, breaks the change test.
- The saving is small: about half of the snapshot and memo memory, with assumed sizes. The
  `stats()` totals stay the largest part of an instance.

## Architecture

### The layout

```
 Instance, kept between frames
 ┌─────────── rec : Float64Array(n + m + k), the record LoadState reads ───────────┐
 │ state 0..n-1           │ static n..n+m-1       │ snap n+m..n+m+k-1             │
 │ = last frame's state   │ written once at init  │ = S, delta's own store        │
 │ until draw overwrites  │ never compared        │ written on a rising edge only │
 └────────────────────────┴───────────────────────┴───────────────────────────────┘
 on     : Uint8Array(B)       one per block
 stored : Float32Array(L)     one per leaf
 counts : unchanged
 scratch, made once in init:   ch : Uint8Array(n + m + k)    memo : one Map
```

`ch` has a byte for each slot, statics included, so a leaf's read-set indexes it with no
translation. The static bytes stay 0.

`rec` stays f64. The change test compares the raw host values today. Rounding them to f32 first
changes the `skips` totals (Open Question 2).

### One frame

```
0  if state.length < n: throw                  before any write, so a refused frame changes nothing
   ch.fill(0)
1  for i < n:  v = state[i]
     ch[i] = first || !Object.is(rec[i], v);  rec[i] = v
2  for each block k, in table order:          as today: the condition runs, its calls are counted
     c = run(cond_k, rec, memo cleared)
     if c !== 0 and !on[k]:                    rising edge
        for each (f, s):  ch[s] = !Object.is(rec[s], rec[f]);  rec[s] = rec[f]
     on[k] = (c !== 0)
3  clear the memo, seed it with each unchanged leaf's stored value
   run or skip each leaf by (reads ∩ ch)
4  build a fresh result from stored;  first = false
```

### Why each decision matches today's

- **State slots.** Today `changed[i]` compares `record[i]` with `last[i]`. `rec[i]` holds `last[i]`
  until step 1 writes it. So the compare is the same.
- **Static slots.** Today the bit is true on the first frame only. The new `first` flag covers the
  first frame, and the byte stays 0 after it.
- **Snapshot slots.** Today the bit compares `record[s]` with `last[s]`. Both equal `snaps[s]`
  except on a rising edge. On that edge the new step compares the old `rec[s]` with the new value.
- **After `reset()`.** `reset()` clears `on` only. The old `S` stays in `rec`, as it stays in
  `last` today. The next rising edge compares against it in both.
- **The maps.** A cleared map behaves as a new one. The condition runs and their `calls` totals do
  not change.

### Options considered

| option | what | verdict |
|--------|------|---------|
| **A. One kept record, f32 leaf values** | as above | **chosen** |
| B. Keep `last`, drop only its static part | a smaller copy | lost: the snapshot copy and the per-frame arrays stay. |
| C. Also store `rec` as f32 | half the record | lost for now: it changes `skips` (Open Question 2). |
| D. Skip a condition whose read-set did not change | fewer condition runs | lost for now: it changes `calls` (Open Question 1). |

## Implementation Plan

Each vitest `-t` string is a `describe` block name in `test/compile.test.ts`. Every listed test
goes inside it. Each phase is one commit (`feedback_commit_by_feature.md`). The gate for every
phase is `npm run check` on Node 22 (`project_node_22_required.md`).

### Phase 1 — one kept record in the TypeScript instance

Build:

- A reference instance in the tests: today's `init` and `draw`, copied unchanged into a test
  helper. It is the oracle for records and for `stats()`.
- The new `init` and `draw` in `src/evaluate.ts`, as the Architecture states. `snapshots()` reads
  the snapshot part of `rec`. `reset()` clears `on` only.
- One measurement, outside the gate: heap use after 10 000 draws of each example and of one `delta`
  program, under `node --expose-gc`, before and after. Record the result in this plan's status.

Test gate: `npx vitest run test/compile.test.ts -t "instance memory"`, then `npm run check`.

- `over every example and every delta program, 200 seeded frames with resets give the reference instance's records and stats, bit for bit`.
- `a refused short state leaves the next frame equal to the reference`.
- `after reset, a block that is still on compares its new snapshot with the old one`.
- `every stored leaf value equals Math.fround of itself`.
- `snapshots() reports the snapshot part of rec`.
- `a host that writes into its state array after draw does not change the next change test`.

The `describe` blocks `draw skips unchanged leaves`, `draw reads stored leaves`, `delta: one
block`, `delta: order` and `delta: host` stay green with no edit. So do `e2e/features/memo.feature`
and the `delta` features.

Comprehension gate topic: after `reset()`, with a block whose condition still holds, which change
bit does the next `draw` set, and which value does it compare against?

### Phase 2 — the documentation

Build: `docs/06-runtime.md` §09 and §10 state the layout. The text of `leaf-memo.md` and
`delta.md` that says what an instance keeps follows the new layout.

Test gate: `npx vitest run test/compile.test.ts -t "docs"`, then `npm run check`.

Comprehension gate topic: which two copies the instance no longer keeps, and why a static slot
needs no change bit.

## Requirements

Functional:

- [ ] For every example and every `delta` program, over seeded frames with resets, `draw` gives
      the reference instance's record and `stats()`, bit for bit.
- [ ] A short state throws before any write. The next frame equals the reference.
- [ ] `snapshots()` and `reset()` behave as today.
- [ ] Each stored leaf value is f32.

Non-functional:

- [ ] `draw` makes no array and no map, apart from the result record and the `$args` arrays in it.
- [ ] The bytecode does not change.
- [ ] `evaluate` stays stateless.
- [ ] No new error, and no new throw path in `draw`.

## Non-goals

- **An allocation test in the gate.** A heap figure changes across machines and Node versions.
  Phase 1 measures it once and records it.
- **A smaller `stats()`.** The totals are three numbers per leaf by the API decision of
  `leaf-memo`.
- **The wasm module's memory.** `wasm-backend` takes this layout for its phase 9 and its `delta`
  step (owner, 2026-11-30). Its OQ8 decides whether a state slot compares with the exported
  record or with a private copy. This plan does not touch `src/wasm.ts`.

## Open Questions

**OQ1 — Skip a condition whose read-set did not change?** (option D)

- (a) **No, recommended.** Cost: each block's condition still runs in each frame.
- (b) Yes, as a fourth phase. `on[k]` serves as the condition's stored value, because the step
  uses only its truth. A condition reads only state, statics and the snapshot slots of earlier
  blocks, so its change bits are final when it runs. Cost: `stats().calls` falls, because a skipped
  condition makes no calls (MEMO-23). `reset()` must force each condition to run, or a block that
  still holds gets no new rising edge. Each block entry needs `reads`, which `readSets` already
  computes (`src/compile.ts:1754`).

**OQ2 — Compare the state as f32, and keep `rec` as f32?** (option C)

- (a) **No, recommended.** Cost: a host value that changes below f32 precision runs the leaves that
  read it, and they give the same bits.
- (b) Yes. Cost: `skips` rises in that case, so `stats()` changes. `rec` halves.

## Constraints

- **Commitment 8, no draw-time error.** The short-state check stays the only throw, before any
  write.
- **§10, the state sentence.** The instance keeps the snapshot table and the last value of each
  leaf. This plan changes how it keeps them, not what it keeps.
- **`leaf-memo`, the oracle.** `evaluate` stays a pure function of its input record
  (`.claude/tasks/leaf-memo.md`, Decision).
- **`delta`, the inline condition.** A condition's value is not a stored leaf value
  (`.claude/tasks/delta.md`, "The condition stays inline").
- **§10, Numbers.** `src/evaluate.ts` rounds through `Math.fround`. This is what makes f32
  `stored` exact.

## References

- **R1 (Tier 3)** — the instance today: `src/evaluate.ts:113`–`244` (`init`, `draw`, `reset`,
  `snapshots`, `stats`). The rounding helpers: `src/evaluate.ts:556`–`563`. Read on 2026-11-30.
- **R3 (Tier 3)** — the decisions this plan keeps: `.claude/tasks/delta.md` ("The condition stays
  inline") and `.claude/tasks/leaf-memo.md` (Decision).
- **R4 (Tier 2)** — ECMA-262, `Float32Array` and `Float64Array` element conversion: a
  `Float64Array` keeps every number value, and a `Float32Array` keeps every f32 value, `-0`
  included. `Object.is` gives SameValue.
- **R5** — the design page, with a frame-by-frame view:
  https://claude.ai/artifact/YUynYkmHe86hWM8vaNVBCC

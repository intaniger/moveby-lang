---
name: session-log-20261130-leaf-memo-plan
description: RFC leaf-memo written (proposed, OQ1–5 open); then wasm-backend revised in place to the outputs layout (Decision H) with the leaf-memo skip as its ph7 (OQ1–2 open)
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

## 4. What The Owner Changed Manually

None this session.

## 5. The Correct Understanding

Pending the owner's answers to OQ1–5. The plan's recommended path: read-set derived from the
linked bytecode (`LoadState` closed over `Call`), cache in `Instance.draw`, `Object.is` change
test (±0 is observable, D13), `evaluate` stays the stateless oracle.

## 6. Miscommunication

None yet. Possible gap: "divide each field's bytecode" may mean a physical split; OQ1 asks.

## 7. Next Steps

- Wait for the owner's answers to OQ1–5 in `.claude/tasks/leaf-memo.md` (T1), then fold (T2).
- Wait for the owner's answers to `wasm-backend` OQ1–2, and a check of the agent's reading of
  Decision H's "init checks the asset set" (wrapper throws `InitError`).

## 8. What Worked

None yet.

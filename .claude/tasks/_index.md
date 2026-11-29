# Board

The single source of truth for scheduling state. Plan documents in `.claude/tasks/` hold prose
only — never a status. See `CLAUDE.md` §4 for the state machine and §3.4 for the write-set.

Surface ids are defined in `CLAUDE.md` §10 under **Surfaces**.

| plan | status | priority | phase | deps | writes | debt `D` |
|------|--------|----------|-------|------|--------|----------|
| [wasm-backend](wasm-backend.md) | `proposed` | 1 | 0 of 5 | — | `W` `F` `T`; ph4 regen `D`; ph5 also `CLAUDE.md` §10 + `README.md` | — |

`wasm-backend`: OQ1–3 answered 2026-10-25 (T1) → NaN in/NaN out · host `Math` imports · delivery
path only. Folded in (T2). OQ = ∅. **Awaiting owner `approve` (T3).** Collides with: none.
Follow-up owed after it: retire `runtime/` (new plan).

### Known defects, no plan written yet

Measured 2026-10-25, Node 22.18. Details + repro: `wasm-backend.md` §Context.

- **D1** `max`/`min`/`clamp` on NaN: `evaluate` → NaN, `runtime/` → other operand.
  `F` vs `E`. Rule = NaN propagates (owner, 2026-10-25); `F` already conforms. `E` keeps D1
  until the `runtime/` retirement plan.
- **D2** `mix` in `evaluate` leaves `1 - t` unrounded (`src/evaluate.ts:100`); ≈2.5% of samples
  with t < 0.5 differ from per-step `f32`. Fixed in `wasm-backend` ph4.
- **D3** `let` binding leaks past its body (`src/compile.ts:315`). `(let x = 1 in x) + x` → 2,
  not 11; an unwritten slot reads `undefined` in `evaluate`. Surface `C`. **Needs its own plan.**

### Known gap, no plan written yet

> If `wasm-backend` reaches `accepted`, this gap stays open only for the Rust runtime. The wasm
> path ships a `.wasm` file and needs no bytecode wire format.

The compiler emits a TypeScript object and the runtime consumes a Rust struct. **Nothing
serialises between them.** `scripts/differential.mjs` bridges the two by writing Rust source
literals, which works as a test and not as a delivery path. So `npm run build:wasm` produces a
module with no exports.

The next plan should cover, in this order: a bytecode wire format (writer in `C`, reader in a
new runtime surface); the `#[wasm_bindgen]` entry points; then a CLI. The reader takes untrusted
input, so it must run both proofs before evaluating — which `Verified::new` already enforces.

Also unimplemented: `import` parses in the grammar (`G`) but the compiler (`C`) does not follow
it across files.

## Status values

`proposed` · `answered` · `accepted` · `in-progress:N` · `verified:N` · `implemented` ·
`in-review` · `approved`

`accepted` is the only state `begin` is defined from. `approved` is terminal, and shipping
happens after it.

## Notes

- The gate is `npm run check`. It must be green at every phase boundary (`CLAUDE.md` §9: the
  test gate is never deferrable).
- A change to the instruction set, the proofs or the evaluator also owes a regenerated
  differential test — see §10 **Review procedure**.

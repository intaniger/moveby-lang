# Board

The single source of truth for scheduling state. Plan documents in `.claude/tasks/` hold prose
only — never a status. See `CLAUDE.md` §4 for the state machine and §3.4 for the write-set.

Surface ids are defined in `CLAUDE.md` §10 under **Surfaces**.

| plan | status | priority | phase | deps | writes | debt `D` |
|------|--------|----------|-------|------|--------|----------|
| [state-to-outputs](state-to-outputs.md) | `implemented` | 1 | 8 of 8 | — | `G` `g` `C` `F` `R` `V` `E` `T` `D` `X`; ph8 also `CLAUDE.md` §10 + `docs/02-language.md` + `README.md` | ph1: which `Program` field names the function a run starts from, and why Proof B needs no change · ph2: which `LoadState` index a static input gets, and what the host passes on each call · ph3: why the leaf name `tree_1.z` cannot collide with a user name · ph4: the call graph of one cross-object read, and where the cycle check sees it · ph5: the shape of a leaf with two `WHEN` blocks, for one given input · ph6: where an entry's `at` comes from, and what moveby does with it · ph7: where `$kind` and `$args` come from, and why Rust gives neither · ph8: the §10 sentence that changed, and the commitment it amends |
| [wasm-backend](wasm-backend.md) | `proposed` | 2 | 0 of 5 | state-to-outputs | `W` `F` `T`; ph4 regen `D`; ph5 also `CLAUDE.md` §10 + `README.md` | — |

`state-to-outputs`: written 2026-11-29 from `.claude/docs/moveby-lang-redesign-20261129.md` §7.
OQ1–6 answered 2026-11-29 (T1), folded (T2): `out field` · `$kind` key, every frame, call name as
string · bare sibling read shadows · `static`/`input` reserved. OQ7–8 answered 2026-11-29 (T1),
folded (T2): `$args` in the result · bare name in `WHEN` = top-level. OQ = ∅. Collides with:
`wasm-backend` on `F` `T` `D`.

**Executive order 2026-11-29 (R8):** the owner compressed T3+T4 into one event and granted a
standing deferral over every phase. The board went `proposed → in-progress:1` on it. Each phase
still ran its test gate (`npm run check`, never deferrable); each phase's comprehension question
was posed at the boundary and is booked into debt `D` above — eight questions, none answered.
The build reached `implemented` on 2026-11-29 (T7). **T9 waits on the owner**: every booked
question must be answered (`D = ∅`) before the plan can be approved. One commit per phase:
`62af752` (fields) · `ac4f7d0` (static input) · `3e894b6` (objects) · reads (cross-object,
see `git log`) · `806af3f` (WHEN) · manifest · kind entry · docs. Final gate green: 119 TS +
39 runtime + 3 differential + 1 doctest.

`wasm-backend`: OQ1–3 answered 2026-10-25 (T1) → NaN in/NaN out · host `Math` imports · delivery
path only. Folded in (T2). **Decision H (2026-11-29): no T3 until it is revised in place to the
`state-to-outputs` layout** (memory for `fill`, an init export, one export per leaf; module values
stay `f32`, the host wrapper adds `$kind` and `$args`). Depends on
`state-to-outputs`. Follow-up owed after it: retire `runtime/` (new plan).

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

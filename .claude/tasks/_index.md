# Board

The single source of truth for scheduling state. Plan documents in `.claude/tasks/` hold prose
only — never a status. See `CLAUDE.md` §4 for the state machine and §3.4 for the write-set.

Surface ids are defined in `CLAUDE.md` §10 under **Surfaces**.

| plan | status | priority | phase | deps | writes | debt `D` |
|------|--------|----------|-------|------|--------|----------|
| [state-to-outputs](state-to-outputs.md) | `implemented` | 1 | 8 of 8 | — | `G` `g` `C` `F` `R` `V` `E` `T` `D` `X`; ph8 also `CLAUDE.md` §10 + `docs/02-language.md` + `README.md` | ph1: which `Program` field names the function a run starts from, and why Proof B needs no change · ph2: which `LoadState` index a static input gets, and what the host passes on each call · ph3: why the leaf name `tree_1.z` cannot collide with a user name · ph4: the call graph of one cross-object read, and where the cycle check sees it · ph5: the shape of a leaf with two `WHEN` blocks, for one given input · ph6: where an entry's `at` comes from, and what moveby does with it · ph7: where `$kind` and `$args` come from, and why Rust gives neither · ph8: the §10 sentence that changed, and the commitment it amends |
| [wasm-backend](wasm-backend.md) | `proposed` | 2 | 0 of 5 | state-to-outputs | `W` `F` `T`; ph4 regen `D`; ph5 also `CLAUDE.md` §10 + `README.md` | — |
| [cucumber-e2e](cucumber-e2e.md) | `implemented` | 3 | 4 of 4 | dep waived by owner 2026-11-29 | `A` (`e2e/**`) · `package.json` · `package-lock.json` · `tsconfig.json` · `CLAUDE.md` §10 · `README.md` | ph1 (`bdff09b`): a scenario compiles, then states a new `Given the program:`, then draws a frame — which slot is empty at the draw, and which message do you read? · ph2 (`a7f5a23`): `ramp` at s=400 says `is about 404.175` — which values pass, and what would `is 404.175` demand? · ph3 (`87125b5`): you add a registration with a full doc comment and run only `npm run test:e2e` — what passes, and which command goes red? · ph4 (`0b9829f`): you repair D3 in `compile.ts` and change no test — which `npm run check` step goes red, and why? |

`state-to-outputs`: written 2026-11-29 from `.claude/docs/moveby-lang-redesign-20261129.md` §7.
OQ1–6 answered 2026-11-29 (T1), folded (T2): `out field` · `$kind` key, every frame, call name as
string · bare sibling read shadows · `static`/`input` reserved. OQ7–8 answered 2026-11-29 (T1),
folded (T2): `$args` in the result · bare name in `WHEN` = top-level. OQ = ∅. Collides with:
`wasm-backend` on `F` `T` `D`.

**Read before T9 (found by `cucumber-e2e`, 2026-11-30):** `npm run check` was green at `df70fb7`,
but three defects sit in lines this plan added: **D5** (`3e894b6`), **D6** and **D8** (`ac4f7d0`).
See Known defects. D9, D10, D12 were measured identical at `76ebfe1`, so they predate it.

**Executive order 2026-11-29 (R8):** the owner compressed T3+T4 into one event and granted a
standing deferral over every phase. The board went `proposed → in-progress:1` on it. Each phase
still ran its test gate (`npm run check`, never deferrable); each phase's comprehension question
was posed at the boundary and is booked into debt `D` above — eight questions, none answered.
The build reached `implemented` on 2026-11-29 (T7). **T9 waits on the owner**: every booked
question must be answered (`D = ∅`) before the plan can be approved. One commit per phase:
`62af752` (fields) · `ac4f7d0` (static input) · `3e894b6` (objects) · reads (cross-object,
see `git log`) · `806af3f` (WHEN) · manifest · kind entry · docs. Final gate green: 119 TS +
39 runtime + 3 differential + 1 doctest.

`wasm-backend` also: its ph4 D2 fix turns `npm run check` red until it removes `@bug @D2` from
BIF-07 (`e2e/features/builtins.feature`) and updates the row in `e2e/CASES.md` (surface `A`).

`wasm-backend`: OQ1–3 answered 2026-10-25 (T1) → NaN in/NaN out · host `Math` imports · delivery
path only. Folded in (T2). **Decision H (2026-11-29): no T3 until it is revised in place to the
`state-to-outputs` layout** (memory for `fill`, an init export, one export per leaf; module values
stay `f32`, the host wrapper adds `$kind` and `$args`). Depends on
`state-to-outputs`. Follow-up owed after it: retire `runtime/` (new plan).

`cucumber-e2e`: written 2026-11-29. OQ1–5 answered (T1), folded (T2): TS steps on `src/` via
`tsx` · joins `npm run check` · after `state-to-outputs` · `features/`. OQ6–7 answered (T1),
folded (T2): vocabulary generated from doc comments + checked in the gate · `is about` = half a
unit of the last written digit. 11 sentences / 13 registrations, 5 world slots. Priority 3 is the
agent's proposal. Collides with: `wasm-backend` on `README.md` and `CLAUDE.md` §10, `wasm-backend`
ph4 on `A` (D2 fix), and every repair of D3–D12 on `A` (it must drop the `@bug` tag and
`Fails with:` line).

**Executive order 2026-11-29 (R8), `cucumber-e2e`:** T3+T4 compressed, standing deferral over
every phase, each comprehension question booked into `D`. The owner also waived the dependency:
"`state-to-outputs` does not need an approval before test, test it NOW". Tested at `df70fb7`,
Node 22.18: `tsc` clean, 119 TS + 39 runtime + 3 differential + 1 doctest green, differential
regenerated. `state-to-outputs` stays `implemented` — this was a test order, not a T9. Added
order: build the case catalogue from the owner's methodology, aim at every edge case.
**Built, `implemented` (T7), 2026-11-30.** Commits: `bdff09b` runner · `a7f5a23` catalogue ·
`87125b5` vocabulary · `0b9829f` gate · `1bd1721` doc fix · `f7e1e23` move to `e2e/` · `e55ba56`
lockfile. The first four each gated in a clean export. Catalogue: 173 rows, 610 scenarios (552
must pass, 29 `@bug`, 29 `@must-fail`).
**Owner order 2026-11-30:** the suite lives in the root folder `e2e/`, in this repository, no
submodule. So the branch was fast-forwarded into local `main` **before T8/T9** (departs from R6
on that order) and the worktree removed. Not pushed. This also replaces OQ5 (`features/`).
Status stays `implemented`: four questions in `D`, none answered. **T8, then T9, wait on the
owner.** Branch `worktree-cucumber-e2e` still exists, fully merged.

### Known defects, no plan written yet

Measured 2026-10-25, Node 22.18. Details + repro: `wasm-backend.md` §Context.

- **D1** `max`/`min`/`clamp` on NaN: `evaluate` → NaN, `runtime/` → other operand.
  `F` vs `E`. Rule = NaN propagates (owner, 2026-10-25); `F` already conforms. `E` keeps D1
  until the `runtime/` retirement plan.
- **D2** `mix` in `evaluate` leaves `1 - t` unrounded (`src/evaluate.ts:100`); ≈2.5% of samples
  with t < 0.5 differ from per-step `f32`. Fixed in `wasm-backend` ph4.
- **D3** `let` binding leaks past its body (`src/compile.ts:315`). `(let x = 1 in x) + x` → 2,
  not 11; an unwritten slot reads `undefined` in `evaluate`. Surface `C`. **Needs its own plan.**
  Line at `df70fb7`: `src/compile.ts:733`. (D2 line at `df70fb7`: `src/evaluate.ts:189`.)

Found by `cucumber-e2e`, measured 2026-11-30, Node 22.18, `df70fb7` sources. **None has a plan.**
Repro = the tagged scenario in `e2e/features/`, or the line here. D2 also has `@bug @D2` there.

- **D4** `let sin a = 42` compiles; every call goes to the builtin (`src/compile.ts:747`). Owner
  ruled "error" on 2026-10-04, unbuilt (leaf on branch `with-tests`). `C`. `@bug @D4`.
- **D5** an output or property named `__proto__` vanishes from the frame (`src/evaluate.ts:93,109`).
  `F`. `@bug @D5`.
- **D6** missing static input named `constructor` / `toString` / `__proto__` → `NaN`, no
  `InitError` (`src/evaluate.ts:63`, `statics[name]` finds inherited keys). `F`. `@bug @D6`.
- **D7** a function named `toString`, `constructor`, … cannot be called: "takes undefined
  argument(s)" (`src/compile.ts:747`, `BUILTINS[e.callee]` finds inherited keys). `C`. `@bug @D7`.
- **D8** `draw` with too many state values shifts the static inputs, silently
  (`src/evaluate.ts:69`). `state {a} static input {t}`, `init({t:5}).draw([1,99])` → 99. `F`.
  **No test anywhere.**
- **D9** deep nesting makes `compileSource` throw `RangeError`: parentheses limit varies with
  process and loader, measured between about 45 and 100; warm: ~300 `else if` arms, ~500 `let … in`, ~4000 `+` terms. `F`/`G`. `@bug @D9`.
- **D10** after that throw, the next compile of a valid program is rejected ("declares no
  output"): shared parser (`src/index.ts:44`). `F`. **No test anywhere.**
- **D11** a legal read fan-out (20 levels of `f + f`) compiles, then `draw` throws step limit
  (`src/evaluate.ts:134`). Against §10 commitment 8. `F`. `@bug @D11`.
- **D12** parse time of nested calls grows >2× per level: `abs` depth 8 = 61 ms, 12 = 1.1 s,
  14 = 5.3 s, then heap exhaustion. Same for user functions. `G`/`F`. **No test anywhere.**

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

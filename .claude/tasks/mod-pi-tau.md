# `%`, `pi` and `tau`

## Status — 2026-11-30 (build complete, `implemented`)

Built on the owner's executive order (R8, `CLAUDE.md` §4.3): T3+T4 compressed, a standing
deferral over every phase. All three phases are `verified`; the plan reached `implemented` (T7)
after the `e2e/METHODOLOGY.md` §1→§7 walk. **T8 and T9 wait on the owner**: the three deferred
comprehension questions stand in the board's debt `D`, and `D = ∅` gates T9.

What shipped, per phase, each behind a green gate:

- **Phase 1, the operator** — `'%'` in `Multiplicative` (`src/moveby-lang.langium:155`);
  `Mod` through `runtime/src/op.rs:37`, Proof A's binary group (`runtime/src/verify.rs:274`)
  and `runtime/src/eval.rs:157`; the TS mirror in `src/compile.ts` (`Nullary`, `ARITHMETIC`)
  and the reference arm in `src/evaluate.ts` (`Mod`, the fix `r < 0 → r + |b|`).
  `examples/oscillate.moveby` (triangle, `state { time }`, `phase = -3`), swept `[-10, 10]`.
  Gates: `cargo test mod_` (3 tests), vitest `operators: remainder` (5), `npm run check`.
- **Phase 2, the constants** — `CONSTANTS` in `src/compile.ts:272`; a bare `pi`/`tau` resolves
  before every other name (`Push`, no call); the name rejected at all eight declaration sites
  and at the call. The sine joined the example. Gates: vitest `constants` (6), `npm run check`.
- **Phase 3, the documentation** — handbook §04 (`a % b` with the fold diagram and the edge
  table; `pi` and `tau`), §05 level 6, `docs/04-bytecode.md` (32 instructions, `Mod` row,
  citations corrected for the shifted lines), `docs/08-recipes.md` §06 (the oscillator recipe),
  README. Gates: vitest `docs` (3), `npm run check`.
- **Verification stage** — rows OP-01/06/10/11, CONST-01..08, EX-07/08/09, DOC-01; catalogue
  closed (coverage, traceability, gaps: none new; defects: none found; four negative controls
  run and reverted). Final gate: 153 TS + 1403 scenarios + 271 rows + 42 runtime + 5
  differential + 1 doctest, `cases:check` and `test:expected-failures` green; `npm run build &&
  node scripts/differential.mjs && npm run test:runtime` green.

Where the build diverged from the plan: nowhere in design. One citation inside the plan went
stale as the build shifted lines and was corrected in place (`src/compile.ts:398` → `:444`;
`Multiplicative` still sits at `:155`, and the Rust anchors the plan cites — `verify.rs:273`,
`compile.ts:255`, `differential.mjs:22` — all still land). The differential sweep is 401
samples per leaf, and the example holds two objects (`bobber`, `floater`), so the harness
sweeps two leaves, not one.

Commits on local `main`, not pushed: remainder (phase 1), constants (phase 2), docs (phase 3),
verification closure.

## Summary

moveby-lang cannot write a beat-lang `OSCILLATE` correctly. It has no remainder operator, so an
oscillator cannot fold its phase into one cycle. It has no `pi`, so an author types the digits.
This plan adds three things: the infix operator `a % b`, which is the Euclidean remainder, and
the two constants `pi` and `tau`. An oscillator is then an ordinary `let`, and it follows the
beat engine's own steps up to the `sin`. The cost is one new instruction, `Mod`, through every
layer of the runtime, and two names that no declaration can take.

## Context

### What `OSCILLATE` computes

The beat engine evaluates an oscillator in two steps
(`experiments/beats-to-moveby-lang/oracle/src/spring.rs:208`):

```
  time ──► + phase ──► rem_euclid(period) ──► ÷ period ──► u ∈ [0, 1) ──► wave(u) ──► × amp
                       └──── the fold ────┘                              │
                                                    sine:     sin(TAU · u)
                                                    triangle: 1 − 4·|((u + 0.25) mod 1) − 0.5|
```

The fold is what keeps `u` inside one cycle. Both waves give the same value at `u = 0` and at
`u = 1`, so the wrap does not make a jump (`experiments/beats-to-moveby-lang/oracle/src/contract.rs:74`).

### What moveby-lang can write today

moveby-lang has no remainder. `5 % 2` is a parse error, and the behaviour suite pins that error
(`e2e/features/operators.feature:148`, case OP-05). The beat-port translator therefore takes the
sine of the unfolded phase (`experiments/beats-to-moveby-lang/translate.mjs:271`):

```
let osc_sine time amp period phase = amp * sin(6.2831855 * ((time + phase) / period))
```

This has two faults:

- **It drifts.** In f32, the unfolded argument loses bits as `time` grows. The port measured a
  relative error of 2.4e-3 after 10⁴ s on `sprite27`'s bob
  (`experiments/beats-to-moveby-lang/page/build.mjs:163`).
- **It cannot write a triangle wave.** The triangle reads `u` directly, not through `sin`, so it
  needs the fold. The same is true of a sawtooth or a loop's progress.

The translator also types `6.2831855`, because moveby-lang has no `pi` and no `tau`.

### Where `time` comes from

`time` is an ordinary `state` field. The host writes it each frame, as in the beat ports
(`experiments/beats-to-moveby-lang/translate.mjs:464`). The language gets no clock.

## Decision

Add the infix operator `a % b`. It binds like `*` and `/`, from left to right. Its value is the
Euclidean remainder: `a - |b|·⌊a / |b|⌋`, always in `[0, |b|)`. The value is computed the way
Rust's `f32::rem_euclid` computes it. Add the constants `pi` and `tau` as the f32 values nearest
π and 2π. A bare `pi` or `tau` always means the constant. No declaration may take either name
(OQ1 (a), owner, 2026-11-30).

The costs:

- **A new instruction.** `Mod` goes through `R`, `V` and `E`, and owes an arm in
  `src/evaluate.ts`. The `wasm-backend` plan then owes a lowering for it, because WebAssembly has
  no float remainder (Non-goals).
- **A surprise for a C or JS reader.** `-1 % 3` is `2`, not `-1`. The handbook states this.
- **Two reserved names.** No field, input, output, object, property, function,
  parameter or local can take `pi` or `tau`. `tau` is a common name for a time constant.

## Architecture

### The fold, by the three remainders

For a divisor greater than 0, Euclidean and floored remainders are the same. Truncated remainder
differs below zero:

```
 truncated   x % 3                         Euclidean   x % 3
 2 │                          ●        ●    2 │        ●        ●        ●        ●
 1 │                       ●        ●       1 │     ●        ●        ●        ●
 0 │  ●        ●        ●        ●        ● 0 │  ●        ●        ●        ●        ●
-1 │        ●        ●                       └───────────────────────────────────────
-2 │     ●        ●                            x  -6 -5 -4 -3 -2 -1  0  1  2  3  4  5  6
   └───────────────────────────────────────
  x  -6 -5 -4 -3 -2 -1  0  1  2  3  4  5  6
```

| expression | truncated | floored | Euclidean (chosen) |
|---|---|---|---|
| `-1 % 3` | −1 | 2 | 2 |
| `1 % -3` | 1 | −2 | 1 |
| `-1 % -3` | −1 | −1 | 2 |

A negative fold argument is normal. A negative `phase` makes `time + phase` negative at the start.
A drive by scroll position, `(s - anchor) % period`, is negative for the first half of the scroll.

- **Truncated lost.** Below zero, the triangle leaves its amplitude: at `time + phase = −2` and
  period 3 it gives −2.667, not 0.667 (measured 2026-11-30). Sine survives by its own periodicity,
  but its argument then differs from the engine's.
- **Floored lost.** It is equal to Euclidean for every oscillator. The owner chose Euclidean
  because it matches the engine's `rem_euclid` for a negative divisor too.

### The instruction

`Mod` is binary: pop two, push one. Proof A gives it the same arm as `Div`
(`runtime/src/verify.rs:273`). Proof B is not affected, because `Mod` makes no call.

```
Rust   (runtime/src/eval.rs)    stack[top-1] = stack[top-1].rem_euclid(stack[top])
TS     (src/evaluate.ts)        r = Math.fround(a % b);  r < 0 ? Math.fround(r + Math.abs(b)) : r
```

The two arms are **bit-identical**. Two facts make this true:

1. The truncated remainder `a % b` of two finite floats is exact, so JS `%` on two f32 values gives
   the exact f32 result. The rounding through `Math.fround` changes nothing.
2. The fix `r + |b|` is one addition. JS computes it in f64 and rounds to f32. That double rounding
   gives the f32 sum, because 53 ≥ 2·24 + 2 (Figueroa 1995).

A measurement confirms both facts. On 2026-11-30, 198,393 random pairs of finite f32 values gave
the same bits from Rust `rem_euclid` and from the TS arm. Phase 1 pins a sample of those pairs as a
test. `Mod` therefore belongs with `+ - * /` among the bit-exact instructions, not with the
transcendentals (`CLAUDE.md` §10, Numbers).

The definition gives these edge values. Each one was measured on 2026-11-30, in Rust
`rem_euclid` and in the TS arm, with the same result. Phase 1 pins each one:

| expression | value | why |
|---|---|---|
| `x % 0` | `NaN` | The truncated remainder by 0 is `NaN`. No trap, as for `x / 0`. |
| `-0 % 3` | `-0` | `r = -0` is not `< 0`, so no fix. |
| `Infinity % 3` | `NaN` | The truncated remainder of an infinity is `NaN`. |
| `5 % Infinity` | `5` | `r = 5`. |
| `-5 % Infinity` | `Infinity` | `r = -5 < 0`, so the fix adds `|b|`. |
| `-1e-10 % 1` | `1` | The fix rounds up to `|b|`. Rust documents this for `rem_euclid`. Every oscillator wave gives the same value at `u = 1` as at `u = 0`. |

### The grammar

`%` joins the `Multiplicative` rule (`src/moveby-lang.langium:155`):

```
Multiplicative infers Expression:
    Power ({infer Binary.left=current} operator=('*' | '/' | '%') right=Power)*;
```

So `7 % 4 * 2` is `(7 % 4) * 2` = 6, and `1 + 7 % 4` is 4. Juxtaposition binds tighter, as for
`*`: `2x % 3` is `(2·x) % 3`. The compiler maps `'%'` to `Mod` in `ARITHMETIC`
(`src/compile.ts:255`).

- **A builtin `mod(a, b)` lost.** It needed no grammar change. The owner chose the infix form.
- **A keyword `a mod b` lost.** Langium reserves every keyword, so no name could be `mod`.

### The constants

`pi` is `Push(3.1415927)`, bits `0x40490FDB`. `tau` is `Push(6.2831855)`, bits `0x40C90FDB`. There
is no new instruction and no call. `2 * pi` and `tau` give the same bits, because a product by 2 is
exact (measured 2026-11-30). An oscillator can therefore write the engine's `TAU` directly:

```
let osc_sine time amp period phase = amp * sin(tau * ((time + phase) % period / period))
```

The compiler resolves a bare `pi` or `tau` before every other name. The compiler rejects the
name at each declaration site: state field, static input, field output, object,
property, function, parameter and local `let`. Nothing can then shadow one. A call `pi(…)` is a
diagnostic too. `2pi` is `2 * pi`, by juxtaposition.

- **A grammar keyword lost.** It also reserves the name, but the parser then reports a bare
  `Expecting` error. The compiler can say what the rule is (`CLAUDE.md` §10, Craft rules).
- **A builtin-style rule lost.** Today a builtin name is rejected only as a function name
  (`src/compile.ts:444`). A constant reads as a bare name, so a parameter or a field named `pi`
  would shadow it. The rule must reach every site.

## Implementation Plan

Each vitest `-t` string is a `describe` block name in `test/compile.test.ts`. Every listed test
goes inside it. Phase 1 follows the eleven steps of `docs/08-recipes.md` §01.

### Phase 1 — the operator `%`

Build:

- `'%'` in `Multiplicative`, then `npm run langium:generate`;
- `Mod` in `runtime/src/op.rs`, its arm in Proof A, and its arm in `runtime/src/eval.rs`;
- `'Mod'` in the TS instruction union and in `ARITHMETIC`, and its arm in `src/evaluate.ts`;
- a triangle oscillator in a new `examples/oscillate.moveby`, with `state { time }` and a
  negative `phase`;
- `'oscillate.moveby': [-10, 10]` in `RANGES` (`scripts/differential.mjs:22`), so the sweep runs
  the `r < 0` branch, then `npm run build && node scripts/differential.mjs`;
- the example's values pinned in `e2e/features/examples.feature`, at a negative and a positive
  `time`;
- the behaviour cases by `e2e/METHODOLOGY.md`: `%` rows in OP-01, a new row for the edges above
  and one for precedence, and the `5 % 2` row leaves OP-05.

Test gate: `cargo test --manifest-path runtime/Cargo.toml mod_`, then
`npx vitest run test/compile.test.ts -t "operators: remainder"`, then `npm run check`.

Rust (`runtime/tests/runtime.rs`):

- `mod_is_the_euclidean_remainder`: `-1 % 3` is 2, `1 % -3` is 1, `-1 % -3` is 2.
- `mod_edges`: each row of the edge table.
- `mod_verify_pops_two_pushes_one`: a `Mod` with one operand is a Proof A error.

TypeScript:

- `% is the Euclidean remainder for each sign of a and b`.
- `% binds like * and /, from left to right`.
- `% gives NaN for a zero divisor, -0 for -0, and |b| for -1e-10 % 1`.
- `% matches the pinned Rust rem_euclid bits`.
- `% emits Mod`.

Comprehension gate topic: for `(time + phase) % period` with a negative sum, which branch of the TS
arm runs, and what the triangle gives if the arm returned `r` instead.

### Phase 2 — the constants `pi` and `tau`

Build:

- the bare-name rule for `pi` and `tau` in `compile.ts`, before every other name;
- the declaration check at all eight sites, and the call check;
- a sine oscillator with `tau` in `examples/oscillate.moveby`, then regenerate the differential;
- the sine's values pinned in `e2e/features/examples.feature`;
- behaviour cases for the values, the shadow diagnostics and `2pi`.

Test gate: `npx vitest run test/compile.test.ts -t "constants"`, then `npm run check`.

- `pi is 0x40490FDB and tau is 0x40C90FDB`.
- `2 * pi and tau are the same bits`.
- `2pi is 2 * pi`.
- `pi and tau emit one Push each, with no call`.
- `pi or tau cannot name a state field, a static input, a field, an object, a property, a function, a parameter or a local`.
- `pi(1) is a diagnostic`.

Comprehension gate topic: what a parameter named `tau` gives, and why the rule is not the builtin
rule at `src/compile.ts:444` (cited as `:398` when the plan was written; the constants block
shifted it — corrected 2026-11-30, §8).

### Phase 3 — the documentation

Build:

- `docs/02-language.md`: `%` in the precedence table at level 6, a section on `%` with the fold
  diagram, and the two constants;
- `docs/04-bytecode.md`: a `Mod` row, and `Mod` in the binary row of the stack-effect table;
- `docs/08-recipes.md`: an oscillator recipe, with the sine and the triangle;
- one line in `README.md`.

Test gate: `npx vitest run test/compile.test.ts -t "docs"`, then `npm run check`.

- `every % and constant example in docs/02-language.md and docs/08-recipes.md compiles`.

Comprehension gate topic: why `-1 % 3` is 2 in moveby-lang, and which oscillator breaks if it is −1.

## Requirements

Functional:

- [ ] `a % b` parses at the level of `*` and `/`, from left to right.
- [ ] `a % b` gives the Euclidean remainder, with the edge values of the Architecture table.
- [ ] Rust and TS give the same bits for `%` on every pinned pair.
- [ ] `pi` and `tau` read as the f32 values `0x40490FDB` and `0x40C90FDB`.
- [ ] Each of the eight declaration sites rejects `pi` and `tau` with a diagnostic that states the rule.
- [ ] `examples/oscillate.moveby` holds a triangle and a sine oscillator, and the differential sweeps both.

Non-functional:

- [ ] Proof B is unchanged.
- [ ] The runtime gets no dependency and no allocation.
- [ ] `npm run check` is green at every phase.

## Non-goals

- **An `oscillate` form.** The owner chose primitives only. An oscillator is a `let`. A form can
  come later on top of `%`.
- **A clock.** `time` is a `state` field that the host writes. The planned `delta` keyword under
  `WHEN` is a separate plan.
- **The wasm lowering of `Mod`.** WebAssembly has no float remainder. The `wasm-backend` plan
  owes it, as a host import or as an exact in-module sequence. `a - b·trunc(a / b)` is not exact.
- **`floor`, `fract` and `trunc`.** `x % 1` gives the fractional part for every sign. No current
  use needs the others.
- **The beat-port translator.** `experiments/` keeps its workaround. A later port can use `%`.

## Open Questions

None. OQ1 (which declarations may take the name `pi` or `tau`) was answered 2026-11-30: option
(a), none of the eight declaration sites. The answer is folded into Decision, Architecture and
Phase 2.

## Constraints

- **Commitment 1, no dependency or allocator.** `Mod` uses `f32::rem_euclid` from `std`, as
  `Sin` uses `f32::sin`. It allocates nothing.
- **Commitment 3, both proofs.** Proof A gets one arm in the binary group. The match stays
  exhaustive, with no wildcard. Proof B needs no change (`CLAUDE.md` §10).
- **Commitment 7, no simplification.** The compiler emits `Mod` as written. It does not fold
  `x % 1` or a constant `pi`-expression.
- **Commitment 8, no runtime error.** `x % 0` gives `NaN` and does not trap.
- **The instruction coupling.** `Mod` touches `R`, `V`, `E` and `src/evaluate.ts` together
  (`CLAUDE.md` §10, Surfaces).
- **The f32 rounding.** The TS arm rounds through `Math.fround` (`CLAUDE.md` §10, Craft rules).
- **The closed vocabulary.** The new scenarios use the existing step sentences
  (`e2e/VOCABULARY.md`).

## References

- Tier 3 — `experiments/beats-to-moveby-lang/oracle/src/spring.rs:208`: the engine's fold and
  waves. `contract.rs:74`: the waves give the same value at both ends.
- Tier 3 — `experiments/beats-to-moveby-lang/translate.mjs:271` and `page/build.mjs:163`: the
  workaround and its measured drift.
- Tier 3 — measurement, 2026-11-30: 198,393 random finite f32 pairs, Rust `rem_euclid` against
  the TS arm, 0 mismatches. `2 * pi` against `tau`: the same bits. The truncated triangle at −2:
  −2.667. Phase 1 re-derives the first as a test.
- Tier 2 — Rust standard library, `f32::rem_euclid`: the definition, and the note that the
  result can equal `|rhs|` by rounding.
- Tier 2 — S. A. Figueroa, "When is double rounding innocuous?", SIGNUM Newsletter 30(3), 1995:
  f64 then f32 rounding of `+` is correct, because 53 ≥ 2·24 + 2.
- Tier 2 — WebAssembly Core Specification, numeric instructions: there is `f32.div` but no float
  remainder.
- Tier 2 — M. Hartl, "The Tau Manifesto", 2010: τ = 2π, one turn. Rust `std::f32::consts::TAU`.
- Tier 3 — `docs/08-recipes.md` §01: the eleven steps to add an instruction.

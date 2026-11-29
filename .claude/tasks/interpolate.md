# interpolate — map one range of an input onto a range of values

## Status — latest (2026-11-30)

All three phases are built. `npm run check` is green: 142 vitest tests, 818 scenarios that must
pass, 8 `@bug` and 29 `@must-fail` scenarios that must fail, 220 catalogue rows, 39 runtime
tests, 4 differential tests and 1 doctest. `runtime/src` did not change. The board holds the
lifecycle state.

**Two defects break two ticked Requirements.** The behaviour rows found them after the build.

- **D13.** An empty range from `+0` to `-0` runs its step backward. `k..-k` meets it when `k` is
  0. Row `INT-41`.
- **D14.** In a range that is not empty, an input at an infinite `a` gives `d`, not `c`. So does
  `+Infinity..+Infinity` at a finite input. Row `INT-43`.

In both, the lowering gives a sign or a NaN that the handbook's rule does not. This plan records
them. It does not repair them.

**Where the build differs from the plan as approved.**

- The behaviour suite joined the gate after this plan was written. Each phase therefore also adds
  its rows to `e2e/CASES.md` and its scenarios to `e2e/features/interpolate.feature` (`INT-01` to
  `INT-46`, plus `EX-06`). The rows follow `e2e/METHODOLOGY.md`. `e2e/CASES.md` records how they
  were derived.
- Defect D3 was repaired before the build. The reason for fresh slots changed (Linear lowering).
- The grammar names the four bounds `inputStart`, `inputEnd`, `outputStart` and `outputEnd`.
- The two beat ports needed a `state` record, a concrete start value and no trailing comma.
- `docs/02-language.md` also got a new precedence level, and current line citations. `README.md`
  also got its test counts.
- One vitest test was added: `every preset matches its own closed form at u = 0.25`.

**Two questions for the owner.**

- A `NaN` input gives `d`, because both comparisons are false. This follows from the lowering, but
  it hides a fault in the input. `max`, `min` and `clamp` give `NaN` there, by the owner's rule of
  2026-10-25. The row `INT-04` is **pinned** until the owner rules.
- D13 and D14: should the compiler follow the handbook's rule, or should the handbook state the
  exceptions? Question 7 in `e2e/CASES.md`.

**Two gaps.**

- `compile` and `evaluate` accept a program that needs more frame slots or call depth than the
  runtime has. The Rust verifier rejects it. The row `INT-26` records it.
- No example uses `wobbly`, `stiff` or `noWobble`, so the differential test never runs them in
  Rust. The row `INT-45` records it.

## Summary

moveby-lang has no form for "as the input moves from `a` to `b`, move the value from `c` to `d`".
An author writes it by hand today, and the spring curves of beat-lang have no form at all. This
plan adds one expression:

```
interpolate position: 20..35 -> -13..-14 [gentle]
```

The expression lowers to instructions that exist today. The runtime does not change. The cost is
one reserved word (`interpolate`), five new tokens (`:` `..` `->` `[` `]`), one compiler-made
helper function for each spring curve that a program uses, and spring curves that are faster than
beat-lang's for the same two distances.

## Context

### What exists today

beat-lang has two features that move a value along the road
(`~/works/interactive-resume/packages/beat-lang/packages/language/src/beat.langium`):

```
EXPR(f(t)) OVER 32m RANGE 0..1.56      t moves from 0 to 1.56 over 32 m, then f(t)
SPRING(to -14m) OVER 15m PRESET gentle  the value moves toward -14 like a damped spring
```

```
              trigger                trigger + OVER
                 │                         │
EXPR   t:   t0 ──┼────────── straight ─────┼── t1 (held)
SPRING v:  rest ─┼───── damped approach ───┼────── still settling toward the target
                 └──── input: position ────┘
```

- The `t` mapping stays at `t0` before the trigger and holds `t1` after the end
  (`packages/wasm-engine/src/engine.rs:1461`).
- A spring is a closed-form damped oscillator. A table of four stiffness and damping pairs sets
  its shape (`packages/wasm-engine/src/spring.rs:34–41`). All four presets are under-damped, and
  `wobbly` goes 20.79% past its target.
- A spring is released when the position passes the trigger. Beat stores the release point as
  `at = trigger − object.s` (`beat-to-road-objects.ts:948`).

moveby-lang can already write the linear case by hand, with `mix` and `clamp`
(`src/compile.ts:178–179`):

```
let ramp a b = clamp((position - a) / (b - a), 0, 1)
out field y = mix(350, 400, ramp(20, 35))
```

### Why it is not enough

- The hand-written form hides the intent. The reader must decode `mix(…, clamp(…))` each time.
- The hand-written form is wrong when `a == b`. `(x - a) / 0` gives NaN at `x == a`, and `clamp`
  on a NaN is defect D1 on the board (`_index.md`): the two evaluators disagree.
- No form exists for a spring. The corpus uses `SPRING` 340 times in `full.beat`.

## Decision

- Add the expression `interpolate x: a..b -> c..d`, with an optional curve. The input `x` and the
  four bounds are expressions. The form is legal wherever an expression is legal (owner, I4 (c)).
- A curve is written in square brackets after the output range: `[gentle]` (owner, OQ1 (a)).
- With no curve, the form is linear (owner, I3 (a)). `[linear]` is the same. The four beat presets
  are the other curves: `gentle`, `wobbly`, `stiff`, `noWobble`.
- The value is exactly `c` at and before `a`, and exactly `d` at and after `b`, for every curve
  (owner, I2 (c)). Between `a` and `b`, a spring may go past `d`.
- Each spring curve is stretched so that it settles at `b` (owner, OQ2 (b)). At `b`, less than
  0.01% of the move remains, and the value then becomes exactly `d`.
- The compiler lowers the form to comparisons, branches and the existing builtins. No instruction
  is added.

**Costs.**

- `interpolate` becomes a reserved word. `:` `..` `->` `[` `]` become tokens.
- A spring here moves 2.154 to 2.897 times faster than a beat spring with the same two distances.
  A port that must keep the beat motion multiplies beat's `OVER` by the factor of its curve.
- The 0.01% is a fraction of `|d − c|`. Beat's snap limit, `SETTLE_EPS`, is an absolute distance
  (`spring.rs:23`). On a 4320° roll, the step at `b` is up to 0.43°.
- A chain of springs (`SPRING(via …)`) has no form yet (owner, I1 (a)).

## Architecture

### The form

```
Interpolate infers Expression:
    {infer Interpolate} 'interpolate' input=Additive ':'
    inputStart=Additive '..' inputEnd=Additive '->'
    outputStart=Additive '..' outputEnd=Additive
    ('[' curve=ID ']')?
    | IfElse;
```

- The form sits at the level of `let … in` and `if … else`. Its right edge reaches as far as it
  can. `interpolate x: 0..1 -> 0..1 + 5` ends the output range at 6. To add 5 to the result,
  write `(interpolate x: 0..1 -> 0..1) + 5`.
- A curve clause closes the form. `interpolate x: 0..1 -> 0..1 [gentle] + 5` is a parse error.
  Write the parentheses.
- A curve name is an `ID`, not a keyword. The compiler checks it.
- Each bound is an `Additive`. A bound can read a state field, a sibling property, another
  object's property (`tree_1.z`) or a `let`, by the read rules of `state-to-outputs`.
- `0..10` lexes as `0`, `..`, `10`, because a `NUMBER` needs a digit after its dot
  (`src/moveby-lang.langium:180`). Langium tries the longer keyword first, so `..` wins over the
  `.` of a property read.

### Why the curve is in square brackets

`(gentle)` after the output range is already legal, with another meaning:

```
-> -13..-14 (gentle)     →  -13 .. -(14 · gentle)     implicit multiplication
-> c..d (gentle)         →  c .. d(gentle)            a call of the function d
```

`Juxtaposition` multiplies two adjacent primaries, and `Primary` includes `'(' Expression ')'`
and a call (`src/moveby-lang.langium:167–174`). The parser gives no error. No expression starts
with `[`, so `[gentle]` has one reading.

| curve spelling | verdict | reason |
|----------------|---------|--------|
| `[gentle]` | **chosen** | One reading. No reserved word. It leaves `@` free for a chain form. |
| `with gentle` | lost | A reserved word inside a form made of symbols. |
| `@gentle` | lost | A later chain form may need `@`, which beat uses for a chain stop. |

### Linear lowering

```
u = (x - a) / (b - a)
if u <= 0 then c else if u < 1 then c + (d - c) * u else d
```

- The compiler binds `x`, `a`, `b`, `c`, `d` and `u` to slots. Each one runs once per
  evaluation.
- The slots are fresh for each `interpolate`. The compiler takes them from the unit's slot counter
  (`src/compile.ts`, `resolveUnit`). It enters no name for them.
- An inner `interpolate` can run after the outer one has stored some values. Shared slots would
  let the inner one overwrite them. A user name cannot reach a slot that has no name.
- When `a == b`, `u` is ±∞, or NaN at `x == a`. NaN fails both tests, so the result is `d`. The
  form becomes a step at `a`.
- A NaN input also gives `d`, for the same reason. Both evaluators give 0 for a comparison with NaN and branch on 0
  (`runtime/src/eval.rs:242–246`, `:272–275`; `src/evaluate.ts:196–200`, `:205–207`).
- A reversed input range (`b < a`) runs backward. A reversed output range (`d < c`) runs down.
  Neither needs a special case.
- The lowering uses no `min`, `max` or `clamp`, so D1 cannot reach it.

### Spring lowering

```
if u <= 0 then c else if u < 1 then d + (c - d) * $spring_gentle(u) else d

$spring_gentle(u) = y(S·u)
y(v)              = exp(-4v) (cos(Ωv) + (4/Ω) sin(Ωv))        Ω and S per curve
```

```
   y(v)    1 ┤╲
             │ ╲                      beat reads y at v = (x - a) / OVER
             │  ╲    ╱─╲
         0   ┼───╲──╱───╲───────┬──   moveby reads y at v = S · (x - a) / (b - a)
             0       1          S     S is the first point after which |y| ≤ 0.0001
                                │
                           moveby's b
```

- `y(v)` is the remaining part of the move. It is 1 at `v = 0`. It is the under-damped branch of
  `eval_segment` with no start speed (`spring.rs:65–76`).
- `S` stretches the curve. It is the point after which `|y|` stays at or below 0.0001, rounded up
  to three decimals.
- The compiler emits one helper for each curve that the program uses. Each use is one `Call`, so
  a scene with many springs does not repeat the closed form. This matters for `MAX_CODE`
  (`runtime/src/verify.rs:29–37`).
- The compiler computes `Ω` and `4/Ω` from the preset table in `f32`, in the order of
  `spring.rs:45–48` and `:68`. It folds `S` into those constants and writes them as literals.
  These are the compiler's constants, not the author's arithmetic.
- A helper name holds a `$`, so it cannot collide with a user name.
- A helper is not an output. The compiler builds the output table and the manifest from the
  declarations only (`src/compile.ts:623–680`).

| curve | ζ | Ω | past `d`, at most | peak at `u` | factor `S` | left at `b` |
|-------|---|---|-------------------|-------------|------------|-------------|
| `gentle` | 0.6390 | 4.8149 | 7.35% | 0.2870 | 2.273 | 0.00992% |
| `wobbly` | 0.4472 | 8.0000 | 20.79% | 0.1823 | 2.154 | 0.00990% |
| `stiff` | 0.6901 | 4.1952 | 5.00% | 0.3149 | 2.378 | 0.00999% |
| `noWobble` | 0.9971 | 0.3077 | none before `b` | — | 2.897 | 0.00996% |

The percentages are fractions of `|d − c|`. They are computed from `y` above, in `f64`. `S` is
checked on `[S, S + 10]` in steps of 0.00001.

### Options considered

| option | verdict | reason |
|--------|---------|--------|
| A new expression `interpolate` | **chosen** | One form covers beat's `EXPR … RANGE` and `SPRING(to …)`. It needs no new instruction. |
| Builtins `lerp(x, a, b, c, d)` and `spring_gentle(…)` | lost | Five positional arguments are easy to swap, and nothing on the page says which is which. A curve would need one builtin per preset. |
| Beat's own curve speed, forced to `d` at `b` | lost | A step at `b` of 0.64% to 8.96% of the move (owner, OQ2). |
| Beat's own curve speed, with no force at `b` | lost | The value reaches `d` after `b`. The owner's rule is exactly `d` at `b` (I2 (c)). |
| A new instruction per curve | lost | It touches `R`, `V` and `E`, and it owes a Proof A stack effect. The existing builtins already compute the curve. |
| `clamp` in the lowering | lost | D1: the evaluators disagree on a NaN, and `a == b` gives one. |

## Implementation Plan

Each vitest `-t` string is a `describe` block name in `test/compile.test.ts`. Every listed test
goes inside it.

### Phase 1 — the linear form

Build:

- the `Interpolate` rule with no curve clause, then `npm run langium:generate`;
- the linear lowering in `compile.ts`, with the compiler-made slots;
- `examples/interpolate.moveby`, then `node scripts/differential.mjs` to regenerate
  `runtime/tests/differential.rs`.

Test gate: `npx vitest run test/compile.test.ts -t "interpolate: linear"`, then `npm run check`.

- `the value is c before a, d after b, and on the line between`.
- `a reversed input range runs backward`.
- `a reversed output range runs down`.
- `when a equals b, the value is c before a and d from a onward`.
- `a bound reads a sibling property and another object's property`.
- `the output range reaches to the right: -> 0..1 + 5 ends at 6`.
- `0..10 and tree_1.z .. tree_1.z + 5 parse as ranges`.
- `a nested interpolate in the input or in a bound keeps the outer values`.
- `interpolate is legal in a field, a property, a let body and a WHEN value`.
- `interpolate is a reserved word`.

Comprehension gate topic: which branch of the lowering runs when `a == b` and `x == a`, and why.

### Phase 2 — the spring curves

Build:

- the curve clause `[name]`, then `npm run langium:generate`;
- the curve check in `compile.ts`, with a diagnostic that lists the known curves;
- the four helpers, emitted only when used;
- a spring line in `examples/interpolate.moveby`, then regenerate `runtime/tests/differential.rs`.

Test gate: `npx vitest run test/compile.test.ts -t "interpolate: curves"`, then `npm run check`.

- `with no curve, the form is linear`.
- `gentle matches the stretched closed form at u = 0.25, 0.5 and 0.75`.
- `every preset matches its own closed form at u = 0.25`.
- `wobbly peaks 20.79% past d at u = π/(8 × 2.154)`.
- `each curve leaves at most 0.01% of the move just before b`.
- `[linear] is the same as no curve`.
- `a curve clause closes the form: [gentle] + 5 is a parse error`.
- `every curve gives exactly c at and before a, and exactly d at and after b`.
- `an unknown curve is a diagnostic that lists the known curves`.
- `a curve name is not a reserved word: let stiff = 1 is legal`.
- `two uses of one curve emit one helper`.
- `a curve helper is absent from the result and the manifest`.

The spring tests compare with a relative tolerance, because `exp`, `cos` and `sin` are not
bit-identical between the evaluators (`CLAUDE.md` §10, Numbers). Each test states its measured
value.

Comprehension gate topic: what the factor `S` does inside `$spring_wobbly(u)`, and what changes at
`b` if it is 1.

### Phase 3 — the documentation

Build: a section on `interpolate` in `docs/02-language.md`, with the factor table and the two beat
ports below; the grammar header comment; one line in `README.md`.

Test gate: `npx vitest run test/compile.test.ts -t "docs"`, then `npm run check`.

- `every interpolate example in docs/02-language.md compiles`.

Comprehension gate topic: how `AT sign - 30m … OVER 15m` becomes the input range of a port.

```moveby-lang
// 1.beat-i.beat:45 — lateral BY SPRING(to -14m) OVER 15m, rest -13, trigger 30 m before the sign
state { position }
object cleverse = text("CLEVERSE") {
    s = 50,
    // beat's OVER 15 × the gentle factor 2.273 keeps beat's motion
    lateral = interpolate position: s - 30 .. s - 30 + 15 * 2.273 -> -13 .. -14 [gentle]
}
```

```moveby-lang
// 10.languages-selection.beat:105 — EXPR(motion_projectile(16, 0, t)) OVER 32.22m RANGE 0..1.565
state { position }
let motion_projectile e0 v0 t = e0 + v0 t - 4.9(t^2)
let start = 100    // a placeholder: this plan does not trace that line's trigger
out field elevation =
    let t = interpolate position: start .. start + 32.2222975719 -> 0 .. 1.5649215929
    in motion_projectile(16, 0, t)
```

## Requirements

Functional:

- [x] `interpolate x: a..b -> c..d` parses in every expression position.
- [ ] The value is exactly `c` at and before `a`, and exactly `d` at and after `b`, for every curve.
  Not met when the range is not empty, `a` is infinite, and the input is at `a`: D14.
- [ ] When `a == b`, the value is `c` before `a` and `d` from `a` onward, in both evaluators.
  Not met for `+0..-0` (D13), or for `+Infinity..+Infinity` (D14).
- [x] Each of the four curves matches its stretched closed form between `a` and `b`.
- [x] Just before `b`, each curve is within 0.01% of `|d − c|` from `d`.
- [x] A nested `interpolate` does not change the values of the outer one.
- [x] An unknown curve is a compile-time diagnostic. It names the known curves.
- [x] A curve name stays a legal user name.

Non-functional:

- [x] `runtime/src/op.rs`, `verify.rs` and `eval.rs` do not change.
- [x] One helper per curve that the program uses, and none for a curve that it does not use.
- [x] A curve helper does not appear in the result or in the manifest.
- [x] The differential test covers one linear and one spring `interpolate`.

## Non-goals

- **Spring chains** (`SPRING(via 7 -> @28m=4 -> @145m=0)`). The owner chose a later RFC (I1 (a)).
  The carried speed is plain arithmetic, so that RFC needs no new instruction either.
- **`LOOP`.** It has one use (`algorithm.beat`), and it needs a remainder builtin.
- **Time-driven springs** (`OVER 3 sec`). They need the time at which the trigger fired. That is
  the future `delta` keyword.
- **D1.** The owner ruled on 2026-10-25 that NaN propagates. The fix belongs to the Rust runtime,
  not to this plan.
- **A beat translator.** This plan gives the form. Porting the corpus is moveby's work.
- **The wasm backend.** The form lowers to existing instructions, so `wasm-backend` gets it with no
  extra work.

## Open Questions

None.

## Constraints

- **Commitment 1, no dependencies and no allocator** (`CLAUDE.md` §10). The runtime does not
  change.
- **Commitment 4, first-order** (§10). A curve is syntax, not a value. No function becomes a
  value, and `interpolate` takes no function argument.
- **Commitment 6, forward-only jumps** (§10). The lowering is nested `if`, which jumps forward.
- **Commitment 7, no simplification** (§10). The compiler lowers the form to a fixed shape. It
  computes the curve constants and the factor `S` from the preset table. It does not change the
  author's arithmetic.
- **Commitment 8, no run-time error** (§10). `a == b` has a defined value, the step at `a`.
- **The ceilings** `MAX_FUNCS 256` and `MAX_CODE 4096` (`runtime/src/verify.rs:29–37`). One helper
  per curve keeps a spring use to one `Call`.
- **The ceilings** `MAX_FRAME 64` and `MAX_CALLS 16` (`runtime/src/verify.rs:33`, `:35`). One
  `interpolate` takes six frame slots. A spring adds one level to the call path. The compiler does
  not check these limits. The Rust verifier rejects the program with `frame_overflow` or
  `call_depth_overflow` (`verify.rs:91–92`, `:134–137`), and `evaluate` accepts it. This plan does
  not change that.
- **Codegen** (`CLAUDE.md` §10, The test command). Run `npm run langium:generate` after each grammar
  edit.

## References

**Tier 2.**

- The damped harmonic oscillator, under-damped step response: peak at `Ω·v = π`, overshoot
  `exp(−πζ/√(1−ζ²))`. Any control-systems text, for example Ogata, *Modern Control Engineering*,
  §5-3.
- Arduino `map(value, fromLow, fromHigh, toLow, toHigh)` and d3 `scaleLinear().domain().range()`:
  the input range and the output range as two named pairs.

**Tier 3 — code, read on 2026-11-29.**

- `src/moveby-lang.langium:125–174`, `:180`; `src/compile.ts:178–179`, `:233`, `resolveUnit` at `:706`.
- `runtime/src/verify.rs:33–35`, `:91–92`, `:134–137`.
- `src/evaluate.ts:196–207`; `runtime/src/eval.rs:242–275`; `runtime/src/verify.rs:29–37`.
- `~/works/interactive-resume/packages/wasm-engine/src/spring.rs:19`, `:23`, `:34–48`, `:65–76`;
  `engine.rs:1461`.
- `~/works/interactive-resume/packages/beat-lang/packages/language/src/beat.langium` (`ShapeMotion`,
  `MetreSpringMotion`, `Preset`); `beat-to-road-objects.ts:948`.
- `~/works/interactive-resume/apps/resume/beats/`: `1.beat-i.beat:45`,
  `10.languages-selection.beat:98`, `:105`; the `SPRING`, `via` and `RANGE` counts.

**Tier 3 — the owner's answers, 2026-11-29.** On the interpolate decision page
(https://claude.ai/artifact/UkzGHnpN248BTjzhaocJjB): I1 (a) no chains first · I2 (c) force `d`
at `b` · I3 (a) linear · I4 (c) symbols · I5 (b) Rust follows NaN, which is the 2026-10-25 D1
ruling. Then OQ1 (a) `[gentle]` · OQ2 (b) stretch each curve.

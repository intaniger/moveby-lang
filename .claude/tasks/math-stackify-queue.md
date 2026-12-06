# ride · math-stackify · decision queue

Round 1 is answered. T3 fired on 2026-12-06 as an executive order (R8): "build
math-stackify.md. Do EVERY phase in one continuous run. Then do the VERIFICATION STAGE." The
build record lives on the board ([_index.md](_index.md), the `math-stackify` row and note).
This page is a view of the plan. The plan file is the source of truth.

**1** answered **0** open your picks: **1 of 2**

## What is left

Nothing. OQ1 was answered on 2026-12-06 and folded; T3 fired the same day as an executive
order. The state is the board's: the build ran, and T9 (approval) waits on the owner, with the
deferred comprehension question in the board's debt `D`.

## Words on this page

| word | meaning here |
|---|---|
| **list** | a math function in `src/math.ts`, written as one list of exact operations. `evaluate` runs it |
| **encoding** | what `encodeMath` makes of a list: the function body in the module |
| **the 2^32 run** | `test/proofs/math-exhaustive.mts`: every `f32` input of `sin`, `cos` and `exp`, through the list and through the encoding, compared bit for bit |

## Where the question sits

```
src/math.ts  (unchanged)          src/wasm.ts
SINF ──────────────────────┬────► encodeMath ──► stackify ──► module      ◄── built 2026-12-06
                           │
                           └────► runMath (evaluate)

the 2^32 run, 2026-12-01:   runMath(SINF) == module(SINF)                 0 differences
after phase 1:              runMath(SINF) == module(stackify(SINF))       ← OQ1 (c): the sample run
```

## Queue

| ID | Decision | Blocks | Status |
|---|---|---|---|
| [OQ1](#oq1) | Is the 2^32 run done again on the new encoding? | — | **answered 2026-12-06: (c)** |
| [T3](#t3) | Approve `math-stackify` | phase 1 | **fired 2026-12-06: the executive order** |

## The cards

---

**OQ1** · math-stackify · answered 2026-12-06: **(c)**

### Is the 2^32 run done again on the new encoding?

**The pick: (c), the sample.** Every special pattern, and every 64th pattern of the rest.
About 12 minutes on 6 workers, outside the gate. The result file and MATH-08 state the
coverage. Folded into the plan: Decision 5, the Phase 1 build, the Requirements, the Non-goals.

The result file `test/proofs/math-exhaustive.result.txt` and CASES row MATH-08 say: every
`f32` input of `sin`, `cos` and `exp`, 0 differences between `evaluate` and the module. That
holds for the module before this plan. After phase 1, `mathModule` encodes the rewritten list,
so the file describes a module that no longer ships.

What the gate covers on the new encoding, without the run:

| check | inputs |
|---|---|
| `sin, cos, exp and pow agree with evaluate bit for bit` | 4,000 values over every binade, 14 specials, every special pair for `^` |
| `each operation of the list gives the same bits …` | each operation alone, on its edge values |
| `e2e/features/math.feature` | one input of each reduction path, with one of the 28 inputs that recompute with two terms |
| the new `wasm: stackify` tests | 20,000 random patterns per function, and one hand-built list per condition of the rule |

The prototype gave 0 differences on 200,000 random inputs per function.

- **(a) Run it again before T7, and replace the result file.** Cost: about
  8.5 hours on 6 workers (about 51 core-hours), outside the gate. `src/math.ts` and
  `src/wasm.ts` must not change while it runs.
- **(b) Do not run it again.** MATH-08 and the header of `math-exhaustive.mts` say that they
  cover the encoding before this plan. Cost: on the new encoding, `sin`, `cos` and `exp` have
  only the samples of the gate. A fault on an input outside the samples can ship.
- **(c) Run a sample on the new encoding.** *(the pick)* Keep every special pattern: each zero,
  each infinity, all 2^24 subnormals, all 2^24 NaN patterns. Stride the rest of the bit space
  by 64: 131,072 visits in every exponent bin of each sign, about 12 minutes on 6 workers. The
  branches of each list split the input space into ranges, so the run reaches every path the
  rewrite touches, and the gate pins the exact boundary inputs (MATH-01, MATH-02). Cost: a
  check, not a proof. A fault on a pattern between the samples can ship.

Under any option, `^` has no exhaustive run (two arguments, so 2^64 pairs). MATH-07, the
proof of the reduction, still holds, because `src/math.ts` does not change.

---

**T3** · math-stackify · gate: `OQ = ∅`

### Approve `math-stackify`

**Fired 2026-12-06.** The owner's executive order approved the plan and ordered the build:
"build math-stackify.md. Do EVERY phase in one continuous run. Then do the VERIFICATION
STAGE." OQ1 was folded and OQ = ∅, so R8's two conditions held. The amended §10 sentence in
the plan's Constraints was approved with it. The build record is on the board.

---

## Your answers

Copy this block, or answer in a line:

```
T3  (approve math-stackify):   (x)  — fired 2026-12-06, the executive order
```

Sources: [math-stackify.md](math-stackify.md), the board (`_index.md`, row
`math-stackify`), and the session logs `session_log_20261202_math_stackify_plan.md`
and `session_log_20261206_math_stackify_oq1.md`. The answers
are yours.

*moveby-lang Handbook · Part 8 of 9 — Recipes*

# Add an instruction

**One end-to-end walkthrough of the change most likely to be made next.** Follow it in order. The
order matters, because step 2 is what tells you steps 3 and 4 are still owed.

[Index](README.md) · [1 Overview](01-overview.md) · [2 Language](02-language.md) ·
[3 Compiler](03-compiler.md) · [4 Bytecode](04-bytecode.md) ·
[5 Verification](05-verification.md) · [6 Runtime](06-runtime.md) ·
[7 Testing](07-testing.md) · **8 Recipes** · [9 Roadmap](09-roadmap.md)

---

## Contents

- [01 · The walk](#01--the-walk)
- [02 · Worked: add a `Floor` instruction](#02--worked-add-a-floor-instruction)
- [03 · Why the order is what it is](#03--why-the-order-is-what-it-is)
- [04 · Shorter recipe: add a builtin that already has an instruction](#04--shorter-recipe-add-a-builtin-that-already-has-an-instruction)
- [05 · The checklist](#05--the-checklist)
- [06 · Recipe: an oscillator](#06--recipe-an-oscillator)

---

## 01 · The walk

```
  Recipe: add an instruction
    1  src/compile.ts        — add the name to `Op`               ← tsc now fails five times
    2  npx tsc --noEmit      — read the five errors. They are the to-do list.
    3  src/verify.ts         — KNOWN, the operand check, and the stack effect in proofA
    4  src/evaluate.ts       — the interpreter arm
    5  src/wasm.ts           — the lowering, and its name in LOWERED  ← NO type help for LOWERED
    6  src/compile.ts        — emit it: a builtin entry, or an operator, or a form
    7  e2e/ + e2e/CASES.md   — a scenario that pins the published meaning, on both backends
    8  test/                 — the exact bytecode; a verifier case if the effect is new
    9  npm run check         — the gate
```

Steps 1 to 4 are enforced by the type check. Step 5 is half enforced: the lowering's `switch`
ends in a `never` arm, and `LOWERED` is a plain set of names.

```mermaid
flowchart TD
  S1["<b>1</b> compile.ts<br/>add the name to Op"]
  S2{"<b>2</b> tsc --noEmit"}
  S3["<b>3</b> verify.ts<br/>KNOWN · operands · Proof A"]
  S4["<b>4</b> evaluate.ts<br/>interpreter arm"]
  S5["<b>5</b> wasm.ts<br/>lowering + LOWERED"]
  S6["<b>6</b> compile.ts<br/>emit it"]
  S7["<b>7-8</b> a scenario + tests"]
  S9{"<b>9</b> npm run check"}

  S1 --> S2
  S2 -->|"5 errors: never, and a missing Record key"| S3
  S3 --> S4 --> S5 --> S6 --> S7 --> S9
  S9 -->|green| DONE(["done"])

  S2 -.->|"tsc finds these FOR you"| SAFE[["enforced"]]
  S5 -.->|"LOWERED: only the wasm run finds it"| RISK[["a throw from toWasm<br/>only a scenario catches it"]]

  style RISK fill:#f2e0e0,stroke:#7a3038
  style SAFE fill:#e0eadf,stroke:#3c6444
```

**Fig 1** Step 2 is the mechanism, not a formality. The verifier's table of names is a `Record`
over every `op`, and each `switch` over `Op` ends in a `never` arm, so `tsc` names exactly which
files still owe an answer.

---

## 02 · Worked: add a `Floor` instruction

A unary instruction. It rounds towards negative infinity.

### Step 1 · the name

`src/compile.ts`, in the `Nullary` union:

```ts
export type Nullary =
    | 'Add' | 'Sub' | 'Mul' | 'Div' | 'Mod' | 'Pow' | 'Neg'
    | 'Sin' | 'Cos' | 'Sqrt' | 'Abs' | 'Sign' | 'Exp' | 'Floor'
    …
```

### Step 2 · let the type check tell you what is owed

```
$ npx tsc --noEmit
src/evaluate.ts(693,23): error TS2322: Type '{ op: Nullary; }' is not assignable to type 'never'.
src/verify.ts(146,7): error TS2741: Property 'Floor' is missing in type '{ Push: true; … }'
  but required in type 'Record<"Call" | Nullary | "Push" | …, true>'.
src/verify.ts(205,23): error TS2322: Type '{ op: Nullary; }' is not assignable to type 'never'.
src/verify.ts(411,23): error TS2322: Type '{ op: Nullary; }' is not assignable to type 'never'.
src/wasm.ts(2426,27): error TS2322: Type '{ op: Nullary; }' is not assignable to type 'never'.
```

**Five errors. That is the to-do list.** Do not add a `default` arm to silence them. Part 4 §02
explains why no arm accepts by default.

### Step 3 · the verifier

`src/verify.ts`: add `Floor: true` to `KNOWN`, add `case 'Floor':` to the no-operand group of
`checkOperands`, and to the unary group of `proofA`:

```ts
            // Unary: rewrite in place.
            case 'Neg': case 'Sin': case 'Cos': case 'Sqrt': case 'Abs': case 'Sign': case 'Exp':
            case 'Floor':
                need(1);
                break;
```

`need(1)` is the guard that makes a malformed program fail at verification instead of reading
below the stack. Every pop needs one.

### Step 4 · the interpreter arm

`src/evaluate.ts`, in `runLeaf`:

```ts
            case 'Floor': un(stack, Math.floor); pc++; break;
```

`un` applies the function and rounds through `Math.fround`. **The `pc++` is not optional:** the
loop runs on an assignable counter, so an arm that forgets to advance it spins forever on that
instruction, and no type error appears.

### Step 5 · the module

`src/wasm.ts`: add `'Floor'` to `LOWERED`, and an arm to `translateFunc` that writes `f32.floor`
(opcode `0x8e`), which rewrites the top in place, as `Abs` and `Sqrt` do.

`LOWERED` is a set of names, so a missing entry is no type error: `toWasm` throws
`` `Floor` is not an instruction toWasm knows `` for any program that uses it. Step 7's scenario,
run on the wasm backend, is what finds it.

### Step 6 · emit it

For a builtin, one entry in the builtins table of `src/compile.ts`:

```ts
    floor: { arity: 1, op: 'Floor' },
```

### Step 7 · pin the published meaning, on both backends

A row in `e2e/CASES.md` and a scenario in `e2e/features/builtins.feature`:

```gherkin
  Scenario: floor rounds towards negative infinity
    Given the program:
      """
      out field a = floor(2.7)
      out field b = floor(-2.5)
      out field c = floor(-0)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", a is 2
    And in frame "f", b is -3
    And in frame "f", c is -0
```

The direction matters at a negative value: `-2.5` floors to `-3`, not to `-2`. Part 7 §05 is the
reason this step is not optional: an instruction that no example uses is invisible to a sweep.

### Step 8 · the tests that read bytecode

`test/compile.test.ts`: the emitted code of `floor(x)`. `test/verify.test.ts` covers the unary
stack effect already (`each operation takes its operands`); add `Floor` to its list.

### Step 9 · the gate

```bash
npm run check
```

---

## 03 · Why the order is what it is

| Step | Could it move? | Why not |
|------|----------------|---------|
| 1 before 2 | no | The name must exist for the type check to report it missing. |
| 2 before 3, 4 and 5 | no | Step 2 **is** the list of what 3, 4 and 5 owe. Skipping it means guessing. |
| 3 before 4 and 5 | yes, but | The verifier is what makes the paths' unchecked indexing safe. Writing a path first invites an arm with no guard behind it. |
| 6 after 1 | no | The builtins table is typed against `Nullary`, so the emitter will not compile first. |
| 7 before 9 | no | The wasm run of the scenario is the only check of `LOWERED`. |
| 9 last | no | It is the gate. |

> ### The one step the type check cannot help with
>
> Steps 3, 4 and the lowering of step 5 are enforced: `tsc` fails until each is answered.
>
> **`LOWERED` has no such help.** It is a `Set<string>`, so a missing name is not an error
> anywhere until `toWasm` meets the instruction. The failure is a throw from `toWasm`, and the
> behaviour suite's wasm run is what reaches it. That is why step 7 runs on both backends.

---

## 04 · Shorter recipe: add a builtin that already has an instruction

Nothing to add to the verifier or the paths. Two files.

```
  Recipe: expose an existing instruction as a builtin
    1  src/compile.ts     — one entry in BUILTINS (src/compile.ts:84)
    2  test/compile.test.ts — assert its value and its arity error
    3  npm test
```

For example, `Select` is in the instruction set and is reachable from the surface as
`select(edge, x, a, b)`. If it were not, adding it would be exactly these three steps.

---

## 05 · The checklist

Run this against the diff before presenting it.

- [ ] `npx tsc --noEmit` produced **no** `default` arm that accepts anywhere.
- [ ] The stack effect in `proofA` matches the number of pops in the interpreter arm.
- [ ] The interpreter arm advances `pc`.
- [ ] Every pop in the new arm has a matching `need(n)` in Proof A.
- [ ] The name is in `KNOWN`, in `LOWERED`, and in the lowering of `translateFunc`.
- [ ] `src/evaluate.ts` has an arm, and it rounds through `Math.fround`.
- [ ] The module computes the same bits as the interpreter arm.
- [ ] A scenario states the instruction's published meaning, including a sign or boundary case,
      and its row is in `e2e/CASES.md`.
- [ ] `npm run check` is green.
- [ ] Part 4's instruction table was updated, and the count in its §08 still matches.

---

## 06 · Recipe: an oscillator

The beat engine's `OSCILLATE` folds `time + phase` into one cycle, then reads the wave off the
fold. With `%` and `tau`, an oscillator is an ordinary `let`: no new form, no new instruction,
no state the language carries.

```
  time ──► + phase ──► rem_euclid(period) ──► ÷ period ──► u ∈ [0, 1) ──► wave(u) ──► × amp
```

The fold is `(time + phase) % period / period`, and it lands in `u ∈ [0, 1)`. `%` is the
Euclidean remainder, so a negative `phase` folds instead of escaping — a truncated remainder
would leave the triangle outside its amplitude. The engine's two waves:

```moveby-lang
dynamic { time }

// 0 at u = 0, peak at 0.25, trough at 0.75 — the engine's Triangle.
let osc_triangle time amp period phase =
    let u = (time + phase) % period / period in
    amp * (1 - 4 * abs((u + 0.25) % 1 - 0.5))

// The engine's Sine: sin(TAU · u). `2 * pi` gives the same bits; `tau` says one turn.
let osc_sine time amp period phase =
    amp * sin(tau * ((time + phase) % period / period))

object bobber = text("BOB") {
    y = osc_triangle(time, 2, 4, -3)
}

object floater = text("FLOAT") {
    y = osc_sine(time, 2, 4, -3)
}
```

Three facts carry the recipe:

- **`time` is a `dynamic` input the host writes.** The language gets no clock. The working
  program is `examples/oscillate.moveby`, and `test/wasm.test.ts` sweeps it over `[-10, 10]`,
  across zero in the fold, on both paths.
- **The fold makes the wave seamless.** Both waves give the same value at `u = 0` and at
  `u = 1`, so the wrap never snaps — including at a sum just below the period, where the fix
  rounds up to `|b|`.
- **`period` greater than 0 is the author's to keep.** `%` does not check it; the engine's own
  guarantee (O9 in the oracle) is not carried into the language.

Each property is one more leaf the host composes onto: add the oscillator's value to the
property's base value where the host reads the frame.

---

> Sources read for this part: `src/compile.ts`, `src/verify.ts`, `src/evaluate.ts`,
> `src/wasm.ts`, `test/verify.test.ts`, and `e2e/features/builtins.feature`.
>
> **Step 2 was executed, not drafted.** On **2026-12-01** `Floor` was added to `Nullary` alone,
> `npx tsc --noEmit` gave the five errors above, and the change was reverted. The other steps are
> the recipe as written, not a run. (An earlier version of this recipe, for the crate that the
> project retired, was executed through all its steps on 2026-10-03: `floor(2.7)` gave `2`,
> `floor(-2.5)` gave `-3`, and `floor(-0.1)` gave `-1`.)
>
> **Names and rules are stable. Line numbers move.**

*moveby-lang Handbook · Part 4 of 9 — The bytecode*

# Instruction reference

**All 32 instructions, each with its stack effect and its two obligations.** This part is a
reference. Read §01 and §02 first, then use the tables.

[Index](README.md) · [1 Overview](01-overview.md) · [2 Language](02-language.md) ·
[3 Compiler](03-compiler.md) · **4 Bytecode** ·
[5 Verification](05-verification.md) · [6 Runtime](06-runtime.md) ·
[7 Testing](07-testing.md) · [8 Recipes](08-recipes.md) · [9 Roadmap](09-roadmap.md)

---

## Contents

- [01 · The shape of a program](#01--the-shape-of-a-program)
- [02 · The two obligations every instruction carries](#02--the-two-obligations-every-instruction-carries)
- [03 · Operands](#03--operands)
- [04 · Arithmetic](#04--arithmetic)
- [05 · The twelve builtins](#05--the-twelve-builtins)
- [06 · Comparison](#06--comparison)
- [07 · Control flow](#07--control-flow)
- [08 · The complete stack-effect table](#08--the-complete-stack-effect-table)
- [09 · The limits](#09--the-limits)

---

## 01 · The shape of a program

`Bytecode`, in `src/compile.ts`. The fields that a path reads:

```ts
interface Bytecode {
    code: Op[];               // one flat array, every function concatenated
    funcs: Func[];            // each output names its own leaf function
    recordWidth: number;      // width of the whole input record
    dynamicFields: string[];  // the dynamic input paths, in slot order
    usingInputs: string[];    // the using input paths, in the slots after them
    blocks: BlockEntry[];     // the WHEN blocks that use `delta`, in step order
    outputs: OutputEntry[];   // each field, and each object with its leaves and its kind
}

interface Func {
    name: string;
    entry: number;            // index into `code` of the first instruction
    len: number;              // instruction count, including the trailing Ret
    arity: number;            // parameter count
    frame: number;            // frame slots: parameters first, then locals
}

interface BlockEntry {
    cond: number;             // index into `funcs` of the block's condition function
    at: string; when: number; // the block's line and file index
    fields: { name: string; slot: number; snap: number }[];  // one per field the block names
}
```

`recordWidth` is the width of the whole record: the dynamic inputs, then the using inputs, then
the snapshot slots of `blocks`. A program with no `delta` has `blocks: []`. The instance holds the
snapshot values between frames (Part 6 §09).

**The read-set of a leaf.** Each output value is one leaf function. The output table gives each
leaf a `reads` array: every slot of the input record the leaf can read, in ascending order and
each once. A leaf reads the record only through `LoadInput`, so the set holds the slots in its own
code and in the code of every function it calls, through any depth and in either arm of every
branch. The compiler derives it from the linked code, after stage 6, and the instance uses it to
skip a leaf whose inputs did not change (Part 6 §10). The verifier walks the code itself and
refuses a `reads` that differs (`read_set_mismatch`, Part 5 §05).

```
   code: one flat array. `funcs` carves it into windows.

   ┌──────────────── main ────────────────┬──────── double ────────┐
   │ 0    1    2                          │ 3    4    5    6       │
   │ Push Call Ret                        │ Load Push Mul  Ret     │
   └──────────────────────────────────────┴────────────────────────┘
     funcs[0] = { entry: 0, len: 3, … }     funcs[1] = { entry: 3, len: 4, … }
                                                      ↑
                                            a Call target is an ENTRY index,
                                            never an offset
```

Two conventions carry weight.

| Convention | Why | What breaks if ignored |
|------------|-----|------------------------|
| An output names its leaf by index into `funcs` | `src/evaluate.ts` and `$fill` start each leaf at `funcs[func].entry` | A wrong index runs the wrong function; the verifier refuses one past the table (`output_out_of_range`) |
| Every target is an **absolute index** into `code`, not an offset | One addressing mode, so `verify` needs no offset arithmetic | A target computed as an offset points into a different function |

---

## 02 · The obligations every instruction carries

Adding an instruction is not a one-file change. Each member of `Op` owes its stack effect to the
verifier, an arm to the interpreter, and a lowering to the module, and they must agree.

```mermaid
flowchart TD
  OP["<b>src/compile.ts</b><br/>the Op type"]
  PA["<b>src/verify.ts</b><br/>KNOWN + proofA<br/><i>the stack effect</i>"]
  EV["<b>src/evaluate.ts</b><br/>runLeaf<br/><i>the interpreter</i>"]
  WM["<b>src/wasm.ts</b><br/>translateFunc<br/><i>the module</i>"]

  OP -->|"Record over every op + never arm<br/>⇒ TYPE ERROR"| PA
  OP -->|"never arm<br/>⇒ TYPE ERROR"| EV
  OP -->|"never arm<br/>⇒ TYPE ERROR"| WM
  PA -->|"proves the indices<br/>the paths do not check"| EV
  PA --> WM
```

**Fig 1** Each obligation is enforced by `npx tsc --noEmit`, the first step of `npm run check`.
What no type can enforce is that the interpreter and the module compute the same bits: the
behaviour suite on both backends and the sweeps of `test/wasm.test.ts` hold that.

> ### No `default` arm accepts
>
> The verifier's table of instruction names is a `Record` over every `op`, and each `switch` over
> `Op` in `src/verify.ts`, `src/evaluate.ts` and `src/wasm.ts` ends in a `never` arm.
>
> A `default` would be shorter. It would also mean a new instruction verifies with no stack
> effect and evaluates as a no-op. The proof would then be wrong rather than absent, which is
> worse.
>
> So the `never` arm is the mechanism. Add a member to `Op` and `tsc` fails in each file until it
> is answered. Keep it that way. `CLAUDE.md` §10 records this under Craft rules. Part 8 is the
> recipe that walks it.

### `Call` is the one to be careful with

Its stack effect is **pop `arity`, push 1**. `src/verify.ts` (the `Call` arm of `proofA`)

That is correct **only because every callee is checked on its own**: Proof A requires each
function's `Ret` to find exactly one value, and Proof B requires the call graph to have no cycle.
Proof A treats a call as a single instruction and never looks inside the callee.

Write that sentence next to any change to `Call`, or the proof and the paths drift apart.

---

## 03 · Operands

| Instruction | Immediate | Stack effect | Reads | Where |
|-------------|-----------|--------------|-------|------|
| `Push(value)` | the literal, rounded to `f32` | +1 | — | `Op` |
| `LoadInput(index)` | field index | +1 | `state[i]` | `Op` |
| `LoadLocal(index)` | frame slot | +1 | `frame[fp + i]` | `Op` |
| `StoreLocal(index)` | frame slot | −1 | pops into `frame[fp + i]` | `Op` |

`LoadInput` and `LoadLocal` both read an array that no path bounds-checks: the record in the
module's memory, the frame in the interpreter. Proof A checks the index against `recordWidth` and
against the function's `frame` (`bad_state_index`, `bad_local_index`).

---

## 04 · Arithmetic

Seven instructions. All consume from the top of the stack.

| Instruction | Stack effect | Meaning | Where |
|-------------|--------------|---------|------|
| `Add` `Sub` `Mul` `Div` | −1 | the two operands, in postfix order | `Op` |
| `Mod` | −1 | the Euclidean remainder, `f32::rem_euclid`. The surface spells it `%`; `x % 0` gives `NaN`, no trap. | `Op` |
| `Pow` | −1 | The surface spells it `^`. The language defines it as musl's `powf`, written as a list of exact operations in `src/math.ts`; `evaluate` runs that list, and `toWasm` encodes it into the module, so the two give the same bits. | `Op` |
| `Neg` | 0 | rewrites the top in place | `Op` |

> ### `Div` by zero does not trap, and that is why the language has one number type
>
> The `Div` arm divides two `f32` values. Division by zero gives an infinity, and the program
> continues.
>
> That is an IEEE-754 property, not a check. There is no guard in the evaluator and none is
> needed.
>
> **Integer division is different.** In WebAssembly, `i32.div_s` *traps* on divide-by-zero and on
> `MIN / -1`. A trap is an error during a frame.
>
> So adding an `int` type would introduce a trap path into code that must not trap. Part 1 §07
> states the open decision and the three answers to it. This instruction is where the cost lands.

---

## 05 · The twelve builtins

| Instruction | Arity | Stack effect | Definition | Where |
|-------------|-------|--------------|------------|------|
| `Sin` `Cos` `Sqrt` `Abs` `Exp` | 1 | 0 | the named function | `Op` |
| `Sign` | 1 | 0 | `-1`, `0`, or `1`. **`Sign(0)` is `0`.** | the `Sign` arm |
| `Max` `Min` | 2 | −1 | the larger or smaller | `Op` |
| `Step` | 2 | −1 | `step(edge, x)` = `0.0` when `x < edge`, else `1.0` | the `Step` arm |
| `Mix` | 3 | −2 | `mix(a, b, t)` = `(1 - t) * a + t * b`, each step rounded to `f32` | the `Mix` arm |
| `Clamp` | 3 | −2 | `clamp(x, lo, hi)`; a `NaN` operand gives `NaN` | the `Clamp` arm |
| `Select` | 4 | −3 | `select(edge, x, a, b)` = `a` when `x < edge`, else `b` | the `Select` arm |

### Argument order on the stack

Postfix pushes arguments left to right, so the **last** argument is on top. The evaluator reads
them in reverse.

```
   mix(a, b, t)   emits:  <a> <b> <t> Mix

   stack before Mix          stack after Mix
   ┌─────┐ top              ┌─────┐ top
   │  t  │                  │ res │
   ├─────┤                  └─────┘
   │  b  │                   res = (1-t)*a + t*b
   ├─────┤
   │  a  │
   └─────┘
```

The `Mix` arm of `src/evaluate.ts` pops `t`, then `b`, then `a`. The module reads them in the same
order, from three locals.

> ### `Step`, `Mix` and `Select` are branches written as arithmetic
>
> `mix(a, b, step(e, x))` gives `a` when `x < e` and `b` otherwise. That is an `if`.
>
> The difference is cost. The arithmetic form computes **every** arm on every call and then
> discards the arms it did not want. A real `if` evaluates one arm and jumps over the rest.
>
> These three instructions exist because the surface language offers the builtins. **Prefer `if`
> for a real choice.** Part 2 §05 says the same thing from the surface side.
>
> One case where the arithmetic form is better: an arm that is cheap and total. Three instructions
> with no jump can beat a compare plus two jumps.

---

## 06 · Comparison

| Instruction | Stack effect | Result | Where |
|-------------|--------------|--------|------|
| `Lt` `Gt` `Le` `Ge` `Eq` | −1 | `1.0` for true, `0.0` for false | `Op` |

A truth value is one `f32`. So the value representation needs no tag, and `if` costs no extra
machine word. The `cmp` helper of `src/evaluate.ts` produces it.

`JumpIfFalse` tests against `0.0` exactly: only `0` and `-0` take the jump, and `NaN` falls
through. The module uses `f32.ne 0` for the same rule.

---

## 07 · Control flow

| Instruction | Immediate | Stack effect | Where |
|-------------|-----------|--------------|------|
| `Jump(target)` | absolute target | 0 | `Op` |
| `JumpIfFalse(target)` | absolute target | −1 | `Op` |
| `Call { target, arity, fpDelta }` | three fields | −`arity`, +1 | `Op` |
| `Ret` | — | leaves exactly 1 | `Op` |

### Both jumps are forward only

`record` in `src/verify.ts` rejects a target that is not strictly greater than the jump's own
index (`backward_jump`).

```mermaid
flowchart LR
  subgraph ok["accepted"]
    A1["pc 3<br/>JumpIfFalse(6)"] --> B1["pc 6"]
  end
  subgraph bad["rejected — backward_jump"]
    A2["pc 1<br/>Jump(0)"] --> B2["pc 0"]
    B2 -.->|"loops forever"| A2
  end
```

**Fig 2** The language has no loop form and no recursion, so no legal program needs a backward
jump. Accepting one would let malformed bytecode spin forever inside one call, and the interpreter
has no iteration counter. `src/verify.ts` (`record`)

### `Call` passes arguments through the frame

```
   main calls double(21)         main.frame = 0, double.frame = 1

   before Call                   after Call
   ─────────────────             ──────────────────────────────
   stack: [21.0]                 stack: []
   frame: [ … ]                  frame: [21.0]        ← copied from the stack
   fp = 0                        fp = 0 + fpDelta(0) = 0
   calls: []                     calls: [{ pc: 2, fp: 0 }]
   pc = 1                        pc = 3               ← double's entry
```

The `Call` arm of `src/evaluate.ts` does this in five steps: take the arguments off the operand
stack, save the return site, move `fp`, copy the arguments into the callee's window, and jump. In
the module, a call is a wasm `call`, and the arguments are the callee's parameters.

> ### The return stack saves two words, not one
>
> The `Call` arm stores `{ pc, fp }`. A naive version would store only `pc`.
>
> Then `Ret` could restore where to continue but not **which frame window to continue in**. The
> caller would read the callee's locals, and the bug would appear only in a function that both
> calls something and has a local of its own.
>
> The `Ret` arm restores both. The test
> `fpDelta is the caller frame size, so a caller with locals offsets the callee` in
> `test/compile.test.ts` is the one that would catch a regression here.

### `Ret` leaves its result on the operand stack

It does not move the value. The callee's single result is already where the caller's operand
would be, which is why `Call`'s net effect is "+1".

When the return stack is empty, `Ret` ends the leaf and returns `stack[0]`.

---

## 08 · The complete stack-effect table

Every instruction, in one place. Use this when writing a prover arm or an evaluator arm.

| Group | Instructions | Needs on stack | Effect |
|-------|--------------|----------------|--------|
| push | `Push` `LoadInput` `LoadLocal` | 0 | **+1** |
| store | `StoreLocal` | 1 | **−1** |
| binary | `Add` `Sub` `Mul` `Div` `Mod` `Pow` `Max` `Min` `Step` `Lt` `Gt` `Le` `Ge` `Eq` | 2 | **−1** |
| unary | `Neg` `Sin` `Cos` `Sqrt` `Abs` `Sign` `Exp` | 1 | **0** |
| ternary | `Mix` `Clamp` | 3 | **−2** |
| quaternary | `Select` | 4 | **−3** |
| jump | `Jump` | 0 | **0**, then the path ends |
| branch | `JumpIfFalse` | 1 | **−1**, then the path continues |
| call | `Call` | `arity` | **−arity, +1** |
| return | `Ret` | exactly 1 | the path ends |

Counts: 4 operand, 7 arithmetic, 12 builtin, 5 comparison, 4 control flow. **32 total.**
`Op` in `src/compile.ts`

Proof A reads this table in `proofA` (`src/verify.ts`). The interpreter reads it in `runLeaf`
(`src/evaluate.ts`), and the module in `translateFunc` (`src/wasm.ts`).

---

## 09 · The limits

**The verifier has no size limit.** The crate this project retired on 2026-12-01 had six:
4,096 instructions, 32 operands, 64 frame slots, 16 call levels, 256 functions and 256 snapshot
slots. They refused programs that the behaviour suite runs, and the owner chose to drop them
(`retire-runtime`, OQ6). A very large program can make a path use much time and memory.

A module has the engine's limits, and the depth bound. `toWasm` checks them and refuses with a
diagnostic (Part 6 §05):

| Limit | Value | Refusal |
|-------|-------|---------|
| parameters of one function | 1,000 | `too_many_params` |
| locals of one function, its parameters included | 50,000 | `too_many_locals` |
| bytes of one function body | 7,654,321 | `body_too_long` |
| the costliest call path | half the stack Node gives a module, 248,588 bytes | `depth` |

The program still runs on `init` and `evaluate`.

---

> Sources read for this part: `src/compile.ts` (`Op`, `Bytecode`), `src/verify.ts`,
> `src/evaluate.ts` (`runLeaf`), and `src/wasm.ts` (`translateFunc`, `moduleLimits`). The 32 count
> in §08 was taken by counting the members of `Op`, not from a comment. Stack effects were read
> from `proofA`, and each one was cross-checked against the matching arm of `runLeaf`. Line
> references point at the source as read on **2026-12-01**. **Names and rules are stable. Line
> numbers move.**

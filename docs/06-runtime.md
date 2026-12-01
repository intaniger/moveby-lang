*moveby-lang Handbook · Part 6 of 9 — The runtime*

# The evaluate band

**Everything that happens on every call. No memory is allocated.** This part is the dispatch loop.
It is the only code that runs more than once per program.

[Index](README.md) · [1 Overview](01-overview.md) · [2 Language](02-language.md) ·
[3 Compiler](03-compiler.md) · [4 Bytecode](04-bytecode.md) ·
[5 Verification](05-verification.md) · **6 Runtime** ·
[7 Testing](07-testing.md) · [8 Recipes](08-recipes.md) · [9 Roadmap](09-roadmap.md)

---

## Contents

- [01 · The loop](#01--the-loop)
- [02 · The three arrays and the three pointers](#02--the-three-arrays-and-the-three-pointers)
- [03 · Why a program counter and not an iterator](#03--why-a-program-counter-and-not-an-iterator)
- [04 · A call, step by step](#04--a-call-step-by-step)
- [05 · A traced frame](#05--a-traced-frame)
- [06 · The four guarantees](#06--the-four-guarantees)
- [07 · The one runtime error](#07--the-one-runtime-error)
- [08 · The reference evaluator in TypeScript](#08--the-reference-evaluator-in-typescript)
- [09 · The snapshot step](#09--the-snapshot-step)
- [10 · The leaf cache of the TypeScript instance](#10--the-leaf-cache-of-the-typescript-instance)

---

## 01 · The loop

`run` is one `while`-shaped loop over a program counter. `runtime/src/eval.rs:83`

```rust
fn run(p: &Program, state: &[f32]) -> f32 {
    let mut stack = [0.0f32; MAX_STACK];              // eval.rs:84
    let mut frame = [0.0f32; MAX_FRAME];              // eval.rs:85
    let mut calls = [Resume { pc: 0, fp: 0 }; MAX_CALLS];  // eval.rs:86

    let mut top = 0usize;   // live operand count          eval.rs:88
    let mut fp  = 0usize;   // base of the frame window     eval.rs:89
    let mut rp  = 0usize;   // live return-stack entries     eval.rs:90
    let mut pc  = p.funcs[0].entry as usize;                // eval.rs:91

    loop {
        match p.code[pc] { … }    // 31 arms, no wildcard   eval.rs:93
    }
}
```

Every arm does two things: it changes the operand stack, and it moves `pc`. The arithmetic arms
add 1 to `pc`. The control-flow arms assign it.

---

## 02 · The three arrays and the three pointers

```
   stack: [f32; 32]        operands                 bounded by Proof A
   ┌────┬────┬────┬────┬───
   │    │    │    │    │ …          top ──→ one past the live region
   └────┴────┴────┴────┴───              the top VALUE is stack[top - 1]

   frame: [f32; 64]        params + locals          bounded by Proof B
   ┌─────────────┬─────────────┬───
   │ main's win  │ callee's win│ …      fp ──→ base of the RUNNING window
   └─────────────┴─────────────┴───           a local is frame[fp + slot]
     ↑ fp = 0      ↑ fp = 0 + fp_delta

   calls: [Resume; 16]     return sites            bounded by Proof B
   ┌──────────────┬───
   │ { pc, fp }   │ …              rp ──→ one past the live region
   └──────────────┴───
```

All three are **stack-allocated inside `run`**, sized from the `pub const` ceilings in
`runtime/src/verify.rs:29-37`. Total footprint: 32×4 + 64×4 + 16×8 = **512 bytes**.

| Array | Size | Why this array and not a `Vec` |
|-------|------|--------------------------------|
| `stack` | 128 B | A `Vec` would allocate on first push. Proof A already bounds the depth, so a fixed array needs no growth path. |
| `frame` | 256 B | The same argument. Proof B bounds it. |
| `calls` | 128 B | Holds two words per entry. See §04 for why both are needed. |

> ### The arrays are sized from the ceiling, not from the program
>
> `run` allocates `MAX_STACK` slots even for a program that needs 3.
>
> That wastes stack space. The alternative is to size from `Bounds`, which would need a `Vec` or a
> const generic, and a `Vec` allocates.
>
> 512 bytes on a call stack is cheaper than one heap allocation, so the ceiling wins. A host that
> wants the real numbers reads `Verified::bounds()`, which reports what the program actually
> needs. `runtime/src/eval.rs:65`

---

## 03 · Why a program counter and not an iterator

This is the one change that the branch instructions require.

```rust
// What a flat expression evaluator looks like — no branches, so an iterator works:
for instr in &program.instrs {
    match *instr { … }
}

// What moveby-lang needs — `pc` is assignable, so a jump is possible:
let mut pc = p.funcs[0].entry as usize;
loop {
    match p.code[pc] {
        Op::Jump(t)        => { pc = t as usize; }                     // eval.rs:250
        Op::JumpIfFalse(t) => { top -= 1;
                                pc = if stack[top] == 0.0 { t as usize }
                                     else { pc + 1 }; }                // eval.rs:253
        …
    }
}
```

**An iterator cannot jump.** `for instr in slice` yields each element once, in order. There is no
way to redirect it to index 36. So the loop shape is not a style choice — it follows directly from
having `Jump` in the instruction set.

The cost is that every arm must now advance `pc` itself. A missing `pc += 1` is an infinite loop
on that instruction, and the compiler gives no warning. That is the price of the assignable
counter.

---

## 04 · A call, step by step

`Op::Call` does five things in order. `runtime/src/eval.rs:258`

```mermaid
sequenceDiagram
  participant S as stack
  participant C as calls
  participant F as frame
  participant P as pc / fp

  Note over S: arguments are on top, pushed left to right
  S->>S: 1 · top -= arity
  P->>C: 2 · push Resume { pc: pc+1, fp }
  P->>P: 3 · fp += fp_delta
  S->>F: 4 · copy arity values into frame[fp..fp+arity]
  P->>P: 5 · pc = target
```

**Fig 1** The order matters. Step 1 must come before step 4, because step 4 copies from the region
step 1 just released. And step 3 must come before step 4, because step 4 writes at the new `fp`.
`runtime/src/eval.rs:258-272`

`Op::Ret` undoes it. `runtime/src/eval.rs:274`

```
   rp == 0   →  the entry function has returned. Return stack[0].    eval.rs:275
   rp  > 0   →  rp -= 1
                pc = calls[rp].pc
                fp = calls[rp].fp
```

**`Ret` does not move the result.** The callee's single value is already at the top of the operand
stack, which is exactly where the caller's operand belongs. That is why `Call`'s net stack effect
is "pop `arity`, push 1" and why Proof A can treat a call as one instruction.

> ### The return stack saves two words, and one would be a real bug
>
> `runtime/src/eval.rs:262` stores a `Resume { pc, fp }`.
>
> A version that saved only `pc` would compile and pass most tests. `Ret` would restore where to
> continue, but not **which frame window to continue in**. The caller would then read the callee's
> locals.
>
> The bug would appear only in a function that both calls something **and** has a local of its
> own, because `fp_delta` is zero otherwise and the stale `fp` would happen to be right.
>
> The test that would catch it is
> `fpDelta is the caller frame size, so a caller with locals offsets the callee` in
> `test/compile.test.ts`. It compiles `let main = let k = 5 in twice(k)`, where the caller's frame
> is 1.

---

## 05 · A traced frame

One call of `let main = if s < 10 then 1 else 2`, with `s = 30`. The bytecode is the one Part 3
§08 asserts.

| pc | instruction | stack after | top | what happened |
|----|-------------|-------------|-----|---------------|
| 0 | `LoadInput(0)` | `[30.0]` | 1 | read `s` from the record |
| 1 | `Push(10)` | `[30.0, 10.0]` | 2 | — |
| 2 | `Lt` | `[0.0]` | 1 | 30 < 10 is false, so `0.0` |
| 3 | `JumpIfFalse(6)` | `[]` | 0 | pops the test; it is false, so `pc` becomes 6 |
| 6 | `Push(2)` | `[2.0]` | 1 | the `else` arm |
| 7 | `Ret` | `[2.0]` | 1 | `rp` is 0, so return `stack[0]` = **2.0** |

Five instructions ran. Indices 4 and 5 — the `then` arm and its `Jump` — were never reached.

That is the difference between a real branch and the arithmetic form in Part 4 §05. A
`mix`/`step` encoding would have computed both arms and discarded one.

---

## 06 · The four guarantees

| Guarantee | Why it holds | What would break it |
|-----------|--------------|---------------------|
| **No allocation** | Three fixed arrays, stack-allocated. A call copies `arity` floats and writes two words. | Any `Vec`, `Box`, or `String` in the loop. |
| **No panic** | Proof A bounds `top`. Proof B bounds `fp` and `rp`. So every index is in range by construction, and `run` returns `f32` rather than `Result`. | A new instruction whose prover arm disagrees with its evaluator arm. |
| **The loop ends** | Jumps are forward-only, and the call graph is acyclic. `pc` cannot return to an index it already left inside one call. | Accepting a backward jump. There is no iteration counter to fall back on. |
| **One pass, `O(instructions)`** | Each instruction costs one array index, one match arm, and one `pc` write. | Nothing in the current design. |

`#![forbid(unsafe_code)]` at `runtime/src/lib.rs:42` keeps the first two honest. A bounds failure
would be a Rust panic, not memory corruption — so a wrong proof is loud, not silent.

> ### `run` returns `f32`, not `Result`, and that is a claim
>
> Most evaluators return a result type. This one does not.
>
> The signature is the claim: **every fault was already rejected.** A `Result` here would invite a
> caller to handle an error that cannot occur, and it would hide which layer owns the guarantee.
>
> The one fault that **can** occur at call time is handled one level up, in §07, because it is a
> property of the call and not of the program.

---

## 07 · The one runtime error

`Verified::eval` checks the STATE record length, then calls `run`.
`runtime/src/eval.rs:74`

```rust
pub fn eval(&self, state: &[f32]) -> Result<f32, EvalError> {
    if state.len() < self.program.record_width as usize {
        return Err(EvalError::InputTooShort);
    }
    Ok(run(&self.program, state))
}
```

`EvalError` has exactly one variant. `runtime/src/eval.rs:34`

| Code | When | Why it cannot be proven away |
|------|------|------------------------------|
| `input_too_short` | The caller passed fewer fields than the program declares | The record arrives at **call** time. `verify` sees the program, not the call. |

Proof A already checked that every `LoadInput(i)` has `i < record_width`. So one length check at
the top of `eval` covers every read in the whole program, and `run` needs no per-read guard.

---

## 08 · The reference evaluator in TypeScript

A second evaluator exists at `src/evaluate.ts:28`. It is not the shipped path.

| | Rust, `runtime/src/eval.rs` | TypeScript, `src/evaluate.ts` |
|---|---|---|
| Role | ships | reference, for tests and differential checking |
| Arrays | fixed, 512 bytes | `number[]`, grows |
| Termination | proven: forward jumps + acyclic graph | trusted: the compiler emits only forward jumps over an acyclic graph |
| Precision | `f32` natively | `f64`, rounded through `Math.fround` at `src/evaluate.ts:18` |

The TypeScript side exists so the front end can be tested without a Rust toolchain. Part 7 §03
describes the harness that keeps the two together. Until 2026-11-30 this side also carried a
fixed step ceiling of 1 000 000; D15 showed it firing on a legal program, whose work grows with
the path count of its call graph and is therefore unbounded, so it came off — every error must
come from compile or verify time.

> ### The two evaluators are bit-exact except for five instructions
>
> `src/evaluate.ts:18` rounds every arithmetic result with `Math.fround`, so `Add`, `Sub`, `Mul`,
> `Div`, the comparisons, the branches and the calls all agree **bit for bit** with the Rust
> runtime.
>
> `Sin`, `Cos`, `Sqrt`, `Exp` and `Pow` do not. The language defines `sin`, `cos`, `exp` and `pow`
> as musl's `f32` algorithms, written as a list of exact operations in `src/math.ts`.
> `evaluate` runs that list, and `toWasm` encodes it into the module, so those two agree bit
> for bit. Rust's `f32::cos` and its siblings use a different algorithm. The
> two can differ in the last bit.
>
> **This is why the differential harness uses a relative tolerance and not equality.** The reason
> is written at the top of the generated test file. Do not tighten it: a real fault — a wrong
> branch, a wrong frame slot, a mispatched jump — moves the result by orders of magnitude, not by
> one bit.

---

## 09 · The snapshot step

A program that uses `delta` gives frames that depend on the frames drawn before it. The runtime's
share of that is `Verified::step`, which the host calls once per frame before it evaluates any
output. `runtime/src/eval.rs`

```rust
let mut snaps = Snapshots::new();          // the host keeps it between frames
let mut record = vec![0.0; record_width];   // [ dynamic | using | room for snapshot slots ]
loop {
    record[0] = read_state_from_the_page();
    v.step(&mut record, &mut snaps)?;
    let y = v.eval(output, &record)?;
}
```

`step` runs each block's condition function, in table order, with the same `!= 0.0` test the
branches use: `NaN` is on, `-0` is off. On a **rising edge** — the first frame whose condition
holds after a frame on which it did not — it copies each field's value into its snapshot. A block
that is on gets its snapshot slots written from the stored values, so the outputs read a record
that is final before the first leaf runs. A block that is off writes nothing, so its slots keep
their stale values until the next rising edge overwrites them — and nothing reads them while the
block is off, because every `delta` read sits behind the block's own condition.

`Snapshots` is fixed memory: one flag per block, one stored value per snapshot slot, private
fields, `reset()` and read accessors. `step` allocates nothing, and its only failure is a record
that is too short — `InputTooShort`, the same one error `eval` has. Every index it touches is in
range because the block-table check passed (Part 5 §05).

The TypeScript instance at `src/evaluate.ts` does the same step inside `draw`, and holds the
`Snapshots` for you. A program with no `delta` has no table, and its `draw` and frames are exactly
what they were before.

---

## 10 · The leaf cache of the TypeScript instance

`Instance.draw` (`src/evaluate.ts`) does not run every leaf in every frame. The compiler gives
each leaf a **read-set**: the slots of the input record its code can read, through every call and
in either arm of every branch (`Bytecode.outputs[*].reads`, Part 4 §01). The instance keeps the
record of the frame before, and the last value of each leaf.

```
draw(state)
  ├─ record     = declared dynamic inputs | using values | snapshot slots
  ├─ step       (§09, a `delta` program only) — before the change test
  ├─ changed[i] = !Object.is(record[i], last[i])
  └─ for each leaf, in output order:
        the first frame, or a changed slot in reads(leaf)  ─► run it, and store its value
        otherwise                                          ─► take the stored value
```

| Rule | Why | What breaks if ignored |
|------|-----|------------------------|
| The change test is `Object.is`, not `===` | `+0` and `-0` are different inputs: `1 / s` gives `Infinity` and `-Infinity`. `NaN` is the same input as `NaN`. | `===` returns the `+0` frame for a `-0` frame, and never skips a leaf that reads a `NaN` slot. |
| The read-set is a fact of the code, not of the run | a slot that only the untaken arm reads can be read in the next frame | the arm shows the value from before the slot changed |
| `changed` is built after the step | a leaf that reads `delta f` reads only the snapshot slot, and the step writes it | a rising edge is missed, and the leaf keeps its base value |
| A short record is refused before the step | the step writes into the record, and a short one has its slots in the wrong places | a refused frame returns a result, and stores a wrong snapshot (D18) |

A leaf is a function of the record alone, so the stored value of a skipped leaf is the value a
run would give. `evaluate` stays stateless, and it is the oracle: `test/compile.test.ts` draws
200 seeded frames of every example, and compares each frame with a fresh `evaluate`, bit for
bit.

A changed leaf that reads an unchanged leaf takes the stored value too. Before the frame runs,
the value of each unchanged leaf goes into the frame's memo, so the reader's `Call` costs one
read.

`instance.stats()` gives three totals per leaf since `init`, under its path (the output name, or
`object.property`): `runs`, `skips` and `calls`. `runs + skips` is the number of frames. `calls`
counts the entries into a leaf through a `Call` that found nothing in the memo: the first reader
of a leaf that `draw` just ran is one, and so is a `WHEN` condition that reads the leaf. No call
resets the totals. The behaviour suite pins them in `e2e/features/memo.feature`.

The cost is one `Object.is` per input slot, one test per leaf and three counters per leaf in
every frame. A host pays it also when it never reads the counts and gains no skip.

The Rust runtime has the read-set and no cache. `Verified::reads(output)` gives a `SlotSet`: a
bit per slot, in four words, because `LoadInput`'s index is one byte wide. The walk reads the
verified code only, on two fixed sets, and allocates nothing. The runtime never takes a set from
the `Program`: bytecode may arrive from a source it does not control, and a set that missed a
slot would make a host keep a stale value. A Rust host evaluates one output per call, so it
skips a leaf by not calling `eval` for it.

---

> Sources read for this part: `runtime/src/eval.rs` in full, `runtime/src/verify.rs` lines 29–37,
> `runtime/src/lib.rs`, `src/evaluate.ts` lines 18–50, and `test/compile.test.ts`. The traced
> frame in §05 was derived from the bytecode that `test/compile.test.ts` asserts, and each step
> was read from the matching arm in `runtime/src/eval.rs`. The 512-byte figure is
> `MAX_STACK`×4 + `MAX_FRAME`×4 + `MAX_CALLS`×8 using the constants as read. Line references point
> at the source as read on **2026-10-03**.
> **Names and rules are stable. Line numbers move.**

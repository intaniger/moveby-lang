*moveby-lang Handbook · Part 5 of 9 — Verification*

# The verify band

**The trust boundary.** This part runs before anything translates or runs a program, and it is the
only band that assumes its input is hostile. `toWasm`, `init` and `evaluate` each run the verifier
first. Nothing is translated or evaluated until it passes.

[Index](README.md) · [1 Overview](01-overview.md) · [2 Language](02-language.md) ·
[3 Compiler](03-compiler.md) · [4 Bytecode](04-bytecode.md) ·
**5 Verification** · [6 Runtime](06-runtime.md) ·
[7 Testing](07-testing.md) · [8 Recipes](08-recipes.md) · [9 Roadmap](09-roadmap.md)

---

## Contents

- [01 · Why the verifier exists](#01--why-the-verifier-exists)
- [02 · Proof A — the operand stack](#02--proof-a--the-operand-stack)
- [03 · Proof B — the call graph](#03--proof-b--the-call-graph)
- [04 · Forward-only jumps](#04--forward-only-jumps)
- [05 · The tables and the fields](#05--the-tables-and-the-fields)
- [06 · The twenty-seven codes](#06--the-twenty-seven-codes)
- [07 · What the verifier does not check](#07--what-the-verifier-does-not-check)

---

## 01 · Why the verifier exists

A `Bytecode` is a plain JavaScript object. It can come from `src/compile.ts`, or from anywhere
else, and nothing in the object says which. Each path that runs it trusts it:

| hand-built bytecode, before the verifier | `init` and `draw` | `toWasm` and the module |
|------------------------------------------|-------------------|-------------------------|
| a `LoadInput` past the record | no number, no error | `draw` traps: `memory access out of bounds` |
| a stack underflow | no number, no error | `toWasm` throws, with no stable code |
| a `Jump` back to instruction 0 | `draw` never returns | `toWasm` throws |
| an output `func` past the function table | `TypeError` | the engine refuses the module |

So `src/verify.ts` runs first, and a program it refuses never reaches a path.
`src/verify.ts:121`

```mermaid
flowchart LR
  B["Bytecode<br/><i>from the compiler, or not</i>"] --> V{"verify"}
  V -->|"a rule fails"| C(["one stable code<br/>and a message"])
  V -->|"passes"| E["evaluate · init<br/>the interpreter"]
  V -->|"passes"| W["toWasm<br/>the module rules, then a module"]
```

**Fig 1** The three entry points share one verifier. `init` and `evaluate` throw `VerifyError`
with the code (`src/evaluate.ts:244`, `:370`). `toWasm` returns a diagnostic of kind `verify`
with the code, and no module (`src/wasm.ts:1154`).

The checks run in one fixed order, and the first rule that fails gives the result: the operands,
the empty program, Proof A per function, Proof B, the output table, the block table, then the
fields. A program with two faults reports the earlier one.

| What a path assumes | What gives it |
|---------------------|---------------|
| each instruction is one the paths know | the operand check: `unknown_op` |
| each index and count is a non-negative integer | the operand check: `bad_operand` |
| a read of the record or of the frame is in range | Proof A |
| the operand stack never underflows, and a function returns one value | Proof A |
| every run ends | forward-only jumps (§04) and an acyclic call graph (§03) |
| a leaf, a condition and a computed argument name a real function of no parameter | the tables (§05) |
| a fact the bytecode states twice agrees with itself | the fields (§05) |

---

## 02 · Proof A — the operand stack

`proofA` runs once per function. `src/verify.ts:281`

### The failure a naive scan has

A single accumulating pass over the instruction array is sound only for straight-line code. It
assumes the next instruction always runs after this one.

```mermaid
flowchart TD
  subgraph naive["a naive accumulating scan"]
    direction TB
    N0["pc 0 Push    → 1"]
    N1["pc 1 JumpIfFalse(4) → 0"]
    N2["pc 2 Push    → 1"]
    N3["pc 3 Jump(5) → 1"]
    N4["pc 4 Push    → 2 ✗"]
    N5["pc 5 Ret     → 2 ✗"]
    N0-->N1-->N2-->N3-->N4-->N5
  end
  subgraph real["what actually runs"]
    direction TB
    R0["pc 0 Push → 1"]
    R1["pc 1 JumpIfFalse → 0"]
    R1 -->|"false"| R4["pc 4 Push → 1 ✓"]
    R1 -->|"true"| R2["pc 2 Push → 1"]
    R2 --> R3["pc 3 Jump"]
    R3 --> R5["pc 5 Ret → 1 ✓"]
    R4 --> R5
  end
```

**Fig 2** The naive scan adds the `else` arm's push on top of the `then` arm's result, because it
never notices the `Jump` at index 3. Its height at the `Ret` is 2. The real height is 1 on both
paths.

### The rule that replaces it

Keep a height table. Write at each jump. **Check on arrival.** `src/verify.ts:259`

```
   expected: one slot per instruction in this function
   expected[0] = 0                   a function is entered with an empty stack

   at a Jump(t) or JumpIfFalse(t):
       write the current height into expected[t]
       if expected[t] already holds a DIFFERENT height  →  height_mismatch

   on arrival at index i:
       if expected[i] holds e:
           carrying a height, and it differs from e      →  height_mismatch
           carrying nothing (a path just ended)          →  adopt e
       carrying nothing, and no e                        →  unreachable

   after an unconditional Jump:  no height   (this path ends)
   at a Ret:                     the height must be exactly 1
```

This is the rule a WebAssembly validator applies at a block boundary. Here it works on a flat
instruction array rather than on nested blocks, which is why the table is indexed by instruction
and not by block depth.

### Worked example

A four-arm piecewise function of one input, `if s < 345 then … else if s < 360 then … else if
s < 570 then … else …`:

```
   idx  instruction        height after    the table
   ───  ────────────────   ────────────    ─────────────────────────────
     3  JumpIfFalse(6)          0          expected[6]  ← 0
     5  Jump(36)                1          expected[36] ← 1
     9  JumpIfFalse(16)         0          expected[16] ← 0
    15  Jump(36)                1          expected[36] = 1   ✓ agrees
    19  JumpIfFalse(31)         0          expected[31] ← 0
    30  Jump(36)                1          expected[36] = 1   ✓ agrees
    35  Sub                     1          falls through
    36  Ret                     1          ✓ matches expected[36]
```

**Index 36 is written three times, and every write is 1.** A fourth path falls through to it, also
at 1. That is four paths agreeing, and it is Proof A doing real work rather than restating the
obvious.

### What Proof A also checks

Index checks ride along in the same pass, because the pass already visits every instruction.

| Check | Rejects |
|-------|---------|
| `LoadInput(i)` needs `i < recordWidth` | `bad_state_index`: a read past the record |
| `LoadLocal(i)` / `StoreLocal(i)` need `i < frame`, and `arity ≤ frame` | `bad_local_index`: a read or write past the frame window |
| every pop needs enough live operands | `stack_underflow` |
| a `Call` targets an entry, passes the callee's arity, and moves the frame by the caller's frame | `bad_call_target`, `arity_mismatch`, `frame_delta_mismatch` |
| a function lies inside the code and ends in `Ret` | `func_out_of_range`, `missing_ret` |

> ### Why unreachable code is an error and not a warning
>
> The verifier returns `unreachable` when it reaches an instruction while carrying no height and
> finds no recorded height for it.
>
> **A height the prover cannot derive is a height it cannot check.** The alternative is to skip
> the instruction, and then a later jump into that region would arrive with no recorded
> expectation and pass unchecked.
>
> `src/compile.ts` never emits dead code, and the fold removes every dead arm, so no legal
> program hits this. `test/verify.test.ts`, `verify: proof A`, pins it.

---

## 03 · Proof B — the call graph

Proof A checks one function. It says nothing about the calls between functions.
`src/verify.ts:425`

### The premise

**The language forbids recursion.** Part 2 §06 says the grammar cannot state that, and Part 3 §03
says the compiler checks it by name. Proof B is where it becomes a machine-checked fact about
bytecode.

```mermaid
flowchart TD
  S["build the call graph<br/>one node per function<br/>one edge per Call target"] --> C{"a cycle?"}
  C -->|yes| R["REFUSE · call_graph_cycle<br/><i>a run could never end</i>"]
  C -->|no| D["the graph is a DAG<br/>every run ends"]
```

**Fig 3** With forward jumps inside each function and no cycle between functions, every run ends.
The same DAG is what `toWasm`'s depth bound walks to price the costliest call path (Part 6 §05).

### How the walk works

A depth-first search with three colours and an **explicit stack**: no recursion, so a chain of
100,000 functions does not overflow the JavaScript stack.

| Colour | Meaning | Action on arrival |
|--------|---------|-------------------|
| 0 not seen | — | push it |
| 1 on the current path | **a cycle** | refuse with `call_graph_cycle` |
| 2 finished | already walked | skip |

One pass, `O(functions + edges)`. The walk returns each function's callees, and the block-order
check (§05) walks the same edges.

> ### The verifier has no size limit
>
> The verifier this one replaced, in the retired crate, had six size limits: functions, code length, stack, frame,
> call depth and blocks. They refused programs that the behaviour suite runs, such as a frame of
> 120 for an `interpolate` twenty deep. The owner chose to drop them (`retire-runtime`, OQ6).
> A very large program can make a path use much time and memory. A module has its own limits,
> which `toWasm` checks (Part 6 §05).

---

## 04 · Forward-only jumps

`record` refuses a target that is not strictly ahead. `src/verify.ts:259`

```ts
if (target < lo || target >= hi) refuse('bad_jump_target', …);   // outside this function
if (target <= pc) refuse('backward_jump', …);                     // not strictly ahead
```

Two separate reasons, and both are load-bearing.

**1 · Termination.** The interpreter has no iteration counter, and a module has no `loop`. A
backward jump in malformed bytecode would spin forever, and the host would hang with no error.

**2 · Proof A's soundness.** The height table is filled by a single forward pass. A backward jump
would write `expected[t]` for an index the pass has **already left**, so the check on arrival
would never run.

So the restriction is not a simplification. Remove it and both the proof and the termination
guarantee fail together.

> ### The compiler cannot emit a backward jump, and the verifier still checks
>
> `src/compile.ts` patches every jump target to `code.length` at a point after the placeholder. A
> target is therefore always greater than its own index, by construction.
>
> The verifier checks anyway. Part 1 §02 gives the reason in one line: bytecode can arrive without
> passing through the compiler. The cost of the check is one integer comparison per jump. The cost
> of omitting it is a hung page.

---

## 05 · The tables and the fields

### The output table and the block table

These run after both proofs, so a program with two faults reports the fault in the code.
`src/verify.ts:469`, `:484`

- Each leaf of the output table names a real function, and that function takes no parameter: a
  leaf gives its value on its own. `output_out_of_range`, `output_arity`.
- Each `delta` block names a real condition of no parameter: `block_out_of_range`, `block_arity`.
- Each field and snapshot slot of a block is inside the record. Each snapshot slot has one block,
  and no field slot is a snapshot slot: `block_slot`.
- **The order.** For each block, the verifier visits the condition and every function it calls,
  through Proof B's edges, and reads every instruction on the way — both arms of each `if` with
  them. Each `LoadInput` of a snapshot slot must belong to an earlier block: `block_order`. This is
  the same static relation that gives the compiler its order, checked a second time, as the
  recursion ban is.

### The fields

A wrong value with no error needs one fact that the bytecode states twice, in two copies that
disagree. The fields check each such fact. `src/verify.ts:574`

| Fact stated twice | Rule | Code |
|-------------------|------|------|
| a leaf's code, and its `reads` | `reads` is the list of slots that the code reads, through every call, in both arms, ascending, each once. The verifier walks the code itself (`readSetsOf`, `src/verify.ts:542`) and does not reuse the compiler's walk | `read_set_mismatch` |
| a block field's slot, and its part of the record | the slot is a dynamic input with the field's name; the snapshot slot follows the inputs | `bad_slot` |
| a `using` kind argument's slot, and its path | the slot is the `using` slot of that path | `bad_slot` |
| the input counts, and the record width | the width is the dynamic inputs, plus the `using` inputs, plus one snapshot slot per block field | `bad_slot` |
| a `computed` kind argument's function | a real function of no parameter (`output_out_of_range`, `output_arity`), which reads only `using` slots: `evaluate` runs it each frame, and `$init` runs it once | `bad_slot` |
| a kind's `id`, and the kind names | the `id` is the index of the name in the sorted kind names | `bad_kind_id` |
| the input paths, in one namespace | a path appears once, and no path is the group of another (`a` and `a.x`) | `bad_input_path` |

Why it matters, with one example: a `reads` that leaves out a slot makes `draw` skip a leaf in a
frame where only that slot changed. The frame shows the stale value, and no error names it.

---

## 06 · The twenty-seven codes

Every refusal, with the rule it enforces. `src/verify.ts:40`

Each code is a stable string. A refusal leaves the verifier as a code and a message, never as a
throw from inside a path, so a host can branch on the code without parsing prose. A test asserts
the codes do not collide, and that no call error uses one (`test/verify.test.ts`, `each code is
distinct`).

| Code | Rule it enforces | What it rejects |
|------|------------------|-----------------|
| `unknown_op` | Each instruction is one the paths know | An `op` the language does not have |
| `bad_operand` | Each index and count is a non-negative integer; a `Push` value is a number | `-1`, `0.5`, `NaN` or a string in an index |
| `no_functions` | A program has a function | An empty function table |
| `func_out_of_range` | A function's window lies inside `code` | An `entry` or `len` pointing past the array |
| `missing_ret` | A function ends with `Ret` | A function that would run into the next one |
| `bad_state_index` | `LoadInput(i)` has `i < recordWidth` | A read past the record |
| `bad_local_index` | A slot is inside the frame window | A read or write past the window; also `arity > frame` |
| `bad_jump_target` | A target lies inside the same function | A jump into another function's body |
| `backward_jump` | A target is strictly ahead | A loop. See §04. |
| `height_mismatch` | Every path to a point agrees on the stack height | Two arms leaving different heights |
| `unreachable` | Every instruction is reachable | Dead code, whose height cannot be derived |
| `stack_underflow` | A pop has operands to take | An operation with too few operands |
| `not_one_result` | A `Ret` finds exactly one value | A function returning nothing or two values |
| `bad_call_target` | A `Call` target is a function's entry | A call into the middle of a function |
| `arity_mismatch` | A call site matches the callee's arity | A call passing the wrong number of arguments |
| `frame_delta_mismatch` | `fpDelta` equals the caller's frame size | A `Call` that would overlap two frame windows |
| `call_graph_cycle` | The call graph is acyclic | Recursion, direct or mutual |
| `output_out_of_range` | An output, or a computed argument, names a real function | A table entry pointing past `funcs` |
| `output_arity` | That function takes no parameter | An output leaf or a computed argument with a parameter |
| `block_out_of_range` · `block_arity` | A block's condition names a real, zero-parameter function | A condition that does not exist, or takes a parameter |
| `block_slot` | One snapshot slot per pair of block and field, disjoint from the field slots | A slot out of range, a snapshot slot listed two times, or a field slot that is also a snapshot slot |
| `block_order` | A condition reads only the snapshot slots of earlier blocks | A read — direct or through any call — of its own block's snapshot, or of a later block's |
| `read_set_mismatch` | A leaf's `reads` is what its code reads | A missing slot, an extra slot, an order or a repeat |
| `bad_slot` | A slot is in its part of the record and agrees with its path | See the fields, §05 |
| `bad_kind_id` | A kind's `id` is its index in the sorted kind names | A wrong `$kind` |
| `bad_input_path` | Each input path once, and no path a group of another | A wrong value, or a `dynamic_missing` that blames the host |

The list is `VERIFY_CODES`. Its type is the type of the `code` of `VerifyError`, so a new rule is
one entry there.

---

## 07 · What the verifier does not check

- **A `.wasm` file from another source.** The verifier reads bytecode. `loadWasm` reads a module,
  and the only check on a foreign module is the engine's validator. A module is safe to run only
  when `toWasm` wrote it from verified bytecode.
- **A wrong value that agrees with the rest of the file.** Two input names in the wrong order, `['b',
  'a']`, make `a - b` give `b - a`. Every fact is stated once, so no check can see it.
- **The JavaScript type of every field.** A value of the wrong shape can give a `TypeError`.
- **A host that changes the bytecode after `init`.** The verifier reads it at `init`. `evaluate`
  verifies on each call, because it keeps nothing between calls.
- **What only a module cannot hold.** A jump outside the shape the compiler writes for an `if`, and
  the engine's limits. `toWasm` checks those after the verifier (Part 6 §05). The program still
  runs on `evaluate`.

---

> Sources read for this part: `src/verify.ts` in full, `src/wasm.ts` (`toWasm`, `moduleLimits`),
> `src/evaluate.ts` (`init`, `evaluate`), and `test/verify.test.ts` in full. The table in §01 was
> measured on 2026-12-01 with hand-built bytecode before the verifier landed (`retire-runtime`,
> Context). Line references point at the source as read on **2026-12-01**.
> **Names and rules are stable. Line numbers move.**

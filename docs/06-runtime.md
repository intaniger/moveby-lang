*moveby-lang Handbook · Part 6 of 9 — The runtime*

# The evaluate band

**Everything that happens on every frame.** A program runs in one of two places: the WebAssembly
module that `toWasm` writes, which is the delivery path, or `evaluate` and `init`, the
interpreter in TypeScript, which is the reference. Both run the same verified bytecode
(Part 5).

[Index](README.md) · [1 Overview](01-overview.md) · [2 Language](02-language.md) ·
[3 Compiler](03-compiler.md) · [4 Bytecode](04-bytecode.md) ·
[5 Verification](05-verification.md) · **6 Runtime** ·
[7 Testing](07-testing.md) · [8 Recipes](08-recipes.md) · [9 Roadmap](09-roadmap.md)

---

## Contents

- [01 · One module per program](#01--one-module-per-program)
- [02 · The memory](#02--the-memory)
- [03 · `$init`: the using inputs, once](#03--init-the-using-inputs-once)
- [04 · `$fill`: one frame](#04--fill-one-frame)
- [05 · What a module cannot hold](#05--what-a-module-cannot-hold)
- [06 · The host table and the loader](#06--the-host-table-and-the-loader)
- [07 · The errors of a frame](#07--the-errors-of-a-frame)
- [08 · The reference evaluator in TypeScript](#08--the-reference-evaluator-in-typescript)
- [09 · The snapshot step](#09--the-snapshot-step)
- [10 · The leaf cache of the TypeScript instance](#10--the-leaf-cache-of-the-typescript-instance)

---

## 01 · One module per program

`toWasm(bytecode)` (`src/wasm.ts`) runs the verifier, checks the module rules (§05), and writes one
WebAssembly module. The module has **no imports** and one memory of a fixed size that never grows.
It carries its own `sin`, `cos`, `exp` and `pow`: the lists of `src/math.ts`, which are the
language's definition of the four (Part 4).

```mermaid
flowchart LR
  B["Bytecode"] --> V{"verify"}
  V -->|refused| D1(["diagnostic, kind verify"])
  V --> M{"module rules"}
  M -->|refused| D2(["diagnostic: bad_branch_shape,<br/>a limit, or depth"])
  M --> W[".wasm bytes<br/>code + memory + moveby.host"]
  W -->|"loadWasm(bytes)"| L["loader"]
  L -->|"init(using)"| I["$init"]
  I --> F["draw(dynamic) → $fill → a frame"]
```

**Fig 1** A refusal is a diagnostic, not a throw. A program that a module cannot hold still runs on
`init` and `evaluate`.

Each program function becomes one wasm function. An `if` becomes a wasm `if … else … end` block:
the module has no jump, only blocks, so `toWasm` translates the one branch shape the compiler
writes (§05). No module holds a `loop`.

The exports are `$init`, `$fill`, `$reset` and the memory. Their names hold a `$`, which no output
name can spell, so an output named `fill` or `memory` does not collide.

---

## 02 · The memory

```
 byte 0            in[0 .. W)    the input record: dynamic inputs, using inputs, then the
                                 snapshot slots the delta step writes
 byte 4·W          out[0 .. L)   one f32 per leaf, in output-table order. It is also the
                                 cache: a skipped leaf keeps its value
 byte 4·(W + L)    private:      last[] (the dynamic inputs of the frame before),
                                 on[] (one i32 per delta block),
                                 given[] (one f32 per computed kind argument),
                                 the memo (one i32 flag and one f32 per zero-argument function),
                                 the math tables, and, in a debug build only,
                                 counts[0 .. 3L): runs, skips and calls per leaf
```

Every address is a constant below the memory size, written into the code at translation. A
`LoadInput(i)` is one `f32.load` at `4·i`. The verifier has already checked `i < W`, so no load
leaves the record.

The host reads `out[]` and `in[]`. It never writes the private region. A host that writes `out[]`,
the memo or the tables changes a later value, and the module cannot refuse the write (WASM-10).

---

## 03 · `$init`: the using inputs, once

`$init` takes the `using` inputs as parameters, in the table's order, and writes them into the
slots after the dynamic inputs. It is their only writer. It then:

1. drops every `on[]` flag, so the next frame whose condition holds is a rising edge;
2. sets `$fresh`, so the next `$fill` runs every leaf: no `using` slot needs a compare;
3. computes each `computed` kind argument once into `given[]`. Such an argument reads only `using`
   slots (Part 5 §05), which are now written.

---

## 04 · `$fill`: one frame

`$fill` takes the dynamic inputs as parameters. It follows the rules of `Instance.draw` (§10):

```
1  each dynamic input: its change bit (Object.is against last[i]), then in[i] and last[i]
2  each delta block, in table order: the condition; on a rising edge, the copy into the
   snapshot slot, with that slot's change bit; then on[b]
3  a fresh memo; each leaf whose reads did not change puts out[k] in its memo
4  each leaf whose reads changed runs, in output order, into out[k]
5  $fresh = 0
```

A leaf runs again only when a slot of its `reads` changed, or on the first `$fill` after `$init`.
The verifier has checked each `reads` against the code (`read_set_mismatch`), so a skip never
hides a change.

The debug build (`toWasm(bytecode, { stats: true })`) adds the counters of `stats()`, and is
otherwise the same code. The release build has no counters.

---

## 05 · What a module cannot hold

The verifier's rules hold for both paths. A module has more rules, and `toWasm` refuses a program
that breaks one with a diagnostic. The program still runs on `evaluate`.

| `kind` | Rule | Why |
|--------|------|-----|
| `verify` | the verifier passes; the diagnostic carries its `code` | Part 5 |
| `too_many_params` | no function of the module takes more than 1,000 parameters. `$fill` takes one per dynamic input, `$init` one per `using` input, a program function one per `let` parameter | an engine limit |
| `too_many_locals` | no function has more than 50,000 locals, its parameters included. A program function holds its frame and four scratch locals; `$fill` holds one condition local and one change bit per dynamic input, snapshot slot and leaf | an engine limit |
| `body_too_long` | no function body is longer than 7,654,321 bytes | an engine limit |
| `bad_branch_shape` | a jump is legal only in the shape the compiler writes: the condition, `JumpIfFalse` to the second arm, the first arm, `Jump` to the join, the second arm | a module has blocks, not jumps |
| `depth` | the costliest call path costs no more than half the stack Node gives a module (248,588 bytes). The message names the path | a deep chain would trap during a frame |

The three limits come from the WebAssembly JavaScript Interface, §8, "Implementation-defined
Limits". `toWasm` checks the parameter and local counts before it encodes anything, and each body
before it writes the module. Over a limit, `loadWasm` would throw a `CompileError` with no stable
code. The depth bound prices each frame at 20 + 4·(locals + height) bytes and walks the call graph,
which Proof B has made a DAG.

---

## 06 · The host table and the loader

The custom section `moveby.host` carries what a host needs and the code cannot hold: the wire
names of the dynamic and `using` inputs, the offset of `out[]`, each leaf's path, each object's
kind and arguments, each `delta` block's file index and snapshot slots, the debug flag, and the
format version. `decodeHostTable` reads it, and `encodeHostTable` writes it.

`loadWasm(bytes)` reads the section and gives the same surface the interpreter gives:

```
loadWasm(bytes).init(using)   → reads the using values by path, calls $init
instance.draw(dynamic)        → reads the dynamic values by path, calls $fill,
                                builds the frame from out[] with the interpreter's own builder
instance.reset()              → $reset
instance.snapshots()          → the same report helper as the interpreter
instance.stats()              → the debug build only
```

The frame of a module and the frame of `init(…).draw` for the same values are equal, bit for bit
(Part 7 §03).

---

## 07 · The errors of a frame

No error is raised inside a frame. Each error of a call comes before `$init` or `$fill` writes
anything, with a stable code:

| Code | Raised by | When |
|------|-----------|------|
| `using_missing` | `init`, on either path | a declared `using` leaf has no number |
| `dynamic_missing` | `draw`, on either path | a declared dynamic leaf has no number |
| `input_too_short` | `evaluate` | the flat record is shorter than `recordWidth` |

`VerifyError` and the `toWasm` diagnostics are properties of the program, not of a call (Part 5).
A refused call leaves the instance as it was.

---

## 08 · The reference evaluator in TypeScript

`src/evaluate.ts` is the interpreter: `evaluate(bytecode, record)` is stateless, and
`init(bytecode, using)` gives an instance with the leaf cache (§10). It is the oracle of the
module.

| | the module, `src/wasm.ts` | the interpreter, `src/evaluate.ts` |
|---|---|---|
| Role | the delivery path | the reference, for tests and for hosts that want no wasm |
| Memory | one fixed memory, never grows | `number[]`, grows |
| Termination | verified: forward jumps, an acyclic call graph, no `loop` | verified: the same proofs |
| Precision | `f32` natively | `f64`, rounded through `Math.fround` at each step |

Until 2026-11-30 the interpreter also carried a fixed step ceiling of 1 000 000. D15 showed it
firing on a legal program, whose work grows with the path count of its call graph and is
therefore unbounded, so it came off: every error must come from compile or verify time.

> ### The two paths are bit-exact
>
> `src/evaluate.ts` rounds every arithmetic result with `Math.fround`, so `Add`, `Sub`, `Mul`,
> `Div`, the comparisons, the branches and the calls agree **bit for bit** with the module, which
> computes them in `f32`.
>
> `Sin`, `Cos`, `Exp` and `Pow` agree too. The language defines them as musl's `f32` algorithms,
> written as a list of exact operations in `src/math.ts`. `evaluate` runs that list, and `toWasm`
> encodes it into the module. `Sqrt` is one IEEE operation on both. So every comparison of the two
> paths is exact, and a difference is a fault.

---

## 09 · The snapshot step

A program that uses `delta` gives frames that depend on the frames drawn before it. The instance
runs the step once per frame, before it evaluates any output: inside `draw` on the interpreter
(`src/evaluate.ts`), and as step 2 of `$fill` in the module (§04).

The step runs each block's condition function, in table order, with the same `!= 0` test the
branches use: `NaN` is on, `-0` is off. On a **rising edge** — the first frame whose condition
holds after a frame on which it did not — it copies each field's value into its snapshot. A block
that is on gets its snapshot slots written from the stored values, so the outputs read a record
that is final before the first leaf runs. A block that is off writes nothing, so its slots keep
their stale values until the next rising edge overwrites them — and nothing reads them while the
block is off, because every `delta` read sits behind the block's own condition.

The instance holds one flag per block and one stored value per snapshot slot. `reset()` drops
every flag. Every index the step touches is in range because the block-table check passed
(Part 5 §05). A program with no `delta` has no table, and its `draw` and frames are exactly what
they were before.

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

The module keeps the same cache in `out[]` and `last[]` (§04). Both trust no set they did not
check: the verifier walks the code for each leaf and refuses a `reads` that differs
(`read_set_mismatch`, Part 5 §05).

---

> Sources read for this part: `src/wasm.ts` (the header, `toWasm`, `moduleLimits`, the loader),
> `src/evaluate.ts` in full, `src/verify.ts`, and `test/wasm.test.ts`. The memory layout in §02 is
> the header of `src/wasm.ts`. The limits in §05 were measured on Node 22.23 on 2026-12-01: 1,000
> parameters and 50,000 locals load, one more of either does not. Line references point at the
> source as read on **2026-12-01**.
> **Names and rules are stable. Line numbers move.**

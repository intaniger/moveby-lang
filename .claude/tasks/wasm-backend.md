# WebAssembly backend — one module per program

## Status — latest (2026-11-30)

Revised in place to the `state-to-outputs` layout, as Decision H requires (board, `wasm-backend`
note). The module has one fixed memory, a `$fill` export, an `$init` export, and one export per
output leaf. Two of the three forks the owner closed on 2026-10-25 still hold. The owner changed
the third on 2026-11-30 (below). The `pow` ruling (question 8, D16) is in phase 7. Phase 8 puts
the `leaf-memo` skip inside `$fill`.

Reviewed against the tree on 2026-11-30 (`f485f33`, plus `fold` at phase 3, uncommitted). Three
plans landed after the last revision: `mod-pi-tau`, `delta` and `leaf-memo`. The review found:

- `Mod` exists, and `examples/oscillate.moveby` uses it. This plan lands second, so it owes the
  `Mod` lowering. OQ4 decides how.
- `delta` adds snapshot slots to the record and a block step to each frame. The layout said
  `W = n + k`. That is false for `examples/delta.moveby` (`W = 3`, `n = 1`, `k = 0`). OQ5 decides
  the scope. OQ6 decides `reset()` and `snapshots()`.
- `evaluate` now keeps a per-frame memo of zero-argument calls (D11). The module has none. OQ7
  decides it.
- `fold` (stage 5b) turns every constant program into one `Push`. Phase 1 now compiles its
  arithmetic tests with the fold off.
- D8 is repaired. `leaf-memo` is `implemented`, so phase 8 has its dependency.
- Every `file:line` citation was corrected.

On 2026-11-30 the owner ordered this plan to take the memory layout of `instance-memory`
(`.claude/tasks/instance-memory.md`). Phase 8 and OQ5 (a) now keep each value once. A static slot
gets no compare. A snapshot slot of `in[]` is `delta`'s store, and the step sets its change bit
when it writes it. The full copy `last[0 … W)` is gone. One part is a fork: a state slot can
compare with `in[]` itself, or with a private copy. The memory is exported, so OQ8 decides.

On 2026-11-30 the owner made the module standalone. It has no imports. It carries its own `sin`,
`cos`, `exp` and `pow`, and that code becomes the language's definition of the four functions.
`evaluate` runs the same algorithm in TypeScript. This replaces the 2026-10-25 choice of host
`Math` imports. Its effects:

- A new phase 6 puts the algorithm into `evaluate`. The old phases 6 and 7 are now 7 and 8.
- OQ4 (a), a host import for `Mod`, is no longer open.
- Two new forks: which algorithm defines the four functions (OQ9), and whether it has one source
  or two copies (OQ10).

A final review on 2026-11-30 asked what a host still needs from outside the module.
Architecture › What a host still needs answers it. It added five Open Questions:

- OQ11: does the module carry the table a host needs (this reopens the owner's fork I)?
- OQ12: does `toWasm` bound the call depth, so that no engine can trap at draw time? It sits
  close to the owner's D15 ruling, and `@LIM-03` pins a 21-deep chain as legal.
- OQ13: the reading of Decision H, which until now sat in the Decision as the agent's reading.
- OQ14: what a leaf export returns, now that `$fill` can keep per-frame state.
- OQ15: is the language's math (phase 6) a plan of its own?

Phase 7 now also writes the host contract, which Constraint 8 asked for and no phase wrote.

No code exists: `src/wasm.ts` is not in the tree. T3 waits on the owner and on OQ1–15.

## Summary

Today a compiled program is a TypeScript object. Nothing delivers it to a runtime. This plan adds
a second backend. `toWasm` translates the compiler's bytecode into one WebAssembly module per
program. The host writes a frame's state and calls `$fill` once. `$fill` runs every output leaf and
stores each value in the module's memory. The host reads the values with one copy. The engine
compiles the module to native code. No interpreter runs on the delivery path. The owner chose this
path (option B) on 2026-10-25. The module has no imports, so any WebAssembly engine can run it
with an empty import object. Its `sin`, `cos`, `exp` and `pow` define those functions for the
language, and `evaluate` computes them with the same algorithm.

**The accepted costs:** a module does not pass through `runtime/src/verify.rs`. A module is safe to
run only when our own compiler produced it. `evaluate` changes its four transcendentals, so their
last bits can move, and the Rust runtime keeps its own until a later plan.

## Context

### The pipeline today

```
source.moveby ─► parse ─────────► compile ──────────────► Bytecode ─┬─► init(…).draw(state)   evaluate.ts
               src/index.ts     src/compile.ts                    │   a record per frame
                                                                  │
                                                                  └─► ✗  nothing delivers it to a host
                                                                         (board: "Known gap")
```

`Bytecode` (`src/compile.ts:124`) holds the code, the function table, the record width
(`stateArity`), the state and static-input names, the `delta` block table (`blocks`), and the
**output table**. Each field and each object property in that table names its own **leaf**: a
function with no parameters. Each leaf carries its read-set, `reads` (`src/compile.ts:82`–`106`).
A host calls `init(bytecode, statics)` once (`src/evaluate.ts:113`). Then `draw(state)` gives one
record per frame: fields at the top level, objects as records with `$kind`, and `$args` for a
call kind (`src/evaluate.ts:331`–`356`). The instance also has `reset()`, `snapshots()` and
`stats()` (`src/evaluate.ts:77`–`97`).

### Facts about the compiler that this plan stands on

Line numbers in `src/compile.ts` are from the working tree, with `fold` at phase 3. They move
again when `fold` commits.

- The input record is the state fields, then the static inputs, then one snapshot slot per
  `delta` field of each block. `stateArity` is the width of the whole record
  (`src/compile.ts:581`, `:1044`). `LoadState(i)` reads slot `i` of that record, in any function.
- `draw` steps each `delta` block before any leaf runs. It runs the block's condition function,
  copies the fields into the snapshot slots on a rising edge, and writes the slots into the
  record while the block is on (`src/evaluate.ts:153`–`175`).
- The compiler emits jumps only through `emitBranch`, in one fixed shape: the condition,
  `JumpIfFalse → else`, the first arm, `Jump → join`, the second arm
  (`src/compile.ts:1492`). `if/then/else`, `WHEN` and `interpolate` all use it. A test pins the
  shape (`test/compile.test.ts:1067`).
- Every function ends with exactly one `Ret` (`src/compile.ts:1719`). A spring helper also ends
  with one `Ret` and has no jump (`src/compile.ts:277`–`296`).
- Stage 5b, the fold, changes the code between emit and link (`src/compile.ts:972`–`977`,
  `.claude/tasks/fold.md`). It removes a dead arm and the jumps around it. After the fold, a
  `Push` can hold `-0`, `NaN`, `Infinity` or `-Infinity` (`fold.md`, Context).
- The `emitBranch` shape still holds after the fold. Measured 2026-11-30, `fold` at phase 3: in
  every function of the six examples and of two probe programs, each jump is in the shape, each
  arm leaves one value, and one `Ret` ends the function. `fold` phases 4 and 5 can change this.
  `toWasm` refuses any other shape, so phase 7's test over every example finds such a change.
- A frame slot holds a parameter or a `let` binding. Parameters come first
  (`src/compile.ts:1129`).
- A leaf can call another leaf. That is how `tree_1.z` and a sibling read work. The call graph is
  acyclic (`CLAUDE.md` §10, commitment 5).
- `evaluate` computes each zero-argument call once per frame and then reads the stored value
  (D11, `src/evaluate.ts:512`–`521`). `draw` also gives a changed leaf the stored value of an
  unchanged leaf that it calls (`src/evaluate.ts:185`–`194`).

### Facts about WebAssembly that this plan stands on

- WebAssembly has an `f32` type with IEEE 754 arithmetic [WASM-NUM].
- WebAssembly has no instruction for `sin`, `cos`, `exp` or `pow` [WASM-BIN].
- An exported function's `length` is its parameter count [JS-API]. A missing argument arrives as
  `undefined`, which converts to NaN [JS-API]. Both were measured on Node 22.18.

### One defect remains

| id | defect | where | effect |
|----|--------|-------|--------|
| D1 | `max`, `min`, `clamp` disagree on a NaN | `src/evaluate.ts:462`–`463`, `:481`–`487` against `runtime/src/eval.rs:388`–`422` | `max(sqrt(-1), 1)` gives NaN in `evaluate` and 1 in the Rust runtime. |

D2 and D3 were fixed on 2026-11-30, outside this plan. D16 was closed on 2026-11-30: `pow` of
±1 to a NaN or infinite power is `1` (`src/evaluate.ts:439`–`446`). D8 was repaired on 2026-11-30:
`draw` takes exactly the declared state fields (`src/evaluate.ts:142`).

## Decision

Add `toWasm(bytecode): Uint8Array` and `loadWasm(bytes, bytecode)` in a new file,
`src/wasm.ts`. `toWasm` translates the bytecode one instruction at a time, with no dependency. The
module holds the input record and one value per leaf in one fixed memory. `$init` writes the
static inputs. `$fill` writes the state and runs every leaf. `loadWasm` returns the same `init` and
`draw` surface as `src/evaluate.ts`. The tests compare each frame with `evaluate`, bit for bit.

Decision H (board, 2026-11-29) set the layout: memory for `fill`, an init export, one export per
leaf, module values in `f32`, and `$kind` and `$args` added by the host wrapper. The redesign later
made static inputs plain numbers. Who checks the static names is therefore open (OQ13).

These parts of the design are still open: the skip and its memory (OQ1, OQ2, OQ8), `stats()`
(OQ3), the `Mod` lowering (OQ4), programs that use `delta` (OQ5, OQ6), the per-frame memo (OQ7),
the algorithm of the four transcendentals and its source (OQ9, OQ10), what a host needs from
outside the module (OQ11, OQ12, OQ13, OQ14), and where the math is built (OQ15).

The owner closed these forks (Architecture › The forks the owner closed):

- `max`, `min` and `clamp` give NaN when an input is NaN (2026-10-25).
- The module is standalone. It has no imports. Its `sin`, `cos`, `exp` and `pow` are the
  language's definition of those functions, and `evaluate` runs the same algorithm (2026-11-30).
- Only the delivery path loses its interpreter. `evaluate` and `runtime/` stay in this plan
  (2026-10-25).

## Architecture

### Where the backend reads from

| option | verdict | reason |
|--------|---------|--------|
| **1. Translate the bytecode** | **chosen** | One name resolver and one frame layout exist, in `compile.ts`. The two backends cannot disagree on a scope or a slot. **Cost:** `toWasm` depends on the `emitBranch` jump shape. A change to that shape makes `toWasm` throw, and a test fails. |
| 2. Walk the AST a second time | lost | It needs a second name resolver and a second slot allocator. Two copies drift silently. D3 showed that the resolver has subtle rules. |
| 3. Refactor `compile.ts` to emit a resolved tree for both backends | lost | It rewrites surface `C` for a gain that option 1 already gives. |

### The encoder

| option | verdict | reason |
|--------|---------|--------|
| **Hand-written** | **chosen** | No dependency. **Cost:** we own LEB128 and the section layout. `WebAssembly.validate` in every test catches an encoding fault. |
| binaryen | lost | A large dependency. Its optimizer can rewrite the arithmetic into code that gives other bits, which commitment 7 forbids. |
| wabt | lost | A dependency, and a text-format parse at load time. |

### The forks the owner closed

**The NaN rule.** `max`, `min` and `clamp` give NaN when an input is NaN. This also settles D1.

| option | verdict | reason |
|--------|---------|--------|
| **NaN in, NaN out.** IEEE 754-2019 `maximum` [IEEE754]. | **chosen** | It matches wasm `f32.max`, JS `Math.max` and `evaluate` today. It costs one wasm instruction and no change to `evaluate`. A NaN shows the fault. **Cost:** the Rust runtime keeps D1 until a follow-up plan retires it. |
| The other operand. IEEE 754-2008 `maxNum`, as in Rust `f32::max` [Rust-std]. | lost | About six more wasm instructions per call. `evaluate` would change. A NaN from `sqrt` of a negative would disappear without a trace. |

**The transcendentals (owner, 2026-11-30).** The module carries its own `sin`, `cos`, `exp` and
`pow`. That algorithm is the language's definition of the four functions. `evaluate` runs the
same algorithm in TypeScript. This replaces the host imports that the owner chose on 2026-10-25.

| option | verdict | reason |
|--------|---------|--------|
| **Own algorithm, which is the language's definition. `evaluate` runs it too** | **chosen** | The module is standalone. Every host gets the same bits, so the engine difference of `Math.sin` [ECMA-262] goes away. The tests keep exact equality. **Cost:** an algorithm to choose (OQ9), write and test. `evaluate` changes, and the last bits of today's results can move. `evaluate` is slower for these four functions. The module grows. The Rust runtime keeps `f32::sin` and its tolerance until a later plan. |
| Host imports (`Math.sin` and the others) | lost, 2026-11-30 | The module is not standalone. A host that is not JavaScript supplies four functions. Two JS engines can disagree in the last bit. |
| Own algorithm in the module only; `evaluate` keeps `Math.*` | lost | The tests need a tolerance, as the Rust comparison does. |
| `toWasm` can emit either | lost | Two code paths to test. |

**The algorithm uses only exact operations.** Both copies compute with `+ − × ÷`, conversions
between `f64` and `f32`, compares, `floor` and `trunc`, and integer operations on the bits. IEEE
754 defines each one exactly, and JavaScript [ECMA-262] and WebAssembly [WASM-NUM] follow it.
Neither has a fused multiply-add that could change a rounding. The TypeScript copy calls no `Math`
function except `Math.fround`, `Math.floor`, `Math.trunc` and `Math.sqrt`, which ECMA-262 defines
exactly. **Cost:** the algorithm cannot lean on any other `Math` function.

**The scope of "no interpreter".** Only the delivery path loses its interpreter.

| option | verdict | reason |
|--------|---------|--------|
| **The delivery path only** | **chosen** | Each plan stays small enough to trace line by line. `evaluate` stays as the test reference and as a public export (`src/index.ts:22`–`32`). A follow-up plan retires `runtime/`. **Cost:** three implementations of the instruction set exist side by side until that plan lands. Phase 7 amends §10 so that the binding text covers both paths. |
| Also retire `runtime/` in this plan | lost | A larger plan. It rewrites §10 commitments 1, 2, 3, 5 and 6 and the test commands in the same change. |
| Also move `evaluate` out of the public API | lost | As above. A host also loses the fallback that runs without WebAssembly. |

### The module layout

```
 imports   none

 memory    one, exported as "$memory", fixed size, never grows
             byte 0           in[0 .. W)      the input record: state fields, static inputs,
                                              then snapshot slots (OQ5 decides who writes them)
             byte 4·W         out[0 .. L)     one f32 per leaf, in output-table order
             byte 4·(W + L)   module-private, each region only under the answer named:
                              cache[0 .. L)   phase 8, OQ2 (ii)
                              last[0 .. n)    phase 8, OQ8 (b): the state slots only
                              on[0 .. B)      OQ5 (a): one i32 flag per delta block
                              memo            OQ7 (b): a flag and a value per zero-argument function
                              tables          the math tables, if OQ9's algorithm has any (data segment)

 globals   $fresh   mut i32 = 1                 phase 8 only

 funcs     i               one per Bytecode.funcs[i]
           F               $init(t0 … t(k-1))   writes in[n … W);  phase 8: sets $fresh = 1
           F + 1           $fill(s0 … s(n-1))   writes in[0 … n), runs the leaves, writes out[]
           F + 2 …         $sin $cos $exp $pow, and $mod under OQ4 (b): only those the program calls

 exports   "$memory", "$init", "$fill", and each leaf under its output path:
           "camera_y", "tree_1.z"
           no table · no start function

 W = Bytecode.stateArity · n = state fields · k = static inputs
 s = snapshot slots (W = n + k + s; s = 0 for a program with no delta)
 L = leaf count · B = Bytecode.blocks.length · F = Bytecode.funcs.length
```

**The module has no imports.** Any engine instantiates it with an empty import object. The math
functions come after `$fill`, so the index of a program function is its index in `funcs`. A
program that calls no transcendental has no math function. **Cost:** a math function's index
depends on which of the others the program calls. Only `toWasm` reads those indices.

**A math table sits in the exported memory.** A host that writes into it changes the four
functions, with no error. This is the hazard of OQ2 and OQ8 again. The host must treat the
region as read-only.

**The input record lives in memory.** Any function can read any slot, so every function needs the
record. `LoadState(i)` becomes `f32.load` at the constant address `4·i`. `$fill` and `$init` take
their values as parameters and store them. **Cost:** one store per field per call, and the module
keeps the last record between calls. No leaf can read an old state value, because `$fill`
overwrites every state slot before it runs a leaf.

- Globals for the record lost. `$fill` must store each output somewhere the host can read, so the
  module needs a memory anyway. One home for the record is simpler than globals plus memory.
- The host writes `in[]` itself, and `$fill` takes no parameters: lost. A host that is not
  JavaScript must then know the byte offsets. With parameters it needs only the field order,
  which `Bytecode.stateFields` gives.

**The memory never grows.** `toWasm` sizes it from `W`, `L`, `B` and the private regions that the
answers select, rounded up to whole 64 KiB pages. Every address in the module is a compile-time constant below that size.

**The module's own exports start with `$`.** An author can name an output `fill`, `init` or
`memory`. No identifier can spell a `$`, so `$fill`, `$init` and `$memory` never collide with a
leaf export. This is the rule that keeps `$kind` and `$args` apart from properties
(`src/evaluate.ts:101`–`104`).

**One export per leaf, under its output path.** A wasm export name is any string, so `tree_1.z` is
a legal name. Moveby decisions 42 and 57 ask for one export per property. What the export returns
once `$fill` keeps per-frame state is open (OQ14). `let` functions and spring helpers are not
exported.

### The instruction mapping

| bytecode | WebAssembly |
|----------|-------------|
| `Push(v)` | `f32.const v`, written from the four bytes of `v` as an `f32` |
| `LoadState(i)` | `i32.const 0`, `f32.load offset=4·i` |
| `LoadLocal(i)`, `StoreLocal(i)` | `local.get i`, `local.set i` |
| `Add Sub Mul Div Neg` | `f32.add f32.sub f32.mul f32.div f32.neg` |
| `Lt Gt Le Ge Eq` | `f32.lt f32.gt f32.le f32.ge f32.eq`, then `f32.convert_i32_u` |
| `JumpIfFalse … Jump …` | `f32.const 0`, `f32.ne`, `if (result f32) … else … end` |
| `Call { target }` | `call (the index of target in funcs)` |
| `Ret` | the final `end` of the function |
| `Abs Sqrt` | `f32.abs f32.sqrt` |
| `Max Min` | `f32.max f32.min` |
| `Clamp` | `f32.max` with `lo`, then `f32.min` with `hi`, as `x.max(lo).min(hi)` |
| `Sign Step Mix Select` | short sequences on scratch locals |
| `Sin Cos Exp` | `call $sin`, `call $cos`, `call $exp`: the module's own functions (phase 7) |
| `Pow` | `call $pow`, which holds the question-8 test (phase 7) |
| `Mod` | OQ4 decides. WebAssembly has no float remainder [WASM-BIN]. |

**A `Push` is written by its bits.** After the fold, `v` can be `-0`, `NaN` or an infinity. The
encoder writes `Math.fround(v)` through a `DataView` in little-endian order, so `-0` keeps its sign.

Frame slot `i` becomes wasm local `i`. The parameters are already wasm locals `0 … arity-1`. Each
function declares `frame - arity` more `f32` locals, plus four scratch locals for the builtins with
more than one operand. `fpDelta` and `arity` on `Call` are not needed, because wasm passes
arguments as parameters.

**Every `if` condition goes through `f32.ne 0`,** also after a comparison. One rule then holds for
every condition: NaN takes the first arm, as it does for `JumpIfFalse`. **Cost:** up to seven bytes
per `if`.

**The `pow` ruling is part of the algorithm.** When `a` is `1` or `-1` and `b - b` is not equal to
itself (so `b` is NaN or infinite), `pow` gives `1` (question 8, D16). `$pow` and the TypeScript
copy both test this first, so every host gets the ruled value.

### What `$fill` does

```
$fill(s0 … s(n-1)):
    store s0 … s(n-1) into in[0 … n)
    for each leaf k, in output-table order:
        out[k] = call leaf_k                       ── phase 8 changes this line, see below
```

A leaf that reads another leaf calls it, as in the bytecode. So a property read by ten readers
runs eleven times per frame, as in `evaluate` before D11 and in `runtime/` today.

**The work grows with the number of call paths, not the number of functions.** A function that
two callers read, each read by two callers, runs four times. Each new level doubles the count.
`evaluate` runs it once per frame, because of its memo (D11). No step ceiling exists: the owner
removed it in D15, because a ceiling fired on a legal program of this kind. So a program that
`evaluate` draws fast can make one `$fill` slow. OQ7 decides whether the module keeps a memo.

### Phase 8 — the `leaf-memo` skip inside `$fill` (only under OQ1 a)

`leaf-memo` (phase 1) gives each leaf a read-set, `reads`, in the output table. `toWasm` turns
each read-set into constant code. The set never reaches the module as data.

**Each value is kept once.** This is the layout of `instance-memory` (its Architecture › The
layout), which the owner ordered this plan to take on 2026-11-30. The module holds no full copy
of last frame's record:

```
 in[] slot      what holds last frame's value        how its change bit c_i is set
 ─────────      ─────────────────────────────        ─────────────────────────────
 state  0..n    in[i] until $fill writes it          compare before the write (OQ8 picks the copy)
                — or last[i] under OQ8 (b)
 static n..n+k  in[i], written by $init only         no compare: c_i = $fresh
 snap   n+k..W  in[i] is delta's own store           the step sets it when it writes the slot
                (OQ5 a: no second copy)              on a rising edge; else c_i = $fresh
```

```
$fill(s0 … s(n-1)):
    for each state slot i in 0 … n:                 one i32 local per slot
        c_i = $fresh  OR  (bits(s_i)  ≠  i32.load in[i])     OQ8 (b): i32.load last[i]
        store s_i into in[i]                                  OQ8 (b): also into last[i]
    OQ5 (a): step each block in table order. On a rising edge, for each snapshot slot s:
        c_s = $fresh  OR  (bits(new)  ≠  i32.load in[s]);  store new into in[s]
    for each leaf k:
        if  c_r1 OR c_r2 OR …   for r in reads(k)   an OR chain fixed at compile time;
            cache[k] = call leaf_k                  a static slot in the set tests $fresh only
        out[k] = cache[k]                           under OQ2 (ii); under (i), out[] is the cache
    $fresh = 0
```

- **The compare is on bits.** `i32.reinterpret_f32` and `i32.load` give the same four bytes as
  the `f32`. So `+0` and `-0` differ, and two equal NaN bit patterns are equal. This is
  `Object.is` with one difference: two NaNs with different bits count as a change. That runs a
  leaf that could skip, and it is never stale.
- **The compare sees the value after rounding.** `$fill`'s parameters are `f32`, so a host
  value arrives rounded [JS-API]. `Instance.draw` compares the raw host value
  (`src/evaluate.ts:184`), and `instance-memory` keeps that (its OQ2 a). A change below `f32`
  precision therefore runs a leaf in TypeScript and skips it here. Both give the same bits. Only
  a `skips` count could differ (OQ3 b).
- **`$fresh`** makes the first `$fill` after `$init` run every leaf. `$init` is the only writer
  of the static slots, and it sets `$fresh`. So a static slot needs no compare, and no copy.
- **A snapshot slot needs no copy.** Under OQ5 (a), the step writes a slot only on a rising
  edge, and it sets the change bit at that moment. Between edges the slot does not change.
  After `$reset`, the old value stays in the slot, and the next rising edge compares with it.
  This is the rule of `instance-memory` (its Architecture › Why each decision matches today's).
- **A changed leaf that reads an unchanged leaf calls it.** The call runs the unchanged leaf's
  code again. `Instance.draw` does not: it gives the caller the stored value
  (`src/evaluate.ts:185`–`194`). Both give the same bits. Only the work and the counts differ.
  Reading `cache[]` there needs a second body per leaf, and this plan does not take it
  (Non-goals).
- **Two implementations of the skip rule exist:** `Instance.draw` and this code. Both are tested
  against an oracle that skips nothing, so neither can drift without a red test. For a program
  with no `delta`, the oracle is `evaluate`. For a program with `delta`, OQ5 decides.

### What `toWasm` refuses

`toWasm` throws on four shapes that the compiler never produces:

- a jump outside the `emitBranch` shape,
- a backward jump,
- a `Ret` before the last instruction of a function,
- a call cycle.

A throw means a compiler bug (§10, the TypeScript craft rule). The cycle check and the jump check
keep commitments 5 and 6 true for a `Bytecode` object that was built by hand.

### The loader

`loadWasm(bytes, bytecode)` returns `{ init(statics) }`. `init` returns `{ draw(state) }`, the
same surface as `src/evaluate.ts`. The module carries no names (redesign fork I), so the wrapper
reads them from `bytecode.outputs`, `stateFields` and `staticInputs`.

1. (OQ13 a.) `init` checks every declared static name as an own key, and throws `InitError` for a missing
   one, as `src/evaluate.ts:117` does. It instantiates the module with an empty import object, then calls
   `$init`. Each `init` makes its own instance, so two instances share no memory.
2. `draw` refuses a short state with the message that `evaluate` uses (`src/evaluate.ts:148`–`151`). It
   calls `$fill`, reads `out[]` through one `Float32Array` view, and builds a fresh record. The
   record rule (`$kind`, `$args`, the own-property write) comes from one helper that
   `src/evaluate.ts` exports, so the two paths cannot disagree on the record's shape.

A raw call to `$fill` skips the length check. A missing field then arrives as NaN. Constraints
names this cost.

### What a host still needs

The module has no imports. It is not yet self-sufficient. A host needs four things from outside
its code:

```
                ┌──────────── module.wasm ────────────┐
 host ──$init──►│ in[]  statics                        │
      ──$fill──►│ in[]  state ─► leaves ─► out[]       │──► host reads out[]
                └──────────────────────────────────────┘
        ▲ needs, from outside the code:
        1  the table: field order, out[] offset, leaf order, $kind, $args, block names   OQ11
        2  the wrapper rules: InitError, the short-state check, the record shape         OQ11, OQ13
        3  the contract: call order, read-only regions                                  host docs
        4  a stack deep enough for the deepest call path                                OQ12
```

1. **The table.** Only `Bytecode` holds the names and order of the state fields and static
   inputs, the `out[]` offset (`4·W`) and its leaf order, each object's `$kind` (a static slot,
   or a call name and its literal `$args`), and the `delta` block names. The module has no
   strings, so the call name and `$args` cannot live in its code. The owner's fork I
   (`.claude/docs/moveby-lang-redesign-20261129.md` §7) says the module carries no manifest.
   OQ11 decides whether the module carries this table.
2. **The wrapper rules.** `InitError`, the short-state check and the record shape live in
   `loadWasm`. A host that is not JavaScript writes them again from the table. In another
   engine, a call with too few arguments can be a call error, not NaN.
3. **The contract.** These rules hold for every host, and the module cannot enforce them,
   because it may not trap:
   - Call `$init` once before the first `$fill`. If not, every static input reads as `0`.
   - Pass the state fields to `$fill` in `Bytecode.stateFields` order, as `f32`.
   - Do not write into the math tables, into `out[]` under OQ2 (i), into `in[]` under OQ8 (a),
     or into the memo flags under OQ7 (b).
   Phase 7 writes the contract into `README.md`.
4. **The stack.** Each engine has its own call-stack size. A deep, legal call graph can trap in
   one engine and run in another. That is a draw-time error (commitment 8), and it differs by
   host. OQ12 decides the bound.

### Why the tests may use exact equality

§10 forbids exact equality between `evaluate` and the Rust runtime for the transcendentals. That
rule does not apply to this comparison, for three reasons:

1. For `+ − × ÷ √` on `f32` inputs, one `f64` operation and one rounding give the correctly rounded
   `f32` result [Figueroa]. WebAssembly computes the same operations in `f32` directly [WASM-NUM].
2. For `sin`, `cos`, `exp` and `pow`, both sides run the same algorithm, step for step, with
   only exact operations (Architecture › The forks the owner closed). `f32.demote_f64` and
   `Math.fround` both round to nearest, ties to even [WASM-NUM] [ECMA-262]. So the same input
   bits give the same output bits, in any engine. OQ10 decides how the two copies stay the same.
3. A NaN payload is not deterministic in WebAssembly [WASM-NUM]. The tests treat any NaN as equal
   to any NaN.

Reason 2 holds on every host, not only in one Node process. It fails only if the two copies of
the algorithm differ in one step, and the phase 7 tests compare them.

## Implementation Plan

Each phase is one end-to-end step: a program that failed before runs after it (memory:
`feedback-commit-by-feature`). Every test goes into `test/wasm.test.ts`. Its helper
`agree(source, statics, states)` draws each state through `loadWasm` and compares the record
with `evaluate(bytecode, [...state, ...statics])`: the same keys, the same bits, or both NaN. Every
state in a test has exactly the declared width. `evaluate` is the oracle only for a program with no
`delta`. OQ5 decides the oracle for a program with `delta`.

**A constant program tests only `f32.const`.** The fold computes it at compile time, so
`out field y = 2 + 3 * 4` compiles to `Push 14, Ret`. A test of an instruction compiles with
`compile(ast, { fold: false })` (`src/compile.ts:556`), or reads its operands from the state.

**Both gates apply to every phase.** The test gate is the named command **and** `npm run check`.
The comprehension gate names only a topic. The agent writes the exact question, three lines or
shorter, at the phase boundary, so the owner cannot predict it.

### Phase 1 — a field program draws through wasm

Build:

- the encoder and the full module layout, with no imports, `$memory`, `$init` (no parameters
  yet) and `$fill` (no parameters yet);
- `toWasm` for `Push`, `Add`, `Sub`, `Mul`, `Div`, `Neg`, `Ret`; one export per field leaf;
- `loadWasm` with `init` and `draw`, for fields only;
- the record helper, moved out of `evaluate` into an export of `src/evaluate.ts`;
- the exports from `src/index.ts`.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: fields and arithmetic"`

- `a constant field draws its record`. `out field y = 2 + 3 * 4` gives `{ y: 14 }`.
- `arithmetic agrees bit for bit with evaluate`. The cases include `1 / 3`, `0.1 + 0.2`, `1 / 0`,
  `0 / 0`, and implicit multiplication. They compile with the fold off, so each instruction runs.
- `a folded Push of -0, NaN and ±Infinity keeps its value`. The same cases with the fold on.
- `the module validates and has one memory that never grows`.
- `outputs named fill, init and memory validate and draw`.
- `each field leaf is an export under its name`.

Comprehension gate topic: the bytes of one `f32.const`, and why `$fill` cannot collide with a
field export.

### Phase 2 — state, comparisons and branches

Build: the `$fill` parameters, `LoadState` as a memory load, the five comparisons, the
`emitBranch` rebuild as `if/else`, the refusal of every other jump shape, and the short-state
check in `draw`.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: state and branches"`

- `$fill takes the state fields as parameters, in declaration order`. It asserts `$fill.length`.
- `a short state is refused with the evaluate message`.
- `comparisons yield one or zero`.
- `any non-zero condition takes the first arm, NaN included`.
- `a four-arm piecewise chain agrees with evaluate on every interval`.
- `a WHEN override agrees with evaluate on both sides of its condition`.
- `a jump outside the if/else shape is refused`. The input is hand-built: a backward `Jump`, and a
  `Jump` with no `JumpIfFalse` before it.

Comprehension gate topic: how `toWasm` finds the two arms from the two jump targets.

### Phase 3 — static inputs and objects

Build: the `$init` parameters, the static slots, the missing-input check that OQ13 selects, one `out[]` slot
and one export per object property, and the object record with `$kind` and `$args`.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: static inputs and objects"`

- `$init takes the static inputs as parameters, in declaration order`.
- `a missing static value throws InitError with code static_input_missing` (OQ13 a), or
  `$init returns the index of the first missing static value` (OQ13 b).
- `a field that reads a static input agrees with evaluate`.
- `a name kind gives the static value as $kind, every frame`.
- `a call kind gives its name and a fresh $args array every frame`.
- `two instances of one module share no memory`.

Comprehension gate topic: where in memory a static input sits, and which call writes it.

### Phase 4 — functions, `let`, and reads between outputs

Build: `LoadLocal`, `StoreLocal`, `Call`, the local declarations, and the call-cycle refusal.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: functions and reads"`

- `a let is computed once and read from a local`.
- `a direct call passes arguments as parameters`.
- `a caller reads its own locals after a call returns`.
- `a property reads a sibling and another object's property`.
- `a diamond call graph agrees with evaluate`.
- `a call cycle in hand-built bytecode is refused`.

Comprehension gate topic: what `$fill` runs when `tree_1.z` reads `tree_1.y`, and how many times
`tree_1.y`'s code runs in one frame.

### Phase 5 — the builtins that wasm can express

Build: `Abs`, `Sqrt`, `Max`, `Min`, `Clamp`, `Sign`, `Step`, `Mix`, `Select`.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: builtins"`

- `each builtin agrees with evaluate on a grid of NaN, signed zeros, infinities and ordinary
  values`.
- `mix rounds 1 - t to f32 at every step`. With a = 8.49608113639988e-7, b =
  -1.3595015957434953e-7 and t = 0.06497559696435928, both backends give 7.855708190618316e-7
  (measured 2026-10-25).
- `max, min and clamp give NaN for a NaN input`. It asserts NaN for `max(sqrt(-1), 1)` and for
  `clamp(sqrt(-1), 0, 1)`, in both backends.
- `interpolate with every curve agrees with evaluate`. It uses the spring helpers, so it waits for
  phase 7's `Exp`, `Cos` and `Sin`. It is listed here and runs in phase 7.

Comprehension gate topic: the NaN path through the lowering of one builtin.

### Phase 6 — the language's `sin`, `cos`, `exp` and `pow`, in TypeScript

This phase changes no wasm code. It makes `evaluate` compute the four functions with the
algorithm that OQ9 picks, so that phase 7 has an oracle to match. It is a behaviour change of
`evaluate`: the last bits of a transcendental can move.

Build:

- the algorithm in a new file, `src/math.ts`, in the form that OQ10 picks;
- the `Sin`, `Cos`, `Exp` and `Pow` arms of `src/evaluate.ts` call it, and the header comment of
  `src/evaluate.ts` says so;
- the `CLAUDE.md` §10 rule on numbers: the transcendentals are bit-identical between `evaluate`
  and wasm, and stay approximate against the Rust runtime; surface `F` gains `src/math.ts`;
- `docs/04-bytecode.md:164`, `docs/06-runtime.md:279` and `README.md:176` state the definition;
- any scenario whose pinned value moves, with its row in `e2e/CASES.md`, re-measured;
- the differential test regenerated. Its tolerance against Rust stays.

Test gate: `npx vitest run test/compile.test.ts -t "math: the definition"`, then
`node scripts/differential.mjs && npm run test:runtime`, then `npm run check`.

- `sin, cos and exp give a NaN for a NaN and the IEEE value at ±0 and ±Infinity`.
- `pow of ±1 to NaN or ±Infinity is 1, and every other IEEE special case holds`.
- `each function stays within the error bound of OQ9's source, over seeded samples` against
  `Math.*` in `f64`. The test states the measured largest error.
- `the algorithm calls no Math function but fround, floor, trunc and sqrt`. A source scan.
- `sin of a huge argument is reduced exactly`: `sin(1e30)` and the other values that OQ9's source
  names.

Comprehension gate topic: one step of the range reduction for a given input, and what a fused
multiply-add there would change.

### Phase 7 — transcendentals in the module, `pow`, the examples, and the binding text

Build:

- `$sin`, `$cos`, `$exp` and `$pow` as module functions, from `src/math.ts` by OQ10's rule, with
  no `loop`; each loop of the algorithm unrolled to a proven worst case;
- the math tables as a data segment, if OQ9's algorithm has any;
- an amendment to `CLAUDE.md` §10, commitments 3, 5 and 6, that states what holds on the wasm path;
- one line for `src/wasm.ts` in the `README.md` layout, and a host section in `README.md` with
  the contract of Architecture › What a host still needs, point 3;
- the module size of each example, recorded in this plan's status section.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: transcendentals and examples"`

- `sin, cos, exp and pow agree with evaluate bit for bit`. Seeded samples over every binade, and
  the special values. A comment above the test states the three reasons from Architecture.
- `the module of every example has no import section`.
- `pow of ±1 to NaN or ±Infinity is 1`.
- `interpolate with every curve agrees with evaluate` (from phase 5).
- `every example agrees with evaluate on 400 samples`. It uses the ranges in
  `scripts/differential.mjs`. It needs the `Mod` lowering for `examples/oscillate.moveby` (OQ4).
  For `examples/delta.moveby` it needs OQ5 (a) or (b). Under OQ5 (c) that example is a
  `toWasm` refusal test.

Comprehension gate topic: why exact equality holds for the transcendentals on every host, and
what would break it.

One run outside the gate: every `f32` input of `sin`, `cos` and `exp` (2³² each) through both
copies, 0 differences expected. Record the result in this plan's status section.

### Phase 8 — `$fill` skips a leaf whose reads did not change (only under OQ1 a)

**Depends on `leaf-memo` phase 1**, which adds `reads` to the output table. That plan is
`implemented`, so the dependency is met. Under OQ1 (b) or (c) this phase does not exist, and the
plan has seven phases.

Build: the `cache[]` array, `$fresh`, the compare of each state slot that OQ8 selects, the
change bit of each snapshot slot in the step (under OQ5 a), the OR chain per leaf, the reset in
`$init`, and the store into `out[]` that OQ2 selects.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: skip unchanged leaves"`

- `over every example, 200 seeded frames agree with evaluate`. Each frame changes a random subset
  of slots, with values from `0`, `-0`, `NaN`, `±Infinity` and random finite numbers.
- `a leaf whose reads did not change is not run`. The test writes a sentinel into the leaf's
  `cache[k]`, draws the same state, and finds the sentinel in the record. A run would overwrite it.
- `+0 to -0 runs the leaves that read the slot`.
- `the first $fill after $init runs every leaf`.
- `a host write into out[] does not reach the next frame` (under OQ2 ii).
- `a host write into a state slot of in[] does not reach the next change test` (under OQ8 b).
- `a rising edge that stores the old snapshot value again runs no leaf that reads only that
  slot` (under OQ5 a).
- `the memory holds no copy of a static slot or a snapshot slot`. It asserts the memory size
  from `W`, `L` and the regions that the answers select.

Comprehension gate topic: why a static slot needs no compare, and what a host write into a state
slot of `in[]` does to the next frame under OQ8's answer.

## Requirements

Functional:

- [ ] `toWasm` output passes `WebAssembly.validate` for every program in `test/wasm.test.ts` and
      in `examples/`.
- [ ] For each of those programs and each state of the declared width, the `loadWasm` record
      equals the `evaluate` record: the same keys, the same bits, or both NaN.
- [ ] `draw` refuses a short state with the `evaluate` message. Under OQ13 (a), `init` throws
      `InitError` for a missing static value.
- [ ] `toWasm` throws on a backward jump, on a jump outside the `emitBranch` shape, and on a call
      cycle.
- [ ] An output named `fill`, `init` or `memory` compiles, validates and draws.
- [ ] `max(sqrt(-1), 1)` gives NaN in `evaluate` and in wasm.
- [ ] A folded `Push` of `-0`, `NaN`, `Infinity` or `-Infinity` gives the same value in wasm.
- [ ] `pow` of ±1 to a NaN or infinite power gives `1` in `evaluate` and in wasm.
- [ ] No module has an import section. Each instantiates with an empty import object.
- [ ] `sin`, `cos`, `exp` and `pow` give the same bits in `evaluate` and in wasm, for every input
      the tests try, and for every `f32` input of `sin`, `cos` and `exp` in the one run outside
      the gate.
- [ ] `src/math.ts` calls no `Math` function but `fround`, `floor`, `trunc` and `sqrt`.
- [ ] Phase 8, under OQ1 (a): `$fill` runs a leaf only after `$init`, or when a slot in its
      read-set changed bits.
- [ ] Under OQ11 (a): `loadWasm(bytes)` draws every example with no `Bytecode`.
- [ ] Under OQ12 (a) or (b): `toWasm` refuses a program whose deepest call path is over the
      bound, with a diagnostic that names the path.
- [ ] `README.md` states the host contract.

Non-functional:

- [ ] No new npm dependency. `dependencies` in `package.json` still lists only `langium`.
- [ ] Each module has exactly one memory. No module contains `memory.grow`.
- [ ] Every memory address in a module is a compile-time constant below the memory size.
- [ ] `npm run check` is green at every phase boundary.
- [ ] The status section records the module size of each example.

## Non-goals

- **Run an untrusted `.wasm` file safely.** The owner accepted this cost with option B. Untrusted
  bytecode still has `runtime/`, until a follow-up plan retires it.
- **Retire `runtime/`, or take `evaluate` out of the public API.** The owner kept both in this
  plan (Architecture › The forks the owner closed). A follow-up plan retires `runtime/`.
- **Give `runtime/` the language's transcendentals.** It keeps `f32::sin` and the others, and the
  differential test keeps its tolerance. The follow-up plan retires that crate.
- **Fold `sin`, `cos`, `exp` or `^`.** Commitment 7 keeps them out of the fold, because the Rust
  runtime still computes other bits. A later plan can revisit this once `runtime/` is gone.
- **Fix D1 inside `runtime/`.** The follow-up plan retires that crate, so a fix there is wasted
  work.
- **Read an unchanged leaf from `cache[]` inside another leaf.** It needs a second body per leaf.
  A changed reader re-runs an unchanged leaf it reads. `Instance.draw` already does this on the
  TypeScript side (`src/evaluate.ts:185`–`194`). A later plan can do it on this side.
- **A CLI, multi-file `import`, or the bytecode wire format.** On the wasm path, the `.wasm` file
  plus the output table replaces the wire format. OQ11 decides whether the table is inside the
  `.wasm` file. A standalone module still needs a host that
  calls `$fill` and reads the memory. A module that runs as a program, with WASI and a start
  function, is that CLI.
- **Optimise the module.** Commitment 7 allows only a change that gives the same bits for every
  input, and a general wasm optimizer does not promise that.
- **Rename `npm run build:wasm`.** It still builds the Rust runtime. The new path needs no wasm
  toolchain.
- **Rewrite the handbook.** Parts 4 to 6 describe the runtime path. That text stays true until the
  follow-up plan retires `runtime/`.

## Open Questions

**OQ1 — Does `$fill` skip a leaf whose reads did not change?** (the owner asked, 2026-11-30)

- (a) **Yes, inside the module, as phase 8. Recommended.** `$fill` is one call per frame, and
  the skip costs no crossing between JavaScript and wasm. It answers the cost that the gap
  document names and did not measure: `fill` runs every leaf every frame
  (`.claude/docs/animation-language-gap-20261129.md` §7.4). The owner picked a static read-set
  in `leaf-memo` (2026-11-30), so the module can hold each set as constant code. `leaf-memo` is
  `implemented`, so phase 8 can start when phase 7 ends. **Cost:** the skip rule then has two
  implementations.
- (b) Yes, in the JavaScript wrapper. `draw` calls only the changed leaf exports and keeps the
  values itself. **Cost:** one crossing per changed leaf, not one per frame. It drops the single
  `$fill` of decision 42. It shares `leaf-memo`'s code, so the rule has one implementation.
- (c) No, not in this plan. **Cost:** every frame runs every leaf until a later plan.

**OQ2 — Under OQ1 (a), is `out[]` the cache?**

- (i) Yes. Each skipped leaf keeps last frame's value in `out[]`. **Cost:** the memory is
  exported. A host that writes into `out[]`, or keeps a view of it and mutates it, makes every
  skipped leaf wrong, with no error. The host must treat `out[]` as read-only.
- (ii) **No. A private `cache[]`, and `$fill` copies it to `out[]` every frame. Recommended.**
  **Cost:** `L` more stores per frame and `4·L` more bytes of memory. A host write into `out[]`
  then lasts one frame.

**OQ3 — Does the wasm instance have `stats()`?** On 2026-11-30 the owner picked a public
`Instance.stats()` in `leaf-memo`. This loader promises the surface of `src/evaluate.ts`.

- (a) **No. `loadWasm` gives `draw` only. Recommended.** The plan states that the surface is
  `draw`, not the whole `Instance`. **Cost:** a host that changes to the wasm path loses the
  counts, and its type no longer matches `Instance`.
- (b) Yes, and the module counts. Each leaf function counts its entries in memory. **Cost:** a
  load, an add and a store for each entry, in every frame, plus memory for the counts. The
  module also needs a count for each skip. The `calls` count then differs from the TypeScript
  count unless the module has the memo of OQ7 (b): without it, a reader runs the leaf again
  where `draw` reads a stored value.
- (c) Yes, and the wrapper reports the frames only. The wrapper cannot see inside `$fill`.
  **Cost:** the numbers do not mean what the TypeScript numbers mean.

**OQ4 — How does the module compute `Mod`?** (found in review, 2026-11-30)

`mod-pi-tau` landed first, so this plan owes the lowering. `examples/oscillate.moveby` uses `%`.
`evaluate` computes the truncated remainder `a % b` in `f64`, which is exact, and then adds `|b|`
when the result is below zero (`src/evaluate.ts:426`–`438`). WebAssembly has no float remainder
[WASM-BIN].

A host import for the remainder was option (a). The owner made the module standalone on
2026-11-30, so (a) is no longer open.

- (b) **An exact remainder inside the module, as a math function `$mod`. Recommended.** The
  truncated remainder of two floats is exact, so any correct algorithm gives the bits of JS `%`.
  `evaluate` needs no change. The module then does the `r < 0 → r + |b|` fix with `f32.lt`,
  `f32.abs` and `f32.add`. **Cost:** an exact `fmod` needs either a loop, which the module may not
  have, or a fixed unrolled sequence. No source in this plan proves such a sequence exact. It must
  be written, then measured over every `f32` pair class, like the 198,393 pairs of `mod-pi-tau`.
  One copy per module, not per `%`.
- (c) `toWasm` refuses a program that uses `%`, and a later plan adds it. **Cost:**
  `examples/oscillate.moveby` does not run on the wasm path. Phase 7 tests the refusal for it.

**OQ5 — Does the wasm path run a program that uses `delta`?** (found in review, 2026-11-30)

A `delta` program keeps one "on" flag per block and one stored value per snapshot slot between
frames. Each frame, `draw` runs every block condition, copies on a rising edge, and writes the
snapshot slots into the record before any leaf runs (`src/evaluate.ts:153`–`175`). For such a
program the output depends on the frames before it, so the stateless `evaluate` cannot be the
oracle. Under (a) and (b), `agree` compares each frame with a fresh `init(bytecode,
statics).draw` that gets the same state sequence.

- (a) **Yes, and `$fill` steps the blocks. Recommended.** The module holds one flag per block,
  `on[]`. The snapshot slots of `in[]` are the stored values, so the module keeps no second copy
  (the `instance-memory` layout). `$fill` writes the state, runs each condition function, and
  writes a snapshot slot on a rising edge, then runs the leaves. **Cost:** one new phase, between phases 4
  and 5. More memory per instance. The module holds history, so `$init` clears it, and the
  module needs a `$reset` export (OQ6).
- (b) Yes, and the wrapper steps the blocks. The module exports each condition function, and the
  wrapper writes the snapshot slots through the memory view. **Cost:** `$fill` must split in
  two, because a condition reads the state that `$fill` writes. One crossing per block per
  frame. A host that is not JavaScript must repeat the step rule.
- (c) No. `toWasm` refuses a `Bytecode` whose `blocks` is not empty, and a later plan adds it.
  **Cost:** `examples/delta.moveby` does not run on the wasm path. The layout keeps `s = 0`.

**OQ6 — Under OQ5 (a) or (b), does the wasm instance have `reset()` and `snapshots()`?** (found
in review, 2026-11-30)

`reset()` changes what the next frame draws: the next frame whose condition holds is a rising
edge. `snapshots()` only reports.

- (a) **Both. Recommended.** `reset()` calls `$reset`, which clears the flags. `snapshots()`
  reads the flags and stored values through the memory view and names them from `bytecode.blocks`.
  **Cost:** one more export, and a wrapper copy of the report rule in `src/evaluate.ts:210`–`231`.
  The record helper is not enough. The report rule must also move into a shared helper, or the
  two copies can drift.
- (b) `reset()` only. **Cost:** a host that changes to the wasm path loses the report, and its
  type no longer matches `Instance`.

**OQ7 — Does `$fill` keep a per-frame memo of zero-argument calls, as `evaluate` does (D11)?**
(found in review, 2026-11-30)

Architecture › What `$fill` does states the problem: without a memo, the work grows with the
number of call paths.

- (a) No. A `call` stays a plain `call`. **Cost:** a program with shared reads several levels
  deep can make one `$fill` far slower than `evaluate`. No ceiling stops it (D15).
- (b) **Yes. Recommended.** Each zero-argument function gets a flag and a value slot in memory.
  `$fill` clears the flags first. A `call` to such a function becomes: if the flag is set, load
  the value. Otherwise call, store the value, and set the flag. **Cost:** a load and a branch at
  each such call, one store per function per frame for the flags, and two more words of memory
  per zero-argument function.
  A leaf export that the host calls outside `$fill` sees last frame's flags, so a leaf export
  must clear them first, or the host must call `$fill`. Under OQ1 (a), phase 8 can set the flag
  of each skipped leaf, as `draw` seeds its memo. The Non-goal on `cache[]` reads then falls
  away.

**OQ8 — Under OQ1 (a), what does a state slot compare with?** (from the `instance-memory`
layout, 2026-11-30)

`instance-memory` keeps one record, and a state slot holds last frame's value until `draw`
writes it. There the record is the instance's own memory, and that plan names the cost: "A
future edit that hands `rec` to the host … breaks the change test." Here the memory is exported
as `$memory`, so the host can always write `in[]`. This is the hazard of OQ2, in the other
direction.

- (a) **`in[i]` itself, the `instance-memory` layout exactly.** No `last[]`. **Cost:** a host
  that writes a new value into `in[i]` between frames, then passes the same value to `$fill`,
  gets no change bit. Each leaf that reads slot `i` keeps a stale value, with no error. The host
  must treat `in[]` as owned by the module.
- (b) **A private `last[0 … n)` for the state slots only. Recommended.** Static and snapshot
  slots still follow the `instance-memory` layout. **Cost:** `4·n` more bytes and `n` more
  stores per frame. A host write into `in[]` then lasts until the next `$fill`, as OQ2 (ii)
  makes a host write into `out[]` last one frame.

**OQ9 — Which algorithm defines `sin`, `cos`, `exp` and `pow`?** (from the owner's standalone
decision, 2026-11-30)

The algorithm becomes the language's definition, so its choice is a one-way door in the same
sense as the number type: a later change moves the last bits of every program that uses it. Each
option below is a port of published code. Only the musl files named in References were opened,
and none was measured. The claims on error come from the sources' own descriptions [musl] [fdlibm] [CORE-MATH], and phase
6 measures them.

- (a) **The `f32` functions of musl libc: `sinf`, `cosf`, `expf`, `powf`. Recommended.** They
  take an `f32`, compute in `f64` inside, and round once. The sources state an error below one
  unit in the last place. **Cost:** `expf` and `powf` use small tables, so the module gets a data
  segment that the host can overwrite. Both also do unsigned 64-bit integer add and shift on the
  bits of an `f64` [musl]. WebAssembly has `i64`. JavaScript has no 64-bit integer type, so the
  TypeScript side uses `BigInt` or two 32-bit halves, which is slower. `sinf` and `cosf` send a
  huge argument to `__rem_pio2_large`, which has a `goto recompute` that depends on the data
  [musl]. The module may have no loop, so the port needs a proven worst case for a single `f32`
  input, and nobody has shown one. The result is not always the nearest `f32`, so a future
  implementation must copy this algorithm, not only be accurate. The code is MIT-licensed, and
  the port keeps the notice.
- (b) The `f64` functions of fdlibm, then one rounding to `f32`. These are close to what V8's
  `Math.sin` computes today [V8-ieee754], so fewer pinned values move. **Cost:** larger and slower
  code than an `f32` function needs. The `f64` `pow` is long. Two roundings, so the result is not
  always the nearest `f32` either.
- (c) Correctly rounded `f32` functions (CORE-MATH). Each result is the `f32` nearest to the true
  value. So the definition is "the true value, rounded", and any correct implementation, in Rust
  or elsewhere, matches it without a copy of this code. **Cost:** the hardest port, with a rare
  slow path for hard cases. The size is not known here.

**OQ10 — Does the algorithm have one source, or two copies?** (from the owner's standalone
decision, 2026-11-30)

Measured 2026-11-30, Node 24.11, on an illustrative Taylor kernel for `sin` (not the musl code),
over every `f32` in [0.125, 0.78] (21,474,837 inputs): a different order of the `f64` steps
changed 0 results. One step rounded to `f32` by mistake changed 149,904 results (0.7%). Seeded
samples found that mistake 5 times in 400 and 691 times in 100,000. So the samples in the gate
find a common slip. The risk is in a path that samples rarely reach: the huge-argument
reduction, the edge of a table index, and `pow`, which has 2⁶⁴ inputs.

- (a) **One source. Recommended, weakly.** `src/math.ts` writes each function once, as a list of
  `f64`, `f32`, `i32` and `i64` operations. `evaluate` runs the list. `toWasm` encodes the same
  list. The steps cannot differ. Each operation still has two implementations, one in TypeScript
  and one as a wasm opcode, so the tests must pin each operation. **Cost:** an operation set to
  design, with a select or a forward branch for the special cases, table loads, and `i64`
  operations that TypeScript emulates. The list cannot hold a loop (OQ9 a states the open one).
  `evaluate` interprets the list, so its transcendentals are slower. A variant generates the
  TypeScript from the list and commits it, as `src/generated/` is committed: it removes the
  speed cost, and adds a generator and a stale-output check.
- (b) Two copies: a plain TypeScript function, and a hand-written wasm body in `src/wasm.ts`.
  Each copy reads like its source. **Cost:** a step that differs between the copies is found only
  by the tests: the seeded samples in the gate, and the run over every `f32` input outside it.
  That full run proves `sin`, `cos` and `exp` equal on the day it runs. It does not protect a
  later edit, and `pow` is only sampled.
- (c) One copy, in WebAssembly. `toWasm` builds the math, and `evaluate` instantiates the same
  functions and calls them. Nothing can drift. **Cost:** `evaluate` then needs WebAssembly. The
  owner's words were "`evaluate` runs the same algorithm in TS", so this option changes that
  decision. Phase 6 then needs the encoder first.

**OQ11 — Does the module carry the table that a host needs?** (the owner asked, 2026-11-30)

Architecture › What a host still needs, point 1, lists the table. Today only `Bytecode` holds it,
and `loadWasm` takes `Bytecode` as its second argument. The owner's fork I (2026-11-29) says
"The page and the module carry no manifest." So option (a) reopens fork I, and only the owner
can do that.

- (a) **Yes, in a custom section that engines ignore. Recommended, if "standalone" means one
  file.** The section holds the table without the `file:line` of each entry, so only the build
  still sees those, as fork I asks. `loadWasm(bytes)` needs no `Bytecode`. **Cost:** it reopens
  fork I. A format to define and version. A host that is not JavaScript needs a reader for it.
  The module grows by the size of the table.
- (b) No. The `.wasm` file and the table ship as two files, as fork I says. **Cost:** two files
  to keep in step. A mismatch is silent: a host that passes the fields in another order gets
  wrong values, with no error. An exported hash of the table can detect it, at the cost of one
  more export.

**OQ12 — Does `toWasm` bound the call depth?** (the owner asked, 2026-11-30)

Each engine has its own call-stack size. A deep, legal call graph can trap in one engine and
run in another (Architecture › What a host still needs, point 4). Proof B bounds the depth to
`MAX_CALLS = 16` and the frame slots to `MAX_FRAME = 64` (`runtime/src/verify.rs:31`–`35`). The
compiler checks only for a cycle, not the depth.

Two facts weigh on this question:

- The behaviour suite pins a call chain 21 deep as legal: `@LIM-03` (`e2e/features/limits.feature:66`–`95`),
  `y` reads `f20`, which reads `f19`, and so on to `f0`. The fold can compute that exact program
  to a constant, but the same chain over a state field keeps its 21 levels.
- In D15 (2026-11-30) the owner removed the step ceiling, and chose that over init-time
  structural checks, because the ceiling fired on a legal program. A depth bound is a
  structural check of that kind. It differs in one way: it guards a real engine trap, not a
  count that the project chose.

- (a) **Yes, a bound well above any depth the suite pins, measured on the engines the project
  names. Recommended.** `toWasm` walks the call graph, finds the deepest path, and refuses a
  program above the bound at compile time, so commitment 8 holds. **Cost:** a number to measure
  and keep. An engine that nobody measured can still trap. A legal program above the bound is
  refused on the wasm path: a structural check of the kind the owner declined in D15.
- (b) Yes, with Proof B's two bounds. The wasm path and the Rust path then accept the same
  programs on depth. **Cost:** it refuses a `@LIM-03`-shaped program over a state field, which
  `evaluate` draws and the suite calls legal. That goes against the direction of D15.
- (c) No bound. The host contract names the risk. **Cost:** a draw-time trap on some hosts,
  against commitment 8.

**OQ13 — Who checks for a missing static input?** (the reading of Decision H)

Decision H asks for "an init export that checks the asset set". The redesign later made static
inputs plain numbers, with `InitError` (code `static_input_missing`) for a missing one
(`src/evaluate.ts:117`). Until this review the plan held the agent's reading as a fact.

- (a) **The wrapper checks, and `$init` only writes. Recommended.** The same `InitError`, name
  and code as `evaluate`. **Cost:** a raw `$init` call with a missing argument gets NaN in
  JavaScript. A host that is not JavaScript repeats the check, from the table of OQ11.
- (b) `$init` returns the index of the first NaN argument, or `-1`. **Cost:** a NaN is no longer
  a legal static value. The wrapper maps the index to a name.

**OQ14 — What does a leaf export return?** (found in review, 2026-11-30)

Moveby decisions 42 and 57 ask for one export per property. A leaf export used to run the leaf
on the current `in[]`. Under OQ7 (b) and phase 8, the module keeps per-frame state: the memo
flags and `cache[]`. A direct call to a leaf export would see that state from the last `$fill`.

- (a) **It runs the leaf on the current `in[]`. Recommended.** Under OQ7 (b) the export clears
  the memo flags first. An export stays a function of `in[]`, which is what decisions 42 and 57
  describe. **Cost:** one store per zero-argument function on each export call under OQ7 (b). A
  host that calls every export runs every leaf a second time.
- (b) It returns `out[k]` from the last `$fill`. **Cost:** an export is no longer a function of
  `in[]`. A host write into `in[]` shows only after the next `$fill`. It is the simplest rule, and
  it has no memo caveat.

**OQ15 — Is the language's math a plan of its own?** (found in review, 2026-11-30)

Phase 6 changes `evaluate` for every host, with or without wasm. It needs only OQ9 and OQ10. It
writes `F`, `A`, `D` and three docs, and it collides with `fold`, which is in progress.

- (a) It stays phase 6 of this plan. **Cost:** it cannot start before this plan's T3, which waits
  on every other Open Question here.
- (b) **A plan of its own, `language-math`, which phase 7 of this plan depends on.
  Recommended.** It can reach T3 once OQ9 and OQ10 are answered. Its collision with `fold` gets
  its own board row. **Cost:** one more plan and row. This plan loses phase 6 and renumbers
  again, to seven phases. OQ9 and OQ10 move to the new plan.

## Constraints

Each §10 architectural commitment, and how this plan treats it:

1. **No dependencies, no allocator — kept.** `src/wasm.ts` and `src/math.ts` add no npm package.
   The math is a port of published code, and the port keeps its licence notice (OQ9). The memory
   has a fixed size and never grows. Every address is a compile-time constant below that size, so
   no load or store can trap. A table load uses an index that the algorithm bounds, and the
   phase 7 tests cover the bound.
2. **The runtime never parses — kept.** The module holds no parser. The engine decodes the binary,
   as it decodes any wasm module.
3. **Nothing is evaluated until both proofs pass — traded on the wasm path.** The owner accepted
   this with option B.
   - The engine's validator checks the operand stack at each block boundary before the module
     runs [WASM-VAL]. That is the rule Proof A copies.
   - The compiler checks Proof B's premise, an acyclic call graph. `toWasm` checks it again.
   - Proof B's bounds are not needed, because the engine owns the call stack and the locals. The
     limits `MAX_STACK`, `MAX_FRAME` and `MAX_CALLS` (`runtime/src/verify.rs:31`–`35`) do not
     apply. The engine's own limits apply instead. A program that the Rust verifier rejects for
     size can therefore run as wasm. The engine's call stack is the exception: its size differs
     by engine, so OQ12 decides whether `toWasm` bounds the call depth, and with which number.
4. **First-order — kept.** Every call is a `call` with a constant index. The module has no table
   and no `call_indirect`.
5. **Recursion is checked twice — kept.** The compiler checks it, then `toWasm` checks it.
6. **Jumps are forward-only — kept.** `toWasm` accepts only the forward `emitBranch` shape. It
   emits no `loop` and no `br`. With an acyclic call graph, every call ends. The math functions
   follow the same rule: each loop of the source is unrolled to a proven worst case. One loop has
   no proof yet (OQ9 a).
7. **Exact optimization only — kept.** Each bytecode instruction becomes a fixed wasm sequence,
   and the bytecode is the output of stage 5b (`src/fold.ts`), which gives the bits of the
   source. Wasm float results are deterministic except for NaN bits [WASM-NUM], so the engine
   cannot reassociate. A phase 8 skip returns the bits that the same code gave for the same
   input bits.
8. **Every error is a compile-time or verify-time error — kept for the module.** No `f32`
   instruction traps, and no address is out of range. The math functions use no instruction
   that can trap: a float-to-integer conversion is `i32.trunc_sat_f64_s`, never
   `i32.trunc_f64_s`, and there is no integer division [WASM-NUM]. The short-state error and `InitError` move
   into the wrapper. **Cost:** a raw call to `$fill` or `$init` with too few arguments gets NaN,
   not an error. The host contract in `README.md` says so (phase 7). A stack overflow is the one
   trap left: OQ12 decides it.

Other rules this plan must not break:

- **The open decision on `int` stays open** (§10). One number type stays. Option B makes the
  decision weigh more: `i32.div_s` would put a real trap into every module.
- **`toWasm` never sees user input.** It reads compiler output, so a throw is a compiler bug
  (§10, TypeScript craft rule).
- **The grammar and `src/generated/` stay unchanged.** No phase edits `src/moveby-lang.langium`.
- **The language stays a pure function.** The module keeps state between calls (the record,
  `out[]`, and the regions that OQ2, OQ5, OQ7 and OQ8 select). A frame's record still depends only on that
  frame's input bits. The tests compare with the stateless `evaluate`.

## References

**Tier 1 — opened on 2026-10-25.**

- [WASM-NUM] WebAssembly Core Specification 3.0 (2026-10-23). Execution › Numerics ›
  Floating-Point Operations: `fmin`, `fmax`, and NaN Propagation.
  <https://webassembly.github.io/spec/core/exec/numerics.html>
- [WASM-BIN] WebAssembly Core Specification 3.0. Binary Format › Instructions: Control
  Instructions, Variable Instructions, Numeric Instructions. The numeric list has no `sin`, `cos`,
  `exp` or `pow`. <https://webassembly.github.io/spec/core/binary/instructions.html>
- [JS-API] WebAssembly JavaScript Interface. ToWebAssemblyValue (`f32`: round to nearest, ties to
  even). Call an Exported Function, step 7.2 (a missing argument is `undefined`). Create a new
  Exported Function, step 8 (the arity is the parameter count).
  <https://webassembly.github.io/spec/js-api/>

**Tier 1 — opened on 2026-11-30.**

- [musl] musl libc, `src/math/`. Opened: `expf.c` and `powf.c` (`uint64_t` arithmetic on
  `asuint64` of a double; a 32-entry index into `__exp2f_data.tab`), `__rem_pio2f.c` (calls
  `__rem_pio2_large` for finite `|x|` from about 2^28·π/2) and `__rem_pio2_large.c` (the
  `recompute` label and its `goto`). <https://git.musl-libc.org/cgit/musl/plain/src/math/>
  Not opened: `sinf.c`, `cosf.c`, the table headers, the licence file.

**Tier 2 — named, not opened here.**

- [WASM-VAL] WebAssembly Core Specification 3.0, Validation › Instructions (`block`, `if`).
- [WASM-MEM] WebAssembly Core Specification 3.0, Structure › Modules › Exports: an export name
  is any name, so `tree_1.z` is legal. Memory instructions: `f32.load` and `i32.load` read the
  same bytes.
- [Figueroa] S. A. Figueroa, "When is double rounding innocuous?", ACM SIGNUM Newsletter 30(3),
  1995.
- [IEEE754] IEEE 754-2019, §9.6, the minimum and maximum operations.
- [Rust-std] The Rust standard library, `f32::max` and `f32::min`: a NaN operand is ignored.
- [ECMA-262] ECMA-262, §21.3.2, Function Properties of the Math Object: `sin`, `cos`, `exp`
  and `pow` are implementation-approximated; `fround`, `floor`, `trunc` and `sqrt` are defined
  exactly. §6.1.6.1, the Number type: `+ − × ÷` round to nearest, ties to even.
- [fdlibm] fdlibm 5.3 (Sun Microsystems): `s_sin.c`, `s_cos.c`, `e_exp.c`, `e_pow.c`,
  `k_rem_pio2.c`.
- [CORE-MATH] The CORE-MATH project (INRIA): correctly rounded binary32 functions.
- [V8-ieee754] V8, `src/base/ieee754.cc`: a port of fdlibm that backs `Math.sin`, `Math.cos` and
  `Math.exp`.

**Tier 3 — verified against the tree on 2026-11-30, at `f485f33` plus the uncommitted `fold`
phase 3 (`src/compile.ts`, `src/fold.ts`).**

- `src/compile.ts:82–106, 124, 277–296, 556, 581, 972–977, 1044, 1129, 1492, 1719` ·
  `src/evaluate.ts:77–97, 113, 117, 142, 148–151, 153–175, 185–194, 210–231, 331–356, 426–438,
  439–446, 462–463, 481–487, 512–521` · `src/index.ts:22–32` · `runtime/src/eval.rs:388–422` ·
  `runtime/src/verify.rs:31–35` · `test/compile.test.ts:1067`.
- `.claude/tasks/fold.md`, Context (the values a `Push` can hold) and Architecture (rules 6–8).
- The `emitBranch` shape after the fold, and what the fold does to each phase 1 program: measured
  2026-11-30 on Node 24.11 with two scripts that were not kept. Phases 1 and 6 reproduce both.
- Decision H and decision 42: board (`.claude/tasks/_index.md`, `wasm-backend` note);
  `.claude/docs/moveby-lang-redesign-20261129.md` §5 (`W`), §7 (H, I);
  `.claude/docs/animation-language-gap-20261129.md` §2, §7.4.
- `leaf-memo` read-sets: `.claude/tasks/leaf-memo.md`, Decision and phase 1.
- The layout that keeps each value once: `.claude/tasks/instance-memory.md`, Decision,
  Architecture › The layout, and › Why each decision matches today's. That plan is `proposed`.
  This plan takes its layout, not its build, so it does not depend on it.
- Measurements on Node 22.18 and `rustc`, 2026-10-25: the D1, D2 and D3 effects; `f32.max` and
  `f32.min` on NaN and on signed zeros; the 200,000-sample import comparison (no longer
  load-bearing: the module has no imports); an export's `length` and a missing argument. The
  scripts were not kept. The phase 1, 2, 5 and 7 tests reproduce each result.

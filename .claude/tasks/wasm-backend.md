# WebAssembly backend — one module per program

## Status — latest (2026-11-30)

Revised in place to the `state-to-outputs` layout, as Decision H requires (board, `wasm-backend`
note). The module now has one fixed memory, a `$fill` export, an `$init` export, and one export per
output leaf. The old single-value entry function is gone. The three forks the owner closed on
2026-10-25 still hold. The `pow` ruling of 2026-11-30 (question 8, D16) is folded into phase 6.
One new phase (7) puts the `leaf-memo` skip inside `$fill`. Two new Open Questions decide it.
No code exists. T3 waits on the owner and on OQ1–3.

## Summary

Today a compiled program is a TypeScript object. Nothing delivers it to a runtime. This plan adds
a second backend. `toWasm` translates the compiler's bytecode into one WebAssembly module per
program. The host writes a frame's state and calls `$fill` once. `$fill` runs every output leaf and
stores each value in the module's memory. The host reads the values with one copy. The engine
compiles the module to native code. No interpreter runs on the delivery path. The owner chose this
path (option B) on 2026-10-25.

**The accepted cost:** a module does not pass through `runtime/src/verify.rs`. A module is safe to
run only when our own compiler produced it.

## Context

### The pipeline today

```
source.moveby ─► parse ─────────► compile ──────────────► Bytecode ─┬─► init(…).draw(state)   evaluate.ts
               src/index.ts     src/compile.ts                    │   a record per frame
                                                                  │
                                                                  └─► ✗  nothing delivers it to a host
                                                                         (board: "Known gap")
```

`Bytecode` (`src/compile.ts:108`) holds the code, the function table, the input width, the state
and static-input names, and the **output table**. Each field and each object property in that
table names its own **leaf**: a function with no parameters (`src/compile.ts:647`). A host calls
`init(bytecode, statics)` once (`src/evaluate.ts:61`). Then `draw(state)` gives one record per
frame: fields at the top level, objects as records with `$kind`, and `$args` for a call kind
(`src/evaluate.ts:101`–`112`).

### Facts about the compiler that this plan stands on

- The input record is the state fields, then the static inputs. `LoadState(i)` reads slot `i`
  of that record, in any function (`src/compile.ts:647`, `stateArity`).
- The compiler emits jumps only through `emitBranch`, in one fixed shape: the condition,
  `JumpIfFalse → else`, the first arm, `Jump → join`, the second arm
  (`src/compile.ts:1007`). `if/then/else`, `WHEN` and `interpolate` all use it. A test pins the
  shape (`test/compile.test.ts:847`).
- Every function ends with exactly one `Ret` (`src/compile.ts:1218`). A spring helper also ends
  with one `Ret` and has no jump (`src/compile.ts:233`).
- A frame slot holds a parameter or a `let` binding. Parameters come first
  (`src/compile.ts:725`).
- A leaf can call another leaf. That is how `tree_1.z` and a sibling read work. The call graph is
  acyclic (`CLAUDE.md` §10, commitment 5).

### Facts about WebAssembly that this plan stands on

- WebAssembly has an `f32` type with IEEE 754 arithmetic [WASM-NUM].
- WebAssembly has no instruction for `sin`, `cos`, `exp` or `pow` [WASM-BIN].
- An exported function's `length` is its parameter count [JS-API]. A missing argument arrives as
  `undefined`, which converts to NaN [JS-API]. Both were measured on Node 22.18.

### One defect remains

| id | defect | where | effect |
|----|--------|-------|--------|
| D1 | `max`, `min`, `clamp` disagree on a NaN | `src/evaluate.ts:208`–`209`, `:227` against `runtime/src/eval.rs:195`–`228` | `max(sqrt(-1), 1)` gives NaN in `evaluate` and 1 in the Rust runtime. |

D2 and D3 were fixed on 2026-11-30, outside this plan. D16 was closed on 2026-11-30: `pow` of
±1 to a NaN or infinite power is `1` (`src/evaluate.ts:185`).

## Decision

Add `toWasm(bytecode): Uint8Array` and `loadWasm(bytes, bytecode)` in a new file,
`src/wasm.ts`. `toWasm` translates the bytecode one instruction at a time, with no dependency. The
module holds the input record and one value per leaf in one fixed memory. `$init` writes the
static inputs. `$fill` writes the state and runs every leaf. `loadWasm` returns the same `init` and
`draw` surface as `src/evaluate.ts`. The tests compare each frame with `evaluate`, bit for bit.

Decision H (board, 2026-11-29) set the layout: memory for `fill`, an init export, one export per
leaf, module values in `f32`, and `$kind` and `$args` added by the host wrapper. The redesign later
made static inputs plain numbers. So this plan reads Decision H's "init export that checks the
asset set" in this way: the module's `$init` writes the values, and the wrapper's `init` throws
`InitError` for a missing name, as `src/evaluate.ts:65` does. The owner can correct this reading.

The owner closed three forks on 2026-10-25 (Architecture › The forks the owner closed):

- `max`, `min` and `clamp` give NaN when an input is NaN.
- `sin`, `cos`, `exp` and `pow` are host imports.
- Only the delivery path loses its interpreter. `evaluate` and `runtime/` stay in this plan.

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
| binaryen | lost | A large dependency. Its optimizer can rewrite the arithmetic, which commitment 7 forbids. |
| wabt | lost | A dependency, and a text-format parse at load time. |

### The forks the owner closed (2026-10-25)

**The NaN rule.** `max`, `min` and `clamp` give NaN when an input is NaN. This also settles D1.

| option | verdict | reason |
|--------|---------|--------|
| **NaN in, NaN out.** IEEE 754-2019 `maximum` [IEEE754]. | **chosen** | It matches wasm `f32.max`, JS `Math.max` and `evaluate` today. It costs one wasm instruction and no change to `evaluate`. A NaN shows the fault. **Cost:** the Rust runtime keeps D1 until a follow-up plan retires it. |
| The other operand. IEEE 754-2008 `maxNum`, as in Rust `f32::max` [Rust-std]. | lost | About six more wasm instructions per call. `evaluate` would change. A NaN from `sqrt` of a negative would disappear without a trace. |

**The transcendentals.** `sin`, `cos`, `exp` and `pow` are host imports.

| option | verdict | reason |
|--------|---------|--------|
| **Host imports** (`Math.sin` and the others) | **chosen** | Bit-exact with `evaluate` in the same engine (measured). The smallest module. **Cost:** the module is not self-contained. A host that is not JavaScript supplies four functions. Two JS engines can disagree in the last bit, because ECMA-262 leaves the precision of `Math.sin` to the implementation [ECMA-262]. |
| Our own `f32` implementations in each module | lost | A math library to write and test, with range reduction for large arguments. Larger modules. A tolerance in the tests. |

**The scope of "no interpreter".** Only the delivery path loses its interpreter.

| option | verdict | reason |
|--------|---------|--------|
| **The delivery path only** | **chosen** | Each plan stays small enough to trace line by line. `evaluate` stays as the test reference and as a public export (`src/index.ts:22`–`29`). A follow-up plan retires `runtime/`. **Cost:** three implementations of the instruction set exist side by side until that plan lands. Phase 6 amends §10 so that the binding text covers both paths. |
| Also retire `runtime/` in this plan | lost | A larger plan. It rewrites §10 commitments 1, 2, 3, 5 and 6 and the test commands in the same change. |
| Also move `evaluate` out of the public API | lost | As above. A host also loses the fallback that runs without WebAssembly. |

### The module layout

```
 imports   0   Math.sin   (f32) → f32          ┐  always all four, so the
           1   Math.cos   (f32) → f32          │  function indices stay fixed
           2   Math.exp   (f32) → f32          │
           3   Math.pow   (f32 f32) → f32      ┘

 memory    one, exported as "$memory", fixed size, never grows
             byte 0           in[0 .. W)      the input record: state fields, then static inputs
             byte 4·W         out[0 .. L)     one f32 per leaf, in output-table order
             byte 4·(W + L)   phase 7 only:   cache[0 .. L), then last[0 .. W)   (module-private)

 globals   $fresh   mut i32 = 1                 phase 7 only

 funcs     4 + i           one per Bytecode.funcs[i]
           4 + F           $init(t0 … t(k-1))   writes in[n … W);  phase 7: sets $fresh = 1
           4 + F + 1       $fill(s0 … s(n-1))   writes in[0 … n), runs the leaves, writes out[]

 exports   "$memory", "$init", "$fill", and each leaf under its output path:
           "camera_y", "tree_1.z"
           no table · no start function

 W = Bytecode.stateArity · n = state fields · k = static inputs (W = n + k)
 L = leaf count · F = Bytecode.funcs.length
```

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

**The memory never grows.** `toWasm` sizes it from `W`, `L` and phase 7's two arrays, rounded up to
whole 64 KiB pages. Every address in the module is a compile-time constant below that size.

**The module's own exports start with `$`.** An author can name an output `fill`, `init` or
`memory`. No identifier can spell a `$`, so `$fill`, `$init` and `$memory` never collide with a
leaf export. This is the rule that keeps `$kind` and `$args` apart from properties
(`src/evaluate.ts:101`–`104`).

**One export per leaf, under its output path.** A wasm export name is any string, so `tree_1.z` is
a legal name. A leaf export reads `in[]` from memory. It gives the right value after `$fill` (or
after the host writes `in[]`). `let` functions and spring helpers are not exported.

**The import module is named `Math`.** `loadWasm` passes `{ Math }` as the import object. A host
that is not JavaScript supplies four functions under that name. **Cost:** every module declares all
four imports, about 50 bytes, even when the program calls none of them. Importing only the used
functions lost: it saves those bytes, and the function indices then change per program.

### The instruction mapping

| bytecode | WebAssembly |
|----------|-------------|
| `Push(v)` | `f32.const v` |
| `LoadState(i)` | `i32.const 0`, `f32.load offset=4·i` |
| `LoadLocal(i)`, `StoreLocal(i)` | `local.get i`, `local.set i` |
| `Add Sub Mul Div Neg` | `f32.add f32.sub f32.mul f32.div f32.neg` |
| `Lt Gt Le Ge Eq` | `f32.lt f32.gt f32.le f32.ge f32.eq`, then `f32.convert_i32_u` |
| `JumpIfFalse … Jump …` | `f32.const 0`, `f32.ne`, `if (result f32) … else … end` |
| `Call { target }` | `call (4 + the index of target in funcs)` |
| `Ret` | the final `end` of the function |
| `Abs Sqrt` | `f32.abs f32.sqrt` |
| `Max Min` | `f32.max f32.min` |
| `Clamp` | `f32.max` with `lo`, then `f32.min` with `hi`, as `x.max(lo).min(hi)` |
| `Sign Step Mix Select` | short sequences on scratch locals |
| `Sin Cos Exp` | `call 0`, `call 1`, `call 2` |
| `Pow` | the question-8 test in the module, then `call 3` (phase 6) |

Frame slot `i` becomes wasm local `i`. The parameters are already wasm locals `0 … arity-1`. Each
function declares `frame - arity` more `f32` locals, plus four scratch locals for the builtins with
more than one operand. `fpDelta` and `arity` on `Call` are not needed, because wasm passes
arguments as parameters.

**Every `if` condition goes through `f32.ne 0`,** also after a comparison. One rule then holds for
every condition: NaN takes the first arm, as it does for `JumpIfFalse`. **Cost:** up to seven bytes
per `if`.

**The `pow` ruling lives in the module, not in the import.** `Pow` stores `a` and `b` in scratch
locals. When `a` is `1` or `-1` and `b - b` is not equal to itself (so `b` is NaN or infinite), the
result is `1`. Otherwise the module calls `Math.pow`. A host that is not JavaScript then supplies
a plain `pow`, and every host gets the ruled value. **Cost:** about twenty bytes per `^`.

### What `$fill` does

```
$fill(s0 … s(n-1)):
    store s0 … s(n-1) into in[0 … n)
    for each leaf k, in output-table order:
        out[k] = call leaf_k                       ── phase 7 changes this line, see below
```

A leaf that reads another leaf calls it, as in the bytecode. So a property read by ten readers
runs eleven times per frame, as in `evaluate` before D11 and in `runtime/` today.

### Phase 7 — the `leaf-memo` skip inside `$fill` (only under OQ1 a)

`leaf-memo` (phase 1) gives each leaf a read-set, `reads`, in the output table. `toWasm` turns
each read-set into constant code. The set never reaches the module as data.

```
$fill(s0 … s(n-1)):
    store s0 … s(n-1) into in[0 … n)
    for each slot i in 0 … W:                       one i32 local per slot
        c_i = $fresh  OR  (i32.load in[i]  ≠  i32.load last[i])
    for each leaf k:
        if  c_r1 OR c_r2 OR …   for r in reads(k)   an OR chain fixed at compile time;
            cache[k] = call leaf_k                  an empty set tests $fresh only
        out[k] = cache[k]                           under OQ2 (ii); under (i), out[] is the cache
    copy in[] to last[];  $fresh = 0
```

- **The compare is on bits.** `i32.load` reads the same four bytes as `f32.load`. So `+0` and `-0`
  differ, and two equal NaN bit patterns are equal. This is `Object.is` with one difference: two
  NaNs with different bits count as a change. That runs a leaf that could skip, and it is never
  stale.
- **`$fresh`** makes the first `$fill` after `$init` run every leaf. `$init` also changes the
  static slots, so a leaf that reads one runs again anyway.
- **A changed leaf that reads an unchanged leaf calls it.** The call runs the unchanged leaf's
  code again. Reading `cache[]` there instead needs a second body per leaf. That is `leaf-memo`
  phase 2's gain, and this plan does not take it (Non-goals).
- **Two implementations of the skip rule exist:** `leaf-memo`'s `Instance.draw` and this code.
  Both are tested against the stateless `evaluate`, so neither can drift without a red test.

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

1. `init` checks every declared static name as an own key, and throws `InitError` for a missing
   one, as `src/evaluate.ts:65` does. It instantiates the module with `{ Math }`, then calls
   `$init`. Each `init` makes its own instance, so two instances share no memory.
2. `draw` refuses a short state with the message that `evaluate` uses (`src/evaluate.ts:90`). It
   calls `$fill`, reads `out[]` through one `Float32Array` view, and builds a fresh record. The
   record rule (`$kind`, `$args`, the own-property write) comes from one helper that
   `src/evaluate.ts` exports, so the two paths cannot disagree on the record's shape.

A raw call to `$fill` skips the length check. A missing field then arrives as NaN. Constraints
names this cost.

### Why the tests may use exact equality

§10 forbids exact equality between `evaluate` and the Rust runtime for the transcendentals. That
rule does not apply to this comparison, for three reasons:

1. For `+ − × ÷ √` on `f32` inputs, one `f64` operation and one rounding give the correctly rounded
   `f32` result [Figueroa]. WebAssembly computes the same operations in `f32` directly [WASM-NUM].
2. The module calls the same `Math.sin` that `evaluate` calls, in the same engine.
   The return value converts to `f32` by round to nearest, ties to even [JS-API], which is what
   `Math.fround` does. Measured: 0 differences in 200,000 samples each for `sin`, `cos`, `exp` and
   `pow`.
3. A NaN payload is not deterministic in WebAssembly [WASM-NUM]. The tests treat any NaN as equal
   to any NaN.

Reason 2 fails if a host passes a `Math.sin` from a different engine than the one that runs
`evaluate`. The tests run both in one Node process, so reason 2 holds in the tests.

## Implementation Plan

Each phase is one end-to-end step: a program that failed before runs after it (memory:
`feedback-commit-by-feature`). Every test goes into `test/wasm.test.ts`. Its helper
`agree(source, statics, states)` draws each state through `loadWasm` and compares the record
with `evaluate(bytecode, [...state, ...statics])`: the same keys, the same bits, or both NaN. Every
state in a test has exactly the declared width (D8 is a non-goal).

**Both gates apply to every phase.** The test gate is the named command **and** `npm run check`.
The comprehension gate names only a topic. The agent writes the exact question, three lines or
shorter, at the phase boundary, so the owner cannot predict it.

### Phase 1 — a field program draws through wasm

Build:

- the encoder and the full module layout, with the four imports, `$memory`, `$init` (no
  parameters yet) and `$fill` (no parameters yet);
- `toWasm` for `Push`, `Add`, `Sub`, `Mul`, `Div`, `Neg`, `Ret`; one export per field leaf;
- `loadWasm` with `init` and `draw`, for fields only;
- the record helper, moved out of `evaluate` into an export of `src/evaluate.ts`;
- the exports from `src/index.ts`.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: fields and arithmetic"`

- `a constant field draws its record`. `out field y = 2 + 3 * 4` gives `{ y: 14 }`.
- `arithmetic agrees bit for bit with evaluate`. The cases include `1 / 3`, `0.1 + 0.2`, `1 / 0`,
  `0 / 0`, and implicit multiplication.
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

Build: the `$init` parameters, the static slots, the `InitError` check in `init`, one `out[]` slot
and one export per object property, and the object record with `$kind` and `$args`.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: static inputs and objects"`

- `$init takes the static inputs as parameters, in declaration order`.
- `a missing static value throws InitError with code static_input_missing`.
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
  phase 6's `Exp`, `Cos` and `Sin`. It is listed here and runs in phase 6.

Comprehension gate topic: the NaN path through the lowering of one builtin.

### Phase 6 — transcendentals, `pow`, the examples, and the binding text

Build:

- `Sin`, `Cos` and `Exp` as calls to the imports; `Pow` with the question-8 test in the module;
- an amendment to `CLAUDE.md` §10, commitments 3, 5 and 6, that states what holds on the wasm path;
- one line for `src/wasm.ts` in the `README.md` layout;
- the module size of each example, recorded in this plan's status section.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: transcendentals and examples"`

- `sin, cos, exp and pow agree with evaluate bit for bit`. A comment above the test states the
  three reasons from Architecture.
- `pow of ±1 to NaN or ±Infinity is 1, with a plain Math.pow import`.
- `interpolate with every curve agrees with evaluate` (from phase 5).
- `every example agrees with evaluate on 400 samples`. It uses the ranges in
  `scripts/differential.mjs`.

Comprehension gate topic: why exact equality holds for the transcendentals, and what would break it.

### Phase 7 — `$fill` skips a leaf whose reads did not change (only under OQ1 a)

**Depends on `leaf-memo` phase 1**, which adds `reads` to the output table. Under OQ1 (b) or (c)
this phase does not exist, and the plan has six phases.

Build: the `cache[]` and `last[]` arrays, `$fresh`, the per-slot bit compare, the OR chain per
leaf, the reset in `$init`, and the store into `out[]` that OQ2 selects.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: skip unchanged leaves"`

- `over every example, 200 seeded frames agree with evaluate`. Each frame changes a random subset
  of slots, with values from `0`, `-0`, `NaN`, `±Infinity` and random finite numbers.
- `a leaf whose reads did not change is not run`. The test writes a sentinel into the leaf's
  `cache[k]`, draws the same state, and finds the sentinel in the record. A run would overwrite it.
- `+0 to -0 runs the leaves that read the slot`.
- `the first $fill after $init runs every leaf`.
- `a host write into out[] does not reach the next frame` (under OQ2 ii).

Comprehension gate topic: which leaves run when only a static input changes between two `init`
calls, and why `$fresh` alone would not be enough.

## Requirements

Functional:

- [ ] `toWasm` output passes `WebAssembly.validate` for every program in `test/wasm.test.ts` and
      in `examples/`.
- [ ] For each of those programs and each state of the declared width, the `loadWasm` record
      equals the `evaluate` record: the same keys, the same bits, or both NaN.
- [ ] `draw` refuses a short state with the `evaluate` message. `init` throws `InitError` for a
      missing static value.
- [ ] `toWasm` throws on a backward jump, on a jump outside the `emitBranch` shape, and on a call
      cycle.
- [ ] An output named `fill`, `init` or `memory` compiles, validates and draws.
- [ ] `max(sqrt(-1), 1)` gives NaN in `evaluate` and in wasm.
- [ ] `pow` of ±1 to a NaN or infinite power gives `1` in wasm with a plain `Math.pow` import.
- [ ] Phase 7, under OQ1 (a): `$fill` runs a leaf only after `$init`, or when a slot in its
      read-set changed bits.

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
- **Fix D1 inside `runtime/`.** The follow-up plan retires that crate, so a fix there is wasted
  work.
- **Fix D8** (a long state shifts the static inputs in `evaluate`). The wasm wrapper passes the
  first `n` state values only, so the two paths differ on a state that is too long. The tests use
  the declared width.
- **Read an unchanged leaf from `cache[]` inside another leaf.** It needs a second body per leaf.
  A changed reader re-runs an unchanged leaf it reads. This is `leaf-memo` phase 2 on the
  TypeScript side, and a later plan on this side.
- **`Mod` from `mod-pi-tau`.** WebAssembly has no float remainder. Whichever of the two plans lands
  second owes the `Mod` lowering and its bit-exact test.
- **A CLI, multi-file `import`, or the bytecode wire format.** On the wasm path, the `.wasm` file
  plus the output table replaces the wire format.
- **Optimise the module.** Commitment 7 forbids it.
- **Rename `npm run build:wasm`.** It still builds the Rust runtime. The new path needs no wasm
  toolchain.
- **Rewrite the handbook.** Parts 4 to 6 describe the runtime path. That text stays true until the
  follow-up plan retires `runtime/`.

## Open Questions

**OQ1 — Does `$fill` skip a leaf whose reads did not change?** (the owner asked, 2026-11-30)

- (a) **Yes, inside the module, as phase 7. Recommended.** `$fill` is one call per frame, and
  the skip costs no crossing between JavaScript and wasm. It answers the cost that the gap
  document names and did not measure: `fill` runs every leaf every frame
  (`.claude/docs/animation-language-gap-20261129.md` §7.4). **Cost:** phase 7 waits for
  `leaf-memo` phase 1, a plan at priority 5, while this plan is at priority 2. The skip rule
  then has two implementations. The owner picked a static read-set in `leaf-memo`
  (2026-11-30), so the module can hold each set as constant code.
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
  module also needs a count for each skip.
- (c) Yes, and the wrapper reports the frames only. The wrapper cannot see inside `$fill`.
  **Cost:** the numbers do not mean what the TypeScript numbers mean.

## Constraints

Each §10 architectural commitment, and how this plan treats it:

1. **No dependencies, no allocator — kept.** `src/wasm.ts` adds no npm package. The memory has a
   fixed size and never grows. Every address is a compile-time constant below that size, so no
   load or store can trap.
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
     size can therefore run as wasm.
4. **First-order — kept.** Every call is a `call` with a constant index. The module has no table
   and no `call_indirect`.
5. **Recursion is checked twice — kept.** The compiler checks it, then `toWasm` checks it.
6. **Jumps are forward-only — kept.** `toWasm` accepts only the forward `emitBranch` shape. It
   emits no `loop` and no `br`. With an acyclic call graph, every call ends.
7. **No simplification — kept.** Each bytecode instruction becomes a fixed wasm sequence. Wasm
   float results are deterministic except for NaN bits [WASM-NUM], so the engine cannot
   reassociate. A phase 7 skip returns the bits that the same code gave for the same input bits.
8. **Every error is a compile-time or verify-time error — kept for the module.** No `f32`
   instruction traps, and no address is out of range. The short-state error and `InitError` move
   into the wrapper. **Cost:** a raw call to `$fill` or `$init` with too few arguments gets NaN,
   not an error. The host documentation must say so.

Other rules this plan must not break:

- **The open decision on `int` stays open** (§10). One number type stays. Option B makes the
  decision weigh more: `i32.div_s` would put a real trap into every module.
- **`toWasm` never sees user input.** It reads compiler output, so a throw is a compiler bug
  (§10, TypeScript craft rule).
- **The grammar and `src/generated/` stay unchanged.** No phase edits `src/moveby-lang.langium`.
- **The language stays a pure function.** The module keeps state between calls (the record,
  `out[]`, and in phase 7 `cache[]` and `last[]`). A frame's record still depends only on that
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

**Tier 2 — named, not opened here.**

- [WASM-VAL] WebAssembly Core Specification 3.0, Validation › Instructions (`block`, `if`).
- [WASM-MEM] WebAssembly Core Specification 3.0, Structure › Modules › Exports: an export name
  is any name, so `tree_1.z` is legal. Memory instructions: `f32.load` and `i32.load` read the
  same bytes.
- [Figueroa] S. A. Figueroa, "When is double rounding innocuous?", ACM SIGNUM Newsletter 30(3),
  1995.
- [IEEE754] IEEE 754-2019, §9.6, the minimum and maximum operations.
- [Rust-std] The Rust standard library, `f32::max` and `f32::min`: a NaN operand is ignored.
- [ECMA-262] ECMA-262, §21.3.2, Function Properties of the Math Object: the functions are
  implementation-approximated.

**Tier 3 — verified against the tree on 2026-11-30, at `68fbc2a`.**

- `src/compile.ts:108, 233, 647, 725, 1007, 1218` · `src/evaluate.ts:61, 65, 90, 101–112, 185,
  208–209, 227` · `src/index.ts:22–29` · `runtime/src/eval.rs:195–228` ·
  `runtime/src/verify.rs:31–35` · `test/compile.test.ts:847`.
- Decision H and decision 42: board (`.claude/tasks/_index.md`, `wasm-backend` note);
  `.claude/docs/moveby-lang-redesign-20261129.md` §5 (`W`), §7 (H, I);
  `.claude/docs/animation-language-gap-20261129.md` §2, §7.4.
- `leaf-memo` read-sets: `.claude/tasks/leaf-memo.md`, Decision and phase 1.
- Measurements on Node 22.18 and `rustc`, 2026-10-25: the D1, D2 and D3 effects; `f32.max` and
  `f32.min` on NaN and on signed zeros; the 200,000-sample import comparison; an export's
  `length` and a missing argument. The scripts were not kept. The phase 1, 2, 5 and 6 tests
  reproduce each result.

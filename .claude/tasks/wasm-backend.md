# WebAssembly backend — one module per program

## Summary

Today a compiled program is a TypeScript object. Nothing delivers it to a runtime. This plan adds
a second backend. `toWasm` translates the compiler's bytecode into one WebAssembly module per
program. The module exports `main(s, t, …)`, which returns one `f32`. The engine compiles the
module to native code. No interpreter runs on the delivery path. The owner chose this path
(option B) on 2026-10-25.

**The accepted cost:** a module does not pass through `runtime/src/verify.rs`. A module is safe to
run only when our own compiler produced it.

## Context

The pipeline today:

```
source.moveby ─► parse ─────────► compile ──────────────► Bytecode ─┬─► evaluate     tests only
               src/index.ts     src/compile.ts:120                │   src/evaluate.ts:28
                                                                  │
                                                                  └─► ✗  nothing delivers it to runtime/
                                                                         (board: "Known gap")
```

The plan stands on these facts about the current code:

- The compiler emits a jump only for `if/then/else`. The shape is fixed: the condition,
  `JumpIfFalse → else`, the first arm, `Jump → join`, the second arm (`src/compile.ts:321`). A
  test pins this shape (`test/compile.test.ts:240`).
- Every function ends with exactly one `Ret` (`src/compile.ts:390`).
- `funcs[0]` is the entry function (`src/compile.ts:180`).
- A frame slot holds a parameter or a `let` binding. Parameters come first (`src/compile.ts:308`).
- A name in any function body can resolve to a state field, not only in `main`
  (`src/compile.ts:254`).

The plan stands on these facts about WebAssembly:

- WebAssembly has an `f32` type with IEEE 754 arithmetic [WASM-NUM].
- WebAssembly has no instruction for `sin`, `cos`, `exp` or `pow` [WASM-BIN].
- An exported function's `length` is its parameter count [JS-API]. A missing argument arrives as
  `undefined`, which converts to NaN [JS-API]. Both were measured on Node 22.18.

One defect remains today. It was measured on 2026-10-25, on Node 22.18:

| id | defect | where | effect |
|----|--------|-------|--------|
| D1 | `max`, `min`, `clamp` disagree on a NaN | `src/evaluate.ts:87-108` against `runtime/src/eval.rs:176-208` | `max(sqrt(-1), 1)` gives NaN in `evaluate` and 1 in the Rust runtime. `clamp(sqrt(-1), 0, 1)` gives NaN and 0. |

Two further defects existed when this plan was written. Both were fixed on 2026-11-30, outside
this plan, on an owner order with no RFC:

- D2 — `mix` computed `1 - t` in `f64`. Now fixed: `src/evaluate.ts` rounds `1 - t` to `f32`
  before the product.
- D3 — a `let` binding stayed visible after its body. Now fixed: `src/compile.ts` gives every
  binding a fresh slot and restores the outer name after the body.

The differential harness misses all of these. No example produces a NaN, calls `mix`, or reads a
binding outside its body.

## Decision

Add `toWasm(bytecode): Uint8Array` and `loadWasm(bytes)` in a new file, `src/wasm.ts`. `toWasm`
translates the bytecode one instruction at a time, with no dependency. The tests compare each wasm
result with `evaluate`, bit for bit. (D2, which this plan used to owe, was already fixed on
2026-11-30 — see Context.)

The owner closed three forks on 2026-10-25 (Architecture › The forks the owner closed):

- `max`, `min` and `clamp` give NaN when an input is NaN.
- `sin`, `cos`, `exp` and `pow` are host imports.
- Only the delivery path loses its interpreter. `evaluate` and `runtime/` stay in this plan.

## Architecture

### Where the backend reads from

| option | verdict | reason |
|--------|---------|--------|
| **1. Translate the bytecode** | **chosen** | One name resolver and one frame layout exist, in `compile.ts`. The two backends cannot disagree on a scope or a slot. **Cost:** `toWasm` depends on the fixed `if/else` jump shape. A change to that shape makes `toWasm` throw, and a test fails. |
| 2. Walk the AST a second time | lost | It needs a second name resolver and a second slot allocator. Two copies drift silently. D3 shows that the resolver already has a subtle rule. |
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
| **The delivery path only** | **chosen** | Each plan stays small enough to trace line by line. `evaluate` stays as the test reference and as a public export (`src/index.ts:21`). A follow-up plan retires `runtime/`. **Cost:** three implementations of the instruction set exist side by side until that plan lands. Phase 5 amends §10 so that the binding text covers both paths. |
| Also retire `runtime/` in this plan | lost | A larger plan. It rewrites §10 commitments 1, 2, 3, 5 and 6 and the test commands in the same change. |
| Also move `evaluate` out of the public API | lost | As above. A host also loses the fallback that runs without WebAssembly. |

### The module layout

```
 imports   0   Math.sin   (f32) → f32          ┐  always all four, so the
           1   Math.cos   (f32) → f32          │  function indices stay fixed
           2   Math.exp   (f32) → f32          │
           3   Math.pow   (f32 f32) → f32      ┘
 globals   0 … n-1        mut f32              the STATE record, n = stateArity
 funcs     4 + i          one per Bytecode.funcs[i]; funcs[0] is the bytecode entry
           4 + F          the wrapper: main(s0 … s(n-1)) sets the globals, then calls func 4
 export    "main"         the wrapper
           no memory · no table · no start function

 F = funcs.length
```

**STATE goes into globals.** Any function can read a state field, so every function needs the
record. The wrapper takes the fields as parameters and copies each one into a global. **Cost:** one
`global.set` per field per call. The module also keeps the last record between calls. No call can
read that old record, because the wrapper overwrites every field first.

- Linear memory lost. The host must write a `Float32Array`, and the module needs a memory section.
- Extra parameters on every call lost. Every call grows by n arguments.

**The import module is named `Math`.** `loadWasm` passes `{ Math }` as the import object. A host
that is not JavaScript supplies four functions under that name. **Cost:** every module declares all
four imports, about 50 bytes, even when the program calls none of them. Importing only the used
functions lost: it saves those bytes, and the function indices then change per program.

### The instruction mapping

| bytecode | WebAssembly |
|----------|-------------|
| `Push(v)` | `f32.const v` |
| `LoadState(i)` | `global.get i` |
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
| `Sin Cos Exp Pow` | `call 0`, `call 1`, `call 2`, `call 3` |

Frame slot `i` becomes wasm local `i`. The parameters are already wasm locals `0 … arity-1`. Each
function declares `frame - arity` more `f32` locals, plus four scratch locals for the builtins with
more than one operand. `fpDelta` and `arity` on `Call` are not needed, because wasm passes
arguments as parameters.

**Every `if` condition goes through `f32.ne 0`,** also after a comparison. One rule then holds for
every condition: NaN takes the first arm, as it does for `JumpIfFalse`. **Cost:** up to seven bytes
per `if`.

### What `toWasm` refuses

`toWasm` throws on four shapes that the compiler never produces:

- a jump outside the `if/else` shape,
- a backward jump,
- a `Ret` before the last instruction of a function,
- a call cycle.

A throw means a compiler bug (§10, the TypeScript craft rule). The cycle check and the jump check
keep commitments 5 and 6 true for a `Bytecode` object that was built by hand.

### The loader

`loadWasm(bytes): Promise<(state: readonly number[]) => number>`.

1. It instantiates the module with `{ Math }`.
2. It reads the STATE width from `main.length`.
3. It refuses a short record with the message that `evaluate` uses (`src/evaluate.ts:31`).

A raw call to `exports.main` skips step 3. A missing field then arrives as NaN. Constraints names
this cost.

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
`feedback-commit-by-feature`). Every test file change goes into `test/wasm.test.ts`.

**Both gates apply to every phase.** The test gate is the named command **and** `npm run check`.
The comprehension gate names only a topic. The agent writes the exact question, three lines or
shorter, at the phase boundary, so the owner cannot predict it.

### Phase 1 — a constant program runs as wasm

Build:

- the encoder, and the full module layout, with the four imports;
- `toWasm` for `Push`, `Add`, `Sub`, `Mul`, `Div`, `Neg`, `Ret`, and the wrapper for n = 0;
- `loadWasm`;
- the exports from `src/index.ts`;
- `test/wasm.test.ts`, with an `agree(source, states)` helper.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: constants and arithmetic"`

- `a constant program returns its value`. `let main = 2 + 3 * 4` gives 14.
- `arithmetic agrees bit for bit with evaluate`. The cases include `1 / 3`, `0.1 + 0.2`, `1 / 0`,
  `0 / 0`, and implicit multiplication.
- `the module validates and declares no memory`.

Comprehension gate topic: the bytes of one `f32.const`, and the layout of one section.

### Phase 2 — state, comparisons and branches

Build: the globals and the wrapper for n > 0, `LoadState`, the five comparisons, the `if/else`
rebuild, the refusal of every other jump shape, and the short-record check in `loadWasm`.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: state and branches"`

- `main takes the state fields as parameters, in declaration order`. It asserts `main.length`.
- `a short state record is refused`.
- `comparisons yield one or zero`.
- `any non-zero condition takes the first arm, NaN included`.
- `a four-arm piecewise chain agrees with evaluate on every interval`.
- `a jump outside the if/else shape is refused`. The input is hand-built: a backward `Jump`, and a
  `Jump` with no `JumpIfFalse` before it.

Comprehension gate topic: how `toWasm` finds the two arms from the two jump targets.

### Phase 3 — functions and `let`

Build: `LoadLocal`, `StoreLocal`, `Call`, the local declarations, and the call-cycle refusal.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: functions and let"`

- `a let is computed once and read from a local`.
- `a direct call passes arguments as parameters`.
- `a caller reads its own locals after a call returns`.
- `a diamond call graph agrees with evaluate`.
- `a call cycle in hand-built bytecode is refused`.

Comprehension gate topic: how a frame slot becomes a wasm local, and why `fpDelta` is not needed.

### Phase 4 — the builtins that wasm can express

Build: `Abs`, `Sqrt`, `Max`, `Min`, `Clamp`, `Sign`, `Step`, `Mix`, `Select`. (The D2 fix this
phase used to carry is already in `src/evaluate.ts`.)

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: builtins"`, and then the differential
regeneration (§10, Review procedure), because this phase changes `src/evaluate.ts`:
`npm run build && node scripts/differential.mjs && npm run test:runtime`.

- `each builtin agrees with evaluate on a grid of NaN, signed zeros, infinities and ordinary
  values`.
- `mix rounds 1 - t to f32 at every step`. With a = 8.49608113639988e-7, b =
  -1.3595015957434953e-7 and t = 0.06497559696435928, both backends give 7.855708190618316e-7.
  Before the fix, `evaluate` gave 7.855708759052504e-7 (measured 2026-10-25).
- `max, min and clamp give NaN for a NaN input`. It asserts NaN for `max(sqrt(-1), 1)` and for
  `clamp(sqrt(-1), 0, 1)`, in both backends.

Comprehension gate topic: the NaN path through the lowering of one builtin.

### Phase 5 — transcendentals, the examples, and the binding text

Build:

- `Sin`, `Cos`, `Exp` and `Pow`, as calls to the four imports. `Pow` carries the question-8
  special case (owner ruling, 2026-11-30): ±1 to a NaN or infinite power is `1`; bare
  `Math.pow` gives `NaN` there;
- an amendment to `CLAUDE.md` §10, commitments 3, 5 and 6, that states what holds on the wasm path;
- one line for `src/wasm.ts` in the `README.md` layout;
- the module size of each example, recorded in this plan's status section.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: transcendentals and examples"`

- `sin, cos, exp and pow agree with evaluate bit for bit`. A comment above the test states the
  three reasons from Architecture.
- `every example agrees with evaluate on 400 samples`. It uses the ranges in
  `scripts/differential.mjs`.

Comprehension gate topic: why exact equality holds for the transcendentals, and what would break it.

## Requirements

Functional:

- [ ] `toWasm` output passes `WebAssembly.validate` for every program in `test/wasm.test.ts` and
      in `examples/`.
- [ ] For each of those programs and states, the `loadWasm` result equals the `evaluate` result:
      the same bits, or both NaN.
- [ ] `loadWasm` refuses a short STATE record with the `evaluate` message.
- [ ] `toWasm` throws on a backward jump, on a jump outside the `if/else` shape, and on a call
      cycle.
- [ ] `max(sqrt(-1), 1)` gives NaN in `evaluate` and in wasm.
- [ ] `mix` gives the per-step `f32` result in `evaluate` and in wasm.

Non-functional:

- [ ] No new npm dependency. `dependencies` in `package.json` still lists only `langium`.
- [ ] No module has a memory section.
- [ ] `npm run check` is green at every phase boundary.
- [ ] The status section records the module size of each example.

## Non-goals

- **Run an untrusted `.wasm` file safely.** The owner accepted this cost with option B. Untrusted
  bytecode still has `runtime/`, until a follow-up plan retires it.
- **Retire `runtime/`, or take `evaluate` out of the public API.** The owner kept both in this
  plan (Architecture › The forks the owner closed). A follow-up plan retires `runtime/`.
- **Fix D3, the `let` scope.** It is a compiler bug in surface `C`, not a backend matter. Both
  backends read the same bytecode. They agree on a D3 program when it reads a slot that some path
  wrote. They can disagree on a read of a slot that no path wrote. Wasm gives 0 there, because
  wasm locals start at zero on every call. `evaluate` gives `undefined` there, or a stale value
  from an earlier call, because its frame array lives for the whole evaluation. D3 needs its own
  plan.
- **Fix D1 inside `runtime/`.** The follow-up plan retires that crate, so a fix there is wasted
  work.
- **A CLI, multi-file `import`, or the bytecode wire format.** The wire format is roadmap item 1
  for the Rust runtime. On the wasm path, the `.wasm` file replaces it.
- **Optimise the module.** Commitment 7 forbids it.
- **Rename `npm run build:wasm`.** It still builds the Rust runtime. The new path needs no wasm
  toolchain.
- **Rewrite the handbook.** Parts 4 to 6 describe the runtime path. That text stays true until the
  follow-up plan retires `runtime/`.

## Open Questions

None.

## Constraints

Each §10 architectural commitment, and how this plan treats it:

1. **No dependencies, no allocator — kept.** `src/wasm.ts` adds no npm package. The module has no
   memory, so nothing in it can allocate.
2. **The runtime never parses — kept.** The module holds no parser. The engine decodes the binary,
   as it decodes any wasm module.
3. **Nothing is evaluated until both proofs pass — traded on the wasm path.** The owner accepted
   this with option B.
   - The engine's validator checks the operand stack at each block boundary before the module
     runs [WASM-VAL]. That is the rule Proof A copies.
   - The compiler checks Proof B's premise, an acyclic call graph. `toWasm` checks it again.
   - Proof B's bounds are not needed, because the engine owns the call stack and the locals. The
     limits `MAX_STACK`, `MAX_FRAME` and `MAX_CALLS` (`runtime/src/verify.rs:31-35`) do not apply.
     The engine's own limits apply instead. A program that the Rust verifier rejects for size can
     therefore run as wasm.
4. **First-order — kept.** Every call is a `call` with a constant index. The module has no table
   and no `call_indirect`.
5. **Recursion is checked twice — kept.** The compiler checks it, then `toWasm` checks it.
6. **Jumps are forward-only — kept.** `toWasm` accepts only the forward `if/else` shape. It emits
   no `loop` and no `br`. With an acyclic call graph, every call ends.
7. **No simplification — kept.** Each bytecode instruction becomes a fixed wasm sequence. Wasm
   float results are deterministic except for NaN bits [WASM-NUM], so the engine cannot
   reassociate.
8. **Every error is a compile-time or verify-time error — kept for the module.** No `f32`
   instruction traps. `StateTooShort` moves into `loadWasm`. **Cost:** a raw call to
   `exports.main` with too few arguments gets NaN, not an error. The host documentation must say
   so.

Other rules this plan must not break:

- **The open decision on `int` stays open** (§10). One number type stays. Option B makes the
  decision weigh more: `i32.div_s` would put a real trap into every module.
- **`toWasm` never sees user input.** It reads compiler output, so a throw is a compiler bug
  (§10, TypeScript craft rule).
- **The grammar and `src/generated/` stay unchanged.** No phase edits `src/moveby-lang.langium`.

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
- [Figueroa] S. A. Figueroa, "When is double rounding innocuous?", ACM SIGNUM Newsletter 30(3),
  1995.
- [IEEE754] IEEE 754-2019, §9.6, the minimum and maximum operations.
- [Rust-std] The Rust standard library, `f32::max` and `f32::min`: a NaN operand is ignored.
- [ECMA-262] ECMA-262, §21.3.2, Function Properties of the Math Object: the functions are
  implementation-approximated.

**Tier 3 — verified against the tree on 2026-10-25.**

- `src/compile.ts:120, 180, 254, 308, 315, 321, 390` · `src/evaluate.ts:28, 31, 87-108` ·
  `src/index.ts:21` · `runtime/src/eval.rs:176-208` · `runtime/src/verify.rs:31-35` ·
  `test/compile.test.ts:240`.
- Measurements on Node 22.18 and `rustc`, 2026-10-25: the D1, D2 and D3 effects; `f32.max` and
  `f32.min` on NaN and on signed zeros; the 200,000-sample import comparison; `main.length` and a
  missing argument. The scripts were not kept. The Phase 1, 2, 4 and 5 tests reproduce each
  result.
